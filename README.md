# NEXSYNC 0.11.0

Local transfers between a desktop computer and a phone. The primary native targets are Apple Silicon macOS 13+ and Android 10+. **Private test build.** Use the offline review or follow [START-HERE.txt](START-HERE.txt) to run the local app. The prebuilt Apple Silicon menu app includes Node. The source launcher uses your installed Node 22 or 24. Chrome is recommended on each device. The core has no npm installation step.

## Renamed from Nexa

The product is now NEXSYNC, with a new logo. Some internal identifiers keep the old name on purpose so saved trays, pairings and app upgrades still work: browser storage keys and the IndexedDB name, the `studio.nexa.*` package and bundle IDs, the Android WebView origin and preferences, and the local wire protocol. `NEXA_IP` and `NEXA_PORT` are still accepted. New Android downloads go to Downloads/NEXSYNC. Reload the Chrome extension after updating. Previously built Mac and Android packages still carry the old name until rebuilt.

## What you can run

| Part | Launch | Scope |
| --- | --- | --- |
| Offline review | Open NEXSYNC-Review.html in Chrome | Two in-memory views, no network. Use disposable files. Refresh resets the tray. |
| Real browser pairing | `bash Start.command` | Local Node signaling, Chrome workspace, Android browser companion. |
| Diagnostic | `bash Check.command` | Node tests followed by a separate browser check on loopback port 42421. |
| Mac menu bar | `bash Build-Mac.command` on macOS 13+ | Local Cocoa launcher with a bundled Node runtime. Uses Chrome for the tray. |
| Android companion | Open the android directory in Android Studio | Packaged WebView UI and Java features. A private APK is also supplied. |
| Chrome extension | Load the extension directory unpacked in Chrome | Review the active page, selected text or position before sharing. |

This private preview includes separate Apple Silicon and Android app downloads. The Mac build is ad-hoc signed and the Android APK uses a development certificate. See [VERIFICATION.md](VERIFICATION.md) for what actually ran.

## Portable workspace

Use Node 22 or 24. Launch on macOS or Linux with `bash Start.command`, on Windows with `Start-Windows.cmd`, or use `node server.mjs` and open http://127.0.0.1:42420 manually. Browser workflows target recent Chromium browsers. Other mobile browsers including iOS Safari are experimental. One computer and one paired phone at a time. Desktop presentation app and volume controls require macOS. The tray slideshow is cross-platform. Camera and file system integration depend on browser support.

## New in 0.11.0

Black and gold is the default for new installations. A saved mode is respected. Sort by name, date or size with pinned items first. Desktop Select retains choices through searches and filters. Save ZIP includes all checked items, even if hidden by a filter. A numbered prefix prevents filename collisions. Text and links are UTF-8 text files. ZIPs use uncompressed storage and are not encrypted. Keep them private. Progress is sampled, and the displayed sending rate reflects the local queue, not confirmation of remote storage.

The /, N and L shortcuts work in Tray outside text fields. Escape leaves selection mode. Use Ctrl or Command + Enter to submit text. Assistant drafts accept normal paste.

## Workflows

**Move files and text.** Drop a file or screenshot on the Mac, use Add files on the phone or paste a note into the tray. Copy a text item manually or download a file. The phone lists metadata and requests bytes on demand. Pinning syncs in both directions. The Mac owns deletion. Search matches filenames and text. Limits are 100 items, 100 MiB per file, 500 MiB of tray files and 4,000 UTF-16 units per note. Save important items separately.

**Use Assist.** Paste up to 4,000 characters or open a tray note in Assist. The built-in TF-IDF / TextRank engine selects key sentences. Separate rules find explicit English tasks and produce cloze study cards. You can edit, copy or share the draft. Notes in other languages can be summarized, with quality depending on tokenization. On the Mac, Find local models queries Ollama on loopback. Selecting an installed local model and pressing Generate submits only the current note. Model inference uses a 2,048-token context, a 192-token generation cap and zero keep-alive. Input may exceed a small model’s usable context for some scripts. Model weights are optional and acquired separately. The phone and offline preview run the built-in engine.

