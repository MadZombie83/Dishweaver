import test from 'node:test';
import assert from 'node:assert/strict';
import { fccOrigin } from '../src/lib/fcc-url.ts';
import { emptySyncState, loadSyncState, saveSyncState, pairingFromText, pairingToText, queueRecipe, applyPushResults, useRemote } from '../src/lib/fcc-sync.ts';
import { recipeIdSchema, recipeCollectionsWithinBounds } from '../src/lib/recipe.ts';

const id='11111111-1111-1111-1111-111111111111';
test('all new pairing formats enforce HTTPS and reject embedded credentials',()=>{
 for(const url of ['http://fcc.example','ftp://fcc.example','https://user:password@fcc.example']){
  assert.equal(pairingFromText(pairingToText({url,token:'a'.repeat(32)})),null);
 }
 assert.equal(fccOrigin('fcc.example/settings'),'https://fcc.example');
 assert.throws(()=>fccOrigin('http://fcc.example'),/https/);
 assert.throws(()=>fccOrigin('https://user:password@fcc.example'),/username or password/);
});

test('legacy pairing identities survive load, while journal snapshots stay out of Web Storage',()=>{
 const previous=globalThis.localStorage;let raw='';
 globalThis.localStorage={getItem:()=>raw,setItem:(_key,value)=>{raw=value;}};
 try{
  const state={...emptySyncState(),pairing:{url:'http://fcc.example',token:'b'.repeat(32)}};
  state.pending[id]={externalId:id,updatedAt:1,deletedAt:null,journalRevision:'revision-1',draft:{title:'Old soup',photo:'large-photo',ingredients:['large ingredients']},localRecipe:{title:'duplicate full snapshot'}};
  assert.equal(saveSyncState(state),true);assert.ok(!raw.includes('large-photo'));assert.ok(!raw.includes('duplicate full snapshot'));assert.ok(!raw.includes('b'.repeat(32)), 'pairing bearer token must not be in Web Storage');
  assert.equal(loadSyncState().pairing.url,'http://fcc.example');assert.equal(loadSyncState().pending[id].title,'Old soup');
  const theirs=useRemote(loadSyncState(),id);assert.equal(theirs.settled[id],'revision-1');
 }finally{if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});

test('validation rejects oversized collections and preserves established backup ID shapes',()=>{
 assert.equal(recipeCollectionsWithinBounds({ingredients:Array(10000).fill(null)}),false);
 assert.equal(recipeCollectionsWithinBounds({steps:Array(61).fill('step')}),false);
 assert.equal(recipeCollectionsWithinBounds({ingredients:['1 onion'],steps:['Cook.']}),true);
 assert.equal(recipeIdSchema.parse(id),id);
});

test('an unrecognized push status never clears an unsent local edit',()=>{
 const state=queueRecipe(emptySyncState(),{id,updatedAt:1},{title:'Soup'});
 const result=applyPushResults(state,[{externalId:id,status:'validation_error',recipeId:null,version:null}]);
 assert.ok(result.pending[id]);
});
