// The director (docs/when.md), in a real browser: rules fire at the right moments, chains follow, groups count,
// "while" puts things back, bonds move with their source, and the same script always gives the same timeline.
//   node test/events.js            (starts a browser; run it on its own, not in test/run.js)
//   CHROME=/path/to/chrome node test/events.js
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSource } from '../core/build.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(import.meta.url)('playwright');
let pass = 0, fail = 0;
const ok = (name, cond, info = '') => { cond ? pass++ : fail++; console.log(`${cond ? '✓' : '✗'} ${name}${cond ? '' : '  ' + info}`); };

// a ball from x 100 to 700 over 3 s (200 px a second, so its right edge, 20 px out, reaches 700 at 2.9 s)
const src = `Let there be a flat video called ev, 800 by 400, on #ffffff, 5 s long, fps 30.
make a sticker called ball from ink, 40 by 40, at 100 200.
draw a circle called ball-c, 20 big, at 20 20.
enamel the ball-c in #111111.
make a sticker called wall from ink, 20 by 400, at 710 200.
make a sticker called flag from ink, 40 by 40, at 400 360.
make a sticker called twin from ink, 40 by 40, at 500 200.
${[1, 2, 3].map(i => `make a sticker called post-${i} from ink, 10 by 400, at ${200 + i * 100} 200.`).join('\n')}
move the ball to 700 200, at 0 s, over 3 s, linear.
when the ball touches the wall, change the ball to #e94f37 over 0.2 s.
when the ball is #e94f37, fade in the flag over 0 s.
whenever the ball touches any post, play the tick.
the third time the ball touches a post, play the impact.
while the ball is within 60 of the twin, the twin pulses, by 0.1, every 0.4 s.
when the ball moves right, move the twin 1 px left.
when the ball has been still for 0.5 s, play the pop.`;
const r = await buildSource(src, { engine: 'web', outDir: path.join(ROOT, 'out', 'events-test'), baseDir: ROOT });
ok('builds', r.ok, JSON.stringify(r.diagnostics?.slice(0, 2)));

const br = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const once = async () => {
    const p = await br.newPage();
    await p.goto('file://' + path.join(ROOT, 'out', 'events-test', 'index.html'));
    await p.waitForFunction(() => window.__gt || window.__gtError, null, { timeout: 60000 });
    const out = await p.evaluate(() => window.__gtError ? { err: window.__gtError } : {
      events: __gt.events.map(e => ({ t: e.t, line: e.line, what: e.what })), warnings: __gt.warnings,
      notes: __gt.scene.sound.notes.filter(n => n.t < 100).map(n => [n.i, n.t]),
      twin: __gt.scene.elements.find(e => e.name === 'twin').loops?.filter(l => l.t0 < 100) || [] });
    await p.close(); return out;
  };
  const a = await once(), b = await once();
  if (a.err) throw new Error(a.err);
  const at = (line) => a.events.filter(e => e.line === line).map(e => e.t);
  const near = (x, y, tol = 1 / 60 + 1e-6) => Math.abs(x - y) <= tol;
  ok('a touch lands on its moment', near(at(12)[0], 2.9), JSON.stringify(at(12)));
  ok('a chain: the colour change sets off the next rule once the colour has arrived', at(13).length === 1 && at(13)[0] > at(12)[0] && at(13)[0] <= at(12)[0] + .25, JSON.stringify([at(12), at(13)]));
  const ticks = a.notes.filter(n => n[0] === 'tick').map(n => n[1]);
  ok('whenever, over a group: one tick per post', ticks.length === 3 && ticks.every((t, k) => near(t, (300 + k * 100 - 5 - 20 - 100) / 200)), JSON.stringify(ticks));
  ok('the third time counts across the group', a.notes.filter(n => n[0] === 'impact').length === 1 && near(a.notes.find(n => n[0] === 'impact')[1], ticks[2]));
  ok('while: the pulse starts near the twin and stops when the ball has gone', a.twin.length === 1 && a.twin[0].t1 > a.twin[0].t0, JSON.stringify(a.twin));
  ok('a hold: still for 0.5 s after it stops', near(a.notes.find(n => n[0] === 'pop')?.[1], 3.5, .05), JSON.stringify(a.notes));
  ok('no rule is left unheard', !a.warnings.length, JSON.stringify(a.warnings));
  ok('the same script gives the same timeline', JSON.stringify(a) === JSON.stringify(b));
} finally { await br.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