**Appearance.** Settings > Appearance follows the device or remembers a Light or Dark override. The offline review also has an Appearance menu above the two views. The Chrome Handoff popup follows the system.

**Customize motion.** The transfer card follows a fine pointer in 3D. Device motion preferences and Settings > Reduce interface motion disable animated effects. Five labeled tabs map directly to Tray, Create, Assist, Remote and Device.

**Create a lab report.** Start Live capture on the Mac or tap Camera on the phone. Photos are converted to JPEG with a maximum long edge of 3,072 pixels. Regular file transfer preserves the original bytes. The Mac preview can link a new JPEG in a chosen directory. Mac-initiated retakes use the same file path. Use Copy Markdown for a document in the same folder. Embedded copies in other programs do not automatically refresh. One undo point is held for the latest retake in this tab. A changed or unavailable linked file pauses sync.

**Collect figures.** On the paired Mac choose Project folder, set a prefix and authorize a folder. New captures get a sequence number and a unique suffix. Paths are assigned on the Mac. Each capture is linked for Mac-requested retakes. Stop the session to release its links. The session also ends on disconnect, tab close, 50 photos or 30 minutes. Existing photos are never imported from that folder. Use a fresh test directory and keep backups.

**Scan or draw.** Create lets you add photos, move pages up, rotate, improve contrast and export a PDF of up to 20 pages. PDF pages are images without OCR. Rotate or correct perspective in your camera app if needed. Sketch supports a pen, colors, eraser, undo and PNG sharing. Page drafts and strokes live in the current view. Clear them when finished.

**Present.** Put photos and sketches in the tray. Mac > Remote > Tray slideshow displays them in chronological order. The phone becomes a clicker. Full screen is optional. For Keynote, PowerPoint, Preview or VS Code, select the matching Mac target and bring it to the front. The phone only has Previous and Next for that target. VS Code switches editor tabs. Mac volume is a separate choice. A session expires after 10 minutes. Use End remote session to stop early. macOS may request Accessibility or Automation permission for the launcher. Only approve a process you recognize. The built-in slideshow needs no OS automation permission.

**Resume reading.** In Chrome on the Mac, open `chrome://extensions`, enable developer mode, choose Load unpacked and select the extension folder. Keep the NEXSYNC tray open in the same Chrome profile on the default port. On a normal web page, click NEXSYNC Handoff or press Option-Shift-N. Choose the URL, selection, reading anchor or a supported YouTube video timestamp. The tray opens a draft. Review it before choosing Add to tray. Text fragments rely on unchanged page text and support in the receiving browser. Protected browser pages cannot be inspected. The extension uses activeTab, scripting, and loopback host access. It does not continuously track browsing.

## Native builds

### Mac

Install Node and the Apple command line tools. Run `bash Build-Mac.command` in the extracted folder. This runs the tests and compiles a local, ad-hoc signed NEXSYNC.app under a unique build directory. Finder reveals it. Stop any existing Terminal launcher before starting the app. Use the NEXSYNC menu to open the workspace, restart after changing networks or quit. The build copies your active Node runtime into the app. Distribution through Gatekeeper would require a proper developer signature and notarization. No system security exceptions are needed for the browser workflow.

### Android

Use JDK 17, Android SDK 35 with build tools 35.0.0, and Gradle 8.11.1. The Android Gradle plugin is 8.9.2. The first build needs internet for normal Gradle dependencies. Keep the project tree intact because app assets come from the sibling public directory. No Gradle wrapper binary is bundled.

