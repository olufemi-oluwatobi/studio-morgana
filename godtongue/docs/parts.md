# Parts that move, and things standing on a tipped surface

A figure, a pitch or a ring is shapes in a sticker. Nothing is built in. These words make such shapes come alive.

## Parts that move on their own

```
swing the leg-l 28 degrees around 60 110, every 0.5 s, at 1 s, for 2 s.
swing the leg-r 28 degrees around 60 110, every 0.5 s, half a beat behind, at 1 s, for 2 s.
turn the arm-r -110 degrees around 60 62, at 2 s, over 0.4 s.
move the head 6 px down, at 2 s, over 0.3 s.
```

- **The point a part turns round** is given as `around X Y` in the element's own pixels (for a leg, the hip), or `around its top`, `bottom`, `left` or `right`.
- **A swing** goes back and forth for as long as `for` says (or until the end), easing in and out at its edges. `half a beat behind` or `offset 0.2 s` puts it out of step with another part.
- **Fills, outlines and shadows** all move with the part. A sentence that painted several parts at once still lets each move alone.
- **Clones** name their parts with their own name in front: `man2-leg-l`. The first element's parts can be called the same way (`man1-leg-l`) or by their short names.

## Tipping an element back

```
tip the pitch back 58 degrees.
tip the pitch back 40 degrees, at 5.5 s, over 1.5 s.
```

The element is drawn in perspective, its top going away from you.

## Standing and lying on it

```
stand the man1 on the pitch at a fifth from the left, 80% from the top.
lie the ring1 on the pitch at the man1.
move the man1 to the centre of the box-top, at 3 s, over 1.6 s.
```

- **`stand`** puts the element's feet (its bottom middle) on that point of the pitch. It stays upright and gets smaller further back.
- **`lie`** lays it flat on the pitch, tipped with it, its centre on the point.
- **Moves happen across the pitch.** When the pitch tips over time, everything on it follows.
- **Draw order:** standing things are drawn far to near, so nearer figures cover the ones behind.
- **Clones:** `clone the man1 as man2, at the spot` stands the copy at that point.

See `examples/video/tactics-board.gt`: a pitch, a 3-2-1-4 of stick men, rings under the centre-backs, a run and a camera tip, all made from shapes and clones.

## Going round, throwing, following, pinning

```
swivel the pitch 180 degrees, at 21.5 s, over 5 s.
move the ball to 300 400, at 2 s, over 0.8 s, linear, arcing 140.
follow the ball with the camera, zoom 1.55, from 1.6 s, until 56 s.
pin the score to the screen.
```

- **`swivel`** turns an element round in its own plane, under its tip. A camera going round a pitch is the pitch turning under it. Things on it go round with it and stay upright.
- **`arcing N`** on a move makes the thing rise N px at the middle of the move and come down again, like a lofted pass. Its shadow is a lying sticker given the same moves without the arc.
- **`follow … with the camera`** keeps an element in the middle of the picture, smoothed over half a second, easing in and out.
- **`pin … to the screen`** keeps a score, title or logo where it is while the camera moves.

See `examples/video/match.gt`: a minute of football with two kinds of stick men, two goals, passes in arcs and a camera that starts low behind the defence and goes round the pitch.

## Moments, passes to a player, running legs, goal frames

```
At 9.5 s, over 1 s:
  move the y-rb to 840 900, linear.
  move the b-lw to 820 860, linear.
  move the ball to the y-rb, arcing 160.
end.
swing the y-rb-leg-l 16 degrees around 35 78, every 0.46 s, while the y-rb moves.
the shadow follows the ball.
stand the goal-top on the pitch at 476 6, fixed.
```

- **A moment** (`At … s, over … s:` … `end.`) is several things happening at once. Each sentence inside starts at that time and takes that long, unless it gives its own time.
- **`move the ball to the y-rb`** sends the ball to wherever that player is when it arrives, so a pass meets the run. `arcing N` lofts it.
- **`while the y-rb moves`** on a swing makes the legs run only while the player travels, and rest when he stops.
- **Bonds between things on a surface** (`the shadow follows the ball`) are measured where they stand. The shadow stays on the grass under the ball.
- **`, fixed`** stands something as an upright plane along the surface instead of always facing us. A goal frame turns with the pitch and narrows when seen side-on.

## Points of a surface

Things on a surface are placed with gt's point words (docs/points.md), with the surface as the frame. Its own parts (the lines and shapes drawn on it) and the things standing on it are frames too. No numbers are needed.

```
stand the y-gk on the pitch at the top of the six-bottom.
clone the y-gk as y-cb1, at a third from the left, 82% from the top.
clone the ring1 as ring2, at the y-cb2.
stand the ball on the pitch at the spot.
move the y-st to the bottom of the box-top, 20 down, at 9 s, over 1 s.
move the ball to the y-rb, 10 down, at 9.5 s, over 1 s, arcing 160.
```

| Words | The point |
|---|---|
| `at the spot` · `at the y-cb1` | the middle of a part of the surface · where someone on it stands |
| `at the top left of the box-top` · `at the centre of the pitch` | a named point of a part, or of the surface |
| `at a third from the left, 80% from the top` · `… of the box-bottom` | shares of the surface (or of a part), one per axis |
| `…, 20 down` · `…, 100 left` | a nudge after it |

Parts drawn inside an element on a stage (`draw a rectangle …, at the far top, 6 down`) are placed by the element's own points as well.
