# Typography: free fonts for every piece of text in Neon Powder

Status: adopted 2026-12-21 (the primary pairing). What shipping changed from this note: the shipped files were
checked with fontTools (every symbol present, Barlow keeps `tnum`); the fallback overrides were recomputed from
the shipped Barlow 600 (size-adjust 99.5%, ascent 100.5%, descent 20.1%); and the wordmark kept more of its size,
clamp(38px, 8vw, 92px), because Sedgwick's rendered capitals measure about 0.8 em against the 0.95 em its OS/2
table declares. The trick-card slot on phones moved down to 138 px so the card clears the speed line.
Date: 2026-12-21.

We need to replace Black Crush, a personal-use demo that the public build strips, so that the public site
gets a graffiti display face, and we want the rest of the game's text on purpose-chosen faces too. Every font
below is under the SIL Open Font License 1.1 or Apache 2.0, both of which allow commercial use, embedding on a
public site, self-hosting, subsetting and committing the files to a public repository with their license text.

**Recommendation in brief.** Sedgwick Ave Display sets the graffiti text (the wordmark, trick names, "Perfect!",
"Bail", "Paused", "Run over" and the results score), and Barlow sets everything else, HUD numbers included, using
its tabular figures. The alternate pairing is Rubik Wet Paint with Atkinson Hyperlegible Next. The fonts are four
WOFF2 files, about 104 KB in all, served from `game/public/fonts/` with their `OFL.txt` files beside them.

## What the game sets today

Sizes are CSS pixels on a desktop layout; "800" is the weight. The body stack is `ui-sans-serif, "Inter",
"Segoe UI", system-ui, sans-serif`, so on Windows the UI text is Segoe UI (Inter only if installed locally). The
display stack is `"Black Crush", "Arial Black", "Segoe UI Black", Impact, sans-serif`; Black Crush's
`unicode-range` skips U+0030-0039, so every digit in display text already comes from Arial Black. Public build:
Arial Black for all display text.

| Role | Where (file, selector) | Font now | Size, weight | Job and sample | Read mid-action? |
|---|---|---|---|---|---|
| Wordmark | `index.html` `.wordmark` | display | clamp(40px, 8vw, 96px), 400, +0.02em | "Neon Powder" on the boot screen, magenta and cyan split shadow | No |
| Boot phase line | `index.html` `.phase`; strings in `main.js` | display | 18px, 400, +0.04em, tabular | "creating device", "compiling pipelines", first letter capitalized | No |
| No-WebGPU notice | `index.html` `#nogpu` | body | 13px, 500 bold line | error text, two lines | No |
| Controls hint | `index.html` `#hint`; `hud.js` `KEYS_HINT`, `PAD_HINT*` | body | 12px, 400, 60% opacity | "A/D carve · W tuck · ..." two lines | At the start |
| Score | `.hud-score-value`, `hud.js` | body | 32px, 800 | "12,345" (`toLocaleString`) | Yes, corner |
| Style rank | `.hud-rank-name`, `.hud-rank-mult` | body | 20px 800; 15px 700 | "Blizzard" in magenta (lime at the top two ranks), "×2.5" in cyan | Yes |
| Speed | `.hud-speed` | body | 18px, 800, cyan | "54 km/h", redrawn up to 10 times a second | Yes |
| Run timer | `.hud-timer` | body | 24px, 800 | "1:05", "Time", red under 10 s | Yes |
| Trick log | `.hud-log`, `.hud-log-pts` | body | 14px 700 (12px under 760 px); points 800 | "BS 540 Indy" with "+1,250"; "Bail: ..." with "−300" (U+2212) | Yes, corner |
| Air readout | `.hud-air-value`, `.hud-air-sub` | body | clamp(48px, 7vw, 84px) 800; 16px 700 | "0.33" changing every frame; "540° · 1.0 flip"; "3 / 8", "gates · ×2" | Yes, top center |
| Trick card name | `.hud-card-name` | display | clamp(26px, 3.6vw, 42px), 400, +0.01em; bail clamp(36px, 5.2vw, 60px) | "BS Double Cork 1080 Indy", "Chain +4,200", "Bail" | Yes, on landing |
| Trick card lines | `.hud-card-points`, `-stats`, `-records` | body | 20px 800; 15px 600; 15px 700 | "+1,250 · Clean · 3 tricks", "New record: hang time" | Yes |
| Open chain | `.hud-chain-moves`, `.hud-chain-total` | body | 15px 700; 24px 800 | "BS 360 + Nollie", "2,400 × 3" | Yes |
| Perfect pop | `.hud-perfect` | display | 34px, 400, lime | "Perfect!" scaling in for 0.9 s | Yes |
| Records panel | `.hud-records`, `-title`, `.hud-rec-value` | body | 14px 600; title 800; values 700 | "Hang time 1.42 s", "Rotation 540°", "–" (en dash) when empty | Glanced |
| Track and pad notes | `.hud-track`, `.hud-pad` | body | 14px, 700 | music title; "Xbox Wireless Controller connected" | Glanced |
| Fight panel | `.hud-fight`, `-name`, `-weapon` | body | 14px 700; names 800 | "You", "Ski pole · 3", rider names | Yes, in a fight |
| Coach tip | `.hud-tip`, `coach.js` | body | 16px, 700 | one line above the jump bar, 6 s | Yes |
| Pause menu | `.pm`, `pauseMenu.js` | body; title display | 15px; buttons 700; title 40px 400 | "Paused", tabs, rows, sliders with `.pm-out` values (tabular), status 14px, pad hint 13px | No |
| Music box | `.yt-now` | body | 13px, 700 | "Now playing ..." | No |
| Run results | `.pr-*`, `results.js` | title and score display; rest body | "Run over" 40px; score 56px tabular; stats 15px | "48,210", "2nd of 5 1-minute runs", "Top speed 71 km/h", best-runs list; the `h2` falls back to the browser's 1.5em bold | No |
| Dev overlay | `overlay.js` `#ov` | `ui-monospace` stack | 9-11px, caps labels +0.22em | developer settings panel | No |

