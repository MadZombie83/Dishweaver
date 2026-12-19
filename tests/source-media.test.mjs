import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeSpeechTranscript, parseSpokenRecipe } from '../src/lib/transcript-merge.ts';
import { mediaRefusedWarning } from '../src/lib/recipe-warnings.ts';
import { publicTikTokCaption, publicTikTokDownload } from '../src/lib/tiktok.ts';
import { facebookDownloadFromHtml } from '../src/lib/facebook.ts';
import { recipeSchema } from '../src/lib/recipe.ts';

// Verbatim advanced-mode output recorded on the Galaxy S26+ diagnostic; not a recipe fixture.
const advancedTranscript = 'Use one and a half cups of milk, two tablespoons of sugar, and one quarter teaspoon of salt.\n stir then cook for 20 minutes';
const basicTranscript = 'Use one and a half cups of milk, 2 tbsp. Of sugar and 1/4 teaspoon of salt.\n Stir, then cook for 20 minutes.';
const source = 'https://www.tiktok.com/@cook/video/7690383268289481997';
const blank = { title: 'Untitled recipe', ingredients: [], steps: [], servings: '', time: '', sourceUrl: source, platform: 'TikTok', creator: 'cook', image: '', sourceText: '' };

test('spoken amounts are read as said, including number words and fractions', () => {
  const advanced = parseSpokenRecipe(advancedTranscript);
  assert.deepEqual(advanced.ingredients, ['one and a half cups of milk', 'two tablespoons of sugar', 'one quarter teaspoon of salt']);
  assert.deepEqual(advanced.steps, ['stir then cook for 20 minutes']);
  const basic = parseSpokenRecipe(basicTranscript);
  assert.deepEqual(basic.ingredients, ['one and a half cups of milk', '2 tbsp of sugar', '1/4 teaspoon of salt']);
  assert.equal(basic.steps.length, 1);
});

