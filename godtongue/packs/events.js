// Events pack (docs/when.md): when, whenever, while, until, the Nth time, and bonds.
// A rule is a condition (a subject and a fact) and a response (any timed sentence). The response is compiled now, at a
// "slot" far beyond the end of the video; the director (web/engine.js) copies it to each moment the condition becomes
// true. Bonds (one object's change driving another's) are stored on the target and applied frame by frame.
import { isWord, dropArticles } from '../core/phrases.js';
import { show } from '../core/read.js';
import { pointFor } from './layout.js';

const SLOT0 = 100000, SPAN = 1000;
const PRED = new Set(['is', "isn't", 'becomes', 'reaches', 'passes', 'crosses', 'touches', 'touch', 'hits', 'meets', 'overlaps', 'moves', 'move', 'turns', 'grows',
  'shrinks', 'fades', 'changes', 'starts', 'stops', 'appears', 'arrives', 'leaves', 'lands', 'settles', 'enters', 'disappears', 'vanishes', 'dies', 'has', 'plays',
  'does', 'gets', 'goes', 'follows', 'mirrors', 'was']);
const PROPS = { x: 'x', y: 'y', left: 'left', right: 'right', top: 'top', bottom: 'bottom', size: 'size', scale: 'size', width: 'width', height: 'height',
  turn: 'turn', angle: 'turn', opacity: 'opacity', colour: 'colour', color: 'colour', speed: 'speed', age: 'age' };
const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const LOOPS = { floats: 'float', pulses: 'pulse', sways: 'sway', bobs: 'bob', breathes: 'breathe', rocks: 'rock' };
const BASIC = { black: '#000000', white: '#ffffff', red: '#e53935', green: '#2e7d32', blue: '#1e63d6', yellow: '#fdd835', orange: '#fb8c00', purple: '#7b1fa2', pink: '#ec407a', grey: '#808080', gray: '#808080' };

