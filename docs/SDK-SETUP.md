# Android SDK setup on Windows

These steps are for the human operating this computer. Read Google's terms and
answer the license prompts yourself. This project does not automate acceptance.

## Use the Android Studio EXE you downloaded

The file `android-studio-rabbit1-windows.exe` in Downloads is the Windows Android
Studio installer. It is a valid alternative to the command-line tools ZIP below;
you do not need to download that ZIP as well.

1. Double-click the EXE and follow the installation prompts.
2. Launch Android Studio after installation and finish its Setup Wizard. Allow
   it to download the Android SDK components. Review any license prompts and
   accept them yourself only if you agree.
3. No emulator or virtual phone is needed for this project's APK build; testing
   will use your Galaxy. Skip optional virtual-device components when offered.
4. Tell Codex when setup has finished. It can check the installed SDK location
   and whether the app's required packages are available. If packages are missing,
   use Android Studio's SDK Manager to install Android SDK Platform 36, Android SDK
   Build-Tools 35.0.0, and Android SDK Platform-Tools. Use "Show Package Details"
   in the SDK Tools tab to select Build-Tools 35.0.0 if needed.

Reference: [Google's Windows installation guide](https://developer.android.com/studio/install).

## Alternative: Command-line tools ZIP

Use this route only if you prefer the smaller command-line tools instead of
Android Studio. The EXE route above does not require these ZIP extraction steps.

1. Download the **Windows command-line tools** from the
   [official Android Studio downloads page](https://developer.android.com/studio#command-tools).
   Review the terms before checking the acceptance box and downloading.
2. Tell Codex the downloaded ZIP's location. It can arrange the extracted folder
   inside the workspace's `work/android-sdk` directory. The resulting structure
   should contain `cmdline-tools/latest/bin/sdkmanager.bat`.
3. In an interactive PowerShell terminal, set `$sdk` to that SDK folder. Review
   and answer any license prompts personally when running the following commands:

```powershell
$sdk = 'C:\path\to\android-sdk'
& "$sdk\cmdline-tools\latest\bin\sdkmanager.bat" "--sdk_root=$sdk" --licenses
& "$sdk\cmdline-tools\latest\bin\sdkmanager.bat" "--sdk_root=$sdk" "platform-tools" "platforms;android-36" "build-tools;35.0.0"
```

No emulator is needed for an APK build. The computer already has JDK 21; SDK and
Gradle downloads still need network access. Gradle may request an additional SDK
package or license; stop and personally review any new terms.

The command-line tools route remains documented by Google, although the newer
Android CLI is now recommended in its documentation. Android Studio's SDK
Manager is also supported. Use the installed tool rather than mixing layouts.
References: [sdkmanager](https://developer.android.com/tools/sdkmanager),
[AGP 8.13 compatibility](https://developer.android.com/build/releases/agp-8-13-0-release-notes).

Once SDK setup is complete, return to this project's folder and run:

```powershell
.\build-apk.ps1 -SdkPath $sdk
```

The resulting APK is a locally signed **test build**, not a public release.
