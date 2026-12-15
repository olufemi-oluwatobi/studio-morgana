// Arranging (docs/arrange.md): groups, and things put in order and spaced without coordinates.
//   Group the title, the subtitle and the button as header.     a group stays a group; "into one" merges shapes as before
//   Let there be 6 cards called dot, of cardstock, 60 by 60, round, in a row, 150 apart, from 260 360.
//   Stack the title, the subtitle and the button, 24 apart, at the top centre.   one under another, lined up, then placed
//   Arrange the cards in a row, 40 apart, in the middle.         also in a column, in a grid 3 across
//   Align the header and the footer on the left.                 a group lines up as one; cards line up too
//   Space the cards evenly across the page.                      or between the first and the last
// A unit is what moves together: each name listed is a unit (a group whole); a group named alone is its members.
import { isWord } from '../core/phrases.js';
import { thing, members, txt } from './english.js';
import { boxOf, union, nudge, takePlacement, placeThings } from './layout.js';
import { element as groupOf } from './shapes.js';
import Yoga from '../vendor/yoga.js';
import { textBox } from './text.js';

const STOP = new Set(['apart', 'in', 'on', 'at', 'to', 'by', 'with', 'against', 'tight', 'tighter', 'snug', 'close', 'closer', 'loose', 'looser', 'roomy', 'airy', 'normal', 'gap', 'gaps', 'spread', 'between', 'around', 'centre-to-centre', 'padding', 'padded', 'rounded', 'corners', 'horizontally', 'vertically', 'evenly', 'across', 'down', 'as', 'called', 'into', 'under', 'above', 'beside', 'centred', 'centered', 'left', 'right', 'top', 'bottom', 'middle', 'centre', 'center']);
// the names listed at the start: "the title, the subtitle and the button" → units (a group stays whole)
function units(ctx, toks, i = 0) {
  const out = []; let cur = [];
  const flush = () => { if (!cur.length) return; const nm = cur.join('-'); cur = [];
    // a set wins over the single layer that stands for all of it ("the dots")
    let mem = null; try { mem = members(ctx, nm) || members(ctx, ctx.resolve(nm)); } catch { mem = null; }
    if (mem?.length > 1) { out.push({ name: nm, things: mem, group: true }); return; }
    const one = thing(ctx, nm); if (one) { out.push({ name: nm, things: [one] }); return; }
    if (mem?.length) { out.push({ name: nm, things: mem, group: true }); return; }
    ctx.err(`nothing called "${nm}"`, 'name things, groups or sets: "the title, the subtitle and the button"'); };
  for (; i < toks.length; i++) {
    const x = toks[i];
    if (x.t === ',' || isWord(x, 'and')) { flush(); if (x.t === ',' && !(toks[i + 1]?.t === 'word' && (isWord(toks[i + 1], 'and', 'the') || !STOP.has(toks[i + 1].v)))) { i++; break; } continue; }
    if (isWord(x, 'the', 'all')) continue;
    if (x.t !== 'word' || STOP.has(x.v)) break;
    cur.push(x.v.replace(/['’]s$/, ''));
  }
  flush();
  // a group named alone: its members are what is arranged
  if (out.length === 1 && out[0].group) return { units: out[0].things.map(th => ({ name: th.name, things: [th] })), i, all: out[0].things };
  return { units: out, i, all: out.flatMap(u => u.things) };
}
const boxU = (ctx, u) => union(u.things.map(th => boxOf(ctx, th)));
const shiftU = (ctx, u, dx, dy) => { u.things.forEach(th => nudge(ctx, th, dx, dy)); resync(ctx); };
// a set drawn as one layer ("the dots") follows its members when they move
function resync(ctx) {
  for (const L of Object.values(ctx.doc.layers)) if (L.parts?.length && L.parts.every(p => ctx.doc.layers[p]?.shapes))
    Object.assign(L, groupOf(L.parts.flatMap(p => ctx.doc.layers[p].shapes.map(sh => ({ ...sh }))), { parts: L.parts }));
}
// "in the middle", "at the top": a place on the page, said the short way
const pagePlace = (toks) => toks.map((x, k) => isWord(x, 'in', 'at') && isWord(toks[k + 1], 'the') && isWord(toks[k + 2], 'middle', 'centre', 'center', 'top', 'bottom') && !toks.slice(k + 3).some(y => isWord(y, 'of')) ? { ...x, v: 'at', raw: 'at' } : isWord(x, 'middle') && isWord(toks[k - 1], 'the') ? { ...x, v: 'centre', raw: 'centre' } : x);
const words = (toks) => toks.filter(x => x.t === 'word').map(x => x.v);
const apart = (ctx, toks) => { const k = toks.findIndex(x => isWord(x, 'apart')); return k > 0 && toks[k - 1].t === 'num' ? ctx.px(toks[k - 1]) : null; };

// one after another along an axis, lined up across it; then, if a place is given, the whole block goes there.
// The layout is Yoga's (vendor/yoga.js, Meta's flexbox engine, MIT): a row or column with a gap and cross alignment,
// a grid of equal cells, or a row that wraps at a width ("wrapping at 900"). The first thing stays where it is.
function lay(ctx, us, rest, { axis, cols = null, cross, wrap = null }) {
  const gap = gapOf(ctx, rest) ?? ctx.gap ?? 24, B = us.map(u => boxU(ctx, u));
  if (B.some(b => !b)) ctx.err('one of these has no size to arrange by');
  const Y = Yoga, root = Y.Node.create(), ALIGN = { start: Y.ALIGN_FLEX_START, middle: Y.ALIGN_CENTER, end: Y.ALIGN_FLEX_END };
  const cw = Math.max(...B.map(b => b[2] - b[0])), ch = Math.max(...B.map(b => b[3] - b[1]));
  root.setFlexDirection(axis === 'y' && !cols ? Y.FLEX_DIRECTION_COLUMN : Y.FLEX_DIRECTION_ROW);
  root.setGap(Y.GUTTER_ALL, gap); root.setAlignItems(ALIGN[cross] ?? Y.ALIGN_CENTER);
  if (cols || wrap) { root.setFlexWrap(Y.WRAP_WRAP); root.setWidth(cols ? cols * cw + (cols - 1) * gap : wrap); root.setAlignContent(Y.ALIGN_FLEX_START); }
  const kids = B.map((b) => { const n = Y.Node.create();
    // in a grid every cell is as big as the biggest thing, and the thing sits in the middle of its cell
    n.setWidth(cols ? cw : b[2] - b[0]); n.setHeight(cols ? ch : b[3] - b[1]); n.setFlexShrink(0); root.insertChild(n, root.getChildCount()); return n; });
  root.calculateLayout(undefined, undefined, Y.DIRECTION_LTR);
  const at = kids.map((n, k) => { const c = n.getComputedLayout(), b = B[k]; return [c.left + c.width / 2 - (b[2] - b[0]) / 2, c.top + c.height / 2 - (b[3] - b[1]) / 2]; });
  const ox = B[0][0] - at[0][0], oy = B[0][1] - at[0][1];
  us.forEach((u, k) => shiftU(ctx, u, at[k][0] + ox - B[k][0], at[k][1] + oy - B[k][1]));
  root.freeRecursive();
  // then the block as a whole: "at the top centre", "in the middle", "under the title"
  const { place } = takePlacement(ctx, pagePlace(rest).filter((x, k, arr) => !(x.t === 'num' && isWord(arr[k + 1], 'apart')) && !isWord(x, 'apart')), { noIn: true, to: true });
  if (place) placeThings(ctx, us.flatMap(u => u.things), place);
}
const crossOf = (ws, axis, us) => {
  if (axis === 'y') { if (ws.includes('left')) return 'start'; if (ws.includes('right')) return 'end';
    const L = us[0]?.things[0]?.L; if (L?.kind === 'text' && L.align === 'left' && !ws.some(w => ['centred', 'centered', 'centre', 'center'].includes(w))) return 'start'; if (L?.kind === 'text' && L.align === 'right') return 'end'; }
  if (axis === 'x') { if (ws.includes('top')) return 'start'; if (ws.includes('bottom')) return 'end'; }
  return 'middle';
};

// how things are laid out: a row, a column, a grid, or one place (a grid fills its rows and columns; otherwise the
// way they spread more is the way they run)
export function layoutOf(B) {
  const groups = (a) => { const c = B.map(b => (b[a] + b[a + 2]) / 2).sort((p, q) => p - q), tol = Math.max(4, Math.min(...B.map(b => b[a + 2] - b[a])) * .5); let n = 1; for (let k = 1; k < c.length; k++) if (c[k] - c[k - 1] > tol) n++; return n; };
  const cols = groups(0), rows = groups(1), spread = (a) => { const c = B.map(b => (b[a] + b[a + 2]) / 2); return Math.max(...c) - Math.min(...c); };
  return B.length < 2 || (cols === 1 && rows === 1) ? 'one' : rows > 1 && cols > 1 && B.length >= 4 && rows * cols <= B.length * 1.5 ? 'grid' : spread(0) >= spread(1) ? 'row' : 'column';
}
// gaps by feel, against the piece's gap ("Let the gap be 24."): tight, close, loose, roomy
const FEEL = { tight: .33, tighter: .25, snug: .5, close: .5, closer: .4, normal: 1, loose: 2, looser: 2.5, roomy: 2.5, airy: 3 };
export function gapOf(ctx, toks) {
  const k = toks.findIndex(x => isWord(x, 'apart')); if (k > 0 && toks[k - 1].t === 'num') return ctx.px(toks[k - 1]);
  const b = toks.findIndex((x, j) => x.t === 'num' && isWord(toks[j + 1], 'gap', 'gaps')); if (b >= 0) return ctx.px(toks[b]);
  const f = toks.find(x => x.t === 'word' && FEEL[x.v]); return f ? (ctx.gap ?? 24) * FEEL[f.v] : null;
}
const PAGEW = ['page', 'card', 'canvas', 'frame', 'stage', 'screen'];
// spacing along one axis (docs/arrange.md):
//   gap: that much between edges, first thing stays (or the block is centred in the frame, if there is one)
//   pitch: that much from centre to centre
//   none: spread so the gaps are equal between the first and the last, or across a frame (ends: room at the ends too)
function spaceAlong(ctx, us, { axis, gap = null, pitch = null, frame = null, ends = false }) {
  const a = axis === 'y' ? 1 : 0, items = us.map(u => ({ u, b: boxU(ctx, u) })).sort((p, q) => p.b[a] - q.b[a]), n = items.length;
  if (n < 2 && !frame) ctx.err('spacing needs at least two things');
  const size = (b) => b[a + 2] - b[a], total = items.reduce((t, it) => t + size(it.b), 0);
  let starts;
  if (pitch != null) { const c0 = (items[0].b[a] + items[0].b[a + 2]) / 2; starts = items.map((it, k) => c0 + k * pitch - size(it.b) / 2); }
  else if (gap != null) { let pos = items[0].b[a]; starts = items.map(it => { const s0 = pos; pos += size(it.b) + gap; return s0; }); }
  if (starts) {
    if (frame) { const lo = starts[0], hi = starts[n - 1] + size(items[n - 1].b), d = (frame[a] + frame[a + 2]) / 2 - (lo + hi) / 2; starts = starts.map(v => v + d); }
  } else {
    const f0 = frame ? frame[a] : items[0].b[a], f1 = frame ? frame[a + 2] : items[n - 1].b[a + 2];
    const g = ends || n < 2 ? (f1 - f0 - total) / (n + 1) : (f1 - f0 - total) / (n - 1);
    if (g < 0) ctx.warn('they do not fit: they overlap', 'make the space bigger or the things smaller');
    let pos = f0 + (ends || n < 2 ? g : 0); starts = items.map(it => { const s0 = pos; pos += size(it.b) + g; return s0; });
  }
  items.forEach((it, k) => { const d = starts[k] - it.b[a]; shiftU(ctx, it.u, a ? 0 : d, a ? d : 0); });
}
// "space …": which axis, what frame, what gap, from the words
function spaceFrom(ctx, us, toks) {
  const ws = words(toks), B = us.map(u => boxU(ctx, u)), shape = layoutOf(B);
  const axis = ws.some(w => ['vertically', 'down', 'column'].includes(w)) ? 'y' : ws.some(w => ['horizontally', 'across', 'row'].includes(w)) && !ws.includes('down') ? 'x' : shape === 'column' ? 'y' : 'x';
  const card = ctx.doc.card.rect, m = ctx.margin ?? 0, a = axis === 'y' ? 1 : 0;
  let frame = ws.some(w => PAGEW.includes(w)) ? [card[0] + m, card[1] + m, card[0] + card[2] - m, card[1] + card[3] - m] : null;
  // "across 900", "over 600": a span that long, centred where they are now
  const sp = toks.findIndex((x, k) => isWord(x, 'across', 'over', 'down') && toks[k + 1]?.t === 'num'); if (sp >= 0) { const L = ctx.px(toks[sp + 1]), U = union(B), c = (U[a] + U[a + 2]) / 2; frame = [...U]; frame[a] = c - L / 2; frame[a + 2] = c + L / 2; }
  const cc = ws.includes('centre') && ws.includes('to') || ws.includes('centres') || ws.includes('centers') || (ws.includes('center') && ws.includes('to'));
  const g = gapOf(ctx, toks), even = ws.some(w => ['evenly', 'equally', 'spread', 'out'].includes(w));
  spaceAlong(ctx, us, { axis, frame, ends: ws.some(w => ['around', 'ends', 'room', 'margins'].includes(w)), ...(g != null && !(even && g == null) ? (cc ? { pitch: g } : { gap: g }) : {}) });
}

export default function arrange(reg) {
  // Group the title, the subtitle and the button as header.
  const gv = reg.verbs.get('group'), gorig = gv.run.bind(gv);
  gv.run = (ctx, toks, s, ...more) => {
    if (toks.some(x => isWord(x, 'into')) && toks.some(x => isWord(x, 'one', 'shape'))) return gorig(ctx, toks.filter(x => !isWord(x, 'one', 'shape')).map(x => isWord(x, 'into') ? { ...x, v: 'as', raw: 'as' } : x), s, ...more);
    const as = toks.findIndex(x => isWord(x, 'as', 'called', 'named'));
    if (as < 0) ctx.err('group them as what?', 'e.g. "group the title, the subtitle and the button as header."');
    const { all } = units(ctx, toks.slice(0, as)), name = words(toks.slice(as + 1)).filter(w => !['a', 'an', 'the'].includes(w)).join('-');
    if (!name) ctx.err('name the group', 'e.g. "… as header."');
    (ctx.sets ||= new Map()).set(name, all.map(th => th.name)); ctx.it = name;
  };

  // Stack …  /  Arrange … in a row | in a column | in a grid 3 across
  reg.verb({
    words: ['stack'],
    help: 'Puts things one under another, lined up, "24 apart" (or the gap): "stack the title, the subtitle and the button, 24 apart, at the top centre." Lined up in the middle, or on the left or right. "side by side" stacks them across.',
    examples: ['stack the title, the subtitle and the button, 24 apart.', 'stack the cards side by side, 40 apart, in the middle.'],
    run(ctx, toks) { const { units: us, i } = units(ctx, toks), rest = toks.slice(i), ws = words(rest), across = ws.includes('side') || ws.includes('across') || ws.includes('horizontally');
      lay(ctx, us, rest, { axis: across ? 'x' : 'y', cross: crossOf(ws, across ? 'x' : 'y', us) }); },
  });
  reg.verb({
    words: ['arrange', 'lay out'],
    help: 'Puts things in a row, a column or a grid, "40 apart" (or the gap), then places the block: "arrange the cards in a row, 40 apart, in the middle." "in a grid 3 across". A row "wrapping at 900" starts a new row when it is that wide (tags, chips, word clouds).',
    examples: ['arrange the cards in a row, 40 apart, in the middle.', 'arrange the swatches in a grid 3 across, 24 apart.', 'arrange the tags in a row, 16 apart, wrapping at 700.'],
    run(ctx, toks) {
      const { units: us, i } = units(ctx, toks), rest = toks.slice(i), ws = words(rest);
      const gi = rest.findIndex(x => isWord(x, 'grid')), cols = gi >= 0 ? (rest.slice(gi).find(x => x.t === 'num')?.v || Math.ceil(Math.sqrt(us.length))) : null;
      const axis = ws.includes('column') ? 'y' : 'x';
      // "in a row" is the arrangement, not a place
      const cut = rest.filter((x, k) => !(isWord(x, 'in') && isWord(rest[k + 1], 'a') && isWord(rest[k + 2], 'row', 'column', 'grid')) && !(isWord(x, 'a') && isWord(rest[k + 1], 'row', 'column', 'grid')) && !isWord(x, 'row', 'column', 'grid', 'across') && !(x.t === 'num' && gi >= 0 && k > gi && isWord(rest[k + 1], 'across')));
      const wi = cut.findIndex((x, k) => isWord(x, 'wrapping', 'wrapped') && isWord(cut[k + 1], 'at') && cut[k + 2]?.t === 'num'), wrap = wi >= 0 ? ctx.px(cut[wi + 2]) : null;
      const spreadAcross = ws.includes('spread') || (ws.includes('evenly') && ws.some(w => PAGEW.includes(w)));
      lay(ctx, us, (wi >= 0 ? [...cut.slice(0, wi), ...cut.slice(wi + 3)] : cut).filter(x => !(spreadAcross && isWord(x, 'spread', 'evenly', 'across', 'page'))), { axis, cols, wrap, cross: crossOf(ws, axis, us) });
      // "in a row, spread across the page": then spread evenly over it
      if (spreadAcross && !cols) spaceFrom(ctx, us, [{ t: 'word', v: axis === 'y' ? 'vertically' : 'horizontally' }, { t: 'word', v: 'page' }, ...(ws.includes('room') || ws.includes('around') ? [{ t: 'word', v: 'around' }] : [])]);
    },
  });

  // align and distribute: cards and groups too (shapes and text alone keep the original verbs)
  const SIDES = ['left', 'right', 'top', 'bottom', 'centre', 'center', 'middle'];
  const wants = (ctx, toks) => { try { const { units: us } = units(ctx, toks); return us.length && us.some(u => u.things.length > 1 || u.things.some(th => th.el)) ? us : null; } catch { return null; } };
  const av = reg.verbs.get('align'), aorig = av.run.bind(av);
  av.help = 'Lines things up, reading how they are laid out. A row lines up across: top, middle or bottom; a column: left, centre or right. A side along a row or column (left for a row), or any side for a grid or a lone thing, moves the whole block to that side of the page. Corners: "at the bottom left". "to the page" uses the page; "with the title" or "to the title" lines them up with it (it stays). "each" lines every thing up on its own; "together" moves them as one block. "dead centre" is both ways. "60 in" keeps a margin. Text lined up left or right is set flush that way too.';
  av.examples = ['align the cards to the top.', 'align the title, the sub and the button on the left.', 'align the header at the top left of the page, 60 in.', 'align the badge and the price with the title on the left.', 'align everything to the dead centre.'];
  av.run = (ctx, toks, s, ...more) => {
    let us, i, everything = false;
    // "everything" / "all of it": every element on a stage, or every layer that is not part of another
    if (isWord(toks[0], 'everything') || (isWord(toks[0], 'all') && !isWord(toks[1], 'the'))) {
      const els = Object.keys(ctx.doc.elements || {}), inSet = new Set([...(ctx.sets?.values() || [])].flat());
      const names = els.length ? els : Object.entries(ctx.doc.layers).filter(([n, L]) => !inSet.has(n) && L.kind !== 'picked' && !Object.values(ctx.doc.layers).some(P => P.parts?.includes(n))).map(([n]) => n);
      us = names.map(n => ({ name: n, things: [thing(ctx, n)] })).filter(u => u.things[0]); i = 1; everything = true;
    } else { try { ({ units: us, i } = units(ctx, toks)); } catch { return aorig(ctx, toks, s, ...more); } }
    if (!us?.length) return aorig(ctx, toks, s, ...more);
    const rest = toks.slice(i), ws = words(rest);
    // what they line up with: a thing ("with the title", "to the title's left"), the page, or the block they make
    let ref = null;
    for (let k = 0; k < rest.length; k++) if (isWord(rest[k], 'with', 'to', 'against')) {
      let j = k + 1; while (isWord(rest[j], 'the')) j++; const nm = rest[j]?.t === 'word' ? rest[j].v.replace(/['’]s$/, '') : null;
      if (nm && !SIDES.includes(nm) && !['page', 'card', 'canvas', 'frame', 'stage', 'screen', 'dead', 'perfect', 'exact'].includes(nm)) { let th = null; try { th = thing(ctx, nm); } catch {} if (th) { ref = th; break; } }
    }
    const card = ctx.doc.card.rect, inN = rest.findIndex((x, k) => x.t === 'num' && isWord(rest[k + 1], 'in')), m = inN >= 0 ? ctx.px(rest[inN]) : (ctx.margin ?? 0);
    const PAGE = [card[0] + m, card[1] + m, card[0] + card[2] - m, card[1] + card[3] - m];
    // the sides asked for, per axis: x is left | centre | right, y is top | middle | bottom
    const both = ws.some(w => ['dead', 'perfect', 'exact', 'exactly', 'both'].includes(w));
    // everything, a lone thing, or the dead centre go by the page
    const toPage = ws.some(w => ['page', 'card', 'canvas', 'frame', 'stage', 'screen'].includes(w)) || us.length === 1 || everything || (both && !ref);
    let x = ws.includes('left') ? 'left' : ws.includes('right') ? 'right' : null, y = ws.includes('top') ? 'top' : ws.includes('bottom') ? 'bottom' : null;
    const cen = ws.some(w => ['centre', 'center', 'centred', 'centered', 'middle'].includes(w));
    if (cen) { if (both) { x ??= 'centre'; y ??= 'middle'; } else if (ws.includes('horizontally')) x ??= 'centre'; else if (ws.includes('vertically')) y ??= 'middle';
      else if (y && !x) x = 'centre'; else if (x && !y) y = 'middle'; else if (!x && !y) { if (ws.includes('middle') && !ws.some(w => ['centre', 'center'].includes(w))) y = 'middle'; else x = 'centre'; } }
    const B = us.map(u => boxU(ctx, u)); if (B.some(b => !b)) ctx.err('one of these has no size to line up by');
    const shape = layoutOf(B);
    // nothing said: across the layout, through the middle
    if (!x && !y) { if (shape === 'row') y = 'middle'; else if (shape === 'column') x = 'centre'; else ctx.err('align them how?', 'left, right, top, bottom, centre, middle, or a corner: "at the bottom left"'); }
    if (cen && !both && !ws.includes('horizontally') && !ws.includes('vertically') && x === 'centre' && !y && shape === 'row' && !ref) { x = null; y = 'middle'; }   // "centre" for a row means across it
    // each side lines things up one by one, or moves the block: across the layout one by one, along it as a block
    const each = ws.includes('each') || ws.includes('individually'), block = ws.some(w => ['together', 'block', 'one', 'whole'].includes(w));
    const along = { x: shape === 'row' || shape === 'grid' || shape === 'one', y: shape === 'column' || shape === 'grid' || shape === 'one' };
    const frameOf = (axis) => ref ? boxOf(ctx, ref) : (toPage || (along[axis] && !each)) ? PAGE : union(B);
    const at = (side, f, b, a) => side === 'left' || side === 'top' ? f[a] - b[a] : side === 'right' || side === 'bottom' ? f[a + 2] - b[a + 2] : (f[a] + f[a + 2]) / 2 - (b[a] + b[a + 2]) / 2;
    const move = us.map(() => [0, 0]), whole = union(B);
    for (const [axis, side, a] of [['x', x, 0], ['y', y, 1]]) {
      if (!side) continue;
      const f = frameOf(axis);
      if (!f) ctx.err('that has no size to line up with');
      if (!each && (block || (along[axis] && !ref))) { const d = at(side, f, whole, a); move.forEach(v => v[a] = d); }
      else us.forEach((u, k) => move[k][a] = at(side, f, B[k], a));
    }
    us.forEach((u, k) => {
      // a text lined up on its own, left or right, is set flush that way too, so its lines read lined up
      const L = u.things.length === 1 && u.things[0].L?.kind === 'text' ? u.things[0].L : null;
      if (L && x && L.lines?.length > 1 && (each || !(block || (along.x && !ref)))) { const b = B[k], al = x === 'centre' ? 'center' : x;
        if (L.align !== al && !(al === 'center' && !L.align)) { L.align = al === 'center' ? undefined : al; if (!L.align) delete L.align; L.at = [al === 'left' ? b[0] : al === 'right' ? b[2] : (b[0] + b[2]) / 2, L.at[1]]; L.box = textBox(L); } }
      shiftU(ctx, u, move[k][0], move[k][1]);
    });
    // "…, 30 apart": lined up and spaced in one go, along the way they run
    const g = gapOf(ctx, rest); if (g != null && us.length > 1 && (shape === 'row' || shape === 'column')) spaceAlong(ctx, us, { axis: shape === 'row' ? 'x' : 'y', gap: g });
  };
  // space and distribute: the way they run (a column is spaced down), a gap ("24 apart", "tight", "loose"), centre to
  // centre, evenly between the first and the last, across the page or a span, with room at the ends
  const dv = reg.verbs.get('distribute'), dorig = dv.run.bind(dv);
  dv.help = 'Spaces things along the way they run (a column down, a row across; or say "vertically", "horizontally"): "24 apart" (between edges), "150 apart, centre to centre", "tight", "close", "loose", "roomy" (against "Let the gap be …"), or evenly between the first and the last. "across the page" or "across 900" spreads them over that; "with room at the ends" leaves equal space at the ends too.';
  dv.examples = ['space the title, the sub and the button 24 apart.', 'space the cards evenly across the page.', 'space the cards evenly across the page, with room at the ends.', 'distribute the rows vertically, loose.'];
  dv.run = (ctx, toks, s, ...more) => {
    let us; try { ({ units: us } = units(ctx, toks)); } catch { return dorig(ctx, toks, s, ...more); }
    if (!us?.length) return dorig(ctx, toks, s, ...more);
    spaceFrom(ctx, us, toks);
  };
  // "spread the cards across 900", "spread out the dots"
  reg.verb({ words: ['spread', 'spread out'], help: 'Spreads things evenly: "spread the cards across the page", "across 900", "with room at the ends".', examples: ['spread the cards across the page.', 'spread the dots across 900.'],
    run(ctx, toks) { const { units: us } = units(ctx, toks); spaceFrom(ctx, us, [...toks, { t: 'word', v: 'evenly' }]); } });
  // "put 40 between the title and the sub", "leave 40 between …": the later one moves, the first stays
  const pv = reg.verbs.get('put'), porig = pv.run.bind(pv);
  const between = (ctx, toks) => { const bw = toks.findIndex(x => isWord(x, 'between')); const n = toks.slice(0, bw).find(x => x.t === 'num');
    if (!n) ctx.err('how much between them?', 'e.g. put 40 between the title and the sub.');
    const { units: us } = units(ctx, toks, bw + 1); if (us.length < 2) ctx.err('between what and what?');
    const B = us.map(u => boxU(ctx, u)), sh = layoutOf(B); spaceAlong(ctx, us, { axis: sh === 'column' ? 'y' : 'x', gap: ctx.px(n) }); };
  pv.run = (ctx, toks, s, ...more) => toks.some(x => isWord(x, 'between')) && toks[0]?.t === 'num' ? between(ctx, toks) : porig(ctx, toks, s, ...more);
  reg.verb({ words: ['leave', 'keep'], help: 'A gap between things, the later one moving: "leave 40 between the title and the sub."', examples: ['leave 40 between the title and the sub.'],
    run(ctx, toks) { if (!toks.some(x => isWord(x, 'between'))) ctx.err('leave what?', 'e.g. leave 40 between the title and the sub.'); between(ctx, toks); } });
  // "move the sub 20 closer to the title", "move the badge 40 further from the title": along the line between them
  for (const mv of [reg.verbs.get('move')]) { const morig = mv.run.bind(mv);
    mv.run = (ctx, toks, s, ...more) => {
      const k = toks.findIndex(x => isWord(x, 'closer', 'nearer', 'further', 'farther')); if (k < 1 || toks[k - 1].t !== 'num' || !isWord(toks[k + 1], 'to', 'from')) return morig(ctx, toks, s, ...more);
      const a1 = units(ctx, toks.slice(0, k - 1)).units, a2 = units(ctx, toks, k + 2).units; if (!a1.length || !a2.length) return morig(ctx, toks, s, ...more);
      const b1 = union(a1.map(u => boxU(ctx, u))), b2 = union(a2.map(u => boxU(ctx, u))), dx = (b2[0] + b2[2]) / 2 - (b1[0] + b1[2]) / 2, dy = (b2[1] + b2[3]) / 2 - (b1[1] + b1[3]) / 2;
      const d = ctx.px(toks[k - 1]) * (isWord(toks[k], 'closer', 'nearer') ? 1 : -1), ax = Math.abs(dx) >= Math.abs(dy);
      a1.forEach(u => shiftU(ctx, u, ax ? Math.sign(dx) * d : 0, ax ? 0 : Math.sign(dy) * d));
    }; }
  // "space" is one of distribute's own words, so "Space the cards evenly across the page." is handled above

  // Let there be 6 cards called dot, of cardstock, 60 by 60, round, in a row, 150 apart, from 260 360.
  const lv = reg.verbs.get('let'), lorig0 = lv.run.bind(lv);
  // "Let there be a rectangle called panel behind the header, 30 padding": sized to what it is behind (or around, or
  // fitted to), plus the padding (the piece's gap if none is said: "40 padding", "padded 20 40" for across and down),
  // and put under it
  const lorig = (ctx, toks, s, ...more) => {
    const k = toks.findIndex((x, j) => isWord(x, 'behind', 'around', 'under', 'underneath') || (isWord(x, 'fitted', 'fit', 'sized') && isWord(toks[j + 1], 'to')));
    const pad = toks.findIndex(x => isWord(x, 'padding', 'padded'));
    if (k < 0 || !(pad >= 0 || isWord(toks[k], 'fitted', 'fit', 'sized'))) return lorig0(ctx, toks, s, ...more);
    const from = isWord(toks[k], 'fitted', 'fit', 'sized') ? k + 2 : k + 1;
    let us; try { us = units(ctx, toks, from).units; } catch { return lorig0(ctx, toks, s, ...more); } if (!us.length) return lorig0(ctx, toks, s, ...more);
    const ns = []; if (pad >= 0) { if (toks[pad - 1]?.t === 'num') ns.push(toks[pad - 1]); for (let j = pad + 1; toks[j]?.t === 'num'; j++) ns.push(toks[j]); }
    const px = ns.length ? ctx.px(ns[0]) : (ctx.gap ?? 24), py = ns.length > 1 ? ctx.px(ns[1]) : px;
    const U = union(us.map(u => boxU(ctx, u))), w = U[2] - U[0] + 2 * px, h = U[3] - U[1] + 2 * py, r1 = (v) => Math.round(v * 10) / 10;
    // the sentence without its "behind …" and padding clauses, with a size and a place instead
    const cl = []; let cur = []; for (const x of toks) { if (x.t === ',') { cl.push(cur); cur = []; } else cur.push(x); } cl.push(cur);
    const keep = cl.map(c => { const a = c.findIndex(x => isWord(x, 'behind', 'around', 'under', 'underneath', 'fitted', 'fit', 'sized')); return a >= 0 ? c.slice(0, a) : c; })
      .filter(c => c.length && !c.some(x => isWord(x, 'padding', 'padded')) && !(c.length === 3 && c[0].t === 'num' && isWord(c[1], 'by')) && !isWord(c[0], 'at'));
    const out = keep.flatMap((c, j) => j ? [{ t: ',' }, ...c] : c);
    const before = new Set([...Object.keys(ctx.doc.layers), ...Object.keys(ctx.doc.elements || {})]);
    lorig0(ctx, [...out, { t: ',' }, { t: 'num', v: r1(w) }, { t: 'word', v: 'by', raw: 'by' }, { t: 'num', v: r1(h) }, { t: ',' }, { t: 'word', v: 'at', raw: 'at' }, { t: 'num', v: r1((U[0] + U[2]) / 2) }, { t: 'num', v: r1((U[1] + U[3]) / 2) }], s, ...more);
    // under what it is behind: before the first of them in the order things are painted
    const made = [...Object.keys(ctx.doc.layers), ...Object.keys(ctx.doc.elements || {})].filter(n => !before.has(n));
    const first = us.flatMap(u => u.things.map(t => t.name));
    for (const n of made) {
      if (ctx.doc.layers[n]) { const L = ctx.doc.layers, ks = Object.keys(L), at = Math.min(...first.map(f => ks.indexOf(f)).filter(i => i >= 0)); if (!isFinite(at)) continue;
        const order = ks.filter(x => x !== n); order.splice(at, 0, n); const copy = { ...L }; for (const x of ks) delete L[x]; for (const x of order) L[x] = copy[x]; }
      else if (ctx.doc.elements?.[n]) { const E = ctx.doc.elements, lo = Math.min(...first.map(f => E[f]?.order).filter(v => v != null)); if (isFinite(lo)) E[n].order = lo - .5; }
    }
  };

  const KINDS = { cards: 'card', stickers: 'sticker', papers: 'paper', plates: 'plate', sheets: 'sheet', pieces: 'piece' };
  lv.run = (ctx, toks, s, ...more) => {
    const t = toks.filter(x => !isWord(x, 'there', 'be'));
    if (!(t[0]?.t === 'num' && t[1]?.t === 'word' && KINDS[t[1].v] && ctx.doc.kind === 'stage')) return lorig(ctx, toks, s, ...more);
    const N = t[0].v, kind = KINDS[t[1].v], ci = t.findIndex(x => isWord(x, 'called', 'named')), name = ci >= 0 ? t[ci + 1]?.v : null;
    if (!name) ctx.err('name them', `e.g. "Let there be ${N} ${t[1].v} called dot, …"`);
    const clauses = []; let cur = []; for (const x of t.slice(ci + 2)) { if (x.t === ',') { if (cur.length) clauses.push(cur); cur = []; } else cur.push(x); } if (cur.length) clauses.push(cur);
    let arr = 'row', gap = null, from = null, at = null, cols = null; const base = [];
    for (const c of clauses) {
      const ws = words(c), ns = c.filter(x => x.t === 'num');
      if (isWord(c[0], 'in') && ws.some(w => ['row', 'column', 'grid'].includes(w))) { arr = ws.find(w => ['row', 'column', 'grid'].includes(w)); if (arr === 'grid') cols = ns[0]?.v ?? Math.ceil(Math.sqrt(N)); if (ws.includes('apart')) gap = ctx.px(ns.at(-1)); continue; }
      if (ws.includes('apart')) { gap = ctx.px(ns[0]); continue; }
      if (isWord(c[0], 'from') && ns.length === 2) { from = ns.map(ctx.px); continue; }
      if (isWord(c[0], 'at') && ns.length === 2) { at = ns.map(ctx.px); continue; }
      base.push(c);
    }
    if (gap == null) ctx.err('how far apart?', 'e.g. "150 apart" (centre to centre)');
    const card = ctx.doc.card.rect, cc = cols || N, rows = arr === 'grid' ? Math.ceil(N / cols) : 1;
    const span = [arr === 'column' ? 0 : (Math.min(N, cc) - 1) * gap, arr === 'row' ? 0 : ((arr === 'column' ? N : rows) - 1) * gap];
    const start = from || (at ? [at[0] - span[0] / 2, at[1] - span[1] / 2] : [card[0] + card[2] / 2 - span[0] / 2, card[1] + card[3] / 2 - span[1] / 2]);
    const names = [];
    for (let k = 0; k < N; k++) {
      const pos = arr === 'row' ? [start[0] + k * gap, start[1]] : arr === 'column' ? [start[0], start[1] + k * gap] : [start[0] + (k % cols) * gap, start[1] + Math.floor(k / cols) * gap];
      const n = `${name}-${k + 1}`; names.push(n);
      ctx.run(`Let there be a ${kind} called ${n}${base.map(c => ', ' + txt(c)).join('')}, at ${Math.round(pos[0] * 10) / 10} ${Math.round(pos[1] * 10) / 10}.`, 'let');
    }
    (ctx.sets ||= new Map()).set(name, names); ctx.it = name;
  };
}
