# Feedback and contributions

Dishweaver is currently an **Android-only** app. The `src/` interface is bundled into the Android app; there is no separate web, Windows, macOS or iOS release.

Questions, bug reports and testing feedback are welcome. See [Support](SUPPORT.md).

Dishweaver uses a source-available proprietary license, not an open-source license. Viewing the repository or reporting a bug does not grant permission to redistribute or sell Dishweaver-original code or binaries. Third-party rights remain under their own licenses.

Please discuss code changes with Chezburber Studios before submitting a pull request. External code contributions are not currently being accepted while contribution/ownership terms are reviewed. Do not submit someone else's code, copyrighted recipe content, private data or credentials. No rights transfer is implied by a bug report.

Speech changes must preserve the Android-only scope, keep dictation separate
from imported-post transcription and cooking actions, and retain the exact model
catalog/provenance and upstream notices. Run `npm test`, `npm run build` and
`npm run test:speech`, plus the relevant Android checks in the
[speech development guide](docs/speech/README.md). Browser native doubles do not
establish on-phone recognition accuracy or microphone lifecycle behavior.
