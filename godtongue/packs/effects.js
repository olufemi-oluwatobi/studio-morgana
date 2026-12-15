// Effects (docs/effects.md): pixi-filters' shaders, on one object or over everything, always or for a while.
//   Give everything a bloom, 40%.                    light that spills from the bright parts
//   Make the ball blurred by its motion.             motion blur from its real speed and direction
//   Give everything a zoom blur at 2 s, for 0.4 s, from the logo.
//   Send a shockwave out from the logo at 2 s.
//   Give everything an old film look. / a CRT look. / an RGB split, 8. / a colour grade, contrast 1.2, saturation 0.8.
//   Make everything pixelated, 12, at 3 s, for 0.5 s.     Give the badge a bulge, 0.6.
import { isWord } from '../core/phrases.js';
import { readThings } from './english.js';

// words → effect kinds (longest first)
export const FX = [
  ['blurred by its motion', 'motion'], ['motion blur', 'motion'], ['motion-blurred', 'motion'], ['zoom blur', 'zoom'], ['bloom', 'bloom'], ['blooming', 'bloom'],
  ['shockwave', 'shockwave'], ['shock wave', 'shockwave'], ['rgb split', 'rgbsplit'], ['colour split', 'rgbsplit'], ['color split', 'rgbsplit'], ['chromatic aberration', 'rgbsplit'],
  ['old film look', 'oldfilm'], ['old film', 'oldfilm'], ['film look', 'oldfilm'], ['crt look', 'crt'], ['crt', 'crt'], ['tv look', 'crt'],
  ['colour grade', 'grade'], ['color grade', 'grade'], ['grade', 'grade'], ['pixelated', 'pixelate'], ['pixelate', 'pixelate'], ['bulge', 'bulge'], ['bulging', 'bulge'], ['pinch', 'pinch'],
];
const EVERY = ['everything', 'video', 'frame', 'picture', 'screen', 'whole'];
const words = (toks) => toks.filter(x => x.t === 'word').map(x => x.v);
function findFx(toks) {
  const ws = words(toks).join(' ');
  for (const [p, k] of FX) { const re = new RegExp(`(^| )${p.replace(/ /g, ' ')}( |$)`); if (re.test(ws)) return { kind: k, phrase: p }; }
  return null;
}
// the rest of the sentence: an amount, named settings, a time window and a centre ("from the logo")
function settings(ctx, toks, kind) {
  const p = {}, ws = toks;
  for (let i = 0; i < ws.length; i++) {
    const x = ws[i];
    if (x.t === 'num' && x.unit === 'pct') p.amount = x.v / 100;
    else if (x.t === 'num' && x.unit !== 's' && !isWord(ws[i - 1], 'at', 'for', 'over', 'threshold', 'contrast', 'saturation', 'brightness', 'gamma', 'sepia', 'noise', 'scratches', 'curvature', 'lines', 'radius', 'speed', 'wavelength'))
      p.amount ??= x.v;
    if (x.t === 'word' && ws[i + 1]?.t === 'num' && ['threshold', 'contrast', 'saturation', 'brightness', 'gamma', 'sepia', 'noise', 'scratches', 'curvature', 'lines', 'radius', 'speed', 'wavelength'].includes(x.v)) p[x.v] = ws[i + 1].v;
    if (isWord(x, 'at') && ws[i + 1]?.t === 'num') p.t0 = ws[i + 1].v;
    if (isWord(x, 'for', 'over') && ws[i + 1]?.t === 'num') p.dur = ws[i + 1].v;
    if (isWord(x, 'from', 'round', 'around', 'on') && ws[i + 1]) { const { things } = readThings(ctx, ws, i + 1); if (things[0]?.el) p.from = things[0].name; }
    if (isWord(x, 'warmer', 'warm')) Object.assign(p, { color: [1.06, 1, .9] });
    if (isWord(x, 'cooler', 'cool', 'colder')) Object.assign(p, { color: [.92, 1, 1.08] });
  }
  if (kind === 'shockwave') p.dur ??= 1.6;
  return p;
}
function add(ctx, kind, target, p) { (ctx.doc.effects ||= []).push({ kind, ...(target ? { target } : {}), ...p }); }

export default function effects(reg) {
  for (const verb of ['give', 'make']) {
    const v = reg.verbs.get(verb); if (!v) continue; const orig = v.run.bind(v);
    v.run = (ctx, toks, s, ...more) => {
      const fx = findFx(toks);
      if (!fx) return orig(ctx, toks, s, ...more);
      let i = 0; while (isWord(toks[i], 'the', 'a', 'an', 'all')) i++;
      if (isWord(toks[i], ...EVERY)) { add(ctx, fx.kind, null, settings(ctx, toks.slice(i + 1), fx.kind)); return; }
      const { things, i: j } = readThings(ctx, toks, 0);
      if (!things.length || !things.every(t => t.el)) return orig(ctx, toks, s, ...more);   // effects act on objects (or everything)
      for (const th of things) add(ctx, fx.kind, th.name, settings(ctx, toks.slice(j), fx.kind));
    };
  }
  // Send a shockwave out from the logo at 2 s.
  const sv = reg.verbs.get('send'); const sorig = sv?.run.bind(sv);
  const send = (ctx, toks, s, ...more) => {
    const fx = findFx(toks);
    if (fx?.kind !== 'shockwave') { if (sorig) return sorig(ctx, toks, s, ...more); ctx.err('send what?'); }
    add(ctx, 'shockwave', null, settings(ctx, toks, 'shockwave'));
  };
  if (sv) sv.run = send; else reg.verb({ words: ['send'], help: 'Send a shockwave out from something: "send a shockwave out from the logo at 2 s."', examples: ['send a shockwave out from the logo at 2 s.'], run: send });
}
