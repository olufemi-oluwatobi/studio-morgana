// Godtongue sound runtime: plays a scene's sound (doc.sound, see packs/sound.js) with the Web Audio API.
// One builder serves both uses: a live AudioContext for the player, an OfflineAudioContext for export, so what
// you hear is what is exported. Times are seconds on the video's clock. Noise is seeded, so renders repeat exactly.
//   GTSound.decode(ac, sound)                       → Promise<{ clipName: AudioBuffer }>
//   GTSound.schedule(ac, sound, buffers, from, when) → { stop() }    (timeline second `from` plays at ac time `when`)
//   GTSound.render(sound, seconds, sampleRate)       → Promise<AudioBuffer>
//   GTSound.wav(audioBuffer)                         → ArrayBuffer (16-bit PCM)
(function () {
  // ── instruments ──────────────────────────────────────────────────────────────────────────────────────────
  // osc: [type, frequency ratio, gain, detune cents]; env: attack, decay, sustain (0-1), release; filter: lowpass Hz and how far it opens on each note
  const SYNTH = {
    piano:    { osc: [['triangle', 1, .55], ['sine', 1, .35], ['sine', 2, .18], ['sine', 3, .05]], env: [.004, 1.1, 0, .35], cut: 3200, open: 2.2 },
    keys:     { fm: [1, 1.6], osc: [['sine', 1, .7], ['sine', 2, .08]], env: [.006, 1.5, .18, .5], cut: 4200, open: .8 },
    pad:      { osc: [['sawtooth', 1, .32, -8], ['sawtooth', 1, .32, 8], ['triangle', .5, .3]], env: [.6, .6, .8, 1.6], cut: 1400, open: .3 },
    strings:  { osc: [['sawtooth', 1, .35, -6], ['sawtooth', 1, .35, 6]], env: [.28, .4, .85, .8], cut: 2600, open: .2 },
    pluck:    { osc: [['square', 1, .35], ['sawtooth', 1, .35]], env: [.002, .28, 0, .15], cut: 1800, open: 4 },
    bass:     { osc: [['sawtooth', 1, .5], ['sine', .5, .6]], env: [.005, .3, .65, .12], cut: 650, open: 2 },
    sub:      { osc: [['sine', 1, .9]], env: [.01, .1, 1, .12], cut: 400, open: 0 },
    lead:     { osc: [['sawtooth', 1, .45], ['square', 1, .25, 5]], env: [.01, .2, .8, .2], cut: 3200, open: 1 },
    bell:     { fm: [3.5, 5], osc: [['sine', 1, .6]], env: [.002, 2.2, 0, 1.2], cut: 9000, open: 0 },
    marimba:  { osc: [['sine', 1, .7], ['sine', 4, .1]], env: [.002, .45, 0, .2], cut: 5000, open: 0 },
    organ:    { osc: [['sine', 1, .45], ['sine', 2, .25], ['sine', 3, .15], ['sine', 4, .08]], env: [.01, .1, 1, .08], cut: 6000, open: 0 },
    sine:     { osc: [['sine', 1, .8]], env: [.01, .1, .8, .1], cut: 12000, open: 0 },
    triangle: { osc: [['triangle', 1, .8]], env: [.01, .1, .8, .1], cut: 12000, open: 0 },
    square:   { osc: [['square', 1, .45]], env: [.01, .1, .8, .1], cut: 6000, open: 0 },
    sawtooth: { osc: [['sawtooth', 1, .45]], env: [.01, .1, .8, .1], cut: 6000, open: 0 },
  };
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // seeded noise, one buffer per context
  const rng = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const noises = new WeakMap();
  function noise(ac) {
    if (noises.has(ac)) return noises.get(ac);
    const n = ac.sampleRate * 2, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0), r = rng(7);
    for (let i = 0; i < n; i++) d[i] = r() * 2 - 1;
    noises.set(ac, b); return b;
  }
  function impulse(ac, secs) {
    const n = Math.floor(ac.sampleRate * secs), b = ac.createBuffer(2, n, ac.sampleRate), r = rng(11);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (r() * 2 - 1) * Math.pow(1 - i / n, 3.2); }
    return b;
  }

  // an envelope on a gain: up to peak in a, down toward peak*s with time constant d/3, released at `off` over r
  function env(g, t, off, [a, d, s, r], peak) {
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(peak, t + a);
    g.setTargetAtTime(peak * s, t + a, Math.max(.001, d / 3));
    const tr = Math.max(off, t + a), held = peak * s + (peak - peak * s) * Math.exp(-(tr - t - a) / Math.max(.001, d / 3));
    g.setValueAtTime(held, tr);
    g.setTargetAtTime(0, tr, Math.max(.001, r / 4));
    return tr + r * 1.6;   // when it is silent
  }

  function synth(ac, I, n, t, out) {
    const P = SYNTH[I.preset] || SYNTH.sine;
    const e = [P.env[0] * (I.soft ? 2.5 : 1), P.env[1], P.env[2], P.env[3] * (I.long ? 2.5 : I.short ? .4 : 1)];
    if (I.attack != null) e[0] = I.attack; if (I.release != null) e[3] = I.release;
    const peak = .22 * n.v * (I.soft ? .7 : I.hard ? 1.25 : 1);
    const f = hz(n.p + 12 * (I.octave || 0));
    const vca = ac.createGain(), lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = .7;
    const bright = (I.brightness ?? 1) * (I.bright ? 1.8 : I.dark ? .45 : I.warm ? .7 : 1);
    const cut = Math.min(18000, P.cut * bright);
    lp.frequency.setValueAtTime(Math.min(18000, cut * (1 + P.open)), t);
    lp.frequency.setTargetAtTime(cut, t + e[0], Math.max(.02, e[1] / 2.5));
    const end = env(vca.gain, t, t + n.d, e, peak);
    lp.connect(vca).connect(out);
    const oscs = [];
    for (const [type, ratio, g, det] of P.osc) {
      const o = ac.createOscillator(), og = ac.createGain();
      o.type = type; o.frequency.value = f * ratio; if (det) o.detune.value = det; og.gain.value = g;
      o.connect(og).connect(lp); oscs.push(o);
    }
    if (P.fm) {   // a modulator on the first oscillator: bells and electric piano
      const m = ac.createOscillator(), mg = ac.createGain(), [ratio, index] = P.fm;
      m.frequency.value = f * ratio;
      mg.gain.setValueAtTime(f * index, t); mg.gain.setTargetAtTime(f * index * .1, t, Math.max(.05, e[1] / 3));
      m.connect(mg).connect(oscs[0].frequency); oscs.push(m);
    }
    for (const o of oscs) { o.start(t); o.stop(end); }
    return oscs;
  }

  // drums and effects: made from sine sweeps and filtered noise
  function drum(ac, I, n, t, out) {
    const v = n.v * (I.soft ? .7 : I.hard ? 1.25 : 1), srcs = [];
    const tone = (f0, f1, sweep, dec, g, type = 'sine') => {
      const o = ac.createOscillator(), a = ac.createGain(); o.type = type;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + sweep);
      a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g * v, t + .002); a.gain.setTargetAtTime(0, t + .002, dec / 4);
      o.connect(a).connect(out); o.start(t); o.stop(t + dec * 1.6 + .05); srcs.push(o);
    };
    const hiss = (type, f, q, dec, g, at = t, len = dec * 1.6 + .05, sweepTo = null, attack = .001) => {
      const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), a = ac.createGain();
      s.buffer = noise(ac); s.loop = true; fl.type = type; fl.frequency.setValueAtTime(f, at); fl.Q.value = q;
      if (sweepTo) fl.frequency.exponentialRampToValueAtTime(sweepTo, at + len * .85);
      a.gain.setValueAtTime(0, at); a.gain.linearRampToValueAtTime(g * v, at + attack);
      if (dec) a.gain.setTargetAtTime(0, at + attack, dec / 4);
      s.connect(fl).connect(a).connect(out);
      s.start(at, (at * 7.31) % 1.5); s.stop(at + len); srcs.push(s); return a;
    };
    const d = Math.max(.05, n.d);
    switch (I.preset) {
      case 'kick': tone(150, 42, .12, .45, .9); hiss('highpass', 3000, .7, .015, .12); break;
      case 'snare': tone(190, 150, .05, .14, .35, 'triangle'); hiss('bandpass', 1900, .8, .2, .55); break;
      case 'hat': hiss('highpass', 7500, .8, .05, .28); break;
      case 'open-hat': hiss('highpass', 7000, .8, .32, .26); break;
      case 'clap': for (const k of [0, .011, .023]) hiss('bandpass', 1300, 1.4, k < .02 ? .012 : .18, .55, t + k); break;
      case 'rim': tone(1700, 1600, .01, .03, .3, 'square'); tone(420, 400, .01, .05, .2); break;
      case 'tom': tone(n.p ? hz(n.p) : 180, (n.p ? hz(n.p) : 180) * .6, .2, .4, .7); break;
      case 'shaker': hiss('highpass', 5500, .6, .07, .22, t, .12, null, .02); break;
      case 'tick': tone(2600, 2400, .005, .02, .25); break;
      case 'pop': tone(380, 1100, .06, .07, .5); break;
      case 'impact': tone(70, 32, .9, 1.6, 1); hiss('lowpass', 900, .5, .9, .5); hiss('highpass', 2500, .5, .12, .18); break;
      case 'whoosh': { const a = hiss('bandpass', 300, 1.3, 0, .5, t, d, 4200, d * .7); a.gain.setTargetAtTime(0, t + d * .7, d * .1); break; }
      case 'riser': { const a = hiss('highpass', 400, .9, 0, .2, t, d, 9000, d * .95); a.gain.setTargetAtTime(0, t + d * .97, .02);
        const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(880, t + d);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.06 * v, t + d * .95); g.gain.linearRampToValueAtTime(0, t + d);
        o.connect(g).connect(out); o.start(t); o.stop(t + d + .02); srcs.push(o); break; }
    }
    return srcs;
  }

  // ── a level over time: fades, as points on a line ──────────────────────────────────────────────────────
  // the level at time t: starts at base (or silent, when the first fade is a fade in), then follows each fade in turn
  function levelAt(fs, base, t) {
    let v = fs[0]?.from != null ? fs[0].from * base : base;
    for (const f of fs) {
      if (t < f.t) break;
      const a = f.from != null ? f.from * base : v, k = Math.min(1, (t - f.t) / Math.max(.001, f.d));
      v = a + (f.to * base - a) * k;
    }
    return v;
  }
  function automate(param, fades, base, from, at) {
    const fs = fades.slice().sort((a, b) => a.t - b.t);
    param.setValueAtTime(levelAt(fs, base, from), at(from));
    for (const f of fs) {
      if (f.t + f.d <= from) continue;
      if (f.t >= from) param.setValueAtTime(f.from != null ? f.from * base : levelAt(fs, base, f.t - 1e-6), at(f.t));
      param.linearRampToValueAtTime(f.to * base, at(f.t + f.d));
    }
  }

  async function decode(ac, S) {
    const out = {};
    await Promise.all((S.clips || []).map(async (c) => {
      const b64 = c.src.slice(c.src.indexOf(',') + 1), bin = atob(b64), u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      out[c.name] = await ac.decodeAudioData(u.buffer);
    }));
    return out;
  }

  function schedule(ac, S, bufs, from = 0, when = ac.currentTime) {
    const at = (t) => when + (t - from), lv = S.levels || {}, srcs = [];
    // master: a soft clipper keeps a busy mix under full scale. No compressor: Web Audio's compressor delays
    // its output by a few milliseconds, and sound must land on the frame it was written for.
    const master = ac.createGain(), clip = ac.createWaveShaper(), curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) { const x = i / 1024 - 1; curve[i] = Math.abs(x) < .6 ? x : Math.sign(x) * (.6 + .38 * Math.tanh((Math.abs(x) - .6) / .38)); }
    clip.curve = curve; master.gain.value = .8;
    master.connect(clip).connect(ac.destination);
    const rev = ac.createConvolver(); rev.buffer = impulse(ac, 2.4); const revOut = ac.createGain(); revOut.gain.value = .8; rev.connect(revOut).connect(master);
    const fadesOf = (name) => (S.fades || []).filter(f => f.target === name);
    // a bus: input → duck → fade → out
    const bus = (name, dest, base = 1) => {
      const input = ac.createGain(), duck = ac.createGain(), fade = ac.createGain();
      input.connect(duck).connect(fade).connect(dest);
      automate(fade.gain, fadesOf(name), lv[name] ?? base, from, at);
      return { input, duck };
    };
    const all = bus('everything', master);
    const B = { music: bus('music', all.input), voice: bus('voice', all.input) };
    // instruments
    const I = {};
    for (const [name, ins] of Object.entries(S.instruments || {})) {
      const b = bus(name, B.music.input, ins.volume ?? 1), pan = ac.createStereoPanner(); pan.pan.value = ins.pan || 0;
      b.input.disconnect(); b.input.connect(pan).connect(b.duck);
      if (ins.reverb) { const send = ac.createGain(); send.gain.value = ins.reverb; pan.connect(send).connect(rev); }
      I[name] = { ...ins, out: b.input };
    }
    for (const n of S.notes || []) {
      if (n.t < from - .001) continue;
      const ins = I[n.i]; if (!ins) continue;
      srcs.push(...(ins.drum ? drum(ac, ins, n, at(n.t), ins.out) : synth(ac, ins, n, at(n.t), ins.out)));
    }
    // clips: each on its own bus (so it can be faded by name), then the voice or music bus
    const spans = { voice: [], music: [] };
    for (const c of S.clips || []) {
      const buf = bufs[c.name]; if (!buf) continue;
      const skip = c.skip || 0, len = Math.min(buf.duration - skip, c.until != null ? c.until - c.t : Infinity);
      if (len <= 0) continue;
      spans[c.role].push([c.t, c.t + len]);
      if (c.t + len <= from) continue;
      const b = bus(c.name, B[c.role].input, c.volume ?? 1), s = ac.createBufferSource(); s.buffer = buf; s.connect(b.input);
      const into = Math.max(0, from - c.t);
      s.start(at(c.t + into), skip + into, len - into); srcs.push(s);
    }
    // ducking: the bus dips while the other sounds
    for (const d of S.duck || []) {
      const target = B[d.bus]?.duck || null; if (!target) continue;
      const under = d.under === 'voice' || d.under === 'music' ? spans[d.under] : (S.clips || []).filter(c => c.name === d.under).map(c => [c.t, c.t + (bufs[c.name]?.duration || 0) - (c.skip || 0)]);
      const low = 1 - d.amount, g = target.gain;
      g.setValueAtTime(under.some(([a, b]) => from >= a && from < b) ? low : 1, at(from));
      for (const [a, b] of under) { if (b <= from) continue;
        if (a > from) g.setTargetAtTime(low, at(a - .12), .06);
        g.setTargetAtTime(1, at(b), .25); }
    }
    return { stop() { for (const s of srcs) { try { s.stop(); } catch { /* not started */ } } try { master.disconnect(); } catch { /* gone */ } } };
  }

  async function render(S, seconds, sampleRate = 48000) {
    const ac = new OfflineAudioContext(2, Math.max(1, Math.ceil(seconds * sampleRate)), sampleRate);
    const bufs = await decode(ac, S);
    schedule(ac, S, bufs, 0, 0);
    return ac.startRendering();
  }

  function wav(buf) {
    const ch = buf.numberOfChannels, n = buf.length, sr = buf.sampleRate, out = new ArrayBuffer(44 + n * ch * 2), v = new DataView(out);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
    v.setUint16(22, ch, true); v.setUint32(24, sr, true); v.setUint32(28, sr * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * ch * 2, true);
    const data = []; for (let c = 0; c < ch; c++) data.push(buf.getChannelData(c));
    let o = 44; for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const s = Math.max(-1, Math.min(1, data[c][i])); v.setInt16(o, s < 0 ? s * 32768 : s * 32767, true); o += 2; }
    return out;
  }

  (typeof window !== 'undefined' ? window : globalThis).GTSound = { decode, schedule, render, wav, SYNTH };
})();
