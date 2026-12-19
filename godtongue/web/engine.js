// Web engine runtime (Morgana order 0.2: the one renderer). Reads window.SCENE from engines/web.js.
// Every document is a list of elements. An element has one or more faces (a stage element has one; a card
// has front and back). Each face is built in its own local maps (colour, material, height up, height down,
// silhouette, shadow, flakes), then every element is drawn in stack order: soft shadow from its height,
// its edge band from its thickness, then its lit surface. Cards flip about their vertical axis in the vertex
// shader and show the back face once they have turned past edge-on.
(async () => {
  const S = window.SCENE, { W, H } = S, PXMM = 4, HMAX = 0.4;
  // files used more than once (a picture in many steps, a mask repeated) are stored once in S.blobs; put them back
  if (S.blobs) { const back = (o) => { for (const k in o) { const v = o[k];
    if (typeof v === 'string' && v.startsWith('blob#')) o[k] = S.blobs[+v.slice(5)]; else if (v && typeof v === 'object') back(v); } };
    back(S.elements); back(S.sound || {}); }
  const hud = document.getElementById('hud');
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const loaded = new Map();   // one decoded image per file, however many steps use it
  const load = (src) => { if (!loaded.has(src)) { const i = new Image(); i.src = src; loaded.set(src, i.decode().then(() => i)); } return loaded.get(src); };
  const rng = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const hashStr = (s) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);
  const rgb = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
  const grey = (mm) => { const v = Math.min(255, mm / HMAX * 255); return rgb(v, v, v); };

  // ── seeded noise for texture effects (Morgana print effects: mottle, speck, distress, wear, stipple)
  // field: smooth noise with features about `scale` px across; fine: per-pixel noise softened by `sigma` px.
  // Both come back as Float32Array of roughly normal values (mean 0, deviation 1); U turns one into 0..1.
  const nzNormed = (data, n) => { const v = new Float32Array(n); let m = 0, q2 = 0; for (let i = 0; i < n; i++) { const x = data[i * 4]; v[i] = x; m += x; q2 += x * x; }
    m /= n; const sd = Math.sqrt(Math.max(1e-6, q2 / n - m * m)); for (let i = 0; i < n; i++) v[i] = (v[i] - m) / sd; return v; };
  const nzRand = (w, h, seed) => { const r = rng(seed), c = mk(w, h), x = c.getContext('2d'), im = x.createImageData(w, h);
    for (let q = 0; q < im.data.length; q += 4) { const v = r() * 255; im.data[q] = im.data[q + 1] = im.data[q + 2] = v; im.data[q + 3] = 255; } x.putImageData(im, 0, 0); return c; };
  const nzField = (w, h, scale, seed) => {
    const sw = Math.ceil(w / scale) + 3, sh = Math.ceil(h / scale) + 3, src = nzRand(sw, sh, seed);
    const o = mk(w, h), ox = o.getContext('2d', { willReadFrequently: true }); ox.imageSmoothingEnabled = true; ox.imageSmoothingQuality = 'high';
    ox.filter = `blur(${Math.max(.5, scale / 3)}px)`; ox.drawImage(src, -scale, -scale, sw * scale, sh * scale); ox.filter = 'none';
    return nzNormed(ox.getImageData(0, 0, w, h).data, w * h);
  };
  const nzFine = (w, h, sigma, seed) => {
    const src = nzRand(w + 8, h + 8, seed), o = mk(w, h), ox = o.getContext('2d', { willReadFrequently: true });
    ox.filter = `blur(${sigma}px)`; ox.drawImage(src, -4, -4); ox.filter = 'none';
    return nzNormed(ox.getImageData(0, 0, w, h).data, w * h);
  };
  const nzErf = (x) => { const t = 1 / (1 + .3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
  const nzU = (n) => .5 * (1 + nzErf(n / Math.SQRT2));
  const nzHex = (h) => [1, 3, 5].map(j => parseInt(h.slice(j, j + 2), 16));

  // ── outline: rect, rounded or circle; torn and deckle edges eat into the sheet with a random walk.
  // rect origin: e.rect = [x, y, w, h] when the body sits inside the element's box (cards); else the whole box.
  function outline(e, rnd) {
    const [bx, by, w, h] = e.rect || [0, 0, e.size[0], e.size[1]], p = new Path2D();
    if (e.outline === 'circle') { p.arc(bx + w / 2, by + h / 2, Math.min(w, h) / 2, 0, Math.PI * 2); return p; }
    const style = e.edge.style, side = e.edge.side, rough = style === 'torn' ? 7 : style === 'deckle' ? 2.6 : 0;
    if (!rough || bx || by) { p.roundRect(bx, by, w, h, e.corners ?? (e.body.family === 'metal' ? 6 : e.body.family === 'card' ? 3 : 0)); return p; }
    const edge = (x0, y0, x1, y1, nx, ny, on) => {
      const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.round(len / 3)); let walk = 0;
      for (let i = 0; i <= n; i++) {
        const t = i / n; walk = walk * .8 + (rnd() - .5) * rough * .9;
        const d = on ? Math.abs(walk) + rnd() * rough * .35 + (style === 'torn' && rnd() < .04 ? rnd() * rough : 0) : 0;
        p.lineTo(x0 + (x1 - x0) * t + nx * d, y0 + (y1 - y0) * t + ny * d);
      }
    };
    p.moveTo(0, 0);
    edge(0, 0, w, 0, 0, 1, side === 'all' || side === 'top');
    edge(w, 0, w, h, -1, 0, side === 'all' || side === 'right');
    edge(w, h, 0, h, 0, -1, side === 'all' || side === 'bottom');
    edge(0, h, 0, 0, 1, 0, side === 'all' || side === 'left');
    p.closePath(); return p;
  }

  // ── paint spray: droplets around the gun's path into a coverage buffer; alpha = 1 - exp(-k * coverage)
  function sprayCoat(e, s, stencil, rnd) {
    const [w, h] = e.size, p = s.params, col = s.mat.color;
    const r = { fine: .7, medium: 1.3, coarse: 2.6 }[p.nozzle], area = Math.PI * r * r;
    const sigma = Math.max(8, p.away_cm * PXMM * 1.5), step = Math.max(3, sigma / 12), gap = sigma * .9;
    const acc = new Float32Array(w * h);
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2832 * rnd());
    const path = [];
    if (p.sweep === 'horizontal') for (let y = -sigma * .5; y <= h + sigma * .5; y += gap) for (let x = -sigma; x <= w + sigma; x += step) path.push([x, y]);
    else if (p.sweep === 'vertical') for (let x = -sigma * .5; x <= w + sigma * .5; x += gap) for (let y = -sigma; y <= h + sigma; y += step) path.push([x, y]);
    else { const cx = /right/.test(p.sweep) ? w : 0, cy = /bottom/.test(p.sweep) ? h : 0; for (let k = 0; k < 400; k++) path.push([cx, cy]); }
    const per = Math.max(1, Math.round(.5 * step * gap / area * p.pressure));
    const spread = /left|right/.test(p.sweep) && p.sweep !== 'horizontal' ? Math.max(w, h) * .55 : sigma;
    for (let pass = 0; pass < p.passes; pass++) for (const [gx, gy] of path) for (let k = 0; k < per; k++) {
      const x = gx + gauss() * spread, y = gy + gauss() * spread, rr = r * (.6 + rnd() * .8);
      if (x < -rr || y < -rr || x >= w + rr || y >= h + rr) continue;
      if (rr < 1.1) { const i = (y | 0) * w + (x | 0); if (x >= 0 && y >= 0 && x < w && y < h) acc[i] += Math.PI * rr * rr; continue; }
      const R = Math.ceil(rr);
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy > rr * rr) continue; const X = (x + dx) | 0, Y = (y + dy) | 0;
        if (X >= 0 && Y >= 0 && X < w && Y < h) acc[Y * w + X] += 1;
      }
    }
    // droplet grain: blend each pixel toward its local average; fine nozzles read as mist, coarse as spatter
    const grain = { fine: .12, medium: .3, coarse: .75 }[p.nozzle];
    const ac = mk(w, h), ax = ac.getContext('2d'), ai = ax.createImageData(w, h);
    for (let i = 0; i < w * h; i++) ai.data[i * 4 + 3] = Math.min(255, acc[i] * 40);
    ax.putImageData(ai, 0, 0);
    const bl = mk(w, h), bx = bl.getContext('2d'); bx.filter = `blur(${2 + r * 2}px)`; bx.drawImage(ac, 0, 0);
    const mean = bx.getImageData(0, 0, w, h).data;
    for (let i = 0; i < w * h; i++) { const mu = mean[i * 4 + 3] / 40; acc[i] = mu + (Math.min(acc[i], 6.3) - mu) * grain; }
    const st = stencil.getContext('2d').getImageData(0, 0, w, h).data;
    const coat = mk(w, h), cx = coat.getContext('2d'), img = cx.createImageData(w, h), d = img.data;
    const [cr, cg, cb] = [1, 3, 5].map(i => parseInt(col.slice(i, i + 2), 16));
    for (let i = 0; i < w * h; i++) {
      const a = (1 - Math.exp(-1.8 * Math.max(0, acc[i]))) * st[i * 4 + 3] / 255;
      d[i * 4] = cr; d[i * 4 + 1] = cg; d[i * 4 + 2] = cb; d[i * 4 + 3] = a * 255;
    }
    cx.putImageData(img, 0, 0);
    return coat;
  }

  // ── one face of an element is prepared once (masks, outline, paint coats, drips), then composed at any time t
  // how a layer across objects mixes into what is under it: glsl-blend's modes (web/glsl/blend.glsl), by its numbers
  const BLEND_IDS = { add: 1, average: 2, 'color-burn': 3, 'color-dodge': 4, darken: 5, difference: 6, exclusion: 7, glow: 8, 'hard-light': 9, 'hard-mix': 10, lighten: 11,
    'linear-burn': 12, 'linear-dodge': 13, 'linear-light': 14, multiply: 15, negation: 16, normal: 17, overlay: 18, phoenix: 19, 'pin-light': 20, reflect: 21, screen: 22,
    'soft-light': 23, subtract: 24, 'vivid-light': 25 };
  // ── textures (docs/textures.md): drawn on the graphics card by web/glsl/textures.glsl, which is built from open-source
  // shader libraries (glsl-noise, glsl-film-grain, glsl-halftone); grey where mid-grey (overlay, soft light) or white (multiply) changes nothing
  const TEX_KIND = { grain: 1, noise: 1, paper: 2, riso: 3, halftone: 4, dots: 4, scanlines: 5, lines: 5, dust: 6, scratches: 6, image: 7 };
  let kit = null;
  function texKit() {
    if (kit) return kit;
    const c = mk(4, 4), g = c.getContext('webgl2', { preserveDrawingBuffer: true, premultipliedAlpha: false });
    if (!g || !window.GT_GLSL) throw new Error('textures need WebGL2 and web/glsl.js');
    const sh = (t, src) => { const x = g.createShader(t); g.shaderSource(x, src); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(x)); return x; };
    const pr = g.createProgram();
    g.attachShader(pr, sh(g.VERTEX_SHADER, '#version 300 es\nin vec2 p; void main(){ gl_Position = vec4(p * 2. - 1., 0, 1); }'));
    g.attachShader(pr, sh(g.FRAGMENT_SHADER, '#version 300 es\n' + GT_GLSL.textures)); g.linkProgram(pr); g.useProgram(pr);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), g.STATIC_DRAW);
    const pa = g.getAttribLocation(pr, 'p'); g.enableVertexAttribArray(pa); g.vertexAttribPointer(pa, 2, g.FLOAT, false, 0, 0);
    const img = g.createTexture(); g.bindTexture(g.TEXTURE_2D, img);
    for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.REPEAT], [g.TEXTURE_WRAP_T, g.REPEAT]]) g.texParameteri(g.TEXTURE_2D, k, v);
    return kit = { c, g, U: (n) => g.getUniformLocation(pr, n) };
  }
  function makeTexture(p, w, h, seed, img) {
    const { c, g, U } = texKit(); c.width = w; c.height = h; g.viewport(0, 0, w, h);
    g.uniform2f(U('uRes'), w, h); g.uniform1f(U('uScale'), p.scale || 1); g.uniform1f(U('uAngle'), p.angle ?? (TEX_KIND[p.kind] === 4 ? 45 : 0));
    g.uniform1f(U('uSeed'), (seed % 9973) / 97); g.uniform1i(U('uKind'), img && p.kind === 'image' ? 7 : TEX_KIND[p.kind] || 0);
    if (img && p.kind === 'image') { g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, img); g.uniform1i(U('uImg'), 0); g.uniform2f(U('uImgSize'), img.width, img.height); }
    const tc = p.tint ? nzHex(p.tint).map(v => v / 255) : [1, 1, 1]; g.uniform4f(U('uTint'), ...tc, p.tint ? 1 : 0);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    const out = mk(w, h); out.getContext('2d').drawImage(c, 0, 0); return out;
  }
  async function prepareFace(e, steps, key) {
    const [w, h] = e.size, seed = key === 'front' ? hashStr(e.name) : hashStr(e.name + ':' + key), rnd = rng(seed);
    const P = { e, steps, shape: outline(e, rnd), masks: await Promise.all(steps.map(s => load(s.mask))), coats: [], photos: {}, boxes: {} };
    for (const [i, s] of steps.entries()) {
      if (s.params?.gradient || s.op === 'vignette' || s.op === 'distress' || s.op === 'highlight') {            // the box a gradient runs across: where the mask has ink
        const sc = 4, bw = Math.ceil(w / sc), bh = Math.ceil(h / sc), bc = mk(bw, bh), bx = bc.getContext('2d', { willReadFrequently: true });
        bx.drawImage(P.masks[i], 0, 0, w, h, 0, 0, bw, bh); const a = bx.getImageData(0, 0, bw, bh).data;   // masks are drawn at their own size: crop to the face first
        let x0 = bw, y0 = bh, x1 = -1, y1 = -1;
        for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (a[(y * bw + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (x1 >= 0) P.boxes[i] = [x0 * sc, y0 * sc, (x1 - x0 + 1) * sc, (y1 - y0 + 1) * sc];
      }
      if (s.image) P.photos[i] = await load(s.image.src);
      if (s.image?.duotone) {              // shadows take the first colour, highlights the second
        // a vector (an SVG drawing) is drawn at full size before it is recoloured, so it stays sharp
        const ph = P.photos[i], vec = /^data:image\/svg/.test(s.image.src), k = vec ? 2000 / Math.max(ph.width || 1, ph.height || 1) : Math.min(1, 2000 / Math.max(ph.width, ph.height)), dc = mk(Math.round(ph.width * k), Math.round(ph.height * k)), dx = dc.getContext('2d');
        dx.drawImage(ph, 0, 0, dc.width, dc.height); const im = dx.getImageData(0, 0, dc.width, dc.height), d = im.data;
        const [A, B] = s.image.duotone.map(hx => [1, 3, 5].map(j => parseInt(hx.slice(j, j + 2), 16)));
        for (let q = 0; q < d.length; q += 4) { const l = (d[q] * .299 + d[q + 1] * .587 + d[q + 2] * .114) / 255; d[q] = A[0] + (B[0] - A[0]) * l; d[q + 1] = A[1] + (B[1] - A[1]) * l; d[q + 2] = A[2] + (B[2] - A[2]) * l; }
        dx.putImageData(im, 0, 0); P.photos[i] = dc;
      }
      if (s.image?.grade) {                // a finish: the picture's tones mapped through a run of colours, mixed over its own
        const ph = P.photos[i], k = Math.min(1, 2400 / Math.max(ph.width, ph.height)), dc = mk(Math.round(ph.width * k), Math.round(ph.height * k)), dx = dc.getContext('2d', { willReadFrequently: true });
        dx.drawImage(ph, 0, 0, dc.width, dc.height); const im = dx.getImageData(0, 0, dc.width, dc.height), d = im.data;
        const st = s.image.grade.stops.map(nzHex), n = st.length - 1, amt = s.image.grade.amount ?? .4, con = s.image.grade.contrast ?? 1.16;
        for (let q = 0; q < d.length; q += 4) {
          const l = (d[q] * .3 + d[q + 1] * .59 + d[q + 2] * .11) / 255, pos = Math.min(n - 1e-6, l * n), j = Math.floor(pos), f = pos - j;
          for (let c = 0; c < 3; c++) { const m = st[j][c] + (st[j + 1][c] - st[j][c]) * f, v = (d[q + c] * (1 - amt) + m * amt) / 255;
            d[q + c] = Math.pow(Math.max(0, Math.min(1, .5 + (v - .5) * con)), 1.08) * 255; }
        }
        dx.putImageData(im, 0, 0); P.photos[i] = dc;
      }
      if (s.image?.stipple) {              // stippled: one ink and the paper, dot by dot, at the size it is printed
        const ph = P.photos[i], rr = s.image.rect || [0, 0, w, h], k = Math.max(rr[2] / ph.width, rr[3] / ph.height);
        const W2 = Math.max(1, Math.round(ph.width * k)), H2 = Math.max(1, Math.round(ph.height * k)), N = W2 * H2;
        const src = mk(W2, H2), sx = src.getContext('2d', { willReadFrequently: true }); sx.imageSmoothingQuality = 'high'; sx.drawImage(ph, 0, 0, W2, H2);
        const d = sx.getImageData(0, 0, W2, H2).data;
        const mean = (r) => { const c2 = mk(W2, H2), x2 = c2.getContext('2d', { willReadFrequently: true }); x2.filter = `blur(${r}px)`; x2.drawImage(src, 0, 0); return x2.getImageData(0, 0, W2, H2).data; };
        const m6 = mean(6), m30 = mean(30), na = nzFine(W2, H2, .75, seed + i * 11), nb = nzFine(W2, H2, 1.8, seed + i * 13), ne = nzFine(W2, H2, .9, seed + i * 17);
        const ink = nzHex(s.image.stipple.ink), pap = nzHex(s.image.stipple.paper), gam = s.image.stipple.light ?? .95;
        const lum = (a, q) => (a[q] * .3 + a[q + 1] * .59 + a[q + 2] * .11) / 255;
        const out = mk(W2, H2), ox = out.getContext('2d'), oi = ox.createImageData(W2, H2), o = oi.data;
        for (let p = 0; p < N; p++) {
          const q = p * 4, al = d[q + 3] / 255; if (al < .04 || al <= nzU(ne[p]) * .9 + .05) continue;   // a grainy edge, not a cut one
          const L = lum(d, q), L2 = Math.pow(Math.max(0, Math.min(1, (L + 1.1 * (L - lum(m6, q)) + .5 * (L - lum(m30, q)) - .08) / .84)), gam);
          const c = L2 > nzU((.7 * na[p] + .3 * nb[p]) / .76) ? pap : ink;
          o[q] = c[0]; o[q + 1] = c[1]; o[q + 2] = c[2]; o[q + 3] = 255;
        }
        ox.putImageData(oi, 0, 0); P.photos[i] = out;
      }
      if (s.image?.ink || s.image?.halftone) {   // one ink and/or a halftone screen: coverage from darkness
        const ph = P.photos[i], vec = /^data:image\/svg/.test(s.image.src);
        const k = vec ? 2000 / Math.max(ph.width || 1, ph.height || 1) : Math.min(1, 2000 / Math.max(ph.width, ph.height));
        const W2 = Math.max(1, Math.round((ph.width || 1) * k)), H2 = Math.max(1, Math.round((ph.height || 1) * k));
        const src = mk(W2, H2), sx = src.getContext('2d', { willReadFrequently: true }); sx.drawImage(ph, 0, 0, W2, H2);
        const d = sx.getImageData(0, 0, W2, H2).data, out = mk(W2, H2), ox = out.getContext('2d');
        const ink = s.image.ink ? [1, 3, 5].map(j => parseInt(s.image.ink.slice(j, j + 2), 16)) : null;
        // the drawing's own box (where it has ink), for shading
        let bx0 = W2, by0 = H2, bx1 = 0, by1 = 0;
        if (s.image.shaded) for (let y = 0; y < H2; y += 4) for (let x = 0; x < W2; x += 4) if (d[(y * W2 + x) * 4 + 3] > 40) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
        const bw = Math.max(1, bx1 - bx0), bh = Math.max(1, by1 - by0);
        const cover = s.image.shaded
          ? (q) => { const a = d[q + 3] / 255; if (a < .1) return 0; const p = q / 4, x = (p % W2 - bx0) / bw, y = ((p / W2 | 0) - by0) / bh;
              const t = Math.hypot(x - .28, y - .25) / 1.0, e = Math.max(0, Math.hypot(x - .5, y - .5) - .38) * 2.2;   // far from the light, and near the rim
              return a * Math.min(1, .06 + Math.pow(Math.min(1, t), 1.5) * .85 + e); }
          : (q) => (1 - (d[q] * .299 + d[q + 1] * .587 + d[q + 2] * .114) / 255) * (d[q + 3] / 255);
        if (s.image.halftone) {
          // the grid is measured in the piece's pixels: as many cells across the picture as its printed width allows
          const rw = (s.image.rect || [0, 0, w])[2] || w, cell = Math.max(2, s.image.halftone * W2 / rw), ang = 15 * Math.PI / 180, ca = Math.cos(ang), sa = Math.sin(ang);
          const R = Math.hypot(W2, H2);
          for (let u = -R; u < R; u += cell) for (let v = -R; v < R; v += cell) {
            const x = u * ca - v * sa + W2 / 2, y = u * sa + v * ca + H2 / 2;
            if (x < 0 || y < 0 || x >= W2 || y >= H2) continue;
            const q = ((y | 0) * W2 + (x | 0)) * 4, c = ink ? cover(q) : cover(q) || (d[q + 3] / 255) * .0;
            if (c < .03) continue;
            const r = cell * .5 * Math.sqrt(Math.min(1, c)) * 1.15;
            ox.fillStyle = ink ? `rgb(${ink})` : `rgb(${d[q]},${d[q + 1]},${d[q + 2]})`;
            ox.beginPath(); ox.arc(x, y, r, 0, 6.2832); ox.fill();
          }
        } else {
          const im = ox.createImageData(W2, H2), o = im.data;
          for (let q = 0; q < d.length; q += 4) { o[q] = ink[0]; o[q + 1] = ink[1]; o[q + 2] = ink[2]; o[q + 3] = Math.round(cover(q) * 255); }
          ox.putImageData(im, 0, 0);
        }
        P.photos[i] = out;
      }
      if (s.op === 'grain' && !P.grain) {  // one seeded tile of noise per face
        const gc = mk(256, 256), gx = gc.getContext('2d'), gi = gx.createImageData(256, 256), gr = rng(seed + 4242);
        for (let q = 0; q < gi.data.length; q += 4) { const v = gr() * 255; gi.data[q] = gi.data[q + 1] = gi.data[q + 2] = v; gi.data[q + 3] = 255; }
        gx.putImageData(gi, 0, 0); P.grain = gc;
      }
      if (s.op === 'texture') {           // a texture, made once (or four times, for one that boils), the size of the piece
        const p = s.params || {}, n = p.alive ? 4 : 1, img = p.src ? await load(p.src) : null;
        (P.texture ||= {})[i] = [];
        for (let v = 0; v < n; v++) P.texture[i].push(makeTexture(p, w, h, seed + i * 61 + v * 977 + (p.seed || 0) * 13, img));
      }
      if (s.op === 'bevel') {               // height from the distance to the edge, through a profile; and where it sits, a soft contact shadow
        const p = s.params || {}, q = 2, W2 = Math.ceil(w / q), H2 = Math.ceil(h / q), N = W2 * H2, sc = mk(W2, H2), sx = sc.getContext('2d', { willReadFrequently: true });
        const mc = mk(w, h); mc.getContext('2d').drawImage(P.masks[i], 0, 0);   // masks are drawn at their own size: crop to the face, then halve
        sx.drawImage(mc, 0, 0, W2, H2); const a0 = sx.getImageData(0, 0, W2, H2).data;
        const inn = new Float64Array(N); for (let k = 0; k < N; k++) inn[k] = a0[k * 4 + 3] > 127 ? 1e12 : 0;
        const dI = edt(inn, W2, H2); let maxIn = 1; for (let k = 0; k < N; k++) maxIn = Math.max(maxIn, Math.sqrt(dI[k]));
        const prof = p.profile || 'round', wd = prof === 'dome' ? maxIn : Math.max(1, (p.width_px || 14) / q), H0 = Math.min(255, (p.height_mm ?? .25) / HMAX * 255);
        const f = { flat: (x) => x, chisel: (x) => x, round: (x) => Math.sin(x * Math.PI / 2), pillow: (x) => 1 - Math.pow(1 - x, 3), dome: (x) => Math.sqrt(1 - (1 - x) * (1 - x)) }[prof] || ((x) => Math.sin(x * Math.PI / 2));
        const im = sx.createImageData(W2, H2), o = im.data;
        for (let k = 0; k < N; k++) { const d = Math.sqrt(dI[k]); if (d <= 0) continue; const v = H0 * f(Math.min(1, d / wd)); o[k * 4] = o[k * 4 + 1] = o[k * 4 + 2] = v; o[k * 4 + 3] = 255; }
        sx.putImageData(im, 0, 0); const hc = mk(w, h), hx = hc.getContext('2d'); hx.imageSmoothingEnabled = true; hx.filter = 'blur(1.2px)'; hx.drawImage(sc, 0, 0, w, h); hx.filter = 'none';   // soften the 8-bit steps
        const ring = mk(w, h), rx = ring.getContext('2d'), rr = Math.max(3, (p.height_mm ?? .25) * 40 + wd * q * .25);
        rx.filter = `blur(${rr}px)`; rx.drawImage(P.masks[i], rr * .25, rr * .5); rx.filter = 'none'; rx.globalCompositeOperation = 'destination-out'; rx.drawImage(P.masks[i], 0, 0);
        (P.tex ||= {})[i] = hc; (P.ao ||= {})[i] = ring;
      }
      if (s.op === 'mottle') {             // soft tone that wanders across the area, like ink soaking into paper
        const p = s.params || {}, sz = p.size || 140, a = nzField(w, h, sz, seed + i * 31), b = nzField(w, h, sz / 4, seed + i * 37);
        const c2 = mk(w, h), x2 = c2.getContext('2d'), im = x2.createImageData(w, h), o = im.data;
        for (let q = 0; q < w * h; q++) { const v = 128 + (a[q] * .65 + b[q] * .35) * 64; o[q * 4] = o[q * 4 + 1] = o[q * 4 + 2] = Math.max(0, Math.min(255, v)); o[q * 4 + 3] = 255; }
        x2.putImageData(im, 0, 0); (P.tex ||= {})[i] = c2;
      }
      if (s.op === 'speck') {              // flecks: a few light and a few dark specks, as on cheap paper
        const p = s.params || {}, r = rng(seed + i * 41), am = p.amount ?? .03, L = nzHex(p.light || '#ffffff'), D = nzHex(p.dark || '#000000');
        const c2 = mk(w, h), x2 = c2.getContext('2d'), im = x2.createImageData(w, h), o = im.data;
        for (let q = 0; q < w * h; q++) { const u = r(); const c = u < am / 2 ? D : u > 1 - am / 2 ? L : null; if (!c) continue; o[q * 4] = c[0]; o[q * 4 + 1] = c[1]; o[q * 4 + 2] = c[2]; o[q * 4 + 3] = c === D ? 150 : 140; }
        x2.putImageData(im, 0, 0); (P.tex ||= {})[i] = c2;
      }
      if (s.op === 'distress') {           // grunge eating in from the area's edges, worst at the corners
        const p = s.params || {}, [bx0, by0, bw, bh] = P.boxes[i] || [0, 0, w, h], wd = p.width || 50, am = p.amount ?? .9, C = nzHex(p.color || '#0d1b22');
        const b1 = nzField(w, h, wd * 3.3, seed + i * 43), b2 = nzField(w, h, wd * .6, seed + i * 47), fn = nzFine(w, h, .9, seed + i * 53);
        const c2 = mk(w, h), x2 = c2.getContext('2d'), im = x2.createImageData(w, h), o = im.data;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const q = y * w + x, dd = Math.max(0, Math.min(x - bx0, bx0 + bw - x, y - by0, by0 + bh - y)), e = Math.exp(-dd / wd);
          const sc = e * 1.9 + .8 * (.6 * b1[q] + .4 * b2[q]) + .25 * fn[q] - 1.6, a = Math.max(0, Math.min(1, sc * 3.5)) * Math.min(1, e * 6) * am;
          if (a <= 0) continue; o[q * 4] = C[0]; o[q * 4 + 1] = C[1]; o[q * 4 + 2] = C[2]; o[q * 4 + 3] = a * 255;
        }
        x2.putImageData(im, 0, 0); (P.tex ||= {})[i] = c2;
      }
      if (s.op === 'spray' && s.kind === 'paint') {
        const p = s.params, sten = mk(w, h), sx = sten.getContext('2d');
        sx.filter = p.soft ? `blur(${Math.max(2, p.away_cm * .8)}px)` : 'none'; sx.drawImage(P.masks[i], 0, 0);
        const coat = sprayCoat(e, s, sten, rng(seed + i * 7919));
        const fin = s.mat.finish, gloss = fin === 'gloss' || fin === 'candy' ? 255 : fin === 'satin' ? 90 : 0;
        const mm = mk(w, h), mx = mm.getContext('2d'); mx.drawImage(coat, 0, 0); mx.globalCompositeOperation = 'source-in';
        mx.fillStyle = rgb(s.mat.metal * 255, s.mat.rough * 255, gloss); mx.fillRect(0, 0, w, h);
        // drips: where the coat is heavy, paint runs down from its lowest edge
        const drips = [];
        if (p.drips) {
          const a = coat.getContext('2d').getImageData(0, 0, w, h).data, dr = rng(seed + i * 31);
          for (let k = 0; k < w / 9; k++) {
            const x = (dr() * w) | 0; let y = -1;
            for (let yy = h - 1; yy > 0; yy--) if (a[(yy * w + x) * 4 + 3] > 150) { y = yy; break; }
            if (y < 0 || dr() < .45) continue;
            drips.push({ x, y: y - 2, len: 18 + dr() ** 2 * 150, wd: 2.5 + dr() * 4.5, delay: dr() * .8 });
          }
        }
        P.coats[i] = { coat, mm, drips, color: s.mat.color };
      }
    }
    // worn / chalky: the area's own paint breaks up (dry chalk, a printed title); every step on that area is eroded
    for (const [i, s] of steps.entries()) if (s.op === 'wear') {
      const p = s.params || {}, fn = nzFine(w, h, .6, seed + i * 97), lo = nzField(w, h, p.size || 10, seed + i * 89), t0 = (p.amount ?? .4) * .45;
      const nc = mk(w, h), nx = nc.getContext('2d'), im = nx.createImageData(w, h), o = im.data, mix = p.mix ?? .45;
      for (let q = 0; q < w * h; q++) o[q * 4 + 3] = Math.max(0, Math.min(255, (nzU((1 - mix) * fn[q] + mix * lo[q]) - t0) * 1.9 * 255));
      nx.putImageData(im, 0, 0);
      for (const [j, t] of steps.entries()) if (j !== i && t.op !== 'wear' && t.mask === s.mask) {
        const m2 = mk(w, h), mx = m2.getContext('2d'); mx.drawImage(P.masks[j], 0, 0); mx.globalCompositeOperation = 'destination-in'; mx.drawImage(nc, 0, 0); P.masks[j] = m2;
      }
    }
    // the shadow is the silhouette blurred by height; the maps are colour, material, height up, height down,
    // silhouette, shadow and flakes (glitter and metal flake density and size)
    // a flat piece is drawn from its colour and silhouette alone, so its other maps are 1 by 1: a full-frame flat
    // background then costs two maps, not seven (an ink sticker casts no shadow either; in a flat piece only a lifted
    // thing does: "up 4 mm" or "lifted")
    const lite = !!e.flat, ink = e.body.color === 'none';
    let sh = mk(1, 1);
    if (!(lite && (ink || !e.lifted))) { sh = mk(w + 160, h + 160); const shx = sh.getContext('2d');
      shx.filter = `blur(${2 + e.up_mm * PXMM * .9}px)`; shx.translate(80, 80); shx.fill(P.shape); }
    P.maps = [0, 0, 0, 0, 0, 0, 0, 0].map((_, i) => lite && i !== 0 && i !== 4 ? mk(1, 1) : mk(w, h)); P.maps[5] = sh;
    const o = P.maps[4].getContext('2d'); if (e.body.color !== 'none') { o.fillStyle = '#fff'; o.fill(P.shape); }
    return P;
  }

  // how much of a timed coat has been sprayed, as a mask that follows the gun; and where the gun is
  function reveal(P, s, prog) {
    const [w, h] = P.e.size, rv = mk(w, h), r = rv.getContext('2d'), p = s.params, sigma = Math.max(8, p.away_cm * PXMM * 1.5);
    let gun = null;
    if (/top|bottom/.test(p.sweep)) {
      const cx = /right/.test(p.sweep) ? w : 0, cy = /bottom/.test(p.sweep) ? h : 0, R = Math.hypot(w, h) * 1.15 * prog;
      const g = r.createRadialGradient(cx, cy, Math.max(0, R - sigma * 1.2), cx, cy, R + 1);
      g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); r.fillStyle = g; r.fillRect(0, 0, w, h);
      const ang = .55 + Math.sin(prog * 18) * .5; gun = [cx + (cx ? -1 : 1) * Math.cos(ang) * R * .9, cy + (cy ? -1 : 1) * Math.sin(ang) * R * .9];
    } else {
      const vert = p.sweep === 'vertical', L = vert ? w : h, A = vert ? h : w, rows = Math.max(1, Math.ceil(L / (sigma * .9))), rh = L / rows;
      r.fillStyle = '#fff'; r.filter = `blur(${Math.min(14, sigma * .25)}px)`;
      for (let i = 0; i < rows; i++) {
        const rp = Math.max(0, Math.min(1, prog * rows - i)); if (!rp) continue;
        const ltr = i % 2 === 0, len = rp * (A + 40), x0 = ltr ? -20 : A + 20 - len;
        if (vert) r.fillRect(i * rh - 6, x0, rh + 12, len); else r.fillRect(x0, i * rh - 6, len, rh + 12);
        if (rp < 1) { const at = ltr ? x0 + len : x0; gun = vert ? [i * rh + rh / 2, at] : [at, i * rh + rh / 2]; }
      }
    }
    return { rv, gun };
  }

  // compose a face at time t into its seven maps
  // ── fields (docs/fields.md): a value across the whole piece, made from a shape, painted through a colour ramp ──
  // kinds: blurred (the shape, blurred: round and soft far away), distance (bands that keep the outline's shape),
  // radial (circles from the shape's middle), linear (straight bands at an angle). Worked at half size.
  function edt1(f, n, d, v, z) {
    let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
    for (let q = 1; q < n; q++) { let s; do { const r = v[k]; s = ((f[q] + q * q) - (f[r] + r * r)) / (2 * q - 2 * r); } while (s <= z[k] && --k >= 0); k++; v[k] = q; z[k] = s; z[k + 1] = 1e20; }
    k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const r = v[k]; d[q] = (q - r) * (q - r) + f[r]; }
  }
  function edt(grid, W2, H2) {
    const n = Math.max(W2, H2), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1), out = new Float64Array(grid);
    for (let x = 0; x < W2; x++) { for (let y = 0; y < H2; y++) f[y] = out[y * W2 + x]; edt1(f, H2, d, v, z); for (let y = 0; y < H2; y++) out[y * W2 + x] = d[y]; }
    for (let y = 0; y < H2; y++) { for (let x = 0; x < W2; x++) f[x] = out[y * W2 + x]; edt1(f, W2, d, v, z); for (let x = 0; x < W2; x++) out[y * W2 + x] = d[x]; }
    return out;
  }
  // the field: 0 in the shape, rising to 1 at "reach" (blurred: where the blur has died away), and "inside" (0..1, deep in the shape)
  function makeField(mask, w, h, p) {
    const q = 2, W2 = Math.ceil(w / q), H2 = Math.ceil(h / q), N = W2 * H2, sc = mk(W2, H2), sx = sc.getContext('2d', { willReadFrequently: true });
    const val = new Float32Array(N), deep = new Float32Array(N), kind = p.kind || 'blurred';
    const alpha = (blur) => { sx.clearRect(0, 0, W2, H2); sx.filter = blur ? `blur(${blur / q}px)` : 'none'; sx.drawImage(mask, 0, 0, W2, H2); sx.filter = 'none'; return sx.getImageData(0, 0, W2, H2).data; };
    const a0 = alpha(0);
    // how deep inside the shape each point is (for the shape's own colour and the wave starting from its middle)
    const inn = new Float64Array(N); for (let i = 0; i < N; i++) inn[i] = a0[i * 4 + 3] > 127 ? 1e12 : 0;
    const dI = edt(inn, W2, H2); let maxIn = 1; for (let i = 0; i < N; i++) maxIn = Math.max(maxIn, Math.sqrt(dI[i]));
    for (let i = 0; i < N; i++) deep[i] = Math.sqrt(dI[i]) / maxIn;
    if (kind === 'blurred') {
      // the distance out from the shape, then blurred: bands hug the shape close by and round off further out
      const out = new Float64Array(N); for (let i = 0; i < N; i++) out[i] = a0[i * 4 + 3] > 127 ? 0 : 1e12;
      const dO = edt(out, W2, H2); let mx = 1; for (let i = 0; i < N; i++) mx = Math.max(mx, Math.sqrt(dO[i]));
      const g = mk(W2, H2), gx = g.getContext('2d', { willReadFrequently: true }), gi = gx.createImageData(W2, H2);
      for (let i = 0; i < N; i++) { const v = Math.round(Math.sqrt(dO[i]) / mx * 255); gi.data[i * 4] = gi.data[i * 4 + 1] = gi.data[i * 4 + 2] = v; gi.data[i * 4 + 3] = 255; }
      gx.putImageData(gi, 0, 0);
      const bl = mk(W2, H2), bx = bl.getContext('2d', { willReadFrequently: true }), pad = Math.ceil((p.blur || 120) / q * 2);
      // pad by repeating the edge so the blur does not pull the borders toward black
      bx.filter = `blur(${(p.blur || 120) / q}px)`; const big = mk(W2 + 2 * pad, H2 + 2 * pad), gg = big.getContext('2d');
      gg.drawImage(g, pad, pad); gg.drawImage(g, 0, 0, 1, H2, 0, pad, pad, H2); gg.drawImage(g, W2 - 1, 0, 1, H2, W2 + pad, pad, pad, H2);
      gg.drawImage(big, 0, pad, W2 + 2 * pad, 1, 0, 0, W2 + 2 * pad, pad); gg.drawImage(big, 0, pad + H2 - 1, W2 + 2 * pad, 1, 0, pad + H2, W2 + 2 * pad, pad);
      bx.drawImage(big, -pad, -pad); bx.filter = 'none';
      const bd = bx.getImageData(0, 0, W2, H2).data; let bmx = 1; for (let i = 0; i < N; i++) bmx = Math.max(bmx, bd[i * 4]);
      for (let i = 0; i < N; i++) val[i] = a0[i * 4 + 3] > 127 ? 0 : Math.pow(bd[i * 4] / bmx, p.curve ?? .8);
    } else if (kind === 'scaled') {
      // echoes: the shape scaled up round its middle, again and again; each ring keeps the shape's own outline (a heart's dip, a spade's point)
      let sx0 = 0, sy0 = 0, n0 = 0; for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) if (a0[(y * W2 + x) * 4 + 3] > 127) { sx0 += x; sy0 += y; n0++; }
      const cx = n0 ? sx0 / n0 : W2 / 2, cy = n0 ? sy0 / n0 : H2 / 2, A = 1440, Rt = new Float32Array(A), far = Math.hypot(W2, H2);
      for (let k = 0; k < A; k++) { const an = k / A * 2 * Math.PI, dx = Math.cos(an), dy = Math.sin(an); let r = 0, last = 0;
        for (r = 0; r < far; r += .5) { const x = Math.round(cx + dx * r), y = Math.round(cy + dy * r); if (x < 0 || y < 0 || x >= W2 || y >= H2) break; if (a0[(y * W2 + x) * 4 + 3] > 127) last = r; }
        Rt[k] = Math.max(1, last); }
      // smooth the outline a little, so thin parts (a stem) do not make spikes
      const Rs = new Float32Array(A), sm = Math.round(A * (p.smooth ?? .035)); for (let k = 0; k < A; k++) { let m = 0, wsum = 0; for (let j = -sm; j <= sm; j++) { const wgt = 1 - Math.abs(j) / (sm + 1); m += Rt[(k + j + A) % A] * wgt; wsum += wgt; } Rs[k] = Math.min(Rt[k], m / wsum) * .5 + m / wsum * .5; }
      let mx = 0; const raw = new Float32Array(N);
      for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) { const i = y * W2 + x, an = Math.atan2(y - cy, x - cx), k = Math.round(((an / (2 * Math.PI)) + 1) % 1 * A) % A;
        raw[i] = Math.max(0, Math.hypot(x - cx, y - cy) / Rs[k] - 1); if (raw[i] > mx) mx = raw[i]; }
      for (let i = 0; i < N; i++) val[i] = a0[i * 4 + 3] > 127 ? 0 : Math.max(1e-4, Math.pow(raw[i] / (mx || 1), p.curve ?? .8));
    } else if (kind === 'distance') {
      const out = new Float64Array(N); for (let i = 0; i < N; i++) out[i] = a0[i * 4 + 3] > 127 ? 0 : 1e12;
      const dO = edt(out, W2, H2), reach = (p.reach_px || Math.hypot(w, h) / 2) / q; for (let i = 0; i < N; i++) val[i] = Math.min(1.5, Math.sqrt(dO[i]) / reach);
    } else {
      let sx0 = 0, sy0 = 0, n0 = 0; for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) if (a0[(y * W2 + x) * 4 + 3] > 127) { sx0 += x; sy0 += y; n0++; }
      const cx = n0 ? sx0 / n0 : W2 / 2, cy = n0 ? sy0 / n0 : H2 / 2, R = Math.hypot(W2, H2) / 2, an = (p.angle ?? 90) * Math.PI / 180;
      for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) { const i = y * W2 + x;
        val[i] = kind === 'radial' ? Math.hypot(x - cx, y - cy) / R : (((x - cx) * Math.cos(an) + (y - cy) * Math.sin(an)) / R + 1) / 2; }
    }
    // seeded noise, for dithered band edges (the printed, risograph look)
    const noise = new Float32Array(N); let sd = 9; for (let i = 0; i < N; i++) { sd = (sd * 16807) % 2147483647; noise[i] = sd / 2147483647 - .5; }
    return { W2, H2, val, deep, noise, canvas: sc, img: sx.createImageData(W2, H2) };
  }
  const fClamp = (x) => Math.max(0, Math.min(1, x)), fEase = (k) => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  const fHex = (c) => { c = String(c).replace('#', ''); if (c.length === 3) c = c.split('').map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16)); };
  // how far the colours have moved by time t, in colours: flowing (steady), waves (a push, then a rest), and waves sent by rules
  const fieldPhase = (e, p, t) => {
    if (!S.video) return 0; let ph = 0;
    // "every P s": the colours go round once every P seconds (a wave eases each round; a flow is steady)
    if (p.every) { const k = t / p.every; ph = p.motion === 'flow' ? k : Math.floor(k) + fEase(fClamp((k - Math.floor(k)) / (p.push ?? 1))); }
    for (const r of e.rings || []) if (t > r.t0) ph += fEase(fClamp((t - r.t0) / (r.dur || .6))) / p.colors.length;
    return ph * p.colors.length * (p.by ?? 1) * (p.inward ? -1 : 1);
  };
  function paintField(F, p, phase) {
    const C = p.colors.map(fHex), n = C.length, reach = p.reach ?? 2.5, steps = p.steps || 0, gr = p.grain ?? 0, d = F.img.data, IN = p.inside ? fHex(p.inside) : null;
    for (let i = 0; i < F.val.length; i++) {
      // where in the ramp this point is: the shape's middle first, out to "reach" colours away at the far edge
      let u = F.val[i] > 0 ? (p.lag || 0) + F.val[i] * reach : -F.deep[i] * (p.depth ?? .35) * reach;   // lag: the glow follows the shape a few colours behind
      if (gr) u += F.noise[i] * gr;
      if (steps) u = Math.floor(u * steps / reach) * reach / steps;
      u = phase - u;   // the colours come out of the shape in the order they are written
      const f = ((u % n) + n) % n, i0 = Math.floor(f), fr = f - i0, c0 = C[i0], c1 = C[(i0 + 1) % n], j = i * 4;
      let r = c0[0] + (c1[0] - c0[0]) * fr, g = c0[1] + (c1[1] - c0[1]) * fr, b = c0[2] + (c1[2] - c0[2]) * fr;
      if (IN && F.val[i] === 0) { r = IN[0]; g = IN[1]; b = IN[2]; }
      d[j] = r; d[j + 1] = g; d[j + 2] = b; d[j + 3] = 255;
    }
    F.canvas.getContext('2d').putImageData(F.img, 0, 0);
    return F.canvas;
  }
  // reveal orders (packs/motion.js), 0..1 per point, -1 outside: letters and words from the gaps between columns
  // (line by line), the line itself by the distance travelled along it from where it starts
  const ORDERS = new WeakMap();
  function orderOf(mask, r, w, h) {
    const key = r.by + (r.from || ''); let byKey = ORDERS.get(mask); if (!byKey) ORDERS.set(mask, byKey = {}); if (byKey[key]) return byKey[key];
    const q = 2, W2 = Math.ceil(w / q), H2 = Math.ceil(h / q), c2 = mk(W2, H2), x2 = c2.getContext('2d', { willReadFrequently: true });
    x2.drawImage(mask, 0, 0, w, h, 0, 0, W2, H2); const a = x2.getImageData(0, 0, W2, H2).data, N = W2 * H2, inside = (k) => a[k * 4 + 3] > 40;
    const order = new Float32Array(N).fill(-1); let soft = .08;
    if (r.by === 'path') {
      const dist = new Int32Array(N).fill(-1), queue = new Int32Array(N); let qh = 0, qt = 0, seed = -1, best = Infinity;
      for (let k = 0; k < N; k++) if (inside(k)) { const x = k % W2, y = (k / W2) | 0, sc = r.from === 'right' ? -x : r.from === 'top' ? y : r.from === 'bottom' ? -y : x * 4 + y; if (sc < best) { best = sc; seed = k; } }
      if (seed < 0) return byKey[key] = { order, size: [W2, H2], soft };
      // every separate piece starts from its own first point, in reading order
      const starts = [seed]; for (let k = 0; k < N; k++) if (inside(k) && k !== seed) starts.push(k);
      let maxD = 1;
      for (const s0 of starts) { if (dist[s0] >= 0) continue; dist[s0] = 0; queue[qt++] = s0;
        while (qh < qt) { const k = queue[qh++], x = k % W2, y = (k / W2) | 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W2 || ny >= H2) continue; const n = ny * W2 + nx; if (dist[n] >= 0 || !inside(n)) continue; dist[n] = dist[k] + 1; maxD = Math.max(maxD, dist[n]); queue[qt++] = n; } } }
      for (let k = 0; k < N; k++) if (dist[k] >= 0) order[k] = dist[k] / maxD; soft = .04;
    } else {
      // lines: bands of rows with ink; in each, runs of columns with ink (letters), merged across small gaps (words)
      const rows = []; let y0 = -1; for (let y = 0; y <= H2; y++) { let any = false; if (y < H2) for (let x = 0; x < W2; x++) if (inside(y * W2 + x)) { any = true; break; } if (any && y0 < 0) y0 = y; if (!any && y0 >= 0) { rows.push([y0, y]); y0 = -1; } }
      const units = [];
      for (const [ya, yb] of rows) {
        let runs = [], x0 = -1; for (let x = 0; x <= W2; x++) { let any = false; if (x < W2) for (let y = ya; y < yb; y++) if (inside(y * W2 + x)) { any = true; break; } if (any && x0 < 0) x0 = x; if (!any && x0 >= 0) { runs.push([x0, x]); x0 = -1; } }
        if (r.by === 'word') { const gap = Math.max(3, (yb - ya) * .28), m2 = []; for (const rn of runs) { const L = m2[m2.length - 1]; if (L && rn[0] - L[1] < gap) L[1] = rn[1]; else m2.push([...rn]); } runs = m2; }
        for (const [xa, xb] of runs) units.push([xa, xb, ya, yb]);
      }
      const n = Math.max(1, units.length); soft = Math.min(.5, 1.6 / n);
      units.forEach(([xa, xb, ya, yb], i) => { for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { const k = y * W2 + x; if (inside(k)) order[k] = i / n; } });
      return byKey[key] = { order, size: [W2, H2], soft, units: units.map(([xa, xb, ya, yb]) => [xa * q - 1, ya * q - 1, (xb - xa) * q + 2, (yb - ya) * q + 2]) };
    }
    return byKey[key] = { order, size: [W2, H2], soft };
  }
  // easings (before the faces are built: text animators use them)
  const clamp = (x) => Math.max(0, Math.min(1, x)), easeIO = (k) => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  const easeOutBack = (k) => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2), easeIn = (k) => k * k * k;
  const EASE = {
    linear: (k) => k, 'ease-in': easeIn, 'ease-out': (k) => 1 - Math.pow(1 - k, 3), overshoot: easeOutBack,
    bounce: (k) => { const n = 7.5625, d = 2.75; return k < 1 / d ? n * k * k : k < 2 / d ? n * (k -= 1.5 / d) * k + .75 : k < 2.5 / d ? n * (k -= 2.25 / d) * k + .9375 : n * (k -= 2.625 / d) * k + .984375; },
    elastic: (k) => k === 0 || k === 1 ? k : Math.pow(2, -10 * k) * Math.sin((k * 10 - .75) * 2.0944) + 1,
  };
  // more easings and the springs: Motion Canvas's (web/timing.js); "spring-plop" etc. A spring past 4 s settles smoothly to rest
  const TM = window.GT_TIMING || { ease: {}, springs: {} };
  const easeOf = (n) => EASE[n] || TM.ease[n] || (n?.startsWith('spring-') && TM.springs[n.slice(7)] ? ((sp) => (k) => { const f = sp.dur > 4 ? 4 / sp.dur : 1, v = sp.at(k * f); return f < 1 ? v + (1 - v) * Math.pow(Math.max(0, (k - .8) / .2), 2) : v; })(TM.springs[n.slice(7)]) : null) || easeIO;
  // text units for animators: each letter, word or line of the mask, cut along its glyph outlines (widened by a little),
  // added up (not laid over) so the cuts share the soft edges between them exactly and put back together without seams;
  // with its pivot (box centre), box, baseline, glyphs, and place in its line from the middle (for "apart")
  const CUTS = new WeakMap();
  function cutUnits(mask, G, by, em, w, h) {
    let M = CUTS.get(mask); if (!M) CUTS.set(mask, M = {}); if (M[by]) return M[by];
    const key = by === 'letter' ? (g, i) => i : by === 'word' ? (g) => g.word : (g) => g.line, groups = new Map();
    G.forEach((g, i) => { const k = key(g, i); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); });
    const pad = Math.max(5, em * .28), taken = mk(w, h), tk = taken.getContext('2d'), reg = mk(w, h), rg = reg.getContext('2d'), units = [];
    // every letter's own ink is its own; only what lies outside all the letters (an outline, a glow) goes to the nearest
    // (a letter's own: its outline widened by 1.5 px, so its soft edge is all its own)
    const core = (k2, p2) => { k2.fill(p2); k2.lineWidth = 3; k2.stroke(p2); };
    const fills = mk(w, h), fx2 = fills.getContext('2d'); fx2.fillStyle = fx2.strokeStyle = '#fff'; core(fx2, new Path2D(G.map(g => g.d).join('')));
    tk.globalCompositeOperation = 'lighter';
    for (const gs of groups.values()) {
      const path = new Path2D(gs.map(i => G[i].d).join('')), bx = [Math.min(...gs.map(i => G[i].box[0])), Math.min(...gs.map(i => G[i].box[1])), Math.max(...gs.map(i => G[i].box[2])), Math.max(...gs.map(i => G[i].box[3]))];
      rg.globalCompositeOperation = 'copy'; rg.fillStyle = '#fff'; rg.strokeStyle = '#fff'; rg.lineWidth = pad * 2; rg.lineJoin = 'round'; rg.clearRect(0, 0, w, h); rg.fill(path); rg.globalCompositeOperation = 'source-over'; rg.stroke(path);
      rg.globalCompositeOperation = 'destination-out'; rg.drawImage(fills, 0, 0);
      rg.globalCompositeOperation = 'lighter'; core(rg, path);   // added, not laid over, so soft edges sum to one
      rg.globalCompositeOperation = 'destination-out'; rg.drawImage(taken, 0, 0);
      tk.drawImage(reg, 0, 0);
      const x0 = Math.max(0, Math.floor(bx[0] - pad - 2)), y0 = Math.max(0, Math.floor(bx[1] - pad - 2)), x1 = Math.min(w, Math.ceil(bx[2] + pad + 2)), y1 = Math.min(h, Math.ceil(bx[3] + pad + 2));
      const cw = Math.max(1, x1 - x0), ch = Math.max(1, y1 - y0), cv = mk(cw, ch), cx = cv.getContext('2d');
      cx.drawImage(mask, x0, y0, cw, ch, 0, 0, cw, ch); cx.globalCompositeOperation = 'destination-in'; cx.drawImage(reg, x0, y0, cw, ch, 0, 0, cw, ch);
      units.push({ g: gs, cv, x: x0, y: y0, box: bx, p: [(bx[0] + bx[2]) / 2, (bx[1] + bx[3]) / 2], base: G[gs[0]].o[1], line: G[gs[0]].line });
    }
    // place in the line, from its middle: -2 -1 0 1 2
    const lines = new Map(); units.forEach(u => { if (!lines.has(u.line)) lines.set(u.line, []); lines.get(u.line).push(u); });
    for (const us of lines.values()) us.forEach((u, k) => u.tc = by === 'line' ? 0 : k - (us.length - 1) / 2);
    const rest = mk(w, h), rx = rest.getContext('2d'); rx.drawImage(mask, 0, 0); rx.globalCompositeOperation = 'destination-out'; rx.drawImage(taken, 0, 0);
    return M[by] = { units, rest };
  }
  // the order units take turns in: reading order, backwards, from the middle, from the edges, or shuffled (the same each time)
  function rankOf(a, n) {
    const c = (n - 1) / 2, r = [...Array(n).keys()];
    if (a.order === 'backward') return r.map(i => n - 1 - i);
    if (a.order === 'middle') return r.map(i => Math.abs(i - c));
    if (a.order === 'edges') return r.map(i => c - Math.abs(i - c));
    if (a.order === 'random') { const R = rng(1234 + n * 7 + (a.seed || 0)), p = r.slice(); for (let i = n - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } const out = []; p.forEach((u, k) => out[u] = k); return out; }
    return r;
  }
  const rnd01 = (a, b) => { let x = (a * 374761393 + b * 668265263) | 0; x = (x ^ (x >>> 13)) * 1274126177; return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
  // a colour that a finished animator left on the words ("light up … in gold" after it is done): the whole mask in that colour
  function paintsAtRest(mask, A, t) {
    const out = []; for (const a of A) if (a.props.color && a.dir === 'out' && t >= a.end) out.push({ color: a.props.color, cv: mask });
    return out.length ? out : null;
  }
  function compose(P, t) {
    const e = P.e, [w, h] = e.size, B = e.body, rnd = rng(hashStr(e.name) + 99);
    const [col, mr, up, dn, sil, sh, fx, lyr] = P.maps, [c, m, u, d, f, l] = [col, mr, up, dn, fx, lyr].map(k => k.getContext('2d'));
    // finishes: sheen (r), iridescence (g: 1-85 pearl, 86-170 oil-slick, 171-255 holo), brushing (b; its direction in the flake map's b)
    l.globalCompositeOperation = 'source-over'; l.fillStyle = rgb((B.sheen || 0) * 255, 0, (B.aniso || 0) * 255); l.fillRect(0, 0, w, h);
    for (const k of [u, d]) { k.globalCompositeOperation = 'source-over'; k.fillStyle = '#000'; k.fillRect(0, 0, w, h); }
    f.globalCompositeOperation = 'source-over'; f.clearRect(0, 0, w, h);
    const ink = B.color === 'none';
    c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h);
    if (!ink) { c.fillStyle = B.color; c.fillRect(0, 0, w, h); }
    m.fillStyle = rgb(B.metal * 255, B.rough * 255, 0); m.fillRect(0, 0, w, h);
    if (e.aged > 0) {
      for (let k = 0; k < 14; k++) { const x = rnd() * w, y = rnd() * h, r = 20 + rnd() * w * .35, g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(150,110,50,${.12 * e.aged})`); g.addColorStop(1, 'rgba(150,110,50,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
      const v = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .3, w / 2, h / 2, Math.max(w, h) * .75);
      v.addColorStop(0, 'rgba(120,85,40,0)'); v.addColorStop(1, `rgba(120,85,40,${.35 * e.aged})`); c.fillStyle = v; c.fillRect(0, 0, w, h);
    }
    const tmp = mk(w, h), tx = tmp.getContext('2d');
    // a layer being revealed: its mask wiped in from a side (as if drawn or written) or faded in
    const revealed = (mask, r) => {
      if (!r || !S.video) return mask;
      const pr = Math.max(0, Math.min(1, (t - r.t0) / r.dur));
      if (r.style && r.by !== 'path') {   // letters (or words) that move: each drawn from the shape on its own, then moved
        if (r.style !== 'wave' && pr >= 1) return mask; if (r.style !== 'wave' && pr <= 0) return null;
        const O = orderOf(mask, { ...r, by: r.by || 'letter' }, w, h), U = O.units || [], n = Math.max(1, U.length), soft = Math.min(.6, 2.4 / n);
        const out = mk(w, h), ox = out.getContext('2d'), eo = (k) => 1 - Math.pow(1 - k, 3), back = (k) => 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2);
        U.forEach(([x, y, uw, uh], i) => {
          let k = r.style === 'wave' ? 1 : Math.max(0, Math.min(1, (pr * (1 + soft) - i / n) / soft)); if (k <= 0) return;
          let dx = 0, dy = 0, sc = 1, al = Math.min(1, k * 2.5);
          if (r.style === 'rise') dy = (1 - eo(k)) * uh * .9; else if (r.style === 'drop') dy = -(1 - eo(k)) * uh * .9;
          else if (r.style === 'slide') dx = (1 - eo(k)) * uh * .8; else if (r.style === 'pop') { sc = Math.max(.01, back(k)); al = Math.min(1, k * 4); }
          else if (r.style === 'wave') { dy = Math.sin((t - r.t0) * 6.2832 * (r.speed ?? .8) - i * .55) * (r.amp ?? uh * .12); al = 1; }
          ox.globalAlpha = al; ox.drawImage(mask, x, y, uw, uh, x + dx + uw * (1 - sc) / 2, y + dy + uh * (1 - sc) / 2, uw * sc, uh * sc);
        });
        return out;
      }
      if (pr >= 1) return mask; if (pr <= 0) return null;
      if (r.by) {   // in the shape's own order: letters, words, or along the line
        const O = orderOf(mask, r, w, h), [W2, H2] = O.size, oc = mk(W2, H2), ox2 = oc.getContext('2d'), im = ox2.createImageData(W2, H2), d2 = im.data, soft = O.soft;
        for (let k = 0; k < W2 * H2; k++) { const o2 = O.order[k]; if (o2 < 0) continue; d2[k * 4 + 3] = 255 * Math.max(0, Math.min(1, (pr * (1 + soft) - o2) / soft)); }
        ox2.putImageData(im, 0, 0);
        const out = mk(w, h), ox = out.getContext('2d'); ox.drawImage(mask, 0, 0); ox.globalCompositeOperation = 'destination-in'; ox.imageSmoothingEnabled = true; ox.drawImage(oc, 0, 0, w, h); return out;
      }
      const out = mk(w, h), ox = out.getContext('2d'); ox.drawImage(mask, 0, 0); ox.globalCompositeOperation = 'destination-in';
      if (r.from === 'fade') { ox.globalAlpha = pr; ox.fillStyle = '#fff'; ox.fillRect(0, 0, w, h); return out; }
      const horiz = /left|right/.test(r.from), L = horiz ? w : h, edge = 40, pos = pr * (L + edge) - edge;
      const g = horiz ? ox.createLinearGradient(0, 0, w, 0) : ox.createLinearGradient(0, 0, 0, h);
      const a = Math.max(0, Math.min(1, pos / L)), b = Math.max(0, Math.min(1, (pos + edge) / L));
      const fwd = /left|top/.test(r.from);
      if (fwd) { g.addColorStop(0, '#fff'); g.addColorStop(a, '#fff'); g.addColorStop(b, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,0)'); }
      else { g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1 - b, 'rgba(255,255,255,0)'); g.addColorStop(1 - a, '#fff'); g.addColorStop(1, '#fff'); }
      ox.fillStyle = g; ox.fillRect(0, 0, w, h); return out;
    };
    // a part that moves on its own (packs/parts.js): its timed moves and turns add up, then its swings; the mask is
    // turned round each pivot and shifted, so whatever paints it (fill, outline, shadow) goes with it
    const moved = (mask, M, t) => {
      let dx = 0, dy = 0; const turns = [];
      for (const k of M.moves) { const e = (k.ease ? easeOf(k.ease) : easeIO)(clamp((t - k.t0) / Math.max(.001, k.dur)));
        if (k.by) { dx += k.by[0] * e; dy += k.by[1] * e; } if (k.turn) turns.push([k.turn * e, k.around]); }
      for (const l of M.loops) { if (t < l.t0 || (l.dur != null && t > l.t0 + l.dur)) continue;
        const go = l.while ? movingAt(l.while, t) : 1; if (go <= 0) continue;
        const ramp = go *  Math.min(1, (t - l.t0) / Math.min(.25, l.period / 2), l.dur != null ? (l.t0 + l.dur - t) / Math.min(.25, l.period / 2) : 1);
        turns.push([l.amp * ramp * Math.sin(6.2832 * ((t - l.t0) / l.period + (l.phase || 0))), l.around]); }
      if (!dx && !dy && !turns.some(([a]) => a)) return mask;
      const out = mk(w, h), o = out.getContext('2d'); o.translate(dx, dy);
      for (const [a, [px, py]] of turns) { o.translate(px, py); o.rotate(a * Math.PI / 180); o.translate(-px, -py); }
      o.drawImage(mask, 0, 0); return out;
    };
    // text animators (packs/animate.js): the mask cut into its letters, words or lines (each glyph's outline, widened a
    // little so outlines and glows go with it; where widened letters meet, the earlier letter keeps the overlap), then
    // each unit moved, turned, scaled, faded and blurred by every animator at time t. Colours come back as paints.
    const animated = (mask, s) => {
      const A = s.anims, em = s.em || 60, G = s.glyphs;
      const live = A.some(a => a.dir === 'loop' || (a.dir === 'in' ? t < a.end : t > a.t0));
      if (!live || !S.video) return { mask: A.some(a => a.dir === 'out' && t >= a.end && (a.props.opacity === 0)) && A.every(a => a.dir !== 'in' || t >= a.end) ? null : mask, paints: S.video ? paintsAtRest(mask, A, t) : null };
      const out = mk(w, h), ox = out.getContext('2d'), paints = new Map(); ox.globalCompositeOperation = 'lighter';   // cuts add back up (see cutUnits)
      const byU = {};   // units per kind, cut once per mask
      const unitsBy = (by) => byU[by] ||= cutUnits(mask, G, by, em, w, h);
      const base = unitsBy(A[0].by), N = base.units.length;
      // one state per unit of the first animator's kind; animators of another kind apply through each glyph's unit
      const st = base.units.map(() => ({ dx: 0, dy: 0, sc: 1, sx: 1, sy: 1, turn: 0, skew: 0, al: 1, blur: 0, flip: 0, swing: 0, alt: -1, colors: [] }));
      let cursor = null;
      for (const a of A) {
        const U = unitsBy(a.by).units, n = U.length, P = a.props, E = a.ease === 'step' ? (k) => k > 0 ? 1 : 0 : a.ease === 'linear' ? (k) => k : easeOf(a.ease);
        // an animator of picked letters drives only the units with those letters, and they take turns among themselves
        const sel = a.only ? U.map((u, ui) => u.g.some(g => a.only.includes(g)) ? ui : -1).filter(x => x >= 0) : U.map((u, ui) => ui), rs = rankOf(a, sel.length), rank = [];
        sel.forEach((ui, k) => rank[ui] = rs[k]);
        sel.forEach((ui) => { const u = U[ui];
          const k = a.dir === 'loop' ? 1 : clamp((t - a.t0 - a.gap * rank[ui]) / Math.max(.001, a.unit));
          let sv, sa;   // how far from rest: for moves (may overshoot), and for fades
          if (a.dir === 'in') { sv = 1 - E(k); sa = 1 - clamp(P.fadeFast ? k * 4 : E(k)); } else if (a.dir === 'out') { sv = E(k); sa = clamp(sv); } else { sv = 1; sa = 0; }
          // which states this unit drives: the same unit, or every unit of the base kind inside it
          const targets = a.by === A[0].by ? [ui] : base.units.map((b, bi) => b.g.some(gi => u.g.includes(gi)) ? bi : -1).filter(x => x >= 0);
          for (const ti of targets) {
            const S2 = st[ti], b = base.units[ti];
            if (a.dir === 'loop') {
              const ph = ui * 1.7 + (a.seed || 0), w2 = (t - a.t0) * 6.2832 * (a.speed || 1);
              if (a.wave) { S2.dy += Math.sin(w2 - ui * .55) * (P.y || em * .12); continue; }
              const nz = (o) => (Math.sin(w2 * 1.0 + ph + o) * .6 + Math.sin(w2 * 1.73 + ph * 2.3 + o) * .4);
              S2.dx += nz(0) * (P.x || 0); S2.dy += nz(11) * (P.y || 0); S2.turn += nz(23) * (P.turn || 0); if (P.scale) S2.sc *= 1 + nz(37) * (P.scale - 1); continue;
            }
            if (P.x) S2.dx += P.x * sv; if (P.y) S2.dy += P.y * sv; if (P.turn) S2.turn += P.turn * sv; if (P.skew) S2.skew += P.skew * sv;
            if (P.track) S2.dx += P.track * sv * b.tc;
            if (P.scale != null) S2.sc *= 1 + (P.scale - 1) * sv; if (P.sx != null) S2.sx *= 1 + (P.sx - 1) * sv; if (P.sy != null) S2.sy *= 1 + (P.sy - 1) * sv;
            if (P.flip) S2.flip += P.flip * sv; if (P.swing) S2.swing += P.swing * sv;
            if (P.blur) S2.blur += P.blur * clamp(Math.abs(sv));
            if (P.opacity != null) S2.al *= 1 - (1 - P.opacity) * sa;
            if (P.color) S2.colors.push([P.color, clamp(a.dir === 'in' ? sa : sv)]);
            if (P.flicker && a.dir !== 'loop') { const on = rnd01(Math.floor(t * 22), ti) < (a.dir === 'in' ? 1 - sa : 1 - sa); S2.al *= k <= 0 && a.dir === 'in' ? 0 : on ? 1 : .12; }
            if (P.scramble && a.dir !== 'loop') { if (a.dir === 'in' && k <= 0) S2.al = 0; else if (k > 0 && k < 1) S2.alt = Math.floor(t * 18 + ti * 7); }
          }
          if (P.cursor && a.dir === 'in' && k > 0) { const r = rank[ui]; if (!cursor || r > cursor.r) cursor = { r, u, done: t >= a.end, end: a.end }; }
        });
      }
      ox.drawImage(base.rest, 0, 0);
      base.units.forEach((u, ui) => {
        const S2 = st[ui]; if (S2.al <= .003) return;
        const sx = S2.sc * S2.sx * Math.cos(S2.swing * Math.PI / 180), sy = S2.sc * S2.sy * Math.cos(S2.flip * Math.PI / 180); if (Math.abs(sx) < .002 || Math.abs(sy) < .002) return;
        const draw = (k2, img) => { k2.save(); k2.globalAlpha = Math.min(1, S2.al); if (S2.blur > .3) k2.filter = `blur(${S2.blur.toFixed(1)}px)`;
          k2.translate(u.p[0] + S2.dx, u.p[1] + S2.dy); if (S2.turn) k2.rotate(S2.turn * Math.PI / 180); if (S2.skew) k2.transform(1, 0, Math.tan(S2.skew * Math.PI / 180), 1, 0, 0); k2.scale(sx, sy); k2.translate(-u.p[0], -u.p[1]);
          img(k2); k2.restore(); };
        const alts = S2.alt >= 0 && u.g.length === 1 && G[u.g[0]].alt?.length ? G[u.g[0]].alt : null;
        const img = alts ? (k2) => { k2.fillStyle = '#fff'; k2.fill(new Path2D(alts[S2.alt % alts.length])); } : (k2) => k2.drawImage(u.cv, u.x, u.y);
        draw(ox, img);
        for (const [col, str] of S2.colors) if (str > .003) { const pc = paints.get(col) || paints.set(col, mk(w, h)).get(col), px = pc.getContext('2d'); px.globalCompositeOperation = 'lighter'; const a0 = S2.al; S2.al = a0 * str; draw(px, img); S2.al = a0; }
      });
      // the typing cursor: after the last letter typed, blinking for a moment once the line is done
      if (cursor && (!cursor.done || (t < cursor.end + 1.6 && Math.floor((t - cursor.end) * 2.4) % 2 === 0))) {
        const b = cursor.u.box; ox.fillStyle = '#fff'; ox.fillRect(b[2] + em * .06, cursor.u.base - em * .74, Math.max(2, em * .07), em * .86);
      }
      return { mask: out, paints: [...paints].map(([color, cv]) => ({ color, cv })) };
    };
    const tint = (mask, fill) => { tx.globalCompositeOperation = 'copy'; tx.drawImage(mask, 0, 0); tx.globalCompositeOperation = 'source-in'; if (typeof fill === 'string') { tx.fillStyle = fill; tx.fillRect(0, 0, w, h); } else fill(tx); return tmp; };
    const put = (k, mask, fill, op = 'source-over', blur = 0, alpha = 1, dx = 0, dy = 0) => { const tt = tint(mask, fill); k.globalCompositeOperation = op; k.globalAlpha = alpha; k.filter = blur ? `blur(${blur}px)` : 'none'; k.drawImage(tt, dx, dy); k.filter = 'none'; k.globalAlpha = 1; k.globalCompositeOperation = 'source-over'; };
    // a gradient across the area's own box: linear at an angle (0 = left to right, 90 = top to bottom) or radial from its centre
    const gradFill = (gr, box) => (g) => {
      const [x, y, bw, bh] = box || [0, 0, w, h], cx = x + bw / 2, cy = y + bh / 2; let G;
      if (gr.radial) G = g.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(bw, bh) / 2);
      else { const a = (gr.angle ?? 90) * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a), half = (Math.abs(ux) * bw + Math.abs(uy) * bh) / 2; G = g.createLinearGradient(cx - ux * half, cy - uy * half, cx + ux * half, cy + uy * half); }
      gr.stops.forEach((c, i) => G.addColorStop(gr.stops.length > 1 ? i / (gr.stops.length - 1) : 0, c));
      g.fillStyle = G; g.fillRect(0, 0, w, h);
    };
    // on paper and card, colour soaks in (it multiplies); on a flat piece colours are exactly as written, so they cover
    const paper = (B.family === 'paper' || B.family === 'card') && !e.flat;
    const mists = [];
    for (const [i, s] of P.steps.entries()) {
      let mask, paints = null; const p = s.params || {};
      if (s.anims) ({ mask, paints } = animated(P.masks[i], s)); else mask = revealed(P.masks[i], s.reveal);
      if (!mask) continue;
      if (s.motion && S.video) mask = moved(mask, s.motion, t);
      switch (s.op) {
        case 'enamel': {
          // a flat colour or a gradient; "opacity" thins it and a blend mode mixes it with what is under it
          const fill = p.gradient ? gradFill(p.gradient, P.boxes[i]) : s.mat.color, al = p.opacity ?? 1;
          const fe = p.feather || 0;
          if (ink) { put(c, mask, fill, p.blend || 'source-over', fe, al); break; }
          if (paper) put(c, mask, fill, p.blend || 'multiply', fe, al);
          else { put(c, mask, fill, p.blend || 'source-over', fe, al); put(m, mask, rgb(0, s.mat.rough * 255, 0), 'source-over', fe, p.blend ? al * .5 : al); }
          break;
        }
        case 'shadow': {
          // the shadow is knocked out under the area itself, so a see-through fill on top is not darkened by its own shadow
          const sc = mk(w, h), sx = sc.getContext('2d'), tt = tint(mask, p.color || '#000');
          sx.filter = `blur(${p.blur ?? 18}px)`; sx.drawImage(tt, p.dx || 0, p.dy ?? 10); sx.filter = 'none';
          sx.globalCompositeOperation = 'destination-out'; sx.drawImage(mask, 0, 0);
          c.globalCompositeOperation = paper ? 'multiply' : 'source-over'; c.globalAlpha = p.opacity ?? .45; c.drawImage(sc, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
          break;
        }
        case 'inshadow': {
          // everything outside the area, blurred and shifted, shows only inside it: the area looks cut into the surface
          const sc = mk(w, h), sx = sc.getContext('2d'), inv = mk(w + 400, h + 400), ix = inv.getContext('2d');
          ix.fillStyle = p.color || '#000'; ix.fillRect(0, 0, w + 400, h + 400); ix.globalCompositeOperation = 'destination-out'; ix.drawImage(mask, 200, 200);
          sx.filter = `blur(${p.blur ?? 18}px)`; sx.drawImage(inv, (p.dx || 0) - 200, (p.dy ?? 10) - 200); sx.filter = 'none';
          sx.globalCompositeOperation = 'destination-in'; sx.drawImage(mask, 0, 0);
          c.globalAlpha = p.opacity ?? .45; c.drawImage(sc, 0, 0); c.globalAlpha = 1;
          break;
        }
        case 'adjust': {
          // an adjustment layer: what is already painted, filtered, put back inside the area
          const sc = mk(w, h), sx = sc.getContext('2d'); sx.filter = p.filter; sx.drawImage(col, 0, 0); sx.filter = 'none';
          if (/blur/.test(p.filter)) { sx.globalCompositeOperation = 'destination-over'; sx.drawImage(col, 0, 0); sx.globalCompositeOperation = 'source-over'; }   // no see-through rim at the canvas edge
          sx.globalCompositeOperation = 'destination-in'; sx.drawImage(mask, 0, 0);
          c.globalAlpha = p.opacity ?? 1; c.globalCompositeOperation = p.blend || 'source-over'; c.drawImage(sc, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
          break;
        }
        case 'vignette': {
          const [bx0, by0, bw, bh] = P.boxes[i] || [0, 0, w, h], hx = [1, 3, 5].map(j => parseInt((p.color || '#000000').slice(j, j + 2), 16)).join(',');
          put(c, mask, (g) => { const G2 = g.createRadialGradient(bx0 + bw / 2, by0 + bh / 2, Math.min(bw, bh) * .28, bx0 + bw / 2, by0 + bh / 2, Math.hypot(bw, bh) * .56);
            G2.addColorStop(0, `rgba(${hx},0)`); G2.addColorStop(1, `rgba(${hx},1)`); g.fillStyle = G2; g.fillRect(0, 0, w, h); }, 'source-over', 0, p.amount ?? .5);
          break;
        }
        case 'grain': put(c, mask, (g) => { g.save(); g.scale(p.size || 1, p.size || 1); g.fillStyle = g.createPattern(P.grain, 'repeat'); g.fillRect(0, 0, w, h); g.restore(); }, 'overlay', 0, p.amount ?? .25); break;
        case 'mottle': put(c, mask, (g) => g.drawImage(P.tex[i], 0, 0), 'overlay', 0, p.amount ?? .2); break;
        case 'speck': case 'distress': put(c, mask, (g) => g.drawImage(P.tex[i], 0, 0)); break;
        case 'wear': break;   // done when the face was prepared: it eroded the area's masks
        case 'texture': { const V2 = P.texture?.[i] || [], img = V2[p.alive && S.video ? Math.floor(t * (S.video.hold || 12)) % V2.length : 0]; if (!img) break;
          if (p.solid) { c.save(); c.drawImage(img, 0, 0); c.restore(); } else put(c, mask, (g) => g.drawImage(img, 0, 0), p.blend || 'overlay', 0, p.amount ?? .3); break; }
        case 'field': { const F = (P.fields ||= {})[i] ||= makeField(P.masks[i], w, h, p);
          c.save(); c.globalCompositeOperation = p.blend || 'source-over'; c.globalAlpha = p.opacity ?? 1; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
          c.filter = p.soft ? `blur(${p.soft}px)` : 'none'; c.drawImage(paintField(F, p, fieldPhase(e, p, t)), 0, 0, w, h); c.filter = 'none'; c.restore(); break; }
        case 'glow': for (let k = 0; k < (p.strength || 1); k++) put(c, mask, p.color || '#fff', p.blend || 'screen', p.blur ?? 30, p.opacity ?? 1); break;
        case 'plate': case 'foil': case 'inlay': put(c, mask, s.mat.color); put(m, mask, rgb(s.mat.metal * 255, s.mat.rough * 255, 0));
          if (s.mat.irid || s.mat.aniso) put(l, mask, rgb(0, s.mat.irid || 0, (s.mat.aniso || 0) * 255));
          if (s.mat.crystal) put(f, mask, rgb(255, 40, 0), 'lighter');
          break;
        case 'finish': {   // how the surface answers light, on top of its colour (packs/finishes.js)
          const k = p.amount ?? 1;
          if (p.kind === 'coat') put(m, mask, rgb(0, 0, k * 255), 'lighter');
          else if (p.kind === 'sheen') put(l, mask, rgb(k * 255, 0, 0), 'lighter');
          else if (p.kind === 'pearl' || p.kind === 'oil' || p.kind === 'holo') { const b0 = { pearl: 0, oil: 85, holo: 170 }[p.kind]; put(l, mask, rgb(0, b0 + Math.max(1, Math.round(k * 85)), 0), 'lighter'); }
          else if (p.kind === 'brushed') { put(l, mask, rgb(0, 0, k * 255), 'lighter'); put(f, mask, rgb(0, 0, p.dir === 'round' ? 255 : Math.round(((((p.angle ?? 0) % 180) + 180) % 180) / 180 * 240)), 'lighter'); }
          break;
        }
        case 'extrude': {   // block letters (and long shadows): the shape repeated back along an angle, darker as it goes; drawn under the thing
          const n = Math.max(1, Math.round(p.depth ?? 12)), an = (p.angle ?? 45) * Math.PI / 180, ux = Math.cos(an), uy = Math.sin(an), col = nzHex(p.color || '#3a2a20');
          // built on its own canvas and cut out where the thing itself is, so ink on paper does not multiply into it
          const xc = mk(w, h), xx = xc.getContext('2d');
          for (let k = n; k >= 1; k--) { const f = p.fade ? (1 - k / (n + 1)) * (p.opacity ?? .55) : 1, dk = p.fade ? 1 : 1 - .35 * k / n;
            put(xx, mask, rgb(col[0] * dk, col[1] * dk, col[2] * dk), 'source-over', 0, f, ux * k, uy * k); }
          xx.globalCompositeOperation = 'destination-out'; xx.drawImage(mask, 0, 0);
          c.drawImage(xc, 0, 0); break;
        }
        case 'highlight': {   // a marker stroke behind the words: a little uneven, a little tilted
          const [bx0, by0, bw, bh] = P.boxes[i] || [0, 0, w, h], pad = bh * (p.pad ?? .18), rr = rng(hashStr(e.name) + i * 17), y0 = by0 + bh * (p.from ?? .38), y1 = by0 + bh + pad * .3;
          c.save(); c.globalAlpha = p.opacity ?? .85; c.globalCompositeOperation = paper ? 'multiply' : 'source-over'; c.fillStyle = p.color || '#ffe066'; c.beginPath();
          const steps = 18; for (let k = 0; k <= steps; k++) { const x = bx0 - pad + (bw + 2 * pad) * k / steps; c.lineTo(x, y0 + (rr() - .5) * pad * .5 - k / steps * pad * .25); }
          for (let k = steps; k >= 0; k--) { const x = bx0 - pad + (bw + 2 * pad) * k / steps; c.lineTo(x, y1 + (rr() - .5) * pad * .5 - k / steps * pad * .25); }
          c.closePath(); c.fill(); c.restore(); break;
        }
        case 'emboss': put(u, mask, grey(p.height_mm ?? .1), 'lighter', 1 + (p.soft ?? .5) * 4); break;
        case 'bevel': { u.globalCompositeOperation = 'lighter'; u.drawImage(P.tex[i], 0, 0); u.globalCompositeOperation = 'source-over';
          c.globalCompositeOperation = 'multiply'; c.globalAlpha = p.contact ?? .45; c.drawImage(tint(P.ao[i], '#000'), 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; break; }
        case 'deboss': put(d, mask, grey(p.depth_mm ?? .08), 'lighter', 2); break;
        case 'engrave': put(d, mask, grey(p.depth_mm ?? .05), 'lighter', 1); break;
        case 'etch': put(m, mask, rgb(0, 110, 0), 'lighter'); break;
        case 'print': case 'illustrate': {
          // ink on foil or on paper multiplies into the colour; ink on bare metal sits on top and is matte
          const photo = P.photos[i], [x, y, ww, hh] = s.image.rect, [fx0, fy0] = s.image.focus;
          const k = Math.max(ww / photo.width, hh / photo.height), dw = photo.width * k, dh = photo.height * k;
          const multi = !!s.image.onFoil || paper;
          // adjustments (blur, brightness, contrast, saturation, hue, grayscale, sepia) are applied to the photo itself
          put(c, mask, (g) => { g.filter = s.image.filter || 'none'; g.drawImage(photo, x - (dw - ww) * fx0, y - (dh - hh) * fy0, dw, dh); g.filter = 'none'; }, p.blend || (multi ? 'multiply' : 'source-over'), p.feather || 0, p.opacity ?? 1);
          if (!multi) put(m, mask, rgb(0, 95, 0));
          break;
        }
        case 'spray': {
          if (s.kind !== 'paint') {
            if (s.kind === 'gloss') put(m, mask, rgb(0, 0, 255), 'lighter');
            else if (s.kind === 'matte') put(m, mask, rgb(0, 90, 0), 'lighter');
            else if (s.kind === 'glitter' || s.kind === 'metalflake') put(f, mask, rgb(Math.min(255, (p.density ?? .35) * 255 + 60), Math.min(255, (p.flake_um ?? 200) / 2), 0), 'lighter');
            else if (s.kind === 'candy') put(c, mask, [].concat(p.color || '#c4121e')[0], 'multiply');
            break;
          }
          const C = P.coats[i], timed = p.t0 != null && S.video, prog = timed ? Math.max(0, Math.min(1, (t - p.t0) / (p.dur || 1))) : 1;
          if (prog <= 0) break;
          let coat = C.coat, mmap = C.mm;
          if (prog < 1) {
            const { rv, gun } = reveal(P, s, prog);
            const a = mk(w, h), ax = a.getContext('2d'); ax.drawImage(C.coat, 0, 0); ax.globalCompositeOperation = 'destination-in'; ax.drawImage(rv, 0, 0);
            const b = mk(w, h), bx = b.getContext('2d'); bx.drawImage(C.mm, 0, 0); bx.globalCompositeOperation = 'destination-in'; bx.drawImage(rv, 0, 0);
            coat = a; mmap = b; if (gun) mists.push({ gun, color: C.color, r: Math.max(18, p.away_cm * PXMM * 1.1) });
          }
          c.drawImage(coat, 0, 0); m.drawImage(mmap, 0, 0);
          // drips start once the gun has passed and keep running for a moment
          if (C.drips.length) {
            const tEnd = timed ? p.t0 + (p.dur || 1) * .7 : -1e9;
            for (const k of [c, m]) { k.lineCap = 'round'; }
            for (const dp of C.drips) {
              const g = timed ? Math.max(0, Math.min(1, (t - tEnd - dp.delay) / 1.8)) : 1; if (!g) continue;
              const L = dp.len * (1 - (1 - g) ** 2.2);
              c.strokeStyle = C.color; c.lineWidth = dp.wd; c.beginPath(); c.moveTo(dp.x, dp.y); c.lineTo(dp.x, dp.y + L); c.stroke();
              c.fillStyle = C.color; c.beginPath(); c.arc(dp.x, dp.y + L, dp.wd * .75, 0, 6.2832); c.fill();
              m.strokeStyle = rgb(0, 20, 255); m.lineWidth = dp.wd; m.beginPath(); m.moveTo(dp.x, dp.y); m.lineTo(dp.x, dp.y + L); m.stroke();
            }
          }
          break;
        }
      }
      if (paints) for (const pp of paints) put(c, pp.cv, pp.color);   // colours from text animators, over the step's own
    }
    // the mist where the gun is spraying right now
    for (const ms of mists) { const g = c.createRadialGradient(ms.gun[0], ms.gun[1], 0, ms.gun[0], ms.gun[1], ms.r);
      g.addColorStop(0, ms.color + '88'); g.addColorStop(1, ms.color + '00'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
    if (ink) { const o = P.maps[4].getContext('2d'); o.globalCompositeOperation = 'copy'; o.drawImage(col, 0, 0); o.globalCompositeOperation = 'source-in'; o.fillStyle = '#fff'; o.fillRect(0, 0, w, h); o.globalCompositeOperation = 'source-over'; }
    return P.maps;
  }

  // ── GL
  const cv = document.getElementById('gl'); cv.width = W; cv.height = H;
  const gl = cv.getContext('webgl2', { antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
  if (!gl) { hud.textContent = 'WebGL2 is not available in this browser.'; return; }
  const VS = `#version 300 es
in vec2 p; out vec2 uv; out vec2 wp;
uniform vec2 uStage, uAt, uSize, uOff, uCam; uniform float uTurn, uFlip, uMirror, uPad, uZoom, uScale, uTip, uFoc, uSpin; uniform int uScreen, uQuadOn; uniform vec2 uQ[4]; uniform float uQk[4];
void main(){ vec2 sz = (uSize + 2. * uPad) * uScale; uv = p; if (uMirror > .5) uv.x = 1. - uv.x;
  if (uQuadOn == 1) { ivec2 cn = ivec2(p + .5); int i = cn[0] + 2 * cn[1]; vec2 q = uQ[i]; wp = q; if (uScreen == 0) q = (q - uCam) * uZoom + uStage * .5;   // corners given (an upright plane on a surface)
    gl_Position = vec4(q.x / uStage.x * 2. - 1., 1. - q.y / uStage.y * 2., 0, 1) / uQk[i]; return; }
  vec2 l = (p - .5) * sz; l.x *= cos(uFlip);
  if (uSpin != 0.) { float cs = cos(uSpin), sn = sin(uSpin); l = vec2(cs * l.x - sn * l.y, sn * l.x + cs * l.y); }   // swivelled in its own plane
  float k = uFoc > 0. ? uFoc / (uFoc - l.y * sin(uTip)) : 1.; l = vec2(l.x, l.y * cos(uTip)) * k;   // tipped back: its top goes away from us
  float c = cos(uTurn), s = sin(uTurn);
  vec2 q = vec2(c * l.x - s * l.y, s * l.x + c * l.y) + uAt + uOff; wp = q; if (uScreen == 0) q = (q - uCam) * uZoom + uStage * .5; gl_Position = vec4(q.x / uStage.x * 2. - 1., 1. - q.y / uStage.y * 2., 0, 1) / k; }`;
  const FS = `#version 300 es
precision highp float;
in vec2 uv; in vec2 wp; out vec4 o;
uniform sampler2D uCol, uMR, uUp, uDn, uSil, uSh, uFx, uLy, uCap, uEnv; uniform vec3 uCamP; uniform vec2 uEnvRot; uniform float uExposure, uKey, uGlare, uFlipA; uniform vec2 uSize, uDir, uTilt; uniform vec3 uL; uniform float uHeld; uniform int uMode; uniform float uFibres, uTurn, uThick, uAlpha, uFlat; uniform vec4 uTint; uniform int uBlend; uniform vec3 uEdge; uniform sampler2D uDst; uniform vec2 uView;
float hash(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float hgt(vec2 q){ return texture(uUp, q).r - texture(uDn, q).r; }
vec3 srgb(vec3 c){ return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
${GT_GLSL.blend}
${GT_GLSL.pbr}
// the studio (web/glsl/studio.glsl), blurred per roughness; a moving light turns it
vec3 rgbm(vec4 c){ return c.rgb * c.a * 8.; }
vec3 envAt(vec3 r, float rough){
  float cy = cos(uEnvRot.x), sy = sin(uEnvRot.x), cp = cos(uEnvRot.y), sp = sin(uEnvRot.y);
  r = vec3(cy * r.x + sy * r.z, r.y, -sy * r.x + cy * r.z); r = vec3(r.x, cp * r.y - sp * r.z, sp * r.y + cp * r.z);
  float u = atan(r.x, r.z) / 6.2831853 + .5, v = clamp(asin(clamp(r.y, -1., 1.)) / 3.1415927 + .5, .5 / 128., 1. - .5 / 128.);
  float l = clamp(rough, 0., 1.) * 5., l0 = floor(l), l1 = min(l0 + 1., 5.);
  return mix(rgbm(texture(uEnv, vec2(u, (l0 + v) / 6.))), rgbm(texture(uEnv, vec2(u, (l1 + v) / 6.))), l - l0) * uExposure;
}
// the split-sum's second half, as a fit (Karis 2014, "Physically Based Shading on Mobile")
vec2 envBRDF(float NoV, float rough){ const vec4 c0 = vec4(-1., -.0275, -.572, .022), c1 = vec4(1., .0425, 1.04, -.04);
  vec4 r = rough * c0 + c1; float a = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y; return vec2(-1.04, 1.04) * a + r.zw; }
void main(){
  if (uMode == 3) { o = texture(uCap, uv); return; }
  if (uMode == 0) { float a = texture(uSh, uv).a; o = vec4(0., 0., 0., a * .42 * uAlpha); return; }
  float sil = texture(uSil, uv).a; if (sil < .01) discard;
  vec4 col = texture(uCol, uv); col.rgb = mix(col.rgb, uTint.rgb, uTint.a); vec3 base = pow(col.rgb, vec3(2.2));   // uTint: a colour change over time
  if (uMode == 1) { o = vec4(srgb(uEdge), sil * uAlpha); return; }
  // a layer blended into what is under it (a texture across objects): glsl-blend's formula, with a copy of what is drawn so far
  if (uBlend > 0) { vec4 d = texture(uDst, gl_FragCoord.xy / uView); o = vec4(blendMode(uBlend, d.rgb, col.rgb, sil * uAlpha), d.a); return; }
  if (uFlat > .5) { o = vec4(col.rgb, sil * uAlpha); return; }   // flat pieces: the colour as written, no light
  vec3 mr = texture(uMR, uv).rgb; float metal = mr.r, rough = clamp(mr.g, .03, 1.), coat = mr.b;
  vec3 ly = texture(uLy, uv).rgb; float sheen = ly.r, iridK = ly.g * 255., aniso = ly.b;
  vec2 px = 1. / uSize;
  float hx = hgt(uv + vec2(px.x, 0.)) - hgt(uv - vec2(px.x, 0.)), hy = hgt(uv + vec2(0., px.y)) - hgt(uv - vec2(0., px.y));
  // paper fibres: fine tooth plus a few long fibres, in colour and in the surface normal
  vec2 fp = uv * uSize;
  float f1 = vnoise(fp / 2.2), f2 = vnoise(vec2(fp.x / 14., fp.y / 3.)), fib = (f1 - .5) * .7 + (f2 - .5) * .5;
  float fibres = uFibres * (1. - smoothstep(.3, .7, metal));   // foil and plating are smooth over the paper
  base *= 1. + fibres * fib * .18;
  hx += fibres * (vnoise(fp / 2.2 + vec2(.7, 0.)) - f1) * .05; hy += fibres * (vnoise(fp / 2.2 + vec2(0., .7)) - f1) * .05;
  vec3 n = normalize(vec3(-hx * 9., hy * 9., 1.)), nf = vec3(0., 0., 1.);
  // glitter, metal flake and crystal: each flake is a tiny mirror with its own tilt
  float flake = 0.; vec4 fx = texture(uFx, uv);
  if (fx.r > .02) { float sz = max(2., fx.g * 2. * 255. / 50.); vec2 cell = floor(fp / sz);
    float on = step(1. - fx.r * .8, hash(cell + 7.));
    vec3 fn = normalize(vec3(hash(cell) - .5, hash(cell + 3.) - .5, .9)); flake = on; n = normalize(mix(n, fn, on)); rough = mix(rough, .04, on); metal = max(metal, on); }
  // brushed: the grain runs one way (fx.b: 0..240 an angle, above 248 round the middle); the highlight stretches across it
  vec3 tg = vec3(1., 0., 0.);
  if (aniso > .01) { float db = fx.b * 255.; vec2 t2 = db > 248. ? normalize(vec2(-(uv.y - .5) * uSize.y, (uv.x - .5) * uSize.x) + 1e-5) : vec2(cos(db / 240. * 3.1415927), -sin(db / 240. * 3.1415927));
    tg = vec3(t2, 0.); vec2 along = vec2(dot(fp, t2), dot(fp, vec2(-t2.y, t2.x)));
    float g = vnoise(vec2(along.x / 60., along.y / .8)) * .6 + vnoise(vec2(along.x / 9., along.y / .5)) * .4;
    rough = clamp(rough * (.7 + .9 * g * aniso), .03, 1.); base *= 1. + (g - .5) * .25 * aniso; }
  float c = cos(-uTurn), s = sin(-uTurn); n.xy = vec2(c * n.x - s * n.y, s * n.x + c * n.y); tg.xy = vec2(c * tg.x - s * tg.y, s * tg.x + c * tg.y);
  // a card turning over: its surface turns with it (the back is drawn mirrored, so the angle folds into -90..90)
  { float fa = uFlipA; fa = fa > 1.5708 ? fa - 3.14159 : fa < -1.5708 ? fa + 3.14159 : fa; float cf = cos(fa), sf = sin(fa); n.xz = vec2(cf * n.x + sf * n.z, -sf * n.x + cf * n.z); tg.xz = vec2(cf * tg.x + sf * tg.z, -sf * tg.x + cf * tg.z); nf.xz = vec2(sf, cf); }
  // held blanks (cards): the hand tilts the surface; stage elements: the light moves (uEnvRot, uL)
  vec3 nt = n;
  if (uHeld > .5) {
    mat2 rx = mat2(cos(uTilt.y), -sin(uTilt.y), sin(uTilt.y), cos(uTilt.y)), ry = mat2(cos(uTilt.x), -sin(uTilt.x), sin(uTilt.x), cos(uTilt.x));
    nt.yz = rx * nt.yz; nt.xz = ry * nt.xz; nf.yz = rx * nf.yz; nf.xz = ry * nf.xz; tg.yz = rx * tg.yz; tg.xz = ry * tg.xz;
  }
  // one physical model for everything (Filament's layers; GGX, Smith, Schlick, from three.js): a camera in front of the
  // stage, so each point sees the studio from its own angle and the soft boxes slide across a surface as it moves
  vec3 V = normalize(vec3(uCamP.x - wp.x, -(uCamP.y - wp.y), uCamP.z)), L = uL;
  float NoV = clamp(dot(nt, V), 1e-4, 1.), a = rough * rough;
  vec3 F0 = mix(vec3(.04), base, metal), diffC = base * (1. - metal);
  // thin film (pearl, oil-slick, holo foil): its thickness wanders over the surface, so colours band and shift with the angle
  if (iridK > .5) {
    float kind = iridK < 85.5 ? 0. : iridK < 170.5 ? 1. : 2., w = kind == 0. ? iridK / 85. : kind == 1. ? (iridK - 85.) / 85. : (iridK - 170.) / 85.;
    // the angle term: how far the surface is turned from the camera here; tilting or moving shifts the colours
    vec2 tilt = nt.xy - V.xy * .9;
    float nz = vnoise(fp / 140.) * .7 + vnoise(fp / 37.) * .3;
    float d0 = kind == 0. ? 340. + 200. * vnoise(fp / 260.) + 260. * (tilt.x + tilt.y)
             : kind == 1. ? 260. + 760. * nz + 500. * (tilt.x + tilt.y)
             : 260. + 760. * fract((fp.x * .55 + fp.y) / 380. + nz * .35 + (tilt.x * 1.6 + tilt.y) * 1.8);
    // the film's colour over a clear base (Belcour's thin film), as a hue the metal or paint takes on
    vec3 fI = evalIridescence(1., 1.3, NoV, d0, vec3(.04)), hue = fI / max(max(fI.r, max(fI.g, fI.b)), 1e-3);
    if (kind == 2.) { F0 = mix(F0, hue * mix(.55, .95, metal), w); diffC *= 1. - .7 * w; rough = mix(rough, .16, w); }
    else if (kind == 1.) { F0 = mix(F0, F0 * hue * 1.2, w); diffC *= mix(vec3(1.), hue, .35 * w); }
    else { diffC *= mix(vec3(1.), .8 + .3 * hue, .3 * w); F0 = mix(F0, vec3(.08) * (.6 + .8 * hue), w); }
  }
  // under a clear coat the surface's own shine is mostly gone (Filament: f0ClearCoatToSurface)
  if (coat > .01) F0 = mix(F0, clamp(F0 * (F0 * (.941892 - .263008 * F0) + .346479) - .0285998, 0., 1.), coat);
  vec3 bentN = nt;
  if (aniso > .01) { vec3 at = cross(tg, V), an = normalize(cross(at, tg)); bentN = normalize(mix(nt, an, clamp(aniso * .75 * (1. - .7 * a), 0., 1.))); }
  vec3 R = reflect(-V, bentN);
  vec2 ab = envBRDF(NoV, rough);
  vec3 spec = envAt(R, rough) * (F0 * ab.x + ab.y) * mix(uGlare, 1., metal);   // held print: the studio's reflection is kept soft so the art reads
  // the key light: shapes the relief (emboss, deboss, fibres) and puts a glint where it falls
  float NoL = max(dot(nt, L), 0.), NoL0 = max(L.z, .2); vec3 H = normalize(L + V); float NoH = max(dot(bentN, H), 0.), VoH = max(dot(V, H), 0.);
  spec += F_Schlick(F0, 1., VoH) * D_GGX(max(a, .002), NoH) * V_GGX_SmithCorrelated(max(a, .002), NoL, NoV) * NoL * uKey;
  vec3 diff = diffC * (.5 * envAt(nt, 1.) + .5 * .94 * NoL / NoL0);
  // sheen (velvet, flock, soft touch): light caught by fibres at grazing angles
  if (sheen > .01) {   // the nap: fibres crushed one way and another, so the sheen wanders; the colour stays deep
    float nap = vnoise(fp / 46.) * .65 + vnoise(fp / 11.) * .35, grain2 = hash(floor(fp / 1.3)) - .5;
    vec3 sc = sqrt(base) * (.55 + .9 * nap) * sheen; float sb = IBLSheenBRDF(nt, V, .55);
    diff *= (1. - .25 * sheen) * (1. + grain2 * .16 * sheen); spec *= 1. - .9 * sheen;
    spec += sc * envAt(nt, 1.) * (sb * 3. + .05 + .18 * smoothstep(.35, 1., nap)) + sc * D_Charlie(.55, NoH) * V_Neubelt(NoV, NoL) * NoL * uKey * .6; }
  vec3 cc = diff + spec;
  cc += flake * base * .6 * pow(max(dot(R, L), 0.), 40.) * uKey;
  // clear coat: a second, smooth layer on top; it levels the relief under it
  if (coat > .01) { float NoVc = clamp(dot(nf, V), 1e-4, 1.), Fc = F_Schlick(.04, 1., NoVc) * coat; vec3 Rc = reflect(-V, nf);
    vec3 Hc = H; float NoHc = max(dot(nf, Hc), 0.), NoLc = max(dot(nf, L), 0.);
    cc = cc * (1. - Fc) + envAt(Rc, .04) * Fc * uGlare + coat * .04 * D_GGX(.0016, NoHc) * V_GGX_SmithCorrelated(.0016, NoLc, NoVc) * NoLc * uKey; }
  cc *= 1. - clamp(length(vec2(hx, hy)) * 2., 0., .5) * (1. - metal * .5);
  // highlights roll off instead of clipping (paper and paint below 0.75 are untouched)
  cc = mix(cc, .75 + .25 * (1. - exp(-(cc - .75) / .25)), step(.75, cc));
  o = vec4(srgb(cc), sil * uAlpha);
}`;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const pa = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(pa); gl.vertexAttribPointer(pa, 2, gl.FLOAT, false, 0, 0);
  const U = (n) => gl.getUniformLocation(pr, n);
  // texture units: 0 colour, 1 material, 2 height up, 3 height down, 4 silhouette, 5 shadow, 6 flakes, 7 finishes, 8 captions, 9 what is drawn, 10 the studio
  const NAMES = ['uCol', 'uMR', 'uUp', 'uDn', 'uSil', 'uSh', 'uFx', 'uLy'], CAP_UNIT = 8, DST_UNIT = 9, ENV_UNIT = 10;
  // what is drawn so far, copied before a layer that blends into it
  const dstTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + DST_UNIT); gl.bindTexture(gl.TEXTURE_2D, dstTex);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.activeTexture(gl.TEXTURE0);
  const upload = (maps) => maps.map((cvs) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cvs);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; });
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  // the light: a studio of soft boxes, made once and blurred for each roughness (web/glsl/studio.glsl); a preset by name
  const deg = Math.PI / 180, LIGHTS = {
    // [lon, lat, half width, half height (degrees), r, g, b (intensity), edge softness (degrees)]
    studio: { boxes: [[-14, 9, 5.5, 8, 2.6, 2.57, 2.5, 1.5], [17, 0, 2.5, 18, 1.8, 1.8, 1.86, .8], [0, 19, 22, 2, 1.8, 1.8, 1.8, .6], [0, 9, 32, 9, .6, .6, .62, 7], [0, -8, 32, 6, .22, .22, .23, 6], [0, -20, 22, 3, .35, .34, .33, 2], [178, 18, 30, 20, 2, 2, 2, 6]], sky: [.1, .1, .11], horizon: [.05, .05, .055], ground: [.02, .02, .02], key: 1.3 },
    window: { boxes: [[-62, 14, 26, 34, 4.4, 4.6, 5, 2], [-62, 14, 1.2, 34, -3.8, -4, -4.3, .4], [-62, 14, 26, 1, -3.8, -4, -4.3, .4], [-8, 6, 26, 16, .7, .7, .68, 9]], sky: [.3, .31, .34], horizon: [.2, .19, .17], ground: [.12, .1, .08], key: 1.4 },
    'golden hour': { boxes: [[-72, 7, 4, 4, 44, 27, 12, 2], [-72, 10, 30, 14, 1.6, 1, .5, 18], [-10, 8, 24, 14, .9, .62, .38, 9]], sky: [.16, .22, .36], horizon: [.42, .3, .2], ground: [.1, .07, .05], key: 2.4 },
    night: { boxes: [[-55, 10, 3, 40, 3.6, .5, 3.2, 2], [58, 12, 3, 38, .4, 3, 3.6, 2]], sky: [.02, .02, .04], horizon: [.03, .03, .05], ground: [.01, .01, .02], key: .7 },
    overcast: { boxes: [[0, 50, 80, 40, 1.6, 1.65, 1.7, 30]], sky: [.7, .72, .76], horizon: [.5, .5, .52], ground: [.18, .18, .18], key: .8 },
  };
  // window and golden hour keep a soft bounce near the camera, as a photographer would, so metals facing it are not black
  LIGHTS.softbox = LIGHTS.studio; LIGHTS.sunset = LIGHTS['golden hour'];
  const envTex = gl.createTexture(); let exposure = 1;
  { const L0 = LIGHTS[S.light] || LIGHTS.studio, g2 = gl;
    const sh2 = (t, src) => { const x = g2.createShader(t); g2.shaderSource(x, src); g2.compileShader(x); if (!g2.getShaderParameter(x, g2.COMPILE_STATUS)) throw new Error(g2.getShaderInfoLog(x)); return x; };
    const ep = g2.createProgram(); g2.attachShader(ep, sh2(g2.VERTEX_SHADER, '#version 300 es\nin vec2 p; void main(){ gl_Position = vec4(p * 2. - 1., 0, 1); }'));
    g2.attachShader(ep, sh2(g2.FRAGMENT_SHADER, '#version 300 es\n' + GT_GLSL.studio)); g2.bindAttribLocation(ep, 0, 'p'); g2.linkProgram(ep); g2.useProgram(ep);
    const EU = (n) => g2.getUniformLocation(ep, n), A = new Float32Array(32), Bv = new Float32Array(32);
    L0.boxes.forEach((b, k) => { A.set([b[0] * deg, b[1] * deg, b[2] * deg, b[3] * deg], k * 4); Bv.set([b[4], b[5], b[6], b[7] * deg], k * 4); });
    g2.uniform4fv(EU('uBoxA'), A); g2.uniform4fv(EU('uBoxB'), Bv); g2.uniform1i(EU('uBoxes'), L0.boxes.length);
    g2.uniform3f(EU('uSky'), ...L0.sky); g2.uniform3f(EU('uHorizon'), ...L0.horizon); g2.uniform3f(EU('uGround'), ...L0.ground);
    g2.activeTexture(g2.TEXTURE0 + ENV_UNIT); g2.bindTexture(g2.TEXTURE_2D, envTex); g2.texImage2D(g2.TEXTURE_2D, 0, g2.RGBA, 256, 768, 0, g2.RGBA, g2.UNSIGNED_BYTE, null);
    for (const [k, v] of [[g2.TEXTURE_MIN_FILTER, g2.LINEAR], [g2.TEXTURE_MAG_FILTER, g2.LINEAR], [g2.TEXTURE_WRAP_S, g2.REPEAT], [g2.TEXTURE_WRAP_T, g2.CLAMP_TO_EDGE]]) g2.texParameteri(g2.TEXTURE_2D, k, v);
    const fb = g2.createFramebuffer(); g2.bindFramebuffer(g2.FRAMEBUFFER, fb); g2.framebufferTexture2D(g2.FRAMEBUFFER, g2.COLOR_ATTACHMENT0, g2.TEXTURE_2D, envTex, 0);
    g2.viewport(0, 0, 256, 768); g2.disable(g2.BLEND); g2.drawArrays(g2.TRIANGLE_STRIP, 0, 4);
    // exposure: white paper facing the camera comes out at 0.94, whatever the preset (the roughest level, straight ahead)
    const px4 = new Uint8Array(4); g2.readPixels(128, 5 * 128 + 64, 1, 1, g2.RGBA, g2.UNSIGNED_BYTE, px4);
    const irr = (px4[0] * .2126 + px4[1] * .7152 + px4[2] * .0722) / 255 * (px4[3] / 255) * 8; exposure = irr > 1e-4 ? .94 / irr : 1;
    g2.bindFramebuffer(g2.FRAMEBUFFER, null); g2.viewport(0, 0, cv.width, cv.height); g2.enable(g2.BLEND); g2.useProgram(pr);
    S.lightKey = L0.key; g2.activeTexture(g2.TEXTURE0);   // later uploads bind on unit 0, not the studio's
  }
  gl.uniform1i(U('uEnv'), ENV_UNIT); gl.uniform1f(U('uExposure'), exposure); gl.uniform1f(U('uKey'), S.lightKey); gl.uniform3f(U('uCamP'), W / 2, H / 2, 1.1 * Math.max(W, H));
  gl.uniform2f(U('uStage'), W, H); gl.uniform1i(U('uDst'), DST_UNIT); gl.uniform2f(U('uView'), cv.width, cv.height); gl.uniform1f(U('uFlip'), 0); gl.uniform1f(U('uMirror'), 0);

  const V = S.video, T = V ? V.seconds : 0, TL = S.timeline || { camera: [], captions: [] };
  const t0 = performance.now();
  // every element, every face: built once, composed once for the start (or every frame when timed)
  // a face is built the first time it is shown: a card's front at load, its back on the first flip
  const built = S.elements.map((e) => ({
    e, flipA: 0, anim: null,
    surf: Object.fromEntries(Object.entries(e.faces).map(([face, steps]) => [face, { steps, P: null, tex: null }])),
  }));
  const primary = (b) => b.surf.front ? 'front' : Object.keys(b.surf)[0];
  const ensure = async (b, face) => {
    const f = b.surf[face]; if (f.tex) return;
    f.P = await prepareFace(b.e, f.steps, face);
    f.tex = upload(compose(f.P, V ? 0 : Infinity));
  };
  await Promise.all(built.map(b => ensure(b, primary(b)).then(() => b.e.flips?.length && b.surf.back && ensure(b, 'back'))));
  const buildMs = performance.now() - t0;
  const TIMES = { compose: 0, draw: 0, encode: 0 };
  const bg = [1, 3, 5].map(i => parseInt(S.bench.slice(i, i + 2), 16) / 255);
  const lin = (h) => [1, 3, 5].map(i => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
  const norm2 = (x, y) => { const l = Math.hypot(x, y); return [x / l, y / l]; }, norm3 = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
  for (const e of S.elements) for (const mv of e.moves || []) if (mv.dur == null) mv.dur = mv.ease?.startsWith('spring-') && TM.springs[mv.ease.slice(7)] ? Math.min(4, TM.springs[mv.ease.slice(7)].dur) : .6;
  for (const k of S.timeline?.camera || []) if (k.dur == null) k.dur = k.ease?.startsWith('spring-') && TM.springs[k.ease.slice(7)] ? Math.min(4, TM.springs[k.ease.slice(7)].dur) : .6;
  const FLIP_MS = 760;
  // the moments maps must be rebuilt: coats, drips and reveals
  const allSteps = S.elements.flatMap(e => Object.values(e.faces).flat());
  const winOf = (steps) => steps.flatMap(s => [s.params?.t0 != null ? [s.params.t0, s.params.t0 + (s.params.dur || 1) + (s.params.drips ? 2.6 : 0)] : null, s.reveal ? [s.reveal.t0, s.reveal.t0 + s.reveal.dur] : null, ...(s.motion ? [...s.motion.moves.map(k => [k.t0, k.t0 + k.dur]), ...s.motion.loops.map(l => [l.t0, l.dur != null ? l.t0 + l.dur : 1e9])] : []), ...(s.anims || []).map(a => [a.dir === 'loop' ? 0 : a.t0, a.end + (a.props.cursor ? 1.7 : 0)])].filter(Boolean));
  const inWin = (ws, t) => ws.some(([a, b]) => t >= a - .05 && t <= b + .05);
  let windows = winOf(allSteps);
  const busy = (t) => inWin(windows, t);
  const DIRS = { bottom: [0, 1], top: [0, -1], left: [-1, 0], right: [1, 0] };
  // how much an element is moving at t, 0 to 1 (40 px a second or more is 1), smoothed: legs swing while it runs
  var SURFACE_READY;   // set once the elements are indexed (compose runs once before that, while building)
  function movingAt(name, t) { if (!SURFACE_READY) return 0; const e = EL.get(name); if (!e) return 0; let v = 0;
    for (const j of [0, .06, .12]) { const a = poseBase(e, t - j), b = poseBase(e, t - j - .06); if (a && b) v += Math.hypot(a.x - b.x, a.y - b.y) / .06; }
    return Math.min(1, v / 3 / 40); }
  // "move the ball to the y-rb": where the y-rb is when the move ends (plus a little in front, if given)
  var goalCache;
  function goalOf(mv) { if (!SURFACE_READY) return null; goalCache ||= new Map(); if (goalCache.has(mv)) return goalCache.get(mv); goalCache.set(mv, null);
    const o = EL.get(mv.toEl), r = o && pose(o, mv.t0 + mv.dur, true, 1, true), g = r ? [r.x + (mv.off?.[0] || 0), r.y + (mv.off?.[1] || 0)] : null;
    goalCache.set(mv, g); return g; }
  // where an element is at time t: its entrance, its glides and its exit
  function poseBase(e, t, ghost) {
    const gone = (q) => ghost ? (q.alpha = 0, q) : null;
    const q = { x: e.at[0], y: e.at[1], turn: e.turn || 0, scale: e.scale ?? 1, alpha: 1, lift: 0, tilt: e.tilt || 0, spin: e.spin || 0, h: 0 };
    for (const mv of (e.moves || []).slice().sort((a, b) => a.t0 - b.t0)) {
      if (!V || t <= mv.t0) { if (V) break; }
      const k = V ? easeOf(mv.ease)(clamp((t - mv.t0) / mv.dur)) : 1;
      const goal = mv.toEl ? goalOf(mv) : mv.to;
      if (goal) { q.x += (goal[0] - q.x) * k; q.y += (goal[1] - q.y) * k; }
      if (mv.by) { q.x += mv.by[0] * k; q.y += mv.by[1] * k; }   // relative: from wherever it is when the move starts
      if (mv.turn != null) q.turn += (mv.turn - q.turn) * k; if (mv.scale != null) q.scale += (mv.scale - q.scale) * k;
      if (mv.tilt != null) q.tilt += (mv.tilt - q.tilt) * k;
      if (mv.spin != null) q.spin += (mv.spin - q.spin) * k;
      if (mv.arc && V) { const u = clamp((t - mv.t0) / mv.dur); q.h += mv.arc * 4 * u * (1 - u); }   // thrown: up and down again
      q.lift = Math.max(q.lift, Math.sin(Math.PI * clamp((t - mv.t0) / mv.dur)) * 4);
    }
    if (!V) return q;
    // fades: an element that fades in starts invisible; each fade moves its opacity to 1 or 0
    if (e.fades?.length) { const fs = e.fades.slice().sort((a, b) => a.t0 - b.t0); let al = fs[0].to === 1 ? 0 : 1;
      for (const f of fs) { if (t <= f.t0) break; al += (f.to - al) * clamp((t - f.t0) / (f.dur || .001)); }
      q.alpha = al; if (al <= 0) return gone(q); }
    // motion that keeps going: float, pulse, sway, spin
    for (const lp of e.loops || []) { if (lp.t1 != null && t > lp.t1) continue; if (t < (lp.t0 || 0) && lp.t0 > T) continue; const ph = Math.max(0, t - (lp.t0 || 0)) / lp.period * 6.2832;
      if (lp.kind === 'float') q.y -= Math.sin(ph) * lp.amp; else if (lp.kind === 'pulse') q.scale *= 1 + Math.sin(ph) * lp.amp;
      else if (lp.kind === 'sway') q.turn += Math.sin(ph) * lp.amp; else if (lp.kind === 'spin') q.turn += ph / 6.2832 * 360 * lp.amp; }
    const en = e.enter, ex = e.exit;
    if (en) {
      if (t < en.t0) return gone(q);
      if (en.style === 'transition') { /* drawn through its transition (mixShots), in place */ }
      else if (en.style === 'slam') { const k = clamp((t - en.t0) / .2); q.scale *= 1 + 1.3 * (1 - easeIn(k)); q.alpha *= clamp(k * 4); const after = t - en.t0 - .2; if (after > 0) q.scale *= 1 + .05 * Math.sin(after * 40) * Math.exp(-after * 14); q.lift = 10 * (1 - k); }
      else if (en.style === 'pop') { const k = clamp((t - en.t0) / .45); q.scale *= Math.max(.001, easeOutBack(k)); q.alpha *= clamp(k * 5); }
      else if (en.style === 'rise') { const k = clamp((t - en.t0) / .6), o = 1 - Math.pow(1 - k, 3); q.y += 70 * (1 - o); q.alpha *= o; }
      else if (en.style === 'zoom') { const k = clamp((t - en.t0) / .55), o = 1 - Math.pow(1 - k, 3); q.scale *= 1.5 - .5 * o; q.alpha *= o; }
      else if (en.style === 'fade') { q.alpha *= clamp((t - en.t0) / .5); }
      else { const k = clamp((t - en.t0) / .75), d = DIRS[en.from] || DIRS.bottom, dist = (d[0] ? W : H) * .9, back = 1 - easeOutBack(k);
        q.x += d[0] * dist * back; q.y += d[1] * dist * back; q.turn += back * 7 * (d[0] || 1); q.lift = Math.max(q.lift, 8 * (1 - k)); }
    }
    if (ex && t >= ex.t0 && ex.style) { const k = clamp((t - ex.t0) / .45); if (k >= 1) return gone(q);
      if (ex.style === 'shrink') { q.scale *= 1 - easeIn(k); q.alpha *= 1 - k * k; } else if (ex.style === 'sink') { q.y += 70 * easeIn(k); q.alpha *= 1 - k; } else q.alpha *= 1 - k; }
    else if (ex && t >= ex.t0) { const k = easeIn(clamp((t - ex.t0) / .55)); if (k >= 1) return gone(q); const d = DIRS[ex.to] || DIRS.left, dist = (d[0] ? W : H) * 1.05;
      q.x += d[0] * dist * k; q.y += d[1] * dist * k; q.turn -= k * 6 * (d[0] || 1); q.lift = Math.max(q.lift, 8 * k); }
    return q;
  }
  // bonds (docs/when.md §6): a target property follows a source property, times a ratio, plus an offset, after a lag.
  // The source is measured from where it was placed, so a bond moves the target only as much as the source has moved.
  const EL = new Map(S.elements.map(e => [e.name, e])); SURFACE_READY = true;
  const REF = (e) => ({ x: e.at[0], y: e.at[1], turn: e.turn || 0, scale: e.scale ?? 1, alpha: 1 });
  // standing on another element (packs/parts.js "stand"): its place is a point of that element, wherever that element is,
  // however it is tipped; nearer points are bigger, and its feet (its bottom middle) are on the point
  const FOC = Math.max(W, H) * 1.1;   // the lens: smaller is more dramatic
  const onSurface = (e, q, t, depth) => {
    const base = EL.get(e.on), P = base && pose(base, t, true, depth + 1); if (!P) return q;
    const [bw, bh] = base.size, sp = (P.spin || 0) * Math.PI / 180, ux = (q.x - bw / 2) * P.scale, uy = (q.y - bh / 2) * P.scale, a = (P.tilt || 0) * Math.PI / 180;
    const lx = Math.cos(sp) * ux - Math.sin(sp) * uy, ly = Math.sin(sp) * ux + Math.cos(sp) * uy;
    const k = FOC / (FOC - ly * Math.sin(a)), sx = lx * k, sy = ly * Math.cos(a) * k, c = Math.cos(P.turn * Math.PI / 180), s2 = Math.sin(P.turn * Math.PI / 180);
    if (e.fixed && !e.lying) {   // an upright plane fixed to the surface, along its width: its two bottom corners are points of it
      const sc0 = q.scale, put = (x) => { const vx = Math.cos(sp) * (x - bw / 2) * P.scale - Math.sin(sp) * uy, vy = Math.sin(sp) * (x - bw / 2) * P.scale + Math.cos(sp) * uy;
        const kk = FOC / (FOC - vy * Math.sin(a)), px = vx * kk, py = vy * Math.cos(a) * kk; return [P.x + c * px - s2 * py, P.y + s2 * px + c * py, kk]; };
      const [ew, eh] = e.size, L0 = put(q.x - ew / 2), R0 = put(q.x + ew / 2);
      q.quad = [[L0[0], L0[1] - eh * L0[2] * sc0], [R0[0], R0[1] - eh * R0[2] * sc0], [L0[0], L0[1]], [R0[0], R0[1]]]; q.qk = [L0[2], R0[2], L0[2], R0[2]];
      q.scale = sc0 * (L0[2] + R0[2]) / 2; q.x = (L0[0] + R0[0]) / 2; q.y = (L0[1] + R0[1]) / 2 - eh / 2 * q.scale; q.alpha *= P.alpha; q.depth = -ly * Math.sin(a);
      return q;
    }
    q.scale *= k; q.x = P.x + c * sx - s2 * sy; q.y = P.y + s2 * sx + c * sy - (e.lying ? 0 : e.size[1] / 2 * q.scale) - q.h * q.scale; if (e.lying) { q.tilt = P.tilt; q.spin = (P.spin || 0) + (q.spin || 0); q.turn += P.turn; } q.alpha *= P.alpha; q.depth = -ly * Math.sin(a);
    return q;
  };
  // things on a surface are bonded where they stand (in the surface's pixels), then placed on it
  function pose(e, t, ghost, depth = 0, local = false) {
    let q = poseBase(e, t, ghost); if (!q) return q;
    if (e.links?.length && depth <= 4) for (const l of e.links) { const src = EL.get(l.src); if (!src) continue;
      const sq = pose(src, Math.max(0, t - (l.lag || 0)), true, depth + 1, !!(e.on && src.on)), r = REF(src);
      q[l.to] += (l.k ?? 1) * (sq[l.from] - r[l.from]) + (l.b || 0); }
    if (!local && e.on && depth < 5) q = onSurface(e, q, t, depth);
    return q;
  }
  // colour as state: an object's own colour (its first fill), then each change moving it toward a new colour
  const hexRgb = (h) => { h = String(h || '#000000').replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); };
  const rgbHex = (c) => '#' + c.map(v => Math.round(clamp(v) * 255).toString(16).padStart(2, '0')).join('');
  const fillOf = (e) => e.fill || Object.values(e.faces).flat().find(s => s.mat?.color && /^#/.test(s.mat.color))?.mat.color || (e.body.color !== 'none' ? e.body.color : '#000000');
  function colorAt(e, t) {
    let c = hexRgb(fillOf(e)), a = 0;
    for (const k of (e.colors || []).slice().sort((x, y) => x.t0 - y.t0)) { if (t <= k.t0) break;
      const f = clamp((t - k.t0) / (k.dur || .001)), to = hexRgb(k.to); c = c.map((v, i) => v + (to[i] - v) * f); a += (1 - a) * f; }
    return { rgb: c, a };
  }
  // the camera. With shots, each shot has its own: it starts at rest, moves only by the camera keys written inside it,
  // and a shot going out under a transition keeps its last push going (a linear move does not stop dead at the cut).
  // A piece with no camera keys at all drifts in slowly (4% over the whole piece, or over each shot).
  const shotOfKey = (k) => { let i = -1; (S.shots || []).forEach((sh, j) => { if (k.t0 >= sh.t0 - 1e-6) i = j; }); return i; };
  function camera(t, shot = null) {
    if (!V) return { x: W / 2, y: H / 2, zoom: 1 };
    const SH2 = S.shots || [], sh = shot != null && SH2.length ? SH2[shot] : null;
    const F = (TL.follow || []).find(f => t >= f.t0 - 1e-6 && (f.t1 == null || t <= f.t1 + .8));
    if (F) {   // following an element: its place, smoothed over half a second, eased in and out
      const base = cameraKeys(t, sh, SH2, shot), el = EL.get(F.el); let x = 0, y = 0, n = 0;
      for (let j = 0; j < 8; j++) { const at = el && pose(el, Math.max(0, t - j * .07), true); if (at) { x += at.x; y += at.y; n++; } }
      if (!n) return base;
      const kin = easeIO(clamp((t - F.t0) / .8)), kout = F.t1 == null ? 1 : 1 - easeIO(clamp((t - F.t1) / .8)), k = Math.min(kin, kout);
      return { x: base.x + (x / n - base.x) * k, y: base.y + (y / n - base.y) * k, zoom: base.zoom + ((F.zoom ?? base.zoom) - base.zoom) * k };
    }
    return cameraKeys(t, sh, SH2, shot);
  }
  function cameraKeys(t, sh, SH2, shot) {
    const c = { x: W / 2, y: H / 2, zoom: 1 };
    if (!TL.camera.length) { c.zoom = sh ? 1 + .04 * clamp((t - sh.t0) / (sh.dur + (SH2[shot + 1]?.in?.dur || 0))) : 1 + .04 * (t / T); return c; }
    const keys = TL.camera.filter(k => !sh || shotOfKey(k) === shot).sort((a, b) => a.t0 - b.t0), past = sh && t > sh.t0 + sh.dur;
    keys.forEach((k, i) => { if (t <= k.t0) return; const x = (t - k.t0) / k.dur;
      const e = past && i === keys.length - 1 && k.ease === 'linear' && x > 1 ? x : easeOf(k.ease)(clamp(x));
      if (k.to) { c.x += (k.to[0] - c.x) * e; c.y += (k.to[1] - c.y) * e; } if (k.zoom != null) c.zoom += (k.zoom - c.zoom) * e; });
    return c;
  }
  // ── the director (docs/when.md): before the first frame, play the timeline once, check every rule, and write each
  // response into the timeline at the moment it happens. After this the timeline is fixed, so any frame can be drawn
  // from its time alone: scrubbing, export and preview agree.
  const RULES = (V && S.rules) || [], EVENTS = [], WARN = [];
  if (RULES.length) direct();
  function direct() {
    const fps = V.fps || 30, dt = 1 / (2 * fps), SPAN = S.ruleSpan || 1000, CAP = 24;
    const owner = new WeakMap();   // which object each copied keyframe belongs to
    const inSlot = (v, slot) => typeof v === 'number' && v >= slot && v < slot + SPAN;
    const lists = (e) => ['moves', 'fades', 'loops', 'colors', 'flips', 'rings'].map(k => e[k]).filter(Boolean);
    const others = () => [...S.elements.flatMap(e => [e.enter, e.exit, ...Object.values(e.faces).flat().map(st => st.reveal)]), ...Object.values(S.timeline?.reveals || {})].filter(Boolean);
    // a response, written at its slot, is copied to the moment it fires (or moved there, if it can only happen once)
    // a loop set off again and again ("whenever the kick plays, pulse the logo") runs one swell each time, not forever
    function fire(slot, tau, again) {
      const made = [], d = tau - slot;
      for (const e of S.elements) for (const L of lists(e)) for (const k of L.filter(k => inSlot(k.t0, slot))) {
        const c = { ...k, t0: k.t0 + d }; owner.set(c, e); if (again && L === e.loops && c.t1 == null) c.t1 = c.t0 + c.period / 2; L.push(c); made.push(c); }
      for (const o of others()) if (inSlot(o.t0, slot)) o.t0 += d;
      for (const L of [S.timeline?.camera, S.timeline?.captions].filter(Boolean)) for (const k of L.filter(k => inSlot(k.t0, slot))) L.push({ ...k, t0: k.t0 + d });
      if (S.sound) for (const L of [S.sound.notes, S.sound.fades]) for (const k of L.filter(k => inSlot(k.t, slot))) L.push({ ...k, t: k.t + d });
      return made;
    }
    // while / until: put back what a response changed
    function undo(made, tau, before) {
      for (const k of made) { const e = owner.get(k), b = before.get(e) || {};
        if (k.to === 0 || k.to === 1) { if (e.fades?.includes(k)) e.fades.push({ t0: tau, dur: k.dur, to: 1 - k.to }); }
        if (e.colors?.includes(k)) e.colors.push({ t0: tau, dur: k.dur, to: b.colour });
        if (e.loops?.includes(k)) k.t1 = tau;
        if (e.moves?.includes(k)) e.moves.push({ t0: tau, dur: k.dur, ...(k.to || k.by ? { to: [b.x, b.y] } : {}), ...(k.scale != null ? { scale: b.scale } : {}), ...(k.turn != null ? { turn: b.turn } : {}) });
      }
    }
    // what an object is at a moment (docs/when.md §2)
    let cache = new Map(), born = new Map();
    function state(name, t) {
      const key = name + '@' + t; if (cache.has(key)) return cache.get(key);
      const e = EL.get(name); if (!e) return null;
      const q = pose(e, t, true), q0 = pose(e, Math.max(0, t - dt), true), [w, h] = e.size, c = colorAt(e, t);
      const s = { x: q.x, y: q.y, turn: q.turn, size: q.scale, width: w * q.scale, height: h * q.scale, opacity: q.alpha, visible: q.alpha > .01,
        left: q.x - w * q.scale / 2, right: q.x + w * q.scale / 2, top: q.y - h * q.scale / 2, bottom: q.y + h * q.scale / 2,
        dx: q.x - q0.x, dy: q.y - q0.y, dturn: q.turn - q0.turn, dsize: q.scale - q0.scale, dalpha: q.alpha - q0.alpha, colour: c.a > .5 ? c.rgb : hexRgb(fillOf(e)) };
      s.speed = Math.hypot(s.dx, s.dy) / dt; s.age = born.has(name) ? t - born.get(name) : 0;
      cache.set(key, s); return s;
    }
    const near = (a, b, tol) => Math.abs(a - b) <= tol;
    const cdist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const placeOf = (P, bind, t) => P.el || P.it || P.other ? state(P.el || bind[P.it ? 'it' : 'other'], t) : P;   // an object's state, or a point or area
    // one fact, for one subject
    function fact(c, name, bind, t) {
      const s = state(name, t); if (!s) return false;
      const M = .05, was = () => state(name, Math.max(0, t - dt));   // below M a change is stillness
      if (c.f === 'cmp') {
        if (c.prop === 'colour') return cdist(s.colour, hexRgb(c.v)) < .12;
        if (c.prop === 'visible') return s.visible === c.v;
        const v = s[c.prop];
        if (c.op === 'passes') { const w = was()[c.prop]; return t > 0 && (w - c.v) * (v - c.v) <= 0 && w !== v; }
        return c.op === 'gt' ? v > c.v : c.op === 'lt' ? v < c.v : c.op === 'between' ? v >= c.v && v <= c.v2 : near(v, c.v, c.tol ?? Math.max(1, Math.abs(c.v) * .02));
      }
      if (c.f === 'rel') {
        if (!s.visible) return false; const o = placeOf(c.other, bind, t); if (!o || o.visible === false) return false;
        const ox = o.x ?? (o.left + o.right) / 2, oy = o.y ?? (o.top + o.bottom) / 2, R = c.rel;
        if (R === 'touches') return s.left <= (o.right ?? ox) && s.right >= (o.left ?? ox) && s.top <= (o.bottom ?? oy) && s.bottom >= (o.top ?? oy);
        if (R === 'near') return Math.hypot(s.x - ox, s.y - oy) <= (c.d ?? 100);
        if (R === 'at') return Math.hypot(s.x - ox, s.y - oy) <= (c.d ?? 12);
        if (R === 'inside') return s.left >= o.left && s.right <= o.right && s.top >= o.top && s.bottom <= o.bottom;
        if (R === 'left') return s.x < ox; if (R === 'right') return s.x > ox; if (R === 'above') return s.y < oy; if (R === 'below') return s.y > oy;
        if (R === 'over') return s.right >= (o.left ?? ox) && s.left <= (o.right ?? ox) && s.y < oy;
        if (R === 'edge') return s.left <= 0 || s.top <= 0 || s.right >= W || s.bottom >= H;
        return false;
      }
      if (c.f === 'chg') {
        if (c.what === 'stops') { const w = was(); return t > 0 && Math.hypot(s.dx, s.dy) < M && Math.hypot(w.dx, w.dy) >= M; }
        if (c.what === 'colour') return cdist(was().colour, s.colour) > 1e-3;
        const amount = { moves: Math.hypot(s.dx, s.dy), up: -s.dy, down: s.dy, left: -s.dx, right: s.dx, turns: Math.abs(s.dturn), grows: s.dsize, shrinks: -s.dsize, fades: Math.abs(s.dalpha) }[c.dir || c.what];
        return amount > (c.what === 'grows' || c.what === 'shrinks' ? 1e-4 : c.what === 'fades' ? 1e-3 : M);
      }
      if (c.f === 'life') { if (c.what === 'appears') return s.visible; if (c.what === 'leaves') return !s.visible && born.has(name); if (c.what === 'lived') return s.visible && s.age >= c.v; }
      return false;
    }
    function holds(c, bind, t) {
      if (c.all) return c.all.every(x => holds(x, bind, t));
      if (c.any) return c.any.some(x => holds(x, bind, t));
      if (c.not) return !holds(c.not, bind, t);
      if (c.f === 'time') return t >= c.v;
      if (c.f === 'sound') return !!S.sound?.notes.some(n => n.i === c.inst && n.t > t - dt - 1e-9 && n.t <= t + 1e-9);
      const sj = c.subj;
      if (sj.group) { const r = sj.group.map(n => fact(c, n, bind, t)); return sj.q === 'none' ? !r.some(Boolean) : sj.q === 'every' ? r.every(Boolean) : r.some(Boolean); }
      return fact(c, sj.el || bind[sj.it ? 'it' : 'other'], bind, t);
    }
    // the play-through
    const runs = RULES.flatMap(r => r.binds.map(b => ({ r, b, prev: false, since: null, n: 0, made: null, before: null, done: false })));
    const watched = [...EL.keys()];
    for (const u of runs) if (u.r.mode === 'until') { u.before = new Map(); u.made = fire(u.b.slot, 0); u.n = 1; EVENTS.push({ t: 0, line: u.r.line, text: u.r.text, it: u.b.it, what: 'starts' }); }
    for (let i = 0; i <= Math.ceil(T / dt); i++) {
      const t = Math.min(T, i * dt); cache = new Map();
      for (const n of watched) if (!born.has(n) && state(n, t).visible) born.set(n, t);
      let fired = 0;
      for (const u of runs) {
        if (u.done) continue;
        let now = holds(u.r.cond, u.b, t);
        if (u.r.hold) { if (now) { if (u.since == null) u.since = t; now = t - u.since >= u.r.hold - 1e-9; } else u.since = null; }
        const rise = now && !u.prev, fall = !now && u.prev; u.prev = now;
        const m = u.r.mode;
        if (m === 'until') { if (rise) { undo(u.made, t, u.before); u.done = true; EVENTS.push({ t, line: u.r.line, text: u.r.text, it: u.b.it, what: 'ends' }); } continue; }
        if (m === 'while' && fall && u.made) { undo(u.made, t, u.before); u.made = null; EVENTS.push({ t, line: u.r.line, text: u.r.text, it: u.b.it, what: 'ends' }); continue; }
        if (!rise) continue;
        // counting and "once" are for the rule as a whole: "the third time a dot touches the edge" counts every dot
        const R = (u.r._run ||= { n: 0, done: false }); if (R.done && m !== 'while') continue;
        R.n++;
        if (u.r.count && R.n !== u.r.count) continue;
        if (++fired > CAP * runs.length) throw new Error(`the rule on line ${u.r.line} keeps setting itself off at ${t.toFixed(2)} s ("${u.r.text}")`);
        // remember what is about to change, so "while" can put it back
        u.before = new Map(S.elements.map(e => { const s = state(e.name, t); return [e, { x: s.x, y: s.y, scale: s.size, turn: s.turn, colour: rgbHex(s.colour) }]; }));
        u.made = fire(u.b.slot, t, m === 'every');
        cache = new Map();   // the timeline has changed from here on
        EVENTS.push({ t, line: u.r.line, text: u.r.text, it: u.b.it, other: u.b.other, what: m === 'while' ? 'starts' : 'fires' });
        if (m === 'once' || u.r.count) R.done = true;
      }
    }
    for (const r of RULES) if (!EVENTS.some(e => e.line === r.line)) WARN.push(`line ${r.line}: "${r.text}" never happens in the ${T} s of the video`);
    EVENTS.sort((a, b) => a.t - b.t);
    for (const w of WARN) console.warn('godtongue:', w);
    windows = winOf(S.elements.flatMap(e => Object.values(e.faces).flat()));
  }
  // captions: drawn word by word into a stage-sized layer that sits on top of everything
  const CS = TL.captionStyle || {}, capC = mk(W, H), capX = capC.getContext('2d');
  let capFont = 'sans-serif';
  if (CS.src) { const f = new FontFace('gtcap', `url(${CS.src})`, { weight: String(CS.weight || 500) }); await f.load(); document.fonts.add(f); capFont = 'gtcap'; }
  const capTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + CAP_UNIT); gl.bindTexture(gl.TEXTURE_2D, capTex);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const norm = (w) => w.toLowerCase().replace(/[^a-z0-9σ±+−-]/g, '');
  function drawCaptions(t) {
    capX.clearRect(0, 0, W, H); let any = false;
    const size = CS.size || 60, lh = size * 1.18, maxW = W * .84, y0 = CS.y ?? H * .8;
    capX.font = `${CS.weight || 500} ${size}px ${capFont}, sans-serif`; capX.textBaseline = 'alphabetic';
    for (const cp of TL.captions) {
      if (t < cp.t0 || t > cp.t0 + cp.dur + .25) continue; any = true;
      const words = cp.text.split(/\s+/), hl = new Array(words.length).fill(null);
      for (const mk_ of cp.marks) { const mw = mk_.text.split(/\s+/).map(norm); for (let i = 0; i + mw.length <= words.length; i++) if (mw.every((w, j) => norm(words[i + j]) === w)) for (let j = 0; j < mw.length; j++) hl[i + j] = mk_.color; }
      const lines = [[]]; let lw = 0; const sp = capX.measureText(' ').width;
      words.forEach((w, i) => { const ww = capX.measureText(w).width; if (lw + ww > maxW && lines.at(-1).length) { lines.push([]); lw = 0; } lines.at(-1).push(i); lw += ww + sp; });
      const per = Math.min(.32, cp.dur * .55 / words.length), out = clamp((cp.t0 + cp.dur + .25 - t) / .25);
      lines.forEach((ln, li) => {
        const width = ln.reduce((a, i) => a + capX.measureText(words[i]).width, 0) + sp * (ln.length - 1);
        let x = (W - width) / 2; const y = y0 + (li - (lines.length - 1) / 2) * lh;
        for (const i of ln) {
          const k = clamp((t - cp.t0 - i * per) / .14), ww = capX.measureText(words[i]).width;
          if (k > 0) { capX.globalAlpha = k * out; capX.fillStyle = hl[i] || CS.color || '#1d1b18'; capX.fillText(words[i], x, y + (1 - k) * 14); }
          x += ww + sp;
        }
      });
    }
    capX.globalAlpha = 1; return any;
  }
  // which face an element shows: the back once it has turned past edge-on (and is built)
  const faceOf = (b, angle) => {
    if (b.surf.back?.tex && Math.cos(angle * Math.PI / 180) < 0) return 'back';
    return primary(b);
  };
  // in a video, a placed card turns over at each scheduled flip (180 degrees, eased); otherwise the hand turns it
  const angleAt = (b, t) => {
    if (!V || !b.e.flips?.length) return b.flipA;
    let a = 0;
    for (const f of b.e.flips) if (t >= f.t0) a += 180 * easeIO(clamp((t - f.t0) / f.dur));
    return a;
  };
  // only elements with a coat or reveal under way at t (or just before) are recomposed; all of them after a jump
  const STANDING = built.filter(b => b.e.on && !b.e.lying);
  for (const b of built) b.win = [...winOf(Object.values(b.e.faces).flat()), ...(b.e.rings || []).map(r => [r.t0, r.t0 + (r.dur || .6)])];
  const refresh = (t, all) => { for (const b of built) if (all || inWin(b.win, t) || inWin(b.win, lastT)) for (const k of Object.keys(b.surf)) { const f = b.surf[k]; if (!f.tex) continue; const maps = compose(f.P, t); [0, 1, 2, 3, 4, 6].forEach((i) => { gl.bindTexture(gl.TEXTURE_2D, f.tex[i]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, maps[i]); }); } };
  // bare: no background, no cast shadow, no edge band; alpha is the silhouette (clean cut-outs for posters)
  let bare = false;
  let light = [0, 0], manual = false, frames = 0, tf = performance.now(), lastT = -1, lastFace = null;
  // card flips: a half turn about the vertical axis, eased; the face changes edge-on
  const tickFlips = (now) => {
    for (const b of built) if (b.anim) { const k = clamp((now - b.anim.t0) / FLIP_MS); b.flipA = b.anim.from + (b.anim.to - b.anim.from) * easeIO(k); if (k >= 1) b.anim = null; }
  };
  // ── transitions (gl-transitions, web/transitions.json): two pictures, a progress, the library's own shader
  const SH = S.shots || [], shotProgs = new Map(); let fbos = null;
  const makeFbo = () => { const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + 11); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cv.width, cv.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k2, v2] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k2, v2);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0); return { tex, fb }; };
  const shotFbos = () => fbos ||= [0, 1, 2, 3].map(makeFbo);
  // ── effects (packs/effects.js): pixi-filters' GLSL (web/effects.js), run as passes between offscreen pictures
  const FXS = S.effects || [], fxProgs = new Map(); let fxBufs = null;
  const fxPool = () => fxBufs ||= Array.from({ length: 8 }, makeFbo);   // 0-3 the frame's chain, 4-7 an object's
  const fxActive = (target, t) => FXS.filter(f => (f.target ?? null) === target && (f.t0 == null || (t >= f.t0 && t < f.t0 + (f.dur ?? 1e9))));
  const fxEnv = (f, t) => { if (f.t0 == null || f.kind === 'shockwave') return 1; const a = (t - f.t0) / .12, b = (f.t0 + (f.dur ?? 1e9) - t) / .12; return Math.max(0, Math.min(1, a, b)); };
  const fxProg = (name) => { let P3 = fxProgs.get(name); if (P3) return P3;
    const sh3 = (ty, src) => { const x = gl.createShader(ty); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(`effect ${name}: ` + gl.getShaderInfoLog(x)); return x; };
    const pp = gl.createProgram(); gl.attachShader(pp, sh3(gl.VERTEX_SHADER, '#version 300 es\nin vec2 p; out vec2 vTextureCoord; void main(){ vTextureCoord = p; gl_Position = vec4(p * 2. - 1., 0, 1); }'));
    gl.attachShader(pp, sh3(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;\n' + GT_FX[name].replace('${MAX_KERNEL_SIZE}', '32.0').replace(/\bgl_FragColor\b/g, 'finalColor').replace(/\bsample\b/g, 'sample_')));
    // as pixi does: it adds the precision line and fills in the kernel size (maxKernelSize 32); zoom blur's gl_FragColor and
    // its variable "sample" (reserved in GLSL ES 3.00) are renamed
    gl.bindAttribLocation(pp, pa, 'p'); gl.linkProgram(pp);
    if (!gl.getProgramParameter(pp, gl.LINK_STATUS)) throw new Error(`effect ${name}: ` + (gl.isContextLost() ? "the graphics context was lost" : gl.getProgramInfoLog(pp)));
    P3 = { pp, U: (n) => gl.getUniformLocation(pp, n) }; fxProgs.set(name, P3); return P3; };
  // one pass: a shader from src into dst (null: the screen or the target being drawn), with its settings
  const pass = (name, src, dst, set, over = false, map = null) => {
    const P3 = fxProg(name); gl.useProgram(P3.pp); gl.bindFramebuffer(gl.FRAMEBUFFER, dst);
    if (over) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } else gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0 + 11); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(P3.U('uTexture'), 11);
    if (map) { gl.activeTexture(gl.TEXTURE0 + 12); gl.bindTexture(gl.TEXTURE_2D, map); gl.uniform1i(P3.U('uMapTexture'), 12); }
    gl.activeTexture(gl.TEXTURE0);
    const Wc = cv.width, Hc = cv.height; gl.uniform4f(P3.U('uInputSize'), Wc, Hc, 1 / Wc, 1 / Hc); gl.uniform4f(P3.U('uInputClamp'), 0, 0, 1, 1); gl.uniform2f(P3.U('uDimensions'), Wc, Hc);
    set?.(P3.U); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  // where an effect is centred: on the thing it is "from", else the frame's middle; in the texture's own coordinates (y up)
  const fxAt = (f, t) => { const el = f.from && S.elements.find(e => e.name === f.from), q = el ? pose(el, t) : null; const x = q ? q.x : W / 2, y = q ? q.y : H / 2; return [x * cv.width / W, cv.height - y * cv.height / H]; };
  const fxStep = (f, t, src, dst, temps, over, el) => {
    const k = fxEnv(f, t), a = f.amount, sx = cv.width / W;
    if (f.kind === 'bloom') {   // pixi's advanced bloom: bright parts, Kawase-blurred (its kernels: blur, quality 4), added back
      const [A, B] = temps, amt = a ?? .5, blur = 6 + 10 * amt, ks = [0, 1, 2, 3].map(i => blur - i * blur / 4);
      pass('extract-brightness', src, A.fb, (U2) => gl.uniform1f(U2('uThreshold'), f.threshold ?? .62));
      let cur = A, nxt = B; for (const kk of ks) { pass('kawase-blur', cur.tex, nxt.fb, (U2) => gl.uniform2f(U2('uOffset'), (kk + .5) / cv.width, (kk + .5) / cv.height)); [cur, nxt] = [nxt, cur]; }
      pass('advanced-bloom', src, dst, (U2) => { gl.uniform1f(U2('uBloomScale'), amt * 1.2 * k); gl.uniform1f(U2('uBrightness'), 1); }, over, cur.tex); return;
    }
    if (f.kind === 'motion') { const dt = 1 / (V?.fps || 30), q1 = pose(el, t), q0 = pose(el, t - dt) || q1, vx = q1 && q0 ? (q1.x - q0.x) * sx * (a ?? 1) : 0, vy = q1 && q0 ? -(q1.y - q0.y) * sx * (a ?? 1) : 0;
      return pass('motion-blur', src, dst, (U2) => { gl.uniform2f(U2('uVelocity'), vx, vy); gl.uniform1i(U2('uKernelSize'), Math.hypot(vx, vy) > .5 ? 15 : 0); gl.uniform1f(U2('uOffset'), 0); }, over); }
    if (f.kind === 'zoom') { const c = fxAt(f, t); return pass('zoom-blur', src, dst, (U2) => { gl.uniform1f(U2('uStrength'), (a ?? .12) * k); gl.uniform2f(U2('uCenter'), ...c); gl.uniform2f(U2('uRadii'), 0, -1); }, over); }
    if (f.kind === 'shockwave') { const c = fxAt(f, t); return pass('shockwave', src, dst, (U2) => { gl.uniform2f(U2('uCenter'), ...c); gl.uniform1f(U2('uTime'), Math.max(0, t - (f.t0 ?? 0))); gl.uniform1f(U2('uSpeed'), (f.speed ?? 700) * sx);
      gl.uniform4f(U2('uWave'), 30 * (a ?? 1) * sx, (f.wavelength ?? 160) * sx, 1.1, (f.radius ?? -1) * sx); gl.uniform4f(U2('uInputClamp'), 0, 0, 1, 1); }, over); }
    if (f.kind === 'rgbsplit') { const n = (a ?? 6) * k * sx; return pass('rgb-split', src, dst, (U2) => { gl.uniform2f(U2('uRed'), -n, 0); gl.uniform2f(U2('uGreen'), 0, n); gl.uniform2f(U2('uBlue'), 0, 0); }, over); }
    if (f.kind === 'oldfilm') return pass('old-film', src, dst, (U2) => { const amt = a ?? 1; gl.uniform1f(U2('uSepia'), (f.sepia ?? .3) * amt); gl.uniform2f(U2('uNoise'), (f.noise ?? .3) * amt, 1); gl.uniform3f(U2('uScratch'), (f.scratches ?? .5) * amt, .3, 1);
      gl.uniform3f(U2('uVignetting'), .3 * amt, 1, .3); gl.uniform1f(U2('uSeed'), (Math.floor(t * (V?.hold || 12)) * .6180339) % 1); }, over);
    if (f.kind === 'crt') return pass('crt', src, dst, (U2) => { const amt = a ?? 1; gl.uniform4f(U2('uLine'), f.curvature ?? 1, f.lines ?? 1, .25 * amt, 0); gl.uniform2f(U2('uNoise'), (f.noise ?? .08) * amt, 1);
      gl.uniform3f(U2('uVignette'), .3 * amt, 1, .3); gl.uniform1f(U2('uSeed'), (Math.floor(t * 24) * .6180339) % 1); gl.uniform1f(U2('uTime'), t); }, over);
    if (f.kind === 'grade') return pass('adjustment', src, dst, (U2) => { const m = (v, d) => d + (v - d) * k; gl.uniform1f(U2('uGamma'), m(f.gamma ?? 1, 1)); gl.uniform1f(U2('uContrast'), m(f.contrast ?? 1.08, 1)); gl.uniform1f(U2('uSaturation'), m(f.saturation ?? 1.05, 1));
      gl.uniform1f(U2('uBrightness'), m(f.brightness ?? 1, 1)); const cc = f.color || [1, 1, 1]; gl.uniform4f(U2('uColor'), m(cc[0], 1), m(cc[1], 1), m(cc[2], 1), 1); }, over);
    if (f.kind === 'pixelate') { const n = Math.max(1, 1 + ((a ?? 10) - 1) * k) * sx; return pass('pixelate', src, dst, (U2) => gl.uniform2f(U2('uSize'), n, n), over); }
    if (f.kind === 'bulge' || f.kind === 'pinch') { const c = fxAt(f, t); return pass('bulge-pinch', src, dst, (U2) => { gl.uniform2f(U2('uCenter'), c[0] / cv.width, c[1] / cv.height); gl.uniform1f(U2('uRadius'), (f.radius ?? 220) * sx); gl.uniform1f(U2('uStrength'), (f.kind === 'pinch' ? -1 : 1) * (a ?? .6) * k); }, over); }
    pass('adjustment', src, dst, (U2) => { gl.uniform1f(U2('uGamma'), 1); gl.uniform1f(U2('uContrast'), 1); gl.uniform1f(U2('uSaturation'), 1); gl.uniform1f(U2('uBrightness'), 1); gl.uniform4f(U2('uColor'), 1, 1, 1, 1); }, over);
  };
  // a chain: src is bufs[0]; each step writes into one of bufs 1-2 and the last into dst; bloom borrows the free ones
  const fxChain = (list, t, bufs, dst, over, el = null) => {
    let cur = bufs[0], flip = 0;
    list.forEach((f, i) => { const last = i === list.length - 1, out = last ? null : bufs[1 + (flip++ % 2)];
      const temps = bufs.filter(b => b !== cur && b !== out);
      fxStep(f, t, cur.tex, last ? dst : out.fb, temps, last && over, el); if (!last) cur = out; });
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(pr);
  };
  const mixShots = (tr, ta, tb, progress, over = false) => {
    let P2 = shotProgs.get(tr);
    if (!P2) {
      const sh2 = (ty, src) => { const x = gl.createShader(ty); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(`transition ${tr.name}: ` + gl.getShaderInfoLog(x)); return x; };
      const pp = gl.createProgram();
      gl.attachShader(pp, sh2(gl.VERTEX_SHADER, '#version 300 es\nin vec2 p; void main(){ gl_Position = vec4(p * 2. - 1., 0, 1); }'));
      gl.attachShader(pp, sh2(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;
#define texture2D texture
uniform sampler2D from, to; uniform float progress, ratio; uniform vec2 uView; out vec4 gtOut;
vec4 getFromColor(vec2 uv) { return texture(from, uv); }
vec4 getToColor(vec2 uv) { return texture(to, uv); }
${tr.glsl}
void main() { gtOut = transition(gl_FragCoord.xy / uView); }`));
      gl.bindAttribLocation(pp, pa, 'p'); gl.linkProgram(pp); P2 = { pp, U: (n) => gl.getUniformLocation(pp, n) }; shotProgs.set(tr, P2);
      gl.useProgram(pp);
      for (const [n, v2] of Object.entries(tr.params || {})) {   // the library's parameters, by their declared types
        const ty = tr.types?.[n] || (Array.isArray(v2) ? `vec${v2.length}` : 'float'), L2 = P2.U(n), a2 = [].concat(v2).map(Number);
        if (!L2) continue;
        if (ty === 'float') gl.uniform1f(L2, a2[0]); else if (ty === 'int' || ty === 'bool') gl.uniform1i(L2, a2[0] | 0);
        else if (ty === 'vec2') gl.uniform2f(L2, ...a2); else if (ty === 'vec3') gl.uniform3f(L2, ...a2); else if (ty === 'vec4') gl.uniform4f(L2, ...a2);
        else if (ty === 'ivec2') gl.uniform2i(L2, ...a2);
      }
    }
    gl.useProgram(P2.pp); if (over) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); else gl.disable(gl.BLEND);   // over: a premultiplied object onto the frame
    gl.activeTexture(gl.TEXTURE0 + 11); gl.bindTexture(gl.TEXTURE_2D, ta); gl.uniform1i(P2.U('from'), 11);
    gl.activeTexture(gl.TEXTURE0 + 12); gl.bindTexture(gl.TEXTURE_2D, tb); gl.uniform1i(P2.U('to'), 12); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(P2.U('progress'), progress); gl.uniform1f(P2.U('ratio'), cv.width / cv.height); gl.uniform2f(P2.U('uView'), cv.width, cv.height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(pr);
  };
  const render = (t, now) => {
    if (V?.hold) t = Math.floor(t * V.hold + 1e-6) / V.hold;   // "drawn at 10 fps": the picture steps, like stop-motion
    if (V) {
      const jump = lastT < 0 || Math.abs(t - lastT) > .5;
      if (jump || busy(t) || busy(lastT)) { const r0 = performance.now(); refresh(t, jump); TIMES.compose = performance.now() - r0; } else TIMES.compose = 0;
      lastT = t;
      if (!manual) light = [-.35 + Math.sin(t * .4) * .25, -.15 + Math.sin(t * .3) * .08];
    } else if (!manual) light = [Math.sin(now / 2300) * .5, Math.cos(now / 3100) * .3];
    const cam = camera(t);
    gl.uniform2f(U('uCam'), cam.x, cam.y); gl.uniform1f(U('uZoom'), cam.zoom); gl.uniform1i(U('uScreen'), 0);
    // the two lighting modes (see the shader): a held card tilts with the hand; a stage element is lit by the light
    const Ls = norm3(-.45 + light[0] * .6, .6 - light[1] * .6, .8), Ds = norm2(1 + light[0] * .8, .55 + light[1] * .8);
    const Lh = norm3(.35, .6, .75), Dh = norm2(1, .55);
    // shots (packs/shots.js): one shot is drawn, or, during a transition, both shots into pictures that it mixes
    const shotAt = (x) => { let k = -1; SH.forEach((sh, i) => { if (x >= sh.t0) k = i; }); return k; };
    const k = SH.length && V ? shotAt(t) : -1, tr = k > 0 && SH[k].in?.name && t < SH[k].t0 + SH[k].in.dur ? SH[k].in : null;
    const scene = (only, target = null) => {
      if (bare) gl.clearColor(0, 0, 0, 0); else gl.clearColor(bg[0], bg[1], bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT);
      if (only != null) { const sc = camera(t, only); gl.uniform2f(U('uCam'), sc.x, sc.y); gl.uniform1f(U('uZoom'), sc.zoom); }
    // things standing on something are drawn far to near (their feet's height on screen), in the places they hold in the stack
    let order = built;
    if (STANDING.length > 1) { const feet = new Map(STANDING.map(b => { const q = pose(b.e, t, true); return [b, q ? q.y + b.e.size[1] / 2 * q.scale : 0]; }));
      const sorted = [...STANDING].sort((a, b) => feet.get(a) - feet.get(b)); let k = 0; order = built.map(b => feet.has(b) ? sorted[k++] : b); }
    for (const b of order) {
      const e = b.e; if (only != null && e.shot != null && e.shot !== only) continue;
      const q = pose(e, t); if (!q) continue;
      // an object brought in with a transition: drawn alone (premultiplied), then mixed in from nothing, in its place in the stack
      const en = e.enter;
      if (V && en?.style === 'transition' && !b.alone && t < en.t0 + en.dur) {
        const [, , oa, ob] = shotFbos(); gl.bindFramebuffer(gl.FRAMEBUFFER, ob.fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.bindFramebuffer(gl.FRAMEBUFFER, oa.fb); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); b.alone = true;
        try { drawOne(b, q); } finally { b.alone = false; }
        gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        mixShots(en, ob.tex, oa.tex, clamp((t - en.t0) / en.dur), true); continue;
      }
      const ofx = FXS.length && V ? fxActive(e.name, t) : [];
      if (ofx.length) {   // an object with effects: drawn alone (premultiplied), run through them, laid back in its place
        const bufs = fxPool().slice(4, 8); gl.bindFramebuffer(gl.FRAMEBUFFER, bufs[0].fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); drawOne(b, q);
        fxChain(ofx, t, bufs, target, true, e); continue;
      }
      drawOne(b, q);
    }
    };
    const drawOne = (b, q) => {
      const e = b.e;
      gl.uniform1i(U('uScreen'), e.pinned ? 1 : 0);   // pinned to the screen: the camera doesn't move it
      gl.uniform1i(U('uQuadOn'), q.quad ? 1 : 0); if (q.quad) { gl.uniform2fv(U('uQ'), q.quad.flat()); gl.uniform1fv(U('uQk'), q.qk); }
      const angle = angleAt(b, t), face = faceOf(b, angle), tex = b.surf[face].tex, [w, h] = e.size, turn = q.turn * Math.PI / 180, thick = e.body.thick_mm * PXMM, inkB = e.body.color === 'none';
      const mirror = face === 'back' ? 1 : 0;
      gl.uniform1f(U('uHeld'), e.held ? 1 : 0); gl.uniform1f(U('uFlat'), e.flat ? 1 : 0); { const c = V && e.colors?.length ? colorAt(e, t) : null; gl.uniform4f(U('uTint'), ...(c ? c.rgb : [0, 0, 0]), c ? c.a : 0); }
      gl.uniform3f(U('uL'), ...(e.held ? Lh : Ls));
      gl.uniform2f(U('uTilt'), e.held ? light[0] : 0, e.held ? light[1] : 0); gl.uniform2f(U('uEnvRot'), e.held ? 0 : light[0] * .3, e.held ? 0 : light[1] * .2); gl.uniform1f(U('uGlare'), e.held ? .4 : 1);
      tex.forEach((tt, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tt); gl.uniform1i(U(NAMES[i]), i); });
      gl.uniform2f(U('uAt'), q.x, q.y); gl.uniform2f(U('uSize'), w, h); gl.uniform1f(U('uTurn'), turn); gl.uniform1f(U('uTip'), (q.tilt || 0) * Math.PI / 180); gl.uniform1f(U('uSpin'), (q.spin || 0) * Math.PI / 180); gl.uniform1f(U('uFoc'), FOC); gl.uniform1f(U('uScale'), q.scale); gl.uniform1f(U('uAlpha'), q.alpha * (e.alpha ?? 1));
      gl.uniform1f(U('uFlip'), angle * Math.PI / 180); gl.uniform1f(U('uFlipA'), ((angle % 360) + 360) % 360 > 180 ? (((angle % 360) + 360) % 360 - 360) * Math.PI / 180 : (((angle % 360) + 360) % 360) * Math.PI / 180); gl.uniform1f(U('uFibres'), e.body.fibres || 0);
      const lift = (e.up_mm + q.lift) * PXMM;
      if (!inkB && !bare) { gl.uniform1i(U('uMode'), 0); gl.uniform1f(U('uMirror'), 0); gl.uniform1f(U('uPad'), 80); gl.uniform2f(U('uOff'), lift * (.5 - light[0] * .4), lift * (.8 - light[1] * .4)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      gl.uniform1f(U('uPad'), 0); gl.uniform1f(U('uMirror'), mirror);
      if (thick > .6 && !bare) {
        const ec = lin(e.body.color).map(v => e.body.family === 'metal' ? Math.min(1, v * 1.6 + .15) : v * .72);
        gl.uniform3f(U('uEdge'), ec[0], ec[1], ec[2]); gl.uniform1i(U('uMode'), 1); gl.uniform2f(U('uOff'), thick * .55, thick * .8); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      const bl = BLEND_IDS[e.blend] || 0; gl.uniform1i(U('uBlend'), bl);
      if (bl) { gl.activeTexture(gl.TEXTURE0 + DST_UNIT); gl.bindTexture(gl.TEXTURE_2D, dstTex); gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, cv.width, cv.height, 0); gl.disable(gl.BLEND); }
      gl.uniform1i(U('uMode'), 2); gl.uniform2f(U('uOff'), 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (bl) { gl.uniform1i(U('uBlend'), 0); gl.enable(gl.BLEND); }
    };
    // effects over everything: the frame is drawn into a picture first, then run through them onto the screen
    const post = FXS.length && V ? fxActive(null, t) : [], P0 = post.length ? fxPool()[0] : null;
    if (!tr) { gl.bindFramebuffer(gl.FRAMEBUFFER, P0?.fb ?? null); scene(SH.length && V ? Math.max(0, k) : null, P0?.fb ?? null); }
    else {
      const [fa, fb] = shotFbos();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fa.fb); scene(k - 1, fa.fb); gl.bindFramebuffer(gl.FRAMEBUFFER, fb.fb); scene(k, fb.fb); gl.bindFramebuffer(gl.FRAMEBUFFER, P0?.fb ?? null);
      mixShots(tr, fa.tex, fb.tex, easeOf(tr.ease || 'easeInOutSine')(Math.max(0, Math.min(1, (t - SH[k].t0) / tr.dur))));   // eased: it starts and lands softly
    }
    if (P0) fxChain(post, t, fxPool().slice(0, 4), null, false);
    if (TL.captions.length && drawCaptions(t)) {
      gl.activeTexture(gl.TEXTURE0 + CAP_UNIT); gl.bindTexture(gl.TEXTURE_2D, capTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, capC);
      gl.uniform1i(U('uCap'), CAP_UNIT); gl.uniform1i(U('uMode'), 3); gl.uniform1i(U('uScreen'), 1); gl.uniform1i(U('uQuadOn'), 0); gl.uniform2f(U('uAt'), W / 2, H / 2); gl.uniform2f(U('uSize'), W, H);
      gl.uniform1i(U('uQuadOn'), 0); gl.uniform1f(U('uTurn'), 0); gl.uniform1f(U('uTip'), 0); gl.uniform1f(U('uSpin'), 0); gl.uniform1f(U('uFlip'), 0); gl.uniform1f(U('uMirror'), 0); gl.uniform1f(U('uScale'), 1); gl.uniform2f(U('uOff'), 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    frames++;
  };
  gl.uniform1f(U('uZoom'), 1); gl.uniform1f(U('uScale'), 1); gl.uniform1f(U('uAlpha'), 1);
  // playback with a scrub bar for videos
  // sound (web/sound.js): the picture follows the audio clock while it plays, so the two cannot drift.
  // Browsers only start sound after a click, so a video with sound opens paused.
  const SND = V && S.sound && window.GTSound ? S.sound : null;
  let playing = !SND, tPlay = 0, last = performance.now();
  let ac = null, bufs = null, handle = null, clock = null, ticket = 0;
  const soundOff = () => { ticket++; try { handle?.stop(); } catch { /* already stopped */ } handle = null; clock = null; };
  const soundOn = async (t) => {
    soundOff(); if (!SND || window.__capturing) return; const mine = ticket;
    try {
      ac ||= new AudioContext({ latencyHint: 'playback' }); await ac.resume();
      bufs ||= await GTSound.decode(ac, SND);
      if (mine !== ticket || !playing) return;
      const when = ac.currentTime + .06; handle = GTSound.schedule(ac, SND, bufs, t, when); clock = { when, from: t };
    } catch (e) { console.warn('sound:', e); }
  };
  if (V) {
    const bar = document.getElementById('bar'), sc = document.getElementById('scrub'), pb = document.getElementById('play'), tc = document.getElementById('tc');
    bar.hidden = false; pb.textContent = playing ? 'Pause' : 'Play';
    pb.onclick = () => { playing = !playing; pb.textContent = playing ? 'Pause' : 'Play'; if (playing) soundOn(tPlay); else soundOff(); };
    sc.oninput = () => { playing = false; pb.textContent = 'Play'; soundOff(); tPlay = sc.value / 1000 * T; };
    setInterval(() => { sc.value = Math.round(tPlay / T * 1000); tc.textContent = tPlay.toFixed(1) + ' s'; }, 100);
  }
  const cards = built.filter(b => b.surf.back);
  let flipping = false;
  const flip = async () => {
    if (flipping) return; flipping = true;
    try { for (const b of cards) { await ensure(b, 'back'); if (!b.anim) b.anim = { from: b.flipA, to: b.flipA + 180, t0: performance.now() }; } }
    finally { flipping = false; }
  };
  const show = async (face) => {
    for (const b of built) if (b.surf[face]) { await ensure(b, face); b.anim = null; b.flipA = face === 'back' ? 180 : 0; }
  };
  const updateHud = () => {
    const face = built.length === 1 && !V ? faceOf(built[0], built[0].flipA) : null;
    const key = face || 'stage';
    if (key === lastFace) return; lastFace = key;
    hud.textContent = `${S.name} · ${face ? face + ' · ' : ''}${face ? '' : S.elements.length + ' elements · '}built in ${buildMs.toFixed(0)} ms` +
      (S.unsupported.length ? ` · skipped: ${S.unsupported.join(', ')}` : '');
  };
  const loop = (now) => { const dt = (now - last) / 1000; last = now;
    tickFlips(now);
    if (!window.__capturing) {
      if (V && playing) {
        tPlay = clock && ac?.state === 'running' ? Math.max(clock.from, clock.from + ac.currentTime - clock.when) : tPlay + dt;
        if (tPlay >= T) { tPlay %= T; if (SND) soundOn(tPlay); }
      }
      render(V ? tPlay : 0, now);
    }
    if (!V) updateHud();
    requestAnimationFrame(loop); };
  window.__gt = {
    // one frame as a JPEG; __gt.times says where its time went (compose: the 2D maps of moving faces, draw: the GPU, encode)
    frame: (t) => { if (handle) soundOff(); window.__capturing = true; const a = performance.now(); render(t, 0); gl.finish(); const b = performance.now(); const u = cv.toDataURL('image/jpeg', .93); TIMES.draw = b - a - TIMES.compose; TIMES.encode = performance.now() - b; return u; },
    get times() { return { ...TIMES }; },
    // draw one moment into the canvas and stop the live loop; { bare: true } draws only the lit surfaces on transparent
    draw: (t, o = {}) => {
      if (handle) soundOff(); window.__capturing = true; bare = !!o.bare;
      if (bare) gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      try { render(t, 0); gl.finish(); } finally { bare = false; gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); }
      return cv;
    },
    canvas: cv, scene: S,
    dispose: () => { window.__capturing = true; soundOff(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
    // the soundtrack, rendered offline for export: an AudioBuffer, or a WAV file as base64
    sound: SND, soundBuffer: (sr = 48000) => SND ? GTSound.render(SND, T, sr) : Promise.resolve(null),
    soundWav: async (sr = 48000) => { if (!SND) return null; const u = new Uint8Array(GTSound.wav(await GTSound.render(SND, T, sr))); let s = '';
      for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); },
    events: EVENTS, warnings: WARN,
    video: V, buildMs, steps: allSteps.length, faces: built.map(b => Object.keys(b.surf)),
    setTilt: (x, y) => { manual = true; light = [x, y]; }, show, flip,
    fps: () => frames / ((performance.now() - tf) / 1000),
  };
  if (cards.length) { const b = document.getElementById('flip'); b.hidden = false; b.onclick = flip; cv.addEventListener('dblclick', flip); }
  updateHud();
  cv.addEventListener('pointermove', (ev) => { const r = cv.getBoundingClientRect(); manual = true; light = [((ev.clientX - r.left) / r.width - .5) * 1.4, ((ev.clientY - r.top) / r.height - .5) * 1.0]; });
  cv.addEventListener('pointerleave', () => { manual = false; });
  requestAnimationFrame(loop);
})().catch(e => { document.getElementById('hud').textContent = 'render error: ' + e.message; window.__gtError = e.message; });
