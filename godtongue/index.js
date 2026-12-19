// Godtongue: the public API.
//   import { createRegistry, compile, engines } from './index.js'
// Packs are plug-ins: add a file to packs/ and list it in PACKS (or pass your own to createRegistry).
import { Registry } from './core/registry.js';
import { compile as compileCore } from './core/compile.js';
import { loadEngines } from './engines/index.js';
import card from './packs/card.js';
import materials from './packs/materials.js';
import ops from './packs/ops.js';
import text from './packs/text.js';
import art from './packs/art.js';
import styles from './packs/styles.js';
import shapes from './packs/shapes.js';
import room from './packs/room.js';
import elements from './packs/elements.js';
import english from './packs/english.js';
import layout from './packs/layout.js';
import sound from './packs/sound.js';
import forms from './packs/forms.js';
import events from './packs/events.js';
import textures from './packs/textures.js';
import finishes from './packs/finishes.js';
import shots from './packs/shots.js';
import motion from './packs/motion.js';
import effects from './packs/effects.js';
import arrange from './packs/arrange.js';
import textfx from './packs/textfx.js';
import animate from './packs/animate.js';
import parts from './packs/parts.js';

export const PACKS = [materials, card, ops, text, art, forms, shapes, styles, room, elements, english, layout, sound, events, textures, finishes, shots, motion, effects, arrange, textfx, animate, parts];   // english, then layout, then sound: they build on the others

export function createRegistry(packs = PACKS) {
  const reg = new Registry();
  for (const p of packs) reg.use(p);
  return reg;
}

export function compile(source, opts = {}) {
  return compileCore(source, { registry: opts.registry || createRegistry(), ...opts });
}

export { loadEngines };
