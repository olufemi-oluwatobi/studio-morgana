// Text animators (docs/text.md), the way After Effects animates type: every letter, word or line is its own unit; an
// animator says what the units start as (coming in) or end as (going out), and the units take turns.
//   Animate the title in letter by letter, rising, at 1 s, over 1.2 s.          a preset
//   Animate the title in word by word from 80 lower, invisible, turned 12, blurred 6, at 1 s, over 1 s, springy.
//   Animate the title out letter by letter, from the middle, to 40 higher, invisible, at 5 s, over 0.6 s.
//   Animate the title in letter by letter, scrambled, at 2 s, over 1.5 s.     random letters settle into the words
//   Make the title wiggle, 4 far, turning 6.                                    every letter drifts on its own, all the time
//   Light up the title word by word in #ffd23f at 2 s, over 3 s.               karaoke: each word takes the colour and keeps it
//   Pick out "FREE" from the title as free.                                     those letters as their own layer, to style apart
// Units take turns in reading order, or "backwards", "from the middle", "from the edges", "in random order".
// What can change: N lower / higher / left / right, invisible (or N% opacity), N% size, N times bigger, turned N,
// blurred N, N apart (letters spread out along the line), slanted N, flipped, swung, in a colour, scrambled, flickering, typed.
import { isWord } from '../core/phrases.js';
import { readThings } from './english.js';
import { easeFrom } from './motion.js';
import { shape } from '../core/glyphs.js';

// presets: what each unit starts as, in em (the text's size); "rising" out ends as the same thing going on up
export const PRESETS = {
  rising: { y: .6, opacity: 0, ease: 'easeOutCubic' },
  dropping: { y: -.6, opacity: 0, ease: 'easeOutCubic' },
  falling: { y: -1.1, ease: 'easeOutBounce', opacity: 0, fadeFast: true },
  bouncing: { y: -1.1, ease: 'easeOutBounce', opacity: 0, fadeFast: true },
  sliding: { x: .5, opacity: 0, ease: 'easeOutCubic' },
  popping: { scale: 0, opacity: 0, ease: 'easeOutBack' },
  zooming: { scale: 3.5, opacity: 0, blur: .08, ease: 'easeOutExpo' },
  focusing: { blur: .25, opacity: 0, scale: 1.15, ease: 'easeOutCubic' },
  blurring: { blur: .25, opacity: 0, scale: 1.15, ease: 'easeOutCubic' },
  spinning: { turn: -200, scale: 0, opacity: 0, ease: 'easeOutBack' },
  flipping: { flip: 90, opacity: 0, ease: 'easeOutBack' },
  swinging: { swing: 90, opacity: 0, ease: 'easeOutBack' },
  gathering: { track: .6, opacity: 0, ease: 'easeOutExpo' },
  tracking: { track: .6, opacity: 0, ease: 'easeOutExpo' },
  stretching: { sx: 3, opacity: 0, ease: 'easeOutExpo' },
  skidding: { x: .8, skew: -30, opacity: 0, ease: 'easeOutBack' },
  scrambled: { scramble: true, ease: 'linear' },
  decoding: { scramble: true, ease: 'linear' },
  flickering: { flicker: true, ease: 'linear' },
  typed: { opacity: 0, ease: 'step', cursor: true, unit: .01 },
  typing: { opacity: 0, ease: 'step', cursor: true, unit: .01 },
  fading: { opacity: 0, ease: 'easeOutSine' },
};
const UNITS = { letter: 'letter', letters: 'letter', character: 'letter', characters: 'letter', word: 'word', words: 'word', line: 'line', lines: 'line' };
const GAP = { letter: .04, word: .12, line: .3 };

// the layers a sentence names, and where the rest of it starts
function layersOf(ctx, toks, i) {
  const { things, i: j } = readThings(ctx, toks, i);
  if (!things.length) ctx.err('animate what? name the words', 'e.g. animate the title in letter by letter, rising, at 1 s.');
  for (const th of things) if (th.el || !ctx.doc.layers[th.name]) ctx.err(`"${th.name}" is not something drawn on an object`, 'animators work on text (and letters picked out of it) on a stage element');
  return { names: things.map(t => t.name), i: j };
}
const sizeOf = (ctx, name) => { const L = ctx.doc.layers[name]; return L?.size || (L?.from && ctx.doc.layers[L.from]?.size) || 60; };
const num = (x) => x?.t === 'num' ? x.v : null;

