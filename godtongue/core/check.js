// Checking a piece without looking at it (gt check; docs/check.md). The compiled document is walked through time:
// at every moment, the words on screen (where they sit on the frame, after moves and the camera; their colour and what
// is under them) are measured against rules a viewer would notice. Each finding names its line.
//   errors   text cut off by the frame or lost off it, words over words, words that cannot be read against what is under them
//   warnings text too small to read on a phone, things that start after their shot has ended, a shot with nothing in it
//   hints    text outside the safe area, too many words on screen at once, long stretches where nothing changes
// The camera, shots, moves, entrances, exits, reveals and animators are followed; turns, effects and textures are not.
const r1 = (v) => Math.round(v * 10) / 10;
const hex = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255) : null; };
const lum = (c) => { const f = (v) => v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); const [r, g, b] = c.map(f); return .2126 * r + .7152 * g + .0722 * b; };
export const contrast = (a, b) => { const L1 = lum(a), L2 = lum(b); return (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05); };
const mixAll = (cs) => cs.reduce((s, c) => s.map((v, i) => v + c[i] / cs.length), [0, 0, 0]);
const toHex = (c) => '#' + c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');

export function check(doc, { safe = null } = {}) {
  const out = [], seen = new Set(), say = (level, line, msg, key = msg) => { if (seen.has(key)) return; seen.add(key); out.push({ level, line: line ?? 0, msg }); };
  const [W, H] = doc.card.grid, video = doc.video, T = video?.seconds || 0, shots = doc.shots || [], tl = doc.timeline || {};
  const portrait = H > W, SAFE = safe || (portrait ? [72, 140, W - 72, H - 220] : [W * .05, H * .067, W * .95, H * .915]);
  const els = doc.elements || {}, stage = doc.kind === 'stage' && video;
  // a material → its colour (a gradient: the mean of its stops)
  const colourOf = (st) => { const g = st.params?.gradient; if (g?.stops?.length) return mixAll(g.stops.map(hex).filter(Boolean)); return hex(doc.materials[st.material]?.hex); };
  // which element each layer is drawn on, and its last fill
  const owner = {}, fill = {}, order = {};
  for (const [side, S] of Object.entries(doc.sides || {})) S.steps.forEach((st, k) => { for (const tm of st.area?.terms || []) { owner[tm.ref] ??= side; order[`${side}:${tm.ref}`] ??= k; if (st.op === 'enamel' || st.op === 'paint') { const c = colourOf(st); if (c) fill[`${side}:${tm.ref}`] = { c, line: st.line, k }; } } });

  // ── time: when each element is on screen, and where
  const shotWin = (e) => e.shot != null && shots[e.shot] ? [shots[e.shot].t0, shots[e.shot].t0 + shots[e.shot].dur] : [0, T || 1e9];
  const posAt = (e, t) => { let [x, y] = e.at, sc = e.scale || 1;
    for (const m of (e.moves || []).slice().sort((a, b) => a.t0 - b.t0)) { if (t <= m.t0) break; const k = Math.min(1, (t - m.t0) / (m.dur || .6)); if (m.to) { x += (m.to[0] - x) * k; y += (m.to[1] - y) * k; } if (m.scale != null) sc += (m.scale - sc) * k; }
    return { x, y, sc }; };
  const moving = (e, t) => (e.moves || []).some(m => t > m.t0 - .01 && t < m.t0 + (m.dur || .6) + .01) || (e.enter && t < e.enter.t0 + (e.enter.dur || .7));
  const shown = (e, t) => { const [a, b] = shotWin(e); if (t < a || t >= b - 1e-6) return false; if (e.enter && t < e.enter.t0) return false; if (e.exit && t >= e.exit.t0) return false; return true; };
  const shotAt = (t) => { let k = -1; shots.forEach((s, i) => { if (t >= s.t0) k = i; }); return k; };
  // the camera, per shot, as the engine moves it (eases taken as straight lines; checks look at settled moments)
  const camAt = (t) => { const c = { x: W / 2, y: H / 2, z: 1 }; const k = shotAt(t), keys = (tl.camera || []).filter(q => k < 0 || shotAt(q.t0 + 1e-6) === k).sort((a, b) => a.t0 - b.t0);
    for (const q of keys) { if (t <= q.t0) break; const e = Math.min(1, (t - q.t0) / (q.dur || .6)); if (q.to) { c.x += (q.to[0] - c.x) * e; c.y += (q.to[1] - c.y) * e; } if (q.zoom != null) c.z += (q.zoom - c.z) * e; }
    return c; };
  // a text layer is settled at t: its own reveal and "in" animators are done, no "out" animator has begun
  const anims = (n) => [...(tl.animators?.[n] || []), ...(doc.layers[n]?.kind === 'picked' ? tl.animators?.[doc.layers[n].from] || [] : [])];
  const endOf = (a) => a.t0 + (a.over ?? (a.gap ?? .04) * 20 + (a.unit ?? .5));
  const settled = (n, t) => { const rv = tl.reveals?.[n]; if (rv && rv.style !== 'wave' && t < rv.t0 + rv.dur) return false;
    for (const a of anims(n)) { if (a.dir === 'in' && t < endOf(a)) return false; if (a.dir === 'out' && t >= a.t0 && a.props?.opacity === 0) return false; } return true; };
  const gone = (n, t) => anims(n).some(a => a.dir === 'out' && t >= endOf(a) && a.props?.opacity === 0);

  // the words on screen at t: [name, screen box, size on screen, colour, element]
  const texts = Object.entries(doc.layers).filter(([, L]) => L.kind === 'text' || L.kind === 'picked');
  const onScreen = (t) => {
    const cam = camAt(t), list = [];
    for (const [n, L] of texts) {
      const side = owner[n]; if (!side) continue; const e = stage ? els[side] : null;
      if (stage && (!e || !shown(e, t) || moving(e, t))) continue;
      if (!settled(n, t) || gone(n, t)) continue;
      const b = L.box; if (!b) continue;
      let box = b, sz = L.size || (doc.layers[L.from]?.size) || 40;
      if (e) { const p = posAt(e, t), [w, h] = e.size; box = [p.x - w * p.sc / 2 + b[0] * p.sc, p.y - h * p.sc / 2 + b[1] * p.sc, p.x - w * p.sc / 2 + b[2] * p.sc, p.y - h * p.sc / 2 + b[3] * p.sc]; sz *= p.sc; }
      if (video) { box = [(box[0] - cam.x) * cam.z + W / 2, (box[1] - cam.y) * cam.z + H / 2, (box[2] - cam.x) * cam.z + W / 2, (box[3] - cam.y) * cam.z + H / 2]; sz *= cam.z; }
      list.push({ n, L, box, sz, e, side, line: L.line });
    }
    return list;
  };
  // what colour is under a point, in an element and below it: its own layers painted before the text, its body, the elements under it, the background
  const bg = hex(doc.stage?.background || doc.card?.bench || doc.canvas?.background) || [1, 1, 1];
  // the area a layer covers: text's box, or a filled closed shape's box (a line or a curve covers nothing)
  const shapeBox = (L) => { if (L.kind === 'text') return null; if (L.box) return L.box; if (L.shapes?.length && L.shapes.every(sh => sh.closed !== false && sh.paint !== 'stroke')) { const p = L.shapes.flatMap(s => s.pts); return [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))]; } return null; };
  const under = (txt, t, fx = .5, fy = .5) => {
    const cx = txt.box[0] + (txt.box[2] - txt.box[0]) * fx, cy = txt.box[1] + (txt.box[3] - txt.box[1]) * fy, cam = camAt(t);
    // a point on the frame → the element's own coordinates (undoing the camera, its place, its scale and its turn)
    const toLocal = (e) => { const p = posAt(e, t), [w, h] = e.size, sx = video ? (cx - W / 2) / cam.z + cam.x : cx, sy = video ? (cy - H / 2) / cam.z + cam.y : cy;
      const a = -(e.turn || 0) * Math.PI / 180, dx = sx - p.x, dy = sy - p.y, rx = dx * Math.cos(a) - dy * Math.sin(a), ry = dx * Math.sin(a) + dy * Math.cos(a);
      return [rx / p.sc + w / 2, ry / p.sc + h / 2, w, h]; };
    const inEl = (side, lx, ly, before) => {   // the topmost fill in this side under the point, painted before "before"
      let best = null;
      for (const [key, f] of Object.entries(fill)) { const [s2, ref] = key.split(':'); if (s2 !== side || f.k >= before) continue;
        const L = doc.layers[ref], bx = ref === 'card' ? [0, 0, 1e9, 1e9] : L ? shapeBox(L) : doc.zones[ref]?.rect ? [doc.zones[ref].rect[0], doc.zones[ref].rect[1], doc.zones[ref].rect[0] + doc.zones[ref].rect[2], doc.zones[ref].rect[1] + doc.zones[ref].rect[3]] : null;
        if (bx && lx >= bx[0] && lx <= bx[2] && ly >= bx[1] && ly <= bx[3] && (!best || f.k > best.k)) best = f; }
      return best?.c || null; };
    const self = txt.e ? toLocal(txt.e) : [cx, cy];
    const mine = inEl(txt.side, self[0], self[1], order[`${txt.side}:${txt.n}`] ?? 1e9);
    if (mine) return mine;
    if (txt.e && txt.e.body?.color && txt.e.body.color !== 'none') return hex(txt.e.body.color);
    if (stage) {   // the elements below, top first
      const below = Object.entries(els).filter(([, o]) => o.order < (txt.e?.order ?? 1e9) && shown(o, t)).sort((a, b) => b[1].order - a[1].order);
      for (const [nm, o] of below) { const [lx, ly, w, h] = toLocal(o); if (lx < 0 || ly < 0 || lx > w || ly > h) continue; const c = inEl(nm, lx, ly, 1e9) || (o.body?.color !== 'none' ? hex(o.body.color) : null); if (c) return c; }
    }
    return bg;
  };

  // ── the walk: every quarter second, through every shot
  const step = .25, times = []; for (let t = 0; t <= (T || 0) + 1e-6; t += step) times.push(r1(t));
  if (!video) times.splice(0, times.length, 0);
  for (const t of times) {
    const vis = onScreen(t);
    for (const v of vis) {
      const [x0, y0, x1, y1] = v.box, w = x1 - x0, h = y1 - y0, name = `the ${v.n}`;
      const ix = Math.max(0, Math.min(x1, W) - Math.max(x0, 0)), iy = Math.max(0, Math.min(y1, H) - Math.max(y0, 0)), inside = (ix * iy) / Math.max(1, w * h);
      const at = video ? ` at ${t} s` : '';
      if (inside <= 0) say('error', v.line, `${name} is off the frame${at}`, `off:${v.n}`);
      else if (inside < .98 && v.sz < 300) { const side = x0 < 0 ? 'left' : x1 > W ? 'right' : y0 < 0 ? 'top' : 'bottom'; say('error', v.line, `${name} is cut off at the ${side} edge${at}${video && camAt(t).z !== 1 ? ' (the camera is zoomed in)' : ''}`, `cut:${v.n}`); }
      else if (inside >= .98 && (x0 < SAFE[0] || y0 < SAFE[1] || x1 > SAFE[2] || y1 > SAFE[3]) && v.sz < 300) say('hint', v.line, `${name} sits outside the safe area${at}: platform buttons and captions can cover it`, `safe:${v.n}`);
      const px = v.sz * (portrait ? 1080 / W : 1080 / H);
      if (px < 22 && v.L.kind === 'text') say('warning', v.line, `${name} is ${r1(px)} px at 1080p: too small to read on a phone (22 px or more)`, `tiny:${v.n}`);
      const fg = fill[`${v.side}:${v.n}`]?.c;
      // what is under the words, at nine points across them: the worst decides
      if (fg) { let ug = null, cr = 99; for (const fx of [.15, .5, .85]) for (const fy of [.3, .55, .8]) { const u = under(v, t, fx, fy), c = contrast(fg, u); if (c < cr) { cr = c; ug = u; } }
        const need = px >= 48 ? 3 : 4.5;
        if (cr < need) say(cr < 2 ? 'error' : 'warning', v.line, `${name} is hard to read: ${toHex(fg)} on ${toHex(ug)} is ${r1(cr)}:1 (${need}:1 or more for text this size)${at}`, `contrast:${v.n}`); }
    }
    // words over words
    for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
      const a = vis[i], b = vis[j]; if (a.L.from === b.n || b.L.from === a.n || (a.L.from && a.L.from === b.L.from)) continue;
      const ox = Math.min(a.box[2], b.box[2]) - Math.max(a.box[0], b.box[0]), oy = Math.min(a.box[3], b.box[3]) - Math.max(a.box[1], b.box[1]);
      if (ox <= 0 || oy <= 0) continue;
      const small = Math.min((a.box[2] - a.box[0]) * (a.box[3] - a.box[1]), (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]));
      if (ox * oy / small > .12) say('error', b.line, `the ${b.n} overlaps the ${a.n}${video ? ` at ${t} s` : ''} (line ${a.line})`, `ov:${[a.n, b.n].sort()}`);
    }
    // things painted over words: an element above them, or a filled shape painted after them on the same element
    if (stage) for (const v of vis) {
      if (v.sz >= 300) continue;   // giant type is often meant to sit under things
      const cam = camAt(t), scr = (bx, e) => { const p = posAt(e, t), [w, h] = e.size, s0 = (X, Y) => [((p.x - w * p.sc / 2 + X * p.sc) - cam.x) * (video ? cam.z : 1) + (video ? W / 2 : cam.x), ((p.y - h * p.sc / 2 + Y * p.sc) - cam.y) * (video ? cam.z : 1) + (video ? H / 2 : cam.y)]; const a = s0(bx[0], bx[1]), b = s0(bx[2], bx[3]); return [a[0], a[1], b[0], b[1]]; };
      const area = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]), hit = (b) => { const ox = Math.min(b[2], v.box[2]) - Math.max(b[0], v.box[0]), oy = Math.min(b[3], v.box[3]) - Math.max(b[1], v.box[1]); return ox > 0 && oy > 0 ? ox * oy / Math.max(1, area(v.box)) : 0; };
      const covers = [];
      for (const [nm, o] of Object.entries(els)) { if (!v.e || o.order <= v.e.order || !shown(o, t) || moving(o, t)) continue;
        if (o.body?.color && o.body.color !== 'none') covers.push([nm, scr([0, 0, o.size[0], o.size[1]], o)]);
        else for (const [key, f] of Object.entries(fill)) { const [s2, ref] = key.split(':'); const L = doc.layers[ref]; if (s2 !== nm || !L) continue; const bx = shapeBox(L); if (bx) covers.push([ref, scr(bx, o)]); } }
      for (const [key, f] of Object.entries(fill)) { const [s2, ref] = key.split(':'); const L = doc.layers[ref]; if (s2 !== v.side || ref === v.n || !L || L.from === v.n || v.L.from === ref || f.k <= (order[`${v.side}:${v.n}`] ?? 1e9)) continue; const bx = shapeBox(L); if (bx && v.e) covers.push([ref, scr(bx, v.e)]); }
      for (const [nm, b] of covers) if (hit(b) > .1) say('error', v.line, `the ${nm} covers the ${v.n}${video ? ` at ${t} s` : ''}`, `cover:${nm}:${v.n}`);
    }
    if (vis.length > 6) say('hint', 0, `${vis.length} pieces of text on screen at ${t} s: one main line and one supporting line read best`, `crowd:${shotAt(t)}`);
  }

  // ── timing
  if (video) {
    const ev = [0, ...shots.map(s => s.t0)];
    for (const e of Object.values(els)) { if (e.enter) ev.push(e.enter.t0); if (e.exit) ev.push(e.exit.t0); for (const m of e.moves || []) ev.push(m.t0); }
    for (const r of Object.values(tl.reveals || {})) ev.push(r.t0);
    for (const L of Object.values(tl.animators || {})) for (const a of L) if (a.dir !== 'loop') ev.push(a.t0);
    for (const c of tl.camera || []) ev.push(c.t0);
    ev.sort((a, b) => a - b); const all = [...ev, T];
    for (let i = 1; i < all.length; i++) if (all[i] - all[i - 1] > 6) say('hint', 0, `nothing new happens from ${r1(all[i - 1])} s to ${r1(all[i])} s: a change every 3.5 to 5 s keeps people watching`);
    // things that start after their shot has ended
    const late = (name, t0, e, line) => { if (!e || e.shot == null || !shots[e.shot]) return; const s = shots[e.shot]; if (t0 >= s.t0 + s.dur) say('warning', line, `${name} starts at ${r1(t0 - s.t0)} s into the ${s.name} shot, which is only ${s.dur} s long`); };
    for (const [n, L] of Object.entries(tl.animators || {})) for (const a of L) late(`the ${n}'s animation`, a.t0, els[owner[n]], doc.layers[n]?.line);
    for (const [n, r] of Object.entries(tl.reveals || {})) late(`the ${n}'s reveal`, r.t0, els[owner[n]], doc.layers[n]?.line);
    for (const [n, e] of Object.entries(els)) for (const m of e.moves || []) late(`the ${n}'s move`, m.t0, e, e.line);
    shots.forEach((s, k) => { if (!Object.values(els).some(e => e.shot === k)) say('warning', 0, `the ${s.name} shot has nothing in it`); });
  }
  const rank = { error: 0, warning: 1, hint: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level] || a.line - b.line);
}
