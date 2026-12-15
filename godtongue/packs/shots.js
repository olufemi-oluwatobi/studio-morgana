// Shots and transitions (docs/shots.md). A video can be a run of shots; whatever is made after a shot is declared
// belongs to it, and times written inside it count from its start.
//   Let there be a shot called intro, 4 s long.
//   Cut to the next shot with a clock wipe, 0.8 s.        any of gl-transitions' 480, by its name in words
//   Cut to the menu with an ink bleed, 1.2 s, smoothness 0.4.    a parameter by its name
// Between shots, both are drawn and the transition mixes them; a cut without "with" is a hard cut.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isWord } from '../core/phrases.js';

let LIB = null;
export const library = () => LIB ||= JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'transitions.json'), 'utf8'));
const squash = (s) => s.toLowerCase().replace(/colour/g, 'color').replace(/grey/g, 'gray').replace(/[^a-z0-9]/g, '');   // British spellings too
// "clock wipe" → ClockWipe; "an ink bleed" → InkBleed; "cube" → cube
export function findTransition(words) {
  const T = library().transitions, key = squash(words.join(''));
  const names = Object.keys(T), exact = names.find(n => squash(n) === key);
  if (exact) return exact;
  return names.find(n => squash(n) === key + 'transition') || null;
}
const TIMEWORDS = ['at', 'from', 'until', 'till', 'between', 'by'];

