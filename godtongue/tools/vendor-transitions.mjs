// Bundles gl-transitions (https://github.com/gl-transitions/gl-transitions; MIT, two BSD) into web/transitions.json:
// each transition's GLSL, parameters, defaults, tags, description, author and licence. The compiler reads it; a page
// carries only the transitions it uses. Transitions that need extra pictures are left out. Run again to update:
//   npm i --no-save gl-transitions@3.7.0 && node tools/vendor-transitions.mjs
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = process.env.GLSL_MODULES || ROOT, src = path.join(base, 'node_modules', 'gl-transitions');
const all = JSON.parse(fs.readFileSync(path.join(src, 'gl-transitions.json'), 'utf8')), version = JSON.parse(fs.readFileSync(path.join(src, 'package.json'), 'utf8')).version;
const out = { version, transitions: {} };
for (const t of all) {
  if (t.textures && Object.keys(t.textures).length) continue;          // needs a picture of its own
  if (/texture2D\s*\(\s*(?!from|to)/.test(t.glsl)) continue;
  out.transitions[t.name] = { glsl: t.glsl, defaults: t.defaultParams || {}, types: t.paramsTypes || {}, tags: t.tags || [], description: t.description || '', author: t.author, license: t.license };
}
fs.writeFileSync(path.join(ROOT, 'web', 'transitions.json'), JSON.stringify(out));
console.log(`web/transitions.json: ${Object.keys(out.transitions).length} of ${all.length} transitions, ${(fs.statSync(path.join(ROOT, 'web', 'transitions.json')).size / 1e6).toFixed(2)} MB`);
