// Bundles the two open-source libraries the compiler uses for type and layout into godtongue/vendor:
//   fontkit 3 (MIT, Devon Govett): reads a font, shapes text with its kerning, ligatures and features, gives glyph outlines
//   yoga-layout 3 (MIT, Meta): flexbox layout, for stacks, rows, columns and grids
// godtongue itself has no dependencies; these are built once and committed.
//   MODULES=/path/with/node_modules node tools/vendor-fonts.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(HERE, '..', 'vendor');
const MODS = process.env.MODULES || '/home/claude/study', req = createRequire(path.join(MODS, 'node_modules', 'x.js'));
const esbuild = req('esbuild');
fs.mkdirSync(OUT, { recursive: true });
const ver = (p) => JSON.parse(fs.readFileSync(path.join(MODS, 'node_modules', p, 'package.json'), 'utf8')).version;
const banner = (name, v, lic) => `// ${name} ${v} (${lic}), bundled by tools/vendor-fonts.mjs. Licence: vendor/LICENSES.md.`;
// Yoga loads its WASM with a top-level await, which a classic worker cannot bundle; here it is compiled synchronously
// instead (the compiler runs in Node or in a worker, where that is allowed), so "import Yoga" is ready at once
const YD = path.dirname(req.resolve('yoga-layout')), bin = fs.readFileSync(path.join(YD, '..', 'binaries', 'yoga-wasm-base64-esm.js'), 'utf8');
const b64 = bin.match(/data:application\/octet-stream;base64,([A-Za-z0-9+/=]+)/)[1], entry = path.join(OUT, '.yoga-entry.mjs');
fs.writeFileSync(entry, `import load from ${JSON.stringify(path.join(YD, '..', 'binaries', 'yoga-wasm-base64-esm.js'))};
import wrap from ${JSON.stringify(path.join(YD, 'wrapAssembly.js'))};
export * from ${JSON.stringify(path.join(YD, 'generated', 'YGEnums.js'))};
const B = ${JSON.stringify(b64)}, bytes = typeof Buffer !== 'undefined' ? Buffer.from(B, 'base64') : Uint8Array.from(atob(B), (c) => c.charCodeAt(0));
const M = { instantiateWasm(imports, done) { const i = new WebAssembly.Instance(new WebAssembly.Module(bytes), imports); done(i); return i.exports; } };
load(M);
export default wrap(M);
`);
for (const [name, ent, file, lic] of [['fontkit', path.join(MODS, 'node_modules', 'fontkit', 'dist', 'browser', 'index.js'), 'fontkit.js', 'MIT'], ['yoga-layout', entry, 'yoga.js', 'MIT']]) {
  // the WASM is carried once, in the entry: the loader's own copy is emptied
  const once = { name: 'once', setup(b) { b.onLoad({ filter: /yoga-wasm-base64-esm\.js$/ }, (a) => ({ contents: fs.readFileSync(a.path, 'utf8').replace(b64, ''), loader: 'js' })); } };
  // built for the browser (no fs, no zlib), so the same file runs in Node, in the studio's worker and in the API
  await esbuild.build({ entryPoints: [ent], plugins: [once], bundle: true, format: 'esm', platform: 'browser', target: 'es2020', conditions: ['browser'], minify: true, legalComments: 'none',
    outfile: path.join(OUT, file), banner: { js: banner(name, ver(name), lic) }, logLevel: 'warning' });
  console.log(file, (fs.statSync(path.join(OUT, file)).size / 1024).toFixed(0), 'KB');
}
fs.rmSync(entry);
const licence = (p) => { const d = path.join(MODS, 'node_modules', p); const f = fs.readdirSync(d).find(x => /^licen[cs]e/i.test(x)); return f ? fs.readFileSync(path.join(d, f), 'utf8').trim() : 'MIT'; };
fs.writeFileSync(path.join(OUT, 'LICENSES.md'), `# Vendored libraries\n\n## fontkit ${ver('fontkit')}\n\n\`\`\`\n${licence('fontkit')}\n\`\`\`\n\n## yoga-layout ${ver('yoga-layout')}\n\n\`\`\`\n${licence('yoga-layout')}\n\`\`\`\n`);
