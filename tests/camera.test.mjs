import test from 'node:test';
import assert from 'node:assert/strict';
import { openCamera, cameraCapabilities, cameraValue, applyCameraControls } from '../src/lib/camera.ts';

test('selected camera is required, with no audio and a readable resolution', async () => {
  let request;
  const stream = {};
  const result = await openCamera({ getUserMedia: async c => { request = c; return stream; } }, 'telephoto');
  assert.equal(result.stream, stream);
  assert.equal(request.audio, false);
  assert.deepEqual(request.video.deviceId, { exact: 'telephoto' });
  assert.equal(request.video.width.ideal, 1920);
  assert.equal(result.fallback, false);
});

test('stale saved camera falls back to rear camera; denied permission never prompts twice', async () => {
  for (const name of ['NotFoundError', 'OverconstrainedError', 'NotAllowedError', 'NotReadableError']) {
    const calls = [];
    const media = { getUserMedia: async c => {
      calls.push(c);
      if (calls.length === 1) throw Object.assign(new Error('failure'), { name });
      return {};
    } };
    if (['NotFoundError', 'OverconstrainedError'].includes(name)) {
      assert.equal((await openCamera(media, 'old')).fallback, true);
      assert.deepEqual(calls[1].video.facingMode, { ideal: 'environment' });
    } else {
      await assert.rejects(openCamera(media, 'old'), { name });
      assert.equal(calls.length, 1);
    }
  }
});

test('closing during an unavailable-camera request does not open a fallback camera', async () => {
  let calls = 0;
  await assert.rejects(openCamera({ getUserMedia: async () => {
    calls++; throw Object.assign(new Error('gone'), { name: 'NotFoundError' });
  } }, 'old', () => true));
  assert.equal(calls, 1);
});

test('unsupported or invalid controls are omitted; fractional camera steps are clamped', () => {
  assert.deepEqual(cameraCapabilities({}), { zoom: undefined, focusDistance: undefined, focusMode: [] });
  assert.equal(cameraCapabilities({ getCapabilities() { throw new Error('unsupported'); } }).zoom, undefined);
  const caps = cameraCapabilities({ getCapabilities: () => ({ zoom: { min: 1, max: 8, step: 0.1 }, focusDistance: { min: 0, max: 0 }, focusMode: ['continuous', 2] }) });
  assert.deepEqual(caps.focusMode, ['continuous']);
  assert.equal(caps.focusDistance, undefined);
  assert.equal(cameraValue(1.26, caps.zoom), 1.3);
  assert.equal(cameraValue(100, caps.zoom), 8);
  assert.equal(cameraValue(-1, caps.zoom), 1);
  assert.equal(cameraValue(NaN, caps.zoom), 1);
});

test('camera controls reach track constraints and rejected settings remain visible to callers', async () => {
  let applied;
  await applyCameraControls({ applyConstraints: async c => { applied = c; } }, { zoom: 2, focusMode: 'continuous' });
  assert.deepEqual(applied, { advanced: [{ zoom: 2, focusMode: 'continuous' }] });
  await assert.rejects(applyCameraControls({ applyConstraints: async () => { throw new Error('unsupported'); } }, { zoom: 2 }), /unsupported/);
});