Three facts from the inventory shape the choice. The display face must have real digits: trick names carry
"1080", the bank card says "Chain +4,200", and the results score is display text. The HUD numbers that change
while riding (score, airtime, speed, timer, log points) are all in the body face, and `.hud` already sets
`font-variant-numeric: tabular-nums`, which only works if the body face has a `tnum` feature or equal-width
digits. Segoe UI does; Arial Black, the public display fallback, has proportional digits. The HUD and menus also
use four characters outside ASCII: × (U+00D7), the en dash (U+2013), the degree sign (U+00B0) and the minus sign
(U+2212), plus the middle dot (U+00B7) as a separator. The em dash (U+2014) appears only as the empty value in
the developer overlay, which uses the system monospace stack, but we checked every candidate for it anyway.

## The license bar

- **Allowed:** OFL 1.1 and Apache 2.0. The OFL FAQ calls `@font-face` delivery a form of distribution the license
  explicitly allows (FAQ 2.1), allows bundling with software that is sold (1.4), and requires the copyright
  notices and license to travel with the font (1.7, 1.10, 3.1).
- **Reserved Font Names matter here.** The FAQ treats subsetting a webfont as modification (2.6) and converting
  formats the same way (2.2), and a modified font may not keep a Reserved Font Name. Knewave, Monoton, Faster
  One, Racing Sans One and Saira Condensed carry RFNs in the copies Google Fonts ships, and the Google Fonts
  `OFL.txt` for Mona Sans reserves "Mona" while the Mona Sans README says nothing about it. We leave all of them
  out of the recommendation: our build subsets fonts to WOFF2, which would force a rename.
- **Rejected terms:** personal-use, demo, donationware and web-only licenses. Black Crush stays excluded.
- **One doubt.** Permanent Marker is distributed by Google Fonts under Apache 2.0, but the copyright string in its
  Google Fonts metadata reads "All rights reserved", and there is no public source to check its glyphs against. We
  list it and do not recommend it.

## Candidates

Coverage was checked against each font's published sources (the `.glyphs` or UFO files in the upstream
repository) for the glyph names `multiply`, `degree`, `endash`, `emdash`, `minus` and `periodcentered`, and for a
`tnum` feature or tabular `.tf` digits. "Proportional" means the default digits have different widths and no
`tnum` exists, so a changing number in that face shifts sideways. WOFF2 sizes are the Latin subset Google Fonts
serves (Basic Latin, Latin-1 and General Punctuation, about 220 code points), read from the response headers on
2026-12-21; a subset cut to the game's own characters would be smaller.

