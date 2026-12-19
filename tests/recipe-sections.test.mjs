import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cueSections, formatClock, parseClock, parseSectionJson, sectionSpeech } from '../src/lib/recipe-sections.ts';

const seg = (startMs, text) => ({ startMs, text });
const segments = [
  seg(0, 'Welcome back to my channel'),
  seg(5000, 'Today I have three recipes for you'),
  seg(10000, 'First up is garlic pasta'),
  seg(15000, 'Use two tablespoons of olive oil and three cloves of garlic'),
  seg(20000, 'Boil the pasta until tender then toss it in the pan'),
  seg(120000, 'Our next recipe is lemon chicken'),
  seg(125000, 'Use one cup of stock and two chicken breasts'),
  seg(130000, 'Bake the chicken for twenty minutes'),
  seg(240000, 'Third recipe is a quick salad'),
  seg(245000, 'Use two cups of lettuce and one lemon'),
  seg(250000, 'Toss the salad with the dressing and serve'),
];
const duration = 300000;

test('clock text is read as minutes and seconds, never guessed', () => {
  assert.equal(parseClock('0:45'), 45000);
  assert.equal(parseClock('2:30'), 150000);
  assert.equal(parseClock('1:02:03'), 3723000);
  assert.equal(parseClock('45'), 45000);
  assert.equal(parseClock(''), null);
  assert.equal(parseClock('1:75'), null);
  assert.equal(parseClock('two minutes'), null);
  assert.equal(formatClock(83000), '1:23');
  assert.equal(formatClock(1971000), '32:51');
});

test('spoken cues split a compilation into separate sections', () => {
  const sections = cueSections(segments, duration);
  assert.equal(sections.length, 3);
  assert.deepEqual(sections.map(section => [section.startMs, section.endMs]), [[0, 120000], [120000, 240000], [240000, 300000]]);
});

test('a single recipe is not split, and an early cue is ignored', () => {
  const oneRecipe = [seg(0, 'Next recipe is pasta'), seg(5000, 'Use two cups of flour'), seg(10000, 'Boil it'), seg(15000, 'Serve it')];
  assert.deepEqual(cueSections(oneRecipe, 20000), []);
  assert.deepEqual(cueSections([seg(0, 'Ingredients'), seg(5000, 'two cups of flour'), seg(20000, 'Boil it')], 30000), []);
});

test('section speech never includes another recipe', () => {
  const sections = cueSections(segments, duration);
  const chicken = sectionSpeech(segments, sections[1]);
  assert.match(chicken, /lemon chicken/);
  assert.match(chicken, /two chicken breasts/);
  assert.doesNotMatch(chicken, /olive oil|lettuce|Welcome back/);
});

test('valid phone-AI boundaries are accepted in order', () => {
  const json = JSON.stringify({ sections: [
    { startMs: 120000, endMs: 240000, title: 'Lemon chicken' },
    { startMs: 0, endMs: 120000, title: 'Garlic pasta' },
    { startMs: 240000, endMs: 300000, title: 'Quick salad' },
  ] });
  const parsed = parseSectionJson(json, segments, duration);
  assert.ok(parsed);
  assert.deepEqual(parsed.map(section => section.startMs), [0, 120000, 240000]);
  assert.equal(parsed[1].title, 'Lemon chicken');
});

test('invalid or overlapping phone-AI boundaries are refused', () => {
  assert.equal(parseSectionJson('not json', segments, duration), null);
  assert.equal(parseSectionJson(JSON.stringify({ sections: [{ startMs: 0, endMs: 300000, title: 'All' }] }), segments, duration), null);
  assert.equal(parseSectionJson(JSON.stringify({ sections: [
    { startMs: 0, endMs: 200000, title: 'A' },
    { startMs: 120000, endMs: 300000, title: 'B' },
  ] }), segments, duration), null);
  assert.equal(parseSectionJson(JSON.stringify({ sections: [
    { startMs: 0, endMs: 10000, title: 'Tiny' },
    { startMs: 120000, endMs: 300000, title: 'B' },
  ] }), segments, duration), null);
  assert.equal(parseSectionJson(JSON.stringify({ sections: [
    { startMs: 0, endMs: 120000, title: 'A' },
    { startMs: 120000, endMs: 240000, title: 'B' },
    { startMs: 240000, endMs: 300000, title: 'C' },
    { startMs: 300000, endMs: 300000, title: 'Empty' },
  ] }), segments, duration), null);
  assert.equal(parseSectionJson(JSON.stringify({ sections: [
    { startMs: 0, endMs: 120000 },
    { startMs: 120000, endMs: 900000 },
  ] }), segments, duration)?.at(-1).endMs, duration);
});
