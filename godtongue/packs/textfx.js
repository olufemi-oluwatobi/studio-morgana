// Text effects (docs/text.md): letters with depth, marker highlights, and letters that move on their own.
//   Make the title extruded, 14 deep, in #5a1a10.          block letters, going back down and to the right (angled 45)
//   Give the title a long shadow, 90 long, in #1c1b1a.     the same, fading out
//   Make the title highlighted in #ffe066.                 a marker stroke behind the words
//   Reveal the title letter by letter, rising, at 1 s, over 1 s.    also dropping, sliding, popping; word by word
//   Make the title wave, 10 high.                          every letter bobs, one after another, all the time
// They work on any text or shape; the moving ones on things drawn on an object in a video.
import { readArea, isWord } from '../core/phrases.js';

const colourIn = (ctx, toks) => toks.find(x => x.t === 'color')?.v || toks.filter(x => x.t === 'word').map(x => ctx.reg.colors.get(x.v)).find(Boolean);
const numBefore = (toks, ...ws) => { const k = toks.findIndex((x, i) => x.t === 'num' && isWord(toks[i + 1], ...ws)); return k >= 0 ? toks[k].v : null; };
const areaUpTo = (ctx, toks, stop) => { let k = toks.findIndex((x, j) => j > 0 && (x.t === ',' || stop(x))); if (k < 0) k = toks.length; return { area: readArea(ctx, toks.slice(0, k), 0).area, rest: toks.slice(k) }; };

export default function textfx(reg) {
  reg.verb({
    words: ['extrude'],
    help: 'Gives a thing depth, like block letters: "extrude the title 14 deep, in #5a1a10" (angled 45: down and to the right). "a long shadow" fades out instead: "extrude the title 90 long, fading, in #1c1b1a".',
    examples: ['extrude the title 14 deep, in #5a1a10.', 'extrude the title 90 long, fading, in #1c1b1a.'],
    run(ctx, toks) {
      const { area, rest } = areaUpTo(ctx, toks, (x) => x.t === 'num');
      const ang = rest.findIndex(x => isWord(x, 'angled', 'turned'));
      const fade = rest.some(x => isWord(x, 'fading', 'faded', 'long'));
      ctx.addStep({ op: 'extrude', area, params: { depth: numBefore(rest, 'deep', 'long') ?? (fade ? 80 : 12), ...(ang >= 0 && rest[ang + 1]?.t === 'num' ? { angle: rest[ang + 1].v } : {}), ...(fade ? { fade: true } : {}), color: colourIn(ctx, rest) || (fade ? '#000000' : '#3a2a20') } });
    },
  });
  reg.verb({
    words: ['highlight'],
    help: 'A marker stroke behind words: "highlight the title in #ffe066". "60%" for how strong.',
    examples: ['highlight the title in #ffe066.'],
    run(ctx, toks) {
      const { area, rest } = areaUpTo(ctx, toks, (x) => isWord(x, 'in', 'with'));
      const pct = rest.find(x => x.t === 'num' && x.unit === 'pct');
      ctx.addStep({ op: 'highlight', area, params: { color: colourIn(ctx, rest) || '#ffe066', ...(pct ? { opacity: pct.v / 100 } : {}) } });
    },
  });

  // the same with make and give: "Make the title extruded", "Give the title a long shadow", "Make the title highlighted"
  const W = (words, slot, help, example, apply) => reg.word({ words, kind: 'effect', help, example, slot, apply });
  const rest = (a) => [...a.lead, ...a.rest].map(t => t.v ?? '').filter(Boolean).join(' ');
  W(['extruded', '3d', 'block letters'], 'extrude', 'Depth like block letters: "14 deep", "in #5a1a10", "angled 30".', 'Make the title extruded, 14 deep, in #5a1a10.',
    (ctx, a) => a.slot('extrude', { verb: 'extrude', head: rest(a), mods: a.mods.map(m => m.map(t => t.v ?? '').join(' ')) }));
  W(['long shadow'], 'longshadow', 'A long shadow that fades out: "90 long", "in #1c1b1a", "angled 30".', 'Give the title a long shadow, 90 long.',
    (ctx, a) => a.slot('longshadow', { verb: 'extrude', head: [rest(a), 'fading'].filter(Boolean).join(' '), mods: a.mods.map(m => m.map(t => t.v ?? '').join(' ')) }));
  W(['highlighted', 'marked'], 'highlight', 'A marker stroke behind the words: "in #ffe066".', 'Make the title highlighted in #ffe066.',
    (ctx, a) => a.slot('highlight', { verb: 'highlight', head: rest(a), mods: a.mods.map(m => m.map(t => t.v ?? '').join(' ')) }));
  // "Make the title wave, 10 high": every letter bobs, one after another, for the whole video
  reg.word({ words: ['wave', 'waving', 'wavy'], kind: 'motion', help: 'Every letter bobs, one after another, all the time: "10 high", "fast" or "slow".', example: 'Make the title wave, 10 high.',
    apply(ctx, a) {
      if (!ctx.doc.video) ctx.err('only a video can wave');
      const all = [...a.lead, ...a.rest, ...a.mods.flat()], hi = numBefore(all, 'high', 'tall'), ws = all.filter(x => x.t === 'word').map(x => x.v);
      const tl = (ctx.doc.timeline ||= { reveals: {} }); tl.reveals ||= {};
      for (const th of a.things) { if (th.el || !ctx.doc.layers[th.name]) ctx.err(`"${th.name}" is not something drawn on an object`, 'waving works on text or shapes drawn on a card');
        tl.reveals[th.name] = { t0: 0, dur: ctx.doc.video.seconds, from: 'left', by: ws.includes('word') ? 'word' : 'letter', style: 'wave', ...(hi != null ? { amp: hi } : {}), speed: ws.includes('fast') ? 1.4 : ws.includes('slow') ? .45 : .8 }; }
    } });
}
