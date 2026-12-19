import test from 'node:test';
import assert from 'node:assert/strict';
import {createSyncWorker} from '../src/lib/fcc-worker.ts';
import {emptySyncState,queueRecipe,queueDelete,applyPull,useRemote} from '../src/lib/fcc-sync.ts';
import {fccDraft} from '../src/lib/fcc.ts';
const id='11111111-2222-4333-8444-555555555555';
const recipe=(servings='2')=>({id,title:'Soup',ingredients:['Onions'],steps:['Cook'],servings,time:'',sourceUrl:'',platform:'Text',creator:'',image:'',sourceText:'',notes:'',createdAt:1,updatedAt:1});
const remote=(version=2)=>({externalId:id,recipeId:'rcp_1',version,updatedAt:'2026-12-01T01:00:00Z',draft:fccDraft(recipe('6')).draft});
const page=(recipes=[],extra={})=>({serverTime:'2026-12-01T02:00:00Z',cursor:'2026-12-01T02:00:00Z',recipes,deleted:[],meals:[],hasMore:false,...extra});
function fixture(){
 let state={...emptySyncState(),pairing:{url:'https://fcc.test',token:'a'.repeat(32)},lastSyncAt:1};
 const library=new Map();
 const io={load:()=>structuredClone(state),save:value=>{state=structuredClone(value);},list:async()=>[...library.values()],write:async value=>{library.set(value.id,{...value,createdAt:1,updatedAt:1});},remove:async id=>{library.delete(id);},request:async()=>page()};
 return {io,library,get state(){return state;},set state(value){state=value;}};
}

test('one sync worker keeps edits queued while the posted revision is in flight',async()=>{
 const f=fixture();let state=f.state;state.known[id]={recipeId:'rcp_1',version:1,updatedAt:''};f.state=queueRecipe(state,recipe(),fccDraft(recipe()).draft);f.library.set(id,recipe());
 let release,entered;const waiting=new Promise(resolve=>{entered=resolve;});let pushes=0,active=0,maxActive=0;
 f.io.request=async(pathBase,token,path,body)=>{
  active++;maxActive=Math.max(maxActive,active);
  if(path.endsWith('/push')){pushes++;if(pushes===1){entered();await new Promise(resolve=>{release=resolve;});}active--;return {results:[{externalId:id,status:'updated',recipeId:'rcp_1',version:pushes+1}]};}
  active--;return page();
 };
 const worker=createSyncWorker(f.io),first=worker.sync();await waiting;
 f.state=queueRecipe(f.state,recipe('9'),fccDraft(recipe('9')).draft);
 const second=worker.sync();assert.equal(first,second);release();await first;
 assert.equal(pushes,2);assert.equal(maxActive,1);assert.equal(Object.keys(f.state.pending).length,0);assert.equal(f.state.known[id].version,3);
});

test('failed local saves retain cursor and version; successful earlier saves keep stable IDs on retry',async()=>{
 const f=fixture();let fail=true;
 f.io.request=async()=>page([remote(),{...remote(),externalId:null,recipeId:'rcp_2'}]);
 const write=f.io.write;f.io.write=async value=>{if(value.id!==id&&fail)throw new Error('storage full');await write(value);};
 const worker=createSyncWorker(f.io);
 await assert.rejects(worker.sync(),/storage full/);assert.equal(f.state.cursor,null);assert.equal(f.state.known[id].version,2);assert.equal(Object.keys(f.state.known).length,1);assert.match(f.state.lastError,/storage full/);
 fail=false;await worker.sync();assert.equal(f.library.size,2);assert.equal(Object.keys(f.state.known).length,2);assert.equal(f.state.cursor,page().cursor);
});

