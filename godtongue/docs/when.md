# When: events in godtongue

`when` connects what happens on the canvas to what happens next. It is the core of godtongue's time: instead of placing everything at a time ("at 3.2 s"), you say what causes what, and the timing follows.

This document is the design, not a list of phrases. Every sentence `when` understands comes from the system's own model of an object: anything godtongue can change over time, `when` can watch, and anything godtongue can do, `when` can trigger.

## 1. The founding rule: a video is a function of time

Any frame must be drawable from its time alone. That is what lets the player scrub, the exporter jump to any frame, and the preview match the export.

So events are not handled while the video plays. A **director pass** runs once, before the first frame:

1. It plays the timeline in its head from 0 to the end, a little faster than the frame rate.
2. At each step it checks every rule.
3. When a rule's condition becomes true, it writes the response into the timeline as ordinary keyframes (moves, fades, colour changes, sounds) at that moment.
4. Later steps see those keyframes, so responses can set off further rules.

After the director has run, the renderer plays a fixed timeline. The same script always gives the same video.

## 2. The state model: what an object is, at any moment

Every object has a **state** at every moment of its life. The state is the set of its **properties**:

| Kind | Properties |
|---|---|
| Place | x, y (its centre), its box (left, right, top, bottom) |
| Form | size (scale), width, height, turn |
| Look | opacity, colour, visible |
| Motion (derived) | speed, direction, moving or still, turning, growing or shrinking |
| Life (derived) | born (first appears), alive, gone; how long it has lived |

Properties are registered by the packs that make them, the same way verbs are. Two rules follow from that:

