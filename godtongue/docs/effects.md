# Effects

Effects are [pixi-filters](https://github.com/pixijs/filters)' shaders (MIT), run by the engine itself without PixiJS
(`web/effects.js`, bundled by `tools/vendor-effects.mjs`; pages that use no effects do not carry it). An effect acts on
one object (drawn alone, run through it, laid back in its place in the stack) or over everything (the whole frame,
transitions included). Without a time it is always on; with `at … s, for … s` it eases in and out.

```
Give everything a bloom, 40%.                          -- light spilling from the bright parts (threshold 0.6)
Make the ball blurred by its motion.                   -- motion blur from its real speed and direction, each frame
Give everything a zoom blur at 2.6 s, for 0.5 s, from the sun.
Send a shockwave out from the logo at 2 s.             -- speed 700, wavelength 160, radius
Give everything an RGB split, 8, at 3.2 s, for 0.4 s.
Give everything an old film look.                      -- sepia 0.3, noise 0.3, scratches 0.5
Give everything a CRT look.                            -- curvature, lines, noise
Give everything a colour grade, contrast 1.2, saturation 0.9, warmer.
Make everything pixelated, 12, at 3 s, for 0.5 s.
Give the badge a bulge, 0.6.                           -- or a pinch
```

Bloom is pixi's advanced bloom: the bright parts, blurred with its Kawase kernels, added back. The engine renames two
identifiers in pixi's zoom blur that GLSL ES 3.00 does not allow, and fills in its kernel size as pixi does.

Example: `examples/video/effects.gt`.
