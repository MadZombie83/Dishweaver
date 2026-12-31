# Report a security concern privately

Dishweaver is an **Android-only** app. This policy covers the Android app and its source in this repository.

Email **chezburbermerch@gmail.com** with the subject **Dishweaver security report**.

Describe the affected version, the problem and safe reproduction steps using fictional data. Please do not post a public issue containing exploit details, live credentials, private links, recipe databases or backups. Never send private signing keys or passwords.

Chezburber Studios will review reports as available. No response-time guarantee or paid bounty program is offered. For the current Android preview, see [GitHub Releases](https://github.com/MadZombie83/Dishweaver/releases); older previews are historical testing builds, not maintained release lines.

If a credential was exposed, revoke or rotate it using the relevant service and remove the public post. Deleting the post does not invalidate a credential or erase copies others may have made.

## Optional dictation boundary (0.2.18-preview, experimental)

The optional Android dictation implementation uses a model manifest bundled in
the signed app, pinned HTTPS artifacts and SHA-256 verification before each
inference. It accepts no arbitrary model URLs or recognition endpoints. Capture
is an explicit, foreground, bounded session; no raw audio files or transcript
logs are created. Final text remains untrusted input and needs editable review.
See [speech architecture and release gates](docs/speech/README.md). The
0.2.18-preview APK adds this feature as an experimental preview; a new speech
release still requires phone, permission/lifecycle, offline and packaging
acceptance checks.
