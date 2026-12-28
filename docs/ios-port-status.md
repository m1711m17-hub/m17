# NEXORA PRO — iOS port status

This branch prepares the shared web application for a Capacitor 6 iOS target while preserving Android behavior.

## Completed in this branch
- Added platform guards so the iOS app does not invoke the Android-only APK installer, native clipboard bridge, or Android video-watermark plugin. iPhone update delivery is reserved for App Store/TestFlight.
- Added `@capacitor/ios` at the same Capacitor 6.1.2 line as the existing Android/Core/CLI packages.
- Added `sync:ios` and explicit `sync:android` scripts.
- Camera permission helper now lets iOS WebKit request camera/microphone access through `getUserMedia`; the Android-only `NexoraCameraAccess` bridge is not registered or called on iOS. Android continues to use the native permission plugin.
- Custom in-app gallery interception and the `NexoraGallery` bridge are Android-only. Camera, story, and other `pickFromGallery` flows use the iOS system photo/file picker and return selected `File` objects to the existing upload flow.
- Android-only `AudioRoute` is no longer registered by the shared JS layer on iOS; iOS uses the system/WebRTC audio route.
- The explicit speaker-route toggle is shown only on Android because the current `AudioRoute` bridge has no iOS implementation; iPhone audio routing remains system-managed.
- Camera video recording now checks whether `MediaRecorder.isTypeSupported` exists, retries without bitrate hints when an encoder rejects them, and derives the saved MIME/extension from the actual recorder or data-chunk type rather than assuming WebM. This is a compatibility hardening change, not a verified physical-iPhone test.
- Voice-note recording now prefers the MIME type reported by the actual MediaRecorder chunks when Safari leaves `MediaRecorder.mimeType` empty, avoiding an incorrect WebM label for iOS recordings.
- Voice-note recording also feature-detects `MediaRecorder.isTypeSupported`; if an older WebKit build omits that optional method, recording falls back to the browser-selected default instead of failing before capture starts.
- iOS push registration currently captures the APNs token locally only, skips Android-only notification channels/custom sounds, and deliberately avoids writing APNs tokens into the FCM-only database table.

## iOS build automation
- Added `.github/workflows/ios-build.yml`. It runs on pushes to this `ios/**` branch or manually from GitHub Actions, generates the Capacitor iOS project on a macOS runner, adds camera/microphone privacy descriptions, and builds an **unsigned iOS Simulator app**. A successful run uploads `nexora-ios-simulator-app` as a short-lived artifact.
- This simulator artifact is for compile validation only. It is not an IPA, cannot be installed on a physical iPhone, and is not App Store/TestFlight signed.
- The previous workflow used `macos-14`, which GitHub retired on November 2, 2026. The runner label is now `macos-15`.
- The first macOS 15 run successfully installed dependencies, generated the iOS project, synced Capacitor, and found the Xcode scheme. Compilation then failed because `xcodebuild` targeted the `.xcodeproj` instead of the CocoaPods `.xcworkspace`; the workflow now builds and lists schemes through `App.xcworkspace`. A fresh run must pass before a simulator artifact can be claimed.

## Required before a physical iPhone release
1. For local builds, install the matching Node/npm dependencies on macOS and run `npx cap add ios` (the workflow performs this generation automatically).
2. Add the iOS privacy usage descriptions for camera and microphone to the generated `Info.plist` (for example `NSCameraUsageDescription` and `NSMicrophoneUsageDescription`). Add photo-library usage text only if a native photo-library API is introduced; the current web picker is WebKit-managed.
3. Open the generated `ios/App/App.xcworkspace` in Xcode, set the signing team and bundle identifier `com.m17.social`, and enable Push Notifications + Background Modes as required by the chosen push delivery behavior.
4. Configure the Apple APNs key/capabilities and update the push backend for iOS. The current `send-push` Edge Function sends through Firebase FCM using Android-specific payloads; Capacitor's iOS registration token is an APNs token, so the client intentionally does **not** insert it into the FCM-only `device_tokens` table. Add an APNs delivery path (or Firebase Messaging integration that returns FCM registration tokens on iOS) before enabling iOS push. The database registration RPC accepts a platform string, but that alone does not provide APNs delivery.
5. Implement/test iOS equivalents for the Android-only native features before claiming parity:
   - `NexoraGallery` custom in-app gallery (currently intentionally falls back to iOS system picker).
   - `NotificationSound` custom notification sounds and system-notification helper (currently unavailable on iOS).
   - Incoming calls currently rely on foreground Realtime/polling in the shared JS layer. Background/terminated-app incoming calls and lock-screen answer/reject are not implemented on iOS; they need APNs/PushKit plus CallKit integration and physical-device testing.
   - `NexoraVideoDownload` watermark/export processing (currently Android native only).
   - `UpdateInstaller` APK installer (must be replaced by App Store/TestFlight distribution; iOS does not sideload APKs).
   - `NativeClipboard` can use the Web Clipboard API where permitted.
6. Test camera, microphone, WebRTC calls/live, media upload, push notifications, background/lock-screen behavior, and sign-in on physical iPhones.

## Important
This is not yet a buildable or signed iOS app. The generated Xcode project, Swift plugin implementations, Apple signing, APNs backend delivery, and physical-device validation remain outstanding. Do not publish this branch as an iOS release yet.
- The generated iOS `Info.plist` now includes the `com.m17.social` URL scheme used by Supabase OAuth callbacks and the app's existing deep links.
- The iOS system file-picker fallback waits for the picker result after the app regains focus, avoiding an early cancellation race before WebKit emits the file-input `change` event.
