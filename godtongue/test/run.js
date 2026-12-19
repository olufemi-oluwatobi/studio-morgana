// godtongue tests: good cards compile, broken cards fail with a clear message on the right line.
import fs from 'node:fs';
import { bbox } from '../packs/shapes.js';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, createRegistry } from '../index.js';
import { toScene } from '../engines/web.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ex = path.join(ROOT, 'examples');
let pass = 0, fail = 0;
const ok = (name, cond, info = '') => { cond ? pass++ : fail++; console.log(`${cond ? '✓' : '✗'} ${name}${cond ? '' : '  ' + info}`); };

// good cards
for (const f of ['hello.gt', 'marilyn.gt']) {
  const r = compile(fs.readFileSync(path.join(ex, f), 'utf8'), { baseDir: ex });
  ok(`compiles ${f}`, r.ok, JSON.stringify(r.diagnostics));
}
const tpl = fs.readFileSync(path.join(ex, 'batch', 'template.gt'), 'utf8');
const rb = compile(tpl, { baseDir: path.join(ex, 'batch'), vars: { id: 'oxana', name: 'Oxana', photo: 'oxana.jpg' } });
ok('batch template with $id $name $photo', rb.ok && rb.doc.layers.signature.text === 'Oxana' && rb.doc.id === 'godtongue/oxana', JSON.stringify(rb.diagnostics));

// broken cards: [name, source, expected line, words the message or hint must contain]
const B = 'create a card called t.\ndraw a bezel called frame.\non the front.\n';
const cases = [
  ['unknown verb', B + 'plait the card with chrome.', 4, 'did you mean "plate"'],
  ['unknown material', B + 'plate the frame with chrom.', 4, 'chrome'],
  ['undefined variable', B + 'plate the frame with $gild.', 4, '$gild is not defined'],
  ['missing image', B + 'print @nobody.jpg in the window.', 4, "can't find @nobody.jpg"],
  ['unknown layer', B + 'plate the fram with chrome.', 4, 'did you mean "frame"'],
  ['recipe never closed', B + 'define $x as:\n plate it with gold.', 4, 'end.'],
  ['"it" before anything', 'on the front.\nplate it with chrome.', 2, 'nothing to point at'],
  ['unknown style', B + 'use the fluffy style.', 4, 'no style called'],
  ['unknown spray', B + 'spray the frame with sparkles.', 4, 'unknown spray'],
  ['enamel needs a colour', B + 'enamel the frame in chrome.', 4, 'is a metal'],
  ['plate needs a metal', B + 'plate the frame with ivory.', 4, 'plating needs a metal'],
  ['unknown generator', 'create a card called t.\ndraw a unicorn called u.', 2, 'nothing called "unicorn"'],
  ['wrong side', B + 'on the edge.', 4, 'front or on the back'],
  ['unknown stock', 'create a card called t from plastic.', 1, 'not a blank stock'],
  ['studs on nothing', 'create a card called t.\nset studs along the moon.', 2, 'no outline to follow'],
];
for (const [name, src, line, words] of cases) {
  const r = compile(src, { baseDir: ex });
  const d = r.diagnostics.find(x => x.level === 'error');
  const text = d ? `${d.msg} ${d.hint || ''}` : '';
  ok(`fails clearly: ${name}`, !r.ok && d.line === line && text.includes(words), `got line ${d?.line}: ${text}`);
}
// geometry: arithmetic, elements, manipulations, definitions
{
  const r = compile(fs.readFileSync(path.join(ex, 'rose-and-plane.gt'), 'utf8'), { baseDir: ex });
  ok('compiles rose-and-plane.gt', r.ok, JSON.stringify(r.diagnostics));
  ok('a rose ring has 5 petals; "petals 6" gives 6', r.doc.layers['big-rose-petal']?.shapes.length === 5 && r.doc.layers['small-rose-1-petal']?.shapes.length === 6);
  ok('"place 2 roses" makes small-rose-1 and small-rose-2', !!r.doc.layers['small-rose-1'] && !!r.doc.layers['small-rose-2']);
  ok('"mirror the leaf" doubles it', r.doc.layers['big-rose-leaf']?.shapes.length === 2);
  ok('"its petal" finds big-rose-petal', r.doc.sides.front.steps.some(st => st.area.terms.some(t => t.ref === 'big-rose-petal')));
  const t = compile('create a card called t.\ndefine $a as 10.\ndraw a circle called c, $a * 2 + 5 big, at 100 100.\nmove c by -$a 0.', { baseDir: ex });
  const b = t.doc.layers.c && require_bbox(t.doc.layers.c);
  ok('arithmetic: $a * 2 + 5 = 25, -$a moves left', t.ok && Math.round(b[2] - b[0]) === 50 && Math.round((b[0] + b[2]) / 2) === 90, JSON.stringify(t.diagnostics) + JSON.stringify(b));
  const sq = compile('create a card called t.\ndraw a rectangle called r, 100 by 50, at 0 0.\nturn r 90 degrees.', { baseDir: ex });
  const q = require_bbox(sq.doc.layers.r);
  ok('turn 90 degrees swaps width and height', Math.round(q[2] - q[0]) === 50 && Math.round(q[3] - q[1]) === 100);
}
function require_bbox(L) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const s of L.shapes) for (const [x, y] of s.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return [x0, y0, x1, y1]; }
const G = 'create a card called t.\n';
for (const [name, src, line, words] of [
  ['place something undefined', G + 'place a tulip at 100 100.', 2, 'nothing called "tulip"'],
  ['definition without its recipe', G + 'define a tulip with $size 10.', 2, 'needs its recipe'],
  ['move without a where', G + 'draw a circle called c.\nmove c.', 3, 'move it where'],
  ['a shape with two points', G + 'draw a shape called s from 0 0 to 10 10.', 2, 'at least three points'],
  ['an open bracket', G + 'draw a circle called c, (10 + 2 big.', 2, 'bracket is not closed'],
]) {
  const r = compile(src, { baseDir: ex }), d = r.diagnostics.find(x => x.level === 'error'), text = d ? `${d.msg} ${d.hint || ''}` : '';
  ok(`fails clearly: ${name}`, !r.ok && d.line === line && text.includes(words), `got line ${d?.line}: ${text}`);

// a placed object may paint itself: its own colours follow its parts to their placed names, and can be changed after
{
  const r = compile('Let there be a flat canvas called t, 400 by 200.\ndefine a dot as:\n  draw a circle called c, 20 big.\n  make the c #ff0000.\nend.\nplace a dot called d1 at 100 100.\nplace a dot called d2 at 300 100, size 50.\nmake the d2-c #0000ff.\n', {});
  const steps = r.doc.sides.front.steps.map((s) => [s.area?.terms?.[0]?.ref, s.mat?.color ?? s.params?.color]);
  const L = r.doc.layers['d2-c'], w = L.path.rect[2] - L.path.rect[0];
  ok('a placed object keeps its own colours, and they can be changed after', r.ok && steps.some(([a]) => a === 'd1-c') && steps.filter(([a]) => a === 'd2-c').length >= 1 && Math.round(w) === 20, JSON.stringify(steps) + ' w ' + w);
}
}
// several problems are all reported, not just the first
const many = compile(B + 'plait it.\nplate the fram with chrome.\nspray the frame with fizz.', { baseDir: ex });
ok('reports every problem in one run', many.diagnostics.filter(d => d.level === 'error').length === 3, JSON.stringify(many.diagnostics.map(d => d.msg)));

