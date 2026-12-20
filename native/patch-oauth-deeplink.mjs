import fs from 'node:fs';

const manifest = 'android/app/src/main/AndroidManifest.xml';
if (!fs.existsSync(manifest)) throw new Error('AndroidManifest.xml not found');
let xml = fs.readFileSync(manifest, 'utf8');
const filter = (host, path) => `    <intent-filter>
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data android:scheme="com.m17.social" android:host="${host}"${path ? ` android:path="${path}"` : ''} />
      </intent-filter>
`;
const wanted = [['auth', '/callback'], ['post', null], ['u', null], ['live', null]].filter(([host]) => !xml.includes(`android:host="${host}"`));
if (!wanted.length) { console.log('NEXORA deep links already configured'); process.exit(0); }
const activity = /<activity\b(?=[^>]*android:name="[^"]*MainActivity")[^>]*>[\s\S]*?<\/activity>/;
if (!activity.test(xml)) throw new Error('MainActivity block not found in AndroidManifest.xml');
xml = xml.replace(activity, (block) => block.replace('</activity>', wanted.map(([h, p]) => filter(h, p)).join('') + '    </activity>'));
fs.writeFileSync(manifest, xml);
console.log('NEXORA deep links configured: ' + wanted.map(([h]) => h).join(', '));
