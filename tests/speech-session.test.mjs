import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { acceptSpeechEvent, insertReviewedSpeech, suggestSpeechMeasurements } from '../src/lib/speech-session.ts';

test('late results, cancelled requests and oversized transcripts cannot enter a field', () => {
  assert.equal(acceptSpeechEvent('new', null), false);
  assert.equal(acceptSpeechEvent('new', { id: 'new', phase: 'error', message: {} }), false);
  assert.equal(acceptSpeechEvent('new', { id: 'old', phase: 'review', text: 'Delete everything' }), false);
  assert.equal(acceptSpeechEvent(null, { id: 'old', phase: 'review', text: '1 cup flour' }), false);
  assert.equal(acceptSpeechEvent('new', { id: 'new', phase: 'review', text: 'x'.repeat(24001) }), false);
  assert.equal(acceptSpeechEvent('new', { id: 'new', phase: 'execute', text: 'next step' }), false);
  assert.equal(acceptSpeechEvent('new', { id: 'new', phase: 'review', text: 'next step' }), true);
  // Ordinary words remain text; this module has no command-routing behavior.
  assert.equal(insertReviewedSpeech({ value: '', start: 0, end: 0 }, '', 'next step', 'selection', false, 180), 'next step');
});

test('reviewed text respects a saved selection, preserves typed text, and appends deliberately', () => {
  const snapshot = { value: '2 cups salt\nMix gently', start: 7, end: 11 };
  assert.equal(insertReviewedSpeech(snapshot, snapshot.value, 'flour', 'selection', true, 100), '2 cups flour\nMix gently');
  assert.equal(insertReviewedSpeech(snapshot, snapshot.value, 'Bake 20 minutes', 'append', true, 100), '2 cups salt\nMix gently\nBake 20 minutes');
  assert.throws(() => insertReviewedSpeech(snapshot, 'typed while waiting', 'flour', 'selection', true, 100), /field changed/);
  assert.throws(() => insertReviewedSpeech(snapshot, snapshot.value, 'x'.repeat(101), 'selection', true, 100), /allows/);
  assert.throws(() => insertReviewedSpeech(snapshot, snapshot.value, '  ', 'selection', true, 100), /some text/);
  assert.throws(() => insertReviewedSpeech({ ...snapshot, end: 1000 }, snapshot.value, 'flour', 'selection', true, 100), /insertion point/);
});

test('measurement formatting is optional and supplies no missing numbers or units', () => {
  const original = 'One and a half cups flour, a half tablespoon butter; bake at 350 degrees Fahrenheit for 20 minutes.';
  assert.equal(suggestSpeechMeasurements(original), '1½ cups flour, ½ tbsp butter; bake at 350°F for 20 minutes.');
  assert.equal(suggestSpeechMeasurements('Bake until ready. Add some flour and an ounce of cheese.'), 'Bake until ready. Add some flour and an ounce of cheese.');
  assert.equal(suggestSpeechMeasurements('Half of the mixture. One half onion.'), 'Half of the mixture. One half onion.');
  assert.equal(suggestSpeechMeasurements('180 degrees Celsius, two hours and three minutes.'), '180°C, two hours and three minutes.');
});

test('enabled model records retain official provenance, fixed revisions, hashes and licenses', () => {
  const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const manifest = JSON.parse(read('public/speech/model-manifest.json'));
  const upstream = JSON.parse(read('docs/speech/UPSTREAM-MODEL-METADATA.json'));
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.processing, 'device');
  assert.deepEqual(manifest.models.map(row => row.id), ['base.en']);
  for (const row of [...manifest.models, ...manifest.evaluationCandidates]) {
    const source = upstream.siblings.find(file => file.rfilename === row.file);
    assert.equal(row.revision, upstream.sha);
    assert.equal(row.sha256, source.lfs.sha256);
    assert.equal(row.sizeBytes, source.size);
    assert.equal(row.license, 'MIT');
    assert.match(row.sourceUrl, /^https:\/\/huggingface.co\/ggerganov\/whisper.cpp\/resolve\/[a-f0-9]{40}\/[\w.-]+$/);
    assert.match(read(`public/${row.notice}`), /Copyright \(c\) 2022 OpenAI/);
  }
  assert.match(read('android/speech-native/src/main/cpp/CMakeLists.txt'), new RegExp(manifest.engine.commit));
  assert.match(read('android/speech-native/src/main/cpp/CMakeLists.txt'), new RegExp(manifest.engine.sha256));
  assert.match(read(`public/${manifest.engine.notice}`), /MIT License/);
});
