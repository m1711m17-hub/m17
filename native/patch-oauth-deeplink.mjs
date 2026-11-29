import fs from 'node:fs';

const manifest = 'android/app/src/main/AndroidManifest.xml';
if (!fs.existsSync(manifest)) throw new Error('AndroidManifest.xml not found');
let xml = fs.readFileSync(manifest, 'utf8');
if (xml.includes('com.m17.social') && xml.includes('android:host="auth"')) {
  console.log('NEXORA OAuth deep link already configured');
  process.exit(0);
}
const activity = /<activity\\b(?=[^>]*android:name="[^"]*MainActivity")[^>]*>[\\s\\S]*?<\\/activity>/;
if (!activity.test(xml)) throw new Error('MainActivity block not found in AndroidManifest.xml');
xml = xml.replace(activity, (block) => block.replace('</activity>', `    <intent-filter>
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data android:scheme="com.m17.social" android:host="auth" android:path="/callback" />
      </intent-filter>
    </activity>`));
fs.writeFileSync(manifest, xml);
console.log('NEXORA OAuth deep link configured');
