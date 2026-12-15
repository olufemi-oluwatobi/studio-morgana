// Finishes (docs/materials.md): how a surface answers light, on top of its colour or metal.
//   finish the card brushed across.        brushed metal or foil: across, down, round (spun), or "angled 30"
//   finish the title velvet.               sheen: velvet, flocked, suede, soft-touch (an amount: "velvet, 60%")
//   finish the card pearl.                 thin film: pearl, oil-slick, holo
//   finish the logo with a gloss coat.     clear coat: gloss, satin; "spot UV" is a gloss coat on a layer
// The same words work with make: "Make the card gold, brushed across." "Make the title velvet."
// And the light: "Let the light be a studio / a window / golden hour / night / overcast."
import { readArea, isWord } from '../core/phrases.js';

export const KINDS = {
  brushed: 'brushed', brush: 'brushed', satin: 'brushed', spun: 'brushed',
  velvet: 'sheen', velvety: 'sheen', flocked: 'sheen', flock: 'sheen', suede: 'sheen', 'soft-touch': 'sheen', sheen: 'sheen', peach: 'sheen',
  pearl: 'pearl', pearly: 'pearl', pearlescent: 'pearl', nacre: 'pearl',
  'oil-slick': 'oil', iridescent: 'oil', petrol: 'oil', 'oil': 'oil',
  holo: 'holo', holographic: 'holo', rainbow: 'holo',
  gloss: 'coat', glossy: 'coat', lacquer: 'coat', lacquered: 'coat', varnish: 'coat', varnished: 'coat', coat: 'coat', 'spot-uv': 'coat', uv: 'coat',
};
export const LIGHTS = ['studio', 'softbox', 'window', 'golden hour', 'sunset', 'night', 'overcast'];

export default function finishes(reg) {
  reg.verb({
    words: ['finish'],
    help: 'How a surface answers light, on top of its colour: brushed (across, down, round, angled 30), velvet (flocked, suede, soft-touch), pearl, oil-slick, holo, and a gloss or satin coat (spot UV). An amount: "velvet, 60%".',
    examples: ['finish the card brushed across.', 'finish the title velvet.', 'finish the card pearl.', 'finish the logo with a gloss coat.', 'finish the dial brushed round.'],
    run(ctx, toks) {
      // the thing ends where the finish starts ("finish the dial brushed round", "finish the logo with a gloss coat")
      let k = toks.findIndex((x, j) => j > 0 && (isWord(x, 'with') || (x.t === 'word' && (KINDS[x.v] || x.v === 'spot' || x.v === 'oil' || x.v === 'soft'))));
      if (k < 0) k = toks.length;
      const { area } = readArea(ctx, toks.slice(0, k), 0);
      const rest = toks.slice(k).filter(x => !isWord(x, 'with', 'a', 'an', 'in'));
      const ws = rest.filter(x => x.t === 'word').map(x => x.v), joined = ws.join('-');
      const key = Object.keys(KINDS).find(k => k.includes('-') ? joined.includes(k) : ws.includes(k));
      if (!key) ctx.err(`finish it how? "${ws.join(' ')}" is not a finish`, 'finishes: brushed, velvet, pearl, oil-slick, holo, gloss coat, satin coat, spot UV');
      let kind = KINDS[key];
      if (key === 'satin' && ws.includes('coat')) kind = 'coat';
      const n = rest.find(x => x.t === 'num' && !isWord(rest[rest.indexOf(x) - 1], 'angled', 'turned'));
      const params = { kind, amount: n ? Math.max(0, Math.min(1, n.unit === 'pct' || n.v > 1 ? n.v / 100 : n.v)) : kind === 'coat' && ws.includes('satin') ? .45 : 1 };
      if (kind === 'brushed') {
        const ang = rest.findIndex(x => isWord(x, 'angled', 'turned'));
        if (ws.includes('round') || ws.includes('spun') || ws.includes('circular') || key === 'spun') params.dir = 'round';
        else params.angle = ang >= 0 && rest[ang + 1]?.t === 'num' ? rest[ang + 1].v : ws.some(w => ['down', 'vertical', 'vertically', 'up'].includes(w)) ? 90 : ws.includes('diagonal') ? 45 : 0;
      }
      ctx.addStep({ op: 'finish', area, params });
    },
  });

  // bevels: "bevel the pip round, 0.3 mm high, 16 wide." profiles: flat, round, pillow, chisel, dome
  reg.verb({
    words: ['bevel'],
    help: 'Raises a shape with a bevel: its height follows the distance from its edge. Profiles: round (default), flat, pillow, chisel, dome (the whole shape rises to a crown). Details: 0.3 mm high, 16 wide; it casts a soft contact shadow where it sits ("no contact" leaves it off).',
    examples: ['bevel the pip round, 0.3 mm high, 16 wide.', 'bevel the badge dome, 0.5 mm high.', 'bevel the title chisel, 6 wide.'],
    run(ctx, toks) {
      const PROF = ['round', 'flat', 'pillow', 'chisel', 'dome', 'domed', 'pillowed', 'rounded', 'chamfered', 'chamfer'];
      let k = toks.findIndex((x, j) => j > 0 && (x.t === ',' || (x.t === 'word' && PROF.includes(x.v))));
      if (k < 0) k = toks.length;
      const { area } = readArea(ctx, toks.slice(0, k), 0);
      const rest = toks.slice(k), ws = rest.filter(x => x.t === 'word').map(x => x.v);
      const pw = ws.find(w => PROF.includes(w)) || 'round';
      const profile = { domed: 'dome', pillowed: 'pillow', rounded: 'round', chamfered: 'flat', chamfer: 'flat' }[pw] || pw;
      const params = { profile };
      rest.forEach((x, j) => { if (x.t !== 'num') return; const nx = rest[j + 1];
        if (x.unit === 'mm' || isWord(nx, 'high', 'tall', 'deep')) params.height_mm = x.unit === 'mm' ? x.v : x.v / 10;
        else if (isWord(nx, 'wide', 'in')) params.width_px = ctx.px ? ctx.px(x) : x.v; });
      if (ws.includes('no') && ws.includes('contact')) params.contact = 0;
      ctx.addStep({ op: 'bevel', area, params });
    },
  });

  // "Let the light be golden hour."
  const v = reg.verbs.get('let'), orig = v.run.bind(v);
  v.run = (ctx, toks, s, ...more) => {
    const be = toks.findIndex(x => isWord(x, 'be'));
    if (be === 2 && isWord(toks[0], 'the') && isWord(toks[1], 'light', 'lighting')) {
      const ws = toks.slice(be + 1).filter(x => x.t === 'word' && !isWord(x, 'a', 'an', 'the')).map(x => x.v).join(' ');
      const name = LIGHTS.find(l => ws.includes(l));
      if (!name) ctx.err(`what light is "${ws}"?`, `lights: ${LIGHTS.join(', ')}`);
      ctx.doc.light = name; return;
    }
    return orig(ctx, toks, s, ...more);
  };
}
