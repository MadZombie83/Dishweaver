import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('alpha and beta ML Kit SDKs stay pinned to the validated versions', () => {
  const gradle = read('android/app/build.gradle');
  assert.match(gradle, /implementation 'com\.google\.mlkit:genai-prompt:1\.0\.0-beta4'/);
  assert.match(gradle, /implementation 'com\.google\.mlkit:genai-speech-recognition:1\.0\.0-alpha2'/);
  assert.doesNotMatch(gradle, /genai-(?:prompt|speech-recognition):\+/);
  assert.doesNotMatch(gradle, /genai-(?:prompt|speech-recognition):[^'\n]*\+/);
  assert.match(read('docs/SDK-GUARDRAILS.md'), /1\.0\.0-beta4/);
  assert.match(read('docs/SDK-GUARDRAILS.md'), /1\.0\.0-alpha2/);
});

test('SDK failure paths degrade gracefully instead of crashing or hanging the import', () => {
  const speech = read('android/app/src/main/java/app/reelcipe/cookbook/SpeechBridge.kt');
  assert.match(speech, /catch \(error: LinkageError\)[\s\S]*sdkFailure\(result\)/);
  assert.match(speech, /SPEECH_SDK_UNAVAILABLE/);
  const plugin = read('android/app/src/main/java/app/reelcipe/cookbook/LocalCookbookPlugin.java');
  assert.match(plugin, /speechSdkUnavailable\(int mode\)/);
  assert.match(plugin, /A speech SDK failure must not discard the text already read from the video/);
  const prompt = read('android/app/src/main/java/app/reelcipe/cookbook/OnDeviceRecipeAi.java');
  assert.match(prompt, /catch \(LinkageError error\)/);
  assert.match(prompt, /AI_SDK_UNAVAILABLE/);
});

test('the RECORD_AUDIO manifest explanation stays current for Play review', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const start = manifest.indexOf('<!--\n        Google\'s ML Kit speech recognition SDK is pinned');
  assert.ok(start >= 0, 'RECORD_AUDIO explanation exists');
  const comment = manifest.slice(start, manifest.indexOf('-->', start));
  assert.match(comment, /genai-speech-recognition:1\.0\.0-alpha2/);
  assert.match(comment, /RECORD_AUDIO/);
  assert.match(comment, /file transcription/i);
  assert.match(comment, /fromMic\(\)/);
  assert.match(comment, /AudioRecord/);
  assert.match(comment, /never leave the device/i);
  assert.match(comment, /explicit Start recording/);
  assert.match(comment, /cancellation\/backgrounding/);
  assert.match(comment, /SDK is unavailable[\s\S]*still import/i);
  assert.match(manifest, /<uses-permission android:name="android\.permission\.RECORD_AUDIO" \/>/);
});
