// Setting type (docs/text.md): a text layer → its glyphs, each an outline where it sits on the page.
// fontkit shapes every line with the font's own kerning and features; the outlines become the text's mask, so what the
// page shows and what letter-by-letter animation moves are the same letters, in any font, at any size.
// One glyph: { c: its characters, d: its outline (SVG path, page units), box: [x0, y0, x1, y1], o: [x, y] its pivot
// (the middle of its advance, on the baseline), a: its angle (on a curve), line, word, i (its place among the letters) }.
import { faceOf } from './fonts.js';

const CACHE = new Map();
const r1 = (v) => Math.round(v * 10) / 10;

// a line → runs of the face's files, each with the characters that file has (a space stays with the run it is in)
// a letter the family does not have comes from a fallback (Noto Sans at the nearest weight: accents, Greek, Cyrillic,
// Devanagari, ₦; then Noto Sans Math: arrows, maths, stars, ticks), and is noted
export const FALLBACK = ['Noto Sans', 'Noto Sans Math'];
function runsOf(face, line) {
  const out = [], missing = new Set();
  for (const ch of line) {
    const cp = ch.codePointAt(0), has = (fs) => fs.findIndex(f => f.hasGlyphForCodePoint(cp));
    // a space, or an accent that sits on the letter before (a combining mark), stays in that letter's run and font
    const prevFi = out.length ? out[out.length - 1].fi : -1, mark = /\p{M}/u.test(ch);
    let fi = (/\s/.test(ch) || (mark && prevFi >= 0 && [...face.fonts, ...(face.backup || [])][prevFi]?.hasGlyphForCodePoint(cp))) && out.length ? prevFi : has(face.fonts);
    if (fi < 0) {
      face.backup ??= FALLBACK.flatMap(f => faceOf({ family: f, weight: face.weight, style: 'normal' })?.fonts || []);
      const b = has(face.backup); if (b >= 0) { fi = face.fonts.length + b; face.borrowed ??= new Set(); face.borrowed.add(ch); } else { missing.add(ch); fi = 0; }
    }
    const last = out[out.length - 1]; if (last && last.fi === fi) last.s += ch; else out.push({ fi, s: ch });
  }
  return { runs: out, missing };
}
// OpenType features: { liga: false, smcp: true, onum: true, tnum: true, ss01: true, swsh: true, … }
function shapeLine(face, line, size, feats) {
  const { runs, missing } = runsOf(face, line), gl = []; let x = 0;
  for (const run of runs) {
    const f = [...face.fonts, ...(face.backup || [])][run.fi], k = size / f.unitsPerEm, res = f.layout(run.s, feats || undefined);
    res.glyphs.forEach((g, j) => { const p = res.positions[j];
      gl.push({ g, k, x: p.xOffset * k, y: -p.yOffset * k, adv: p.xAdvance * k, c: String.fromCodePoint(...(g.codePoints || [])) }); x += p.xAdvance * k; });
  }
  return { gl, missing };
}

// the width of one line, as set (each letter's advance, plus tracking after each)
export function lineWidth(font, line, size, track = 0, feats = null) {
  const face = faceOf(font); if (!face) return null;
  const { gl } = shapeLine(face, line.replace(/\s+/g, ' '), size, feats);
  return gl.reduce((a, q) => a + q.adv + track, 0);
}

export function shape(L) {
  const face = faceOf(L.font); if (!face) return null;
  const key = JSON.stringify([L.font, L.text, L.lines, L.size, L.track, L.leading, L.align, L.at, L.curve, L.turn, L.features]);
  if (CACHE.has(key)) return CACHE.get(key);
  // runs of spaces count as one, as they do in SVG text
  const lines = (L.curve ? [L.text] : L.lines?.length > 1 ? L.lines : [L.text]).map(l => l.replace(/\s+/g, ' ').trim()), size = L.size, track = L.track || 0, lh = size * (L.leading || 1.15);
  const [ax, ay] = L.at, turn = (L.turn || 0) * Math.PI / 180, ct = Math.cos(turn), st = Math.sin(turn);
  const spin = (x, y) => turn ? [ax + (x - ax) * ct - (y - ay) * st, ay + (x - ax) * st + (y - ay) * ct] : [x, y];
  const glyphs = [], missing = new Set(); let word = 0, i = 0;
  lines.forEach((line, li) => {
    const { gl, missing: ms } = shapeLine(face, line, size, L.features); ms.forEach(m => missing.add(m));
    const W = gl.reduce((a, q) => a + q.adv + track, 0), base = lines.length > 1 ? ay - (lines.length - 1) * lh / 2 + li * lh : ay;
    let x0 = L.align === 'left' ? ax : L.align === 'right' ? ax - W : ax - W / 2, pen = 0, wasSpace = true;
    for (const q of gl) {
      const space = /^\s*$/.test(q.c) || !q.g.path?.commands?.length;
      if (/\s/.test(q.c)) { if (!wasSpace) word++; wasSpace = true; } else wasSpace = false;
      // where the glyph's origin goes, and how it is turned: straight along the line, or standing on an arc
      let place;
      if (L.curve) {
        const R = Math.abs(L.curve), up = L.curve > 0, s = Math.PI * R / 2 - W / 2 + pen + q.adv / 2, th = s / R;
        const cy = up ? ay + R : ay - R, px = ax - R * Math.cos(th), py = up ? cy - R * Math.sin(th) : cy + R * Math.sin(th);
        const ang = up ? Math.atan2(-Math.cos(th), Math.sin(th)) : Math.atan2(Math.cos(th), Math.sin(th)), ca = Math.cos(ang), sa = Math.sin(ang);
        place = (x, y) => { const lx = x - q.adv / 2, ly = y; return spin(px + lx * ca - ly * sa, py + lx * sa + ly * ca); };
        place.a = ang * 180 / Math.PI;
      } else { const ox = x0 + pen + q.x, oy = base + q.y; place = (x, y) => spin(ox + x, oy + y); place.a = 0; }
      pen += q.adv + track;
      if (space) continue;
      let d = '', bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
      const pt = (gx, gy) => { const [X, Y] = place(gx * q.k, -gy * q.k); if (X < bx0) bx0 = X; if (X > bx1) bx1 = X; if (Y < by0) by0 = Y; if (Y > by1) by1 = Y; return r1(X) + ' ' + r1(Y); };
      for (const c of q.g.path.commands) {
        const a = c.args;
        if (c.command === 'moveTo') d += 'M' + pt(a[0], a[1]);
        else if (c.command === 'lineTo') d += 'L' + pt(a[0], a[1]);
        else if (c.command === 'quadraticCurveTo') d += 'Q' + pt(a[0], a[1]) + ' ' + pt(a[2], a[3]);
        else if (c.command === 'bezierCurveTo') d += 'C' + pt(a[0], a[1]) + ' ' + pt(a[2], a[3]) + ' ' + pt(a[4], a[5]);
        else if (c.command === 'closePath') d += 'Z';
      }
      const o = place(q.adv / 2, 0);   // the pivot: the middle of its advance, on the baseline
      glyphs.push({ c: q.c, d, box: [bx0, by0, bx1, by1].map(r1), o: o.map(r1), a: r1(place.a + (L.turn || 0)), line: li, word, i: i++ });
    }
    word++;
  });
  const out = { glyphs, missing: [...missing], notes: [...face.notes, ...(face.borrowed?.size ? [`${L.font.family} has no ${[...face.borrowed].join(' ')}; set in ${FALLBACK.join(' or ')}`] : [])], files: face.files };
  CACHE.set(key, out); return out;
}
