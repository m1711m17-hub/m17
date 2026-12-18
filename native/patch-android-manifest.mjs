import fs from 'node:fs';

const manifestPath = 'android/app/src/main/AndroidManifest.xml';
if (!fs.existsSync(manifestPath)) throw new Error('AndroidManifest.xml not found');

let xml = fs.readFileSync(manifestPath, 'utf8');
if (!/<manifest\b/.test(xml) || !/<application\b/.test(xml) || !/<\/manifest>\s*$/.test(xml)) {
  throw new Error('AndroidManifest.xml has an unexpected structure; refusing to modify it');
}

const permissions = [
  'POST_NOTIFICATIONS',
  'CAMERA',
  'RECORD_AUDIO',
  'MODIFY_AUDIO_SETTINGS',
  'USE_FULL_SCREEN_INTENT',
  'VIBRATE',
  'READ_MEDIA_IMAGES',
  'READ_MEDIA_VIDEO',
  'READ_MEDIA_VISUAL_USER_SELECTED',
  'READ_EXTERNAL_STORAGE'
];

const missing = permissions
  .filter(name => !xml.includes(`android.permission.${name}`))
  .map(name => `    <uses-permission android:name="android.permission.${name}" />`);

if (missing.length) {
  xml = xml.replace(/(<application\b)/, missing.join('\n') + '\n\n    $1');
}

if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(xml)) {
  throw new Error('Invalid control character found in AndroidManifest.xml');
}
fs.writeFileSync(manifestPath, xml);
console.log(`Android manifest permissions verified; added ${missing.length} missing entries.`);
