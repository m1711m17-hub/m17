# NEXORA PRO — Android QA Checklist

This checklist validates the current communication-app build on a real Android phone. It does not change app behavior or the approved login/register design.

## Before testing
- Install the APK built by the latest successful GitHub Actions run.
- Use test accounts only; do not share passwords or OTPs.
- Confirm the phone has a working internet connection.
- Record the app version shown by the build and the Android/ColorOS version.

## Authentication
- [ ] Existing user can sign in with username and password.
- [ ] Wrong password shows an understandable error and does not freeze the form.
- [ ] Register form shows username, display name, password, and confirmation.
- [ ] Mismatched passwords are rejected before submission.
- [ ] Password visibility controls show and hide each password independently.
- [ ] Forgot-password flow starts and reports success/failure clearly.
- [ ] Google sign-in returns to the app after consent; canceling does not leave a stuck screen.

## Multiple accounts (Settings → Accounts)
- [ ] A regular account can save up to three account identifiers on this device.
- [ ] The fourth distinct regular account is blocked with the stated limit.
- [ ] The owner account can add more than three accounts.
- [ ] Switching asks for the selected account's password.
- [ ] A password for a different account is rejected without changing the active account.
- [ ] Successful switching updates the active profile and returns to the app.
- [ ] Removing a saved account removes only its shortcut; it must not delete the actual user account.
- [ ] Reopening the app keeps the saved account shortcuts.
- [ ] No password or access token is stored in the saved-account list.

## Private messages
- [ ] Search for a test user and open a private conversation.
- [ ] Send text in both directions.
- [ ] Verify unread count changes for the recipient and clears after opening the chat.
- [ ] Verify sent, delivered, and read indicators where supported.
- [ ] Keep the chat open on both devices and verify new messages arrive without manual refresh.
- [ ] Test image, video, and voice-message sending separately.

## Groups and stories
- [ ] Create a test group, add a member, and verify both members can open it.
- [ ] Verify member removal and admin permissions with test accounts.
- [ ] Publish a test story and verify its audience/privacy behavior.
- [ ] Verify story views and reactions are visible only as intended.

## Profile, settings, and regression
- [ ] Edit display name, bio, and avatar; verify changes persist after reopening.
- [ ] Toggle private-account and presence settings; verify saved state after relaunch.
- [ ] Verify blocked users cannot interact as expected; unblock a test user.
- [ ] Confirm the approved dark navy / neon-blue Arabic RTL login and registration screens are unchanged.
- [ ] Navigate through Home, Reels, Messages, Profile, and Settings; check for blank screens or console/runtime errors.

## Report format
For every failed check, record: app version, phone model, Android version, exact steps, expected result, actual result, and a screenshot with private information hidden.

Do not treat a checkbox as passed until it has been tested on a real device.