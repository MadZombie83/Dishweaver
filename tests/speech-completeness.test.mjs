import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partialAudioDraft, transcriptWarning, transcriptLimitWarning } from '../src/lib/speech-completeness.ts';
import { mergeSpeechTranscript } from '../src/lib/transcript-merge.ts';
import { recipeSchema } from '../src/lib/recipe.ts';
const draft={title:'Pudding',ingredients:[],steps:[],servings:'',time:'',sourceUrl:'',platform:'Text',creator:'',image:'',sourceText:''};

test('engine completion cannot hide truncation, errors or a missing completion signal', () => {
  assert.equal(transcriptWarning({completed:true,status:'complete'}),'');
  assert.equal(transcriptWarning({completed:true,status:'complete',truncated:true}),transcriptLimitWarning);
  for(const input of [{transcript:'Words'},{completed:false,status:'incomplete'},{completed:true,status:'error'},{completed:false,status:'timeout'}]) assert.match(transcriptWarning(input),/before completion/);
});
test('partial-audio status and warnings remain saveable and backward compatible', () => {
  const merged=mergeSpeechTranscript(draft,'Use one cup of milk. Stir and cook for 20 minutes.');
  const partial=partialAudioDraft(merged,transcriptLimitWarning);
  const saved=recipeSchema.parse(partial);
  assert.equal(saved.extractionStatus,'partial');
  assert.deepEqual(saved.extractionWarnings,[transcriptLimitWarning]);
  assert.equal(recipeSchema.parse(merged).extractionStatus,undefined);
  assert.equal(merged.extractionStatus,undefined);
});
test('the merge reads evidence after 12000 characters instead of quietly dropping later ingredients', () => {
  const input='Recipe introduction. '.repeat(610)+'Use two cups of milk. Stir and cook for twenty minutes.';
  assert.ok(input.length>12000&&input.length<16000);
  const merged=mergeSpeechTranscript(draft,input);
  assert.ok(merged.ingredients.some(line=>line.includes('two cups')));
  assert.equal(merged.extractionStatus,undefined);
});
test('merge-side text limits are marked partial too', () => {
  const merged=mergeSpeechTranscript(draft,'Use one cup of milk. Stir and cook. '.repeat(600));
  assert.equal(merged.extractionStatus,'partial');
  assert.ok(merged.extractionWarnings.includes(transcriptLimitWarning));
});

test('too many spoken ingredients stays partial rather than silently discarding the rest', () => {
  const transcript=Array.from({length:81},(_,index)=>`Use one cup of food${index}.`).join(' ');
  const merged=mergeSpeechTranscript(draft,transcript);
  assert.equal(merged.ingredients.length,80);
  assert.equal(merged.extractionStatus,'partial');
  assert.match(merged.extractionWarnings.join(' '),/more or longer ingredient/);
});

test('too many spoken method steps stays partial and does not count missing steps as added', () => {
  const transcript=Array.from({length:61},(_,index)=>`Stir the mixture in bowl ${index}.`).join(' ');
  const merged=mergeSpeechTranscript(draft,transcript);
  assert.equal(merged.steps.length,60);
  assert.equal(merged.extractionStatus,'partial');
  assert.match(merged.warnings.join(' '),/60 steps/);
  assert.doesNotMatch(merged.warnings.join(' '),/61 steps/);
});
