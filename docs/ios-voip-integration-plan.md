# NEXORA PRO — iOS VoIP push integration plan

This document is an implementation plan only. No production Supabase schema, Edge Function, secret, or push configuration has been changed.

## Current verified state

- The deployed send-push Edge Function (version 20) sends Firebase Cloud Messaging HTTP v1 messages to rows in public.device_tokens.
- Its call path is Android-specific: data-only FCM plus Android high priority and channel metadata.
- The client currently receives the regular Capacitor PushNotifications registration token on iOS and keeps it locally; it does not write that token to the FCM-backed table.
- The existing device_tokens table has token, user_id, platform, updated_at, message_channel, and call_channel. Do not assume that a generic platform value makes an APNs token deliverable through the current FCM sender.
- The current shared call flow uses Supabase Realtime/polling and WebRTC. It is not a background/terminated-app incoming-call implementation.

## Required separation of push token types

iOS needs two distinct registration/delivery paths:

1. Regular notifications — APNs device token from the User Notifications / Capacitor PushNotifications path. Deliver through APNs directly, or use Firebase Messaging on iOS and store the resulting FCM registration token. Do not treat an APNs token as an FCM token.
2. Incoming VoIP calls — a separate PushKit PKPushType.voIP token. Store it separately from regular notification tokens, associated with the authenticated user and app environment. Never send an ordinary alert or non-call event to this token.

The VoIP token must be refreshed when PushKit reports updated credentials and removed on invalidation/logout. Store multiple device tokens per user and distinguish sandbox/production environment where applicable.

## Native iOS work

- Add a Swift PushKit registration/delegate implementation using PKPushRegistry.
- Add a single long-lived CallKit CXProvider and delegate.
- On each VoIP push, validate the call identifier and caller metadata, then report the incoming call to CallKit promptly. Do not wait for a Realtime subscription or a web page to load before reporting it.
- Handle CallKit answer, decline, end, audio-session activation/deactivation, and app lifecycle transitions.
- Bridge accepted/declined actions into the existing call state machine only after reconciling the call row and authorization with the backend.
- Keep the existing Android Java plugins and Android behavior unchanged.
- Do not enable PushKit VoIP registration until the CallKit reporting path is implemented. Apple requires VoIP pushes to be handled as calls through CallKit.

## Server work

- Add a dedicated authenticated token-registration endpoint/RPC for PushKit VoIP tokens. It must bind the token to the authenticated user; never accept an arbitrary user ID from an unauthenticated client.
- Add a dedicated server-side APNs VoIP sender, separate from the current FCM sender. Keep the APNs .p8 private key, Key ID, Team ID, and bundle/topic configuration in server secrets only; never ship them in the app or commit them to Git.
- Use the VoIP APNs topic for the app's bundle identifier, the VoIP push type, high priority, and a zero/very short expiration so stale calls are not delivered later.
- Trigger the sender only for a real incoming call after the call row has been created and validated. Payload should contain the call UUID and minimal caller/call metadata; fetch any sensitive details from the authenticated backend.
- Handle APNs invalid-token responses by removing only the matching VoIP token.
- Keep ordinary notification delivery and Android FCM delivery working independently.

## Safe implementation order

1. Implement and unit-test the Swift PushKit + CallKit lifecycle in the generated Xcode project.
2. Add a separate VoIP-token table/RPC with ownership checks and RLS/service-only access as appropriate.
3. Implement and test the APNs VoIP sender in a non-production environment using Apple development credentials.
4. Wire the native plugin to register/update/delete VoIP tokens and to process CallKit actions.
5. Test on physical iPhones: foreground, background, terminated app, locked screen, declined/answered calls, missed/expired calls, multiple devices, token rotation, and network loss.
6. Only then enable the production sender and claim background incoming-call support.

## Apple constraints

- PushKit VoIP notifications are only for initiating live VoIP calls.
- For apps linked against iOS 13 SDK or later, PushKit call notifications must be reported to CallKit. If the app cannot present CallKit, use regular User Notifications instead of PushKit.
- A simulator build is not sufficient to validate APNs/PushKit delivery or CallKit behavior on a real device.

## Not done yet

- No PushKit token registration or Swift CallKit plugin is implemented.
- No VoIP token table/RPC has been created.
- No APNs credentials or secrets have been configured.
- No APNs sender has been deployed.
- No production Supabase function or schema has been changed.
- No physical-iPhone call test has been performed.

## Build validation

Changes to this plan are included in the `ios-build.yml` path filters, so updating this document on the `ios/**` branch family should trigger the iOS Simulator build workflow. The workflow currently produces an unsigned Simulator `.app` artifact only; it does not create a signed device IPA or configure APNs/PushKit credentials.