export default function shots(reg) {
  // times inside a shot count from its start: "at 1 s" in the second shot is 1 s into it
  reg.rewrite((ctx, toks) => {
    const t0 = ctx.shotT0 || 0; if (!t0) return toks;
    return toks.map((x, i) => x.t === 'num' && x.unit === 's' && (isWord(toks[i - 1], ...TIMEWORDS) || (isWord(toks[i - 1], 'and') && toks.slice(0, i).some(y => isWord(y, 'between')))) ? { ...x, v: x.v + t0 } : x);
  });

  const v = reg.verbs.get('let'), orig = v.run.bind(v);
  v.run = (ctx, toks, s, ...more) => {
    // Let there be a shot called intro, 4 s long.
    const t = toks.filter(x => !isWord(x, 'there', 'be', 'a', 'an', 'new'));
    if (isWord(t[0], 'shot', 'scene')) {
      const ci = t.findIndex(x => isWord(x, 'called', 'named'));
      const name = ci >= 0 && t[ci + 1]?.t === 'word' ? t[ci + 1].v : `shot-${(ctx.doc.shots?.length || 0) + 1}`;
      const len = t.find((x, i) => x.t === 'num' && (x.unit === 's' || isWord(t[i + 1], 'seconds', 's')) );
      if (!len) ctx.err('how long is the shot?', `e.g. "Let there be a shot called ${name}, 4 s long."`);
      const S = (ctx.doc.shots ||= []), prev = S[S.length - 1], start = prev ? prev.t0 + prev.dur : 0;
      S.push({ name, t0: start, dur: len.v, from: Object.keys(ctx.doc.elements || {}).length, ...(ctx.pendingCut ? { in: ctx.pendingCut } : {}) });
      ctx.pendingCut = null; ctx.shotT0 = start;
      if (ctx.doc.video) ctx.doc.video.seconds = Math.max(ctx.doc.video.seconds || 0, start + len.v);
      return;
    }
    return orig(ctx, toks, s, ...more);
  };

  // Cut to the next shot with a clock wipe, 0.8 s.   (engrave's "cut" and the room's "cut a window" keep their meaning)
  const cut = reg.verbs.get('cut'), corig = cut?.run.bind(cut);
  const run = (ctx, toks, s, ...more) => {
    if (!isWord(toks[0], 'to')) { if (corig) return corig(ctx, toks, s, ...more); ctx.err('cut to what?', 'e.g. "cut to the next shot with a clock wipe."'); }
    const w = toks.findIndex(x => isWord(x, 'with'));
    const target = toks.slice(1, w < 0 ? toks.length : w).filter(x => x.t === 'word' && !isWord(x, 'the', 'a', 'an')).map(x => x.v);
    const comma = toks.findIndex((x, i) => i > w && x.t === ',');
    const tw = w < 0 ? [] : toks.slice(w + 1, comma < 0 ? toks.length : comma).filter(x => x.t === 'word' && !isWord(x, 'a', 'an', 'the', 'transition')).map(x => x.v);
    const cut = { dur: .8 };
    if (tw.length) {
      const name = findTransition(tw);
      if (!name) { const T = Object.keys(library().transitions); ctx.err(`no transition called "${tw.join(' ')}"`, ctx.suggest(tw.join(''), T) || `there are ${T.length}, e.g. fade, clock wipe, cube, ink bleed, book flip, cross zoom, dreamy`); }
      cut.name = name;
    }
    // ", 0.8 s" and ", <parameter> <value>" (parameters by their names in the library: "smoothness 0.4", "direction 1 0")
    const opts = comma < 0 ? [] : toks.slice(comma + 1); const def = cut.name ? library().transitions[cut.name].defaults : {};
    const sec = opts.find(x => x.t === 'num' && x.unit === 's'); if (sec) cut.dur = sec.v;
    for (let i = 0; i < opts.length; i++) {
      if (opts[i].t !== 'word') continue;
      const p = Object.keys(def).find(k => squash(k) === squash(opts[i].v)); if (!p) continue;
      const vals = []; let j = i + 1; while (opts[j]?.t === 'num') vals.push(opts[j++].v);
      const col = opts[j]?.t === 'color' ? opts[j].v : null;
      if (col) { const rgb = [1, 3, 5].map(k => parseInt(col.slice(k, k + 2), 16) / 255); cut.params = { ...cut.params, [p]: Array.isArray(def[p]) && def[p].length === 4 ? [...rgb, 1] : rgb }; }
      else if (vals.length) cut.params = { ...cut.params, [p]: vals.length === 1 ? vals[0] : vals };
    }
    const S = ctx.doc.shots || [];
    if (target.join(' ') === 'next shot' || target.join(' ') === 'next scene' || !target.length) ctx.pendingCut = cut;
    else { const sh = S.find(x => x.name === target.join('-')); if (sh) sh.in = cut; else ctx.pendingCut = { ...cut, to: target.join('-') }; }
  };
  if (cut) cut.run = run;
  else reg.verb({ words: ['cut'], help: 'Cut to the next shot, with a transition: "cut to the next shot with a clock wipe, 0.8 s."', examples: ['cut to the next shot with a cube, 1 s.'], run });

  // Bring in the poster at 1 s with an ink bleed, 1.2 s.   (any transition, on one object, from nothing to it)
  const br = reg.verbs.get('bring'), borig = br.run.bind(br);
  br.run = (ctx, toks, s, ...more) => {
    const w = toks.findIndex(x => isWord(x, 'with'));
    if (!isWord(toks[0], 'in') || w < 0) return borig(ctx, toks, s, ...more);
    let e2 = toks.findIndex((x, i) => i > w && (x.t === ',' || isWord(x, 'at'))); if (e2 < 0) e2 = toks.length;
    const tw = toks.slice(w + 1, e2).filter(x => x.t === 'word' && !isWord(x, 'a', 'an', 'the', 'transition')).map(x => x.v);
    const name = findTransition(tw);
    if (!name) return borig(ctx, toks, s, ...more);
    const after = toks.slice(e2), sec = after.find((x, i) => x.t === 'num' && x.unit === 's' && !isWord(after[i - 1], 'at'));
    const rest = [...toks.slice(0, w), ...after.filter(x => x !== sec)];
    const before = new Map(Object.entries(ctx.doc.elements || {}).map(([n, e]) => [n, e.enter]));
    borig(ctx, rest, s, ...more);
    const T = library().transitions[name];
    for (const [n, e] of Object.entries(ctx.doc.elements || {})) if (e.enter && e.enter !== before.get(n))
      e.enter = { ...e.enter, style: 'transition', name, dur: sec?.v ?? .8, glsl: T.glsl, types: T.types, params: { ...T.defaults } };
  };

  // after the last sentence: which shot each thing belongs to (things made before the first shot belong to all)
  reg.finish((ctx) => {
    const S = ctx.doc.shots; if (!S?.length) return;
    const names = Object.keys(ctx.doc.elements || {});
    S.forEach((sh, k) => { const end = S[k + 1]?.from ?? names.length; for (const n of names.slice(sh.from, end)) ctx.doc.elements[n].shot = k; });
    for (const sh of S) if (sh.in?.name) { const T = library().transitions[sh.in.name]; sh.in = { ...sh.in, glsl: T.glsl, types: T.types, params: { ...T.defaults, ...(sh.in.params || {}) } }; }
  });
}
