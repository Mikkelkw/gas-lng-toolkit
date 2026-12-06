// Renders scripts/og/card.html to public/og-image.png (1200 x 630) with headless Chrome.
// Run from site/: node scripts/build-og.mjs. Set CHROME_PATH if Chrome is elsewhere.
// The PNG is committed, so a normal build does not need Chrome.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, renameSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const chrome = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const card = pathToFileURL(resolve('scripts/og/card.html')).href;
const dir = mkdtempSync(join(tmpdir(), 'og-'));
const shot = join(dir, 'og.png');
execFileSync(chrome, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
  '--force-device-scale-factor=1', '--window-size=1200,630', '--virtual-time-budget=3000',
  `--screenshot=${shot}`, card,
], { stdio: 'ignore' });
renameSync(shot, 'public/og-image.png');
console.log(`og-image.png written (${statSync('public/og-image.png').size} bytes)`);
