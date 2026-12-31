# Test the optional Qwen fallback on Galaxy S24 Ultra

This is a new local fallback in 0.2.16-preview. The same APK includes **Take
photo** for printed recipes. The S24 Ultra has not been tested yet.
An APK build or emulator test cannot establish its speed, memory use, heat or
recipe accuracy on a real S24 Ultra. Nano availability is checked independently;
there is no switch that forces Google to offer Nano to an unsupported phone.

## For the tester

1. Export a recipe backup before updating. Install the 0.2.16-preview APK (the
   combined camera and Qwen build) over Dishweaver. Keep the existing app/data;
   do not uninstall it first.
2. Connect to Wi-Fi. Have at least 1.4 GB of free phone storage. Open the chip
   icon (**Phone AI settings**), then scroll to **Qwen fallback**.
3. Tap **Download Qwen (1.12 GB)**. This explicit download is required even if
   Nano or the Gemini assistant is already installed. Keep Dishweaver open.
   Wait through **Verifying Qwen download…** for **Qwen installed and ready**.
   If interrupted, use **Resume Qwen download**. Cancel stops the transfer;
   its partial file stays private so a later download can resume.
4. Tap **Test Qwen**. It runs a tiny egg-toast sample locally and saves nothing.
   Record the result and roughly how long it takes. A pass is not a guarantee
   that every recipe will extract correctly. If it fails, send the exact error.
5. Turn on **Automatic analysis** after a successful test. It is off by default;
   downloading and testing do not enable it. Nano is preferred when ready;
   otherwise the installed Qwen model handles recipe analysis.
6. Share a public cooking post to Dishweaver. Check the draft against the
   original for the title, ingredients, quantities, steps and cooking times.
   Save explicitly. Note any omissions, incorrect grouping, delay or crash.
7. For the offline check, open a saved recipe first, turn off Wi-Fi and mobile
   data, then run **Test Qwen** again. Restore your normal connections afterwards.
   A new live-link import still needs internet; this checks local inference.
8. Try cancelling a Qwen test, returning to the cookbook, closing/reopening
   Phone AI, and running the test again. Saved recipes should remain intact.
9. Optional: the same APK includes **Take photo** in **Read recipe image** for
   printed recipes. Use it if asked; it is not required for the Qwen checks.

No developer options, USB debugging, account, subscription or API key is needed.
Qwen does not request microphone access. Speech transcription is a separate
Google engine with its own setup; Android can require audio permission for
file transcription. That import path does not record the microphone. Separate optional dictation (experimental, 0.2.18-preview) has its own explicit recording controls and acceptance checks.

**Remove Qwen model** frees its installed weights without deleting recipes.
The model is excluded from cookbook exports and Android backups. Reinstalling
after removing app data requires downloading it again.

## Information to report

- Phone model and Android/One UI versions; Dishweaver version (0.2.16-preview is versionCode 64).
- Qwen download completion, any error, and sample test result/time.
- Offline sample result, cancellation/retry result, and whether imports show
  `on-device Qwen2.5` in their extraction method when Nano is unavailable.
- Public post URL plus exactly which source details the draft missed.
- Any crash, unusual heating or effect on saved recipes.

The test does not require sharing private recipes, account credentials or logs.
Downloading Qwen cannot unlock private posts or HTTP 403 media. It analyzes
available caption/OCR/transcript text; it does not watch inaccessible videos.