test('FCC tombstones remove clean local copies while pending phone edits remain conflicts',async()=>{
 const f=fixture();f.library.set(id,recipe());f.state.known[id]={recipeId:'rcp_1',version:1,updatedAt:''};
 f.io.request=async()=>page([],{deleted:[{externalId:id,recipeId:'rcp_1'}]});
 await createSyncWorker(f.io).sync();assert.equal(f.library.size,0);assert.equal(f.state.known[id],undefined);
 const queued=queueRecipe({...f.state,known:{[id]:{recipeId:'rcp_1',version:1,updatedAt:''}}},recipe('9'),fccDraft(recipe('9')).draft);
 const conflict=applyPull(queued,page([],{deleted:[{externalId:id,recipeId:'rcp_1'}]}),[recipe()]);assert.equal(conflict.removes.length,0);assert.equal(conflict.state.conflicts[0].deleted,true);
 const resolved=useRemote(conflict.state,id);assert.equal(resolved.cursor,null);
 assert.deepEqual(applyPull(resolved,page([],{deleted:[{externalId:id,recipeId:'rcp_1'}]}),[recipe()]).removes,[id]);
});

test('Use theirs refetches a skipped conflict and restores the same local recipe identity',()=>{
 const state=queueRecipe(emptySyncState(),recipe('9'),fccDraft(recipe('9')).draft);
 state.conflicts=[{externalId:id,recipeId:'rcp_1',version:2,title:'Soup',at:1}];state.cursor='2026-12-01T03:00:00Z';
 const applied=applyPull(useRemote(state,id),page([{...remote(),externalId:null}]),[recipe()],{newId:()=>{throw new Error('must reuse existing identity');}});
 assert.equal(applied.saves[0].id,id);assert.equal(applied.saves[0].servings,'6');
});

test('the worker drains all pages and refuses repeated progress',async()=>{
 const f=fixture();let calls=0;
 f.io.request=async()=>++calls===1?page([remote()],{cursor:'v1:first',hasMore:true}):page([]);
 await createSyncWorker(f.io).sync();assert.equal(calls,2);assert.equal(f.library.size,1);
 f.io.request=async()=>page([],{cursor:f.state.cursor,hasMore:true});await assert.rejects(createSyncWorker(f.io).sync(),/repeated sync page/);
});

test('unpairing while a request is in flight never restores the old connection',async()=>{
 const f=fixture();let release,entered;const wait=new Promise(resolve=>{entered=resolve;});
 f.io.request=async()=>{entered();return new Promise(resolve=>{release=()=>resolve(page([remote()]));});};
 const run=createSyncWorker(f.io).sync();await wait;f.state=emptySyncState();release();await assert.rejects(run,/connection changed/);assert.equal(f.state.pairing,null);assert.equal(f.library.size,0);
});

test('an edit or deletion completing during a native pull write wins over the downloaded copy',async()=>{
 for(const deleted of [false,true]){
  const f=fixture();f.state.known[id]={recipeId:'rcp_1',version:1,updatedAt:''};f.library.set(id,recipe());
  f.io.request=async()=>page([remote()]);let first=true;const write=f.io.write;
  f.io.write=async value=>{if(first){first=false;f.state=deleted?queueDelete(f.state,id):queueRecipe(f.state,recipe('9'),fccDraft(recipe('9')).draft);}await write(value);};
  await createSyncWorker(f.io).sync();
  assert.ok(f.state.pending[id]);assert.equal(deleted?f.library.has(id):f.library.get(id).servings,deleted?false:'9');
 }
});

test('phone revision numbers remain monotonic after the device clock moves backwards',()=>{
 const state=emptySyncState(),future=Date.now()+60000;state.known[id]={recipeId:'rcp_1',version:1,updatedAt:'',phoneUpdatedAt:future};
 const edited=queueRecipe(state,recipe(),fccDraft(recipe()).draft);assert.equal(edited.pending[id].updatedAt,future+1);
 assert.equal(queueDelete(state,id,1).pending[id].updatedAt,future+1);
});

test('local deletion failures do not advance the cursor or acknowledge the deleted version',async()=>{
 const f=fixture();f.library.set(id,recipe());f.state.known[id]={recipeId:'rcp_1',version:1,updatedAt:''};
 f.io.request=async()=>page([],{deleted:[{externalId:id,recipeId:'rcp_1'}]});
 f.io.remove=async()=>{throw new Error('storage locked');};
 await assert.rejects(createSyncWorker(f.io).sync(),/storage locked/);assert.equal(f.state.cursor,null);assert.equal(f.state.known[id].version,1);assert.equal(f.library.size,1);
});

