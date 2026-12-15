// Text pack: words set in a font, and script signatures fitted to a spot.
import { readMods, isWord, num } from '../core/phrases.js';
import METRICS from '../core/font-metrics.js';
import { lineWidth, shape } from '../core/glyphs.js';
import { own, listFonts } from '../core/fonts.js';

export default function text(reg) {
  function parse(ctx, toks, kind) {
    const s = toks.find(t => t.t === 'str');
    if (!s) ctx.err(`${kind === 'signature' ? 'sign' : 'write'} what? put the words in quotes`, kind === 'signature' ? 'e.g. sign "Marilyn".' : 'e.g. write "fancard".');
    let rest = toks.slice(toks.indexOf(s) + 1), called = null;
    if (isWord(rest[0], 'called', 'named') && rest[1]?.t === 'word') { called = rest[1].v; rest = rest.slice(2); }
    // font: "in Bodoni Moda italic" up to the first comma
    let font = null, k = 0;
    if (isWord(rest[0], 'in')) {
      const ws = []; k = 1;
      while (k < rest.length && rest[k].t !== ',') ws.push(rest[k++]);
      font = { family: [], weight: 400, style: 'normal' };
      for (const w of ws) {
        if (w.t === 'num') font.weight = w.v;
        else if (w.v === 'italic') font.style = 'italic';
        else if (w.v === 'bold') font.weight = 700;
        else if (w.v === 'light') font.weight = 300;
        else if (w.v === 'regular') font.weight = 400;
        else font.family.push(w.raw);
      }
      font.family = font.family.join(' ');
    }
    let name = null;
    const pre = toks.slice(0, toks.indexOf(s));
    const c = pre.findIndex(t => isWord(t, 'called')); if (c >= 0) name = pre[c + 1]?.v;
    const mods = readMods(rest.slice(k));
    name = mods.name || called || name || slug(s.v);
    if (called) mods.name = called;
    return { text: s.v, font, mods, name };
  }

  reg.verb({
    words: ['write', 'type', 'letter'],
    help: 'Set words in a font. Defaults: Bodoni Moda, size 48, centred. Several lines: put \\n in the words, or wrap with "600 wide"; "leading 1.2" sets the line spacing; "aligned left" or "aligned right"; "uppercase"; "tracking 4". "curved 400" sets the words on an arc of that radius (negative curves the other way).',
    examples: ['write "Summer\\nSale" called title in Lilita One, at 540 500, size 160, leading 0.95.', 'write "A long line that wraps" called body in Jost, at 120 900, size 40, 600 wide, aligned left.', 'write "LIMITED EDITION" called arc in Jost, at 540 300, size 44, curved 320, tracking 6.', 'write "BIG NEWS" called shout in Lilita One, at 540 400, fit 900, turned -4.', 'write "fancard" called wordmark in Bodoni Moda italic, at 620 230, size 58.'],
    run(ctx, toks) {
      const { text, font, mods, name } = parse(ctx, toks, 'text');
      const card = ctx.doc.card.rect;
      let size = mods.size ? ctx.px(mods.size) : 48; const track = mods.tracking ? num(mods.tracking) : 0;
      const face = font || { family: 'Bodoni Moda', weight: 400, style: 'normal' };
      const fl = (...w) => w.some(x => mods._flags?.has(x));
      const feats = features(toks);
      let body = fl('uppercase', 'caps', 'capitals') ? text.toUpperCase() : fl('lowercase') ? text.toLowerCase() : text;
      // lines: "\n" (or a real line break) in the words, and wrapping to a width ("600 wide"), measured in the font
      let lines = body.split(/\\n|\n/).map(l => l.trim());
      // "fit 900": the largest size at which the longest line is that wide (never above "size", if one is given)
      if (mods.fit != null) {
        const want = ctx.px([].concat(mods.fit)[0]), w1000 = Math.max(...lines.map(l => textWidth(l, 1000, 0, face, feats))), n = Math.max(...lines.map(l => [...l].length));
        const fitted = Math.max(4, (want - track * n) / (w1000 / 1000));
        size = Math.round((mods.size ? Math.min(size, fitted) : fitted) * 10) / 10;
      }
      if (mods.wide != null) lines = lines.flatMap(l => wrap(l, ctx.px(mods.wide), size, track, face, feats));
      const align = fl('left') ? 'left' : fl('right') ? 'right' : 'center';
      const extra = {};
      if (lines.length > 1) { extra.lines = lines; extra.leading = num(mods.leading ?? mods['line-height'], 1.15); }
      if (align !== 'center') extra.align = align;
      if (mods.curved != null || mods.curve != null) extra.curve = ctx.px(mods.curved ?? mods.curve);
      const turn = num(mods.turned ?? mods.tilted ?? mods.rotated, 0); if (turn) extra.turn = turn;
      const at = Array.isArray(mods.at) ? mods.at.map(ctx.px) : [card[0] + card[2] / 2, card[1] + card[3] / 2];
      if (feats) extra.features = feats;
      const L = { kind: 'text', text: lines.join(' '), font: face, at, size, track, ...extra };
      L.box = textBox({ ...L, lines: lines.length > 1 ? lines : null });
      const set = shape(L);
      if (!set) ctx.warn(`no font files for ${face.family}; the words are measured roughly and set in the browser`, 'node tools/add-font.mjs "' + face.family + '" adds it from Fontsource');
      else { for (const n of set.notes) ctx.warn(n); if (set.missing.length) ctx.warn(`no font here has ${set.missing.join(' ')}; this text is set by the browser instead (no letter-by-letter animation)`); }
      ctx.addLayer(name, L);
    },
  });

  // "Use the font "fonts/Brand-Bold.otf" as Brand." A font file of your own (OTF, TTF, WOFF, WOFF2), then "in Brand"
  const use = reg.verbs.get('use'), uorig = use.run.bind(use);
  use.run = (ctx, toks, ...more) => {
    const f = toks.findIndex(t => isWord(t, 'font', 'typeface')), s = toks.find(t => t.t === 'str'), as = toks.findIndex(t => isWord(t, 'as', 'called'));
    if (f < 0 || !s) return uorig(ctx, toks, ...more);
    const family = as >= 0 ? toks.slice(as + 1).filter(t => t.t === 'word').map(t => t.raw || t.v).join(' ') : s.v.split('/').pop().replace(/\.[a-z0-9]+$/i, '');
    if (!family) ctx.err('use the font as what? e.g. use the font "brand.otf" as Brand.');
    const rel = ctx.asset(s.v), got = own(family, ctx.doc.assets[rel].path);
    if (!got) ctx.err(`"${s.v}" is not a font file fontkit can read`, 'OTF, TTF, WOFF and WOFF2 work');
    (ctx.doc.fonts ||= {})[family] = rel;
  };

  reg.verb({
    words: ['sign'],
    help: 'A script signature fitted to a spot. Defaults: Herr Von Muellerhoff, 620 wide, size 250, near the bottom.',
    examples: ['sign "Marilyn" in Herr Von Muellerhoff, at 620 1478, 620 wide, size 250, tilted -6.', 'sign $name called back-signature, at 620 900.'],
    run(ctx, toks) {
      const { text, font, mods, name } = parse(ctx, toks, 'signature');
      const card = ctx.doc.card.rect;
      const nm = toks.some(t => isWord(t, 'called')) || mods.name ? name : (ctx.doc.layers.signature ? `signature-${ctx.side || 'front'}` : 'signature');
      ctx.addLayer(nm, {
        kind: 'signature', text, font: font || { family: 'Herr Von Muellerhoff', weight: 400, style: 'normal' },
        center: Array.isArray(mods.at) ? mods.at.map(ctx.px) : [card[0] + card[2] / 2, card[1] + card[3] * 0.84],
        max_width: mods.wide ? ctx.px(mods.wide) : 620, size: mods.size ? ctx.px(mods.size) : 250,
        rotate_deg: num(mods.tilted ?? mods.rotated, -6),
      });
      ctx.doc.card.title ??= text;
    },
  });
}
// A character with no measured width (a font outside the table, or a character beyond Latin-1) is estimated from its kind.
// Width of a line in a font: from the measured table (core/font-metrics.js) when the font is known, else estimated.
function cut(font) {
  if (!font?.family) return null;
  const slug = font.family.toLowerCase().replace(/\s+/g, '-'), st = font.style || 'normal', w = font.weight || 400;
  const order = [[w, st], [w >= 600 ? 700 : 400, st], [400, st], [w, 'normal'], [w >= 600 ? 700 : 400, 'normal'], [400, 'normal']];
  for (const [ww, ss] of order) { const m = METRICS[`${slug}/${ww}/${ss}`]; if (m) return m; }
  return Object.entries(METRICS).find(([k]) => k.startsWith(slug + '/'))?.[1] || null;
}
// where a text layer sits: [x0, y0, x1, y1], from its lines, size, alignment and the font's measured widths
export function textBox(L) {
  const lines = L.lines?.length ? L.lines : [L.text], lh = L.size * (L.leading || 1.15);
  const w = Math.max(...lines.map(l => textWidth(l, L.size, L.track || 0, L.font, L.features))), [x, y] = L.at;
  const x0 = L.align === 'left' ? x : L.align === 'right' ? x - w : x - w / 2, top = y - (lines.length - 1) * lh / 2 - L.size * .78;
  return [x0, top, x0 + w, top + (lines.length - 1) * lh + L.size].map(v => Math.round(v * 10) / 10);
}
const charW = (c) => c === ' ' ? .28 : /[iljtf.,:;'!|]/.test(c) ? .3 : /[mwMW@]/.test(c) ? .86 : /[A-Z]/.test(c) ? .66 : /[0-9]/.test(c) ? .56 : .52;
export function textWidth(s, size, track = 0, font = null, feats = null) {
  const w = lineWidth(font, s, size, track, feats); if (w != null) return w;
  const m = cut(font);
  return [...s].reduce((a, c) => { const i = c.charCodeAt(0) - 32; return a + (m && i >= 0 && i < m.length && m[i] ? m[i] / 1000 : charW(c)) * size + track; }, 0);
}
function wrap(line, max, size, track, font, feats) {
  const out = []; let cur = '';
  for (const w of line.split(/\s+/)) {
    const next = cur ? cur + ' ' + w : w;
    if (cur && textWidth(next, size, track, font, feats) > max) { out.push(cur); cur = w; } else cur = next;
  }
  if (cur) out.push(cur);
  return out.length ? out : [''];
}
// OpenType features, when the font has them: "small caps", "old-style figures", "tabular figures", "no ligatures",
// "fancy ligatures", "swashes", "stylistic set 2", "fractions", "slashed zero"
const FEATS = [[['small', 'caps'], 'smcp'], [['all', 'small', 'caps'], 'c2sc'], [['old', 'style', 'figures'], 'onum'], [['oldstyle', 'figures'], 'onum'], [['tabular', 'figures'], 'tnum'],
  [['fancy', 'ligatures'], 'dlig'], [['swashes'], 'swsh'], [['fractions'], 'frac'], [['slashed', 'zero'], 'zero'], [['ordinals'], 'ordn']];
function features(toks) {
  const ws = toks.filter(t => t.t === 'word' || t.t === 'num').map(t => String(t.v).replace(/-/g, ' ')).join(' ').split(' '), out = {};
  const has = (seq) => ws.some((_, i) => seq.every((w, j) => ws[i + j] === w));
  for (const [seq, tag] of FEATS) if (has(seq)) out[tag] = true;
  if (out.c2sc) out.smcp = true;
  if (has(['no', 'ligatures'])) { out.liga = false; out.clig = false; }
  const k = ws.findIndex((w, i) => w === 'stylistic' && ws[i + 1] === 'set'); if (k >= 0 && /^\d+$/.test(ws[k + 2])) out['ss' + String(ws[k + 2]).padStart(2, '0')] = true;
  return Object.keys(out).length ? out : null;
}
// a name from the words; a name cannot start with a digit ("01 COLOUR" is called "text-01-colour")
const slug = (s) => { const n = s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'text'; return /^[0-9]/.test(n) ? 'text-' + n : n; };
