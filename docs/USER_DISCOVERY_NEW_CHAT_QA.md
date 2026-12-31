# NEXORA user discovery and new conversation QA

Scope: verify the existing user-search and private-conversation entry points. This is a test checklist only; it does not introduce a new feature or duplicate messaging implementation.

## Test setup
- Use two real test accounts, A and B, with distinct usernames.
- Confirm both accounts can sign in and have completed any required profile setup.
- Run on a narrow Android screen with Arabic RTL enabled.
- Do not use production users or expose private account data in screenshots.

## Search and discovery
1. Search for B by exact username; confirm the correct account appears.
2. Search using a partial username; confirm results are relevant and do not expose unrelated private fields.
3. Search with Arabic text and mixed Arabic/Latin characters; confirm RTL layout and cursor direction remain usable.
4. Search for a username that does not exist; show a clear empty state rather than a blank screen.
5. Submit an empty or whitespace-only query; avoid unnecessary requests and show a helpful prompt.
6. Rapidly change the query; ensure stale responses do not replace newer results.
7. Lose connectivity during search; show a recoverable error and allow retry.
8. Confirm result rows remain tappable without accidental activation of adjacent controls.

## Start or resume a private conversation
9. Tap B from search results; open the existing private thread if one already exists.
10. If no thread exists, create/open exactly one conversation; repeated taps must not create duplicates.
11. Confirm the header identifies B and the conversation is private.
12. Send a short Arabic message; confirm it appears once and the recipient receives it.
13. Return to the conversation list; confirm the thread is visible and sorted by latest activity.
14. Block or unavailable account states (if already supported) must prevent sending with a clear explanation; do not add new blocking behavior as part of this checklist.

## Privacy and resilience
15. Confirm search results do not reveal phone, email, private profile fields, or message previews not already authorized.
16. Sign out and sign back in; confirm the account context is refreshed and another user's cached results are not shown.
17. Background and resume the app during search; confirm the screen recovers without duplicate requests or stale content.
18. Verify Arabic RTL, dark navy background, neon-blue focus/selection, readable contrast, and touch targets on Android.

## Acceptance
- All applicable checks pass on a physical Android device.
- No duplicate private threads or duplicate message sends.
- Empty, loading, offline, and error states are understandable in Arabic.
- No regressions in existing chat, receipts, media, groups, stickers, or story flows.

Record device model, Android version, app build, test account labels (not credentials), and failures below.

## Test record
- Device / Android:
- App build:
- Date:
- Passed:
- Failed / notes:
