// The font system (docs/text.md). A font is a family, a weight and a style; a face is the files that carry it.
// Fonts come from the font folders (core/config.js: Fontsource layout, <slug>/files/<slug>-<subset>-<weight>-<style>.woff2),
// or from a file the piece names ("Use the font "brand.otf" as Brand."). Files are read by fontkit (vendor/fontkit.js, MIT).
//   - weights: the nearest one the family has (600 asked, 500 and 700 kept: 700, as CSS does above 500)
//   - styles: italic falls back to normal (with a note) when the family has no italic
//   - characters: every subset of the face is searched in order (latin, latin-ext, vietnamese, greek, cyrillic, …),
//     so "Ọjọ́ Ẹtì" or "Crème brûlée" set in any family that has those letters anywhere
import fs from 'node:fs';
import path from 'node:path';
import * as fontkit from '../vendor/fontkit.js';
import { config } from './config.js';

const OPENED = new Map();          // file → fontkit font
const OWN = new Map();             // family (lower case) → { file, weight, style } from "Use the font …"
const SUBSETS = ['latin', 'latin-ext', 'vietnamese', 'greek', 'greek-ext', 'cyrillic', 'cyrillic-ext', 'devanagari'];
const slugOf = (family) => family.toLowerCase().trim().replace(/\s+/g, '-');

export function open(file) {
  if (!OPENED.has(file)) { let f = null; try { f = fontkit.create(fs.readFileSync(file)); if (f.fonts) f = f.fonts[0]; } catch { f = null; } OPENED.set(file, f); }
  return OPENED.get(file);
}
// a font file the piece brings: "Use the font "fonts/Brand-Bold.otf" as Brand."
export function own(family, file) {
  const f = open(file); if (!f) return null;
  const weight = f.variationAxes?.wght ? f.variationAxes.wght.default : f['OS/2']?.usWeightClass || 400, style = /italic|oblique/i.test(f.subfamilyName || '') ? 'italic' : 'normal';
  const k = family.toLowerCase(), list = (OWN.get(k) || []).filter(o => o.file !== file); list.push({ file, weight, style }); OWN.set(k, list);
  return { family, weight, style };
}

// every file of a family: { weight, style, subset, file }
function filesOf(family) {
  const slug = slugOf(family), out = [];
  for (const root of config.fontsDirs) {
    const dir = path.join(root, slug, 'files'); if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      const m = f.match(new RegExp(`^${slug}-(.+)-(\\d+)-(normal|italic)\\.woff2?$`)); if (m) out.push({ subset: m[1], weight: +m[2], style: m[3], file: path.join(dir, f) });
    }
    if (out.length) break;
  }
  return out;
}

// font → the files to shape with, in order, and what was actually used
export function faceOf(font) {
  if (!font?.family) return null;
  const mine = OWN.get(font.family.toLowerCase());
  const all = mine ? mine.map(o => ({ ...o, subset: 'latin' })) : filesOf(font.family); if (!all.length) return null;
  const notes = [], want = font.weight || 400;
  let style = font.style || 'normal';
  if (!all.some(f => f.style === style)) { notes.push(`${font.family} has no ${style}; set upright`); style = 'normal'; }
  const ws = [...new Set(all.filter(f => f.style === style).map(f => f.weight))];
  // CSS's rule: below 400 look lighter first, above 500 heavier first, 400 and 500 try each other first
  const dist = (w) => w === want ? 0 : want > 500 ? (w > want ? w - want : 1000 + want - w) : want < 400 ? (w < want ? want - w : 1000 + w - want) : w >= want && w <= 500 ? w - want : w < want ? 1000 + want - w : 2000 + w;
  const weight = ws.sort((a, b) => dist(a) - dist(b))[0];
  if (weight !== want) notes.push(`${font.family} has no weight ${want}; using ${weight}`);
  const pick = all.filter(f => f.style === style && f.weight === weight).sort((a, b) => rank(a.subset) - rank(b.subset));
  const fonts = [], files = [];
  for (const p of pick) { let f = open(p.file); if (!f) continue;
    // a variable font is set at the weight asked for, exactly
    if (f.variationAxes?.wght && want !== weight) { const ax = f.variationAxes.wght, v = Math.max(ax.min, Math.min(ax.max, want)); f = varOf(p.file, f, v); if (/has no weight/.test(notes[notes.length - 1] || '')) notes.pop(); }
    fonts.push(f); files.push(p.file); }
  return fonts.length ? { fonts, files, weight, style, notes } : null;
}
const VARS = new Map();
const varOf = (file, f, w) => { const k = file + '@' + w; if (!VARS.has(k)) VARS.set(k, f.getVariation({ wght: w })); return VARS.get(k); };
const rank = (s) => { const i = SUBSETS.indexOf(s); return i < 0 ? 99 : i; };

// the families in the font folders: { family, weights, italic }
export function listFonts() {
  const seen = new Map();
  for (const root of config.fontsDirs) {
    if (!root || !fs.existsSync(root)) continue;
    for (const slug of fs.readdirSync(root)) {
      if (seen.has(slug)) continue;
      const fs2 = filesOf(slug.replace(/-/g, ' ')); if (!fs2.length) continue;
      seen.set(slug, { family: slug.split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' '), weights: [...new Set(fs2.map(f => f.weight))].sort((a, b) => a - b), italic: fs2.some(f => f.style === 'italic') });
    }
  }
  for (const [k, os] of OWN) seen.set(k, { family: k, weights: os.map(o => o.weight), italic: os.some(o => o.style === 'italic'), files: os.map(o => o.file) });
  return [...seen.values()];
}
