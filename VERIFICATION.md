# NEXSYNC 0.11.0 • Verification
12 December 2026 • Private test release for one computer and one phone.

## Rename and new logo (22 December 2026)

Rerun on Linux with Node 22: 42 Node tests, the Java checks, and the browser, transfer, large (5 MiB only), layout, appearance and export checks passed. Android resources compiled with aapt2. No APK or Mac app was built. The sections below record checks of the build made before the rename.

## Checks completed on Linux

- Node 24.24.0 passed 42 tests. The release checks also parsed four Java sources and ran invite and signaling validation.
- Chrome for Testing 159 on loopback approved matching digits, exchanged a note and file, synchronized a pin, tested generated photos including retake and undo, stepped through a slideshow, reloaded the workspace and reconnected. An edited Assist checklist reached the other profile and reopened as study cards. Each side revoked a pairing.
- Two browser profiles transferred 0 and 5 MiB files in both directions. The received payloads and the desktop's stored bytes matched their original SHA-256 hashes.
- The forced encrypted local fallback on loopback transferred a 100 MiB synthetic binary from a phone-sized Chromium profile to a desktop profile, then downloaded it back. SHA-256 matched. This run took 47.224 s up and 44.603 s down. It includes browser and storage overhead and does not predict physical Wi-Fi or WebRTC performance.
- Checked horizontal overflow across 60 tab and viewport combinations from 320 to 1060 CSS pixels. Checked reduced motion, dark default, saved appearance, system changes, storage refusal, QR contrast and white sketch surface. Validated mixed text and file ZIP download across filters. An independent unzip test passed CRC checks for all three entries.
- Gradle 8.11.1 assembled the Android privateTest variant and ran lint with 0 errors and 1 JavaScript-enabled WebView warning. Package studio.nexa.companion.preview, version 12, min API 29, target 35. ZIP alignment and v2 signing verified. Development certificate SHA-256 85df8c12b54cfae73d96f18070634dd31885b9f62a77969355e67a5d3a9eeb0d matches the previous private certificate. Keep this certificate out of production.
- The Apple Silicon bundle reuses the 0.10.1 Cocoa launcher and Node runtime, with updated resources, new icon and re-applied ad-hoc signature. The runtime matched the original binary byte for byte. Independent checks confirmed Mach-O code page hashes, Info.plist, resource manifest and sealed files. The Linux verifier reported a missing CMS value on the prior ad-hoc launcher. No Apple Gatekeeper validation or notarization was performed. Every public UI asset matched across source, macOS and Android.

## Reproduce

Run `bash scripts/verify-release.sh`. For Chrome checks install playwright-core in the test environment and set CHROME_BINARY to a Chrome executable. Run `node scripts/browser-check.cjs` and repeat with transfer-check, large-check, layout-check, appearance-check and export-check. The large test uses 100 MiB by default. Set NEXSYNC_MIB to a smaller positive integer for a quick check. Optional Ollama testing via model-check.cjs was not repeated for this build.

For Android run `gradle -PsideBySide :app:assemblePrivateTest :app:lintPrivateTest` inside android with JDK 17, SDK 35 and Gradle 8.11.1. For a local Mac build use Build-Mac.command with Apple developer command-line tools and Node.

## Required before public distribution

1. Launch on a physical M4 MacBook Air and Galaxy M34, check local network permission and camera access, pair, compare codes, repeat a small file round trip, restart and revoke. Verify permissions, downloads, notification consent, screen preview, lock handling and remote controls. Confirm desktop launch, sleep/wake, Wi-Fi changes and quit.
2. Measure real WebRTC throughput, memory and thermal load on Wi-Fi, including an interrupted transfer. Exercise additional Android devices, Safari/iOS, Windows, Linux desktop launchers and the optional extension before claiming compatibility. Native launch and physical-device behavior remain unverified.
3. Review the HTTP browser bootstrap and pairing design, dependencies, privacy notices, accessibility and distribution requirements. Use publisher signing and Apple notarization for public builds. Do not expose this local service to the internet.
