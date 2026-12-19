// Parts that move: a shape or text inside an element moves, turns and swings over time, on its own.
// A stick figure is shapes in a sticker: the sticker travels, its legs swing round the hips, an arm turns to point.
//   swing the leg-l 28 degrees around its top, every 0.6 s, at 1 s, for 2 s.
//   swing the leg-r 28 degrees around its top, every 0.6 s, half a beat behind.
//   turn the arm-r 80 degrees around its top, at 2 s, over 0.4 s.        (english "turn"/"move" with a time, on a part)
//   move the head 6 px down, at 2 s, over 0.3 s.
// Stored on the timeline (doc.timeline.parts.<layer>), drawn by web/engine.js: each frame the part's mask is moved,
// then painted as usual, so fills, outlines and shadows all go with it.
import { isWord } from '../core/phrases.js';
import { readThings } from './english.js';
import { easeFrom } from './motion.js';
import { surfacePoint } from './layout.js';

const nums = (toks, word, n = 1) => { const i = toks.findIndex(t => isWord(t, word)); if (i < 0) return null; const v = []; for (let k = i + 1; k < toks.length && v.length < n && toks[k].t === 'num'; k++) v.push(toks[k].v); return v.length === n ? (n === 1 ? v[0] : v) : null; };

// the box a part takes up, in its element's pixels
export function boxOf(L) {
  if (L.box) return L.box;
  const P = (L.shapes || []).flatMap(s => s.pts || (s.at ? [s.at] : []));
  if (!P.length) return L.at ? [L.at[0], L.at[1], L.at[0], L.at[1]] : [0, 0, 0, 0];
  const xs = P.map(p => p[0]), ys = P.map(p => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

// "around 100 200" · "around its top" (bottom, left, right, centre, top left …) · nothing: its centre
export function pivotOf(ctx, toks, L) {
  const xy = nums(toks, 'around', 2); if (xy) return xy.map(Number);
  const [x0, y0, x1, y1] = boxOf(L), i = toks.findIndex(t => isWord(t, 'around', 'round', 'about'));
  const w = i < 0 ? [] : toks.slice(i + 1, i + 5).filter(t => t.t === 'word').map(t => t.v);
  const x = w.includes('left') ? x0 : w.includes('right') ? x1 : (x0 + x1) / 2, y = w.includes('top') ? y0 : w.includes('bottom') ? y1 : (y0 + y1) / 2;
  return [x, y];
}

export const partOf = (ctx, th) => {
  if (!th.L) return null;
  const tl = ctx.doc.timeline ||= {}; const P = (tl.parts ||= {});
  return P[th.name] ||= { moves: [], loops: [] };
};

export default function parts(reg) {
  // an element tipped back, as if lying on a table seen from the front: "tip the pitch back 55 degrees"
  reg.verb({
    words: ['tip'],
    help: 'Tips an element back, in perspective, so its top goes away from you: "tip the pitch back 55 degrees". With a time it tips over time: "tip the pitch back 30 degrees, at 2 s, over 1 s". Things standing on it stay upright.',
    examples: ['tip the pitch back 55 degrees.', 'tip the pitch back 35 degrees, at 4 s, over 1.2 s.'],
    run(ctx, toks) {
      const { things, i } = readThings(ctx, toks), rest = toks.slice(i);
      const a = rest.find(t => t.t === 'num' && t.unit !== 's' && t.unit !== 'ms')?.v; if (a == null) ctx.err('tip it how far?', 'e.g. "tip the pitch back 55 degrees"');
      const deg = rest.some(t => isWord(t, 'forward', 'forwards', 'towards')) ? -a : a;
      const at = nums(rest, 'at') ?? ctx.when, over = nums(rest, 'over') ?? ctx.over, words = rest.filter(t => t.t === 'word').map(t => t.v);
      for (const th of things) {
        if (!th.el) ctx.err(`"${th.name}" is not an element`, 'tip a card or a sticker');
        if (at != null || over != null) (th.el.moves ||= []).push({ t0: Number(at ?? 0), dur: Number(over ?? .8), tilt: Number(deg), ...(easeFrom(words) ? { ease: easeFrom(words) } : {}) });
        else th.el.tilt = Number(deg);
      }
    },
  });
  // swivelled in its own plane, before it is tipped: a camera going round the pitch is the pitch turning under it
  reg.verb({
    words: ['swivel'],
    help: 'Turns an element round in its own plane, under its tip, so a tipped pitch is seen from another side: "swivel the pitch 90 degrees", or over time "swivel the pitch 30 degrees, at 10 s, over 4 s". Things standing on it go round with it and stay upright.',
    examples: ['swivel the pitch 20 degrees.', 'swivel the pitch -35 degrees, at 12 s, over 5 s.'],
    run(ctx, toks) {
      const { things, i } = readThings(ctx, toks), rest = toks.slice(i);
      const a = rest.find(t => t.t === 'num' && t.unit !== 's' && t.unit !== 'ms')?.v; if (a == null) ctx.err('swivel it how far?', 'e.g. "swivel the pitch 30 degrees"');
      const at = nums(rest, 'at') ?? ctx.when, over = nums(rest, 'over') ?? ctx.over, words = rest.filter(t => t.t === 'word').map(t => t.v);
      for (const th of things) {
        if (!th.el) ctx.err(`"${th.name}" is not an element`, 'swivel a card or a sticker');
        if (at != null || over != null) (th.el.moves ||= []).push({ t0: Number(at ?? 0), dur: Number(over ?? .8), spin: Number(a), ...(easeFrom(words) ? { ease: easeFrom(words) } : {}) });
        else th.el.spin = Number(a);
      }
    },
  });
  // the camera keeps an element in the middle: "follow the ball with the camera, zoom 1.5, from 2 s, until 30 s"
  reg.verb({
    words: ['follow'],
    help: 'The camera keeps an element in the middle of the picture, smoothly: "follow the ball with the camera, zoom 1.5, from 2 s, until 30 s". It eases in and out of the follow.',
    examples: ['follow the ball with the camera, zoom 1.5, from 2 s, until 30 s.'],
    run(ctx, toks) {
      const { things, i } = readThings(ctx, toks), rest = toks.slice(i);
      if (!rest.some(t => isWord(t, 'camera'))) return reg.fallback?.(ctx, toks) ?? ctx.err('follow it with what?', 'e.g. "follow the ball with the camera, from 2 s"');
      const th = things[0]; if (!th?.el) ctx.err('follow which element?', 'e.g. "follow the ball with the camera"');
      const tl = ctx.doc.timeline ||= {}; const z = nums(rest, 'zoom');
      (tl.follow ||= []).push({ el: th.name, t0: Number(nums(rest, 'from') ?? nums(rest, 'at') ?? 0), ...(nums(rest, 'until') != null ? { t1: Number(nums(rest, 'until')) } : {}), ...(z != null ? { zoom: Number(z) } : {}) });
    },
  });
  // things that happen together: "At 9.5 s, over 1 s:" … "end." — every sentence inside starts at that time and takes that
  // long unless it says otherwise. Two players' runs, a pass and the camera, written as one moment.
  reg.verb({
    words: ['at', 'together'],
    help: 'A moment where several things happen at once: "At 9.5 s, over 1 s:" then the sentences, then "end." Each starts then and takes that long unless it says its own time.',
    examples: ['At 9.5 s, over 1 s:\n  move the ball to the y-rb, arcing 160.\n  move the y-rb to 840 900.\n  move the b-lw to 820 860.\nend.'],
    run(ctx, toks, s) {
      if (!s?.body) ctx.err('a moment holds sentences', 'end the line with ":", write what happens, then "end." e.g. "At 9 s, over 1 s:"');
      const all = [{ t: 'word', v: 'at' }, ...toks], t0 = nums(all, 'at'), over = nums(all, 'over');
      if (t0 == null) ctx.err('at what time?', 'e.g. "At 9.5 s, over 1 s:"');
      const prev = [ctx.when, ctx.over]; ctx.when = Number(t0); ctx.over = over != null ? Number(over) : null;
      try { ctx.run(s.body, 'moment'); } finally { [ctx.when, ctx.over] = prev; }
    },
  });
  // pinned to the screen: a score, a title, a logo stays put while the camera moves
  reg.verb({
    words: ['pin'],
    help: 'Pins an element to the screen, so the camera moving or zooming leaves it where it is: "pin the score to the screen".',
    examples: ['pin the score to the screen.'],
    run(ctx, toks) {
      const { things } = readThings(ctx, toks);
      for (const th of things) { if (!th.el) ctx.err(`"${th.name}" is not an element`, 'pin a card or a sticker'); th.el.pinned = true; }
    },
  });
  // an element standing on another: "stand the man1 on the pitch at 300 420" (a point of the pitch, in its own pixels)
  reg.verb({
    words: ['stand', 'lie', 'lay-flat'],
    help: 'Stands an element on another, at a point of it ("lie" lays it flat on it instead, tipped with it, its centre on the point): "stand the man1 on the pitch at 300 420". Its feet (bottom middle) are on the point; it stays upright and gets smaller further back when the other is tipped. Moving it ("move the man1 to 500 300 over 1 s") moves it across the other.',
    examples: ['stand the man1 on the pitch at the centre spot.', 'stand the y-cb1 on the pitch at a third from the left, 82% from the top.', 'lie the ring1 on the pitch at the y-cb1.', 'stand the goal-top on the pitch at the top of the six-top, fixed.'],
    run(ctx, toks, s) {
      const { things, i } = readThings(ctx, toks), rest = toks.slice(i);
      const k = rest.findIndex(t => isWord(t, 'on', 'onto')); let j = k + 1; while (isWord(rest[j], 'the')) j++;
      const base = rest[j]?.t === 'word' ? rest[j].v : null;
      if (k < 0 || !base || !ctx.doc.elements?.[base]) ctx.err('stand it on what?', 'e.g. "stand the man1 on the pitch at 300 420"');
      const ai = rest.findIndex(t => isWord(t, 'at')), sp = ai >= 0 ? surfacePoint(ctx, base, rest.slice(ai + 1)) : null;
      if (ai >= 0 && !sp) ctx.err(`at which point of the ${base}?`, `e.g. "at the centre of the ${base}", "at a third from the left, 80% from the top", "at the spot" (a part of it)`);
      const xy = sp?.pt;
      for (const th of things) {
        if (!th.el) ctx.err(`"${th.name}" is not an element`, 'stand a card or a sticker');
        if (th.name === base) ctx.err(`the ${base} can't stand on itself`);
        th.el.on = base; if (xy) th.el.at = xy.map(Number);
        if (/^\s*(lie|lay-flat)\b/i.test(s?.text || '')) th.el.lying = true; else delete th.el.lying;
        if (rest.some(t => isWord(t, 'fixed', 'square'))) th.el.fixed = true;   // fixed: an upright plane along the surface, turning with it (a goal frame), not facing us   // lying: flat on it, tipped with it, its centre on the point
      }
    },
  });

  reg.verb({
    words: ['swing', 'rock', 'wag'],
    help: 'A part swings back and forth round a point, again and again: "swing the leg-l 28 degrees around its top, every 0.6 s". "half a beat behind" (or "offset 0.3 s") puts it out of step with another; "at 1 s, for 2 s" says when; "while the man1 moves" swings only while that element travels (legs that run when it runs).',
    examples: ['swing the leg-l 28 degrees around its top, every 0.6 s.', 'swing the man1-leg-l 20 degrees around 35 78, every 0.46 s, while the man1 moves.', 'swing the leg-r 28 degrees around its top, every 0.6 s, half a beat behind.', 'swing the arm-l 20 degrees around 40 60, every 0.6 s, at 1 s, for 3 s.'],
    run(ctx, toks) {
      const { things, i } = readThings(ctx, toks), rest = toks.slice(i);
      if (!things.length) ctx.err('swing what?', 'e.g. "swing the leg-l 28 degrees around its top, every 0.6 s"');
      const amp = rest.find(t => t.t === 'num' && t.unit !== 's' && t.unit !== 'ms')?.v;
      if (amp == null) ctx.err('swing it how far?', 'e.g. "28 degrees"');
      const period = nums(rest, 'every') ?? .6, words = rest.filter(t => t.t === 'word').map(t => t.v);
      const half = words.includes('half') && words.includes('behind'), off = nums(rest, 'offset');
      const t0 = nums(rest, 'at') ?? ctx.when ?? 0, dur = nums(rest, 'for');
      const wi = rest.findIndex(t => isWord(t, 'while')); let wj = wi + 1; while (isWord(rest[wj], 'the')) wj++;
      const whileEl = wi >= 0 && rest[wj]?.t === 'word' ? ctx.resolve(rest[wj].v) : null;
      if (wi >= 0 && !ctx.doc.elements?.[whileEl]) ctx.err('swing it while what moves?', 'e.g. "…, while the man1 moves" (an element)');
      for (const th of things) {
        const pm = partOf(ctx, th); if (!pm) ctx.err(`"${th.name}" is not a part`, 'swing a shape or a text inside an element; to move a whole element, use "make it sway"');
        pm.loops.push({ kind: 'swing', amp: Number(amp), period: Number(period), t0: Number(t0), ...(dur != null ? { dur: Number(dur) } : {}), phase: half ? .5 : off != null ? Number(off) / Number(period) : 0, around: pivotOf(ctx, rest, th.L), ...(whileEl ? { while: whileEl } : {}) });
      }
      ctx.it = things.length > 1 ? things.map(x => x.name) : things[0].name;
    },
  });
}

// a timed turn or move of a part (called from "turn" and "move" when the thing is a part and a time is given)
export function partTurn(ctx, th, rest, deg) {
  const words = rest.filter(t => t.t === 'word').map(t => t.v);
  partOf(ctx, th).moves.push({ t0: Number(nums(rest, 'at') ?? ctx.when ?? 0), dur: Number(nums(rest, 'over') ?? ctx.over ?? .4), turn: Number(deg), around: pivotOf(ctx, rest, th.L), ...(easeFrom(words) ? { ease: easeFrom(words) } : {}) });
}
export function partMove(ctx, th, { t0, dur, ease, by }) {
  partOf(ctx, th).moves.push({ t0: Number(t0 ?? 0), dur: Number(dur ?? ctx.over ?? .4), by, ...(ease ? { ease } : {}) });
}
