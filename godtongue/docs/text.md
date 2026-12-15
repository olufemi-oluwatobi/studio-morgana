# Text: fonts, styling and animators

Words are set by fontkit from the font's own files, so every letter is an outline we know exactly. That outline is the
letter on the page. It is also what animators move, so any font, size or curve animates the same way.
Code: `core/fonts.js` (finding faces), `core/glyphs.js` (setting type), `packs/text.js`, `packs/textfx.js`,
`packs/animate.js`, and in `web/engine.js` the functions `cutUnits` and `animated`.

## Fonts

```
write "Golden Hour" called title in Jost 650, size 120, at 540 300.
use the font "fonts/Brand-Bold.otf" as Brand.
write "office 1/2" called t in Brand 800, size 60, old-style figures, no ligatures.
```

- **Where fonts come from.** The font folders (`fonts/`, then the factory's), in Fontsource's layout, or a file the
  piece brings: `use the font "…" as Name` (OTF, TTF, WOFF, WOFF2). To add a family from Fontsource (every Google
  font and more) with all its subsets, run `node tools/add-font.mjs "Playfair Display"`.
- **Weights.** The nearest weight the family has is chosen the way CSS chooses it: above 500 a heavier weight is
  tried first, below 400 a lighter one, and 400 and 500 try each other first. A variable font is set at exactly the
  weight asked for. A note is given when a weight or an italic is missing.
- **Letters a family lacks.** Every subset of the family is searched (latin, latin-ext, vietnamese, greek,
  cyrillic, …). After that, Noto Sans covers accents, other scripts and ₦, and Noto Sans Math covers arrows, maths,
  stars and ticks. A note says which letters were borrowed. Accents stay on their letter (Ọ̀, ẹ́). If no font has a
  letter (an emoji, say), the browser sets that text, and it does not animate letter by letter.
- **OpenType features**, when the font has them: `small caps`, `all small caps`, `old-style figures`,
  `tabular figures`, `no ligatures`, `fancy ligatures`, `swashes`, `fractions`, `slashed zero`, `ordinals`,
  `stylistic set 2`. Fontsource's subset files keep kerning but usually drop the other features. A full font file
  keeps them all.
- **Measuring.** Wrapping (`600 wide`), fitting (`fit 900`), boxes, align and distribute all use the font's own
  kerned widths. Runs of spaces count as one, as they do in SVG.
- **Vector export** (`engines/svg.js`) keeps text as text, so it stays editable.

## Styling

| Say | Does |
|---|---|
| `extrude the title 14 deep, in #5a1a10` / `Make the title extruded` | block letters (`angled 30` turns the depth) |
| `Give the title a long shadow, 90 long` | the same, fading out |
| `highlight the sub in #ffe066` / `Make the sub highlighted` | a marker stroke behind the words |
| `pick out "FREE" from the sub as free` | those letters become a layer of their own: colour, finish or animate them apart |

Picked letters leave their text, so give them their own colour. Wherever the text is drawn, they move with it, and
their own animators move them.

## Animators

An animator works like an After Effects text animator. Each letter, word or line is a **unit**. Units take turns, and
each unit goes from a start state to rest (`in`) or from rest to an end state (`out`). Animators stack, and units of
different kinds mix: a word animator and a letter wiggle can run together.

```
animate the title in letter by letter, rising, at 1 s, over 1.2 s.
animate the sub in word by word from 80 lower, invisible, turned 12, blurred 6, at 1 s, over 1 s, springy.
animate the title out letter by letter, from the middle, to 40 higher, invisible, at 5 s, over 0.6 s.
animate the code in letter by letter, scrambled, at 2 s, over 1.5 s.
light up the lyric word by word in #ffd23f at 2 s, over 3 s.
make the title wiggle, 4 far, turning 6.
make the title wave, 10 high.
```

- **Units:** `letter by letter` (the default), `word by word`, `line by line` (also `by word`, `per line`, `words`).
- **Order:** reading order, or `backwards`, `from the middle`, `from the edges`, `in random order` (the same random
  order every time).
- **Timing:** `at` (start), `over` (from the first unit's start to the last unit's end, so units overlap),
  `each 0.05 s after the last` (a fixed gap), `each over 0.4 s` (each unit's own time), and any easing or spring
  (`springy`, `sharply`, `eased out back`, …; docs/motion.md).
- **What changes:** `N lower / higher / left / right`, `invisible` or `N% opacity`, `N% size`, `N times bigger`,
  `N% wide` / `N% tall`, `turned N`, `slanted N`, `blurred N`, `N apart` (letters spread out from the middle of
  their line, AE's tracking), `flipped` (about the horizontal axis), `swung` (about the vertical axis), `in #colour`.
- **Presets** (sizes are in em, so they suit any size):

| Preset | Starts as |
|---|---|
| rising / dropping | 0.6 em below / above, invisible |
| falling, bouncing | above, then bounces into place |
| sliding | 0.5 em to the right, invisible |
| popping | nothing, overshooting to size |
| zooming | 3.5× and blurred |
| focusing, blurring | blurred, a little big |
| spinning | turned −200°, nothing |
| flipping / swinging | edge-on, flipping or swinging open |
| gathering, tracking | spread far apart, coming together |
| stretching | three times as wide |
| skidding | slanted and coming in from the right |
| scrambled, decoding | random letters of the same kind until each settles |
| flickering | blinking on, like a neon sign |
| typed, typing | appears letter by letter with a typing cursor that blinks when done |
| fading | invisible |

Going `out`, a preset carries on its way and speeds up as it goes: rising goes on up, and spinning keeps turning.

- **Loops:** `wiggle` (each unit drifts on its own: `N far`, `turning N`, `fast`, `slow`; `shake` is quick and
  small) and `wave` (letters bob in turn).
- **Colour:** `light up … in #colour` turns each unit to the colour in turn and keeps it, like karaoke. `in #colour`
  in any animator makes the colour part of the start or end state.

**How it is drawn.** The text's mask is cut into its units along the glyph outlines. Each letter keeps its own ink.
Anything outside the letters (an outline, a glow, an extrusion) goes to the nearest letter. The cuts are added
together, not layered, so at rest they make up the mask exactly, with no seams. Each unit is then moved, scaled,
turned, slanted, faded and blurred about the centre of its box, and every step drawn from the text (fill, extrusion,
highlight, foil) follows it.

A letter-by-letter reveal of text (`reveal the title letter by letter, rising`) becomes an animator too.
