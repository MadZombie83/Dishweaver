import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDownloadBytes, phoneAiDownloadView } from '../src/lib/phone-ai-download.ts';

test('waiting and unknown-size transfers never invent a percentage', () => {
  const waiting = phoneAiDownloadView('downloadable', null, true, null);
  assert.equal(waiting.label, 'Waiting for Android...');
  assert.equal(waiting.showProgress, true);
  assert.equal(waiting.percent, undefined);
  const transferring = phoneAiDownloadView('downloading', {totalBytes:0,downloadedBytes:150000000,complete:false}, true, null);
  assert.equal(transferring.percent, undefined);
  assert.equal(transferring.amount, '150 MB downloaded; total size unavailable');
});

test('known-size progress shows downloaded size and reserves 100 percent for completion', () => {
  const view = phoneAiDownloadView('downloadable', {totalBytes:1000000000,downloadedBytes:500000000,complete:false}, true, null);
  assert.equal(view.percent, 50);
  assert.equal(view.amount, '500 MB of 1 GB');
  assert.equal(phoneAiDownloadView('downloading',{totalBytes:100,downloadedBytes:100,complete:false},true,null).percent,99);
  assert.equal(phoneAiDownloadView('downloading',{totalBytes:100,downloadedBytes:120,complete:false},true,null).percent,99);
});

test('completed download is not confused with a ready model', () => {
  const preparing = phoneAiDownloadView('downloading', {totalBytes:100,downloadedBytes:100,complete:true}, true, null);
  assert.equal(preparing.phase, 'finalizing');
  assert.equal(preparing.percent, 100);
  assert.equal(preparing.label, 'Download complete; preparing model...');
  const ready = phoneAiDownloadView('available', null, false, null);
  assert.equal(ready.phase, 'ready');
  assert.equal(ready.label, 'Installed and ready');
});

test('SDK-managed downloads show indeterminate status without observed progress', () => {
  const view = phoneAiDownloadView('downloading',null,false,null);
  assert.equal(view.phase,'downloading');
  assert.equal(view.showProgress,true);
  assert.equal(view.percent,undefined);
});

test('failure and interrupted requests retain the last observed progress', () => {
  const progress = {totalBytes:1000,downloadedBytes:250,complete:false};
  for (const outcome of ['failed','interrupted']) {
    const view = phoneAiDownloadView('downloadable',progress,false,outcome);
    assert.equal(view.phase,outcome);
    assert.equal(view.percent,25);
    assert.equal(view.amount,'250 B of 1 KB');
  }
  assert.equal(phoneAiDownloadView('available',progress,false,'failed').phase,'ready');
});

test('idle states ignore stale completed progress', () => {
  const progress = {totalBytes:100,downloadedBytes:100,complete:true};
  assert.equal(phoneAiDownloadView('downloadable',progress,false,'complete').label,'Not downloaded');
  assert.equal(phoneAiDownloadView('unavailable',null,false,null).label,'Unavailable on this device');
  assert.equal(phoneAiDownloadView(undefined,null,false,null,true).label,'Checking...');
});

test('byte formatting and invalid native counters stay bounded', () => {
  assert.equal(formatDownloadBytes(1500000000),'1.5 GB');
  assert.equal(formatDownloadBytes(-5),'0 B');
  assert.equal(formatDownloadBytes(Infinity),'0 B');
  assert.equal(formatDownloadBytes(0.5),'1 B');
  const view=phoneAiDownloadView('downloading',{totalBytes:NaN,downloadedBytes:Infinity,complete:false},true,null);
  assert.equal(view.percent,undefined);
  assert.doesNotMatch(view.amount,/NaN|Infinity/);
});
