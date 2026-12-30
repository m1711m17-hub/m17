# NEXORA PRO — Sticker Picker & Story Editor QA

This is a focused regression checklist for the neon sticker picker and story editor. It supplements `docs/ANDROID_QA_CHECKLIST.md`; it does not replace the general Android, messaging, or story checks.

## Test setup
- Install the APK built from the `stickers-story-neon` feature branch or a later build containing that commit.
- Use a test account and a test conversation.
- Test on a real Android phone. Record the phone model, Android/ColorOS version, and app build number.
- Do not use real private media or share login credentials, OTPs, or access tokens.

## Sticker / emoji / keyboard panel
- [ ] Open a private chat, tap the composer smiley, and confirm the sticker panel opens below the composer without covering the message list or appearing above the keyboard.
- [ ] Switch through clock/recent, stickers, emoji, GIF, and settings tabs; each tab shows its own content and selected state.
- [ ] Open the flame and cat tabs; verify they show usage / personal-sticker content rather than duplicating the sticker-pack list.
- [ ] Tap a sticker and verify it is inserted or sent according to the current composer behavior exactly once.
- [ ] Tap the emoji tab, choose an emoji, and verify the panel remains stable and the emoji is inserted once.
- [ ] With the panel open, tap the composer input; verify the panel closes and the Android keyboard opens.
- [ ] With the keyboard open, tap the smiley; verify the keyboard hides and the panel opens.
- [ ] Tap the smiley again; verify the panel closes cleanly.
- [ ] Repeat the same open/close sequence in a group chat.
- [ ] Rotate the device or navigate away and back; verify no stacked panels, invisible overlay, or unresponsive composer remains.

## Story editor
- [ ] Choose a photo for a story; verify the editor opens and the story is not published immediately.
- [ ] Choose a video; verify the editor opens and the preview remains usable.
- [ ] Open text, stickers, sound, filters, and save tools; verify each action responds without closing the editor unexpectedly.
- [ ] Add text and publish; verify the overlay appears on the published story.
- [ ] Select a sound and publish; verify the selected sound URL is attached to the story when supported.
- [ ] Apply a photo filter or sticker and publish; verify the resulting media reflects the edit.
- [ ] Switch between story and close-friends audience; verify the selected audience is respected.
- [ ] Open the specific-people audience list and verify its saved selection is shown before publishing.
- [ ] Back out of the editor; verify the story was not published.
- [ ] Verify the story can be opened by an intended viewer and is hidden from a test account outside the selected audience.

## Failure report
For each failure, record the test number, exact steps, expected result, actual result, app build, phone model, Android/ColorOS version, and a screenshot with private information hidden. Mark PASS only after a real-device test.

## Known scope
This checklist validates UI and user-visible behavior only. It does not prove backend privacy, media processing correctness, or delivery reliability without the corresponding server-side and two-account tests.
