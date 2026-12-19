param(
    [Parameter(Mandatory = $true)][string]$SdkPath,
    [string]$WorkPath = (Join-Path $PSScriptRoot '../../work/android-build'),
    [switch]$PermissionProbe
)
$ErrorActionPreference = 'Stop'
$project = (Resolve-Path -LiteralPath $PSScriptRoot).Path
$root = (Resolve-Path -LiteralPath (Join-Path $project '..\..')).Path
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
$env:ANDROID_HOME = $SdkPath
$env:GRADLE_USER_HOME = Join-Path $WorkPath 'gradle-cache'
$env:REELCIPE_DEBUG_KEYSTORE = Join-Path $WorkPath 'debug.keystore'
if (!(Test-Path -LiteralPath $env:REELCIPE_DEBUG_KEYSTORE)) { throw 'Existing signing key is missing. Do not generate a replacement.' }
$env:REELCIPE_PROBE_ASSETS = Join-Path $WorkPath 'speech-probe-fixtures'
& (Join-Path $project 'Generate-Fixtures.ps1') -OutputDirectory $env:REELCIPE_PROBE_ASSETS
$probeBuildArgs = @('-p', $project, '--no-daemon', ':app:assembleDebug')
if ($PermissionProbe) { $probeBuildArgs += '-PpermissionProbe' }
& (Join-Path $root 'android\gradlew.bat') @probeBuildArgs
if ($LASTEXITCODE -ne 0) { throw 'Probe build failed' }
$apkName = if ($PermissionProbe) { 'reelcipe-speech-permission-probe-debug.apk' } else { 'reelcipe-speech-probe-debug.apk' }
$releases = Join-Path $root 'releases'
New-Item -ItemType Directory -Path $releases -Force | Out-Null
$destination = Join-Path $releases $apkName
Copy-Item -LiteralPath (Join-Path $project 'app\build\outputs\apk\debug\app-debug.apk') -Destination $destination -Force
Write-Output "APK: $destination"
Write-Output "Bytes: $((Get-Item -LiteralPath $destination).Length)"
Write-Output "SHA-256: $((Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash)"
