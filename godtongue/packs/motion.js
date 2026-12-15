// Timing (docs/motion.md): easings and springs by feel, staggers across a group, and reveals that follow a shape.
//   Move the badge to the centre over 0.6 s, sharply.        easings (Motion Canvas's, from easings.net)
//   Move the badge to the centre at 1 s, springy.             springs: a spring takes the time it needs unless told
//   Bring in the dots at 1 s, popping, each 0.05 s after the last.   staggers: one start per member, in order
//   Reveal the title letter by letter at 1 s, over 1.2 s.     also word by word
//   Draw the outline on at 2 s, over 1.5 s.                   along the line itself, from where it starts
import { isWord } from '../core/phrases.js';
import { readThings } from './english.js';

// words → easing names (web/timing.js); "spring-…" are Motion Canvas's spring presets
export const EASE_WORDS = {
  gently: 'easeInOutSine', softly: 'easeOutSine', smoothly: 'easeInOutCubic', sharply: 'easeInOutExpo', snappily: 'easeOutExpo', snappy: 'easeOutExpo',
  briskly: 'easeOutQuart', lazily: 'easeInOutQuad', 'swinging': 'easeInOutBack', whipping: 'easeOutCirc',
  springy: 'spring-swing', plopping: 'spring-plop', wobbly: 'spring-bounce', wobbling: 'spring-bounce', jumping: 'spring-jump', hopping: 'spring-jump',
  striking: 'spring-strike', punchy: 'spring-strike', cushioned: 'spring-smooth', beating: 'spring-beat',
};
const FAMILY = { sine: 'Sine', quad: 'Quad', cubic: 'Cubic', quart: 'Quart', quint: 'Quint', expo: 'Expo', circ: 'Circ', back: 'Back', elastic: 'Elastic', bounce: 'Bounce' };
// "eased in out expo", "easing out back"
export function easeFrom(words) {
  for (const w of words) if (EASE_WORDS[w]) return EASE_WORDS[w];
  const i = words.findIndex(w => w === 'eased' || w === 'easing');
  if (i >= 0) {
    const rest = words.slice(i + 1), fam = rest.map(w => FAMILY[w]).find(Boolean) || 'Cubic';
    const dir = rest.includes('in') && rest.includes('out') ? 'InOut' : rest.includes('in') ? 'In' : 'Out';
    return `ease${dir}${fam}`;
  }
  return null;
}

export default function motion(reg) {
  // staggers: "…, each 0.05 s after the last" runs the sentence once per member, each starting that much later
  for (const verb of ['move', 'change', 'bring', 'glide', 'reveal', 'fade']) {
    const v = reg.verbs.get(verb); if (!v) continue;
    const orig = v.run.bind(v);
    v.run = (ctx, toks, s, ...more) => {
      const e = toks.findIndex((x, i) => isWord(x, 'each') && toks[i + 1]?.t === 'num' && toks[i + 1].unit === 's' && isWord(toks[i + 2], 'after', 'later'));
      if (e < 0) return orig(ctx, toks, s, ...more);
      const step = toks[e + 1].v; let end = e + 2; while (end < toks.length && toks[end].t !== ',') end++;
      const rest = [...toks.slice(0, e), ...toks.slice(end)].filter((x, i, a) => !(x.t === ',' && (i === a.length - 1 || a[i + 1]?.t === ',')));
      const lead = isWord(rest[0], 'in') ? 1 : 0;
      const { things, i } = readThings(ctx, rest, lead);
      if (things.length < 2) return orig(ctx, rest, s, ...more);
      const at = rest.findIndex((x, j) => j >= i && isWord(x, 'at') && rest[j + 1]?.t === 'num');
      const base = at >= 0 ? rest[at + 1].v : (ctx.when ?? 0);
      things.forEach((th, k) => {
        const one = [...rest.slice(0, lead), { t: 'word', v: th.name }, ...rest.slice(i)];
        const t2 = { t: 'num', v: base + k * step, unit: 's' };
        if (at >= 0) one[at - i + lead + 1 + 1] = t2; else one.push({ t: ',' }, { t: 'word', v: 'at' }, t2);
        orig(ctx, one, s, ...more);
      });
    };
  }

  // reveals that follow the shape: letter by letter, word by word, drawn on (along the line)
  const rv = reg.verbs.get('reveal'), rorig = rv.run.bind(rv);
  rv.run = (ctx, toks, s, ...more) => {
    const ws = toks.filter(x => x.t === 'word').map(x => x.v);
    const by0 = ws.includes('letter') ? 'letter' : ws.includes('word') && ws.filter(w => w === 'word').length >= 2 ? 'word' : ws.includes('drawn') || (ws.includes('on') && ws.includes('draw')) ? 'path' : null;
    const by = by0 || (['rising', 'dropping', 'falling', 'sliding', 'popping'].some(w => ws.includes(w)) ? 'letter' : null);
    if (!by) return rorig(ctx, toks, s, ...more);
    const STY = { rising: 'rise', rise: 'rise', dropping: 'drop', falling: 'drop', sliding: 'slide', popping: 'pop', pop: 'pop' }, style = ws.map(w => STY[w]).find(Boolean);
    const drop = new Set(['letter', 'word', 'by', 'drawn', 'on', ...Object.keys(STY)]);
    const before = JSON.stringify(ctx.doc.timeline?.reveals || {});
    rorig(ctx, toks.filter(x => !(x.t === 'word' && drop.has(x.v))), s, ...more);
    const R = ctx.doc.timeline.reveals, old = JSON.parse(before);
    for (const [n, r] of Object.entries(R)) if (JSON.stringify(r) !== JSON.stringify(old[n])) { r.by = by; if (style) r.style = style; if (by === 'path' && !ws.some(w => ['left', 'right', 'top', 'bottom'].includes(w))) r.from = 'start'; }
  };
  // "draw the outline on at 2 s, over 1.5 s" = reveal it drawn on
  const dv = reg.verbs.get('draw'), dorig = dv.run.bind(dv);
  dv.run = (ctx, toks, s, ...more) => {
    const on = toks.findIndex(x => isWord(x, 'on'));
    if (on > 0 && isWord(toks[0], 'the') && toks.slice(on + 1).some(x => isWord(x, 'at', 'over')) && !toks.slice(0, on).some(x => isWord(x, 'called', 'named')))
      return rv.run(ctx, [...toks.slice(0, on), { t: 'word', v: 'drawn' }, { t: 'word', v: 'on' }, ...toks.slice(on + 1)], s, ...more);
    return dorig(ctx, toks, s, ...more);
  };
}