- **Anything that can be set over time can be read.** If a pack adds a new timed property (blur, stroke width, a dot sphere's tilt), `when` can watch it without new grammar.
- **Anything that can be read can drive something else** (see bonds, section 6).

There are also **relations**, read from two states at once: distance, touching (boxes overlap), inside (one within another, or within a zone), and the sides (left of, right of, above, below).

Places are points or areas: coordinates, the middle, the edges, a named zone, a layer, or another object.

## 3. Conditions: a subject and a fact

A condition is **a subject**, then **a fact about it**.

**Subjects**

- An object: `the ball`.
- A group: `any dot`, `every dot`, `all the dots`, `none of the dots`.
- The video: `the video reaches 3 s`, `the video ends`.
- The camera: `the camera reaches 1.2 zoom` (planned).
- The sound: `the kick plays`, `the music fades`. Notes are events too.

**Facts**, in four families:

1. **Comparisons** on any property: `is`, `becomes`, `reaches`, `passes`, `is more than`, `is less than`, `is between`. Equality allows a small tolerance.
   `the ball's x passes 960` · `the badge is more than 120% size` · `the title is black`
2. **Relations** with another subject or place: `touches`, `overlaps`, `is near` (within N px), `is inside`, `is left of`, `is above`, `is in the middle`.
   `the ball touches the wall` · `a dot is within 80 of the cursor-mark` · `the card is inside the frame`
3. **Changes**, with an optional direction and amount: `moves`, `turns`, `grows`, `shrinks`, `fades`, `changes colour`, `starts moving`, `stops`.
   `the ball moves up` · `the ball moves 2 px up` · `the logo starts turning`
4. **Life**: `appears`, `arrives` (a move ends), `leaves`, `is born`, `dies`, `has lived 2 s`.

**Joining facts**

- `and`, `or`, `not`: `when the ball touches the wall and the wall is red`.
- `for`: the fact has held for a while. `when the ball has been still for 1 s`.
- Counting: `the third time the ball touches the wall`.
- Time windows: `within 2 s of the title appearing` (planned).

## 4. How a rule fires

A **moment** is when a condition goes from false to true. Four words set what happens at moments:

| Word | Behaviour |
|---|---|
| `when` | Fires once, at the first moment. |
| `whenever` / `every time` | Fires at every moment. |
| `while` | Holds a response only as long as the condition is true, then undoes it. |
| `until` | Keeps a response going until the condition becomes true. |

If a condition is already true at 0 s, that counts as a moment at 0 s.

## 5. Responses: any verb, aimed at the moment

The response is the rest of the sentence. It can use any timed verb godtongue has (`fade in`, `move`, `change`, `glide`, `pulse`, `bring in`, `remove`, `play`, `reveal`, `say`), and future verbs too. No separate list of actions exists for `when`.

**Timing.** A response starts at the moment unless it says otherwise: `after 0.3 s`, `over 1 s`, `then`.

**Values taken at the moment.** Relative values are measured when the rule fires, not when the script was written:
`move it 200 px right`. Planned: `turn it 90 more`, `make the shadow the colour of the ball`.

**Who the response is aimed at**

- `it`: the subject that set the rule off.
- `the other`: the second party in a relation. In `when a dot touches the wall`, `it` is the dot and `the other` is the wall.
- `each dot that …`: in a group rule, the response runs once for each member that matches.

## 6. Bonds: continuous relationships

A bond is a `when` whose fact is a change and whose response is a change, with no single moment. It holds frame by frame for as long as both objects live.

```
when the x moves 2 px up, move the y 2 px down.        -- y mirrors x, upside down
when the x moves, the y follows.                       -- same motion
when the x turns, turn the y the other way.
when the x grows, the y shrinks.
the y follows the x, 0.2 s behind.                     -- with a lag
the shadow's size follows the ball's y, times -0.002.  -- one property drives a different one
```

Every bond is the same thing underneath: **a target property = a source property × a ratio + an offset, after a delay**. Any readable property (section 2) can be a source, and any settable one a target. Today bonds use x, y, turn, size and opacity.

## 7. Rules about the rules

- **Order.** Rules are checked in time order, then in the order they were written.
- **Chains.** A response can set off other rules: the ball hits the box, the box falls, the box lands, a sound plays.
- **Loops.** A rule may fire at most a set number of times in one frame. Past that, compiling stops with an error that names the loop.
- **Precision.** Checks run at twice the frame rate, and events land on frames.
- **Determinism.** Nothing random unless it is seeded, so it repeats.
- **The event log.** The director writes down what happened: `1.93 s · ball touched wall → play tick, box falls`. The editor shows the log on the timeline.
- **Rules that never fire.** A rule that never fires gives a warning, not silence: "the ball never reaches the middle".

## 8. Status

Built and tested (`test/run.js`, `test/events.js`):

- `when`, `whenever`, `every time`, `while`, `until`, `the Nth time`, `has been … for N s`; `and`, `or`, `not`.
- Subjects: objects, groups (`any`, `each`, `every`, `none of`), `it`, `the other`, the video's time, an instrument playing.
- Facts: comparisons on x, y, edges, size, width, height, turn, opacity, colour, speed and age; `touches`, `is over`, `is near` / `is within N of`, `is inside`, sides, `is in the middle`, `reaches X Y`, `passes N` / `crosses the middle`, `is visible`, `moves (up / down / left / right)`, `turns`, `grows`, `shrinks`, `fades`, `changes colour`, `stops` / `arrives`, `appears`, `leaves`, `has lived N s`.
- Responses: every timed verb, plus `show` / `hide` / `make it <colour>` / `the badge pulses` for objects; `after N s`; moves measured from where the object is.
- Colour over time (`change the ball to #e94f37 over 0.4 s`), bonds (`follows`, `mirrors`, `when x moves …, move y …`, property to property, with a lag), the event log (printed by `web/video.cjs`, and `__gt.events` in the page), warnings for rules that never happen, and a cap on rules that set themselves off.

Planned: the camera as a subject, `within N s of`, copying values (`the colour of the ball`, `90 more`), `the nearest`, bonds on width and height.

## 9. How it is built

| Layer | Work |
|---|---|
| Language | An events pack: conditions, subjects and facts become rules in the scene file (`doc.rules`); bonds are stored on their target objects (`links`). Packs register properties and facts the way they register verbs. |
| Engine | The director pass. Colour as state over time. Moves relative to where an object is at the moment. Bonds applied when each frame is drawn. |
| Checks | The event log, warnings for rules that never fire, and tests that the same script always resolves to the same timeline. |

The `when` that godtongue already has (a time, `the video starts`/`ends`, an object `arrives`, `appears`, `leaves`) keeps working. It becomes the simplest case: conditions that can be settled before the director runs.

## 10. Where this leads

- **Groups and neighbours.** `any`, `each` and `the nearest` give flocking and particle behaviour: a murmuration is a group of birds, each bonded to its neighbours (follow the average, keep a distance, avoid the edges).
- **Sound and picture as one.** `whenever the kick plays, pulse the logo`; later, `when the voice says "terrain"` with timings from speech.
- **Series.** Rules take `$values` from a batch sheet, so one template can play out differently per row.

**Not in scope yet:** viewer input (clicks, taps, hovers), physics (gravity, bouncing off walls by themselves), and unseeded randomness.

## 11. Examples beyond the first three

```
when the ball's x passes 960, play the tick.
whenever any dot touches the frame, change it to #e94f37 over 0.2 s, then back.
while the logo is in the middle, the title pulses.
when the card arrives, bring in the price, popping, after 0.2 s.
the third time the ball touches the floor, remove it, shrinking.
when the bar is more than 600 wide, reveal the label.
until the video reaches 4 s, the badge sways.
the moon follows the planet, 0.5 s behind.
whenever the kick plays, pulse the logo, by 0.04.
when the title has been on screen for 2 s, fade it out.
when the x is black, show the y.
when the x is in the middle of the canvas, fade in the z.
when the x moves 2 px up, move the y 2 px down.
```
