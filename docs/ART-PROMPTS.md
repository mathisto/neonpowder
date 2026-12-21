<!-- vale Deliverator.Headings = NO -->
# Art prompts for Neon Powder
<!-- vale Deliverator.Headings = YES -->

Prompts for an image model (written for Google Gemini) for the art the game could use. Each block is
self-contained; paste it as is. Save results under `game/public/art/<kind>/` (boards, lodges, portraits,
key art) and add each file to `docs/ASSETS.md` with the model, the date and the prompt, so the license is on
record. Generated art must not copy a real brand, logo or artist's signature style.

The palette every prompt names: ink `#0a0614`, deep violet `#150c26`, neon magenta `#ff2bd1`, cyan
`#22f3ff`, acid green `#d7ff3a`, hot coral `#ff4d6d`, amber `#ffb347`.

## Board top sheets

The board is 1.56 m by 0.27 m, so ask for a tall image (about 1:5.8, for example 512 by 2970 px; crop to
it if the model only offers 9:16). The nose is at the top. Ask for no text: image models misspell it.

```text
A snowboard top-sheet graphic, flat 2D artwork filling a tall narrow vertical canvas edge to edge (1:5.8),
nose at the top. Night-park theme: bold neon shapes on a near-black ink background (#0a0614), neon magenta
#ff2bd1, cyan #22f3ff and acid green #d7ff3a. Symmetric about the vertical center line, large simple shapes
that read from a distance, crisp vector edges, no gradients wider than a third of the board. No text, no
letters, no logos, no signatures, no watermark, no photographic texture, no board outline or background
scene: only the graphic itself.
```

Variants: append one line to the block above.

- "Motif: chevrons stacked down the board like runway lights."
- "Motif: a lightning-bolt crack running nose to tail with sparks."
- "Motif: aurora ribbons flowing nose to tail over a starfield."
- "Motif: a pixel-art mountain range at the tail and a crescent moon at the nose."
- "Motif: an abstract snowflake built from neon tubes, repeated three times."
- "Motif: tiger stripes in magenta and cyan."
- "Motif: a topographic contour map of a mountain in thin cyan lines."
- "Motif: halftone dots fading from magenta at the nose to cyan at the tail."

## Lodge signs

```text
A wooden ski-lodge sign seen straight on, flat lighting, isolated on a plain black background. Rough pine
board, carved edges, a small string of warm bulbs along the top, and one simple neon-tube pictogram in the
middle (choose one: a mug with steam, a pair of crossed skis, a snowflake, a campfire). No text, no letters,
no logo. Palette: warm amber light #ffb347 against neon magenta #ff2bd1 tubing.
```

## Quest-giver portraits

Square, 512 by 512, one per lodge regular. Change the person line each time.

```text
A stylized character portrait, chest up, three-quarter view, for a snowboarding video game. Person: a gruff
lift operator in his sixties with a frost-white beard and a battered orange beanie. Chunky low-poly shading,
bold rim light in neon magenta #ff2bd1 from one side and cyan #22f3ff from the other, near-black violet
background #150c26. Friendly, expressive face. No text, no logos, not a real person or an existing
character.
```

People to try: a teenage park rat with a cast on one arm; a member of the ski patrol with a radio and a first-aid
cross on the jacket; a cook in an apron holding a mug of cocoa; a retired racer in a vintage one-piece suit;
a mysterious rider in a mirrored visor.

## Key art for the loading screen

```text
Key art for a night-time arcade snowboarding game, wide 16:9. A snowboarder mid-air over a floodlit kicker,
silhouetted against a green and violet aurora, neon cyan rails and magenta coping glowing below, snow spray
lit from beneath, pine trees with strings of colored bulbs. Painterly but crisp, strong diagonal
composition, the rider small enough that the sky dominates. No text, no logos, no real brands on the gear.
```
