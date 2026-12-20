import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftRecoveryKey, loadDraftRecovery, parseDraftRecovery, saveDraftRecovery } from '../src/lib/draft-recovery.ts';
import { recipeSchema } from '../src/lib/recipe.ts';

const draft = { title:'', ingredients:[], steps:[], servings:'', time:'', sourceUrl:'', platform:'Text', creator:'', image:'', sourceText:'' };
const session = () => ({version:1,savedAt:1,mode:'review',link:'',caption:'',incoming:'',draft:{...draft},ingredients:'1 cup milk\n',steps:'',audioStart:'0:30',audioEnd:'2:00',resumeAudio:false,pendingDrafts:[],pickDrafts:[],batchCount:1,batchIndex:1,saveCopy:false});
const store = () => { const map = new Map(); return { getItem:key=>map.get(key)??null, setItem:(key,value)=>map.set(key,value), removeItem:key=>map.delete(key) }; };

test('incomplete recipe edits and typed line breaks survive recovery without entering the cookbook', () => {
  const storage=store(), input=session();
  assert.equal(saveDraftRecovery(input,storage),true);
  const restored=loadDraftRecovery(storage);
  assert.equal(restored.ingredients,'1 cup milk\n');
  assert.equal(restored.audioStart,'0:30');
  assert.equal(restored.audioEnd,'2:00');
  assert.equal(recipeSchema.safeParse(restored.draft).success,false);
  assert.equal(restored.draft.title,'');
});

test('a completed automatic analysis attempt survives draft recovery but is stripped from cookbook data',()=>{
  const storage=store(), input=session();
  input.draft={...draft,title:'Eggs',ingredients:['1 egg'],steps:['Cook the egg.'],aiAttemptedFor:'120:01234567:89abcdef'};
  assert.equal(saveDraftRecovery(input,storage),true);
  const recovered=loadDraftRecovery(storage);
  assert.equal(recovered.draft.aiAttemptedFor,'120:01234567:89abcdef');
  assert.equal(recipeSchema.parse(recovered.draft).aiAttemptedFor,undefined);
});
test('signed media URLs are stripped while canonical sources and private covers survive', () => {
  const storage=store(), input=session();
  input.draft={...draft,sourceUrl:'https://www.tiktok.com/@cook/video/7690383268289481997?tracking=1',platform:'TikTok',image:'data:image/jpeg;base64,YQ==',audioUrl:'https://v16.tiktokcdn.com/video.mp4?secret=signed-token',audioPermission:true};
  input.resumeAudio=true;
  assert.equal(saveDraftRecovery(input,storage),true);
  const raw=storage.getItem(draftRecoveryKey), restored=loadDraftRecovery(storage);
  assert.doesNotMatch(raw,/signed-token|audioUrl/);
  assert.equal(restored.draft.sourceUrl,'https://www.tiktok.com/@cook/video/7690383268289481997');
  assert.equal(restored.draft.image,'data:image/jpeg;base64,YQ==');
  assert.equal(restored.resumeAudio,true);
});
test('video frame choices survive draft recovery without entering saved recipes', () => {
  const storage=store(), input=session(), first='data:image/jpeg;base64,YQ==', second='data:image/jpeg;base64,Yg==';
  input.draft={...draft,title:'Video soup',ingredients:['1 cup stock'],steps:['Simmer.'],image:first,coverChoices:[first,'https://example.test/frame.jpg',second],coverIndex:1};
  assert.equal(saveDraftRecovery(input,storage),true);
  const recovered=loadDraftRecovery(storage);
  assert.deepEqual(recovered.draft.coverChoices,[first,second]);
  assert.equal(recovered.draft.coverIndex,1);
  assert.equal(recovered.draft.image,second);
  const saved=recipeSchema.parse(recovered.draft);
  assert.equal(saved.coverChoices,undefined);
  assert.equal(saved.coverIndex,undefined);
});
test('a recovered batch keeps the remaining recipes, picker and update-or-copy choice', () => {
  const input=session();
  input.pendingDrafts=[{...draft,title:'Next recipe'}];
  input.pickDrafts=[{...draft,title:'Website choice',image:'https://example.com/expiring.jpg'}];
  input.batchCount=3; input.batchIndex=2; input.saveCopy=true;
  const restored=parseDraftRecovery(JSON.stringify(input));
  assert.equal(restored.pendingDrafts[0].title,'Next recipe');
  assert.equal(restored.pickDrafts[0].image,'');
  assert.equal(restored.batchIndex,2);
  assert.equal(restored.saveCopy,true);
});
test('storage failure preserves the previous snapshot and returns a visible-failure signal', () => {
  const storage=store();
  saveDraftRecovery(session(),storage);
  const before=storage.getItem(draftRecoveryKey);
  const failed={...storage,setItem:()=>{throw new Error('quota');}};
  assert.equal(saveDraftRecovery({...session(),ingredients:'new text'},failed),false);
  assert.equal(storage.getItem(draftRecoveryKey),before);
});
test('unsafe restart imports, corrupt data, wrong versions and oversized edits are not resumed', () => {
  for(const input of ['{bad','null',JSON.stringify({...session(),version:2}),JSON.stringify({...session(),mode:'import',link:'https://127.0.0.1/recipe'}),JSON.stringify({...session(),ingredients:'x'.repeat(50001)})]) assert.equal(parseDraftRecovery(input),null);
  const restored=parseDraftRecovery(JSON.stringify({...session(),draft:{...draft,sourceUrl:'javascript:alert(1)',platform:'TikTok'}}));
  assert.equal(restored.draft.sourceUrl,'');
  assert.equal(restored.draft.platform,'Text');
});
test('explicit dismissal clears recovery but does not touch any other stored data', () => {
  const storage=store(); storage.setItem('cookbook-marker','keep');
  saveDraftRecovery(session(),storage);
  assert.equal(saveDraftRecovery(null,storage),true);
  assert.equal(loadDraftRecovery(storage),null);
  assert.equal(storage.getItem('cookbook-marker'),'keep');
});
