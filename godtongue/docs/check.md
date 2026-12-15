# Checking a piece without looking at it

```
node bin/gt.js check examples/styles/noir.gt
```

`gt check` compiles a piece, then walks it through time every quarter second. At each moment it works out where every
piece of text is on the frame: it follows moves, entrances and exits, shots, the camera, and when reveals and
animators finish. It also works out the colour of the text and the colour under it. A frame is never rendered. Each
finding names its line. Code: `core/check.js`.

| Level | Finding |
|---|---|
| error | text cut off by the frame, or off it altogether (says so when the camera's zoom is the cause) |
| error | words over words |
| error | a thing painted over words (an element above them, or a filled shape drawn after them) |
| error / warning | words hard to read against what is under them (WCAG contrast, the worst of nine points across the text: 3:1 for large type, 4.5:1 for small) |
| warning | text smaller than 22 px at 1080p (too small on a phone) |
| warning | an animation, reveal or move that starts after its shot has ended; a shot with nothing in it |
| hint | text outside the safe area (16:9: 5% in from the sides, 6.7% top, 8.5% bottom; 9:16: the Shorts safe zone) |
| hint | more than six pieces of text on screen at once |
| hint | more than 6 s with nothing new (the explainer rule: a change every 3.5–5 s) |

Giant type (300 px and up) may be cropped by the frame or sit under other things without a finding, since that is
usually on purpose.

The exit code is 2 when there are errors, so a batch of pieces can be checked before any is rendered.

**What it does not see yet:** turns of text, effects (a bloom that washes text out), textures, colours multiplied
into lit paper, and pictures under text.
