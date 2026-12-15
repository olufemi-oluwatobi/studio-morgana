# Textures: over and under anything

A texture is laid **over** or **under** something, and where it goes in the stack is the whole point:

```
lay paper over the card, 40%.              -- on top of everything on the card
lay halftone under the pip, 30%.           -- on the card, right beneath the pip: the pip stays clean
lay scanlines over the pip, 50%.           -- on the pip only
lay riso over everything, moving.          -- a layer above every object, blended into them, boiling each frame
lay scanlines under the panel, 60%.        -- a layer just beneath that object, across the frame
lay @kraft.jpg under everything, multiply. -- a picture, tiled, beneath it all
```

## Where it goes

| Target | Over | Under |
|---|---|---|
| a layer (`the pip`) | on that layer only, just above it | on the whole object, just beneath that layer |
| an object (`the card`) | on the whole object, above everything on it | (video) a full-frame texture layer just beneath the object |
| `everything` | (video) a full-frame layer above every object; (canvas) the top of the stack | (video) a full-frame layer below every object; (canvas) the bottom of the stack |

Textures are placed after the last statement, so `over` stays over things written later.

## The textures

| Texture | Looks like | Default blend, amount |
|---|---|---|
| `grain` | film grain | overlay, 30% |
| `paper` | slow tone, fibres, tooth | soft light, 60% |
| `riso` | uneven ink, pinholes, flecks | multiply, 70% |
| `halftone` | a dot screen (`angled 45`) | multiply, 35% |
| `scanlines` | fine lines (`angled 0`) | multiply, 25% |
| `dust` | specks and hairline scratches | overlay, 80% |
| `@file.jpg` | your own scan, tiled | multiply, 60% |

Options: an amount (`40%`), a blend (`multiply`, `screen`, `overlay`, `soft light`, `hard light`, `darken`, `lighten`, `color burn`, `color dodge`, `difference`, `exclusion`, `normal`), the scale (`coarse`, `fine`, `3 big`), `angled 45`, a tint (`in #1d3557`), and `moving` (the texture boils: four versions in turn, at the video's drawn rate).

## Where the textures come from

The textures and the blends are not hand-made: they are drawn on the graphics card from open-source shader libraries, all MIT:

| Library | Used for |
|---|---|
| [glsl-noise](https://github.com/hughsk/glsl-noise) (Ashima Arts, Stefan Gustavson) | the simplex noise under paper, riso and dust |
| [glsl-film-grain](https://github.com/mattdesl/glsl-film-grain) | grain, and the tooth in paper and riso |
| [glsl-halftone](https://github.com/stackgl/glsl-halftone) | the halftone dot screen |
| [glsl-aastep](https://github.com/glslify/glsl-aastep) | clean edges on dots and lines |
| [glsl-blend](https://github.com/jamieowen/glsl-blend) | every blend across objects, exactly |

`web/glsl/textures.glsl` and `web/glsl/blend.glsl` say how they are put together; `tools/vendor-glsl.mjs` bundles them with glslify into `web/glsl.js`, which pages that use textures or blends carry inline. Nothing is installed to run them. Licences: `web/glsl/LICENSES.md`.

Inside an object a texture is mixed with the browser's own blend modes (the W3C compositing standard); across objects with glsl-blend, from a copy of what is drawn so far. Both are exact.
