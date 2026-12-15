# Writes suits.gt: a deck flicking through its four suits. Each suit glows in a field of colour: one pulse of colour
# comes out of the pip and travels to the edge of the card, while the ranks flick past at 10 a second.
L = []; a = L.append
D = '#163f8c'
def pulse(base, rise, peak, tail=None):
    # the colours as they come out of the pip: a long rest in the base colour, then one pulse up to the peak and back
    up = rise + [peak, peak]; down = list(reversed(tail if tail else rise))
    return [base] * 6 + up + down + [base] * 6
SUITS = [  # name, shape and size, seconds, colours in the order they come out of the pip, rank colour, reach, curve
  ('clubs', 'club, 330 big', 1.25, pulse(D, ['#2397ad', '#45bf86'], '#92de4a'), '#2f8fe0', 12, 1.8, 'a glow of', ', blurred 30'),
  ('diamonds', 'diamond, 430 by 620', 1.5, ['#d8322a', '#f08220', '#f5c51c', '#f08220', '#d8322a', '#c23178', '#7c3b9c', '#c23178'], '#f5c51c', 4, 1.2, 'echoes of', ''),
  ('spades', 'spade, 250 big', 0.75, ['#1d8a4e', '#3db59c', '#e8a6a0', '#e84f80', '#9aa83c', '#2d9b5a'], '#e84f80', 3, 1.2, 'echoes of', ''),
  ('hearts', 'heart, 250 big', 1.75, ['#8e1b2d', '#3a0a12', '#8e1b2d', '#e8506a', '#f6c0a8', '#f08a3c', '#f6b49a', '#f6b49a', '#ef6f8e'], '#8e1b2d', 4, 1.2, 'echoes of', ''),
]
RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
T = sum(s[2] for s in SUITS)
a('-- A deck flicking through its suits. One pulse of colour comes out of each pip and travels to the edge,')
a('-- while the ranks flick past. The picture is drawn at 10 frames a second, like the printed loop it copies.')
a(f'Let there be a flat video called suits, 960 by 1280, on #ffffff, {T:g} s long, fps 30, drawn at 10 fps.')
t = 0.0
for name, shape, dur, ramp, rank_col, reach, curve, kind, extra in SUITS:
    n = len(ramp)
    a(f'\n-- {name}: {dur:g} s, one pulse, the ranks flicking past')
    card = f'{name}-card'
    a(f'make a card called {card} from cardstock, 840 by 1200, corners 30, at the perfect centre.')
    a(f'draw a {shape.split(",")[0]} called {name}-pip,{shape.split(",",1)[1]}, at the centre of the {card}, 40 up.')
    a(f'fill the {card} with {kind} the {name}-pip{extra}, in {", ".join(ramp)}, reach {reach:g}, {int(reach * 2)} steps, grainy 0.8, depth 0, curve {curve:g}, {1.5 if n > 10 else 0.6:g} behind, softened 10, flowing out every {dur:g} s.')
    a(f'grain the {card}, 0.5.')
    if t > 0: a(f'fade in the {card} at {t:g} s, over 0 s.')
    if t + dur < T: a(f'fade out the {card} at {t + dur:g} s, over 0 s.')
    k_n = round(dur / 0.1)
    for k in range(k_n):
        r = RANKS[k % 13]; t0 = t + k * dur / k_n; t1 = t + (k + 1) * dur / k_n
        for corner, pos, turn in (('tl', f'at the top left of the {card}, 34 in', ''), ('br', f'at the bottom right of the {card}, 34 in', ', turned 180')):
            e = f'{name}-{corner}-{k}'
            a(f'make a sticker called {e} from ink, 110 by 180, {pos}.')
            if turn:
                a(f'write "{r}" called {e}-r in Jost 600, at 55 106, size 80, turned 180.')
                a(f'draw a {shape.split(",")[0]} called {e}-p, 28 big, at 55 44.'); a(f'turn the {e}-p 180, in place.')
            else:
                a(f'write "{r}" called {e}-r in Jost 600, at 55 74, size 80.')
                a(f'draw a {shape.split(",")[0]} called {e}-p, 28 big, at 55 136.')
            a(f'enamel the {e}-r and the {e}-p in {rank_col}.')
            if t0 > 0: a(f'fade in the {e} at {t0:g} s, over 0 s.')
            if t1 < T - 1e-6: a(f'fade out the {e} at {t1:g} s, over 0 s.')
    t += dur
open('suits.gt', 'w').write('\n'.join(L) + '\n')
