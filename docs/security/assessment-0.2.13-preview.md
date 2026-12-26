# Security assessment — Dishweaver 0.2.13-preview

> Historical assessment of the 0.2.13-preview commit `fff611c`. Dishweaver is an Android-only app; see [README.md](../../README.md) for the current 0.2.14 preview.

- **Version:** 0.2.13-preview (versionCode 58)
- **Platform:** Android only
- **Commit tested:** `fff611c21040430f26c66f0f02484d455ff13325` (default branch `main`, 2026-12-19)
- **Assessment date:** 2026-12-21
- **Assessment ID:** SEC-ASSESS-DIS-2026-12-21-1
- **Data handled:** saved recipes, imported social-media links, phone photos/video/audio used for recipe import, Family Command Center pairing address and bearer token, on-device AI models
- **Important:** Automated scanning is **not** an independent third-party security certification. This report records automated tool results, triage and known gaps only.

## 1. Summary

| Item | Result |
| --- | --- |
| Release gate (`node scripts/security/release-gate.mjs`) | **PASS** (SEC-DIS-001 is medium, so it does not block the gate) |
| Tool runs | Gitleaks pass, Semgrep pass (no ERROR-level), OSV-Scanner pass after semver and plist overrides (0 entries), Trivy pass, fuzz pass |
| Findings (register) | Critical 0, High 1 fixed (SEC-DIS-005), Medium 1 fixed (SEC-DIS-001), Low 1 open, False positives 2, Coverage gap 1 low open |
| Not executed | OWASP ZAP baseline locally (no Docker locally; CI job added), Gradle/Android build and instrumentation tests |

## 2. Tool results

All tools were installed from `docs/security/tool-versions.lock` with checksum verification. Reports were redacted.

| Tool | Version | Command | Result | Notes |
| --- | --- | --- | --- | --- |
| Gitleaks | 8.30.1 | `bash scripts/security/run-gitleaks.sh` | PASS | 0 findings in history and working tree |
| Semgrep CE | 1.190.0 | `bash scripts/security/run-semgrep.sh` | PASS (0 ERROR) | 4 warnings: 3 exported-launcher activities (false positive), 1 escaped RegExp (false positive) |
| OSV-Scanner | 2.8.0 | `bash scripts/security/run-osv.sh` | PASS (after fixes) | Initial entry: semver@7.8.5 (GHSA-rfgr-cjwv-66j6, CVSS 6.2, ReDoS) via devDependency `@capacitor/cli@8.5.2` — SEC-DIS-001 (medium). CI re-run also matched a new advisory: plist@3.1.1 (GHSA-rwwr-mcmf-whxp, CVSS 8.7, uncontrolled resource consumption) — SEC-DIS-005 (high). Both fixed with npm overrides (semver 7.8.6, plist 5.2.2); lockfile re-scan found no issues |
| Trivy | 0.77.0 | `bash scripts/security/run-trivy.sh` | PASS | Filesystem/config scan: 0 HIGH/CRITICAL, 0 other misconfigurations; no container image |
| fast-check fuzz | 5.0.1 | `npm run fuzz` (`tests/fuzz/pairing.fuzz.test.mjs`) | PASS | 4 properties, 300 runs each: `fccOrigin` returns only https origins or throws; refuses http and embedded credentials; `pairingFromText` never throws; valid pairing round-trips |
| OWASP ZAP baseline | 2.17.1 image `sha256:d0fa...` | `run-zap-baseline.sh` / CI job | **NOT RUN locally** | No Docker engine in the audit environment. CI job added: builds the app and starts the Vite production preview (`vite preview`) on `http://127.0.0.1:5174/`, then scans it with synthetic/empty storage. The Vite dev server is not used in CI because its `server.fs.deny` pattern `**/work/**` blocks the GitHub runner workspace path `/home/runner/work/...` with HTTP 403 |
| Trivy image | 0.77.0 | `run-trivy.sh --image` | NOT APPLICABLE | No Dockerfile/compose/OCI image |
| AFL++ | — | — | NOT APPLICABLE | No C/C++ code |

## 3. Changes made in this setup

