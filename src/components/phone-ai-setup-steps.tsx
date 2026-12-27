/** Shared by Help and Phone AI so the download and opt-in instructions agree. */
export function PhoneAiSetupSteps() {
  return <div className="phone-ai-setup-steps">
    <p>Installing Dishweaver does not install Gemini Nano&apos;s model data. That data must be downloaded before Nano can analyze recipes. If Phone AI already says <strong>Installed and ready</strong>, the data is present and you can skip the download.</p>
    <ol>
      <li>Connect to the internet, preferably Wi-Fi, and open the chip icon (<strong>Phone AI settings</strong>). Readiness is checked when it opens; <strong>Check again</strong> refreshes it.</li>
      <li>If <strong>Model download needed</strong> is shown, tap <strong>Download model</strong> in the Gemini Nano section and keep Dishweaver open. Model size varies; allow enough free storage.</li>
      <li>Wait for <strong>Installed and ready</strong>. A download at 100% may still be preparing. Use <strong>Check again</strong> if needed.</li>
      <li><strong>Run device test</strong> is recommended. It checks sample recipe text on this phone and saves nothing.</li>
      <li>Turn on <strong>Automatic analysis</strong> to use the ready local engine during imports. Nano is preferred; Qwen is used when Nano is not ready. It is off by default. Downloading and testing do not turn it on.</li>
    </ol>
    <p>If Nano is unavailable, scroll to <strong>Qwen fallback</strong>, tap <strong>Download Qwen (1.12 GB)</strong> over Wi-Fi and keep Dishweaver open. Allow at least 1.4 GB of free storage. Wait through verification for <strong>Qwen installed and ready</strong>, then tap <strong>Test Qwen</strong>. Qwen needs a supported 64-bit phone with at least 6 GB RAM; S24 Ultra testing is pending. It also works offline after download. <strong>Resume Qwen download</strong> continues an interrupted transfer. Downloading does not enable Automatic analysis.</p>
    <p>No developer options, USB debugging, Gemini assistant app or API key is needed for this setup. Nano availability depends on the phone&apos;s Android/AICore support; the app running on Android 8 or newer does not guarantee Nano support.</p>
  </div>;
}
