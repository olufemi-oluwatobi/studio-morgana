// Export a godtongue video: node web/video.cjs <index.html> <out.mp4>
// Frames come from the web runtime (window.__gt.frame(t)); the soundtrack from the same page (window.__gt.soundWav(), rendered
// offline with Web Audio, see web/sound.js); ffmpeg only encodes and joins them.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
(async () => {
  const [html, out] = process.argv.slice(2);
  const tmp = fs.mkdtempSync(path.join(path.dirname(path.resolve(out)), 'frames-'));
  const br = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });   // CHROME=/path/to/chrome to use an installed browser
  const p = await br.newPage({ viewport: { width: 400, height: 500 } });
  await p.goto('file://' + path.resolve(html));
  await p.waitForFunction(() => window.__gt || window.__gtError, null, { timeout: 120000 });
  const err = await p.evaluate(() => window.__gtError); if (err) throw new Error(err);
  const video = await p.evaluate(() => __gt.video);
  // the director's log: what each rule did, and the rules that never happened
  const { events = [], warnings = [] } = await p.evaluate(() => ({ events: __gt.events, warnings: __gt.warnings }));
  for (const e of events) process.stdout.write(`${e.t.toFixed(2).padStart(6)} s  ${e.what.padEnd(6)} line ${e.line}${e.it ? ' (' + e.it + (e.other ? ', ' + e.other : '') + ')' : ''}: ${e.text}\n`);
  for (const w of warnings) process.stdout.write(`warning: ${w}\n`);
  const N = Math.round(video.seconds * video.fps), t0 = Date.now();
  for (let f = 0; f < N; f++) {
    const url = await p.evaluate((t) => __gt.frame(t), f / video.fps);
    fs.writeFileSync(path.join(tmp, `f${String(f).padStart(4, '0')}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
    if (f % 60 === 0) process.stdout.write(`frame ${f}/${N}\n`);
  }
  const drawS = (Date.now() - t0) / 1000;
  const wav = await p.evaluate(() => __gt.soundWav ? __gt.soundWav() : null);
  if (wav) fs.writeFileSync(path.join(tmp, 'sound.wav'), Buffer.from(wav, 'base64'));
  await br.close();
  const audio = wav ? ['-i', path.join(tmp, 'sound.wav'), '-c:a', 'aac', '-b:a', '192k', '-t', String(video.seconds)] : [];
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-framerate', String(video.fps), '-i', path.join(tmp, 'f%04d.jpg'), ...audio, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
  fs.rmSync(tmp, { recursive: true });
  console.log(JSON.stringify({ frames: N, drawSeconds: drawS, perFrameMs: Math.round(drawS * 1000 / N), sound: !!wav, out }));
})().catch(e => { console.error(e.message); process.exit(1); });
