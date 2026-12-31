#!/usr/bin/env python3
"""Developer-only synthetic corpus; no microphone, household recordings or network.

Build speech-probe with the pinned CMake project first. Models live only in work/.
This cold-start test is not an Android performance or commercial release gate.
"""
import hashlib
import json
import os
from pathlib import Path
import platform
import subprocess
import time

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / 'work' / 'speech-benchmark'
WORK.mkdir(exist_ok=True)
PHRASES = [
    ('fractions', 'Add one and a half cups of flour and two teaspoons of baking powder.'),
    ('temperature', 'Bake at three hundred fifty degrees Fahrenheit for twenty minutes.'),
    ('ingredients', 'Add thirty grams of butter and four ounces of cheese.'),
    ('command-words-as-text', 'Next step. Set a timer for fifteen minutes.'),
    ('silence', ''),
]
manifest = json.loads((ROOT / 'public/speech/model-manifest.json').read_text())
result = {'scope': 'Developer CPU probe; synthetic quiet English only. No phone support claim.',
          'platform': platform.platform(), 'processor': platform.processor(),
          'engine': manifest['engine'], 'runs': []}
for name, text in PHRASES:
    pcm = WORK / f'{name}.pcm'
    if text:
        words = WORK / f'{name}.txt'
        words.write_text(text)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i',
                        f'flite=textfile={words}:voice=slt', '-ar', '16000', '-ac', '1',
                        '-f', 's16le', str(pcm)], check=True)
    else:
        pcm.write_bytes(bytes(16000 * 2 * 3))
    duration = pcm.stat().st_size / 32000
    for model in manifest['models'] + manifest['evaluationCandidates']:
        artifact = ROOT / 'work/speech-upstream' / model['file']
        assert artifact.stat().st_size == model['sizeBytes']
        with artifact.open('rb') as model_bytes:
            assert hashlib.file_digest(model_bytes, 'sha256').hexdigest() == model['sha256']
        out, err = WORK / 'stdout.txt', WORK / 'stderr.txt'
        started = time.monotonic()
        with out.open('w') as stdout, err.open('w') as stderr:
            child = subprocess.Popen([str(ROOT / 'work/speech-host/speech-probe'), str(artifact), str(pcm)], stdout=stdout, stderr=stderr)
            _, status, usage = os.wait4(child.pid, 0)
            child.returncode = os.waitstatus_to_exitcode(status)
        elapsed = time.monotonic() - started
        transcript = out.read_text().strip()
        run = {'case': name, 'reference': text, 'model': model['id'], 'durationSeconds': round(duration, 3),
               'coldSeconds': round(elapsed, 3), 'realTimeFactor': round(elapsed / duration, 3),
               'peakRssMiB': round(usage.ru_maxrss / 1024, 1), 'exitCode': child.returncode,
               'transcript': transcript, 'error': err.read_text().strip()}
        result['runs'].append(run)
        (WORK / 'results.json').write_text(json.dumps(result, indent=2) + '\n')
        print(json.dumps(run), flush=True)
        if child.returncode != 0 or name == 'silence' and transcript:
            raise SystemExit('Native benchmark failed; inspect results before shipment.')
