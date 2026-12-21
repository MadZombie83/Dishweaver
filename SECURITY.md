# Security policy

Dishweaver is an Android-only cookbook app that reads recipes from links, images
and videos and keeps them in a local cookbook. It can optionally sync with a
Family Command Center household server using a pairing address and token.
Recipe collections, pairing tokens, imported links and device media are private
to the household.

## Report a vulnerability privately

Email **chezburbermerch@gmail.com** with the subject **Dishweaver security report**.
Do not open a public issue for a suspected vulnerability. Please do not post
exploit details, live credentials, private pairing links, recipe databases,
backups or signing keys.

If a credential was exposed, revoke or rotate it with the relevant service and
remove the public post. Deleting a post does not invalidate a credential or
erase copies that others may have made.

## What to include

- The affected version (`0.2.14`, versionCode 59, or a later version).
- The affected part: Android app, link reader, image/video text reader,
  speech reader, Family Command Center sync, or speech-probe tooling.
- Safe steps to reproduce using **fictional recipes and synthetic data**.
- The impact you expect, and any proof-of-concept you can share safely.
- Your preferred contact name and whether you want credit.

Never send real recipe databases, private social-media links, passwords,
pairing tokens, signing keys or the contents of someone else's photo library.

## Response time goal

Chezburber Studios is a small independent studio. We aim to:

- acknowledge a private report within **3 business days**;
- give an initial assessment (scope, severity, next step) within **10 business days**;
- tell you when a fix or mitigation is planned or released.

These are goals, not guarantees. There is no paid bounty program.

## Scope

In scope: source in this repository, preview APKs built from it, recipe import
and parsing, local storage and backups, the pairing flow and Family Command
Center sync, the on-device reading helpers, and the bundled speech-probe tool.

Out of scope: vulnerabilities in third-party dependencies (report them
upstream; tell us so we can update), attacks that need physical access to an
unlocked phone, denial of service against a server you do not own, social
engineering, and issues in third-party social media services.

## Safe harbor

We support good-faith security research. If you test only on your own test
device with fictional recipes, do not access other people's devices or data, do
not destroy or change data that is not yours, and give us a reasonable time to
fix the issue before public disclosure, Chezburber Studios will not pursue
legal action against you for that research. This safe harbor does not protect
actions that break the law, violate privacy or harm other users.

## Automated scanning is not a security certification

This repository uses automated tools (Gitleaks, Semgrep Community Edition,
OSV-Scanner, Trivy, OWASP ZAP and fast-check fuzzing) in CI, in local scripts
and in a pre-commit hook. Automated scan results help find issues, but they are
**not** an independent third-party security audit, penetration test or
certification. A clean scan does not prove that the software is secure.

See [docs/security/assessment-0.2.13-preview.md](docs/security/assessment-0.2.13-preview.md)
for the 0.2.13-preview security assessment and [docs/security/findings-register.md](docs/security/findings-register.md)
for open findings. Run the local pipeline with `bash scripts/security/run-all.sh`
against the current Android source.
