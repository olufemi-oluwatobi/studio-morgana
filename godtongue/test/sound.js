// Sound runtime checks (web/sound.js), in a real browser: the soundtrack renders, repeats exactly, never clips,
// and a hit on a beat lands on the same moment as a picture event on that beat.
//   node test/sound.js            (slow: starts a browser; run it on its own, not in test/run.js)
//   CHROME=/path/to/chrome node test/sound.js   to use an installed browser
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSource } from '../core/build.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'out', 'sound-test');
const { chromium } = createRequire(import.meta.url)('playwright');
let pass = 0, fail = 0;
const ok = (name, cond, info = '') => { cond ? pass++ : fail++; console.log(`${cond ? '✓' : '✗'} ${name}${cond ? '' : '  ' + info}`); };

// a kick on every beat at 120 bpm; a card that pops in on beat 5 (2 s)
const src = `Let there be a flat video called beat, 200 by 200, on #000000, 4 s long, fps 30.
set the tempo to 120 bpm.
play "x...x...x...x..." on the kick from bar 1 to bar 3.
make a sticker called dot from ink, 80 by 80, at 100 100.
draw a rectangle called sq, 80 by 80, at 40 40.
enamel the sq in #ffffff.
bring in the dot at beat 5, fading.`;
const r = await buildSource(src, { engine: 'web', outDir: OUT, baseDir: ROOT });
ok('builds', r.ok, JSON.stringify(r.diagnostics?.slice(0, 2)));

const br = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const p = await br.newPage();
  await p.goto('file://' + path.join(OUT, 'index.html'));
  await p.waitForFunction(() => window.__gt || window.__gtError, null, { timeout: 60000 });
  const res = await p.evaluate(async () => {
    const T = __gt.video.seconds, a = await __gt.soundBuffer(48000), b = await __gt.soundBuffer(48000);
    const L = a.getChannelData(0), M = b.getChannelData(0);
    let peak = 0, diff = 0; for (let i = 0; i < L.length; i++) { peak = Math.max(peak, Math.abs(L[i])); diff = Math.max(diff, Math.abs(L[i] - M[i])); }
    // onsets: 5 ms windows whose peak jumps well above the one before
    // onsets: the first sample over a threshold after at least 50 ms below it
    const on = []; let quiet = 48000;
    for (let i = 0; i < L.length; i++) { if (Math.abs(L[i]) > .03) { if (quiet > 2400) on.push(i / 48000); quiet = 0; } else quiet++; }
    // the picture: when does the dot first show?
    let shown = null; for (let f = 50; f < 70; f++) { const cv = __gt.draw(f / 30), c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
      const x = c.getContext('2d'); x.drawImage(cv, 0, 0); if (x.getImageData(cv.width / 2, cv.height / 2, 1, 1).data[0] > 8) { shown = f / 30; break; } }
    return { len: a.length / 48000, T, peak, diff, on, shown, wav: (await __gt.soundWav()).length };
  });
  ok('renders the whole length', Math.abs(res.len - res.T) < .001, JSON.stringify(res.len));
  ok('repeats exactly (below one 16-bit step)', res.diff < 1 / 32768, String(res.diff));
  ok('never clips', res.peak > .2 && res.peak < .99, String(res.peak));
  ok('kicks land on the beats', res.on.length >= 4 && res.on.slice(0, 4).every((t, k) => Math.abs(t - k * .5) < .003), JSON.stringify(res.on));
  ok('a picture event on beat 5 is on the frame of the kick at 2 s', res.shown != null && Math.abs(res.shown - 2) <= 1 / 30 + 1e-6 && res.on.some(t => Math.abs(t - 2) < .003), JSON.stringify([res.shown, res.on]));
  ok('exports a WAV', res.wav > 1000);
} finally { await br.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