function journalFixture() {
 const f=fixture(), changes=new Map();
 const commit=(value,deleted=false)=>{
  if(deleted)f.library.delete(value.id);else f.library.set(value.id,value);
  changes.set(value.id,{id:value.id,revision:crypto.randomUUID(),at:Date.now(),deleted,title:value.title,...(!deleted?{recipe:structuredClone(value)}:{})});
 };
 f.io.journal={
  list:async()=>[...changes.values()].map(({recipe,...metadata})=>metadata),
  read:async ids=>[...changes.values()].filter(row=>ids.includes(row.id)).map(row=>structuredClone(row)),
  track:async ids=>{for(const id of ids)if(!changes.has(id)){const value=f.library.get(id);changes.set(id,{id,revision:crypto.randomUUID(),at:Date.now(),deleted:!value,title:value?.title,...(value?{recipe:structuredClone(value)}:{})});}},
  acknowledge:async receipts=>{for(const {id,revision}of receipts)if(changes.get(id)?.revision===revision)changes.delete(id);},
 };
 const write=f.io.write,remove=f.io.remove;
 f.io.write=async value=>{if(changes.has(value.id))return false;await write(value);return true;};
 f.io.remove=async id=>{if(changes.has(id))return false;await remove(id);return true;};
 f.io.request=async(_url,_token,path,body)=>path.endsWith('/push')?{results:body.recipes.map(item=>({externalId:item.externalId,status:item.deletedAt?'deleted':'updated',recipeId:'rcp_1',version:2}))}:page();
 return {...f,changes,commit};
}

test('durable journal hydrates payloads in batches and clears only acknowledged revisions',async()=>{
 const f=journalFixture();f.commit(recipe());
 await createSyncWorker(f.io).sync();
 assert.equal(f.changes.size,0);assert.equal(Object.keys(f.io.load().pending).length,0);
 assert.equal(f.io.load().known[id].version,2);
});

test('a local edit during a journal-backed push is retained and sent as a later revision',async()=>{
 const f=journalFixture();f.commit(recipe());let pushes=0;
 const request=f.io.request;
 f.io.request=async(...args)=>{if(args[2].endsWith('/push')&&++pushes===1)f.commit(recipe('9'));return request(...args);};
 await createSyncWorker(f.io).sync();
 assert.equal(pushes,2);assert.equal(f.library.get(id).servings,'9');assert.equal(f.changes.size,0);
});

test('server acknowledgement persisted before journal cleanup is safe after a restart',async()=>{
 const f=journalFixture();f.commit(recipe());const acknowledge=f.io.journal.acknowledge;let fail=true,pushes=0;
 f.io.journal.acknowledge=async receipts=>{if(receipts.length&&fail){fail=false;throw new Error('disk busy');}return acknowledge(receipts);};
 const request=f.io.request;f.io.request=async(...args)=>{if(args[2].endsWith('/push'))pushes++;return request(...args);};
 await assert.rejects(createSyncWorker(f.io).sync(),/disk busy/);
 assert.ok(f.io.load().settled[id]);assert.equal(f.changes.size,1);
 await createSyncWorker(f.io).sync();assert.equal(pushes,1);assert.equal(f.changes.size,0);
});

test('journal guards prevent an incoming pull from replacing a newly committed phone edit',async()=>{
 const f=journalFixture();f.library.set(id,recipe());f.io.save({...f.io.load(),known:{[id]:{recipeId:'rcp_1',version:1,updatedAt:''}}});
 const request=f.io.request;let first=true;
 f.io.request=async(...args)=>{if(args[2].endsWith('/pull')&&first){first=false;f.commit(recipe('9'));return page([remote()]);}return request(...args);};
 await createSyncWorker(f.io).sync();assert.equal(f.library.get(id).servings,'9');assert.equal(f.changes.size,0);
});