// ── rooms
{
  const { buildScene } = await import('../rooms/build.js');
  const crypto = await import('node:crypto');
  const golden = path.join(ROOT, 'test', 'golden-rooms.json');
  const G = fs.existsSync(golden) ? JSON.parse(fs.readFileSync(golden, 'utf8')) : {};
  const rx = path.join(ex, 'rooms');
  for (const f of fs.readdirSync(rx).filter(f => f.endsWith('.gt'))) {
    const r = compile(fs.readFileSync(path.join(rx, f), 'utf8'), { baseDir: rx, file: f });
    ok(`room compiles ${f}`, r.ok && r.doc.kind === 'room', JSON.stringify(r.diagnostics));
    if (!r.ok) continue;
    const hash = crypto.createHash('sha256').update(JSON.stringify(buildScene(r.doc.room))).digest('hex').slice(0, 16);
    if (process.env.BLESS) G[f] = hash;
    ok(`room scene unchanged ${f}`, G[f] === hash, `golden ${G[f]} now ${hash} (run with BLESS=1 if the change is intended)`);
  }
  if (process.env.BLESS) fs.writeFileSync(golden, JSON.stringify(G, null, 1));
  // card IR goldens: the compiled document every renderer reads (asset paths dropped, content hashes kept)
  const cgold = path.join(ROOT, 'test', 'golden-cards.json');
  const CG = fs.existsSync(cgold) ? JSON.parse(fs.readFileSync(cgold, 'utf8')) : {};
  const CARDS = ['hello.gt', 'marilyn.gt', 'rose-and-plane.gt', 'lounge-card.gt', 'the-bride.gt', 'the-bride-v10.gt', 'goku/goku.gt'];
  const strip = (k, v) => (k === 'path' || k === 'file' || k === 'baseDir') ? undefined : v;
  for (const f of CARDS) {
    const fp = path.join(ex, f);
    const r = compile(fs.readFileSync(fp, 'utf8'), { baseDir: path.dirname(fp) });
    if (!r.ok) { ok(`card compiles ${f}`, false, JSON.stringify(r.diagnostics)); continue; }
    const hash = crypto.createHash('sha256').update(JSON.stringify(r.doc, strip)).digest('hex').slice(0, 16);
    if (process.env.BLESS) CG[f] = hash;
    ok(`card IR unchanged ${f}`, CG[f] === hash, `golden ${CG[f]} now ${hash} (run with BLESS=1 if the change is intended)`);
    // order 0.1: every document has a stage and an elements table; a card is one element with its faces
    const el = r.doc.elements?.card;
    ok(`element table ${f}`, !!r.doc.stage && !!el && el.faces.join() === Object.keys(r.doc.sides).join(), 'card must be one element whose faces are its sides');
  }
  if (process.env.BLESS) fs.writeFileSync(cgold, JSON.stringify(CG, null, 1));
  // canvas word and the web engine's scene
  { const cp = path.join(ex, 'canvas', 'post.gt'); const r = compile(fs.readFileSync(cp, 'utf8'), { baseDir: path.dirname(cp) });
    ok('canvas: any size, whole grid is the body', r.ok && r.doc.kind === 'canvas' && r.doc.card.grid.join() === '1080,1350' && r.doc.card.rect.join() === '0,0,1080,1350', JSON.stringify(r.diagnostics));
    const { toScene } = await import('../engines/web.js');
    const sc = toScene(r.doc);
    { const F = sc.elements[0].faces.front; ok('web scene: one mask per step, materials resolved', F.length === r.doc.sides.front.steps.length && F.every(s => s.mask.startsWith('data:image/svg+xml')) && F.find(s => s.op === 'plate').mat.metal === 1); }
    // design effects: gradients, opacity and blend, shadow, glow, photo adjustments and frames, text layout, placed paths
    { const fp = path.join(ex, 'canvas', 'effects.gt'); const fr = compile(fs.readFileSync(fp, 'utf8'), { baseDir: path.dirname(fp) });
      const st = fr.ok ? fr.doc.sides.front.steps : [], by = (op, n = 0) => st.filter(x => x.op === op)[n];
      ok('effects poster compiles', fr.ok, JSON.stringify(fr.diagnostics));
      ok('gradient: stops, angle, radial', fr.ok && by('enamel').params.gradient.stops.length === 3 && by('enamel').params.gradient.angle === 80 && by('enamel', 1).params.gradient.radial === true);
      ok('opacity and blend mode', fr.ok && by('enamel', 2).params.opacity === .85 && by('enamel', 2).params.blend === 'multiply');
      ok('shadow: offsets, blur, colour, opacity', fr.ok && by('shadow', 1).params.dx === 6 && by('shadow', 1).params.dy === 10 && by('shadow', 1).params.blur === 14 && by('shadow', 1).params.color === '#2a0a3a' && by('shadow', 1).params.opacity === .6);
      ok('glow: colour, width, strength', fr.ok && by('glow').params.color === '#ffd98a' && by('glow').params.blur === 90 && by('glow').params.strength === 2);
      ok('photo: fills its shape, with adjustments', fr.ok && by('print').image.rect.join() === '60,140,380,380' && by('print').image.filter === 'contrast(1.25) grayscale(1)');
      const L = fr.ok ? fr.doc.layers : {};
      ok('text: lines, leading, alignment', fr.ok && L.title.lines.join('|') === 'Golden|Hour' && L.title.leading === .92 && L.title.align === 'left');
      ok('text: wraps to a width', fr.ok && L.body.lines.length >= 3 && L.body.lines.join(' ') === L.body.text);
      ok('text: on an arc', fr.ok && L.arc.curve === 222);
      ok('path: placed, scaled and turned', fr.ok && /translate\(720 640\) rotate\(-24\) scale\(1.6\)/.test(L.leaf.svg));
      const { maskSvg } = await import('../engines/web.js');
      ok('text masks: tspans per line, textPath on an arc (as text)', fr.ok && (maskSvg(fr.doc, { terms: [{ ref: 'title' }] }, { asText: true }).match(/<tspan/g) || []).length === 2 && /<textPath/.test(maskSvg(fr.doc, { terms: [{ ref: 'arc' }] }, { asText: true })));
      ok('text masks: glyph outlines from the font, no font file embedded', fr.ok && /<path id="L-title" fill="#fff" d="M/.test(maskSvg(fr.doc, { terms: [{ ref: 'title' }] })) && !/@font-face/.test(maskSvg(fr.doc, { terms: [{ ref: 'title' }] })));
      const vp = path.join(ex, 'video', 'fade-ease.gt'); const vr = compile(fs.readFileSync(vp, 'utf8'), { baseDir: path.dirname(vp) });
      ok('motion: fades and easing', vr.ok && vr.doc.elements.title.fades.map(f => f.to).join() === '1,0' && vr.doc.elements.ball.moves[0].ease === 'bounce', JSON.stringify(vr.diagnostics));
      const bad = compile('create a canvas called x, 100 by 100.\non the front.\nenamel the card in a gradient from #ffffff.', {});
      ok('a gradient with one colour is explained', !bad.ok && bad.diagnostics.some(d => /two colours/.test(d.msg)));
    }
    // the second ten: measured text, fit, turn, stroke, inner shadow, adjust, duotone, grain, shapes, align, distribute, grid, motion presets
    { const fp = path.join(ex, 'canvas', 'launch.gt'); const fr = compile(fs.readFileSync(fp, 'utf8'), { baseDir: path.dirname(fp) });
      ok('launch poster compiles', fr.ok, JSON.stringify(fr.diagnostics));
      const L = fr.ok ? fr.doc.layers : {}, st = fr.ok ? fr.doc.sides.front.steps : [], by = (op, n = 0) => st.filter(x => x.op === op)[n];
      const { textWidth } = await import('../packs/text.js');
      const jost = { family: 'Jost', weight: 400, style: 'normal' };
      ok('text is measured in its font', Math.abs(textWidth('Hello', 1000, 0, jost) - textWidth('Hello', 1000, 0, null)) > 1 && textWidth('iiii', 100, 0, jost) < textWidth('MMMM', 100, 0, jost));
      ok('wrapped lines fit the width', fr.ok && L.body.lines.length === 2 && L.body.lines.every(l => textWidth(l, 30, 0, jost) <= 880));
      ok('fit: the longest line is as wide as asked', fr.ok && Math.abs(textWidth('LAUNCH DAY', L.title.size, 0, L.title.font) - 780) < 2);
      ok('text can be turned', fr.ok && L.new.turn === -6);
      ok('align left: both boxes share an edge', fr.ok && Math.abs(L.title.box[0] - L.when.box[0]) < .2);
      const mid = (n) => { const ys = L[n].shapes.flatMap(sh => sh.pts.map(q => q[1])); return (Math.min(...ys) + Math.max(...ys)) / 2; }, bx = (n) => { const xs = L[n].shapes.flatMap(sh => sh.pts.map(q => q[0])); return [Math.min(...xs), Math.max(...xs)]; };
      ok('align middle', fr.ok && ['two', 'three', 'four'].every(n => Math.abs(mid(n) - mid('one')) < .2));
      ok('distribute: equal gaps', fr.ok && Math.abs((bx('two')[0] - bx('one')[1]) - (bx('four')[0] - bx('three')[1])) < .2 && Math.abs((bx('three')[0] - bx('two')[1]) - (bx('two')[0] - bx('one')[1])) < .2);
      ok('grid of copies', fr.ok && L.dot.shapes.length === 40);
      ok('new shapes', fr.ok && L.one.shapes[0].pts.length > 6 && L.tag.shapes.length === 2 && L.four.shapes[0].pts.length === 7);
      ok('flat stroke is a ring outside the area', fr.ok && st.some(x => x.op === 'enamel' && x.area.terms[0].ref === 'title' && x.area.terms[0].mod === 'halo' && x.area.terms[0].r === 8));
      ok('inner shadow, adjust, grain, duotone', fr.ok && by('inshadow').params.blur === 10 && by('adjust').params.filter === 'blur(18px) brightness(1.15)' && by('grain').params.amount === .22 && by('print').image.duotone.join() === '#1b1145,#ff9a5a');
      ok('"stroke the petal, 3 wide" still hollows a shape', compile('create a canvas called x, 100 by 100.\ndraw a circle called c, 20 big, at 50 50.\nstroke the c, 3 wide.', {}).doc.layers.c.shapes[0].paint === 'stroke');
      const vp = path.join(ex, 'video', 'presets.gt'); const vr = compile(fs.readFileSync(vp, 'utf8'), { baseDir: path.dirname(vp) }), E = vr.doc.elements;
      ok('motion presets: entrances, exits, loops', vr.ok && E.badge.enter.style === 'pop' && E.wheel.enter.style === 'rise' && E.tag.enter.style === 'zoom' && E.banner.exit.style === 'shrink' && E.wheel.loops[0].kind === 'spin' && E.wheel.loops[0].period === 3 && E.badge.loops[0].amp === 16 && E.tag.loops[0].amp === 8, JSON.stringify(vr.diagnostics));
    }
    // close-out: flat mode, loops, feather, vignette, vector export
    { const fp = path.join(ex, 'canvas', 'pattern.gt'); const fr = compile(fs.readFileSync(fp, 'utf8'), { baseDir: path.dirname(fp) });
      ok('flat loop poster compiles', fr.ok, JSON.stringify(fr.diagnostics));
      const L = fr.ok ? fr.doc.layers : {}, st = fr.ok ? fr.doc.sides.front.steps : [];
      ok('repeat: numbered layers and one name for all', fr.ok && !!L['orbit-9'] && !L['orbit-10'] && L.orbit.shapes.length === 9 && L.ray.shapes.length === 12);
      ok('repeat: $n and $i feed sums', fr.ok && Math.abs(Math.max(...L['orbit-3'].shapes[0].pts.map(q => q[0])) - (540 + 210)) < .5 && L['orbit-3'].shapes[0].width === 5);
      ok('repeat: $n does not leak', !compile('create a canvas called x, 100 by 100.\nrepeat 2 times as:\n draw a circle called c, 10 big.\nend.\ndraw a circle called d, $n big.', {}).ok);
      const { toScene } = await import('../engines/web.js'), sc = toScene(fr.doc);
      ok('flat: the scene says so, on a white unlit body', fr.ok && fr.doc.canvas.flat === true && sc.elements[0].flat === true && sc.elements[0].body.color === '#ffffff');
      ok('lit canvases are unchanged', !toScene(compile(fs.readFileSync(path.join(ex, 'canvas', 'post.gt'), 'utf8'), { baseDir: path.join(ex, 'canvas') }).doc).elements[0].flat);
      ok('feather and vignette', fr.ok && st.find(x => x.params?.feather)?.params.feather === 6 && st.find(x => x.op === 'vignette').params.amount === .35 && st.find(x => x.op === 'vignette').params.color === '#1f3a5f');
      const { toSvg } = await import('../engines/svg.js'), svg = fr.ok ? toSvg(fr.doc) : '';
      ok('vector export: one svg, gradients, text as text, unique ids', /^<svg /.test(svg) && /<radialGradient/.test(svg) && /RADIAL<\/text>/.test(svg) && new Set(svg.match(/ id="[^"]+"/g)).size === svg.match(/ id="[^"]+"/g).length);
      const l2 = compile(fs.readFileSync(path.join(ex, 'canvas', 'launch.gt'), 'utf8'), { baseDir: path.join(ex, 'canvas') }), s2 = toSvg(l2.doc);
      ok('vector export: photo embedded, what is left out is listed', /<image href="data:image\/jpeg/.test(s2) && /left out[^>]*adjust/.test(s2) && /left out[^>]*grain/.test(s2));
    }
    // the plain-English layer: let, make, give, move, change, when
    { const E = (src, o = {}) => compile(src, o), C = 'Let there be a flat canvas called x, 400 by 400.\n';
      const fp = path.join(ex, 'canvas', 'pattern-en.gt'), fr = E(fs.readFileSync(fp, 'utf8'), { baseDir: path.dirname(fp) });
      ok('english pattern compiles', fr.ok, JSON.stringify(fr.diagnostics));
      const L = fr.doc.layers, st = fr.doc.sides.front.steps, refs = st.map(x => `${x.op}:${x.area.terms[0].ref}`);
      ok('let there be a flat canvas', fr.doc.kind === 'canvas' && fr.doc.canvas.flat === true && fr.doc.name === 'pattern');
      ok('plurals: numbered things and one name for all', !!L['orbit-9'] && !L['orbit-10'] && L.orbit.shapes.length === 9 && L.ray.shapes.length === 12);
      ok('plurals: each bigger than the last', Math.abs(Math.max(...L['orbit-3'].shapes[0].pts.map(q => q[0])) - 750) < .5);
      ok('plurals: a ring goes round its centre', Math.abs(Math.max(...L['ray-4'].shapes[0].pts.map(q => q[0])) - (540 + 450 + 56.25)) < 1);   // a shape's point is the middle of what is drawn
      ok('let names a value that make understands', st.find(x => x.area.terms[0].ref === 'title').material && fr.doc.materials[st.find(x => x.area.terms[0].ref === 'title').material].hex === '#1f3a5f');
      ok('the order of sentences does not matter: things stack as they were let', refs.join() === 'enamel:card,enamel:orbit,enamel:ray,enamel:ray-3,enamel:core,enamel:title,enamel:sub,vignette:card', refs.join());
      ok('"the third ray" is one of the rays', refs.includes('enamel:ray-3'));
      ok('see-through and feathered ride on the colour', st.find(x => x.area.terms[0].ref === 'orbit').params.opacity === .7 && st.find(x => x.area.terms[0].ref === 'core').params.feather === 6);
      const shuffled = fs.readFileSync(fp, 'utf8').split('\n'), mk = shuffled.filter(l => /^Make /.test(l)).reverse(), others = shuffled.filter(l => !/^Make /.test(l));
      ok('reversing the make sentences gives the same steps', JSON.stringify(E([...others, ...mk].join('\n'), {}).doc.sides.front.steps.map(x => [x.op, x.area.terms[0].ref, x.params])) === JSON.stringify(st.map(x => [x.op, x.area.terms[0].ref, x.params])));
      const lp = path.join(ex, 'canvas', 'launch-en.gt'), lr = E(fs.readFileSync(lp, 'utf8'), { baseDir: path.dirname(lp) }), ls = lr.ok ? lr.doc.sides.front.steps.map(x => `${x.op}:${x.area.terms[0].ref}`) : [];
      ok('english launch poster compiles', lr.ok, JSON.stringify(lr.diagnostics));
      ok('a thing paints as shadow, frost, colour, outline', ls.join().includes('shadow:glass,adjust:glass,enamel:glass,enamel:glass'), ls.join());
      ok('craft words stay with their thing: the photo is printed under what was let later', ls.indexOf('print:photo') > 0 && ls.indexOf('print:photo') < ls.indexOf('enamel:dot'));
      ok('the page grain goes over everything', ls.at(-1) === 'grain:card');
      ok('make … line up, evenly spaced', lr.ok && Math.abs(lr.doc.layers.title.box[0] - lr.doc.layers.when.box[0]) < .2);
      ok('give … an inner shadow', lr.ok && lr.doc.sides.front.steps.filter(x => x.op === 'inshadow').length === 4);
      const g = E(C + 'Let there be a circle called sun, 50 big, at 200 200.\nMake the sun glow.\nGive the glow a width of 90.\nGive the sun the colour #ffb347.\nMake it 2 times bigger, turned 10.');
      ok('give sets a value on an effect; "it" carries on', g.ok && g.doc.sides.front.steps.map(x => x.op).join() === 'glow,enamel' && g.doc.sides.front.steps[0].params.blur === 90, JSON.stringify(g.diagnostics));
      ok('make … bigger changes the thing itself', g.ok && Math.abs(Math.max(...g.doc.layers.sun.shapes[0].pts.map(q => q[0])) - 300) < 1);
      const mat = E('Let there be a card called m from stainless.\nLet there be a circle called dot, 40 big, at 300 300.\nMake the dot gold.\nEmboss the dot, 0.3 mm.');
      ok('a material is a known word too', mat.ok && mat.doc.sides.front.steps.map(x => x.op).join() === 'plate,emboss', JSON.stringify(mat.diagnostics));
      const tx = E(C + 'Write "Hello" called t in Jost, at 100 100, size 40.\nMake the t uppercase.\nGive the t a size of 80.\nMove the t to 200 200.\nMove it 20 right, 10 down.');
      ok('text: uppercase, size, move', tx.ok && tx.doc.layers.t.text === 'HELLO' && tx.doc.layers.t.size === 80 && Math.abs((tx.doc.layers.t.box[0] + tx.doc.layers.t.box[2]) / 2 - 220) < 1, JSON.stringify(tx.diagnostics));
      const bad = E(C + 'Let there be a circle called sun, 50 big.\nMake the sun glowy.\nMake the moon red.\nLet there be 3 circles called c, in a grid 2 by 2, 10 apart.');
      ok('unknown words and things are explained', bad.diagnostics.some(d => /glowy/.test(d.msg) && /glow/.test(d.hint || '')) && bad.diagnostics.some(d => /nothing called "moon"/.test(d.msg)) && bad.diagnostics.some(d => /holds 4, not 3/.test(d.msg)));
      const old = E('create a canvas called x, 400 by 400.\ndraw a circle called p, 20 big.\ndraw a circle called q, 20 big.\non the front.\nmake the q #ff0000.\nmake the p #00ff00, shadowed.');
      ok('a piece that starts with "create" still paints in sentence order', old.ok && old.doc.sides.front.steps.map(x => `${x.op}:${x.area.terms[0].ref}`).join() === 'enamel:q,shadow:p,enamel:p', JSON.stringify(old.diagnostics));
      const vp = path.join(ex, 'video', 'events-en.gt'), vr = E(fs.readFileSync(vp, 'utf8'), { baseDir: path.dirname(vp) }), el = vr.doc.elements || {};
      ok('english events video compiles', vr.ok, JSON.stringify(vr.diagnostics));
      ok('move over time, with easing', vr.ok && el.ball.moves[0].t0 === .5 && el.ball.moves[0].dur === 1.4 && el.ball.moves[0].ease === 'bounce' && el.ball.moves[0].to.join() === '880,300');
      ok('when the ball arrives: the next thing starts as it lands', vr.ok && Math.abs(el.banner.fades[0].t0 - 1.9) < 1e-9 && el.banner.fades[0].to === 1);
      ok('when the banner appears: a chain of moments', vr.ok && Math.abs(el.ball.moves[1].t0 - 2.3) < 1e-9 && el.ball.moves[1].scale === 1.3 && el.ball.moves[2].scale === 1 && el.banner.loops[0].t0 === 2.3);
      ok('a relative move starts from where the thing ended up', vr.ok && el.ball.moves.at(-1).to.join() === '880,600');
      const nv = E(C + 'Let there be a circle called p, 20 big.\nWhen the video starts, make the p float.\nChange the p to invisible over 1 s.');
      ok('events and changes say what they need', nv.diagnostics.some(d => /events need a video/.test(d.msg)) && nv.diagnostics.some(d => /only an object on a stage/.test(d.msg)));
      const pr = E(C + 'Let there be a circle called o, 100 big, at 200 200.\nMake the o hollow, 3 wide.\nGive the o an outline in #ffffff, 2 wide, 88% see-through.\nLet there be a line called r, from 10 10 to 300 10.\nMake the r dashed, 18 on 12 off.\nLet there be a rectangle called f, 400 by 100, at 200 350.\nMake the f a gradient from transparent to #0b0604.');
      ok('proof fixes: hollow keeps its width, see-through on an effect, dashed, transparent gradient stops', pr.ok && pr.doc.layers.o.shapes[0].width === 3 && pr.doc.layers.r.shapes[0].dash && Math.abs(pr.doc.sides.front.steps.find(x => x.area.terms[0].mod === 'halo').params.opacity - .12) < 1e-9 && pr.doc.sides.front.steps.find(x => x.params?.gradient).params.gradient.stops[0] === '#0b060400', JSON.stringify(pr.diagnostics));
      for (const f of ['brand-guide', 'album-cover', 'player-skin']) { const fp = path.join(ex, 'proof', f + '.gt'), r = E(fs.readFileSync(fp, 'utf8'), { baseDir: path.dirname(fp) }); ok(`proof piece compiles cleanly: ${f}`, r.ok && !r.diagnostics.length, JSON.stringify(r.diagnostics)); }
      { const lp = path.join(ex, 'canvas', 'layout-en.gt'), r = E(fs.readFileSync(lp, 'utf8'), { baseDir: path.dirname(lp) }), L = r.doc?.layers || {}, st = r.doc?.sides.front.steps || [];
        const bb = (n) => L[n].shapes ? (() => { const xs = L[n].shapes.flatMap(q => q.pts.map(p => p[0])), ys = L[n].shapes.flatMap(q => q.pts.map(p => p[1])); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; })() : L[n].box;
        const hex = (n) => r.doc.materials[st.find(x => x.op === 'enamel' && x.area.terms[0].ref === n)?.material]?.hex;
        ok('layout example compiles cleanly', r.ok && !r.diagnostics.length, JSON.stringify(r.diagnostics));
        ok('page anchor uses the margin; a heading style applies its font and colour', r.ok && L['h-colour'].box[0] === 60 && L['h-colour'].font.family === 'Martian Mono' && hex('h-colour') === '#c19a4b');
        ok('under a left-aligned heading: left edges line up, with the gap', r.ok && Math.abs(bb('swatch')[0] - 60) < .2 && Math.abs(bb('swatch')[1] - (L['h-colour'].box[3] + 30)) < .2);
        ok('one label in each swatch, at the bottom left, inset', r.ok && [1, 2, 3, 4].every(k => Math.abs(L[`swatch-label-${k}`].box[0] - (bb(`swatch-${k}`)[0] + 14)) < .2 && Math.abs(L[`swatch-label-${k}`].box[3] - (bb(`swatch-${k}`)[3] - 14)) < .2));
        ok('readable picks dark on light swatches, light on dark', r.ok && hex('swatch-label-1') === '#efe6d8' && hex('swatch-label-2') === '#0b0b10' && hex('swatch-label-4') === '#0b0b10');
        const nb = L.new.box, sb = bb('sticker'), ib = bb('icon'), pb = bb('play');
        ok('text centred in a circle', r.ok && Math.abs((nb[0] + nb[2]) / 2 - (sb[0] + sb[2]) / 2) < .5 && Math.abs((nb[1] + nb[3]) / 2 - (sb[1] + sb[3]) / 2) < .5);
        ok('a triangle is centred by eye, not by its box', r.ok && (ib[0] + ib[2]) / 2 > (pb[0] + pb[2]) / 2 + 1 && Math.abs((ib[1] + ib[3]) / 2 - (pb[1] + pb[3]) / 2) < .5);
        ok('beside: after the gap, on the middle', r.ok && Math.abs(L.side.box[0] - (pb[2] + 20)) < .2);
        ok('table: cells in columns, right-aligned last column, rows and words as sets', r.ok && L['list-1-3'].align === 'right' && Math.abs(L['list-1-3'].at[0] - 1120) < .2 && L['list-3-2'].text === 'Ember Season' && hex('list-row-3') === '#2a6fc4' && hex('list-3-2') === createRegistry().colors.get('white') && hex('list-1-2') === '#efe6d8');
      }
      for (const f of ['brand-guide', 'player-skin']) { const fp = path.join(ex, 'proof', f + '.gt'), src = fs.readFileSync(fp, 'utf8'), nums = (src.match(/\bat \d+ \d+/g) || []).length; ok(`${f} places by words: ${nums} fixed positions`, nums <= 4); }
      const ref = createRegistry().reference();
      ok('known words are listed for the reference', ref.words.length > 30 && ref.words.some(w => w.words.includes('glow') && w.kind === 'effect'));
    }
    // the catalogue: everything the compiler emits and the renderer reads is listed; its phrases compile; the doc is current
    { const { audit, build } = await import('../tools/catalogue.mjs'), miss = await audit();
      ok('catalogue: every property used is catalogued', !miss.length, miss.map(m => `${m.key} (${m.where})`).join(', '));
      const { check } = await import('./catalogue-phrases.mjs'), bad = check().filter(c => !c.ok);
      ok('catalogue: its phrases compile and do what it says', !bad.length, bad.map(b => `${b.name} ${b.errors.join('; ')}`).join(' | '));
      const md = (await build()).md, onDisk = fs.existsSync(path.join(path.dirname(ex), 'docs', 'catalogue.md')) ? fs.readFileSync(path.join(path.dirname(ex), 'docs', 'catalogue.md'), 'utf8') : '';
      ok('catalogue: docs/catalogue.md is up to date (node tools/catalogue.mjs)', md === onDisk);
    }
    // element model: bodies, layering, paint
    const sp = path.join(ex, 'stage', 'three-bodies.gt'); const st = compile(fs.readFileSync(sp, 'utf8'), { baseDir: path.dirname(sp) });
    ok('stage compiles with four elements', st.ok && st.doc.kind === 'stage' && Object.keys(st.doc.elements).join() === 'memo,ticket,plaque,swatch', JSON.stringify(st.diagnostics));
    ok('bodies: paper, card stock, metal', st.ok && st.doc.elements.memo.body.family === 'paper' && st.doc.elements.ticket.body.family === 'card' && st.doc.elements.plaque.body.family === 'metal' && st.doc.elements.memo.edge.style === 'torn');
    ok('layering: send behind', st.ok && st.doc.elements.swatch.order < st.doc.elements.plaque.order && st.doc.elements.swatch.order > st.doc.elements.ticket.order);
    const { mixPigments } = await import('../packs/elements.js');
    const g = mixPigments([{ pigment: 'phthalo blue', amount: 1 }, { pigment: 'hansa yellow', amount: 2 }]), gv = [1, 3, 5].map(i => parseInt(g.slice(i, i + 2), 16));
    ok(`paint: blue and yellow make green (${g})`, gv[1] > gv[0] && gv[1] > gv[2]);
    ok('spray with a paint records gun settings', st.ok && st.doc.sides.swatch.steps[0].kind === 'paint' && st.doc.sides.swatch.steps[0].params.passes === 2 && st.doc.sides.swatch.steps[1].params.soft === true);
    // motion words
    const mp = path.join(ex, 'video', 'mean-reversion.gt'); const mv = compile(fs.readFileSync(mp, 'utf8'), { baseDir: path.dirname(mp) });
    ok('video: 24 s timeline compiles', mv.ok && mv.doc.video.seconds === 24, JSON.stringify(mv.diagnostics?.slice(0, 2)));
    ok('motion: enter, slam, remove', mv.ok && mv.doc.elements.chart.enter.from === 'right' && mv.doc.elements['sell-stamp'].enter.style === 'slam' && mv.doc.elements.chart.exit.t0 === 16.2);
    ok('motion: reveals, camera, captions', mv.ok && mv.doc.timeline.reveals.price.dur === 2.6 && mv.doc.timeline.camera.length === 3 && mv.doc.timeline.captions.length === 8 && mv.doc.timeline.captions[0].marks[0].text === 'snap back');
    ok('ink body for stamps', mv.ok && mv.doc.elements['sell-stamp'].body.family === 'ink');
    const bad = compile('create a canvas called x.', { baseDir: ex });
    ok('canvas needs a size', !bad.ok && /needs a size/.test(bad.diagnostics[0].msg));
    // sound: tempo, beats and bars as times, notes, patterns, hits, clips, fades, ducking
    const SV = 'Let there be a flat video called v, 400 by 400, on #111111, 8 s long.\nset the tempo to 120 bpm.\nLet there be a card called ball, of kraft, 100 by 100, at 200 200.\n';
    const sd = compile(SV + 'play "x...x...x...x..." on the kick from bar 1 to bar 3.\nplay "C4+E4+G4 ~ - A4~" on the piano at bar 2, each 1 beat.\nplay the impact at beat 9.\nplay the whoosh at 3 s, over 2 beats.\nfade the music out at bar 4, over 1 bar.\nbring in the ball at beat 3, popping.\npulse the ball, by 0.05, every beat.\nfade in the ball at bar 2, over half a beat.', { baseDir: ex });
    const N = sd.doc?.sound?.notes || [], by = (i) => N.filter(n => n.i === i);
    ok('sound: drum pattern fills its bars', sd.ok && by('kick').length === 8 && by('kick')[1].t === .5 && by('kick')[7].t === 3.5, JSON.stringify(sd.diagnostics));
    ok('sound: chords, holds and rests', sd.ok && by('piano').length === 4 && by('piano')[0].t === 2 && by('piano')[0].d === 1 && by('piano')[3].p === 69 && by('piano')[3].d === 1 && by('piano')[3].t === 3.5);
    ok('sound: one hit, a sweep', sd.ok && by('impact')[0].t === 4 && by('whoosh')[0].d === 1);
    ok('sound: beats and bars are times for every verb', sd.ok && sd.doc.elements.ball.enter.t0 === 1 && sd.doc.elements.ball.loops[0].period === .5 && sd.doc.elements.ball.fades[0].t0 === 2 && sd.doc.elements.ball.fades[0].dur === .25 && sd.doc.sound.fades[0].t === 6 && sd.doc.sound.fades[0].d === 2);
    const nt = compile('Let there be a flat video called v, 400 by 400, 4 s long.\nLet there be a card called ball, of kraft, 100 by 100, at 200 200.\nbring in the ball at beat 3.', { baseDir: ex });
    ok('sound: beats need a tempo', !nt.ok && /tempo/.test(nt.diagnostics[0].msg));
    const bi = compile(SV + 'make an instrument called keys from a soft electric piano, reverb 0.3, octave -1.\nplay "Bb2 F#3" on the keys at 0 s, each 0.25 s.\nplay "C9" on the trumpet at 0 s.', { baseDir: ex });
    ok('sound: instruments and note names', bi.doc.sound.instruments.keys.preset === 'keys' && bi.doc.sound.instruments.keys.soft && bi.doc.sound.instruments.keys.octave === -1 && bi.doc.sound.notes[0].p === 46 && bi.doc.sound.notes[1].p === 54 && bi.diagnostics.some(d => /trumpet/.test(d.msg)));
    { const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gt-sound-')), w = Buffer.alloc(44 + 800);
      w.write('RIFF', 0); w.writeUInt32LE(36 + 800, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(1, 22); w.writeUInt32LE(8000, 24); w.writeUInt32LE(16000, 28); w.writeUInt16LE(2, 32); w.writeUInt16LE(16, 34); w.write('data', 36); w.writeUInt32LE(800, 40);
      fs.writeFileSync(path.join(tmp, 'vo.wav'), w);
      const cl = compile(SV + 'play @vo.wav as the voice at 0.5 s.\nplay "x" on the kick at 0 s.\nduck the music under the voice, by 0.7.\nset the volume of the music to 0.8.', { baseDir: tmp });
      const c0 = cl.doc?.sound?.clips?.[0];
      ok('sound: a voice clip, ducking, levels', cl.ok && c0.name === 'voice' && c0.role === 'voice' && c0.t === .5 && cl.doc.sound.duck[0].amount === .7 && cl.doc.sound.levels.music === .8, JSON.stringify(cl.diagnostics));
      const sc = toScene(cl.doc); ok('sound: clips are packed into the page', /^data:audio\/wav;base64,/.test(sc.sound.clips[0].src)); }
    // forms: patterns by rule
    const FC = 'Let there be a flat canvas called x, 600 by 600.\n';
    const ht = compile(FC + 'draw a halftone called h, 5 by 4, 40 apart, at 300 300, sized "4 + 2*col - row".', { baseDir: ex });
    const hp = ht.doc?.layers?.h?.points || [];
    ok('forms: a halftone follows its rule', ht.ok && hp.length === 20 && hp[0][2] === 2 && hp[4][2] === 6 && hp[19][2] === 4.5 && hp[0][0] === 220, JSON.stringify(ht.diagnostics));
    const bf = compile(FC + 'draw a halftone called h, 3 by 3, sized "2 * colour".', { baseDir: ex });
    ok('forms: a bad formula names the unknown word', !bf.ok && /colour/.test(bf.diagnostics[0].msg));
    const ds = compile(FC + 'draw a dot sphere called g, 200 big, at 300 300, 8 rings, pole at 160, leaning 40.', { baseDir: ex });
    ok('forms: a dot sphere shows only its front', ds.ok && ds.doc.layers.g.points.length > 80 && ds.doc.layers.g.points.every(([x, y]) => Math.hypot(x - 300, y - 300) <= 201));
    const wk = compile(FC + 'draw a torus knot called k, 2 by 3, 200 big, tube 40, at 300 300, 60 rings, 12 lines.\ndraw a trefoil knot called t, 200 big.', { baseDir: ex });
    ok('forms: wire knots draw with their hidden lines masked', wk.ok && /mask id="wire-k-m"/.test(wk.doc.layers.k.svg) && (wk.doc.layers.k.svg.match(/fill="#000"/g) || []).length === 720 && !!wk.doc.layers.t);
    // events (docs/when.md): rules, groups, counts, holds, bonds, colour over time
    const EV = 'Let there be a flat video called v, 800 by 400, 6 s long.\nset the tempo to 120 bpm.\nplay "x..." on the kick from bar 1 to bar 2.\n' +
      [1, 2, 3].map(i => `make a sticker called dot-${i} from ink, 40 by 40, at 60 ${i * 100}.\ndraw a circle called dot-${i}-c, 20 big, at 20 20.\nenamel the dot-${i}-c in #111111.`).join('\n') +
      '\nmake a sticker called wall from ink, 20 by 400, at 790 200.\nmake a sticker called title from ink, 200 by 60, at 400 40.\nmake a sticker called twin from ink, 40 by 40, at 400 360.\n';
    const ev = compile(EV + 'when the dot-1 touches the wall, change it to #e94f37 over 0.2 s.\nwhenever any dot touches the wall, play the tick.\nthe third time a dot touches the wall, show the title.\nwhile the dot-2 is in the middle, the title pulses.\nwhen the dot-1 has been still for 1 s, hide the title.\nwhen the dot-1 moves 2 px right, move the twin 2 px left.\nthe twin follows the dot-3, 0.2 s behind.\nwhen every dot is right of 600 and the title is visible, change the wall to black over 0.3 s.\nevery time the kick plays, pulse the twin, by 0.05.', { baseDir: ex });
    const R = ev.doc?.rules || [];
    ok('events: rules compile with their modes', ev.ok && R.map(r => r.mode).join() === 'once,every,every,while,once,once,every', JSON.stringify(ev.diagnostics));
    ok('events: a group gives one binding per member; "it" is compiled per member', ev.ok && R[1].binds.length === 3 && R[0].binds[0].it === 'dot-1' && new Set(R[1].binds.map(b => b.slot)).size === 1 && ev.doc.elements['dot-1'].colors?.[0]?.to === '#e94f37');
    ok('events: counts, holds and joined facts', ev.ok && R[2].count === 3 && R[4].hold === 1 && R[5].cond.all?.length === 2 && R[5].cond.all[0].subj.group.length === 3);
    ok('events: responses wait at a slot after the video', ev.ok && ev.doc.elements.title.fades.every(f => f.t0 >= 100000) && ev.doc.ruleSpan === 1000);
    ok('events: bonds from "when … moves" and "follows"', ev.ok && JSON.stringify(ev.doc.elements.twin.links.map(l => [l.src, l.from, l.to, l.k, l.lag || 0])) === JSON.stringify([['dot-1', 'x', 'x', -1, 0], ['dot-3', 'x', 'x', 1, 0.2], ['dot-3', 'y', 'y', 1, 0.2]]));
    const eo = compile(EV + 'When the video reaches 2 s, fade in the title.', { baseDir: ex });
    ok('events: a time is still settled before the director', eo.ok && !eo.doc.rules && eo.doc.elements.title.fades[0].t0 === 2);
    const eb = compile(EV + 'when the dot-1 frobnicates, fade in the title.', { baseDir: ex });
    ok('events: an unknown fact says which facts exist', !eb.ok && /touches/.test(eb.diagnostics[0].hint || ''));
    // suits and fields
    const su = compile('Let there be a flat video called v, 600 by 600, 4 s long.\nmake a card called c from cardstock, 500 by 500, at 300 300.\ndraw a spade called s, 100 big, at 250 250.\ndraw a club called k, 60 big, at 100 100.\nfill the c with a glow of the s, blurred 40, in #111111, #eeeeee, flowing out every 2 s, inside #ff0000.\nwhenever the video reaches 1 s, send a wave out from the c.\nsend 2 waves out from the c at 3 s, over 0.4 s.', { baseDir: ex });
    const au = su.doc?.sides?.c?.steps?.find(x => x.op === 'field');
    ok('suits and fields: a spade, a club, a field, waves sent', su.ok && !!su.doc.layers.s && !!su.doc.layers.k && au?.params.blur === 40 && au.params.every === 2 && au.params.motion === 'flow' && au.params.inside === '#ff0000' && su.doc.elements.c.rings.filter(r => r.t0 < 100).length === 2, JSON.stringify(su.diagnostics));
    // the point system: named points of a frame, nudges, shares of the frame; "at X Y" is the middle of what is drawn
    const PT = compile('Let there be a flat canvas called p, 1200 by 800.\nLet the margin be 60.\nLet there be a spade called s, 80 big, at the perfect centre.\nLet there be a circle called b, 30 big, at the centre left.\nLet there be a circle called c, 30 big, at the centre right, 10 to the left.\nLet there be a circle called d, 30 big, at the far right.\nLet there be a circle called f, 30 big, at a third from the top.\nLet there be a circle called g, 30 big, at the bottom, 20 up.\nLet there be a club called h, 60 big, at 300 300.', { baseDir: ex });
    const bx = (n) => bbox(PT.doc.layers[n].shapes).map(v => Math.round(v)), mid = (n) => { const b = bx(n); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; };
    ok('points: centre, sides, far, thirds, nudges', PT.ok && mid('s').join() === '600,400' && bx('b')[0] === 60 && bx('c')[2] === 1130 && bx('d')[2] === 1200 && mid('f')[1] === 267 && bx('g')[3] === 720, JSON.stringify(PT.diagnostics));
    ok('points: a shape\'s point is the middle of what is drawn', mid('h').join() === '300,300');
    const PM = compile('Let there be a flat video called m, 1200 by 800, 4 s long.\nLet the margin be 60.\nmake a sticker called ball from ink, 60 by 60, at the centre left.\nmove the ball to the far right, at 0.5 s, over 2 s.\nwhen the ball reaches the perfect centre, play the tick.', { baseDir: ex });
    ok('points: objects, timed moves and rules use the same points', PM.ok && PM.doc.elements.ball.at.join() === '90,400' && PM.doc.elements.ball.moves[0].to.join() === '1170,400' && PM.doc.rules[0].cond.other.x === 600, JSON.stringify(PM.diagnostics));
    const FV = compile('Let there be a flat video called v, 600 by 800, 2 s long, fps 30, drawn at 10 fps.\nmake a card called c from cardstock, 500 by 700, at the centre.\ndraw a heart called h, 120 big, at the centre of the c.\nfill the c with echoes of the h, in #111111, #eeeeee, #ff0000, reach 3, 6 steps, grainy 0.4, curve 1.2, 0.5 behind, softened 8, flowing out every 1 s.', { baseDir: ex });
    const fp = FV.doc?.sides?.c?.steps?.find(x => x.op === 'field')?.params;
    ok('fields: kind, ramp, steps, grain, curve, lag, softness, time; held frames', FV.ok && FV.doc.video.hold === 10 && fp?.kind === 'scaled' && fp.steps === 6 && fp.reach === 3 && fp.grain === .4 && fp.curve === 1.2 && fp.lag === .5 && fp.soft === 8 && fp.motion === 'flow' && fp.every === 1, JSON.stringify(FV.diagnostics));
    // textures: over and under layers, objects and everything
    const TX = compile('Let there be a flat video called v, 800 by 600, 2 s long.\nmake a card called c from cardstock, 300 by 400, at the perfect centre.\ndraw a heart called c-pip, 80 big, at the centre of the c.\nenamel the c in #f6b49a.\nenamel the c-pip in #c8283c.\nlay halftone under the c-pip, 30%.\nlay scanlines over the c-pip.\nlay paper over the c, 40%.\nlay riso over everything, moving.\nlay grain under the c, screen.\nmake a sticker called late from ink, 50 by 50, at 100 100.', { baseDir: ex });
    const cs = (TX.doc?.sides?.c?.steps || []).map(x => x.op + ':' + x.area.terms[0].ref + (x.params?.kind ? ':' + x.params.kind : ''));
    const TE = TX.doc?.elements || {};
    ok('textures: under and over a layer, over an object, in stack order', TX.ok && cs.join() === 'enamel:c,texture:c:halftone,enamel:c-pip,texture:c-pip:scanlines,texture:c:paper', JSON.stringify([cs, TX.diagnostics]));
    ok('textures: across objects, a layer above everything and one just beneath an object', TX.ok && TE['texture-1']?.blend === 'multiply' && TE['texture-1'].order > TE.late.order && TE['texture-2']?.blend === 'screen' && TE['texture-2'].order < TE.c.order && TX.doc.sides['texture-1'].steps[0].params.alive);
    const TR = compile('Let there be a room called r, 400 by 300.', { baseDir: ex });
    ok('textures: "lay" still lays rugs in a room', !TR.diagnostics.some(d => /texture/.test(d.msg)));
    // materials, bevels, light (packs/finishes.js)
    const MF = compile('Let there be a video called v, 800 by 600, 2 s long.\nLet the light be golden hour.\nmake a card called c from cardstock, 300 by 400, at the perfect centre.\ndraw a spade called c-pip, 80 big, at the centre of the c.\nplate the c with gold.\nfinish the c brushed down.\nfinish the c-pip with a satin coat.\nbevel the c-pip pillow, 0.3 mm high, 20 wide.\nmake a card called d from cardstock, 200 by 200, at the top left, 40 in.\nMake the d velvet.\nGive the d a dome bevel, 0.4 mm high.', { baseDir: ex });
    const mc = (MF.doc?.sides?.c?.steps || []).map(x => x.op + (x.params?.kind ? ':' + x.params.kind : '') + (x.params?.profile ? ':' + x.params.profile : ''));
    const md = (MF.doc?.sides?.d?.steps || []).map(x => x.op + (x.params?.kind ? ':' + x.params.kind : '') + (x.params?.profile ? ':' + x.params.profile : ''));
    ok('finishes: brushed, coats and bevels as steps; the light by name', MF.ok && MF.doc.light === 'golden hour' && mc.join() === 'plate,finish:brushed,finish:coat,bevel:pillow' && MF.doc.sides.c.steps[1].params.angle === 90 && MF.doc.sides.c.steps[2].params.amount === .45, JSON.stringify([mc, MF.diagnostics]));
    ok('finishes: "make … velvet" and "give … a dome bevel" sit on the colour', MF.ok && md.join() === 'bevel:dome,finish:sheen', JSON.stringify(md));
    // shots and transitions (packs/shots.js)
    const SH = compile('Let there be a video called v, 800 by 600, 6 s long.\nLet there be a shot called a, 2 s long.\nLet there be a card called x, of cardstock, 100 by 100, at 400 300.\nCut to the next shot with a clock wipe, 0.6 s.\nLet there be a shot called b, 3 s long.\nLet there be a card called y, of cardstock, 100 by 100, at 400 300.\nBring in the y at 0.5 s with an ink bleed, 1 s.', { baseDir: ex });
    const s2 = SH.doc?.shots?.[1];
    ok('shots: run in order, own what is made in them, and time from their start', SH.ok && SH.doc.shots.length === 2 && s2.t0 === 2 && s2.in?.name === 'ClockWipe' && s2.in.dur === .6 && SH.doc.elements.x.shot === 0 && SH.doc.elements.y.shot === 1, JSON.stringify(SH.diagnostics));
    ok('shots: an object brought in with a transition', SH.ok && SH.doc.elements.y.enter?.style === 'transition' && SH.doc.elements.y.enter.name === 'InkBleed' && SH.doc.elements.y.enter.t0 === 2.5 && SH.doc.elements.y.enter.dur === 1);
    // timing (packs/motion.js)
    const TM = compile('Let there be a video called v, 800 by 600, 4 s long.\nLet there be a card called ann, of cardstock, 80 by 80, at 100 100.\nLet there be a card called bob, of cardstock, 80 by 80, at 100 300.\nMove the ann to 700 100 at 0.2 s, over 1 s, sharply.\nMove the bob to 700 300 at 0.2 s, springy.\nBring in the ann and the bob at 1 s, popping, each 0.25 s after the last.\nmake a card called board from cardstock, 600 by 300, at the perfect centre.\nwrite "HELLO" called hi in Jost, size 60, at 300 150.\nenamel the hi in #111111.\nreveal the hi letter by letter at 2 s, over 1 s.', { baseDir: ex });
    ok('timing: easings and springs by feel; a spring takes its own time', TM.ok && TM.doc.elements.ann.moves[0].ease === 'easeInOutExpo' && TM.doc.elements.bob.moves[0].ease === 'spring-swing' && TM.doc.elements.bob.moves[0].dur == null, JSON.stringify(TM.diagnostics));
    ok('timing: a stagger gives each member its own start; reveals in the shape\'s order', TM.ok && TM.doc.elements.ann.enter.t0 === 1 && TM.doc.elements.bob.enter.t0 === 1.25 && TM.doc.timeline.reveals.hi?.by === 'letter');
    // effects (packs/effects.js)
    const FXC = compile('Let there be a video called v, 800 by 600, 4 s long.\nLet there be a card called sun, of cardstock, 100 by 100, at 400 300.\nGive everything a bloom, 40%.\nMake the sun blurred by its motion.\nSend a shockwave out from the sun at 1 s.\nGive everything a colour grade, contrast 1.2, warmer.', { baseDir: ex });
    const fk = (FXC.doc?.effects || []).map(f => f.kind + (f.target ? ':' + f.target : ''));
    ok('effects: on everything or an object, timed, from a thing', FXC.ok && fk.join() === 'bloom,motion:sun,shockwave,grade' && FXC.doc.effects[0].amount === .4 && FXC.doc.effects[2].from === 'sun' && FXC.doc.effects[2].t0 === 1 && FXC.doc.effects[3].contrast === 1.2, JSON.stringify([fk, FXC.diagnostics]));
    const ns = compile('Let there be a flat video called v, 400 by 400, 4 s long.\nset the tempo to 96 bpm.', { baseDir: ex });
    ok('sound: a tempo alone adds no soundtrack', ns.ok && !ns.doc.sound); }
  const L = compile(fs.readFileSync(path.join(rx, 'lagos-lounge.gt'), 'utf8'), { baseDir: rx });
  const R = L.doc.room;
  ok('lounge: shots, panorama and walk', R.shots.length === 8 && R.panoramas.length === 1 && R.walks.length === 1, JSON.stringify([R.shots.length, R.panoramas?.length, R.walks?.length]));
  ok('coffee table sits 0.42 m from the sofa', (() => { const s = R.pieces.find(p => p.kind === 'sofa'), t = R.pieces.find(p => p.kind === 'coffee-table'); return Math.abs((t.at[0] - t.depth / 2) - (s.at[0] + s.depth / 2) - 0.42) < 1e-9; })());
  ok('preset: north wall is shot straight on', (() => { const s = R.shots.find(x => x.name === 'north-wall'); return s.from3[0] === s.at3[0] && s.at3[2] === R.size[1]; })());
  const RB = 'create a room called t, 4 by 3, 2.6 high.\n';
  const rcases = [
    ['piece with nowhere to go', RB + 'place a sofa in linen.', 2, 'where does the sofa go'],
    ['window with no wall', RB + 'cut a window, 1.2 wide.', 2, 'which wall'],
    ['window off the end of a wall', RB + 'cut a window in the north wall, 1.5 wide, at 3.6.', 2, 'runs off the north wall'],
    ['unknown room material', RB + 'make the floor oakk.', 2, 'did you mean "oak"'],
    ['reference to a missing piece', RB + 'place a coffee table in front of the sofa.', 2, 'no "sofa" in the room'],
    ['walk with no end', RB + 'walk from 1 1, 5 seconds.', 2, 'start and an end'],
  ];
  for (const [name, src, line, words] of rcases) {
    const r = compile(src, {}); const d = r.diagnostics.find(x => x.level === 'error');
    ok(`room error: ${name}`, d && d.line === line && `${d.msg} ${d.hint || ''}`.includes(words), JSON.stringify(d));
  }
  const card = compile('create a card called c.\ndraw a bezel called frame.\non the front.\nplate the frame with chrome.', {});
  ok('cards still own "create", "place" and "make"', card.ok && !card.doc.room, JSON.stringify(card.diagnostics));
}

// a card on a stage (orders 0.2 and 0.3): one renderer, placed cards are elements with their own faces
{
  const dp = path.join(ex, 'stage', 'card-on-desk.gt');
  const cd = compile(fs.readFileSync(dp, 'utf8'), { baseDir: path.dirname(dp) });
  ok('stage places a card file', cd.ok, JSON.stringify(cd.diagnostics));
  const t = cd.doc.elements.ticket;
  ok('placed card: two faces, scale 0.7, one flip at 1.2 s', !!t && t.faces.join() === 'front,back' && t.scale === 0.7 && t.flips?.length === 1 && t.flips[0].t0 === 1.2, JSON.stringify(t && { faces: t.faces, scale: t.scale, flips: t.flips }));
  const tk = toScene(cd.doc).elements.find(e => e.name === 'ticket');
  ok('placed card: its own faces and metal body in the scene', !!tk && tk.faces.back.length > 0 && tk.body.family === 'metal' && tk.card === undefined, JSON.stringify(tk && Object.keys(tk)));
  const missing = compile('create a stage called s, 600 by 600.\nplace a card called x from @nothere.gt at 1 1.', { baseDir: ex });
  ok('placing a missing file says so', !missing.ok && missing.diagnostics.some(d => /no file/.test(d.msg)), JSON.stringify(missing.diagnostics));
  const offStage = compile('create a card called c.\nplace a card called x from @hello.gt at 1 1.', { baseDir: ex });
  ok('cards are placed only on a stage', !offStage.ok && offStage.diagnostics.some(d => /stage/.test(d.msg)), JSON.stringify(offStage.diagnostics));
  ok('0.2: the web engine is the one runtime', !fs.existsSync(path.join(ROOT, 'web', 'runtime.js')) && fs.existsSync(path.join(ROOT, 'web', 'engine.js')));
}

// R3: every word ships help and an example
{
  const reg = createRegistry();
  const missing = reg.verbList.filter(v => !v.help || !(v.examples && v.examples.length)).map(v => v.words[0]);
  // the font system and text animators (docs/text.md)
  { const { shape, lineWidth } = await import('../core/glyphs.js'), { faceOf } = await import('../core/fonts.js'), mods = await import('../engines/web.js'), { toScene } = mods;
    const lil = { family: 'Lilita One', weight: 400, style: 'normal' }, jost = (w, st = 'normal') => ({ family: 'Jost', weight: w, style: st });
    ok('fonts: the nearest weight, as CSS picks it', faceOf(jost(650)).weight === 700 && faceOf(jost(450)).weight === 500 && faceOf(jost(350)).weight === 300);
    ok('fonts: kerning from the font (AV is tighter than A then V)', lineWidth(lil, 'AV', 100) < lineWidth(lil, 'A', 100) + lineWidth(lil, 'V', 100) - 1);
    const yo = shape({ text: 'Ọjọ́ ₦50 →', font: jost(400), size: 80, at: [400, 300] });
    ok('fonts: letters the family lacks come from Noto Sans and Noto Sans Math, accents stay on their letters', yo.missing.length === 0 && yo.notes.some(n => /Noto Sans/.test(n)) && yo.glyphs.filter(g => g.c === '́').length <= 1);
    ok('fonts: runs of spaces count as one', Math.abs(lineWidth(jost(400), 'a  b', 50) - lineWidth(jost(400), 'a b', 50)) < .01);
    const cv = shape({ text: 'ARC', font: lil, size: 60, at: [300, 300], curve: 200 });
    ok('fonts: letters on a curve stand on it, turned', cv.glyphs[0].a < -3 && cv.glyphs[2].a > 3 && Math.abs(cv.glyphs[1].a) < 3);
    const V = 'Let there be a video called v, 800 by 400, on #eee, 4 s long.\nmake a card called board from cardstock, 760 by 360, at the perfect centre.\n';
    const a1 = compile(V + 'write "GET IT FREE" called t in Lilita One, size 80, at 400 150.\nenamel the t in #e94f37.\nanimate the t in letter by letter, rising, at 1 s, over 1 s.\nanimate the t out word by word, from the middle, to 40 higher, invisible, blurred 6, at 3 s.\n', {});
    const A = a1.ok ? a1.doc.timeline.animators.t : [];
    ok('animate: a preset in em, and what is said', a1.ok && A[0].dir === 'in' && A[0].by === 'letter' && Math.abs(A[0].props.y - 48) < .01 && A[0].props.opacity === 0 && A[1].dir === 'out' && A[1].by === 'word' && A[1].order === 'middle' && A[1].props.y === -40 && A[1].props.blur === 6, JSON.stringify(a1.diagnostics || A));
    const a2 = compile(V + 'write "UP" called t in Lilita One, size 100, at 400 150.\nenamel the t in #000.\nanimate the t out letter by letter, rising, spinning, at 1 s.\n', {});
    ok('animate: going out, a preset carries on its way and speeds up', a2.ok && a2.doc.timeline.animators.t[0].props.y < 0 && a2.doc.timeline.animators.t[0].props.turn > 0 && /^easeIn/.test(a2.doc.timeline.animators.t[0].ease));
    const sc = a1.ok ? toScene(a1.doc) : null, st = sc?.elements[0].faces.front.find(x => x.anims);
    ok('animate: steps carry the glyphs and timed animators', !!st && st.glyphs.length === 9 && Math.abs(st.anims[0].end - 2) < 1e-6 && st.anims[0].gap > 0 && st.glyphs[0].d.startsWith('M'));
    const a3 = compile(V + 'write "Get it FREE today" called t in Jost 600, size 50, at 400 150.\nenamel the t in #222.\npick out "FREE" from the t as free.\nenamel the free in #e94f37.\nlight up the t word by word in #ffd23f at 1 s, over 2 s.\nmake the free wiggle, 3 far.\n', {});
    const fr = a3.ok ? a3.doc.layers.free : null, s3 = a3.ok ? toScene(a3.doc).elements[0].faces.front : [];
    ok('pick out: the letters of a word, as their own layer', fr?.kind === 'picked' && fr.glyphs.join() === '5,6,7,8', JSON.stringify(a3.diagnostics));
    ok('pick out: the text leaves them out; their wiggle moves them wherever the text is drawn', a3.ok && (() => { const { maskSvg } = mods; const m = maskSvg(a3.doc, { terms: [{ ref: 't' }] }), d = (m.match(/ d="([^"]+)"/) || [])[1] || ''; return d.split('M').length - 1 < shape(a3.doc.layers.t).glyphs.reduce((n, g) => n + g.d.split('M').length - 1, 0); })() && s3.every(x => !x.anims || x.anims.some(a => a.only?.join() === '5,6,7,8')));
    ok('light up: each word takes the colour and keeps it', a3.ok && a3.doc.timeline.animators.t[0].dir === 'out' && a3.doc.timeline.animators.t[0].props.color === '#ffd23f' && a3.doc.timeline.animators.t[0].by === 'word');
    // clone: an element built again under a new name, with only what differs changed; its timing stays behind
    const CV = 'Let there be a flat video called v, 1080 by 1920, on #000, 4 s long.\n';
    const C = CV + 'make a card called row from cardstock, 900 by 170, corners 28, at 540 400.\nenamel the card in #141414.\nwrite "Northbridge vs Halden" called title in Inter 800, at 450 80, size 40.\nenamel the title in #ffffff.\ndraw a circle called home, 50 big, at 92 85.\nenamel the home in #b3202a.\nwrite "NB, at home" called row-ini in Inter 800, at 92 94, size 24.\npick out "NB" from the row-ini as row-tag.\nbring in the row at 0.2 s, rising.\n';
    const c1 = compile(C + 'clone the row as row2, at 540 800, title "Rivermouth vs Stanmore, away", home #7a5600, ini "RV, at home", tag "RV".\nclone the row2 as row3, at 540 1200, title "Kestrel vs Dunmore".\n', {});
    const fillOf = (doc, side, ref) => doc.sides[side]?.steps.filter(x => x.area?.terms?.some(tm => tm.ref === ref)).map(x => x.material || x.params?.color || doc.materials[x.material]).pop();
    ok('clone: the copy has its own parts, with the new words', c1.ok && c1.doc.layers['row2-title']?.text === 'Rivermouth vs Stanmore, away' && c1.doc.layers['row2-ini']?.text === 'RV, at home' && c1.doc.layers.title.text === 'Northbridge vs Halden', JSON.stringify(c1.diagnostics));
    ok('clone: where it goes, and no timing of the original', c1.ok && c1.doc.elements.row2.at.join() === '540,800' && !c1.doc.elements.row2.enter && c1.doc.elements.row.enter?.t0 === .2);
    ok('clone: a clone of a clone keeps the changes it does not override', c1.ok && c1.doc.layers['row3-ini']?.text === 'RV, at home' && c1.doc.layers['row3-title']?.text === 'Kestrel vs Dunmore' && c1.doc.layers['row3-tag']?.kind === 'picked');
    ok('clone: a colour paints the part', c1.ok && JSON.stringify(c1.doc.sides.row2.steps).includes('7a5600') && !JSON.stringify(c1.doc.sides.row.steps).includes('7a5600'));
    const c2 = compile(C + 'clone the row as row2, badge "X".\n', {}), c3 = compile(C + 'make a card called other from cardstock, 300 by 300, at 540 900.\nwrite "hi" called title in Inter 800, at 150 150, size 40.\n', {});
    ok('clone: an unknown part says which parts there are', !c2.ok && c2.diagnostics.some(d => /no part called "badge"/.test(d.msg) && /title/.test(d.hint)), JSON.stringify(c2.diagnostics));
    ok('two elements cannot share a part name', !c3.ok && c3.diagnostics.some(d => /already a part of the row/.test(d.msg)), JSON.stringify(c3.diagnostics));
    // parts that move, things standing on a tipped surface (packs/parts.js)
    const PM = CV + 'make a sticker called pitch from ink, 900 by 1400, at 540 1000.\ndraw a rectangle called turf, 900 by 1400, at 450 700.\nenamel the turf in #111.\ntip the pitch back 55 degrees.\n'
      + 'make a sticker called man1 from ink, 120 by 200, at 300 900.\ndraw a line called body, from 60 50 to 60 110, 8 wide.\ndraw a line called leg-l, from 60 110 to 44 166, 8 wide.\ndraw a line called leg-r, from 60 110 to 76 166, 8 wide.\nenamel the body and the leg-l and the leg-r in #fff.\nstand the man1 on the pitch at 200 1100.\n'
      + 'swing the man1-leg-l 30 degrees around 60 110, every 0.5 s, at 1 s, for 2 s.\nswing the leg-r 30 degrees around 60 110, every 0.5 s, half a beat behind.\nturn the man1-body 20 degrees around 60 110, at 2 s, over 0.4 s.\nmove the man1 to 400 600, at 1 s, over 2 s.\n'
      + 'clone the man1 as man2, at 700 1100.\nmake a sticker called ring1 from ink, 150 by 150, at 0 0.\ndraw a circle called hoop, 58 big, at 75 75, hollow 5.\nenamel the hoop in #ff0.\nlie the ring1 on the pitch at 200 1100.\nclone the ring1 as ring2, at 700 1100.\ntip the pitch back 30 degrees, at 3 s, over 1 s.\n';
    const p1 = compile(PM, {}), PT = p1.ok ? p1.doc.timeline.parts : {};
    ok('parts: a swing round a point, out of step with its pair', p1.ok && PT['leg-l']?.loops[0].amp === 30 && PT['leg-l'].loops[0].around.join() === '60,110' && PT['leg-r'].loops[0].phase === .5 && PT['leg-l'].loops[0].dur === 2, JSON.stringify(p1.diagnostics));
    ok('parts: a timed turn of a part', p1.ok && PT.body?.moves[0].turn === 20 && PT.body.moves[0].t0 === 2);
    ok('stand: on a tipped element, at its point; the clone stands where it is told', p1.ok && p1.doc.elements.pitch.tilt === 55 && p1.doc.elements.man1.on === 'pitch' && p1.doc.elements.man2.on === 'pitch' && p1.doc.elements.man2.at.join() === '700,1100' && !p1.doc.elements.man1.lying);
    ok('lie: flat on it; tip over time', p1.ok && p1.doc.elements.ring2.lying && p1.doc.elements.ring2.at.join() === '700,1100' && p1.doc.elements.pitch.moves.some(m => m.tilt === 30 && m.t0 === 3));
    const sc1 = p1.ok ? toScene(p1.doc) : null, legs = sc1?.elements.find(e => e.name === 'man1').faces.front.filter(st => st.motion);
    ok('parts: a step painting several parts splits, so each moves alone', legs?.length === 3, JSON.stringify(legs?.map(x => x.motion)));
    // a moment: several things at once; a move to a player; legs that swing while he runs; a goal frame that turns with the pitch
    const MO = PM + 'make a sticker called goal from ink, 240 by 120, at 0 0.\ndraw a line called bar, from 10 10 to 230 10, 7 wide.\nenamel the bar in #fff.\nstand the goal on the pitch at 450 6, fixed.\n'
      + 'make a sticker called ball from ink, 30 by 30, at 0 0.\ndraw a circle called leather, 11 big, at 15 15.\nenamel the leather in #fff.\nstand the ball on the pitch at 200 1080.\nring1 follows the ball.\n'
      + 'swing the man2-leg-l 20 degrees around 60 110, every 0.5 s, while the man2 moves.\nAt 5 s, over 1.5 s:\n  move the man2 to 700 500.\n  move the man1 to 300 700, linear.\n  move the ball to the man2, arcing 140.\nend.\n';
    const mo = compile(MO.replace('ring1 follows the ball', 'the ring1 follows the ball'), {}), E2 = mo.ok ? mo.doc.elements : {};
    ok('moment: everything inside starts then and takes that long', mo.ok && E2.man2.moves.at(-1).t0 === 5 && E2.man2.moves.at(-1).dur === 1.5 && E2.man1.moves.at(-1).ease === 'linear' && E2.man1.moves.at(-1).t0 === 5, JSON.stringify(mo.diagnostics));
    ok('move to a player: where he is when it gets there, in an arc', mo.ok && E2.ball.moves[0].toEl === 'man2' && E2.ball.moves[0].arc === 140 && E2.ball.moves[0].t0 === 5);
    ok('swing while an element moves; a fixed goal frame', mo.ok && mo.doc.timeline.parts['man2-leg-l'].loops[0].while === 'man2' && E2.goal.fixed === true);
    // points of a surface: things standing on the pitch are placed and moved by its points, not by numbers
    const SRF = CV + 'make a sticker called pitch from ink, 952 by 1470, at 540 1060.\ndraw a rectangle called turf, 952 by 1470, at the perfect centre.\ndraw a circle called spot, 5 big, at the perfect centre.\ndraw a rectangle called box-top, 564 by 231, at the far top, 6 down, hollow, 4 wide.\nenamel the turf in #111.\nenamel the spot and the box-top in #fff.\ntip the pitch back 60 degrees.\n'
      + 'make a sticker called man from ink, 70 by 130, at 0 0.\ndraw a circle called head, 13 big, at the top.\nenamel the head in #fff.\nstand the man on the pitch at the spot.\nclone the man as cb, at a third from the left, 80% from the top.\nclone the man as st, at the bottom of the box-top, 20 down.\nclone the man as w, at the cb, 100 left.\n'
      + 'make a sticker called ball from ink, 30 by 30, at 0 0.\ndraw a circle called leather, 11 big, at the perfect centre.\nenamel the leather in #fff.\nstand the ball on the pitch at the cb, 10 up.\nmove the ball to the st, 10 down, at 1 s, over 1 s, arcing 120.\nmove the man to the centre of the box-top, at 1 s, over 2 s.\n';
    const sp = compile(SRF, {}), ESP = sp.ok ? sp.doc.elements : {}, at3 = (n) => ESP[n]?.at.map(Math.round).join();
    ok('surface points: a part of it, shares of it, a part\'s edge, someone on it, nudged', sp.ok && at3('man') === '476,735' && at3('cb') === '317,1176' && at3('st') === '476,257' && at3('w') === '217,1176' && at3('ball') === '317,1166', JSON.stringify(sp.ok ? ['man', 'cb', 'st', 'w', 'ball'].map(at3) : sp.diagnostics));
    ok('surface points: moves go to its points, or to a player and a little off him', sp.ok && ESP.man.moves[0].to.map(Math.round).join() === '476,122' && ESP.ball.moves[0].toEl === 'st' && ESP.ball.moves[0].off.join() === '0,10');
    ok('parts drawn in an element are placed by the element\'s own points', sp.ok && bbox(sp.doc.layers['box-top'].shapes).map(Math.round).join() === '194,6,758,237');
    const a4 = compile(V + 'write "SIGNAL" called t in Lilita One, size 60, at 400 150.\nenamel the t in #222.\nreveal the t letter by letter, popping, at 1 s, over 1 s.\nanimate the t in letter by letter, scrambled, at 2 s.\n', {});
    const s4 = a4.ok ? toScene(a4.doc).elements[0].faces.front.find(x => x.anims) : null;
    ok('animate: a letter reveal of text becomes an animator; a scramble brings other letters', !!s4 && !s4.reveal && s4.anims[0].props.scale === 0 && s4.glyphs[0].alt?.length === 6);
    const tf = '/usr/share/fonts/truetype/google-fonts/ofl/opensans/OpenSans[wdth,wght].ttf';
    if (fs.existsSync(tf)) { const a5 = compile(`Let there be a flat canvas called x, 600 by 300.\nuse the font "${tf}" as Brand.\nwrite "office 1/2" called t in Brand 800, size 60, at 300 150, old-style figures.\n`, {});
      ok('fonts: a font file of your own, set at any weight of a variable font, with its features', a5.ok && a5.doc.layers.t.features?.onum === true && shape(a5.doc.layers.t)?.glyphs.length > 5 && lineWidth({ family: 'Brand', weight: 800 }, 'Hi', 100) > lineWidth({ family: 'Brand', weight: 400 }, 'Hi', 100), JSON.stringify(a5.diagnostics)); }
    const a6 = compile('Let there be a flat canvas called x, 1000 by 600.\n' + [1, 2, 3, 4, 5].map(k => `Let there be a rectangle called tag${k}, 200 by 50, at 100 100.`).join('\n') + '\ngroup the tag1, the tag2, the tag3, the tag4 and the tag5 as tags.\narrange the tags in a row, 20 apart, wrapping at 700.\n', {});
    ok('arrange (Yoga): a row that wraps at a width', a6.ok && (() => { const ys = [1, 2, 3, 4, 5].map(k => Math.round(a6.doc.layers['tag' + k].shapes[0].pts.reduce((m, p) => Math.min(m, p[1]), 1e9))); return ys[0] === ys[2] && ys[3] > ys[2] + 60 && ys[3] === ys[4]; })(), JSON.stringify(a6.diagnostics));
    // alignment that reads the layout (docs/arrange.md)
    const al = compile(fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'align.gt'), 'utf8').replace(/^/, ''), {});
    const AB = (n) => { const L = al.doc.layers[n]; if (L.shapes) { const p = L.shapes.flatMap(x => x.pts); return [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))]; } return L.box; };
    ok('align: a row lines up across (bottoms), and "right" moves the row as a block to the page', al.ok && ['r1', 'r2', 'r3'].every(n => Math.abs(AB(n)[3] - AB('r1')[3]) < .2) && Math.abs(AB('r3')[2] - 1200) < .2 && Math.abs((AB('r2')[0] - AB('r1')[2]) - 50) < .2, JSON.stringify(al.diagnostics));
    ok('align: a column lines up on its left; a two-line text is set flush left too', al.ok && al.doc.layers.sub.align === 'left' && ['title', 'sub', 'cta'].every(n => Math.abs(AB(n)[0] - 60) < .3));
    ok('align: a group to a corner of the page, with a margin; one thing with another (which stays)', al.ok && Math.abs(AB('title')[1] - 60) < .3 && Math.abs(AB('badge')[0] - AB('title')[0]) < .3);
    const al2 = compile('Let there be a flat canvas called x, 1000 by 600.\nLet there be a circle called c1, 80 big, at 100 100.\nLet there be a circle called c2, 80 big, at 300 120.\nalign everything to the dead centre.\n', {});
    const cc = (n) => { const p = al2.doc.layers[n].shapes.flatMap(x => x.pts); return [(Math.min(...p.map(q => q[0])) + Math.max(...p.map(q => q[0]))) / 2, (Math.min(...p.map(q => q[1])) + Math.max(...p.map(q => q[1]))) / 2]; };
    ok('align: everything to the dead centre, as a block', al2.ok && Math.abs((cc('c1')[0] + cc('c2')[0]) / 2 - 500) < .5 && Math.abs(cc('c2')[0] - cc('c1')[0] - 200) < .5 && Math.abs(cc('c1')[1] - 300) < .5, JSON.stringify(al2.diagnostics));
    const al3 = compile(fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'align-cards.gt'), 'utf8'), {}), E3 = al3.ok ? al3.doc.elements : {};
    ok('align: cards in a grid to the bottom right; two cards (plain English) by their tops', al3.ok && E3['tile-6'].at[0] + 70 === 1240 && E3['tile-6'].at[1] + 90 === 680 && E3.badge.at[1] - 40 === E3.chip.at[1] - 60, JSON.stringify(al3.diagnostics));
    // spacing (docs/arrange.md)
    const SB = 'Let there be a flat canvas called x, 1200 by 800.\nLet there be a rectangle called r1, 100 by 60, at 200 300.\nLet there be a rectangle called r2, 120 by 140, at 380 330.\nLet there be a rectangle called r3, 100 by 90, at 700 310.\nwrite "Big title" called title in Lilita One, size 70, at 600 150.\nwrite "a subtitle" called sub in Jost, size 32, at 610 260.\nwrite "Read more" called cta in Jost 600, size 28, at 590 420.\n';
    const SP = (src) => { const r = compile(SB + src + '\n', {}); const bb = (n) => { const L = r.doc.layers[n]; if (L.shapes) { const p = L.shapes.flatMap(x => x.pts); return [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))]; } return L.box; };
      const gaps = (ns, a) => { const B = ns.map(bb).sort((p, q) => p[a] - q[a]); return B.slice(1).map((b, k) => Math.round(b[a] - B[k][a + 2])); }; return { r, bb, gaps, R: (a) => gaps(['r1', 'r2', 'r3'], a), T: (a) => gaps(['title', 'sub', 'cta'], a) }; };
    ok('space: a column of text is spaced down, a row across', SP('space the title, the sub and the cta 24 apart.').T(1).join() === '24,24' && SP('space the r1, the r2 and the r3 40 apart.').R(0).join() === '40,40');
    ok('space: evenly between the first and the last; across the page; with room at the ends', SP('space the title, the sub and the cta evenly.').T(1).every(g => Math.abs(g - 100) <= 1) && SP('space the r1, the r2 and the r3 evenly across the page.').R(0).join() === '440,440' && (() => { const x = SP('space the r1, the r2 and the r3 evenly across the page, with room at the ends.'); return x.R(0).join() === '220,220' && Math.round(x.bb('r1')[0]) === 220; })());
    ok('space: gaps by feel against the piece\'s gap; centre to centre', SP('stack the title, the sub and the cta, tight.').T(1).join() === '8,8' && SP('Let the gap be 30.\nstack the title, the sub and the cta, loose.').T(1).join() === '60,60' && (() => { const x = SP('space the r1, the r2 and the r3 300 apart, centre to centre.'); const c = (n) => (x.bb(n)[0] + x.bb(n)[2]) / 2; return Math.round(c('r2') - c('r1')) === 300 && Math.round(c('r3') - c('r2')) === 300; })());
    ok('space: put / leave N between two things; move N closer to or further from', SP('put 40 between the title and the sub.').T(1)[0] === 40 && SP('leave 50 between the title and the sub.').T(1)[0] === 50 && SP('move the sub 20 closer to the title.').T(1)[0] === 50 && SP('move the sub 20 further from the title.').T(1)[0] === 90);
    ok('space: spread across a span; line up and space in one go; a row spread across the page', SP('spread the r1, the r2 and the r3 across 900.').R(0).join() === '290,290' && (() => { const x = SP('line up the r1, the r2 and the r3 at the top, 30 apart.'); return x.R(0).join() === '30,30' && new Set(['r1', 'r2', 'r3'].map(n => Math.round(x.bb(n)[1]))).size === 1; })() && SP('arrange the r1, the r2 and the r3 in a row, spread across the page.').R(0).join() === '440,440');
    const pn = compile(fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'spacing.gt'), 'utf8'), {});
    ok('panel: sized behind a group with padding across and down, rounded, painted under it', pn.ok && (() => { const L = pn.doc.layers, P = L.panel.path, H = [L.title.box, L.sub.box, L.cta.box]; return Math.abs(P.rect[0] - (Math.min(...H.map(b => b[0])) - 40)) < .2 && Math.abs(P.rect[1] - (Math.min(...H.map(b => b[1])) - 32)) < .2 && L.panel.shapes[0].pts.length > 4 && Object.keys(L).indexOf('panel') < Object.keys(L).indexOf('title'); })(), JSON.stringify(pn.diagnostics));
  }
  // gt check: what a viewer would see go wrong, without rendering (core/check.js)
  { const { check, contrast } = await import('../core/check.js'), FX = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures'), C = (f) => check(compile(fs.readFileSync(f, 'utf8'), { baseDir: path.dirname(f) }).doc);
    ok('check: contrast is WCAG\'s', Math.abs(contrast([0, 0, 0], [1, 1, 1]) - 21) < .01 && Math.abs(contrast([1, 1, 1], [1, 1, 1]) - 1) < .01);
    const sw = C(path.join(FX, 'check-swiss-draft.gt')), nr = C(path.join(FX, 'check-noir-draft.gt'));
    ok('check: black words over a black bar that crosses them', sw.some(f => f.level === 'error' && /the l1 is hard to read: #0d0d0d on #0d0d0d/.test(f.msg)), JSON.stringify(sw));
    ok('check: words the camera pushes off the frame', nr.some(f => f.level === 'error' && /the src is cut off at the left edge .*camera is zoomed in/.test(f.msg)), JSON.stringify(nr));
    const fin = ['swiss', 'noir', 'cosmos'].map(n => C(path.join(ex, 'styles', n + '.gt')));
    ok('check: the finished style pieces have no errors', fin.every(F => !F.some(f => f.level === 'error')), JSON.stringify(fin.map(F => F.filter(f => f.level === 'error'))));
    const V2 = 'Let there be a flat video called v, 1920 by 1080, on #ffffff, 14 s long.\nLet there be a shot called opening, 4 s long.\nmake a sticker called s from ink, 1920 by 1080, at 960 540.\nwrite "Hello there" called h1 in Jost 600, at 960 500, size 90.\nwrite "General Kenobi" called h2 in Jost 600, at 980 520, size 90.\nwrite "tiny" called h3 in Jost, at 300 900, size 14.\nwrite "late" called h4 in Jost 600, at 960 200, size 60.\nenamel the h1 and the h2 and the h3 and the h4 in #222222.\nanimate the h4 in letter by letter, rising, at 6 s.\nLet there be a shot called empty, 10 s long.\n';
    const g = check(compile(V2, {}).doc), has = (re, lv) => g.some(f => re.test(f.msg) && (!lv || f.level === lv));
    ok('check: words over words, tiny text, an animation after its shot, a long hold, an empty shot', has(/the h2 overlaps the h1/, 'error') && has(/the h3 is .* px at 1080p/, 'warning') && has(/starts at 6 s into the opening shot, which is only 4 s long/, 'warning') && has(/nothing new happens from/, 'hint') && has(/the empty shot has nothing in it/, 'warning'), JSON.stringify(g));
  }
  ok('every verb has help and an example', missing.length === 0, 'missing: ' + missing.join(', '));
}

console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);

// ── errors an editor can act on ───────────────────────────────────────────────────────────────────────────────────
{
  const r = compile('Let there be a canvas called a, 400 by 400.\nLet there be a cirle called c, 100 big.\nMake the c red.\nLet there be a rectangle called 02-box, 50 by 20.\nWrite "hi" called t, in the zzz.\n');
  const [d1, d2, d3] = r.diagnostics;
  ok('an error says which word, and offers the fix', d1.range.col === 16 && d1.range.len === 5 && d1.fix?.replace === 'circle', JSON.stringify(d1));
  ok('an error caused by an earlier failed sentence says which', d2.follows === 2, JSON.stringify(d2));
  ok('names may start with a digit', !r.diagnostics.some(d => /02-box/.test(d.msg)), JSON.stringify(r.diagnostics.map(d => d.msg)));
  ok('"in the <nothing>" is an error, with the name', d3.range && /nothing called "zzz"/.test(d3.msg), JSON.stringify(d3));
}
