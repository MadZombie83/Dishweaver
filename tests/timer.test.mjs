import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clock, stepTimer } from '../src/lib/timer.ts';

test('the first real duration in a step becomes a timer', () => {
  assert.deepEqual(stepTimer('Bake for 20-25 minutes.'), { ms: 20 * 60000, label: '20 min' });
  assert.deepEqual(stepTimer('Simmer for 1 hour 30 minutes, stirring.'), { ms: 90 * 60000, label: '1 hr 30 min' });
  assert.deepEqual(stepTimer('Rest 1.5 hours.'), { ms: 90 * 60000, label: '1 hr 30 min' });
  assert.deepEqual(stepTimer('Toast the seeds for 45 seconds.'), { ms: 45000, label: '45 sec' });
  assert.deepEqual(stepTimer('Cook 20 minutes, then broil 2-3 minutes.'), { ms: 20 * 60000, label: '20 min' });
});

test('wording without a usable time is not turned into a timer', () => {
  for (const step of ['Add 2 cloves garlic and stir.', 'Preheat the oven to 400°F.', 'Season, then serve.', 'Marinate for 6 hours.']) {
    assert.equal(stepTimer(step), null, step);
  }
});

test('the countdown reads as minutes and seconds, and as hours past an hour', () => {
  assert.equal(clock(65000), '1:05');
  assert.equal(clock(500), '0:01');
  assert.equal(clock(0), '0:00');
  assert.equal(clock(-2000), '0:00');
  assert.equal(clock(3725000), '1:02:05');
});
