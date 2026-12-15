# Fields: colour that follows a shape

An effect in godtongue is built from parts, not written as one special operation. A **field** is a value across the whole piece made from a shape; a **ramp** paints that value in colours; **time** moves the colours; **texture** and **frame rhythm** finish it.

```
fill the card with echoes of the pip, in #d8322a, #f08220, #f5c51c, #7c3b9c, reach 4, 8 steps,
  grainy 0.8, curve 1.2, 0.6 behind, softened 10, flowing out every 1.5 s.
```

## 1. The field (how the value is made)

| Words | Field |
|---|---|
| `a glow of the pip, blurred 30` | the distance out from the shape, blurred: hugs the shape close by, rounds off further out |
| `echoes of the pip` | the shape scaled up round its middle again and again: a heart's dip or a spade's point carries out to the edge |
| `bands round the logo, 40 apart` | offsets of the outline (rounded at corners) |
| `rings from the dot` | circles from the shape's middle |
| `stripes across the bar, angled 45` | straight bands |

`curve 1.8` keeps colours close to the shape and then rushes them outward (above 1); below 1 spreads them evenly.

## 2. The ramp (how the value becomes colour)

- The colours, **in the order they come out of the shape**; they repeat.
- `reach 4`: how many colours fit between the shape and the far edge.
- `8 steps`: cut into flat bands (posterised); none means smooth.
- `grainy 0.8`: break the band edges up, like print.
- `softened 10`: soften everything by that many pixels.
- `0.6 behind`: the glow follows the shape this many colours late, so the shape keeps an edge.
- `inside #ffd166`: the shape stays one colour.

A **pulse** is just a ramp: a long run of one colour, then a rise and fall (`#163f8c ×6, #2397ad, #45bf86, #92de4a, #92de4a, #45bf86, #2397ad, #163f8c ×6`).

## 3. Time

- `flowing out every 1.5 s`: the colours go round once every 1.5 s, steadily.
- `a wave out every 1.5 s` (`, push 0.6`): the same, eased, with a pause between rounds.
- `inward`: the other way.
- Still, and moved by rules: `whenever the kick plays, send a wave out from the card, over 0.35 s`.

## 4. Texture and frame rhythm

- `grain the card, 0.5` over the top.
- `Let there be a video …, fps 30, drawn at 10 fps` (or `on twos`): the picture steps like stop-motion; sound stays smooth.

## Status

Built and tested. Worked at half size on the CPU (about 0.3 s a frame for a full card in this workspace); planned: a GPU version, colour sets that change over time, risograph misregistration, and fields from several shapes at once.
