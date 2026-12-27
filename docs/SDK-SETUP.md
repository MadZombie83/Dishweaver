# Android SDK setup

These are **computer build tools**, not the phone's Nano model download. End users
follow [Phone AI setup](PHONE-AI-SETUP.md) in Dishweaver; Android Studio and USB
debugging are not required to download a supported model and enable analysis.

Dishweaver builds an Android app with Capacitor. It does not produce a separate desktop or web release. You need Node.js, npm, JDK 21, Android SDK Platform 36, Android SDK Build-Tools 35.0.0 and Android SDK Platform-Tools.

Read Google's terms and answer license prompts yourself. This project does not automate acceptance.

## Install the SDK

### Android Studio

1. Download Android Studio from the [official Android Studio page](https://developer.android.com/studio).
2. Install it and open the SDK Manager.
3. In **SDK Platforms**, install **Android SDK Platform 36** (Android 16).
4. In **SDK Tools**, enable **Show Package Details** and install **Android SDK Build-Tools 35.0.0**, **Android SDK Platform-Tools** and the command-line tools.
5. No emulator is needed for the APK build. Test on an Android phone or use the browser checks.

### Command-line tools

Download the command-line tools from the [official Android Studio downloads page](https://developer.android.com/studio#command-tools). Extract the `cmdline-tools` folder under an Android SDK folder so the tools are at `cmdline-tools/latest/bin/`.

Linux or macOS:

```bash
export ANDROID_HOME="$HOME/Android/Sdk"
export JAVA_HOME="/path/to/jdk-21"
export ANDROID_USER_HOME="$HOME/.android"
SDKMANAGER="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
"$SDKMANAGER" --sdk_root="$ANDROID_HOME" --licenses
"$SDKMANAGER" --sdk_root="$ANDROID_HOME" "platform-tools" "platforms;android-36" "build-tools;35.0.0"
```

Windows PowerShell:

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:JAVA_HOME = "C:\Program Files\Java\jdk-21"
$env:ANDROID_USER_HOME = "$env:USERPROFILE\.android"
$sdkmanager = "$env:ANDROID_HOME\cmdline-tools\latest\bin\sdkmanager.bat"
& $sdkmanager "--sdk_root=$env:ANDROID_HOME" --licenses
& $sdkmanager "--sdk_root=$env:ANDROID_HOME" "platform-tools" "platforms;android-36" "build-tools;35.0.0"
```

Run the `--licenses` command first and accept only terms you agree to.

## Build and test

```bash
npm ci
npm test
npm run build
npx cap sync android
./android/gradlew -p android :app:testDebugUnitTest :app:assembleDebug
```

On Windows, use `.\android\gradlew.bat` instead of `./android/gradlew`.

The debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. Install it over the existing app with `adb install -r`. Browser checks need local Chrome: `npm run test:browser:all`.

The debug build uses the existing key at `work/android-build/debug.keystore`, or the path in `REELCIPE_DEBUG_KEYSTORE`. Keep that key so future preview builds can update the installed app. Do not create a replacement key, uninstall the app or clear its data to update.

Release builds use a private release key kept outside the repository. See [release signing](RELEASE-SIGNING.md) for setup, verification and the backup/restore path when moving a phone from a debug-signed preview. Before any release, complete [the release checklist](RELEASE-CHECKLIST.md), including installing on a real phone, importing one recipe end-to-end and syncing to Family Command Center. The alpha speech and beta prompt SDK pins are listed in [SDK guardrails](SDK-GUARDRAILS.md).

## Qwen native build tools (0.2.16+)

In Android Studio SDK Manager, enable **Show Package Details** and install
NDK **28.2.13676358** and CMake **3.31.6**. Review any new license terms
yourself; build scripts must not accept them automatically. CMake downloads the
pinned official llama.cpp source and verifies its archive checksum. No Qwen
weights are downloaded during builds. See [Qwen build details](QWEN-DEVELOPMENT.md).
