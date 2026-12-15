// Forms pack: patterns made by rule. A grid of dots whose size follows a formula (halftone), a sphere of dots
// in rings round a pole, a surface drawn in wire with its hidden lines removed (torus knot, torus, sphere),
// and a small burst of rays. Every number can be a formula in quotes, so one sentence makes a whole family.
//   draw a halftone called h, 23 by 19, 47.7 apart, at 818 941, sized "min(42, 18 + 2.8*col)".
//   draw a dot sphere called globe, 475 big, at 925 1050, 15 rings, pole at 160, leaning 44.
//   draw a wire knot called knot, 2 by 3, 520 big, tube 82, at 818 975, turned 40 -25.
//   draw a burst called star, 22 big, at 890 300.
const f1 = (v) => Math.round(v * 10) / 10;
const num = (t, d) => t == null ? d : t.t === 'num' ? t.v : Array.isArray(t) && t[0]?.t === 'num' ? t[0].v : d;

// ── formulas: + - * / ^, brackets, names, and a few functions. Nothing else runs. ────────────────────────
const FN = { min: Math.min, max: Math.max, abs: Math.abs, sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, pow: Math.pow, floor: Math.floor, round: Math.round,
  clamp: (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp: (a, b, t) => a + (b - a) * t, smooth: (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); },
  step: (edge, v) => v < edge ? 0 : 1 };
export function formula(src, ctx) {
  const toks = String(src).match(/\d*\.?\d+(?:e-?\d+)?|[A-Za-z_]\w*|[-+*/^(),]/g) || [];
  let i = 0;
  const bad = (m) => ctx.err(`in the formula "${src}": ${m}`, 'formulas use numbers, + - * / ^, brackets, the names given, and min max abs sqrt sin cos pow clamp lerp smooth step floor round');
  const peek = () => toks[i], eat = (t) => { if (toks[i] !== t) bad(`expected "${t}"`); i++; };
  function expr() { let a = term(); while (peek() === '+' || peek() === '-') { const o = toks[i++], b = term(); const x = a; a = o === '+' ? (v) => x(v) + b(v) : (v) => x(v) - b(v); } return a; }
  function term() { let a = power(); while (peek() === '*' || peek() === '/') { const o = toks[i++], b = power(); const x = a; a = o === '*' ? (v) => x(v) * b(v) : (v) => x(v) / b(v); } return a; }
  function power() { const a = unary(); if (peek() === '^') { i++; const b = power(); return (v) => Math.pow(a(v), b(v)); } return a; }
  function unary() { if (peek() === '-') { i++; const a = unary(); return (v) => -a(v); } if (peek() === '+') { i++; return unary(); } return atom(); }
  function atom() {
    const t = toks[i++]; if (t == null) bad('it ends too soon');
    if (t === '(') { const a = expr(); eat(')'); return a; }
    if (/^[\d.]/.test(t)) { const n = parseFloat(t); return () => n; }
    if (/^[A-Za-z_]/.test(t)) {
      if (peek() === '(') { if (!FN[t]) bad(`no function "${t}"`); i++; const args = []; if (peek() !== ')') { args.push(expr()); while (peek() === ',') { i++; args.push(expr()); } } eat(')'); const f = FN[t]; return (v) => f(...args.map(a => a(v))); }
      if (t === 'pi') return () => Math.PI;
      return (v) => { if (!(t in v)) bad(`"${t}" is not known here (known: ${Object.keys(v).join(', ')})`); return v[t]; };
    }
    bad(`"${t}" is out of place`);
  }
  const f = expr(); if (i < toks.length) bad(`"${toks[i]}" is out of place`);
  return f;
}
// a setting that may be a number or a formula: "sized 30" or sized "18 + 2.8*col"
const rule = (ctx, t, d) => t == null ? () => d : t.t === 'str' ? formula(t.v, ctx) : (() => { const n = num(t, d); return () => n; })();