export default function events(reg) {
  const old = reg.verbs.get('when');
  reg.verbList = reg.verbList.filter(v => v !== old);
  let nSlots = 0;

  // ── reading a condition ────────────────────────────────────────────────────────────────────────────────
  const W = (t) => t?.t === 'word' ? t.v : null;
  const colourOf = (ctx, t) => t?.t === 'color' ? t.v : W(t) && (ctx.reg.colors.get(W(t)) || BASIC[W(t)]) || null;
  const els = (ctx) => ctx.doc.elements || {};
  const group = (ctx, g) => {   // "dots" or "dot": every object called dot or dot-N
    const E = Object.keys(els(ctx)), base = [g, g.replace(/ies$/, 'y'), g.replace(/es$/, ''), g.replace(/s$/, '')];
    for (const b of base) { const m = E.filter(n => n === b || new RegExp(`^${b}-\\d+$`).test(n)); if (m.length) return m; }
    ctx.err(`no objects called "${g}"`, `objects: ${E.join(', ') || 'none'}`);
  };
  const objName = (ctx, n) => { if (els(ctx)[n]) return n; const r = ctx.resolve?.(n); if (els(ctx)[r]) return r; ctx.err(`no object "${n}"`, ctx.suggest(n, Object.keys(els(ctx))) || `objects: ${Object.keys(els(ctx)).join(', ') || 'none'}`); };
  // a subject at toks[i]: an object, a group, it, the other, the video, an instrument
  function subject(ctx, toks, i) {
    while (isWord(toks[i], 'the', 'a', 'an')) i++;
    if (isWord(toks[i], 'it')) return { s: { it: true }, i: i + 1 };
    if (isWord(toks[i], 'other')) return { s: { other: true }, i: i + 1 };
    let q = null;
    if (isWord(toks[i], 'any', 'each', 'every', 'all', 'none')) { q = W(toks[i]) === 'all' ? 'every' : W(toks[i]) === 'each' ? 'any' : W(toks[i]); i++; while (isWord(toks[i], 'of', 'the')) i++; }
    const ws = []; let prop = null;
    while (i < toks.length && toks[i].t === 'word' && !PRED.has(toks[i].v)) {
      const m = toks[i].v.match(/^(.*?)['’]s$/); if (m) { ws.push(m[1]); i++; prop = PROPS[W(toks[i])] || null; if (prop) i++; break; }
      ws.push(toks[i++].v);
    }
    // the longest run of words that names something; the rest belongs to the fact ("the dot-1 frobnicates")
    const known = (n) => n === 'video' || els(ctx)[n] || els(ctx)[ctx.resolve?.(n)] || Object.keys(els(ctx)).some(e => group0(n, e)) || ctx.doc.sound?.instruments?.[n];
    if (!prop) while (ws.length > 1 && !known(ws.join('-'))) { ws.pop(); i--; }
    const name = ws.join('-');
    if (!name) ctx.err('when what happens?', 'start with something on the canvas: "when the ball …"');
    if (name === 'video') return { s: { video: true }, i, prop };
    const snd = ctx.doc.sound?.instruments?.[name] || ['kick', 'snare', 'hat', 'clap', 'tick', 'pop', 'impact', 'whoosh'].includes(name);
    if (snd && isWord(toks[i], 'plays', 'hits', 'sounds')) return { s: { inst: name }, i: i + 1 };
    if (q || (!els(ctx)[name] && !els(ctx)[ctx.resolve?.(name)] && Object.keys(els(ctx)).some(n => group0(name, n)))) return { s: { group: group(ctx, name), q: q || 'any' }, i, prop };
    return { s: { el: objName(ctx, name) }, i, prop };
  }
  const group0 = (g, n) => [g, g.replace(/s$/, '')].some(b => new RegExp(`^${b}-\\d+$`).test(n));
  // the other side of a relation: an object, a group, a point, the middle, a zone, an edge
  function place(ctx, toks, i) {
    while (isWord(toks[i], 'the', 'a', 'an', 'of')) i++;
    if (toks[i]?.t === 'num' && toks[i + 1]?.t === 'num') return { p: { x: toks[i].v, y: toks[i + 1].v }, i: i + 2 };
    if (toks[i]?.t === 'num') return { p: { n: toks[i].v }, i: i + 1 };
    if (isWord(toks[i], 'middle', 'centre', 'center')) { i++; while (isWord(toks[i], 'of', 'the', 'canvas', 'screen', 'frame', 'video', 'stage')) i++; return { p: { x: ctx.doc.stage.size[0] / 2, y: ctx.doc.stage.size[1] / 2, mid: true }, i }; }
    if (isWord(toks[i], 'edge', 'edges', 'frame', 'border', 'side', 'sides')) { i++; while (isWord(toks[i], 'of', 'the', 'canvas', 'screen', 'video')) i++; return { p: { edge: true }, i }; }
    if (isWord(toks[i], 'it')) return { p: { it: true }, i: i + 1 };
    if (isWord(toks[i], 'other')) return { p: { other: true }, i: i + 1 };
    const zone = W(toks[i]) && ctx.doc.zones?.[W(toks[i])] && !els(ctx)[W(toks[i])] ? W(toks[i]) : null;
    if (zone) { const [x, y, w, h] = ctx.doc.zones[zone].rect; return { p: { left: x, top: y, right: x + w, bottom: y + h }, i: i + 1 }; }
    const sj = subject(ctx, toks, i), s = sj.s;
    if (false) { const [x, y, w, h] = ctx.doc.zones[s.el].rect; return { p: { left: x, top: y, right: x + w, bottom: y + h }, i: sj.i }; }
    return { p: s, i: sj.i };
  }
  const nAfter = (toks, w) => { const k = toks.findIndex(t => isWord(t, ...[].concat(w))); return k >= 0 && toks[k + 1]?.t === 'num' ? toks[k + 1] : null; };
  // one fact: subject, then what is true of it
  function fact(ctx, toks) {
    let neg = false; toks = toks.filter(t => { if (isWord(t, 'not', "doesn't", "isn't")) { neg = true; return isWord(t, "isn't") ? (t.v = 'is', true) : false; } return !isWord(t, 'does'); });
    const sj = subject(ctx, toks, 0); let { s, i, prop } = sj; const rest = toks.slice(i), w0 = W(rest[0]), w1 = W(rest[1]);
    const wrap = (c) => neg ? { not: c } : c;
    if (s.video) { const n = rest.find(t => t.t === 'num'); if (isWord(rest[0], 'ends', 'finishes')) return { f: 'time', v: ctx.doc.video.seconds }; if (isWord(rest[0], 'starts', 'begins')) return { f: 'time', v: 0 };
      if (!n) ctx.err('when the video reaches what time?', 'e.g. "when the video reaches 2 s"'); return wrap({ f: 'time', v: n.v }); }
    if (s.inst) return wrap({ f: 'sound', inst: s.inst });
    const F = (c) => wrap({ ...c, subj: s });
    // a property: "the ball's x passes 960", "the bar's width is more than 600", "the title's colour is black"
    if (prop) {
      const op = cmpOp(rest), n = rest.find(t => t.t === 'num');
      if (prop === 'colour') { const c = rest.map(t => colourOf(ctx, t)).find(Boolean); if (!c) ctx.err('which colour?', 'e.g. "the title\'s colour is black"'); return F({ f: 'cmp', prop, v: c }); }
      if (!n) ctx.err(`the ${prop} is what?`, `e.g. "the ball's ${prop} passes 960"`);
      const v = n.unit === 'pct' ? n.v / 100 : n.v, n2 = op === 'between' ? rest.filter(t => t.t === 'num')[1] : null;
      return F({ f: 'cmp', prop, op, v, ...(n2 ? { v2: n2.v } : {}) });
    }
    // colour and visibility: "the x is black", "the x turns #e94f37", "the x is visible"
    if (isWord(rest[0], 'is', 'becomes', 'turns', 'goes', 'gets')) {
      const c = colourOf(ctx, rest[1]) || (isWord(rest[1], 'coloured', 'colored') && colourOf(ctx, rest[2]));
      if (c) return F({ f: 'cmp', prop: 'colour', v: c });
      if (isWord(rest[1], 'visible', 'shown', 'seen') || (isWord(rest[1], 'on') && isWord(rest[2], 'screen'))) return F({ f: 'cmp', prop: 'visible', v: true });
      if (isWord(rest[1], 'hidden', 'invisible', 'gone') || (isWord(rest[1], 'off') && isWord(rest[2], 'screen'))) return F({ f: 'cmp', prop: 'visible', v: false });
      if (isWord(rest[1], 'still', 'stopped', 'resting')) return wrap({ not: { f: 'chg', what: 'moves', subj: s } });
      if (isWord(rest[1], 'moving')) return F({ f: 'chg', what: 'moves' });
    }
    // relations
    let k = 0; while (isWord(rest[k], 'is', 'gets', 'goes', 'comes')) k++;
    const r0 = W(rest[k]), r1 = W(rest[k + 1]);
    const rel = (name, j, extra = {}) => { const pl = place(ctx, rest, j); if (pl.p.n != null) return null; if (pl.p.edge) return F({ f: 'rel', rel: 'edge', other: {} }); return F({ f: 'rel', rel: name, other: pl.p, ...extra }); };
    if (['touches', 'touch', 'hits', 'meets', 'overlaps'].includes(r0)) { const r = rel('touches', k + 1); if (r) return r; }
    // a point by name: "reaches centre left", "is at the far right", "gets to a third from the top"
    if ((r0 === 'reaches' || r0 === 'at' || (r0 === 'to' && isWord(rest[k - 1], 'gets', 'comes'))) && s.el && rest[k + 1]?.t !== 'num' && !isWord(rest[k + 1], 'the') || (r0 === 'at' && isWord(rest[k + 1], 'the') && s.el)) {
      const words = rest.slice(k + 1), pt = (() => { try { return pointFor(ctx, s.el, words); } catch { return null; } })();
      if (pt) return F({ f: 'rel', rel: 'at', other: { x: pt[0], y: pt[1] }, d: Math.max(6, ctx.doc.stage.size[0] * .008) });
    }
    if (r0 === 'reaches' && isWord(rest[k + 1], 'the') && s.el) { const pt = (() => { try { return pointFor(ctx, s.el, rest.slice(k + 1)); } catch { return null; } })();
      if (pt) return F({ f: 'rel', rel: 'at', other: { x: pt[0], y: pt[1] }, d: Math.max(6, ctx.doc.stage.size[0] * .008) }); }
    if (r0 === 'reaches' || (r0 === 'at' && rest[k + 1]?.t === 'num')) { const pl = place(ctx, rest, k + 1);
      if (pl.p.x != null) return F({ f: 'rel', rel: 'at', other: { x: pl.p.x, y: pl.p.y }, d: pl.p.mid ? Math.max(8, ctx.doc.stage.size[0] * .01) : 12 });
      if (pl.p.edge) return F({ f: 'rel', rel: 'edge', other: {} });
      if (pl.p.n == null) return F({ f: 'rel', rel: 'touches', other: pl.p }); }
    if (r0 === 'in' && isWord(rest[k + 1], 'the') && isWord(rest[k + 2], 'middle', 'centre', 'center')) { const pl = place(ctx, rest, k + 1); return F({ f: 'rel', rel: 'at', other: { x: pl.p.x, y: pl.p.y }, d: Math.max(8, ctx.doc.stage.size[0] * .01) }); }
    if (r0 === 'centred' || r0 === 'centered') return F({ f: 'rel', rel: 'at', other: { x: ctx.doc.stage.size[0] / 2, y: ctx.doc.stage.size[1] / 2 }, d: Math.max(8, ctx.doc.stage.size[0] * .01) });
    if (r0 === 'near' || r0 === 'within' || r0 === 'close') { const d = nAfter(rest, 'within') ?? (r0 === 'within' ? rest[k + 1] : null); const j = rest.findIndex((t, x) => x > k && (isWord(t, 'of', 'to') || (isWord(t, 'the') && x > k))); return rel('near', j < 0 ? k + 1 : j, { d: d ? d.v : 100 }); }
    if (r0 === 'inside' || (r0 === 'in' && !isWord(rest[k + 1], 'the') ) || (r0 === 'in' && rest[k + 2] && !isWord(rest[k + 2], 'middle'))) { const r = rel('inside', k + 1); if (r) return r; }
    if ((r0 === 'left' || r0 === 'right') && isWord(rest[k + 1], 'of')) { const pl = place(ctx, rest, k + 2); return pl.p.n != null ? F({ f: 'cmp', prop: 'x', op: r0 === 'left' ? 'lt' : 'gt', v: pl.p.n }) : F({ f: 'rel', rel: r0, other: pl.p }); }
    if (r0 === 'over' && !rest.some(t => t.t === 'num')) { const r = rel('over', k + 1); if (r) return r; }   // over: above it and level with it, like a ball rolling over a tile
    if (r0 === 'above' || r0 === 'below' || r0 === 'under' || r0 === 'over') { const pl = place(ctx, rest, k + 1), up = r0 === 'above' || r0 === 'over'; return pl.p.n != null ? F({ f: 'cmp', prop: 'y', op: up ? 'lt' : 'gt', v: pl.p.n }) : F({ f: 'rel', rel: up ? 'above' : 'below', other: pl.p }); }
    if (r0 === 'passes' || r0 === 'crosses') { const pl = place(ctx, rest, k + 1), ax = rest.some(t => isWord(t, 'down', 'up', 'vertically', 'height')) ? 'y' : 'x';
      if (pl.p.n != null) return F({ f: 'cmp', prop: ax, op: 'passes', v: pl.p.n });
      if (pl.p.mid) return F({ f: 'cmp', prop: ax, op: 'passes', v: ax === 'x' ? pl.p.x : pl.p.y });
      return F({ f: 'rel', rel: 'touches', other: pl.p }); }
    // size: "the badge is more than 120% size", "is bigger than 1.2"
    if (isWord(rest[k], 'more', 'bigger', 'larger', 'less', 'smaller', 'over', 'under', 'between', 'at', 'wider', 'taller', 'narrower', 'shorter')) { const n = rest.find(t => t.t === 'num'); if (n) { const op = cmpOp(rest); const v = n.unit === 'pct' ? n.v / 100 : n.v;
      const pr = rest.some(t => isWord(t, 'wide', 'wider', 'narrower', 'width')) ? 'width' : rest.some(t => isWord(t, 'tall', 'high', 'taller', 'shorter', 'height')) ? 'height' : 'size';
      return F({ f: 'cmp', prop: pr, op, v, ...(op === 'between' ? { v2: rest.filter(t => t.t === 'num')[1].v / (n.unit === 'pct' ? 100 : 1) } : {}) }); } }
    // changes
    const dir = rest.map(W).find(x => ['up', 'down', 'left', 'right'].includes(x));
    if (w0 === 'moves' || w0 === 'move' || (w0 === 'starts' && w1 === 'moving')) return F({ f: 'chg', what: 'moves', ...(dir ? { dir } : {}), ...(rest.find(t => t.t === 'num') ? { by: rest.find(t => t.t === 'num').v } : {}) });
    if (w0 === 'turns' || (w0 === 'starts' && w1 === 'turning')) return F({ f: 'chg', what: 'turns' });
    if (w0 === 'grows' || (w0 === 'starts' && w1 === 'growing')) return F({ f: 'chg', what: 'grows' });
    if (w0 === 'shrinks' || (w0 === 'starts' && w1 === 'shrinking')) return F({ f: 'chg', what: 'shrinks' });
    if (w0 === 'fades') return F({ f: 'chg', what: 'fades' });
    if (w0 === 'changes' && isWord(rest[1], 'colour', 'color')) return F({ f: 'chg', what: 'colour' });
    if (['stops', 'arrives', 'lands', 'settles'].includes(w0)) return F({ f: 'chg', what: 'stops' });
    // life
    if (['appears', 'enters', 'arrives'].includes(w0) || (w0 === 'is' && w1 === 'born')) return F({ f: 'life', what: 'appears' });
    if (['leaves', 'disappears', 'vanishes', 'dies'].includes(w0)) return F({ f: 'life', what: 'leaves' });
    if (w0 === 'has' && w1 === 'lived') { const n = rest.find(t => t.t === 'num'); return F({ f: 'life', what: 'lived', v: n ? n.v : 1 }); }
    ctx.err(`I don't know that fact: "${toks.map(show).join(' ')}"`, 'facts: touches, is near, is inside, is over, is left of / above, is in the middle, reaches X Y, passes 960, is black, is visible, moves (up), turns, grows, stops, appears, leaves, has lived 2 s, the ball\'s x is more than 900');
  }
  function cmpOp(rest) {
    const w = rest.map(W);
    if (w.includes('between')) return 'between';
    if (w.includes('passes') || w.includes('crosses')) return 'passes';
    if (w.some(x => ['more', 'bigger', 'larger', 'greater', 'over', 'above', 'higher', 'wider', 'taller'].includes(x)) || (w.includes('at') && w.includes('least'))) return 'gt';
    if (w.some(x => ['less', 'smaller', 'under', 'below', 'lower', 'narrower', 'shorter'].includes(x)) || (w.includes('at') && w.includes('most'))) return 'lt';
    return 'eq';
  }
  // facts joined by and / or (not inside "between 100 and 200")
  function condition(ctx, toks) {
    const parts = [[]], joins = [];
    toks.forEach((t, k) => { if (isWord(t, 'and', 'or') && !(toks[k - 2] && isWord(toks[k - 2], 'between'))) { joins.push(t.v); parts.push([]); } else parts.at(-1).push(t); });
    const facts = parts.map(p => fact(ctx, p));
    if (facts.length === 1) return facts[0];
    return joins.every(j => j === 'and') ? { all: facts } : joins.every(j => j === 'or') ? { any: facts } : ctx.err('mix of "and" and "or"', 'write two rules instead');
  }
  // who "it" and "the other" can be: one binding per member of a group that is the subject (or the other side)
  function bindings(c) {
    const leaves = (x) => x.all || x.any ? (x.all || x.any).flatMap(leaves) : x.not ? leaves(x.not) : [x];
    const L = leaves(c), subj = L.find(x => x.subj?.group && x.subj.q === 'any'), oth = L.find(x => x.other?.group && x.other.q === 'any');
    const its = subj ? subj.subj.group : [L.find(x => x.subj?.el)?.subj.el ?? null], others = oth ? oth.other.group : [L.find(x => x.other?.el)?.other.el ?? null];
    if (subj) for (const x of L) if (x.subj === subj.subj) x.subj = { it: true };
    if (oth) for (const x of L) if (x.other === oth.other) x.other = { other: true };
    const out = []; for (const it of its) for (const other of others) if (!(it && it === other)) out.push({ it, other });
    return out;
  }

  // ── a response, compiled at a slot ─────────────────────────────────────────────────────────────────────
  const TIMED = new Set(['move', 'change', 'glide', 'fade', 'bring', 'send', 'remove', 'reveal', 'slam', 'float', 'pulse', 'sway', 'bob', 'breathe', 'rock', 'turn', 'flip', 'caption', 'say', 'play', 'unveil']);
  function response(ctx, text, bind) {
    let r = text.trim().replace(/^then\s+/i, '').replace(/[.:]\s*$/, '');
    if (bind.it) r = r.replace(/\bits\b/gi, `the ${bind.it}'s`).replace(/\bit\b/gi, `the ${bind.it}`);
    if (bind.other) r = r.replace(/\bthe other\b/gi, `the ${bind.other}`);
    // plain forms for an object: show / hide it, make it a colour, "the badge pulses"
    r = r.replace(/^(show|reveal)\s+the\s+([\w-]+)(.*)$/i, (m, v, n, rest) => els(ctx)[n] ? `fade in the ${n}${rest.includes('over') ? rest : rest + ', over 0 s'}` : m);
    r = r.replace(/^hide\s+the\s+([\w-]+)(.*)$/i, (m, n, rest) => `fade out the ${n}${rest.includes('over') ? rest : rest + ', over 0 s'}`);
    r = r.replace(/^(make|turn|colour|color|paint)\s+the\s+([\w-]+)\s+(#[0-9a-fA-F]{3,6}|[a-z]+)(.*)$/i, (m, v, n, c, rest) => els(ctx)[n] && (c.startsWith('#') || ctx.reg.colors.get(c.toLowerCase()) || BASIC[c.toLowerCase()]) ? `change the ${n} to ${c}${rest.includes('over') ? rest : rest + ', over 0 s'}` : m);
    r = r.replace(/^the\s+([\w-]+)\s+(floats|pulses|sways|bobs|breathes|rocks)\b(.*)$/i, (m, n, v, rest) => `${LOOPS[v.toLowerCase()]} the ${n}${rest}`);
    // "…, after 0.3 s": the response waits that long after the moment
    let delay = 0; r = r.replace(/,?\s*after\s+([\d.]+)\s*(?:s|secs?|seconds?)\b/i, (m, n) => { delay = +n; return ''; });
    const slot = SLOT0 + (nSlots++) * SPAN, first = r.split(/\s+/)[0]?.toLowerCase();
    if (!TIMED.has(first)) ctx.err(`"${first}" can't happen at a moment`, 'a response is something that happens over time: move, fade, change, pulse, play, bring in, remove, reveal …');
    // the moment goes before any "over"/"for", which some verbs only read after "at"
    const at = slot + delay;
    if (!/\bat\s+[\d.]+\s*(s|sec|secs|seconds?)\b/i.test(r)) r = /\s(over|for)\s/i.test(r) ? r.replace(/\s*,?\s+(over|for)\s/i, (m, w) => `, at ${at} s, ${w} `) : r + `, at ${at} s`;
    const prev = { when: ctx.when, live: ctx.live }; ctx.when = at; ctx.live = true;
    const before = ctx._diag.length;
    try { ctx.run(r + '.', 'when'); } finally { ctx.when = prev.when; ctx.live = prev.live; }
    if (ctx._diag.length > before) ctx.err(ctx._diag.splice(before).map(d => d.msg).join('; '));
    return slot;
  }

  // ── bonds ──────────────────────────────────────────────────────────────────────────────────────────────
  const link = (ctx, target, l) => { const e = els(ctx)[target]; (e.links ||= []).push(l); };
  // "the y follows the x, 0.2 s behind" · "the y mirrors the x" · "the shadow's size follows the ball's y, times -0.001"
  function bondSentence(ctx, toks) {
    const a = subject(ctx, toks, 0); if (!a.s.el) ctx.err('a bond needs one object on each side');
    const v = W(toks[a.i]); const b = subject(ctx, toks, a.i + 1); if (!b.s.el) ctx.err('a bond needs one object on each side');
    const rest = toks.slice(b.i), lag = (() => { const k = rest.findIndex(t => isWord(t, 'behind', 'later', 'late')); return k > 0 && rest[k - 1]?.t === 'num' ? rest[k - 1].v : 0; })();
    let k = v === 'mirrors' ? -1 : 1; const times = nAfter(rest, ['times']); if (times) k *= times.v;
    if (rest.some(t => isWord(t, 'twice'))) k *= 2; if (rest.some(t => isWord(t, 'half'))) k *= .5; if (rest.some(t => isWord(t, 'other', 'opposite'))) k *= -1;
    const LP = { x: 'x', y: 'y', turn: 'turn', size: 'scale', opacity: 'alpha' };
    for (const pr of [a.prop, b.prop]) if (pr && !LP[pr]) ctx.err(`a bond can't use the ${pr} yet`, 'bonds use x, y, turn, size and opacity');
    const from = LP[b.prop], to = LP[a.prop];
    if (from || to) { link(ctx, a.s.el, { src: b.s.el, from: from || to, to: to || from, k, lag, line: ctx.line }); return; }
    for (const ax of ['x', 'y']) link(ctx, a.s.el, { src: b.s.el, from: ax, to: ax, k, lag, line: ctx.line });
  }
  // "when the x moves 2 px up, move the y 2 px down" · "when the x turns, turn the y the other way" · "when the x grows, the y shrinks"
  function bondFromWhen(ctx, c, respToks) {
    if (c.f !== 'chg' || !c.subj?.el || !['moves', 'turns', 'grows', 'shrinks'].includes(c.what)) return false;
    const r = dropArticles(respToks), w = r.map(W);
    if (w.some(x => ['at', 'over', 'for', 'fade', 'play', 'bring', 'remove'].includes(x))) return false;
    let verb, tgt;
    if (['move', 'turn', 'grow', 'shrink', 'rotate'].includes(w[0])) { verb = w[0]; tgt = r[1]?.v; }
    else if (r[1] && ['moves', 'turns', 'grows', 'shrinks', 'follows', 'mirrors'].includes(w[1])) { verb = w[1].replace(/s$/, ''); tgt = r[0].v; }
    else return false;
    if (!els(ctx)[tgt]) return false;
    const other = w.includes('other') || w.includes('opposite');
    if (c.what === 'moves') {
      if (!['move', 'follow', 'mirror'].includes(verb)) return false;
      const d2 = w.find(x => ['up', 'down', 'left', 'right'].includes(x)), d1 = c.dir;
      const n1 = c.by ?? 1, n2 = r.find(t => t.t === 'num')?.v ?? n1, ratio = n2 / n1 * (w.includes('twice') ? 2 : 1) * (w.includes('half') ? .5 : 1);
      const axis = (d) => d === 'up' || d === 'down' ? 'y' : d === 'left' || d === 'right' ? 'x' : null;
      const sign = (d) => d === 'up' || d === 'left' ? -1 : 1;
      const ax1 = axis(d1), ax2 = axis(d2) || ax1;
      if (ax1 && ax2) link(ctx, tgt, { src: c.subj.el, from: ax1, to: ax2, k: ratio * (d2 ? sign(d1) * sign(d2) : 1) * (other || verb === 'mirror' ? -1 : 1), line: ctx.line });
      else for (const ax of ['x', 'y']) link(ctx, tgt, { src: c.subj.el, from: ax, to: ax, k: ratio * (other || verb === 'mirror' ? -1 : 1), line: ctx.line });
      return true;
    }
    if (c.what === 'turns' && (verb === 'turn' || verb === 'rotate' || verb === 'follow')) { link(ctx, tgt, { src: c.subj.el, from: 'turn', to: 'turn', k: (other ? -1 : 1) * (w.includes('twice') ? 2 : 1) * (w.includes('half') ? .5 : 1), line: ctx.line }); return true; }
    if (c.what === 'grows' || c.what === 'shrinks') { if (!['grow', 'shrink'].includes(verb)) return false; const same = (c.what === 'grows') === (verb === 'grow'); link(ctx, tgt, { src: c.subj.el, from: 'scale', to: 'scale', k: same ? 1 : -1, line: ctx.line }); return true; }
    return false;
  }

  // ── the sentences ──────────────────────────────────────────────────────────────────────────────────────
  const STATIC = /^(?:the\s+video\b.*|[\d.]+\s*(?:s|secs?|seconds?)|after\s+[\d.]+\s*s.*|[\w\s-]+?\s+(?:arrives|lands|stops|settles|arrived|appears|appeared|enters|leaves|disappears|vanishes|gone))$/i;
  function rule(ctx, mode, toks, s, count = null) {
    if (!ctx.doc.video) ctx.err('events need a video', 'start with "Let there be a video called …, 1080 by 1080, 5 s long."');
    const ci = toks.findIndex(x => x.t === ','); if (ci < 0) ctx.err('when that happens, then what?', 'e.g. "when the ball touches the wall, play the tick."');
    let cond = toks.slice(0, ci), hold = null;
    // "has been … for 2 s": the fact must hold that long
    const hb = cond.findIndex((t, k) => isWord(t, 'has') && isWord(cond[k + 1], 'been'));
    if (hb >= 0) { const fi = cond.findIndex(t => isWord(t, 'for')); if (fi > 0 && cond[fi + 1]?.t === 'num') { hold = cond[fi + 1].v; cond = [...cond.slice(0, hb), { t: 'word', v: 'is' }, ...cond.slice(hb + 2, fi)]; } }
    if (isWord(cond.at(-1), 'still') || (isWord(cond.at(-2), 'on') && isWord(cond.at(-1), 'screen'))) {/* read by fact() */}
    const c = condition(ctx, cond);
    const text = s.text.replace(/\s+/g, ' ').trim();
    const respText = s.text.slice(s.text.indexOf(',') + 1);
    if (mode !== 'while' && mode !== 'until' && !count && !hold && bondFromWhen(ctx, c, toks.slice(ci + 1))) return;
    // a response that names "it" or "the other" is compiled once per binding; any other is compiled once and shared
    const per = /\b(it|its)\b|\bthe other\b/i.test(respText), B = bindings(c), shared = per ? null : response(ctx, respText, {});
    const binds = B.map(b => ({ ...b, slot: per ? response(ctx, respText, b) : shared }));
    (ctx.doc.rules ||= []).push({ mode, cond: c, binds, ...(count ? { count } : {}), ...(hold ? { hold } : {}), line: ctx.line, text });
  }
  const help = 'A rule: when something becomes true, something happens (docs/when.md). "when" fires once; "whenever" (or "every time") each time; "while" holds the response only while it is true; "until" keeps it going until then; "the third time …" counts. Facts: touches, is near (within N), is inside, is left of / above / below, is in the middle, reaches X Y, passes 960, is black, is visible, moves (up), turns, grows, shrinks, fades, stops, appears, leaves, has lived 2 s, has been … for 2 s, the ball\'s x is more than 900; joined with and / or / not. Subjects: an object, a group (any dot, every dot, none of the dots), it, the other, the video, an instrument ("the kick plays"). Bonds: "when the x moves 2 px up, move the y 2 px down", "the y follows the x, 0.2 s behind".';
  reg.verb({
    words: ['when', 'once', 'after'], help,
    examples: ['when the ball touches the wall, play the tick.', 'when the x is in the middle of the canvas, fade in the z.', 'when the x moves 2 px up, move the y 2 px down.', ...(old.examples || [])],
    run(ctx, toks, s) {
      const ci = toks.findIndex(x => x.t === ','), c = s.text.slice(s.text.search(/\s/) + 1, s.text.indexOf(',')).trim();
      if (ci > 0 && STATIC.test(c) && !/,\s*after\s+[\d.]+\s*s/i.test(s.text.slice(s.text.indexOf(',') + 1))) { const before = ctx._diag.length; try { return old.run(ctx, toks, s); } catch (e) { if (!e.hint && !/has not been moved|never leaves|don't know that moment/.test(e.message)) throw e; } ctx._diag.length = before; }
      rule(ctx, 'once', toks, s);
    },
  });
  reg.verb({ words: ['whenever'], help, examples: ['whenever any dot touches the edge, change it to #e94f37 over 0.2 s, then back.'], run: (ctx, toks, s) => rule(ctx, 'every', toks, s) });
  reg.verb({ words: ['every'], help: '"every time …": see "whenever".', examples: ['every time the kick plays, pulse the logo, by 0.04.'],
    run(ctx, toks, s) { if (!isWord(toks[0], 'time')) ctx.err('every what?', '"every time …"'); rule(ctx, 'every', toks.slice(1), { ...s, text: s.text }); } });
  reg.verb({ words: ['while'], help, examples: ['while the logo is in the middle, the title pulses.'], run: (ctx, toks, s) => rule(ctx, 'while', toks, s) });
  reg.verb({ words: ['until'], help, examples: ['until the video reaches 4 s, the badge sways.'], run: (ctx, toks, s) => rule(ctx, 'until', toks, s) });
  // "the third time …" and bonds: "the y follows the x"
  reg.verb({
    words: ['the'], help: '"the third time <fact>, <response>" counts; "the y follows the x (0.2 s behind)", "the y mirrors the x", "the shadow\'s size follows the ball\'s y" are bonds.',
    examples: ['the third time the ball touches the floor, remove it, shrinking.', 'the moon follows the planet, 0.5 s behind.'],
    run(ctx, toks, s) {
      if (ORD[W(toks[0])] && isWord(toks[1], 'time')) return rule(ctx, 'every', toks.slice(2), s, ORD[W(toks[0])]);
      if (toks.some(t => isWord(t, 'follows', 'mirrors'))) return bondSentence(ctx, [{ t: 'word', v: 'the' }, ...toks]);
      ctx.err(`I don't know what to do with "the ${W(toks[0]) || ''} …"`, 'start with a verb; or "the third time …", "the y follows the x"');
    },
  });
  reg.finish((ctx) => { if (ctx.doc.rules?.length) ctx.doc.ruleSpan = SPAN; });
}