test('a transcript fills an empty draft, keeps provenance and stays saveable', () => {
  const result = mergeSpeechTranscript(blank, advancedTranscript);
  assert.equal(result.ingredients.length, 3);
  assert.equal(result.steps.length, 1);
  assert.match(result.method, /on-device speech transcript/);
  assert.match(result.sourceText, /Spoken audio \(on-device transcript\)/);
  assert.match(result.warnings.join(' '), /Added from the post's audio: 3 ingredients and 1 step/);
  assert.match(result.warnings.join(' '), /can mishear amounts/);
  assert.equal(recipeSchema.safeParse(result).success, true);
  assert.equal(blank.ingredients.length, 0);
});

test('a complete caption is never replaced by speech', () => {
  const draft = { ...blank, title: 'Milk pudding', ingredients: ['1 cup milk'], steps: ['Stir and chill.'], sourceText: 'Caption\n1 cup milk' };
  const result = mergeSpeechTranscript(draft, advancedTranscript);
  assert.deepEqual(result.ingredients, draft.ingredients);
  assert.deepEqual(result.steps, draft.steps);
  assert.match(result.warnings.join(' '), /reference transcript only/);
  assert.match(result.sourceText, /Spoken audio/);
});

test('conflicting amounts are reported and never averaged or overwritten', () => {
  const draft = { ...blank, ingredients: ['3 tbsp sugar'], steps: [] };
  const result = mergeSpeechTranscript(draft, advancedTranscript);
  assert.equal(result.ingredients[0], '3 tbsp sugar');
  assert.equal(result.ingredients.includes('two tablespoons of sugar'), false);
  assert.match(result.warnings.join(' '), /Ingredient details differ for "sugar"/);
  assert.match(result.warnings.join(' '), /3 tbsp sugar/);
  assert.equal(result.extractionStatus,'partial');
  assert.equal(result.ingredients.some(line => /teaspoons? of salt/.test(line)), true);
});

test('duplicate ingredients from the audio are not repeated', () => {
  const draft = { ...blank, ingredients: ['two tablespoons of sugar'], steps: [] };
  const result = mergeSpeechTranscript(draft, advancedTranscript);
  assert.equal(result.ingredients.filter(line => /sugar/.test(line)).length, 1);
  assert.equal(result.ingredients.length, 3);
});

test('music or speech without amounts adds nothing and says so', () => {
  const result = mergeSpeechTranscript(blank, 'La la la, follow for more recipes. Enjoy the music.');
  assert.deepEqual(result.ingredients, []);
  assert.deepEqual(result.steps, []);
  assert.match(result.warnings.join(' '), /no ingredient amounts or cooking steps/);
  assert.equal(recipeSchema.safeParse(result).success, false);
});

test('empty audio is reported instead of producing a recipe', () => {
  const result = mergeSpeechTranscript(blank, '   ');
  assert.deepEqual(result.ingredients, []);
  assert.match(result.warnings.join(' '), /no recognizable speech/);
});

test('a long transcript is shortened only with an explicit warning and a bounded source text', () => {
  const draft = { ...blank, sourceText: 'x'.repeat(23900) };
  const result = mergeSpeechTranscript(draft, advancedTranscript.repeat(40));
  assert.ok(result.sourceText.length <= 24000);
  assert.match(result.warnings.join(' '), /shortened to fit the source text limit/);
});

test('an amount spoken without a food name is left out and reported', () => {
  const heard = 'One egg. 2/3 cup of all-purpose flour. A cup. 1/3 cup. A teaspoon of baking soda.';
  const parsed = parseSpokenRecipe(heard);
  assert.deepEqual(parsed.ingredients, ['One egg', '2/3 cup of all-purpose flour', 'A teaspoon of baking soda']);
  assert.equal(parsed.unnamed, 2);
  const result = mergeSpeechTranscript(blank, heard);
  assert.equal(result.ingredients.some(line => /^a cup$/i.test(line)), false);
  assert.match(result.warnings.join(' '), /2 amounts without naming the ingredient/);
});

test('the speech engine that read the audio is named, and the basic one is flagged', () => {
  const advanced = mergeSpeechTranscript(blank, advancedTranscript, 'advanced');
  assert.match(advanced.method, /\(advanced engine\)/);
  assert.equal(advanced.warnings.some(warning => /basic speech engine/.test(warning)), false);
  const basic = mergeSpeechTranscript(blank, advancedTranscript, 'basic');
  assert.match(basic.method, /\(basic engine\)/);
  assert.match(basic.warnings.join(' '), /basic speech engine/);
});

const item = (video) => ({ __DEFAULT_SCOPE__: { 'webapp.video-detail': { itemInfo: { itemStruct: { id: '7690383268289481997', desc: 'Caption', author: { uniqueId: 'cook' }, video } } } } });

test('only the creator-offered download file is accepted from post data', () => {
  assert.deepEqual(publicTikTokDownload(item({ downloadAddr: 'https://v16-webapp-prime.tiktokcdn.com/abc/video.mp4?a=1' }), source), { url: 'https://v16-webapp-prime.tiktokcdn.com/abc/video.mp4?a=1' });
  assert.deepEqual(publicTikTokDownload(item({ playAddr: 'https://v16-webapp-prime.tiktokcdn.com/abc/video.mp4' }), source), null);
  assert.deepEqual(publicTikTokDownload(item({}), source), null);
});

test('the reflow detail scope supplies both caption and creator-offered download', () => {
  const reflow = { __DEFAULT_SCOPE__: { 'webapp.reflow.video.detail': { statusCode: 0, itemInfo: { itemStruct: { id: '7690383268289481997', desc: 'Ingredients: 1 egg', author: { uniqueId: 'cook' }, video: { downloadAddr: 'https://v16.tiktokcdn.com/abc.mp4' } } } } } };
  assert.deepEqual(publicTikTokDownload(reflow, source), { url: 'https://v16.tiktokcdn.com/abc.mp4' });
  const caption = publicTikTokCaption(reflow, source);
  assert.equal(caption?.text, 'Ingredients: 1 egg'); assert.equal(caption?.creator, 'cook');
});

test('the post length travels with the offered download so long posts are refused before fetching', () => {
  const address = 'https://v16.tiktokcdn.com/a.mp4';
  assert.deepEqual(publicTikTokDownload(item({ downloadAddr: address, duration: 1971 }), source), { url: address, durationMs: 1971000 });
  assert.deepEqual(publicTikTokDownload(item({ downloadAddr: address, duration: 58 }), source), { url: address, durationMs: 58000 });
  assert.deepEqual(publicTikTokDownload(item({ downloadAddr: address, duration: -1 }), source), { url: address });
  assert.deepEqual(publicTikTokDownload(item({ downloadAddr: address, duration: 1e9 }), source), { url: address });
});

test('a Facebook reel embed offers its public video for on-device reading', () => {
  const embed = '<script>{"video":{"hd_src":"https:\\/\\/video.fbcdn.net\\/hd.mp4?x=1","sd_src":"https:\\/\\/video.fbcdn.net\\/sd.mp4?x=1"}}</script>';
  assert.deepEqual(facebookDownloadFromHtml(embed), { url: 'https://video.fbcdn.net/sd.mp4?x=1' });
  assert.deepEqual(facebookDownloadFromHtml('<script>{"hd_src":"https:\\/\\/video.fbcdn.net\\/hd.mp4"}</script>'), { url: 'https://video.fbcdn.net/hd.mp4' });
  for (const unsafe of [
    '',
    '<script>{}</script>',
    '<script>{"sd_src":"http:\\/\\/video.fbcdn.net\\/sd.mp4"}</script>',
    '<script>{"sd_src":"https:\\/\\/evil.test\\/sd.mp4"}</script>',
    '<script>{"sd_src":"https:\\/\\/user:pass@video.fbcdn.net\\/sd.mp4"}</script>',
    '<script>{"sd_src":"https:\\/\\/video.fbcdn.net:8443\\/sd.mp4"}</script>',
  ]) assert.equal(facebookDownloadFromHtml(unsafe), null, unsafe);
});

test('unsafe, foreign and unusable media addresses are rejected', () => {
  for (const downloadAddr of [
    'http://v16.tiktokcdn.com/abc.mp4',
    'https://user:pass@v16.tiktokcdn.com/abc.mp4',
    'https://v16.tiktokcdn.com:8443/abc.mp4',
    'https://tiktokcdn.com.evil.test/abc.mp4',
    'https://127.0.0.1/abc.mp4',
    'https://evil.test/abc.mp4',
    '',
  ]) assert.equal(publicTikTokDownload(item({ downloadAddr }), source), null, downloadAddr);
  const otherPost = { __DEFAULT_SCOPE__: { 'webapp.video-detail': { itemInfo: { itemStruct: { id: '7688501992087473439', desc: 'Caption', privateItem: true, video: { downloadAddr: 'https://v16.tiktokcdn.com/abc.mp4' } } } } } };
  assert.equal(publicTikTokDownload(otherPost, source), null);
});

test('a refused TikTok video file points the cook to screenshots when the caption has no recipe', () => {
  const refused = "TikTok refused this post's media download (HTTP 403), so the audio wasn't read. The caption and slides were still used.";
  const guided = mediaRefusedWarning(refused, blank);
  assert.match(guided, /Take screenshots of the recipe in the video/);
  assert.match(guided, /choose them to read their printed text/);
  assert.equal(/caption and slides were still used/.test(guided), false);
  // A caption that already carries part of the recipe keeps the plain refusal.
  assert.equal(mediaRefusedWarning(refused, { ...blank, ingredients: ['1 cup milk'] }), refused);
  // Another failure, or another platform, keeps its own message.
  assert.equal(mediaRefusedWarning('The media download timed out.', blank), 'The media download timed out.');
  assert.equal(mediaRefusedWarning(refused, { ...blank, platform: 'Facebook' }), refused);
});
