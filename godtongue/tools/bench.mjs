// How long a video takes to make, and where the time goes.
//   CHROME=/path/to/chrome node tools/bench.mjs examples/styles/*.gt [--frames 40] [--gpu]
// For each piece: compile, page build (Node), page start in the browser (fonts, masks, maps), then a sample of frames
// spread over the piece (in runs of consecutive frames, as an export draws them), each split into compose (2D maps of faces that move: text animators, reveals, coats), draw
// (WebGL) and encode (JPEG). From those: seconds of work per second of video, and a 60 s Short and a 10 min video.
// Without --gpu the browser uses SwiftShader (software GL), as the exporter does on a machine with no graphics card.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { buildSource } from '../core/build.js';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const N = +opt('--frames', 40), gpu = args.includes('--gpu') && args.splice(args.indexOf('--gpu'), 1);
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url);
const { chromium } = req('playwright');
const glArgs = gpu ? ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const br = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: glArgs });
const rows = [], med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] || 0; }, sum = (a) => a.reduce((x, y) => x + y, 0);
for (const file of args) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-'));
  const r = await buildSource(fs.readFileSync(file, 'utf8'), { engine: 'web', outDir: out, baseDir: path.dirname(file), file });
  if (!r.ok) { console.log(`✗ ${file}: ${r.diagnostics?.find(d => d.level === 'error')?.msg}`); continue; }
  const html = fs.readdirSync(out, { recursive: true }).find(f => String(f).endsWith('index.html')), htmlPath = path.join(out, String(html));
  const p = await br.newPage({ viewport: { width: 400, height: 300 } });
  const t0 = Date.now(); await p.goto('file://' + htmlPath);
  await p.waitForFunction(() => window.__gt || window.__gtError, null, { timeout: 300000 });
  const start = Date.now() - t0, info = await p.evaluate(() => ({ video: __gt.video, buildMs: __gt.buildMs }));
  const secs = info.video?.seconds || 1, fps = info.video?.fps || 30, T = { compose: [], draw: [], encode: [], total: [] };
  // frames run in order, as an export does (a jump in time recomposes everything): 4 runs of consecutive frames,
  // spread over the piece, each run's first frame left out
  const W = 4, per = Math.max(2, Math.round(N / W));
  for (let w = 0; w < W; w++) for (let k = 0; k <= per; k++) {
    const t = (w + .1) * secs / W + k / fps, a = Date.now();
    await p.evaluate((x) => __gt.frame(x).length, Math.min(t, secs - 1 / fps));
    const tm = await p.evaluate(() => __gt.times); if (k === 0) continue;
    T.total.push(Date.now() - a); for (const key of ['compose', 'draw', 'encode']) T[key].push(tm[key]);
  }
  await p.close();
  // mean per frame (the frames are a fair sample of the piece), so work per second of video = mean × fps
  const mean = (a) => sum(a) / a.length, perVideoSec = mean(T.total) * fps / 1000;
  rows.push({ piece: path.basename(file, '.gt'), seconds: secs, compileMs: r.ms.compile, buildMs: r.ms.build ?? r.ms.engine ?? null, html_KB: Math.round(fs.statSync(htmlPath).size / 1024),
    startMs: start, frameMs: Math.round(mean(T.total)), medianMs: med(T.total), composeMs: Math.round(mean(T.compose)), drawMs: Math.round(mean(T.draw)), encodeMs: Math.round(mean(T.encode)),
    workPerVideoSecond: +perVideoSec.toFixed(1), short60s_min: +(perVideoSec * 60 / 60).toFixed(1), long10min_min: +(perVideoSec * 600 / 60).toFixed(0) });
  fs.rmSync(out, { recursive: true, force: true });
}
await br.close();
console.table(rows);
console.log(`${gpu ? 'GPU' : 'SwiftShader (software GL)'} · ${os.cpus().length} CPU cores · ${N} frames sampled per piece · encode is the JPEG for export; ffmpeg's H.264 encode comes after and is not counted`);
fs.mkdirSync('out', { recursive: true }); fs.writeFileSync('out/bench.json', JSON.stringify({ gpu: !!gpu, cores: os.cpus().length, rows }, null, 2));
