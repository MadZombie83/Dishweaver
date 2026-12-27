param(
    [Parameter(Mandatory = $true)][string]$SdkPath,
    [string]$WorkPath = (Join-Path $PSScriptRoot 'work/android-build')
)
$ErrorActionPreference = 'Stop'
$sdk = (Resolve-Path -LiteralPath $SdkPath).Path
foreach ($file in @('licenses/android-sdk-license')) {
    if (-not (Test-Path -LiteralPath (Join-Path $sdk $file))) { throw "SDK setup is incomplete: $file. See SDK-SETUP.md and review the licenses yourself." }
}
Write-Output 'Gradle may download missing SDK Platform 36 and Build Tools, NDK 28.2.13676358 and CMake 3.31.6 using licenses you already accepted. New license requirements will stop the build.'
foreach ($command in @('java', 'keytool', 'node', 'npm.cmd')) { Get-Command $command -ErrorAction Stop | Out-Null }
$work = [System.IO.Path]::GetFullPath($WorkPath)
New-Item -ItemType Directory -Path $work -Force | Out-Null
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
$env:ANDROID_USER_HOME = Join-Path $work 'android-user'
$env:GRADLE_USER_HOME = Join-Path $work 'gradle-cache'
$env:REELCIPE_DEBUG_KEYSTORE = Join-Path $work 'debug.keystore'
if (-not (Test-Path -LiteralPath $env:REELCIPE_DEBUG_KEYSTORE)) {
    throw 'Original signing key is missing. Restore work/android-build/debug.keystore from archive/migration-2026-12-01/work/android-build; do not generate a replacement.'
}
Push-Location -LiteralPath $PSScriptRoot
try {
    & npm.cmd ci --cache (Join-Path $work 'npm-cache')
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
    & npm.cmd test
    if ($LASTEXITCODE -ne 0) { throw 'Recipe tests failed.' }
    & npm.cmd run android:sync
    if ($LASTEXITCODE -ne 0) { throw 'Web build or Android sync failed.' }
    Push-Location -LiteralPath (Join-Path $PSScriptRoot 'android')
    try {
        & .\gradlew.bat --no-daemon :app:testDebugUnitTest :app:assembleDebug :app:assembleDebugAndroidTest
        if ($LASTEXITCODE -ne 0) { throw 'Android compilation or native unit tests failed.' }
    } finally { Pop-Location }
    $version = (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'package.json') -Raw | ConvertFrom-Json).version
    if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid test app version.' }
    $releases = Join-Path $PSScriptRoot 'releases'
    New-Item -ItemType Directory -Path $releases -Force | Out-Null
    $destination = Join-Path $releases "dishweaver-$version-debug.apk"
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'android/app/build/outputs/apk/debug/app-debug.apk') -Destination $destination -Force
    Get-FileHash -LiteralPath $destination -Algorithm SHA256
    Write-Output "Test APK: $destination"
} finally { Pop-Location }
