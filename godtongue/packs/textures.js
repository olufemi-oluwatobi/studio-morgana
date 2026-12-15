// Textures (docs/textures.md): lay grain, paper, riso, halftone, scanlines, dust or a picture over or under anything.
//   lay paper over the card, 40%.                          on top of everything on the card
//   lay grain under the pip.                               on the card, beneath the pip (the pip stays clean)
//   lay riso over everything, multiply, moving.            a layer above every object, blended into them
//   lay @scan.jpg under everything, 70%.                   a layer behind every object
// Inside one object a texture is a step in its stack; across objects it is its own full-frame layer with a blend.
import { isWord, readMods } from '../core/phrases.js';

export const KINDS = { grain: 'overlay', noise: 'overlay', paper: 'soft-light', riso: 'multiply', halftone: 'multiply', dots: 'multiply', scanlines: 'multiply', lines: 'multiply', dust: 'overlay', scratches: 'overlay', image: 'multiply' };
const AMOUNT = { grain: .3, noise: .3, paper: .6, riso: .7, halftone: .35, dots: .35, scanlines: .25, lines: .25, dust: .8, scratches: .8, image: .6 };
const BLENDS = ['multiply', 'screen', 'overlay', 'soft-light', 'hard-light', 'darken', 'lighten', 'color-burn', 'color-dodge', 'difference', 'exclusion', 'normal'];
const EVERY = ['everything', 'all', 'video', 'canvas', 'frame', 'stage', 'scene', 'picture', 'whole'];

