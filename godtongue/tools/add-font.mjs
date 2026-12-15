// Adds a family to godtongue/fonts from Fontsource (the Google Fonts and other open fonts, as npm packages; each keeps its
// own licence, mostly the SIL Open Font License). Every subset comes along, so accented and non-Latin letters set.
//   node tools/add-font.mjs "Playfair Display" "Noto Sans"            every weight and style
//   node tools/add-font.mjs "Noto Sans" --weights 400,700 --upright   only those
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), FONTS = path.join(HERE, '..', 'fonts');
const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : null; };
const weights = opt('--weights')?.split(',').map(Number), upright = args.includes('--upright') && args.splice(args.indexOf('--upright'), 1);
if (!args.length) { console.log('usage: node tools/add-font.mjs "Family Name" … [--weights 400,700] [--upright]'); process.exit(1); }
for (const family of args) {
  const slug = family.toLowerCase().trim().replace(/\s+/g, '-'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'font-'));
  try { execFileSync('npm', ['pack', `@fontsource/${slug}`, '--silent'], { cwd: tmp, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch { console.log(`${family}: not on Fontsource (check the spelling on fontsource.org)`); continue; }
  const tgz = fs.readdirSync(tmp).find(f => f.endsWith('.tgz')); execFileSync('tar', ['xzf', tgz], { cwd: tmp });
  const src = path.join(tmp, 'package', 'files'), dst = path.join(FONTS, slug, 'files'); fs.mkdirSync(dst, { recursive: true });
  let n = 0, bytes = 0;
  for (const f of fs.readdirSync(src)) {
    const m = f.match(/-(\d+)-(normal|italic)\.woff2$/); if (!m) continue;
    if (weights && !weights.includes(+m[1])) continue; if (upright && m[2] === 'italic') continue;
    fs.copyFileSync(path.join(src, f), path.join(dst, f)); n++; bytes += fs.statSync(path.join(dst, f)).size;
  }
  for (const f of ['LICENSE', 'README.md']) if (fs.existsSync(path.join(tmp, 'package', f))) fs.copyFileSync(path.join(tmp, 'package', f), path.join(FONTS, slug, f));
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`${family}: ${n} files, ${(bytes / 1024).toFixed(0)} KB → fonts/${slug}`);
}
