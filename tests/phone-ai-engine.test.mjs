import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectPhoneAiEngine } from '../src/lib/phone-ai-engine.ts';

test('Nano preferred; installed Qwen fallback; no download is ever started by selection', async () => {
  for (const nano of ['available','unavailable','downloadable','downloading']) {
    const calls=[];
    const bridge={aiStatus:async()=>{calls.push('nano');return {status:nano}},qwenStatus:async()=>{calls.push('qwen');return {status:'available'}},downloadQwen:()=>assert.fail('implicit download')};
    assert.equal(await selectPhoneAiEngine(bridge), nano==='available'?'nano':'qwen');
    assert.deepEqual(calls,nano==='available'?['nano']:['nano','qwen']);
  }
});
test('explicit Qwen test uses Qwen even when Nano is available', async () => {
  assert.equal(await selectPhoneAiEngine({aiStatus:()=>assert.fail('wrong engine'),qwenStatus:async()=>({status:'available'})},'qwen'),'qwen');
});
test('missing or partial Qwen download never becomes a ready engine', async () => {
  for(const status of ['unavailable','downloadable','downloading']) await assert.rejects(selectPhoneAiEngine({aiStatus:async()=>({status:'unavailable'}),qwenStatus:async()=>({status})}),/No recipe AI is ready/);
});
test('readiness failure permits installed fallback, but busy and cancelled Nano do not start Qwen', async () => {
  assert.equal(await selectPhoneAiEngine({aiStatus:async()=>{throw new Error('AICore failed')},qwenStatus:async()=>({status:'available'})}),'qwen');
  for (const code of ['AI_BUSY','AI_INTERRUPTED','AI_BACKGROUND']) await assert.rejects(selectPhoneAiEngine({aiStatus:async()=>{throw Object.assign(new Error(code),{code})},qwenStatus:()=>assert.fail('should not start a second engine')}),new RegExp(code));
});
test('explicit Nano test never disguises itself as Qwen', async()=>{
  await assert.rejects(selectPhoneAiEngine({aiStatus:async()=>({status:'unavailable'}),qwenStatus:()=>assert.fail('wrong engine')},'nano'),/Nano isn't ready/);
});
