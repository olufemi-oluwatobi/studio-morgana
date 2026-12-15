# Launch study: what the strong open tools do, and what godtongue adds

Studied 15 Dec 2026 by installing each project and reading its code, not its marketing. The aim: find what we lack in
**transitions, effects and motion**, and in **materials and the shapes on top of them**, and add it in a way that keeps
godtongue's philosophy.

## The philosophy every feature has to keep

1. **Plain English.** Seven words carry most sentences (`Let`, `Write`, `Make`, `Give`, `Move`, `Change`, `When`). A new
   feature is new *words* in the dictionary, not new syntax. Library parameters become comma details (`, soft edge`, `, 3 bands`).
2. **A video is a function of time.** Any frame is drawable from its time alone; same script, same video. Springs,
   particles and anything that simulates is worked out before the first frame, like the director pass (docs/when.md).
3. **Anything that changes over time can be read, and can drive.** Every new timed property (a wipe's progress, a blur's
   strength, a coat's shine) is visible to `when` and to bonds without new grammar.
4. **Where it goes is what the words say.** Over, under, on, in, across everything: the same placement words as textures
   (docs/textures.md) and points (docs/points.md).
5. **Groups, not loops.** "each 0.05 s after the last" works like "each 70 bigger than the last".
6. **Stable open-source primitives, our own language.** The maths comes from established MIT/Apache libraries, bundled
   once by a `tools/vendor-*.mjs` script with licences recorded; pages carry only what they use; nothing to install.
7. **No bloat.** One renderer, one lighting model, one effect pipeline.

## What was studied

| Project | Licence | What it is | What we take |
|---|---|---|---|
| **gl-transitions** 3.7.0 | MIT (480 of 482; 2 BSD) | 482 GLSL transitions, each `vec4 transition(vec2 uv)` with documented parameters, tags and a description | the transitions, as shader source |
| **pixi-filters** 6.1.5 | MIT | 35 post effects; each is a plain GLSL string with clear uniforms | the shaders, not PixiJS |
| **Motion Canvas** 3.17.2 | MIT | code-driven animation: 30 easings, 7 spring presets, path drawing (`start`/`end`), path morphing, text tweening, camera, flow (`all`, `chain`, `loop`) | the timing maths and the ideas |
| **three.js** 0.187 | MIT | `MeshPhysicalMaterial`: clear coat, sheen, anisotropy, iridescence (thin film), transmission, IOR, dispersion; `RoomEnvironment`, a procedural softbox studio for lighting | shader chunks (BRDFs, iridescence), the studio |
| **Filament** (Google) | Apache 2.0 | the reference book on real-time materials; a layered model (clear coat, sheen, second specular, specular, diffuse), cloth and subsurface | the model and its parameter ranges |

Not taken: **OpenMontage** (AGPL-3.0: copying any of it would bind godtongue to AGPL; it is mostly glue around paid AI
services anyway), **GSAP** (free but proprietary; its licence restricts tools that let people animate without code,
which godtongue is), **Remotion** (source-available, not open source), and the PixiJS and three.js runtimes themselves.

## What each one has that we lack

### Transitions (gl-transitions)

We have **no transitions**: a video is one stage, and things enter and leave with four styles (slam, pop, slide, fade).

gl-transitions has 482, tagged: 63 wipes, 63 in 3D (cube, book flip, card deal), 52 organic (ink, brush, billow),
48 reveals, 36 slides, 34 grids, 33 zooms, 28 retro, 27 dissolves, 27 liquid, 20 paper (crumple, tear, fold), and more.
Each takes a *from* picture and a *to* picture and a progress from 0 to 1.

### Effects (pixi-filters)

We have glow, shadow, grain, vignette and fields (on the CPU, about 0.4 s a frame). pixi-filters has, on the GPU:
**motion blur** (from a velocity), zoom blur, radial blur, tilt-shift, kawase blur, **bloom** and advanced bloom, glow,
outline, drop shadow, bevel, **godrays**, **shockwave**, reflection, twist, bulge and pinch, glitch, RGB split, CRT,
old film, pixelate, dot, cross-hatch, ASCII, and grading (adjustment, HSL, colour map = a LUT).

### Motion (Motion Canvas)

We have four easings (linear, in, out, overshoot), timed moves and changes, and `when`. Motion Canvas adds:

- the full set of 30 easings (sine, quad, cubic, quart, quint, expo, circ, back, elastic, bounce; in, out, in-out);
- **springs** with seven tuned presets (beat, plop, bounce, swing, jump, strike, smooth) and a custom mass/stiffness/damping;
- **drawing on**: any line or outline revealed from its start to its end;
- **morphing** one path into another;
- **text tweening** (one string turning into another) and per-letter control;
- a **camera** that follows and frames things; flow helpers (`all`, `any`, `chain`, `sequence`, `loop`).

### Materials (Filament, three.js)

Our surface shader is hand-tuned: two fake softboxes, a guessed sheen, two lighting models (held cards and stage), and
holo, pearl and crystal finishes are still skipped. The standard model gives, physically correct and energy-conserving:

- **clear coat**: lacquer, gloss varnish, spot UV;
- **sheen**: velvet, flock, suede, soft-touch laminate;
- **anisotropy**: brushed metal and brushed foil, with a direction;
- **iridescence** (thin-film): holo foils, oil-slick, pearl;
- **transmission, IOR, dispersion**: glass, crystal, rhinestones with fire;
- **subsurface**: wax, soap, jade; **emissive**: neon;
- **image-based light** from a procedural studio (RoomEnvironment), blurred by roughness: one lighting model for everything.

### The shapes on top

Shapes on a card read as flat stickers. What the studied tools do: height from a **distance field** with a bevel
profile (flat, round, pillow, chisel), a normal map from that height, **ambient occlusion** and **contact shadows** where a
shape sits on a surface, and edges antialiased from the distance field. We already make distance fields (docs/fields.md).

## What we are adding

Each item is in godtongue's words first, then how it is built.

### 1. Shots and transitions

```
Let there be a shot called intro, 4 s long.          -- a video is a run of shots; things belong to the shot they are let in
Cut to the next shot with a page curl, 0.8 s.        -- any of the 482, by name or by its words
Cut to the menu with a clock wipe, from the top.     -- parameters as comma details
Bring in the poster with an ink bleed.               -- the same transitions, on one object (from nothing to it)
When the wipe is half done, play the swoosh.         -- progress is a readable property
```

Built: the engine draws the outgoing and incoming shot into two textures and runs the transition shader. The compiler
keeps the whole collection (2 MB); a page carries only the transitions it uses. Names come from the library's own
names and tags ("page curl", "clock wipe", "ink bleed").

### 2. Timing: easings, springs, staggers

```
Move the badge to the centre, springy.               -- springs: springy, plopping, bouncing, swinging, jumping, striking, smooth
Move the card up 40 over 0.6 s, sharply.             -- easings by feel: gently, smoothly, sharply, snappily, elastic, bouncing
Change the dots to visible, each 0.05 s after the last.   -- staggers, in the "each … than the last" grammar
```

Built: Motion Canvas's easing and spring maths; springs are worked out before the first frame, so any frame is still
drawable from its time.

### 3. Drawing on, morphing, text

```
Draw the outline on over 1.2 s.                      -- a stroke revealed from start to end (also: off, from the middle)
Change the circle into a star over 0.8 s.            -- morph
Write "LATE SUMMER" letter by letter over 1 s.       -- per-letter and per-word reveals; scramble; one word turning into another
Move the camera to the badge over 1 s, smoothly.     -- framing and following
```

### 4. Effects as properties

```
Make the ball blurred by its motion.                 -- motion blur from its real speed and direction
Send a shockwave out from the logo.                  -- pairs with "send a wave out from" (fields)
Give everything a bloom, 40%.                        -- the texture placement words: on an object, or over everything
Grade everything with @teal-orange.cube.             -- a LUT
```

Built: one GPU effect pipeline (each object can be drawn to its own texture; "everything" is a pass over the frame),
using pixi-filters' shaders. Every effect's strength is a timed property, so `when` and bonds can drive it. GPU bloom
replaces the CPU glow fields' slow path.

### 5. Materials

```
Make the card gold, brushed across.                  -- anisotropy, with a direction
Give the card a gloss coat. / Give the logo a spot UV.   -- clear coat, everywhere or on a layer
Make the title velvet. / soft-touch.                 -- sheen
Make the card holo. / pearl. / oil-slick.            -- thin-film iridescence (the skipped finishes, done)
Make the gem crystal.                                -- transmission with dispersion
Let the light be a studio. / a window. / golden hour.    -- one image-based light for held cards and stages alike
When the card faces the light, …                     -- facing and shine are readable
```

Built: Filament's layered model in the engine's one shader (GGX, Smith, Schlick, energy conservation), three.js's
thin-film iridescence and transmission chunks, and a procedural studio environment prefiltered by roughness.
The existing material words keep their meaning; they now map to physical parameters.

### 6. The shapes on top

```
Give the pip a round bevel, 3 high.                  -- flat, round, pillow, chisel
Let the pip sit on the card.                         -- contact shadow and occlusion where it meets the surface
```

Built: height from the shape's distance field through a bevel profile, a normal from the height, ambient occlusion,
and contact shadows; edges antialiased from the same field.

## Order

1. **Materials and the shapes on top** (5, 6): the cards are the product; this also clears three engine debts (two
   lighting models, holo, crystal).
2. **Shots and transitions** (1).
3. **Timing** (2), then **drawing on, morphing, text** (3).
4. **Effects** (4).

Each lands with its doc, tests, a vendoring script, and an example that shows it beside the old result.
