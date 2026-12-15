# Materials: one physical light, finishes and bevels

Every surface is lit by the same physical model (Filament's layered model; GGX, Smith and Schlick from three.js), in a
studio of soft boxes round the camera. Held cards tilt in the hand; stage objects stay still while the light moves.

```
Let the light be golden hour.                  -- studio (default), window, golden hour, night, overcast
plate the card with gold.
finish the card brushed across.                -- brushed: across, down, round (spun), angled 30
finish the title velvet.                       -- sheen: velvet, flocked, suede, soft-touch; "velvet, 60%"
finish the card pearl.                         -- thin film: pearl, oil-slick, holo
finish the logo with a gloss coat.             -- clear coat: gloss, satin; spot UV is a gloss coat on a layer
bevel the pip round, 0.3 mm high, 18 wide.     -- round, flat, pillow, chisel, dome
```

The same words work with `make` and `give`: `Make the card gold, brushed across.` `Make the title velvet.`
`Give the pip a pillow bevel, 0.35 mm high.` `Make the club domed.`

## The light

A studio is made once per page on the graphics card (`web/glsl/studio.glsl`) and blurred for each roughness, so a rough
surface sees soft light and a mirror sees the soft boxes themselves. Its exposure is set so that white paper facing the
camera comes out at 0.94, whatever the preset. The camera is in front of the stage, so each point sees the studio from its
own angle: reflections slide across a surface as it moves. On held cards and posters the studio's reflection on print is
kept soft (40%) so the art reads; metals keep their full reflection. Highlights roll off rather than clip.

## Finishes

| Finish | What it does |
|---|---|
| brushed | the grain runs one way, the shine stretches across it; `round` spins it about the middle |
| velvet (sheen) | light caught by fibres at grazing angles; the nap wanders; the colour stays deep |
| pearl, oil-slick, holo | a thin film (Belcour's model, three.js): colours band and shift with the angle |
| gloss / satin coat | a second, smooth layer on top; under it the surface's own shine is mostly gone (Filament) |

Holo foils, pearl paint and crystal now render (they were skipped before). Dark mirrors (black chrome) reflect from the
dark end of their swatch.

## Bevels: the shapes on top

A bevel raises a shape: its height follows the distance from its edge, through a profile (round, flat, pillow, chisel; a
dome rises across the whole shape). It casts a soft contact shadow where it sits (`no contact` leaves it off). Heights are
in millimetres, as for emboss.

Examples: `examples/video/materials.gt`, `examples/video/bevels.gt`.
