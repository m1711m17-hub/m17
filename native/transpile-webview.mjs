import fs from 'node:fs';
import path from 'node:path';
import { transform } from 'esbuild';

const root = path.resolve('www/js');
const extensions = new Set(['.js', '.mjs']);
let changed = 0;

async function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full);
      continue;
    }
    if (!entry.isFile() || !extensions.has(path.extname(entry.name))) continue;
    // Keep third-party browser ESM bundles (MediaPipe/LiveKit) byte-for-byte intact.
    // Transpile only first-party app modules; vendor bundles must retain their published runtime.
    if (full.split(path.sep).includes('vendor')) continue;
    const source = fs.readFileSync(full, 'utf8');
    let result;
    try {
      result = await transform(source, {
        loader: 'js',
        target: ['chrome60'],
        format: 'esm',
        // Preserve native browser import() for MediaPipe. Rewriting it for older targets
        // can emit CommonJS require(), which is undefined inside Android WebView.
        supported: { 'dynamic-import': true },
        legalComments: 'none',
        sourcemap: false
      });
    } catch (error) {
      console.error(`Failed to transpile ${full}: ${error.message}`);
      throw error;
    }
    fs.writeFileSync(full, result.code);
    changed++;
  }
}

if (!fs.existsSync(root)) throw new Error('www/js directory is missing');
await walk(root);
console.log(`WebView compatibility transpilation complete: ${changed} JavaScript files -> Chrome 60 syntax`);