- Added `.github/workflows/security.yml` (Gitleaks, Semgrep, OSV-Scanner, Trivy, unit + fuzz tests job, loopback ZAP baseline job, release gate job). No CI workflow existed before.
- Added `.github/dependabot.yml` for npm, Gradle (`android`, `tools/speech-probe`) and GitHub Actions, with cooldown.
- Added `.gitleaks.toml`, `.githooks/pre-commit`, `scripts/security/`, `docs/security/tool-versions.lock`, `.gitignore` entries and the local toolkit.
- Added fuzz target `tests/fuzz/pairing.fuzz.test.mjs` and the `fuzz` npm script with exact `fast-check@5.0.1`.
- Rewrote `SECURITY.md` to add response-time goal, scope, safe harbor and the certification note.
- Existing security tests (`tests/security-validation.test.mjs`, `tests/security-browser.mjs`) and npm overrides were kept and reused.

## 4. Findings and triage

Full fields are in `docs/security/findings-register.md`.

- **SEC-DIS-001 (medium, fixed 2026-12-21):** semver@7.8.5 ReDoS through `@capacitor/cli@8.5.2` (dev dependency, not shipped in the APK). Fixed with an npm override for semver 7.8.6 (the patched release for GHSA-rfgr-cjwv-66j6). Verification: OSV-Scanner 2.8.0 lockfile scan reports no issues; `npm test` 231 pass; `npm run fuzz` 4/4 properties pass. Cross-agent review 2026-12-22: PASS (override and lockfile semver 7.8.6; OSV clean; npm test 231/231 and fuzz 4/4 in a fresh install).
- **SEC-DIS-005 (high, fixed 2026-12-21):** plist@3.1.1 (dev dependency through `@capacitor/cli@8.5.2`) has GHSA-rwwr-mcmf-whxp / CVE-2026-124078 (CVSS 8.7, uncontrolled resource consumption in the binary plist parser), fixed in plist 5.0.1. Fixed with an npm override for plist 5.2.2. Verification: `require("plist")` parse/build works on Node 24; `cap --version` reports 8.5.2; `npm test` 231 pass; `npm run fuzz` 4/4 properties pass; OSV-Scanner 2.8.0 lockfile scan reports no issues. Cross-agent review 2026-12-22: PASS (override and lockfile plist 5.2.2; OSV clean; CommonJS `require("plist")` works with ESM-only plist 5.2.2 on Node 24; npm test 231/231 and fuzz 4/4 pass; `cap sync android` exit 0). This needs Node >=22.12; CI uses Node 24.
- **SEC-DIS-002 (false positive):** exported activities are the MAIN/LAUNCHER entries of the app and the speech-probe tools; Android 12+ requires exported=true for launcher activities.
- **SEC-DIS-003 (false positive):** `src/lib/website.ts:116` escapes page metadata with `replace(/[.*+?^${}()|[\]\\]/g, "\\$&")` before building the RegExp.
- **SEC-DIS-004 (low, open):** no Gradle lockfile for `android/` and `tools/speech-probe/`; OSV-Scanner cannot check Android dependencies. Add dependency locking to close the gap.

## 5. Exclusions, tool failures and untested areas

- **Tool failures:** none during the local run.
- **Excluded from Semgrep:** `node_modules`, `.git`, `.security-tools`, `security-reports`, `docs/security`, `dist`, `build`, `release`, `.gradle`, files over 2 MB.
- **Semgrep rules:** community registry rulesets fetched at run time (engine pinned, rule content not content-pinned).
- **Untested:** OWASP ZAP baseline (no Docker here); CI workflows; Gradle/Android builds and instrumentation tests (require Android SDK/JDK); real device camera/microphone/photo-library permissions; Android Gradle dependency vulnerabilities (no lockfile); social-media provider behavior.
- **No real recipes, photos, pairing tokens or household data were used.**

## 6. Regression and verification

- Fuzz target: PASS (4/4 properties, 300 runs each).
- Existing unit tests (`npm test`: 24 test files incl. security validation and FCC sync tests) were not re-run in this setup because no application code changed; the new CI tests job runs `npm test` and `npm run fuzz`.
- Local pipeline before the fixes: `bash scripts/security/run-all.sh` → Gitleaks pass, Semgrep pass, OSV findings (medium), Trivy pass, fuzz pass. After the semver 7.8.6 and plist 5.2.2 overrides: OSV-Scanner 2.8.0 lockfile scan reports no issues; `npm test` 231 pass; `npm run fuzz` 4/4 properties pass.
- Release gate: PASS (no open high/critical findings; SEC-DIS-005 is high, fixed with verification).