1. Open the android folder in Android Studio and choose the specified local Gradle distribution and JDK. Alternatively set ANDROID_HOME and JAVA_HOME, make Gradle available on PATH, and use `bash Build-Android.command` from the project root.
2. The debug build is generated at `android/app/build/outputs/apk/debug/app-debug.apk`. The script also runs lint. Inspect the result before using it on a test device. Android Studio Run can install a locally built debug app on a connected device.
3. On the Mac forget any existing browser pairing. In the Android app choose Scan QR code, scan the new Mac code and compare the digits. Use the app's scanner for the packaged experience. The ordinary system camera opens the browser version.
4. Android Share supports a single text or file item. Open the pending item and approve it. Native downloads go to Downloads/NEXSYNC. Clipboard transfer is user-initiated.
5. For notifications, choose apps under Device on Android, then review Android's notification access prompt. On the Mac opt in to alerts for the current session. The app filters titles, excludes ongoing and secret notifications and discards common code patterns. A title can still be sensitive. Begin with a test app. Revoke permission from Android Settings when finished.
6. For screen preview use Device > Start sharing on the phone and accept Android's projection prompt. Prefer a single non-sensitive test app. Stop from the notification or NEXSYNC. The preview targets at most about four JPEG frames per second with a 960-pixel longest edge, no sound or touch control. It is designed to stop on disconnect, lock or after ten minutes. Background WebView throttling and device power policies can interrupt it.

The optional GitHub workflow in .github/workflows/verify.yml runs only when manually triggered in a repository you control. It builds and lints a debug APK, retains that artifact for five days and checks Mac compilation. It does not publish to app stores. It has not been run or uploaded to a repository.

## Trust and limitations

- The Mac serves the app locally on loopback and one private IPv4 address. Use your own trusted network and sample files. Browser bootstrap uses HTTP. A hostile LAN could change the phone page before scripts run. The native Android app packages its UI and restricts HTTP signaling to a scanned private address. Signaling itself is not confidential. Neither approach has had an independent security review.
- A QR fragment seeds a signed offer and answer handshake. An approved data channel carries the next pairing key. Reconnection keys reside in browser storage. A paired phone sees the whole tray, including older content. Protect the QR code and pairing links. Settings > Forget device is separate from Clear tray.
- Transfers use an ordered WebRTC data channel when available. A bundled fallback uses authenticated encrypted frames through the Mac service on your LAN. The Mac is trusted and has the pairing key. Browser storage on the Mac can be evicted. Device and browser switching may interrupt transfers. Retry interrupted items. This build does not provide a background file daemon, universal clipboard monitoring, cellular calls, remote Android input, or system-wide Apple Handoff.
- If a new tab says Already open, use the first Mac tab. If your Mac has multiple private networks, check the launcher output. Set NEXSYNC_IP to the Wi-Fi interface address before starting. Use a private network without client isolation. Do not forward ports. If necessary, forget on the Mac, close old phone tabs and scan again.
- The service defaults to port 42420. A different NEXSYNC_PORT creates a separate browser storage origin and disables the extension's default-port shortcut. A new IP usually requires re-pairing. Keep the Mac awake.
- Close the tabs and stop the process to end a connection. Browser profiles, site data, downloaded files and native notification permissions have separate lifetimes.

## Engineering notes

- server.mjs provides the static allowlist and local signaling. desktop/remote.mjs holds a short-lived control session, rate limits commands and maps a small action table to fixed AppleScript.
- public/connection.mjs and tray.mjs implement signaling, chunking and persistence. project.mjs handles file links and sessions. paper.mjs writes JPEG-backed PDFs. studio.mjs and app.mjs bind controls to the tray.
- Android code is under android/app/src/main. Remote web content is excluded from the packaged bridge. Signal.java validates the private endpoint. PreviewService and Alerts implement opt-in features.
- `node scripts/review.mjs` rebuilds the standalone two-view review using the same UI sources and an in-page MessageChannel. `node --test tests/*.test.mjs` runs the automated Node suite. `bash scripts/verify-java.sh` parses Java and compiles and exercises Signal.java with a JDK.
- Bundled third-party resources include TweetNaCl secretbox, QRCode from qrcode-terminal, hash.js HMAC/SHA-256 with inherits and a local assertion adapter, Lucide icons and a subset of Inter. See licenses/ and source notices. Android dependencies are declared in Gradle.