// the sentence after the names → { dir, by, order, t0, over, gap, unit, ease, props }
export function readAnimator(ctx, toks, em) {
  const ws = toks.map(x => x.t === 'word' ? x.v : null), has = (...w) => ws.some(v => w.includes(v));
  const a = { dir: has('out', 'away') ? 'out' : 'in', by: 'letter', order: 'forward', props: {} };
  // units: "letter by letter", "by word", "per line", "words"
  for (let k = 0; k < toks.length; k++) if (UNITS[ws[k]] && (isWord(toks[k + 1], 'by') || isWord(toks[k - 1], 'by', 'per', 'each') || ws[k].endsWith('s'))) { a.by = UNITS[ws[k]]; break; }
  // order
  const fromThe = (w) => toks.some((x, k) => isWord(x, 'from') && isWord(toks[k + 1], 'the') && isWord(toks[k + 2], ...w));
  if (has('backwards', 'reversed', 'backward') || fromThe(['right', 'end'])) a.order = 'backward';
  else if (fromThe(['middle', 'centre', 'center'])) a.order = 'middle';
  else if (fromThe(['edges', 'ends', 'outside'])) a.order = 'edges';
  else if (has('random', 'randomly', 'shuffled')) a.order = 'random';
  // time: at, over, each N s after the last, each over N s
  for (let k = 0; k < toks.length; k++) {
    const n = toks[k + 1]?.t === 'num' && toks[k + 1].unit === 's' ? toks[k + 1].v : null;
    if (isWord(toks[k], 'at') && n != null) a.t0 = n;
    else if (isWord(toks[k], 'over', 'taking', 'lasting') && n != null) { if (isWord(toks[k - 1], 'each')) a.unit = n; else a.over = n; }
    else if (isWord(toks[k], 'each') && n != null && isWord(toks[k + 2], 'after', 'later', 'apart')) a.gap = n;
  }
  // a preset (several can mix: "popping, blurring"), then what is written out, which wins
  const P = a.props; let ease = null, unit = null;
  // going out, a preset carries on the way it came in: rising goes on up, spinning keeps turning, and it speeds up as it goes
  const away = a.dir === 'out';
  for (const w of ws) { const p = w && PRESETS[w]; if (!p) continue; const { ease: e, unit: u, ...rest } = p;
    for (const [k, v] of Object.entries(rest)) P[k] = typeof v !== 'number' ? v : (['x', 'y', 'blur', 'track'].includes(k) ? v * em : v) * (away && ['x', 'y', 'turn', 'skew'].includes(k) ? -1 : 1);
    ease ||= away && /^easeOut/.test(e) ? (/Bounce|Back|Elastic/.test(e) ? 'easeInBack' : e.replace('easeOut', 'easeIn')) : e; unit ??= u; }
  for (let k = 0; k < toks.length; k++) {
    const x = toks[k], n = num(x), nx = toks[k + 1], nn = num(nx);
    if (n != null && x.unit !== 's' && x.unit !== 'pct') {
      if (isWord(nx, 'lower', 'down', 'below')) P.y = n; else if (isWord(nx, 'higher', 'up', 'above')) P.y = -n;
      else if (isWord(nx, 'left')) P.x = -n; else if (isWord(nx, 'right')) P.x = n;
      else if (isWord(nx, 'apart', 'spread')) P.track = n;
      else if (isWord(nx, 'times') && isWord(toks[k + 2], 'bigger', 'larger', 'smaller')) P.scale = isWord(toks[k + 2], 'smaller') ? 1 / n : n;
    }
    if (x.t === 'num' && x.unit === 'pct') { if (isWord(nx, 'opacity', 'opaque', 'strong')) P.opacity = n / 100; else if (isWord(nx, 'size', 'scale', 'big', 'wide', 'tall')) P[isWord(nx, 'wide') ? 'sx' : isWord(nx, 'tall') ? 'sy' : 'scale'] = n / 100; }
    if (isWord(x, 'invisible', 'hidden', 'transparent')) P.opacity = 0;
    if (isWord(x, 'turned', 'rotated', 'spun') && nn != null) P.turn = nn;
    if (isWord(x, 'blurred', 'blurry') && nn != null) P.blur = nn;
    if (isWord(x, 'slanted', 'skewed', 'leaning') && nn != null) P.skew = nn;
    if (isWord(x, 'flipped')) P.flip = nn ?? 90;
    if (isWord(x, 'swung')) P.swing = nn ?? 90;
    if (isWord(x, 'cursor')) P.cursor = true;
    if (isWord(x, 'in') && (nx?.t === 'color' || (nx?.t === 'word' && ctx.reg.colors.get(nx.v)))) P.color = nx.t === 'color' ? nx.v : ctx.reg.colors.get(nx.v);
  }
  a.ease = easeFrom(ws.filter(Boolean)) || ease || 'easeOutCubic';
  if (unit != null && a.unit == null) a.unit = unit;
  return a;
}
// a unit's time and the gap between units, from "over" (first start to last end) or the defaults
function timed(a, ctx) {
  a.t0 ??= ctx.when ?? 0;
  if (a.gap == null && a.over == null) a.gap = GAP[a.by];   // with "over", the units are spread to fit when the piece is built
  return a;
}

