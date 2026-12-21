# Security findings register — Dishweaver 0.2.13-preview

Generated: 2026-12-21. Source of truth: `docs/security/findings-register.json` in the shared
`chezburber-security` repository (rendered per repository by `scripts/security/render-registers.mjs`).

Open + closed findings: 5 (1 high, 1 medium, 3 low).

Rules: reports contain only code locations and synthetic data. Credentials, tokens, personal
data and household data are redacted. A false positive needs evidence. A legitimate finding is
never suppressed to pass a check; fix it, or record an approved risk assessment under
`docs/security/risk-assessments/` for a release-gate exception.

| ID | Severity | Tool | Location | Title | Status | Remediation | Verification result |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SEC-DIS-001 | medium | OSV-Scanner 2.8.0 | package-lock.json -> @capacitor/cli@8.5.2 -> semver@7.8.5 (devDependency) | ReDoS in semver@7.8.5 via @capacitor/cli dev dependency (CVSS 6.2) | fixed | Added an npm override for semver 7.8.6 (patched release for GHSA-rfgr-cjwv-66j6) used by @capacitor/cli@8.5.2; ran tests and re-scan. | Fixed 2026-12-21: package.json override semver 7.8.6 and package-lock.json updated. OSV-Scanner 2.8.0 lockfile scan after the semver 7.8.6 and plist 5.2.2 overrides reports no issues; npm test 231 pass; npm run fuzz 4/4 properties pass. Cross-agent review pending before merge. |
| SEC-DIS-002 | low | Semgrep CE 1.190.0 | android/app/src/main/AndroidManifest.xml:14; tools/speech-probe/app/src/main/AndroidManifest.xml:8; tools/speech-probe/app/src/permissionProbe/AndroidManifest.xml:8 | Exported Android activities (launcher entries) | false-positive | None; keep exported=true only on launcher activities.<br>Evidence: Dishweaver AndroidManifest.xml line 14: MainActivity exported=true followed by the MAIN/LAUNCHER intent-filter; speech-probe manifests declare the same for the probe launcher. | No code change. Evidence: each flagged activity is the MAIN/LAUNCHER entry for its app or test probe; Android 12+ requires exported=true with an intent filter. |
| SEC-DIS-003 | low | Semgrep CE 1.190.0 | src/lib/website.ts:116 | RegExp built from page metadata in title cleanup | false-positive | None; keep escaping metadata before building the RegExp.<br>Evidence: src/lib/website.ts line 116: site.replace(/[.*+?^${}()\|[\]\\]/g, "\\$&") escapes metacharacters before RegExp construction. | No code change. Evidence: the site name is escaped with site.replace(/[.*+?^${}()\|[\]\\]/g, "\\$&") before new RegExp is built, so metadata cannot inject regex syntax. |
| SEC-DIS-004 | low | OSV-Scanner 2.8.0 coverage review | android/app/build.gradle (okhttp 4.12.1, mlkit text-recognition 16.0.1, genai-prompt 1.0.0-beta4, genai-speech-recognition 1.0.0-alpha2); tools/speech-probe/app/build.gradle | OSV-Scanner coverage gap: Android Gradle dependencies have no lockfile | open | Add Gradle dependency locking and a CI step that generates lockfiles so OSV-Scanner can check Android dependencies. Dependabot gradle entries cover update PRs now. | Open. OSV-Scanner 2.8.0 scanned package-lock.json only on 2026-12-21. |
| SEC-DIS-005 | high | OSV-Scanner 2.8.0 | package-lock.json -> plist@3.1.1 (devDependency via @capacitor/cli@8.5.2) | Uncontrolled resource consumption in plist@3.1.1 via @capacitor/cli dev dependency (CVSS 8.7) | fixed | Added an npm override for plist 5.2.2 (patched release for GHSA-rwwr-mcmf-whxp) used by @capacitor/cli@8.5.2; ran tests and re-scan. | Fixed 2026-12-21: package.json override plist 5.2.2 and package-lock.json updated. OSV-Scanner 2.8.0 lockfile scan reports no issues; require("plist") parse/build works on Node 24; cap --version 8.5.2; npm test 231 pass; npm run fuzz 4/4 properties pass. Cross-agent review pending before merge. |

Automated scanning and this register are not an independent third-party security certification.
