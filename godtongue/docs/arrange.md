# Arranging: groups, stacks, rows, grids

Layout is computed by Yoga (Meta's flexbox engine, MIT; `vendor/yoga.js`, built by `tools/vendor-fonts.mjs`).
Code: `packs/arrange.js`.

```
group the title, the subtitle and the button as header.
stack the title, the subtitle and the button, 24 apart, at the top centre.
arrange the cards in a row, 40 apart, in the middle.
arrange the swatches in a grid 3 across, 24 apart.
arrange the tags in a row, 16 apart, wrapping at 700.
align the cards to the top.
align the title, the sub and the button on the left.
align the header at the top left of the page, 60 in.
align the badge and the price with the title on the left.
align everything to the dead centre.
space the cards evenly across the page.
let there be 6 cards called dot, of cardstock, 60 by 60, in a row, 150 apart, from 260 360.
```

- **Units.** Each name listed is a unit, and a group moves as one. A group named alone is arranged by its members.
- **Rows and columns** line things up across the row or column: centred by default. Use `on the left`, `right`,
  `top` or `bottom` to change this. Left-aligned text stacks on the left.
- **Grids** use cells as big as the biggest thing, with each thing in the middle of its cell.
- **Wrapping rows** (`wrapping at 700`) start a new row once a row is that wide. Use them for tags, chips and word
  clouds.
- The first thing stays where it is. Then, if a place is given (`in the middle`, `at the top centre`,
  `under the title`), the whole block goes there.

## Aligning

Alignment looks at how the things are laid out before it moves them:

| Layout | Across it (each thing lines up) | Along it (the block moves to that side of the page) |
|---|---|---|
| a row | top, middle, bottom | left, centre, right |
| a column | left, centre, right | top, middle, bottom |
| a grid, or one thing | (none) | every side |

So for a row of cards, `align the cards to the top` lines up their tops, and `align the cards on the right` moves the
whole row to the right of the page, keeping its spacing. Without a side, a row lines up through its middle and a
column through its centre. A row is a set of things that spread more across than down. A grid fills its rows and
columns.

- **Corners and both axes:** `at the bottom left`, `top right`, `top centre`, `dead centre` (both ways).
  `horizontally` or `vertically` picks the axis for "centre".
- **What they line up with:** by default the block they make. Use `to the page` for the page, or
  `with the title` / `to the title` for a thing, which stays put. One thing, `everything` and `dead centre` go by
  the page. `60 in` keeps a margin.
- **Overrides:** `each` lines every thing up on its own. `together` moves them as one block.
- **Text:** a text of several lines lined up on its own, left or right, is also set flush that way, so its lines
  read as lined up.
- Groups line up as one, and cards on a stage line up too. In plain English:
  `Make the badge and the chip line up at the top.`

## Spacing

```
space the title, the sub and the button 24 apart.        a column is spaced down, a row across
space the cards evenly across the page.                  first and last at the page's margins
space the cards evenly across the page, with room at the ends.
spread the dots across 900.                              a span that long, centred where they are
space the dots 150 apart, centre to centre.
stack the title, the sub and the button, tight.          tight, close, loose, roomy, airy: against the piece's gap
put 40 between the title and the sub.                    (or leave): the later one moves
move the sub 20 closer to the title.                     or further from
line up the cards at the top, 30 apart.                  lined up and spaced in one go
arrange the cards in a row, spread across the page.
Let the gap be 24.                                       the piece's gap (stacks, rows, panels use it)
Let the margin be 60.                                    the page's margin (across the page, a lone thing aligned)
```

- **Which way:** the way the things run (a column down, a row across), unless you say `vertically`, `down`,
  `horizontally` or `across`.
- **How much:** `N apart` is the space between edges. Add `centre to centre` to measure from middle to middle.
  `N gap` also works. The feel words scale the piece's gap: tight ⅓, close ½, loose 2×, roomy 2½×, airy 3×.
- **Over what:** with no gap given, the things are spread evenly between the first and the last. `across the page`
  uses the page inside its margin, and `across 900` uses a span that long. `with room at the ends` leaves an equal
  space before the first and after the last as well. A warning is given when the things do not fit.

## Panels behind things

```
Let there be a rectangle called panel behind the header, 30 padding, rounded 24.
Let there be a rectangle called panel behind the header, padded 40 32.     across, then down
Let there be a rectangle called frame around the cards, 20 padding.
Let there be a rectangle called pill, fitted to the price, 12 padding.
```

The panel is sized to what it is behind (a group, several things, or one), plus the padding. With no padding said,
it uses the piece's gap. It is painted under the first of those things, and cards on a stage go under them too.
`rounded N` rounds a rectangle's corners, the same as `corners N`.