export default function animate(reg) {
  reg.verb({
    words: ['animate'],
    help: 'Animates words the way After Effects does: each letter, word or line is a unit, and the units take turns. "in" (the default) starts them as described and brings them to rest; "out" takes them away. Presets: rising, dropping, falling, sliding, popping, zooming, focusing, spinning, flipping, swinging, gathering, stretching, skidding, scrambled, flickering, typed, fading. Or say it: "from 80 lower, invisible, turned 12, blurred 6, 30 apart, 50% size, slanted 20, flipped, in #ff0". Order: backwards, from the middle, from the edges, in random order. Timing: at, over, "each 0.05 s after the last", "each over 0.4 s", and an easing ("springy", "eased out back").',
    examples: ['animate the title in letter by letter, rising, at 1 s, over 1.2 s.', 'animate the title in word by word from 80 lower, invisible, turned 12, at 1 s, over 1 s, springy.', 'animate the title out letter by letter, from the middle, to 40 higher, invisible, at 5 s, over 0.6 s.'],
    run(ctx, toks) {
      if (!ctx.doc.video) ctx.err('only a video animates', 'start with "Let there be a video …"');
      let i = 0; while (isWord(toks[i], 'the')) i++;
      const { names, i: j } = layersOf(ctx, toks, i);
      const tl = (ctx.doc.timeline ||= { reveals: {} });
      for (const n of names) {
        const a = timed(readAnimator(ctx, toks.slice(j), sizeOf(ctx, n)), ctx);
        if (!Object.keys(a.props).length) ctx.err('animate it how? name a preset or say what changes', 'e.g. "rising", or "from 60 lower, invisible"');
        ((tl.animators ||= {})[n] ||= []).push(a);
      }
    },
  });

  // "Make the title wiggle, 4 far, turning 6, fast": a loop animator, every unit drifting on its own
  reg.word({ words: ['wiggle', 'wiggling', 'jitter', 'jittering', 'shake', 'shaking'], kind: 'motion', help: 'Every letter drifts on its own, all the time: "4 far", "turning 6", "fast" or "slow", "by word".', example: 'Make the title wiggle, 4 far, turning 6.',
    apply(ctx, a) {
      if (!ctx.doc.video) ctx.err('only a video can wiggle');
      const all = [...a.lead, ...a.rest, ...a.mods.flat()], ws = all.filter(x => x.t === 'word').map(x => x.v);
      const far = all.find((x, k) => x.t === 'num' && isWord(all[k + 1], 'far', 'wide', 'px')), tn = all.findIndex(x => isWord(x, 'turning', 'tilting'));
      const shake = ws.some(w => /^(shake|shaking|jitter|jittering)$/.test(w));
      const tl = (ctx.doc.timeline ||= { reveals: {} });
      for (const th of a.things) { if (th.el || !ctx.doc.layers[th.name]) ctx.err(`"${th.name}" is not something drawn on an object`);
        const em = sizeOf(ctx, th.name);
        ((tl.animators ||= {})[th.name] ||= []).push({ dir: 'loop', by: ws.includes('word') || ws.includes('words') ? 'word' : 'letter', t0: 0, order: 'forward',
          speed: ws.includes('fast') ? 3 : ws.includes('slow') ? .6 : shake ? 9 : 1.4, props: { x: far ? far.v : em * (shake ? .03 : .05), y: far ? far.v : em * (shake ? .03 : .05), turn: tn >= 0 && all[tn + 1]?.t === 'num' ? all[tn + 1].v : shake ? 2 : 5 } }); }
    } });

  // "Light up the title word by word in #ffd23f at 2 s, over 3 s": each unit takes the colour, in turn, and keeps it
  reg.verb({
    words: ['light up', 'colour in', 'color in'],
    help: 'Each letter or word takes a colour in turn and keeps it, like karaoke: "light up the title word by word in #ffd23f at 2 s, over 3 s."',
    examples: ['light up the title word by word in #ffd23f at 2 s, over 3 s.'],
    run(ctx, toks) {
      if (!ctx.doc.video) ctx.err('only a video lights up words');
      let i = 0; while (isWord(toks[i], 'the')) i++;
      const { names, i: j } = layersOf(ctx, toks, i), rest = toks.slice(j), tl = (ctx.doc.timeline ||= { reveals: {} });
      for (const n of names) {
        const a = timed(readAnimator(ctx, rest, sizeOf(ctx, n)), ctx);
        if (!a.props.color) ctx.err('light it up in what colour?', 'e.g. light up the title word by word in #ffd23f at 2 s.');
        a.dir = 'out'; a.unit ??= .15; if (!toks.some(x => isWord(x, 'eased', 'easing'))) a.ease = 'easeOutSine';
        ((tl.animators ||= {})[n] ||= []).push(a);
      }
    },
  });

  // "Pick out "FREE" from the title as free": those letters become their own layer (styled apart, moving with the title)
  reg.verb({
    words: ['pick out'],
    help: 'Makes some of a text\'s letters a layer of their own, to colour or finish apart: "pick out "FREE" from the title as free." Every time the words appear is picked. They still move with the title.',
    examples: ['pick out "FREE" from the title as free.'],
    run(ctx, toks) {
      const s = toks.find(x => x.t === 'str'), fr = toks.findIndex(x => isWord(x, 'from', 'in', 'of')), as = toks.findIndex(x => isWord(x, 'as', 'called'));
      if (!s || fr < 0) ctx.err('pick out what, from what?', 'e.g. pick out "FREE" from the title as free.');
      let k = fr + 1; while (isWord(toks[k], 'the')) k++;
      const src = ctx.resolve(toks[k]?.v) || toks[k]?.v, L = ctx.doc.layers[src];
      if (L?.kind !== 'text') ctx.err(`"${src}" is not text`);
      const set = shape(L); if (!set) ctx.err(`no font files for ${L.font.family}; letters can only be picked from a font godtongue has`);
      // glyph characters, spaces left out, against the words wanted, spaces left out
      const want = s.v.replace(/\s+/g, ''), chars = []; set.glyphs.forEach((g, gi) => { for (const c of g.c.replace(/\s+/g, '')) chars.push(gi); });
      const hay = set.glyphs.map(g => g.c.replace(/\s+/g, '')).join(''), hits = new Set();
      const norm = (x) => L.text === L.text.toUpperCase() ? x.toUpperCase() : x;
      for (let p = hay.indexOf(norm(want)); p >= 0; p = hay.indexOf(norm(want), p + 1)) for (let q = p; q < p + want.length; q++) hits.add(chars[q]);
      if (!hits.size) ctx.err(`"${s.v}" is not in the ${src}`, `the ${src} says "${L.text}"`);
      const idx = [...hits].sort((a, b) => a - b), bs = idx.map(n => set.glyphs[n].box);
      const name = as >= 0 ? toks[as + 1]?.v : s.v.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      ctx.addLayer(name, { kind: 'picked', from: src, glyphs: idx, box: [Math.min(...bs.map(b => b[0])), Math.min(...bs.map(b => b[1])), Math.max(...bs.map(b => b[2])), Math.max(...bs.map(b => b[3]))] });
    },
  });
}
