# NEXORA PRO — iOS port status

This branch prepares the shared web application for a Capacitor 6 iOS target while preserving Android behavior.

## Completed in this branch
- Added `@capacitor/ios` at the same Capacitor 6.1.2 line as the existing Android/Core/CLI packages.
- Added `sync:ios` and explicit `sync:android` scripts.
- Camera permission helper now lets iOS WebKit request camera/microphone access through `getUserMedia`; Android continues to use `NexoraCameraAccess`.
- Custom in-app gallery interception is now Android-only. iOS retains the native WebKit photo/file picker.
- Android-only `AudioRoute` is no longer registered by the shared JS layer on iOS; iOS uses the system/WebRTC audio route.
- Push token registration now labels iOS devices as `ios` and skips Android-only notification channels and custom sound APIs.

## Required before an iOS build
1. On macOS, install the matching Node/npm dependencies and run `npx cap add ios` (or generate the platform project with the matching Capacitor 6 tooling).
2. Add the iOS privacy usage descriptions for camera and microphone to the generated `Info.plist` (for example `NSCameraUsageDescription` and `NSMicrophoneUsageDescription`). Add photo-library usage text only if a native photo-library API is introduced; the current web picker is WebKit-managed.
3. Open the generated `ios/App/App.xcworkspace` in Xcode, set the signing team and bundle identifier `com.m17.social`, and enable Push Notifications + Background Modes as required by the chosen push delivery behavior.
4. Configure the Apple APNs key/capabilities and update the server's device-token registration and push sender to support APNs tokens. The client now identifies iOS tokens as `ios`; the backend must explicitly accept and deliver to that platform.
5. Implement/test iOS equivalents for the Android-only native features before claiming parity:
   - `NexoraGallery` custom in-app gallery (currently intentionally falls back to iOS system picker).
   - `NotificationSound` custom notification sounds and system-notification helper (currently unavailable on iOS).
   - `IncomingCallAccess` incoming-call intents/permissions (requires an iOS call-notification design; CallKit may be needed).
   - `NexoraVideoDownload` watermark/export processing (currently Android native only).
   - `UpdateInstaller` APK installer (must be replaced by App Store/TestFlight distribution; iOS does not sideload APKs).
   - `NativeClipboard` can use the Web Clipboard API where permitted.
6. Test camera, microphone, WebRTC calls/live, media upload, push notifications, background/lock-screen behavior, and sign-in on physical iPhones.

## Important
This is not yet a buildable or signed iOS app. The generated Xcode project, Swift plugin implementations, Apple signing, APNs backend delivery, and physical-device validation remain outstanding. Do not publish this branch as an iOS release yet.
