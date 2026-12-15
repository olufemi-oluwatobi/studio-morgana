// Engine: web (Morgana order 0.2: the one renderer). Compiled document → one self-contained page.
// Every document becomes a list of elements; each element has faces (a stage element has one, a card or canvas
// has front and back). The browser builds each face's maps (colour, material, height, silhouette, shadow, flakes)
// and lights them live in WebGL2. Runtime: web/engine.js.
// Covers: plate, foil, enamel, emboss, deboss, engrave, etch, print, illustrate, sprays (paint, gloss, matte,
// glitter, metal flake, candy), flip, elements, layers, motion, captions, video; print effects: stipple, grade,
// cut out, mottle, speck, distress, wear.
// Not yet: pearl and crystal sprays, holo finishes, brushed anisotropy (see docs/morgana-execution.md).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fontFile } from '../core/config.js';
import { cutoutPath } from '../core/cutout.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac' };
const STOCK = { brass: '#b8923f', stainless: '#b9bdc2', aluminium: '#c9ccd1', titanium: '#8f8a83', 'anodized-navy': '#17225e', 'anodized-midnight': '#0a1458', 'anodized-black': '#1c1e23' };
const mixHex = (a, b, t = .5) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');

// a text layer: one line, several lines (aligned, with leading; the block is centred on its point), or set on an arc
function textSvg(name, L) {
  const [x, y] = L.at, anchor = { left: 'start', right: 'end' }[L.align] || 'middle';
  const tf = L.turn ? ` transform="rotate(${L.turn} ${x} ${y})"` : '';
  const face = `font-family="${esc(L.font.family)}, serif" font-weight="${L.font.weight}" font-style="${L.font.style}" font-size="${L.size}" letter-spacing="${L.track || 0}" fill="#fff"`;
  if (L.curve) {
    // radius R: positive arches over the point (a rainbow), negative hangs under it (a smile); the words are centred on the point
    const R = Math.abs(L.curve), up = L.curve > 0, cy = up ? y + R : y - R;
    const d = up ? `M${x - R},${cy} A${R},${R} 0 0 1 ${x + R},${cy}` : `M${x - R},${cy} A${R},${R} 0 0 0 ${x + R},${cy}`;
    return `<g id="L-${name}"${tf}><path id="P-${name}" d="${d}" fill="none"/><text ${face} text-anchor="middle"><textPath href="#P-${name}" startOffset="50%">${esc(L.text)}</textPath></text></g>`;
  }
  if (L.lines?.length > 1) {
    const lh = L.size * (L.leading || 1.15), y0 = y - (L.lines.length - 1) * lh / 2;
    return `<text id="L-${name}"${tf} ${face} text-anchor="${anchor}">${L.lines.map((ln, i) => `<tspan x="${x}" y="${Math.round((y0 + i * lh) * 10) / 10}">${esc(ln) || ' '}</tspan>`).join('')}</text>`;
  }
  return `<text id="L-${name}"${tf} x="${x}" y="${y}" ${face} text-anchor="${anchor}">${esc(L.text)}</text>`;
}