export default function textures(reg) {
  const pending = [], oldLay = reg.verbs.get('lay');
  reg.verb({
    words: ['lay', 'texture'],
    help: (oldLay ? oldLay.help + ' Also, a texture: ' : '') + 'Lays a texture over or under something: "lay paper over the card, 40%." "lay grain under the pip." "lay riso over everything, multiply, moving." "lay @scan.jpg under everything." Textures: grain, paper, riso, halftone (dots), scanlines, dust (scratches), or a picture. Options: an amount (40% or 0.4), a blend (multiply, screen, overlay, soft light), coarse / fine or "3 big" for the scale, "angled 45" for halftone and lines, "in #1d3557" to tint it, and "moving" for grain that boils each frame. Over or under a layer puts it in that object\'s stack; over or under an object, or everything, makes a texture layer across the frame.',
    examples: [...(oldLay?.examples || []), 'lay paper over the card, 40%.', 'lay grain under the pip.', 'lay riso over everything, multiply, moving.', 'lay halftone over the poster, 20%, angled 45.'],
    run(ctx, toks, st) {
      const isTex = toks.some(x => x.t === 'asset') || toks.some(x => x.t === 'word' && KINDS[x.v] && x.v !== 'image');
      if (!isTex && oldLay) return oldLay.run(ctx, toks, st);
      let t = toks; if (isWord(t[0], 'with')) t = t.slice(1);   // "texture the card with paper" reads as "lay paper over the card"
      const where = t.findIndex(x => isWord(x, 'over', 'on', 'onto', 'across', 'above', 'under', 'beneath', 'below', 'behind', 'underneath'));
      if (where < 0) ctx.err('lay it over or under what?', 'e.g. "lay paper over the card." or "lay grain under the pip."');
      const what = t.slice(0, where), pos = ['under', 'beneath', 'below', 'behind', 'underneath'].includes(t[where].v) ? 'under' : 'over';
      const asset = what.find(x => x.t === 'asset');
      const kind = asset ? 'image' : what.map(x => x.t === 'word' ? x.v : '').map(w => w === 'film' ? '' : w).find(w => KINDS[w]);
      if (!kind) ctx.err(`what texture is "${what.map(x => x.v ?? '').join(' ').trim()}"?`, `textures: ${Object.keys(KINDS).filter(k => k !== 'image').join(', ')}, or a picture (@file.jpg)`);
      // the target, then the options after the first comma
      const rest = t.slice(where + 1), ci = rest.findIndex(x => x.t === ','), tgt = (ci < 0 ? rest : rest.slice(0, ci)).filter(x => !isWord(x, 'the', 'a', 'an', 'of'));
      const opts = ci < 0 ? [] : rest.slice(ci + 1), mods = readMods(opts), ws = opts.filter(x => x.t === 'word').map(x => x.v);
      const pct = opts.find(x => x.t === 'num' && (x.unit === 'pct' || (x.v <= 1 && !x.unit)) && !isWord(opts[opts.indexOf(x) - 1], 'angled', 'turned'));
      const blend = BLENDS.find(b => ws.includes(b) || (b.includes('-') && ws.join('-').includes(b)) || ws.join(' ').includes(b.replace('-', ' ')));
      const big = (() => { const k = opts.findIndex(x => isWord(x, 'big', 'wide', 'apart')); return k > 0 && opts[k - 1].t === 'num' ? opts[k - 1].v : null; })();
      const ang = (() => { const k = opts.findIndex(x => isWord(x, 'angled', 'turned')); return k >= 0 && opts[k + 1]?.t === 'num' ? opts[k + 1].v : null; })();
      const tint = opts.find(x => x.t === 'color')?.v || ws.map(w => ctx.reg.colors.get(w)).find(Boolean);
      const params = { kind, amount: pct ? (pct.unit === 'pct' || pct.v > 1 ? pct.v / 100 : pct.v) : AMOUNT[kind], blend: blend === 'normal' ? 'source-over' : (blend || KINDS[kind]),
        scale: big ?? (ws.includes('coarse') ? 2.5 : ws.includes('fine') ? .6 : 1), ...(ang != null ? { angle: ang } : {}), ...(tint ? { tint } : {}),
        ...(ws.some(w => ['moving', 'boiling', 'alive', 'animated', 'live'].includes(w)) ? { alive: true, t0: 0, dur: 1e6 } : {}), seed: pending.length + 1 };
      if (asset) params.asset = ctx.asset(asset.v);
      void mods;
      const name = tgt.filter(x => x.t === 'word').map(x => x.v).join('-');
      if (!name) ctx.err(`lay it ${pos} what?`, '"the card", "the pip", or "everything"');
      pending.push({ pos, name, params, line: ctx.line, span: ctx.span });
    },
  });

  // textures are placed after the last statement, so "over" really is over everything written later too
  reg.finish((ctx) => {
    const doc = ctx.doc, stage = doc.kind === 'stage', E = doc.elements || {};
    const whole = (ref) => ({ terms: [{ ref }], minus: [], within: [] });
    const steps = (side) => (doc.sides[side] ||= { silhouette: [], steps: [] }).steps;
    const touches = (s, ref) => s.area?.terms?.some(x => x.ref === ref);
    const ownerOf = (ref) => stage ? Object.keys(doc.sides).find(side => E[side] && doc.sides[side].steps.some(s => touches(s, ref))) : 'front';
    const order = () => Object.values(E).map(e => e.order ?? 0);
    let n = 0;
    for (const T of pending) {
      const line = T.line, mk = (area) => ({ op: 'texture', area, params: T.params, line, span: T.span });
      const isAll = EVERY.includes(T.name) || T.name.split('-').every(w => EVERY.includes(w));
      // across objects: its own full-frame layer, blended into what is under it
      if (stage && (isAll || (E[T.name] && T.pos === 'under'))) {
        const nm = `texture-${++n}`, [W, H] = doc.stage.size;
        const below = isAll ? null : E[T.name];
        const ord = isAll ? (T.pos === 'over' ? Math.max(0, ...order()) + 1 : Math.min(0, ...order()) - 1) : below.order - .5;
        E[nm] = { kind: 'sticker', body: { preset: 'ink', family: 'ink', color: 'none', metal: 0, rough: .9, thick_mm: 0, fibres: 0, edge: 'clean' }, size: [W, H], at: [W / 2, H / 2], turn: 0, up_mm: 0,
          outline: 'rect', corners: 0, edge: { style: 'clean', side: 'all' }, aged: 0, order: ord, line, blend: T.params.blend === 'source-over' ? null : T.params.blend, alpha: T.params.amount };
        doc.zones[nm] = { rect: [0, 0, W, H], r: 0 };   // its whole face, as other objects have
        // the layer itself is the texture, opaque; how strongly it shows is the layer's own blend and amount
        steps(nm).push({ ...mk(whole(nm)), params: { ...T.params, blend: 'source-over', amount: 1, solid: true } });
        continue;
      }
      if (!stage && isAll) {   // a canvas: the texture goes on the card, at the top or the bottom of its stack
        const S = steps('front'); if (T.pos === 'over') S.push(mk(whole('card'))); else S.splice(0, 0, mk(whole('card')));
        continue;
      }
      // over an object: on top of everything on it
      if (E[T.name]) { steps(T.name).push(mk(whole(T.name))); continue; }
      // over or under a layer, inside the object that draws it
      const ref = ctx.resolve(T.name);
      if (!doc.layers[ref] && !doc.zones?.[ref]) ctx.err(`no layer or object called "${T.name}"`, ctx.suggest?.(T.name, [...Object.keys(doc.layers), ...Object.keys(E)]) || 'lay it over "the card", "the pip" or "everything"');
      const side = ownerOf(ref) || (stage ? null : 'front'); if (!side) ctx.err(`"${T.name}" is not painted on anything yet`, `paint it first, e.g. "enamel the ${T.name} in #111111."`);
      const S = steps(side), idx = S.map((s, k) => touches(s, ref) ? k : -1).filter(k => k >= 0);
      if (T.pos === 'over') S.splice(idx.at(-1) + 1, 0, mk(whole(ref)));
      else S.splice(idx[0], 0, mk(whole(stage ? side : 'card')));   // under a layer: the whole piece, beneath that layer
    }
    pending.length = 0;
  });
}