// ── 3D: rotation and a parametric surface drawn in wire, back to front ─────────────────────────────────
const rot = (ax, ay, az = 0) => { const [a, b, c] = [ax, ay, az].map(d => d * Math.PI / 180);
  return ([x, y, z]) => { let [X, Y, Z] = [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
    [X, Z] = [X * Math.cos(b) + Z * Math.sin(b), -X * Math.sin(b) + Z * Math.cos(b)];
    return [X * Math.cos(c) - Y * Math.sin(c), X * Math.sin(c) + Y * Math.cos(c), Z]; }; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
// a tube round a closed curve, with a frame carried along it (parallel transport) so the lines do not twist
function tube(curve, n, r) {
  const C = Array.from({ length: n }, (_, i) => curve(i / n)), T = C.map((p, i) => norm(sub(C[(i + 1) % n], C[(i - 1 + n) % n])));
  let N = norm(cross(T[0], Math.abs(T[0][2]) < .9 ? [0, 0, 1] : [1, 0, 0])); const frames = [];
  for (let i = 0; i < n; i++) { if (i) { const b = cross(T[i - 1], T[i]), s = Math.hypot(...b); if (s > 1e-9) { const ax = b.map(v => v / s), ang = Math.asin(Math.min(1, s)), c = Math.cos(ang), sn = Math.sin(ang), d = ax[0] * N[0] + ax[1] * N[1] + ax[2] * N[2], cr = cross(ax, N); N = norm(N.map((v, k) => v * c + cr[k] * sn + ax[k] * d * (1 - c))); } }
    frames.push([N, cross(T[i], N)]); }
  // carried once round, the frame comes back turned; spread that turn along the loop so the tube closes without a seam
  const N0 = frames[0][0], [Ne, Be] = frames[n - 1], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const twist = Math.atan2(dot(N0, Be), dot(N0, Ne));
  return (u, v) => { const i = Math.round(u * n) % n, [Nn, B] = frames[i], a = v * 2 * Math.PI - twist * i / n; return C[i].map((p, k) => p + r * (Math.cos(a) * Nn[k] + Math.sin(a) * B[k])); };
}
function wireSvg(id, surf, nu, nv, { at, scale, turn, every, thin, thick, persp, closedU = true }) {
  const R = rot(...turn), P = (p) => { const q = R(p), k = persp ? 1 / (1 - q[2] * persp) : 1; return [at[0] + q[0] * scale * k, at[1] - q[1] * scale * k, q[2]]; };
  const G = []; for (let i = 0; i <= nu; i++) { G.push([]); for (let j = 0; j <= nv; j++) G[i].push(P(surf((closedU ? i % nu : i) / nu, j / nv))); }
  const quads = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = G[i][j], b = G[i + 1][j], c = G[i + 1][j + 1], d = G[i][j + 1]; quads.push([(a[2] + b[2] + c[2] + d[2]) / 4, a, b, c, d, i]); }
  quads.sort((x, y) => x[0] - y[0]);
  const pt = (p) => `${f1(p[0])},${f1(p[1])}`;
  // each face, far to near: filled black (it hides what is behind it), its lines in white. A luminance mask keeps the lines.
  const body = quads.map(([, a, b, c, d, i]) => `<path d="M${pt(a)}L${pt(b)}L${pt(c)}L${pt(d)}Z" fill="#000" stroke="none"/><path d="M${pt(a)}L${pt(b)}M${pt(d)}L${pt(c)}" stroke-width="${thin}"/>${i % every === 0 ? `<path d="M${pt(a)}L${pt(d)}" stroke-width="${thick}"/>` : ''}`).join('');
  return `<mask id="${id}-m" maskUnits="userSpaceOnUse" x="-5000" y="-5000" width="20000" height="20000"><g stroke="#fff" fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</g></mask><rect x="-5000" y="-5000" width="20000" height="20000" fill="#fff" mask="url(#${id}-m)"/>`;
}

export default function forms(reg) {
  reg.generator({
    name: 'halftone', words: ['dot grid', 'halftone grid', 'dot field'],
    help: 'A grid of dots (or squares) whose size follows a rule: "23 by 19, 47.7 apart, at X Y (the centre), sized "min(42, 18 + 2.8*col)"". In a formula: col, row, cols, rows, u and v (0 to 1 across and down), x, y. Add "square" for squares, or "3 high" for bars that size sets the width of (ticks on a ruler).',
    params: { size: '10 by 10', apart: 40, at: 'the centre', sized: 'half the gap' },
    run(ctx, m, name) {
      const [cols, rows] = m.size ? m.size.map(t => t.v) : [10, 10], gap = Array.isArray(m.apart) ? m.apart.map(t => t.v) : [num(m.apart, 40), num(m.apart, 40)];
      const gx = gap[0], gy = gap[1] ?? gap[0], at = Array.isArray(m.at) ? m.at.map(ctx.px) : [ctx.doc.card.grid[0] / 2, ctx.doc.card.grid[1] / 2];
      const size = rule(ctx, m.sized, gx / 2), hh = m.high != null ? num(m.high) : null, sq = hh != null || m._flags?.has('square') || m._flags?.has('squares'), o = [], pts = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = at[0] + (c - (cols - 1) / 2) * gx, y = at[1] + (r - (rows - 1) / 2) * gy;
        const d = size({ col: c, row: r, cols, rows, u: cols > 1 ? c / (cols - 1) : 0, v: rows > 1 ? r / (rows - 1) : 0, x, y });
        if (!(d > 0)) continue; pts.push([x, y, d / 2]);
        o.push(sq ? `<rect x="${f1(x - d / 2)}" y="${f1(y - (hh ?? d) / 2)}" width="${f1(d)}" height="${f1(hh ?? d)}"/>` : `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(d / 2)}"/>`);
      }
      return { kind: 'vector', svg: `<g fill="#fff">${o.join('')}</g>`, points: pts };
    },
  });
  reg.generator({
    name: 'dot sphere', words: ['sphere of dots', 'dotted sphere', 'dot globe'],
    help: 'A sphere of dots in rings round its pole, the back half hidden; dots shrink toward the pole and away from the light: "475 big (the radius), at X Y, 15 rings, pole at 160 (its direction on the page, in degrees), leaning 44 (how far it tips toward you), dots 3 to 24". A rule for the dot size can use lit (0 to 1, facing the light), z (facing you), lat (0 at the pole, 1 at the far pole) and ring.',
    params: { big: 400, rings: 15, pole: 160, leaning: 45, dots: '3 to 24', light: 'from the top right' },
    run(ctx, m) {
      const R = num(m.big, 400), at = Array.isArray(m.at) ? m.at.map(ctx.px) : [ctx.doc.card.grid[0] / 2, ctx.doc.card.grid[1] / 2], n = num(m.rings, 15);
      const pa = num(m.pole, 160) * Math.PI / 180, lean = num(m.leaning, 45) * Math.PI / 180;
      const ds = Array.isArray(m.dots) ? m.dots.map(t => t.v) : [3, num(m.dots, 24)], lo = ds[0], hi = ds.at(-1);
      const P = norm([Math.cos(pa) * Math.sin(lean), -Math.sin(pa) * Math.sin(lean), Math.cos(lean)]);   // y up in 3D
      const E1 = norm(cross(P, Math.abs(P[2]) < .95 ? [0, 0, 1] : [1, 0, 0])), E2 = cross(P, E1), L = norm([.25, .05, .97]);
      const size = m.sized ? rule(ctx, m.sized, 0) : (v) => Math.max(lo, hi * Math.pow(Math.sin(v.lat * Math.PI), .7) * Math.pow(v.lit, .9));
      const o = [], pts = [], spacing = num(m.apart, 0) || (Math.PI * R / n) * .55;
      for (let k = 1; k < 2 * n; k++) {
        const th = k / (2 * n) * Math.PI, rr = Math.sin(th) * R, cnt = Math.max(8, Math.round(2 * Math.PI * rr / Math.max(lo * 1.6, spacing * Math.pow(Math.sin(th), .8))));   // tighter near the poles, where the dots are small
        for (let j = 0; j < cnt; j++) {
          const ph = j / cnt * 2 * Math.PI, nrm = [0, 1, 2].map(i => P[i] * Math.cos(th) + Math.sin(th) * (Math.cos(ph) * E1[i] + Math.sin(ph) * E2[i]));
          if (nrm[2] <= .02) continue;
          const lit = Math.max(0, nrm[0] * L[0] + nrm[1] * L[1] + nrm[2] * L[2]), d = size({ lit, z: nrm[2], lat: th / Math.PI, ring: k, u: j / cnt });
          if (!(d > .3)) continue;
          const x = at[0] + nrm[0] * R, y = at[1] - nrm[1] * R; pts.push([x, y, d / 2]);
          o.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(d / 2)}"/>`);
        }
      }
      return { kind: 'vector', svg: `<g fill="#fff">${o.join('')}</g>`, points: pts };
    },
  });
  for (const kind of ['knot', 'trefoil', 'torus', 'sphere']) reg.generator({
    name: `wire ${kind}`, words: kind === 'knot' ? ['torus knot', 'knot in wire'] : kind === 'trefoil' ? ['trefoil knot', 'trefoil in wire', 'pretzel'] : [`${kind} in wire`],
    help: 'A surface drawn in wire, its hidden lines removed: a torus knot ("2 by 3" winds 2 times one way and 3 the other), a trefoil knot, a torus or a sphere. "520 big, tube 82, at X Y, turned 40 -25 (tilt and turn, degrees), 240 rings, 36 lines, a rib every 6, lines 1.6 wide, ribs 2.6 wide".',
    params: { big: 420, tube: 80, rings: 240, lines: 36, every: 6, turned: '30 -20', wide: '1.6 and 2.6' },
    run(ctx, m, name) {
      const [p, q] = m.size ? m.size.map(t => t.v) : [2, 3], big = num(m.big, 420), r = num(m.tube, 80) / big;
      const at = Array.isArray(m.at) ? m.at.map(ctx.px) : [ctx.doc.card.grid[0] / 2, ctx.doc.card.grid[1] / 2];
      const tn = Array.isArray(m.turned) ? m.turned.map(t => t.v) : [num(m.turned, 30), -20];
      const nu = num(m.rings, kind === 'knot' || kind === 'trefoil' ? 240 : 72), nv = num(m.lines, 36), every = num(m.ribEvery ?? m.every, 6);
      const thin = num(m.lines_wide ?? m.wide, 1.6), thick = num(m.ribs, thin * 1.6);
      let surf, closedU = true;
      if (kind === 'trefoil') surf = tube((t) => { const a = t * 2 * Math.PI, s = 1 / 3; return [(Math.sin(a) + 2 * Math.sin(2 * a)) * s, (Math.cos(a) - 2 * Math.cos(2 * a)) * s, -Math.sin(3 * a) * s]; }, nu, r);
      else if (kind === 'knot') { const s = 1 / 3; surf = tube((t) => { const a = t * 2 * Math.PI, rr = 2 + Math.cos(q * a); return [rr * Math.cos(p * a) * s, rr * Math.sin(p * a) * s, -Math.sin(q * a) * s]; }, nu, r); }
      else if (kind === 'torus') surf = (u, v) => { const a = u * 2 * Math.PI, b = v * 2 * Math.PI, R0 = 1 - r; return [(R0 + r * Math.cos(b)) * Math.cos(a), (R0 + r * Math.cos(b)) * Math.sin(a), r * Math.sin(b)]; };
      else { closedU = false; surf = (u, v) => { const a = u * Math.PI, b = v * 2 * Math.PI; return [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)]; }; }
      const svg = wireSvg(`wire-${name}`, surf, nu, nv, { at, scale: big, turn: [tn[0], tn[1] ?? 0, tn[2] ?? 0], every, thin, thick, persp: num(m.depth, .12), closedU });
      return { kind: 'vector', svg };
    },
  });
  reg.generator({
    name: 'burst', words: ['star burst', 'asterisk', 'spark'],
    help: 'A small burst of rays, like ✺: "22 big (the radius), at X Y, 20 rays, a ring 6 big in the middle".',
    params: { big: 20, rays: 20, ring: 'a third of the size' },
    run(ctx, m) {
      const R = num(m.big, 20), at = Array.isArray(m.at) ? m.at.map(ctx.px) : [0, 0], n = num(m.rays, 20), w = num(m.wide, Math.max(1.2, R / 12)), r0 = num(m.ring, R * .33), o = [];
      for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, r1 = i % 2 ? R * .78 : R; o.push(`<line x1="${f1(at[0] + Math.cos(a) * r0)}" y1="${f1(at[1] + Math.sin(a) * r0)}" x2="${f1(at[0] + Math.cos(a) * r1)}" y2="${f1(at[1] + Math.sin(a) * r1)}"/>`); }
      return { kind: 'vector', svg: `<g stroke="#fff" stroke-width="${w}" stroke-linecap="round" fill="none">${o.join('')}<circle cx="${f1(at[0])}" cy="${f1(at[1])}" r="${f1(r0 * .75)}"/></g>` };
    },
  });
}