// one SVG per step: the step's area in white on transparent, carrying only the layers and fonts it uses
export function maskSvg(doc, area) {
  const [W, H] = doc.card.grid, defs = [], filters = new Set(), fonts = new Map();
  const refs = [...area.terms, ...(area.minus || []), ...(area.within || [])];
  for (const name of new Set(refs.map(t => t.ref))) {
    const L = doc.layers[name], z = doc.zones[name];
    if (L?.font) { const f = fontFile(L.font.family, L.font.weight, L.font.style); if (f) fonts.set(f, `@font-face{font-family:"${L.font.family}";font-weight:${L.font.weight};font-style:${L.font.style};src:url(data:font/woff2;base64,${fs.readFileSync(f).toString('base64')}) format("woff2")}`); }
    if (L?.kind === 'vector') defs.push(`<g id="L-${name}">${L.svg}</g>`);
    else if (L?.kind === 'text') defs.push(textSvg(name, L));
    else if (L?.kind === 'signature') defs.push(`<text id="L-${name}" transform="translate(${L.center[0]} ${L.center[1]}) rotate(${L.rotate_deg})" font-family="${esc(L.font.family)}, cursive" font-size="${L.size}" textLength="${L.max_width}" lengthAdjust="spacingAndGlyphs" text-anchor="middle" fill="#fff">${esc(L.text)}</text>`);
    else if (z?.rect) defs.push(`<rect id="L-${name}" x="${z.rect[0]}" y="${z.rect[1]}" width="${z.rect[2]}" height="${z.rect[3]}" rx="${z.r || 0}" fill="#fff"/>`);
  }
  const flat = (id, v) => { if (!filters.has(id)) { filters.add(id); defs.push(`<filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB"><feColorMatrix values="0 0 0 0 ${v} 0 0 0 0 ${v} 0 0 0 0 ${v} 0 0 0 1 0"/></filter>`); } return id; };
  const grow = (r, v) => { const id = `g${v}_${String(r).replace('.', '_')}`; if (!filters.has(id)) { filters.add(id); defs.push(`<filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB"><feMorphology operator="dilate" radius="${r}"/><feColorMatrix values="0 0 0 0 ${v} 0 0 0 0 ${v} 0 0 0 0 ${v} 0 0 0 1 0"/></filter>`); } return id; };
  const shape = (t, v) => t.mod === 'halo'
    ? `<use href="#L-${t.ref}" filter="url(#${grow(t.r, v)})"/><use href="#L-${t.ref}" filter="url(#${flat('f' + (1 - v), 1 - v)})"/>`
    : `<use href="#L-${t.ref}" filter="url(#${t.mod ? grow(t.r, v) : flat('f' + v, v)})"/>`;
  let inner = area.terms.map(t => shape(t, 1)).join('') + (area.minus || []).map(t => shape(t, 0)).join('');
  if (area.within?.length) { defs.push(`<mask id="w" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">${area.within.map(t => shape(t, 1)).join('')}</mask>`); inner = `<g mask="url(#w)">${inner}</g>`; }
  defs.push(`<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">${inner}</mask>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${fonts.size ? `<style>${[...fonts.values()].join('')}</style>` : ''}<defs>${defs.join('')}</defs><rect width="${W}" height="${H}" fill="#fff" mask="url(#m)"/></svg>`;
}

const cardBody = (card) => ({
  preset: card.stock, family: 'metal', color: STOCK[card.stock] || STOCK.stainless, metal: 1, rough: .28,
  thick_mm: card.thickness_mm, fibres: 0,
});

// a document's steps → what the runtime needs; d supplies the layers, zones, materials and assets they use
function faceSet(d, sides, unsupported) {
  const mat = (key) => {
    const m = d.materials[key] || {};
    if (m.type === 'enamel') return { metal: 0, rough: m.process === 'niello-inlay' ? .35 : .2, color: m.hex };
    if (m.type === 'paint') return { metal: m.finish === 'metallic' ? .6 : 0, rough: { gloss: .08, satin: .3, matte: .85, metallic: .3, pearl: .25, candy: .06 }[m.finish] ?? .3, color: m.hex, finish: m.finish, ...(m.finish === 'pearl' ? { irid: 60 } : {}) };
    const hi = m.preview?.hi || '#dddddd', lo = m.preview?.lo || '#777777';
    // holo foils are a thin film over metal (the engine's iridescence: 171-255); crystal is clear with sparkle and fire
    if (m.finish === 'crystal') return { metal: 0, rough: .02, color: '#e9eef2', crystal: true, irid: 200 };
    const holo = m.finish?.startsWith('holo');
    // a dark mirror (black chrome) reflects from the dark end of its swatch
    return { metal: 1, rough: m.polish === 'mirror' ? .05 : m.polish === 'satin' ? .22 : .32, color: holo ? mixHex(hi, '#ffffff', .45) : mixHex(hi, lo, /black/.test(m.finish || '') ? .72 : .3), ...(holo ? { irid: 245, rough: .12 } : {}) };
  };
  const stepOf = (s) => {
    const out = { op: s.op, line: s.line, params: s.params || {}, kind: s.kind, mask: 'data:image/svg+xml;base64,' + Buffer.from(maskSvg(d, s.area)).toString('base64') };
    if (s.material) out.mat = mat(s.material);
    if (s.op === 'texture' && s.params?.asset) { const a = d.assets[s.params.asset]; out.params = { ...out.params, src: `data:${MIME[a.path.split('.').pop().toLowerCase()]};base64,${fs.readFileSync(a.path).toString('base64')}` }; delete out.params.asset; }
    if (s.image) { const a = d.assets[s.image.asset], z = d.zones[s.image.zone] || d.zones.window, file = s.image.cutout ? cutoutPath(a.path) : a.path; out.image = { src: `data:${MIME[file.split('.').pop().toLowerCase()]};base64,${fs.readFileSync(file).toString('base64')}`, rect: s.image.rect || z.rect, focus: s.image.focus || [.5, .5], onFoil: !!s.on_foil, ...(s.image.filter ? { filter: s.image.filter } : {}), ...(s.image.duotone ? { duotone: s.image.duotone } : {}), ...(s.image.ink ? { ink: s.image.ink } : {}), ...(s.image.halftone ? { halftone: s.image.halftone } : {}), ...(s.image.shaded ? { shaded: true } : {}), ...(s.image.grade ? { grade: s.image.grade } : {}), ...(s.image.stipple ? { stipple: s.image.stipple } : {}) }; }
    if (s.op === 'spray' && !['gloss', 'glitter', 'metalflake', 'candy', 'matte', 'paint'].includes(s.kind)) unsupported.add(`spray ${s.kind}`);
    return out;
  };
  return Object.fromEntries(Object.entries(sides).map(([f, S]) => [f, S.steps.map(stepOf)]));
}

export function toScene(doc) {
  const c = doc.card, W = c.grid[0], H = c.grid[1], pxmm = c.rect[2] / c.size_mm[0];
  const unsupported = new Set();
  const tl = doc.timeline || {}, rv = tl.reveals || {};
  const cs = tl.captionStyle || { font: 'Jost', size: 60, color: '#1d1b18', y: null, weight: 500 };
  const ff = (tl.captions || []).length ? (fontFile(cs.font, cs.weight, 'normal') || fontFile(cs.font, 400, 'normal')) : null;
  const timeline = { camera: tl.camera || [], captions: tl.captions || [], captionStyle: { ...cs, src: ff ? 'data:font/woff2;base64,' + fs.readFileSync(ff).toString('base64') : null } };

  const elements = Object.entries(doc.elements).sort((a, b) => a[1].order - b[1].order).map(([name, e]) => {
    // a placed card carries its own document: its faces, layers and materials are that file's
    if (e.card) {
      const { card: sub, ...rest } = e;
      return { name, ...rest, body: cardBody(sub.card), faces: faceSet(sub, sub.sides, unsupported) };
    }
    if (doc.kind === 'stage') {
      // a stage element is one face: its own steps, with reveals timed from the layers it draws
      const src = doc.sides[name]?.steps || [];
      const steps = faceSet(doc, { front: { steps: src } }, unsupported).front;
      steps.forEach((st, k) => { const hit = src[k].area?.terms.map(x => rv[x.ref]).find(Boolean); if (hit) st.reveal = hit; });
      return { name, ...e, ...(doc.canvas?.flat ? { flat: true } : {}), faces: { front: steps } };
    }
    // a card or canvas: the blank is its stock, sized to its body rectangle inside the grid; faces are its sides
    return {
      name, order: e.order, kind: e.kind, size: [W, H], rect: c.rect, at: [W / 2, H / 2], turn: 0, up_mm: 0,
      // a held blank is tilted by the hand (its surface turns); a stage element is lit by a moving light
      held: true, outline: 'rect', corners: c.r, aged: 0, edge: { style: 'clean', side: 'all' }, ...(doc.canvas?.flat ? { flat: true } : {}),
      body: doc.canvas?.flat ? { ...cardBody(c), color: '#ffffff', metal: 0, rough: 1, thick_mm: 0 } : cardBody(c), faces: faceSet(doc, Object.fromEntries(e.faces.map(f => [f, doc.sides[f]])), unsupported),
    };
  });
  // sound (packs/sound.js): clips are packed into the page like images; the rest is notes and levels
  const sound = doc.sound && doc.video ? { ...doc.sound, clips: doc.sound.clips.map(c => { const a = doc.assets[c.asset];
    return { ...c, src: `data:${MIME[a.path.split('.').pop().toLowerCase()] || 'audio/mpeg'};base64,${fs.readFileSync(a.path).toString('base64')}` }; }) } : null;
  return {
    name: doc.name, kind: doc.kind === 'stage' ? 'stage' : 'card', video: doc.video || null, timeline, sound,
    ...(doc.rules?.length ? { rules: doc.rules, ruleSpan: doc.ruleSpan } : {}),
    W, H, pxmm, light: doc.light || 'studio', shots: (doc.shots || []).map(({ from, ...sh }) => sh), effects: doc.effects || [], bench: doc.stage?.background || c.bench, elements, unsupported: [...unsupported],
  };
}

// a file used more than once (the same picture in many steps, an identical mask) goes into scene.blobs once;
// each use becomes "blob#N", which the runtime puts back when it loads
export function pack(scene) {
  const seen = new Map(), count = new Map(), blobs = [];
  const walk = (o, f) => { for (const k in o) { const v = o[k]; if (typeof v === 'string' && v.length > 1024 && v.startsWith('data:')) f(o, k, v); else if (v && typeof v === 'object') walk(v, f); } };
  for (const part of [scene.elements, scene.sound || {}]) walk(part, (o, k, v) => count.set(v, (count.get(v) || 0) + 1));
  for (const part of [scene.elements, scene.sound || {}]) walk(part, (o, k, v) => {
    if (count.get(v) < 2) return;
    if (!seen.has(v)) { seen.set(v, blobs.length); blobs.push(v); }
    o[k] = 'blob#' + seen.get(v);
  });
  if (blobs.length) scene.blobs = blobs;
  return scene;
}

export default {
  name: 'web',
  label: 'Web renderer (live light, WebGL2)',
  describe: 'Builds each face of each element in the browser and lights it live. One renderer for cards, canvases, stages and videos.',
  supports: (doc) => doc.kind === 'room' ? 'rooms use the room engine' : true,
  async build(doc, { outDir, log }) {
    fs.mkdirSync(outDir, { recursive: true });
    const scene = pack(toScene(doc));
    if (scene.unsupported.length) log?.(`web engine: not yet supported, skipped: ${scene.unsupported.join(', ')}`);
    const runtime = fs.readFileSync(path.join(HERE, '..', 'web', 'engine.js'), 'utf8');
    // textures and blends across objects come from open-source shader libraries, bundled in web/glsl.js (tools/vendor-glsl.mjs)
    const js = JSON.stringify(scene), glslRuntime = `<script>${fs.readFileSync(path.join(HERE, '..', 'web', 'glsl.js'), 'utf8')}</script><script>${fs.readFileSync(path.join(HERE, '..', 'web', 'timing.js'), 'utf8')}</script>${(doc.effects || []).length ? `<script>${fs.readFileSync(path.join(HERE, '..', 'web', 'effects.js'), 'utf8')}</script>` : ''}`;   // the surface shader needs it too; timing: easings and springs
    const soundRuntime = scene.sound ? `<script>${fs.readFileSync(path.join(HERE, '..', 'web', 'sound.js'), 'utf8')}</script>` : '';
    const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(doc.name)}</title>
<style>[hidden]{display:none!important}html,body{margin:0;height:100%;background:${scene.bench};overflow:hidden;font:12px system-ui,sans-serif;color:#9aa0a8}canvas{display:block;margin:auto;height:100vh;max-width:100vw;object-fit:contain;touch-action:none}#hud{position:fixed;left:12px;bottom:10px}button{position:fixed;right:12px;bottom:10px;font:inherit;padding:6px 12px;border-radius:6px;border:1px solid #444;background:#1b1d22;color:#ddd}</style></head>
<body><canvas id="gl"></canvas><div id="hud"></div><button id="flip" hidden>Flip</button><div id="bar" hidden style="position:fixed;left:50%;transform:translateX(-50%);bottom:34px;display:flex;gap:10px;align-items:center;background:#000a;padding:6px 12px;border-radius:8px"><button id="play" style="position:static">Pause</button><input id="scrub" type="range" min="0" max="1000" value="0" style="width:min(60vw,420px)"><span id="tc" style="min-width:52px;color:#ddd">0.0 s</span></div>
<script>window.SCENE=${js};</script>${glslRuntime}${soundRuntime}<script>${runtime}</script></body></html>`;
    fs.writeFileSync(path.join(outDir, 'index.html'), html);
    return { entry: 'index.html', files: ['index.html'] };
  },
};
