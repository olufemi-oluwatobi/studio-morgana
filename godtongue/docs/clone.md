# Clone: draw a block once, reuse it

Draw an element once (a card or a sticker with its parts), then build copies of it and change only what differs.

```
make a card called row1 from cardstock, 900 by 170, corners 28, at 540 760.
enamel the card in #141414.
write "Northbridge vs Halden" called title in Inter 800, at 450 80, size 40.
enamel the title in #ffffff.
draw a circle called home, 50 big, at 92 85.
enamel the home in #b3202a.
write "NB" called home-ini in Inter 800, at 92 94, size 24.

clone the row1 as row2, at 540 950, title "Rivermouth vs Stanmore", home-ini "RV", home #7a5600.
clone the row2 as row3, at 540 1140, title "Kestrel vs Dunmore".
```

- **What is copied:** the statements that drew the element, run again under the new name. That covers its size, body, parts, colours and picked letters.
- **What is not copied:** its timing. Bring the clone in yourself (`bring in the row2 at 2.3 s, rising.`).
- **Parts are renamed:**
  - `title` becomes `row2-title`.
  - `row1-label` becomes `row2-label`.

  In props and later statements, use the short name (`title`) or the new full name (`row2-title`).
- **Props:** comma-separated, in any order.
  - `title "new words"` replaces the words of a text, or of letters picked out of it.
  - `home #7a5600` (or `home in gold`) paints a part.
  - `at X Y` moves the copy.
- **Clones of clones** keep the changes they don't override: `row3` above keeps `RV` and its colour.
- **Part names belong to one element.** Two elements can't both have a part called `title`. Name one `stat-title`; props still find it as `title`.

See `examples/video/sunday-games.gt`: two match cards, stat boxes and odds boxes, each drawn once and cloned for the second game.
