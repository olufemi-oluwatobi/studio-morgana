// Sound pack: tempo, instruments, notes, drum patterns, recorded clips, fades and ducking.
// Everything compiles to seconds in doc.sound; the web runtime (web/sound.js) plays it live and renders it for export.
// Once a tempo is set, every verb can use beats and bars as times: "bring in the coin at beat 9", "over 2 beats".
import { readMods, dropArticles, isWord, num } from '../core/phrases.js';

// instruments a sentence can name; the runtime knows how each one sounds
export const SYNTHS = ['piano', 'keys', 'pad', 'strings', 'pluck', 'bass', 'sub', 'lead', 'bell', 'marimba', 'organ', 'sine', 'triangle', 'square', 'sawtooth'];
export const DRUMS = ['kick', 'snare', 'hat', 'open-hat', 'clap', 'rim', 'tom', 'shaker', 'tick', 'pop', 'impact', 'whoosh', 'riser'];
const ALIAS = { 'electric-piano': 'keys', rhodes: 'keys', synth: 'lead', saw: 'sawtooth', 'hi-hat': 'hat', hihat: 'hat', 'hi-hats': 'hat', hats: 'hat',
  'open-hi-hat': 'open-hat', 'bass-drum': 'kick', 'kick-drum': 'kick', 'snare-drum': 'snare', click: 'tick', swoosh: 'whoosh', hit: 'impact', boom: 'impact', 'sub-bass': 'sub', bells: 'bell', string: 'strings' };
const ADJ = ['soft', 'hard', 'bright', 'dark', 'warm', 'short', 'long', 'wide'];
const BUSES = ['music', 'voice', 'sound', 'everything', 'all', 'audio'];

const NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
// "C4" → 60, "F#3" → 54, "Bb2" → 46
export function midiOf(s) {
  const m = String(s).trim().match(/^([a-gA-G])(#|b|♯|♭)?(-?\d)$/);
  if (!m) return null;
  return 12 * (+m[3] + 1) + NOTE[m[1].toLowerCase()] + (m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0);
}
const isPattern = (s) => /^[xXo.\-_|\s]+$/.test(s) && /[xXo]/.test(s);

export default function sound(reg) {
  const S = (ctx) => (ctx.doc.sound ||= { tempo: null, beatsPerBar: 4, offset: 0, instruments: {}, notes: [], clips: [], fades: [], duck: [], levels: {} });
  const beatLen = (ctx) => 60 / ctx.doc.sound.tempo;
  const secs = (ctx, t, what) => {
    if (t == null) return null;
    if (t.t !== 'num') ctx.err(`${what}: expected a time, got "${t.v ?? t.t}"`, 'e.g. "at 2 s" or, with a tempo, "at beat 9"');
    return t.v;
  };

  // ── beats and bars → seconds, for every verb ────────────────────────────────────────────────────────────
  const POINT = new Set(['at', 'from', 'to', 'until', 'till', 'on', 'after', 'before', 'by']);
  const SPAN = new Set(['over', 'for', 'every', 'each', 'lasting', 'held', 'long', 'after']);
  const isBeat = (t) => isWord(t, 'beat', 'beats'), isBar = (t) => isWord(t, 'bar', 'bars');
  reg.rewrite((ctx, toks) => {
    if (!toks.some(t => isBeat(t) || isBar(t))) return toks;
    const need = () => { if (!ctx.doc.sound?.tempo) ctx.err('beats and bars need a tempo', 'set it first: "set the tempo to 96 bpm."'); return ctx.doc.sound; };
    const len = (t) => { const s = need(); return isBar(t) ? 60 / s.tempo * s.beatsPerBar : 60 / s.tempo; };
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i], prev = out.at(-1), next = toks[i + 1];
      if (!(isBeat(t) || isBar(t))) { out.push(t); continue; }
      // a point: "at beat 9", "from bar 5" (beat 1 is the start)
      if (prev && prev.t === 'word' && POINT.has(prev.v) && next?.t === 'num' && !next.unit) {
        const s = need(); out.push({ t: 'num', v: round(s.offset + (next.v - 1) * len(t)), unit: 's' }); i++; continue;
      }
      // a length: "over 2 beats", "every 1 bar", "each 0.5 beat"
      if (prev?.t === 'num' && !prev.unit && (out.at(-2)?.t !== 'word' || SPAN.has(out.at(-2).v) || POINT.has(out.at(-2).v) || isWord(out.at(-2), 'and'))) {
        out.pop(); out.push({ t: 'num', v: round(prev.v * len(t)), unit: 's' }); continue;
      }
      // "every beat", "each bar", "half a beat", "a beat"
      if (isWord(prev, 'every', 'each')) { out.push({ t: 'num', v: round(len(t)), unit: 's' }); continue; }
      const lead = isWord(out.at(-2), 'half', 'quarter') ? out.at(-3) : out.at(-2);
      if (isWord(prev, 'a', 'an') && lead?.t === 'word' && SPAN.has(lead.v)) {
        out.pop(); const half = isWord(out.at(-1), 'half'), qtr = isWord(out.at(-1), 'quarter'); if (half || qtr) out.pop();
        out.push({ t: 'num', v: round(len(t) * (half ? .5 : qtr ? .25 : 1)), unit: 's' }); continue;
      }
      out.push(t);
    }
    return out;
  });

  // ── tempo and volume: through "set" ────────────────────────────────────────────────────────────────────
  const setTempo = (ctx, t) => {
    const n = t.find(x => x.t === 'num' && x.unit !== 's');
    if (!n || n.v < 20 || n.v > 300) ctx.err('what tempo?', 'e.g. "set the tempo to 96 bpm." (20 to 300)');
    const s = S(ctx); s.tempo = n.v;
    const per = t.findIndex(x => isWord(x, 'beats', 'beat')); if (per > 0 && t[per - 1].t === 'num' && t[per - 1] !== n) s.beatsPerBar = t[per - 1].v;
    const st = t.findIndex(x => isWord(x, 'starting', 'start', 'offset')); if (st >= 0) { const v = t.slice(st).find(x => x.t === 'num'); if (v) s.offset = v.v; }
  };
  const oldSet = reg.verbs.get('set');
  reg.verbList = reg.verbList.filter(v => v !== oldSet);
  reg.verb({
    words: ['set'],
    help: oldSet.help + ' For sound: "set the tempo to 96 bpm." (then times can be beats and bars) and "set the volume of the music to 0.8."',
    examples: [...(oldSet.examples || []), 'set the tempo to 96 bpm.', 'set the tempo to 120 bpm, 3 beats a bar, starting at 0.4 s.', 'set the volume of the music to 0.8.'],
    run(ctx, toks, s) {
      const t = dropArticles(toks);
      if (isWord(t[0], 'tempo', 'bpm')) return setTempo(ctx, t.slice(1));
      if (isWord(t[0], 'volume', 'level')) {
        const of = t.findIndex(x => isWord(x, 'of')), to = t.findIndex(x => isWord(x, 'to'));
        const target = of >= 0 ? t.slice(of + 1, to < 0 ? undefined : to).filter(x => x.t === 'word').map(x => x.v).join('-') : 'everything';
        const v = t.slice(to < 0 ? 0 : to).find(x => x.t === 'num');
        if (!v) ctx.err('set the volume to what?', 'e.g. "set the volume of the music to 0.8."');
        S(ctx).levels[busName(ctx, target)] = v.unit === 'pct' ? v.v / 100 : v.v; return;
      }
      return oldSet.run(ctx, toks, s);
    },
  });

  // ── instruments: through "make" ─────────────────────────────────────────────────────────────────────────
  const instrument = (ctx, name, words, mods = {}) => {
    const ws = words.map(w => ALIAS[w] || w);
    // the longest run of words that names an instrument: "soft electric piano" is keys, not piano
    let preset = null;
    for (let n = ws.length; n >= 1 && !preset; n--) for (let a = 0; a + n <= ws.length && !preset; a++) {
      const k = ws.slice(a, a + n).join('-'), p = ALIAS[k] || k; if (SYNTHS.includes(p) || DRUMS.includes(p)) preset = p; }
    if (!preset) ctx.err(`"${words.join(' ') || name}" is not an instrument`, ctx.suggest(words.at(-1) || name, [...SYNTHS, ...DRUMS]) || `instruments: ${[...SYNTHS, ...DRUMS].join(', ')}`);
    const n = (k) => mods[k] != null ? (mods[k].unit === 'pct' ? mods[k].v / 100 : num(mods[k])) : undefined;
    const I = { preset, drum: DRUMS.includes(preset), line: ctx.line };
    for (const a of ws.filter(w => ADJ.includes(w))) I[a] = true;
    for (const f of mods._flags || []) if (ADJ.includes(f)) I[f] = true;
    for (const k of ['volume', 'pan', 'reverb', 'octave', 'brightness', 'attack', 'release']) if (n(k) != null) I[k] = n(k);
    S(ctx).instruments[name] = I; return I;
  };
  const oldMake = reg.verbs.get('make');
  reg.verbList = reg.verbList.filter(v => v !== oldMake);
  reg.verb({
    words: ['make'],
    help: oldMake.help + ' An instrument: "make an instrument called keys from a soft piano, volume 0.8, reverb 0.3." Synths: ' + SYNTHS.join(', ') + '. Drums and effects: ' + DRUMS.join(', ') + '. Options: volume, pan (-1 to 1), reverb (0 to 1), octave, brightness, attack, release; soft, bright, dark, short, long.',
    examples: [...(oldMake.examples || []), 'make an instrument called keys from a soft piano, volume 0.8, reverb 0.3.', 'make an instrument called bass from a dark bass, octave -1.'],
    run(ctx, toks, s) {
      const t = dropArticles(toks);
      if (!isWord(t[0], 'instrument', 'instruments')) return oldMake.run(ctx, toks, s);
      const mods = readMods(t.slice(1));
      if (!mods.name) ctx.err('name the instrument', 'e.g. "make an instrument called keys from a piano."');
      const from = typeof mods.from === 'string' ? mods.from.split('-') : [];
      instrument(ctx, mods.name, from.length ? from : [mods.name], mods);
    },
  });
  // a drum or synth named in "play … on the kick" needs no "make": it is made with its defaults
  const inst = (ctx, name) => {
    const s = S(ctx);
    if (s.instruments[name]) return name;
    const p = ALIAS[name] || name;
    if (SYNTHS.includes(p) || DRUMS.includes(p)) { instrument(ctx, name, [p]); return name; }
    ctx.err(`no instrument "${name}"`, ctx.suggest(name, [...Object.keys(s.instruments), ...SYNTHS, ...DRUMS]) || 'make one: "make an instrument called keys from a piano."');
  };
  const busName = (ctx, w) => {
    if (BUSES.includes(w)) return w === 'all' || w === 'sound' || w === 'audio' ? 'everything' : w;
    const s = S(ctx); if (s.instruments[w] || s.clips.some(c => c.name === w)) return w;
    ctx.err(`"${w}" is not a sound`, 'the music, the voice, everything, or an instrument or clip by name');
  };

  // ── play ───────────────────────────────────────────────────────────────────────────────────────────────
  // play "C4 E4 G4" on the keys at bar 1, each 0.5 beat · play "x...x...x..x.x.." on the kick from bar 1 to bar 9
  // play the impact at 2 s · play the whoosh at 1.8 s, over 0.6 s · play @voice.mp3 as the voice at 0.5 s, volume 0.9
  reg.verb({
    words: ['play'],
    help: 'Play notes, a drum pattern, one hit or a recorded clip. Notes: play "C4 E4 G4 B4" on the keys at bar 1, each 0.5 beat (chords join with +: "C3+E3+G3"; - is a rest, ~ holds the last note). A pattern: play "x...x...x..x.x.." on the kick from bar 1 to bar 9 (x a hit, X a hard hit, o a soft one; 16 steps fill a bar). One hit: play the impact at 2 s. A clip: play @voice.mp3 as the voice at 0.5 s, volume 0.9.',
    examples: ['play "C4 E4 G4 B4" on the keys at bar 1, each 0.5 beat.', 'play "x...x...x..x.x.." on the kick from bar 1 to bar 9.', 'play the whoosh at 1.8 s, over 0.6 s.', 'play @voice.mp3 as the voice at 0.5 s.'],
    run(ctx, toks) {
      const s = S(ctx), t = dropArticles(toks);
      const after = (w) => { const k = t.findIndex(x => isWord(x, ...[].concat(w))); return k < 0 ? null : t[k + 1]; };
      const at = after(['at', 'from']), until = after(['to', 'until', 'till']), each = after('each'), held = after(['held', 'lasting']), over = after(['over', 'for']);
      const vol = after(['volume', 'level']), times = t.findIndex(x => isWord(x, 'times')), reps = times > 0 && t[times - 1].t === 'num' ? t[times - 1].v : null;
      const t0 = secs(ctx, at, 'play') ?? 0, t1 = secs(ctx, until, 'play'), v = vol ? (vol.unit === 'pct' ? vol.v / 100 : vol.v) : null;

      // a recorded clip
      if (t[0]?.t === 'asset') {
        const asset = ctx.asset(t[0].v), named = t.findIndex(x => isWord(x, 'called', 'named'));
        const role = t.some(x => isWord(x, 'voice', 'voiceover', 'narration', 'vo')) ? 'voice' : 'music';
        const name = named >= 0 && t[named + 1]?.t === 'word' ? t[named + 1].v : role === 'voice' && !s.clips.some(c => c.role === 'voice') ? 'voice' : t[0].v.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
        const trim = after(['skipping', 'trimmed', 'starting']);
        s.clips.push({ name, asset, t: t0, role, volume: v ?? 1, ...(t1 != null ? { until: t1 } : {}), ...(trim?.t === 'num' ? { skip: trim.v } : {}), line: ctx.line });
        return;
      }
      // what is played on what
      const on = t.findIndex(x => isWord(x, 'on', 'with'));
      const stop = (k) => k < 0 || t[k].t !== 'word' || ['at', 'from', 'to', 'each', 'held', 'over', 'for', 'volume', 'times'].includes(t[k].v);
      let k = on + 1, words = []; if (on >= 0) while (!stop(k)) words.push(t[k++].v);
      const what = t[0];
      let name;
      if (what?.t === 'str') name = inst(ctx, on >= 0 ? words.join('-') : (ctx.err('play it on what?', 'e.g. play "C4 E4 G4" on the keys.'), ''));
      else {   // one hit: "play the impact at 2 s", or a note: "play c4 on the bass"
        let j = 0, w = []; while (!stop(j) && !isWord(t[j], 'on', 'with')) w.push(t[j++].v);
        if (on >= 0 && midiOf(w.join(''))) name = inst(ctx, words.join('-'));
        else name = inst(ctx, w.join('-'));
        const I = s.instruments[name], m = midiOf(w.join('')), dur = secs(ctx, over ?? held, 'play') ?? (I.drum ? (['whoosh', 'riser'].includes(I.preset) ? 1 : .5) : 1);
        if (!I.drum && m == null && on < 0) ctx.err(`play which note on the ${name}?`, `e.g. play "C4 E4 G4" on the ${name}.`);
        const n = reps ?? 1, step = secs(ctx, each, 'play') ?? dur;
        for (let r = 0; r < n; r++) s.notes.push({ i: name, t: round(t0 + r * step), d: dur, p: I.drum ? null : m, v: 1, line: ctx.line });
        return;
      }
      const I = s.instruments[name], src = what.v;
      const pattern = isPattern(src);
      const cells = pattern ? src.replace(/[\s|]/g, '').split('') : src.trim().split(/\s+/);
      let step = secs(ctx, each, 'play');
      if (step == null && cells.length === 1) step = secs(ctx, held, 'play') ?? 1;   // one note or chord: its length
      if (step == null) {
        if (!s.tempo) ctx.err('how long is each step?', `set a tempo ("set the tempo to 96 bpm.") or say "each 0.25 s"`);
        step = pattern ? 60 / s.tempo * s.beatsPerBar / 16 : 60 / s.tempo;
      }
      const hold = secs(ctx, held, 'play');
      // one pass: [{t offset, d, pitches, v}]
      const pass = []; let last = null;
      cells.forEach((c, k) => {
        if (pattern) { if (/[xXo]/.test(c)) pass.push({ o: k * step, d: hold ?? step, ps: [null], v: c === 'X' ? 1 : c === 'o' ? .45 : .8 }); return; }
        if (/^~+$/.test(c)) { if (last) last.d += step * c.length; return; }
        if (/^[-._]+$/.test(c)) { last = null; return; }
        const tail = (c.match(/~+$/) || [''])[0]; c = c.slice(0, c.length - tail.length);
        const vel = c.endsWith('!') ? 1 : c.endsWith('?') ? .5 : .8, ps = c.replace(/[!?]$/, '').split('+').map(midiOf);
        if (ps.some(p => p == null)) ctx.err(`"${c}" is not a note`, 'notes are like C4, F#3 or Bb2; chords join with +, - is a rest, ~ holds');
        last = { o: k * step, d: (hold ?? step) + tail.length * step, ps, v: vel }; pass.push(last);
      });
      if (pattern && I && !I.drum) pass.forEach(n => { n.ps = [60]; });
      const span = cells.length * step, n = reps ?? (t1 != null ? Math.max(1, Math.ceil((t1 - t0) / span - 1e-6)) : 1);
      for (let r = 0; r < n; r++) for (const e of pass) {
        const at = round(t0 + r * span + e.o); if (t1 != null && at >= t1 - 1e-6) continue;
        for (const p of e.ps) s.notes.push({ i: name, t: at, d: round(e.d), p: I.drum ? null : p, v: e.v, line: ctx.line });
      }
    },
  });

  // ── fades and ducking ──────────────────────────────────────────────────────────────────────────────────
  const oldFade = reg.verbs.get('fade');
  reg.verbList = reg.verbList.filter(v => v !== oldFade);
  reg.verb({
    words: ['fade'],
    help: oldFade.help + ' Sound too: "fade the music out at 35 s, over 2 s." "fade in the music at 0 s, over 1 s." "fade the music down to 0.3 at 4 s."',
    examples: [...(oldFade.examples || []), 'fade the music out at 35 s, over 2 s.', 'fade the music down to 0.3 at 4 s, over 1 s.'],
    run(ctx, toks, s) {
      let t = dropArticles(toks); const lead = isWord(t[0], 'in', 'out', 'up', 'down') ? t[0].v : null; if (lead) t = t.slice(1);
      const w = t[0]?.t === 'word' ? t[0].v : null, snd = ctx.doc.sound;
      const isSound = w && (BUSES.includes(w) || snd?.instruments[w] || snd?.clips.some(c => c.name === w)) && !ctx.doc.elements?.[w];
      if (!isSound) return oldFade.run(ctx, toks, s);
      const dir = lead || t.slice(1).find(x => isWord(x, 'in', 'out', 'up', 'down'))?.v || 'out';
      const after = (ws) => { const k = t.findIndex(x => isWord(x, ...ws)); return k < 0 ? null : t[k + 1]; };
      const to = after(['to']), at = after(['at']), over = after(['over', 'for']);
      const level = to?.t === 'num' ? (to.unit === 'pct' ? to.v / 100 : to.v) : dir === 'out' || dir === 'down' ? 0 : 1;
      S(ctx).fades.push({ target: busName(ctx, w), t: secs(ctx, at, 'fade') ?? 0, d: secs(ctx, over, 'fade') ?? 1, to: level, ...(dir === 'in' ? { from: 0 } : {}), line: ctx.line });
    },
  });
  reg.verb({
    words: ['duck'],
    help: 'Lower one sound while another plays: "duck the music under the voice, by 0.7." (0.7 takes it down to 30%).',
    examples: ['duck the music under the voice.', 'duck the music under the voice, by 0.7.'],
    run(ctx, toks) {
      const t = dropArticles(toks), u = t.findIndex(x => isWord(x, 'under', 'below', 'for'));
      if (u < 1) ctx.err('duck what under what?', 'e.g. "duck the music under the voice."');
      const by = t.findIndex(x => isWord(x, 'by')), amt = by >= 0 && t[by + 1]?.t === 'num' ? (t[by + 1].unit === 'pct' ? t[by + 1].v / 100 : t[by + 1].v) : .65;
      const words = (a, b) => t.slice(a, b).filter(x => x.t === 'word').map(x => x.v).join('-');
      S(ctx).duck.push({ bus: busName(ctx, words(0, u)), under: words(u + 1, by < 0 ? undefined : by) || 'voice', amount: Math.max(0, Math.min(1, amt)), line: ctx.line });
    },
  });

  // a sound with nothing in it is dropped; notes past the end of the video are kept (the runtime stops at the end)
  reg.finish((ctx) => {
    const s = ctx.doc.sound; if (!s) return;
    if (!s.notes.length && !s.clips.length) { delete ctx.doc.sound; return; }
    s.notes.sort((a, b) => a.t - b.t);
    if (!ctx.doc.video) ctx.warn('sound plays only in a video', 'start with "create a video called …, 30 s long."');
  });
}
const round = (v) => Math.round(v * 10000) / 10000;
