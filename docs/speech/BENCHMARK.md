# Developer CPU benchmark — December 30, 2026

This is a reproducible native-core proof of concept, not an Android support or
commercial accuracy/performance certification. Both model downloads matched
the pinned upstream LFS SHA-256 and byte counts.

Host: Intel(R) Core(TM) i5-10500H CPU @ 2.50GHz. Linux x86_64, kernel 7.0.0-56-generic, glibc 2.43.
Compiler: GCC 15.2.0; CMake 3.31.6; pinned whisper.cpp v1.9.6 CPU-only,
at most four threads, no GPU/OpenMP. No runtime network was available to the
sandboxed probe. The measured executable accepts only a model path and local
PCM; it contains no server, download or recognition-provider interface.

Corpus: four short project-authored phrases, synthesized with the host
FFmpeg/libflite `slt` voice, plus three seconds of digital silence. No human or
household microphone recordings were collected. PCM is 16 kHz, mono, signed
16-bit. Each process is a cold model/context initialization; there is no warm
persistent model. Timings exclude fixture generation and the developer checksum
pass, and do not include Android capture, hashing, UI or Java/JNI overhead. Peak
RSS is the process high-water mark measured with `wait4`, not whole-phone RAM.

| Case | Model | Audio seconds | Cold seconds | Real-time factor | Peak RSS MiB |
| --- | --- | ---: | ---: | ---: | ---: |
| fractions | base.en | 3.975 | 2.064 | 0.519 | 235.2 |
| fractions | base.en-q5_1 | 3.975 | 2.483 | 0.625 | 151.2 |
| temperature | base.en | 3.69 | 1.996 | 0.541 | 235.4 |
| temperature | base.en-q5_1 | 3.69 | 2.21 | 0.599 | 151.3 |
| ingredients | base.en | 3.145 | 1.917 | 0.61 | 234.8 |
| ingredients | base.en-q5_1 | 3.145 | 1.955 | 0.621 | 151.2 |
| command-words-as-text | base.en | 2.98 | 3.116 | 1.046 | 235.2 |
| command-words-as-text | base.en-q5_1 | 2.98 | 2.189 | 0.735 | 151.3 |
| silence | base.en | 3.0 | 0.004 | 0.001 | 17.9 |
| silence | base.en-q5_1 | 3.0 | 0.007 | 0.002 | 17.9 |

## Quantity correctness and decision

Base English recognized the temperature, duration, grams/ounces and command-word
phrases, but failed the first quantity in the fraction phrase:

> Add 1 1-1-1-1-2 cups of flour and 2 teaspoons of baking powder.

The quantized candidate returned:

> Add 1.5 cups of flour and 2 teaspoons of baking powder.

Both models returned no text for silence. Command words were returned as text;
no timer or navigation action was invoked. See `BENCHMARK-RESULTS.json` for all
references, exact transcripts and measured results.

There are seven numeric targets in this tiny corpus (two fraction/ingredient
amounts, temperature and time, two weights and one timer duration). Manual
inspection found 6/7 correct for Base English and 7/7 for Q5_1. This sample is
too small and synthetic to estimate production numerical accuracy. It does
not meet the handoff's representative-corpus or p95 command-latency gates.
No warm/thermal/battery, accent, kitchen-noise, Fire, Galaxy or long-dictation
measurements were performed.

Keep Base English as an experimental baseline only; do not promote either model
to a commercially supported default from this result. Mandatory editable review
is essential, and production model choice remains gated on actual phone tests.

## Reproduce

Build `speech-probe` from `android/speech-native/src/main/cpp` using a normal
Linux C/C++ compiler and CMake/Ninja (developer tool only):

```sh
cmake -S android/speech-native/src/main/cpp -B work/speech-host -G Ninja \
  -DCMAKE_BUILD_TYPE=Release
cmake --build work/speech-host --target speech-probe -j 3
python3 tools/speech/benchmark.py
```

Obtain only the exact two manifest artifacts into `work/speech-upstream/`.
The benchmark verifies each against the manifest before running. It deliberately
does not download automatically. A first CMake build needs network for the pinned
archive; subsequent cached native inference needs none. This run used locally
extracted GCC packages because the host lacked a C++ compiler; no system packages
were installed. Results and generated synthetic PCM are kept under
`work/speech-benchmark/`.
