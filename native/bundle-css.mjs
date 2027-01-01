import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const indexPath = path.join(root, 'www/index.html');
const html = fs.readFileSync(indexPath, 'utf8');
const linkPattern = /<link\\s+rel=["']stylesheet["']\\s+href=["']([^"']+)["']\\s*\\/?>(?:\\r?\\n)?/g;
const links = [...html.matchAll(linkPattern)];
if (links.length < 2) {
  console.log('Stylesheet bundle already present or no bundle needed.');
  process.exit(0);
}

const sections = [];
for (const match of links) {
  const href = match[1];
  if (!href.startsWith('css/') || href.includes('..')) {
    throw new Error('Unexpected stylesheet path: ' + href);
  }
  const file = path.join(root, 'www', href);
  if (!fs.existsSync(file)) throw new Error('Missing stylesheet: ' + file);
  sections.push('/* ===== ' + href + ' ===== */\\n' + fs.readFileSync(file, 'utf8'));
}

const bundlePath = path.join(root, 'www/css/nexora-bundle.css');
fs.writeFileSync(bundlePath, sections.join('\\n\\n'));
let first = true;
const optimized = html.replace(linkPattern, () => {
  if (!first) return '';
  first = false;
  return '<link rel="stylesheet" href="css/nexora-bundle.css">\\n';
});
fs.writeFileSync(indexPath, optimized);
console.log('Bundled ' + links.length + ' stylesheets into one request (' + fs.statSync(bundlePath).size + ' bytes).');
