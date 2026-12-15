# Shots and transitions

A video can be a run of shots. What is made after a shot is declared belongs to it, and times written inside it count
from its start. Things made before the first shot belong to every shot.

```
Let there be a shot called intro, 3 s long.
… (things, moves, reveals: "at 0.4 s" is 0.4 s into the shot)
Cut to the next shot with an ink bleed, 1.2 s.
Let there be a shot called middle, 3 s long.
Cut to the last with a cube, 1 s, persp 0.5.      -- a parameter by its name in the library
Bring in the poster at 1 s with a burn through, 1.5 s.   -- one object, from nothing, in its place in the stack
```

A cut without `with` is a hard cut. During a transition both shots are drawn into pictures and the transition mixes them.

## The transitions

All 480 of [gl-transitions](https://gl-transitions.com) that need no picture of their own (MIT; two BSD), by their
names in words: fade, clock wipe, cube, book flip, ink bleed, burn through, cross zoom, dreamy, directional wipe, paper
fold, glitch memories, … `tools/vendor-transitions.mjs` bundles them into `web/transitions.json` (1.8 MB, read by the
compiler); a page carries only the ones it uses.

Example: `examples/video/shots.gt`, `examples/video/bring-ins.gt`.
