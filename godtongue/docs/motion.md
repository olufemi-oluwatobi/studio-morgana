# Timing: easings, springs, staggers, reveals

## Easings and springs

Any timed move (move, glide, the camera) takes a word for how it moves. The maths is Motion Canvas's
(`web/timing.js`, bundled by `tools/vendor-timing.mjs`).

| Word | Easing |
|---|---|
| gently · softly · smoothly · lazily | sine in-out · sine out · cubic in-out · quad in-out |
| sharply · snappily · briskly · whipping | expo in-out · expo out · quart out · circ out |
| swinging · overshooting · elastic · bouncing | back in-out · back out · elastic · bounce |
| eased in out expo, easing out back, … | any of the 31, by family (sine, quad, cubic, quart, quint, expo, circ, back, elastic, bounce) |
| springy · plopping · wobbly · jumping · striking · cushioned · beating | Motion Canvas's springs: swing, plop, bounce, jump, strike, smooth, beat |

A spring takes the time it needs to settle (stepped at 120 Hz, as Motion Canvas does) unless the sentence gives one;
past 4 s it comes smoothly to rest. Like everything else, it is worked out before the first frame, so any frame is drawn
from its time alone.

## Staggers

`…, each 0.1 s after the last` runs the sentence once per thing, each starting that much later. It works with move,
change, bring, glide, reveal and fade, over a list (`the ann, the bob and the cat`) or a set.

## Reveals that follow the shape

```
Reveal the title letter by letter at 1 s, over 1.2 s.     -- also "word by word" (lines in reading order)
Draw the ring on at 2 s, over 1.5 s.                      -- along the line itself, from where it starts
Reveal the ring drawn on at 2 s, over 1.5 s, from the right.
```

Letters and words come from the gaps between columns of ink, line by line; drawing on follows the distance travelled
along the line from its first point, so any stroke, outline or path draws itself.

Examples: `examples/video/timing.gt`, `examples/video/staggers.gt`, `examples/video/reveals.gt`.