### Graffiti display: wordmark, trick names, "Paused", the results score

| Font | License | Designer | Digits | Coverage | Latin WOFF2 | Look |
|---|---|---|---|---|---|---|
| **Sedgwick Ave Display** | [OFL 1.1](https://github.com/google/fonts/blob/main/ofl/sedgwickavedisplay/OFL.txt), no RFN | Pedro Vergani, Kevin Burke ([repo](https://github.com/googlefonts/sedgwickave)) | All ten, proportional, no `tnum` | Latin-1, Latin Extended, Vietnamese; ×, en and em dash, °, minus present | 34.6 KB | A chunky marker handstyle drawn for the Google Doodle on hip hop's 44th anniversary, with tall caps and a hand-wobbled baseline |
| Rubik Wet Paint | [OFL 1.1](https://github.com/google/fonts/blob/main/ofl/rubikwetpaint/OFL.txt), no RFN | NaN, Luke Prowse ([repo](https://github.com/NaN-xyz/Rubik-Filtered)) | All ten, `tnum` and `.tf` digits | Latin-1, Latin Extended, Cyrillic, Hebrew; all five symbols present | 76.3 KB | Rubik's heavy rounded sans with paint running off the bottom of every stroke |
| Rubik Spray Paint | [OFL 1.1](https://github.com/google/fonts/blob/main/ofl/rubikspraypaint/OFL.txt), no RFN | NaN, Luke Prowse | All ten, `tnum` | Same as Wet Paint | 120.3 KB | Rubik with speckled, overspray edges, as if stenciled with a can |
| Lacquer | [OFL 1.1](https://github.com/google/fonts/blob/main/ofl/lacquer/OFL.txt), no RFN | Niki Polyocan, Eli Block ([repo](https://github.com/Lacquer-Font/Lacquer)) | All ten, proportional | Latin only; all five symbols present | 75.5 KB | Loose, scratchy hand-painted letters, closer to a sign scrawled on a garage door |
| Permanent Marker | [Apache 2.0](https://github.com/google/fonts/blob/main/apache/permanentmarker/LICENSE.txt) | Font Diner | Present; widths not checked | Latin only; symbols not checked (no public source) | 29.6 KB | Felt-tip marker lettering, upright and even |
| Knewave (excluded, RFN) | [OFL 1.1](https://github.com/google/fonts/blob/main/ofl/knewave/OFL.txt), RFN "Knewave" | Tyler Finck | Not checked | Latin, Latin Extended | 17.4 KB | A fat brush script, the nearest in weight to Black Crush |

Two neon-tube faces are worth knowing about for a later accent, though neither looks like graffiti:
[Tilt Neon](https://github.com/googlefonts/Tilt-Fonts) (OFL, no RFN, Andy Clymer, 19.8 KB, single-stroke tube
letters with rotation axes, proportional digits, all five symbols present) and Monoton (OFL with RFN "Monoton",
Vernon Adams, 16.5 KB, triple-line tube capitals). Bungee (OFL, David Jonathan Ross) is a vertical-signage face
with proportional digits; Bangers (OFL, Vernon Adams) reads as comic-book lettering.

### UI and body: menus, the trick log, labels, tips

| Font | License | Designer | Digits | Coverage | Latin WOFF2 | Look |
|---|---|---|---|---|---|---|
| **Barlow** | [OFL 1.1](https://github.com/google/fonts/blob/main/ofl/barlow/OFL.txt), no RFN | Jeremy Tribby ([repo](https://github.com/jpt/barlow)) | `tnum` with `.tf` digits, `zero` | Latin-1, Latin Extended, Vietnamese; all five symbols present | 22.8 KB (600), 23.0 KB (800) per static weight | A slightly rounded, low-contrast grotesk modeled on California license plates and highway signs; the family also has Semi Condensed and Condensed widths |
| Inter | [OFL 1.1](https://github.com/google/fonts/blob/main/ofl/inter/OFL.txt), no RFN | Rasmus Andersson ([site](https://rsms.me/inter/)) | `tnum`, slashed `zero`, `case` (documented) | Latin, Cyrillic, Greek, Vietnamese | 48.4 KB for the whole 400-900 variable range | A neutral screen grotesque with an optical-size axis |
| Atkinson Hyperlegible Next | [OFL 1.1](https://github.com/google/fonts/blob/main/ofl/atkinsonhyperlegiblenext/OFL.txt), no RFN | Braille Institute, Applied Design Works and others ([repo](https://github.com/googlefonts/atkinson-hyperlegible-next)) | `tnum` with `.tf` digits | Latin-1, Latin Extended; all five symbols present | 34.0 KB for the 200-800 variable range | Drawn for low-vision readers: letters that are easy to confuse (I l 1, O 0) get exaggerated differences |
| Saira | [OFL 1.1](https://github.com/google/fonts/blob/main/ofl/saira/OFL.txt), no RFN (Saira Condensed, a separate static family, reserves "Saira") | Omnibus-Type ([repo](https://github.com/Omnibus-Type/Saira)) | `tnum`, `onum`, `case` | Latin-1, Latin Extended, Vietnamese; all five symbols present | 13.7 KB (static 700); 98.9 KB for the full width and weight variable | A squared techno sans with a width axis from 50 to 125 |
| Chakra Petch | [OFL 1.1](https://github.com/google/fonts/blob/main/ofl/chakrapetch/OFL.txt), RFN none | Cadson Demak | Proportional; `tnum` absent | Latin, Latin Extended, Thai, Vietnamese; all five symbols present | 9.9 KB per weight | Square letters with clipped corners, a sci-fi HUD look |

### HUD numbers: score, airtime, speed, timer, points

| Font | License | Tabular digits | Notes | Latin WOFF2 |
|---|---|---|---|---|
| **Barlow** (same files as the UI face) | OFL, no RFN | `tnum` | One family for words and numbers keeps the HUD at three files | 0 KB extra |
| Inter | OFL, no RFN | `tnum`, slashed zero | The documented, well-tested choice; more neutral in tone | 48.4 KB |
| Atkinson Hyperlegible Next | OFL, no RFN | `tnum` | Distinct 1, 7 and 0 at a glance | 34.0 KB |
| Oxanium | [OFL 1.1](https://github.com/google/fonts/blob/main/ofl/oxanium/OFL.txt), no RFN, Severin Meyer ([repo](https://github.com/sevmeyer/oxanium)) | Tabular by default (every digit 578 units in the ExtraBold source; `pnum` swaps in narrow 1, 4 and 7) | Its README pitches it for "video game scoreboards"; it is a square face, which the glance research below counts against | 14.0 KB for 200-800 |
| JetBrains Mono | [OFL 1.1](https://github.com/google/fonts/blob/main/ofl/jetbrainsmono/OFL.txt), no RFN | Monospaced throughout | Reads as a code editor; symbols not checked | 21.2 KB (800) |

## How to style it: what the sources say

### Game and glance-reading practice

- **Text read in a glance favors open letter shapes.** In MIT AgeLab and Monotype's driving-simulator study
  (Reimer et al., Ergonomics, 2014), a humanist face (Frutiger) cut men's total glance time on menu tasks by
  10.6% compared with a square grotesque (Eurostile). A newer simulator study at UCF's Readability Consortium
  measured about 60% more reading errors and 9.1% more time looking at the screen with Eurostile than with Neue
  Frutiger. The HUD is read the same way, in glances from the corner of the eye at speed, so we keep square
  faces (Oxanium, Chakra Petch, Saira) off the HUD numbers and labels.
- **Minimum sizes.** Xbox Accessibility Guideline 101 asks for at least 18 px of body height (lowest descender to
  highest ascender) at 1080p on PC, 26 px on console, and text that scales to 200% without loss. For Barlow,
  18 px of body height is about a 19-20 px font size. Our trick log, records panel, fight panel and notes sit at
  14 px today, about 13 px of body height.
- **Decorative faces get a plain option.** The same guideline asks for at least one sans serif option and a
  non-stylized alternative wherever stylized fonts are used, plus sentence case for lines of text (one- and
  two-word labels are exempt). This supports keeping the graffiti face to short display moments and keeping every
  line a player must parse in the UI face.
- **Outlines and shadows over busy scenes.** XAG 101 points to an outline on in-world text as the way to stay
  readable over any background; our `.hud` drop shadow (`0 2px 3px` plus a 12 px soft shadow in ink) does that
  job on bright snow, and it should stay.
- **Numbers that do not jitter.** MDN defines `tabular-nums` as figures of equal width so values align; it does
  nothing in a face without `tnum` or equal-width digits, which is why Chakra Petch, Bungee, Lacquer and Sedgwick
  Ave are unsuitable for numbers that change while riding.
- **SSX and neon.** We found no primary source on SSX Tricky's UI type, so we do not borrow from it directly. The
  direction comes from our own palette rule in `docs/GAMEPLAY.md` (magenta names, cyan counts, lime marks the
  exceptional, red is a bail): graffiti lettering for the names a rider earns, a sign-like grotesk for the
  counting, and the neon glow reserved for the wordmark and the landed-trick name.

### Web practice

- **WOFF2 only.** web.dev's font guide recommends serving WOFF2 alone; its Brotli compression is about 30% better
  than WOFF, and every browser that runs WebGPU reads it.
- **Self-host and inline the `@font-face` rules.** web.dev recommends declaring fonts in an inline `<style>` in
  the document head so the browser discovers them early, which `index.html` already does.
- **Preload sparingly.** Preload bypasses `unicode-range` and competes with other requests, so web.dev reserves it
  for the most important fonts. For us that is the display face on the boot screen and Barlow 800 for the
  first HUD frame.
- **`font-display`.** `swap` paints fallback text at once and swaps when the font arrives; `optional` avoids the
  swap but may skip the font. web.dev suggests `swap` for branding and distinctive text. The boot screen spends
  seconds compiling GPU pipelines, so the fonts arrive long before the HUD appears and `swap` costs nothing
  visible.
- **Subset with `unicode-range`.** The browser downloads a face only when the page uses a character in its range;
  Google Fonts subsets by default and self-hosting easily loses that (web.dev). We ship one Latin subset per file.
- **Fallbacks that match metrics.** `size-adjust`, `ascent-override`, `descent-override` and `line-gap-override`
  on a `local()` fallback make the system font occupy the same space as the web font, so nothing moves on swap
  (MDN; Chrome's "Improved font fallbacks"). `size-adjust` has been Baseline widely available since
  September 2023. Chrome's formula: `size-adjust` is the web font's average character width over the fallback's;
  each override is the web font's metric over (units per em times `size-adjust`).

## Recommendation

### Primary: Sedgwick Ave Display with Barlow

- **Display: Sedgwick Ave Display 400.** It is the only graffiti handstyle in the list with no RFN, full
  Latin-1, real digits and a small file. Its own description says it is "intended for larger size usage", which
  matches how we use the display face. It has no `tnum`, which is fine: no display text changes while being read.
- **UI and numbers: Barlow 600, 700 and 800 with `tabular-nums`.** Its highway-sign origin suits a mountain
  with lift pylons and slalom gates, it is a rounded grotesk rather than a square face, its tabular digits are in
  the source, and three static weights cost about 69 KB.

### Alternate: Rubik Wet Paint with Atkinson Hyperlegible Next

Rubik Wet Paint has a cleaner, more legible skeleton than Sedgwick (it is Rubik underneath) and tabular digits,
at twice the file size and with a cartoonier drip. Atkinson Hyperlegible Next puts legibility first and covers
200-800 in one 34 KB variable file. Inter is a drop-in replacement for Atkinson if we want a more neutral voice.

### Type scale

Sedgwick Ave Display's caps are 0.95 em tall against Arial's 0.72 em (Capsize metrics), so at the same
`font-size` it sets much larger caps than the current fallback. The display sizes below are scaled down by about
0.85 to keep the current footprint; confirm them in a rendered check at 1280 px and 390 px.

| Role | Face | Size | Weight | Tracking | Case |
|---|---|---|---|---|---|
| Wordmark | Sedgwick | clamp(34px, 7vw, 82px), line-height 1.05 | 400 | +0.02em | As written, "Neon Powder" |
| Trick card name | Sedgwick | clamp(24px, 3.1vw, 36px), line-height 1.15 (its descenders are 0.31 em) | 400 | +0.01em | As built by the trick namer |
| Bail | Sedgwick | clamp(32px, 4.4vw, 52px) | 400 | +0.01em | "Bail" |
| "Perfect!" | Sedgwick | 30px | 400 | +0.02em | As written |
| "Paused", "Run over" | Sedgwick | 36px | 400 | +0.01em | Sentence case |
| Results score | Sedgwick | 48px; drop `tabular-nums` (no effect in this face) | 400 | 0 | Digits |
| Boot phase line | Barlow (moved off the display face) | 16px | 600 | +0.04em | Sentence case |
| HUD score | Barlow, tabular | 32px | 800 | 0 | Digits |
| Airtime readout | Barlow, tabular | clamp(48px, 7vw, 84px) | 800 | -0.01em | Digits |
| Timer | Barlow, tabular | 24px | 800 | 0 | Digits |
| Speed, rank multiplier | Barlow, tabular | 18px; 16px | 800; 700 | 0 | "54 km/h", "×2.5" |
| Rank name | Barlow | 20px | 800 | +0.01em | Title word |
| Card points, chain total | Barlow, tabular | 20px; 24px | 800 | 0 | Sentence case |
| Card stats, chain moves, records, log, fight panel, notes | Barlow, tabular | 16px (up from 14-15px) | 600-700; values 800 | 0 | Sentence case |
| Coach tip | Barlow | 18px | 700 | 0 | Sentence case |
| Menus, buttons, results stats | Barlow, tabular in values | 16px; buttons 700 | 600 | 0 | Sentence case |
| Hints, status lines | Barlow | 14px | 600 | +0.01em | Sentence case |
| Dev overlay | unchanged `ui-monospace` stack | 11px | 400 | as is | as is |

The 16 px floor is a step toward XAG 101's 18 px body height, which needs about 20 px in Barlow. The full target
is better met by a "Text size" slider in the pause menu (100% to 200%) than by a fixed size, because the 300 px
trick log would wrap most names at 20 px. The narrow-screen rules that drop the log to 12 px should go to 14 px.

### The neon split on the wordmark

Today the split is fixed at 3 px either side with a 28 px glow, tuned for Black Crush at up to 96 px. In ems it
tracks the clamped size instead, so the split stays the same proportion on a phone:

```css
.wordmark {
    text-shadow: -0.035em 0 0 var(--neon), 0.035em 0 0 var(--accent), 0 0 0.3em rgba(255, 43, 209, 0.45);
}
```

Sedgwick's strokes are thinner than Black Crush's, so 0.035em (about 2.9 px at 82 px) leaves the frost-white
core visible between the two colored edges; go no higher than 0.045em. The treatment stays on the wordmark
alone, as the CSS comment calls it "the one authored moment". The trick card keeps its dark drop shadow and soft
magenta glow, and no other display text gets the split.

### CSS to add

The fallback numbers come from Capsize's published metrics for Barlow and Arial Regular (Capsize has no Arial
Bold entry) through Chrome's formula; rerun them with Fontaine or Capsize against the files we ship before
trusting them. The display face skips a metric-matched fallback: its text sits in fixed, centered slots and
is preloaded, so a swap moves nothing around it.

```css
@font-face {
    font-family: "Sedgwick Ave Display";
    src: url("/fonts/sedgwick-ave-display/sedgwick-ave-display-latin-400.woff2") format("woff2");
    font-weight: 400;
    font-style: normal;
    font-display: swap;
    unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F,
        U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
@font-face {
    font-family: "Barlow";
    src: url("/fonts/barlow/barlow-latin-600.woff2") format("woff2");
    font-weight: 600;
    font-style: normal;
    font-display: swap;
    unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F,
        U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
/* The same block twice more for 700 and 800. */
@font-face {
    font-family: "Barlow Fallback";
    src: local("Arial");
    size-adjust: 100.5%;
    ascent-override: 99.5%;
    descent-override: 19.9%;
    line-gap-override: 0%;
}

:root {
    --display: "Sedgwick Ave Display", "Arial Black", "Segoe UI Black", Impact, sans-serif;
    --ui: "Barlow", "Barlow Fallback", "Segoe UI", system-ui, sans-serif;
}
html, body { font-family: var(--ui); font-weight: 600; }
.phase { font-family: var(--ui); }
/* Sedgwick has one weight: never let the browser fake a bold or an italic. */
.wordmark, .hud-card-name, .hud-perfect, .pm-head h1, .pr-score { font-synthesis: none; }
```

In the head, the Black Crush preload becomes two preloads:

```html
<link rel="preload" href="/fonts/sedgwick-ave-display/sedgwick-ave-display-latin-400.woff2" as="font" type="font/woff2" crossorigin />
<link rel="preload" href="/fonts/barlow/barlow-latin-800.woff2" as="font" type="font/woff2" crossorigin />
```

The `unicode-range` on the Black Crush rule that skipped digits goes away with the rule. `loading.js` can also
await `document.fonts.load("800 32px Barlow")` during a boot phase so that the first HUD frame never shows the
fallback.

### Self-hosting and license files

```
game/public/fonts/
  sedgwick-ave-display/
    sedgwick-ave-display-latin-400.woff2
    OFL.txt          copied unchanged from google/fonts ofl/sedgwickavedisplay/
    SOURCE.md        upstream URL, version, commit, the subset command, and the date
  barlow/
    barlow-latin-600.woff2, barlow-latin-700.woff2, barlow-latin-800.woff2
    OFL.txt
    SOURCE.md
```

- **Where the files come from.** Either Fontsource's npm packages (`@fontsource/sedgwick-ave-display`,
  `@fontsource/barlow`, both listed as OFL-1.1 by the Fontsource API, versions v23 and v13), which ship these
  exact Latin WOFF2 subsets, or our own subset from the TTFs in `google/fonts` with fontTools
  (`pyftsubset --flavor=woff2 --unicodes=...`). Our own subset can be cut to the characters the game uses and
  is repeatable from `SOURCE.md`.
- **License obligations.** Subsetting makes a Modified Version under OFL FAQ 2.6; with no Reserved Font Name on
  either family we may keep the names. The copyright and license must travel with the files (FAQ 1.7, 1.10, 3.1),
  which `OFL.txt` in each folder does, and FAQ 1.8 asks hosts to make the full package available, which
  `SOURCE.md` does by linking the upstream repository. Vite copies `public/` into the build unchanged, so the
  license files reach `publish/dist/fonts/` and the public mirror without extra steps.
- **Credits.** The README's Black Crush paragraph becomes a short font credit for both families, and
  `docs/GAMEPLAY.md`'s "Name, type and palette" section names the new faces.
- **`.gitignore`** ignores only `game/public/fonts/black-crush.ttf`, so the new folders commit normally. Keep that
  line as a guard while the demo file still sits on disk.

### What changes in `publish/build.mjs`

Today the script deletes `black-crush.ttf`, removes its `@font-face` and preload with regexes that throw if
either is missing, and then fails on any `.ttf`, `.otf`, `.woff` or `.woff2` left in the output. Once
`index.html` no longer mentions Black Crush, both regex steps would throw, and the leak check would reject the
new fonts. The script should instead:

1. Drop the delete and the two regex replacements.
2. Keep a hard guard: fail if any file in `publish/dist` is named `black-crush.*` or any HTML, CSS or JS file
   contains `black-crush` or `Black Crush`.
3. Replace the blanket font ban with an allowlist: every font file must be a `.woff2` under
   `fonts/<family>/`, that folder must also hold an `OFL.txt` (or `LICENSE.txt` for an Apache font), and every
   `.woff2` must be referenced from `index.html`. Anything else fails the build.
4. Keep the closing message honest: "publish/dist ready, fonts: Sedgwick Ave Display, Barlow (OFL)".

## What we adopted, what we rejected and why

- **Adopted Sedgwick Ave Display** for the graffiti role: OFL with no RFN, graffiti handstyle by design, full
  Latin-1, real digits, 35 KB. ([repo](https://github.com/googlefonts/sedgwickave),
  [license](https://github.com/google/fonts/blob/main/ofl/sedgwickavedisplay/OFL.txt))
- **Adopted Barlow** for UI and numbers: `tnum` in the source, open rounded grotesk, sign-like tone, small static
  files. ([repo](https://github.com/jpt/barlow))
- **Kept as the alternate:** Rubik Wet Paint with Atkinson Hyperlegible Next, for a more legible display face and
  a legibility-first UI face.
- **Rejected Knewave, Monoton, Faster One, Racing Sans One, Saira Condensed and Mona Sans:** Reserved Font Names
  clash with subsetting to WOFF2 (OFL FAQ 2.2, 2.6), and Mona Sans's RFN is stated in one place and absent in
  another.
- **Rejected Permanent Marker for now:** an "All rights reserved" copyright string beside an Apache 2.0 license,
  and no public source to confirm its symbols.
- **Rejected Chakra Petch, Bungee, Lacquer and Tilt Neon for numbers:** proportional digits with no `tnum`.
- **Rejected square faces (Oxanium, Chakra Petch, Saira) for the HUD:** the AgeLab and UCF simulator studies
  found square grotesques slower and more error-prone to read in a glance.
- **Rejected Google Fonts' hosted CSS:** the public site should not depend on a third party at startup, and the
  repository should hold the files it ships. web.dev notes self-hosting wins on speed mainly with a CDN and
  HTTP/2; marge's Caddy serves HTTP/2 but there is no CDN in front of it, so the gain here is fewer connections
  and four files from the page's own origin, which we have not measured.
- **Rejected a second numerals-only font:** Barlow's own tabular digits do the job without another file.

## Still to verify before shipping

- Open each shipped WOFF2 with fontTools and confirm the cmap holds U+00B0, U+00B7, U+00D7, U+2013, U+2014 and
  U+2212, and that Barlow's GSUB has `tnum`. Our checks read the upstream sources, not the binaries Google serves.
- Recompute the fallback overrides from the shipped files with Fontaine or Capsize.
- A rendered check at 1280 px and 390 px of the boot screen, a landed trick with a long name ("Switch BS Double
  Cork 1080 Indy"), a bail, the pause menu and the results screen, comparing before and after screenshots.

## Sources

- SIL, [OFL FAQ](https://openfontlicense.org/ofl-faq/) (entries 1.4, 1.7, 1.8, 1.10, 2.1, 2.2, 2.6, 3.1).
- Google Fonts family metadata, [fonts.google.com/metadata/fonts](https://fonts.google.com/metadata/fonts), and
  the [google/fonts](https://github.com/google/fonts) repository (`OFL.txt`, `METADATA.pb`,
  `DESCRIPTION.en_us.html` per family), read 2026-12-21.
- Fontsource API, [api.fontsource.org/v1/fonts](https://api.fontsource.org/v1/fonts/barlow) (license, version,
  subsets).
- Upstream sources scanned for glyphs and `tnum`: [Barlow](https://github.com/jpt/barlow),
  [Saira](https://github.com/Omnibus-Type/Saira), [Sedgwick Ave](https://github.com/googlefonts/sedgwickave),
  [Rubik Filtered](https://github.com/NaN-xyz/Rubik-Filtered), [Lacquer](https://github.com/Lacquer-Font/Lacquer),
  [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next),
  [Chakra Petch](https://github.com/m4rc1e/Chakra-Petch), [Oxanium](https://github.com/sevmeyer/oxanium),
  [Big Shoulders](https://github.com/xotypeco/big_shoulders), [Bungee](https://github.com/djrrb/Bungee),
  [Tilt](https://github.com/googlefonts/Tilt-Fonts), [Bangers](https://github.com/googlefonts/bangers).
- Rasmus Andersson, [Inter](https://rsms.me/inter/) (features list). GitHub,
  [Mona Sans README](https://github.com/github/mona-sans).
- Capsize, [@capsizecss/metrics 4.5.0](https://github.com/seek-oss/capsize) (Barlow, Sedgwick Ave Display, Rubik
  Wet Paint, Atkinson Hyperlegible Next, Inter and Arial metrics).
- Microsoft, [Xbox Accessibility Guideline 101: text display](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/101).
- Reimer et al., [Assessing the impact of typeface design in a text-rich automotive user interface](https://dspace.mit.edu/handle/1721.1/96509),
  Ergonomics 57(11), 2014; MIT AgeLab, [glance-based legibility](https://agelab.mit.edu/transportation-and-livable-communities/projects/glance-based-legibility).
- UCF, [Typeface choice affects how quickly and accurately drivers read in-car screens](https://www.ucf.edu/news/typeface-choice-affects-how-quickly-accurately-drivers-read-in-car-screens/).
- web.dev, [Best practices for fonts](https://web.dev/articles/font-best-practices).
- Chrome for Developers, [Improved font fallbacks](https://developer.chrome.com/blog/font-fallbacks).
- MDN, [`size-adjust`](https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/size-adjust),
  [`font-variant-numeric`](https://developer.mozilla.org/en-US/docs/Web/CSS/font-variant-numeric),
  [`unicode-range`](https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/unicode-range),
  [`font-display`](https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/font-display),
  [`font-synthesis`](https://developer.mozilla.org/en-US/docs/Web/CSS/font-synthesis),
  [`FontFaceSet.load()`](https://developer.mozilla.org/en-US/docs/Web/API/FontFaceSet/load).
