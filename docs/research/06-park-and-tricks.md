# 06. Park features, tricks, scoring and records

Research note for Corduroy, 2026-12-20. Scope: terrain-park culture, trick vocabulary, how arcade snowboarding games turn them into systems, and what we should build first on an endless downhill.

Status key: **VERIFIED** means we read the page or a snippet that states it. **SNIPPET** means only a search-result excerpt was available, so treat the wording as indicative. **UNVERIFIED** means we could not confirm it. Where sources disagree, we say so.

Research limits. The FIS freestyle judging handbook (2024 and 2018 editions) returned HTTP 403 and 404 when fetched, so FIS criteria below come from search snippets only. No official Snow Park Technologies or NSAA dimension sheet was reachable. The ASTM terrain-jump standards (F3237, F3557) exist, but we did not get their numeric tables. Dimensions are therefore thin and we flag them.

---

## 1. Park features

### 1.1 Feature taxonomy

Sources: [Wikipedia, Terrain park](https://en.wikipedia.org/wiki/Terrain_park) (VERIFIED); [NBC Olympics snowboarding glossary](https://nbcolympics.com/post/220836) (VERIFIED).

| Family | Features | Notes |
|---|---|---|
| Jumps | Kicker (straight jump), table top, step-up, step-down, gap, hip, spine, channel gap | A table is a jump with a lip, a flat "table," and a downslope landing. Step-down means the landing is lower than takeoff. Step-up is the reverse. A gap replaces the table with open air. A hip has one landing perpendicular to takeoff. A spine has two landings, both perpendicular. |
| Jibs (ridden surfaces) | Rail, box, table top, wall ride, barrel, pole jam, mail box, park bench, picnic table, tap feature | Burton and NBC both call non-snow slopestyle surfaces "jibs." Wikipedia gives a fuller list (VERIFIED). |
| Vertical | Quarterpipe (single lip), halfpipe (two lips), superpipe | Quarterpipe: ride up one wall and land on the same lip. Halfpipe: a trough with vertical lips on both sides. Superpipe is a taller, wider halfpipe; we have no verified wall height (UNVERIFIED). |
| Structural | Cannon (rail or box angled up off a jump for extra airtime), channel gap, "tree" natural features | NBC glossary (VERIFIED). |

### 1.2 Rails and boxes

- Rails and boxes can be straight, sloped, curved, or **kinked**. A rainbow has a hump in the middle. A kink changes the angle of the slide surface at least once. The Wikipedia example is flat-down-flat (F-D-F) (VERIFIED, [Wikipedia](https://en.wikipedia.org/wiki/Terrain_park)).
- Burton says rails and boxes are often confused, and that a box has a wider plastic (UHMWPE) slide surface. Wikipedia says the same (VERIFIED).
- Table tops are "much wider" than boxes and are a common beginner feature (VERIFIED, Wikipedia).
- **Rail height.** A skatepark catalogue lists a grind rail at about 0.4 m (SNIPPET, [issuu skatepark catalogue](https://issuu.com/tiptiptap/docs/catalogue_skateparks_2022)). A UK skatepark document puts flat rails at 1–2 ft (SNIPPET, [Witney Town Council enclosure](https://democracy.witney-tc.gov.uk/documents/s7351/Enc.%204%20for%20Skate%20Park%20The%20Leys.pdf)). These are skate-park figures, not snow-park specifications, so we use them only as a starting range.
- **Rail length.** UNVERIFIED. We found no snow-park rail length standard.

### 1.3 Jump dimensions

- **Beginner size band.** A UCI action-sports guide gives a beginner range: jump box height 1.2–1.7 m, and deck length between takeoff and landing 2–4 m (SNIPPET, [UCI, What makes a great Action Sports Park](https://uci.org/bmx-freestyle/news/2019/what-makes-a-great-action-sports-park)). This is the best figure we found, but it is a summary and not the full guide.
- **Size range.** Wikipedia gives medium jumps at 3.0–9.1 m (10–30 ft) and large jumps at 9.1–27.4 m (30–90 ft), with some parks reaching over 30 m (VERIFIED, Wikipedia). Those figures are for the feature's length, not its height.
- **Kicker lip angle.** A kiteboarding guide gives 20–30° at the lip (SNIPPET, [Kitesurfing Mag](https://kitesurfingmag.com/how-to-building-kickers-boxes-and-rails/)). That is a water-jump source, so we treat it as a prior only. UNVERIFIED for snow.
- **Length-to-height rule.** The same kiteboarding source gives a 4:1 rule of thumb for water jumps. Not verified for snow.
- **Table length and landing slope.** UNVERIFIED.
- **Standards.** ASTM F3237 (jump features) and F3557 (measuring freestyle jump features) define takeoff, lip, deck, landing and runout, and the measurement method (SNIPPET, [ASTM F3557-22 sample](https://cdn.standards.iteh.ai/samples/114078/4eecaf12866f4017a66363453c1057f6/ASTM-F3557-22.pdf)). A new ASTM work item covers design guidance (VERIFIED, [ASTM WK95801](https://www.astm.org/membership-participation/technical-committees/workitems/workitem-wk95801)). The numeric limits were not in the excerpts.
- **Safety framing.** A Springer paper argues that jumps should be controlled by equivalent fall height, which is landing impact energy, rather than fixed dimensions alone (SNIPPET, [Springer s12283-015-0182-6](https://link.springer.com/10.1007/s12283-015-0182-6)). Useful as a design principle for us: a jump's difficulty should scale with its energy at landing.
- **Park sizing tiers.** Burton signs features XS to XL and says riders should start small at each new mountain (VERIFIED, [Burton terrain park guide](https://www.burton.com/blogs/the-burton-blog/terrain-park-guide-for-beginners)). Palisades Tahoe uses its own XS/S/M/L scheme (SNIPPET, [Palisades safety page](https://www.palisadestahoe.com/footer/safety/terrain-parks)).

### 1.4 Layout, spacing and sequencing

- A park line is a sequence of features in one lane. Riders choose features and call their drop-in (VERIFIED, [Burton](https://www.burton.com/blogs/the-burton-blog/terrain-park-guide-for-beginners)).
- Park Smart is the NSAA rule set: Start Small, Make a Plan, Always Look, Respect, Take it Easy (VERIFIED, Burton). Burton also says to do a scope run before hitting features, and to keep space from the rider ahead (VERIFIED).
- The park is designed in lanes, with an entrance and exit. Features are built to be ridden in order, and a rider should not have to skip a lane to reach the next feature.
- **Spacing between features.** UNVERIFIED. We found no published spacing rule. Our working assumption is that a rider needs room to check speed and set up, so a feature should not be the landing zone of the one before it. We will treat spacing as a tunable and not a constant.
- **Slopestyle and big-air layout.** Slopestyle courses use rails, boxes and jumps in one run with fixed order and scoring. Big-air uses a single large jump with a landing and run-out (VERIFIED in outline, [Olympics.com](https://olympics.com/en/news/slopestyle-halfpipe-and-big-air-whats-the-difference)). Specific course-design rules are UNVERIFIED.

---

## 2. Trick vocabulary

### 2.1 Stance and direction

Sources: [NBC Olympics glossary](https://nbcolympics.com/post/220836) (VERIFIED unless noted); [Burton glossary](https://www.burton.com/en-au/blogs/the-burton-blog/snowboarding-terms) (VERIFIED, quotes truncated).

- **Regular.** Left foot forward. **Goofy.** Right foot forward.
- **Switch (fakie).** Riding opposite your natural stance. Skate-derived (Burton).
- **Frontside / backside (rotation).** Frontside: the rider faces downhill after the first 90°. Backside: the rider faces uphill after the first 90°.
- **Frontside / backside (approach or wall).** Frontside is the toe-side edge of the board, and frontside air is air performed off the frontside wall (SNIPPET, [REI glossary](https://www.rei.com/learn/expert-advice/snowboarding-glossary.html)).
- **Blindside.** The rider cannot see takeoff or landing and must look over the shoulder.
- **Alley-oop.** A halfpipe spin of 180° or more toward uphill, against travel direction.
- **Cab (caballerial).** Begins switch, spins toward the rider's frontside, and lands regular or switch. Named after Steve Caballero (VERIFIED, Burton and NBC).
- **Air to fakie.** Lands switch without rotating (VERIFIED, NBC).
- **Revert.** Changing stance on flat ground. In contest scoring it lowers the score (VERIFIED, NBC). In THPS it is a combo-extending move, which is the opposite (see §3.2).

### 2.2 Spins

Source: [NBC glossary](https://nbcolympics.com/post/220836) (VERIFIED).

| Name | Rotation | Name | Rotation |
|---|---|---|---|
| 180 | half | 1080 | three full |
| 360 | one full | 1260 | three and a half |
| 540 | one and a half | 1440 | four full |
| 720 | two full | 1620 | four and a half |
| 900 | two and a half | 1800 | five full |

Later numbers used in the 2020s: 1980 (five and a half), 2160 (six), 2340 (six and a half). Ogiwara landed a 2340 at the 2025 X Games (VERIFIED, NBC).

Flat spin: a rotation where the rider never goes upside down (VERIFIED, NBC).

### 2.3 Flips, inverts and off-axis tricks

Sources: [NBC glossary](https://nbcolympics.com/post/220836) and [Burton glossary](https://www.burton.com/en-au/blogs/the-burton-blog/snowboarding-terms).

- **Invert.** Any move that takes the rider past horizontal, head below feet.
- **Frontflip, backflip.** Plain forward and backward flips. The Burton and NBC glossaries do not define these as entries (NOT FOUND). Standard usage: the rider rotates end over end. Treat as UNVERIFIED for exact wording.
- **Rodeo.** Sources disagree. Burton: "generally includes one complete flip and a rotation while in the air." NBC: "an invert where the rider flips backward while rotating." Both describe a flip with spin. We keep the family and note the disagreement.
- **Cork.** Off-axis rotation that adds an invert. Feet pass above the head (VERIFIED, Burton). Double cork is two off-axis rotations, triple three, quad four (VERIFIED, NBC).
- **Misty.** Burton: "an inverted backside 540" done off a jump. NBC: NOT FOUND. Treat as SNIPPET.
- **Wildcat.** A cartwheel-style backflip performed off a jump (VERIFIED, NBC). Tamedog: NOT FOUND in either glossary. UNVERIFIED.
- **McTwist.** A 540-or-more rotation that includes a frontflip, done in a halfpipe or quarterpipe. Named after Mike McGill (VERIFIED, Burton and NBC). Double McTwist is two flips. Tomahawk = double McTwist 1260 (VERIFIED, NBC).
- **Haakon flip.** Switch approach to the frontside wall, flipping backward at the lip and rotating 720° (VERIFIED, NBC).
- **Michalchuk.** A backflip with 180° backside rotation on the backside wall (VERIFIED, NBC). Named after Michael Michalchuk.
- **Crippler.** Inverted 540 off the frontside wall of a halfpipe or quarterpipe (VERIFIED, Burton and NBC).
- **Underflip.** A frontside rotation with a backflip in the middle (VERIFIED, NBC).
- **Cab double cork 1440 (YOLO flip).** NBC says the "YOLO flip" is another name for this halfpipe trick (VERIFIED, NBC).
- **Bonk.** Tapping an object with the board while airborne (VERIFIED, NBC).

### 2.4 Grabs

Source: [NBC glossary](https://nbcolympics.com/post/220836) (VERIFIED unless noted).

| Grab | Hand | Where | Note |
|---|---|---|---|
| Indy | rear | toe edge between bindings | |
| Mute / Weddle | front | toe edge between bindings | Weddle is the current name; mute is the older one |
| Melon | front | heel edge, hand reaches behind the front leg | |
| Method | front | heel edge, knees bent, board pulled toward head | |
| Stalefish | rear | heel edge between bindings, rear leg straight | |
| Japan | front | toe edge between feet, front knee pulls toward board | |
| Crail | rear | nose or toe edge in front of front foot | |
| Chicken salad | rear | heel edge between legs, front leg straight | |
| Roast beef | rear | heel edge between legs, rear leg straight | |
| Bloody Dracula | rear + blind front | tail, with front hand reaching behind back | |
| Holy crail | two hands | Japan plus crail combined | |
| Nose / tail grab | front / rear | the nose / tail | |
| Seatbelt, Canadian bacon | NOT FOUND | — | UNVERIFIED |

Burton defines "Japan" and "melon" differently in one or two places. The table uses NBC's wording. Where AP and other glossaries disagree on melon (front hand on back edge versus heel edge), we use the heel-edge version because two sources agree. Confidence: MEDIUM.

Grab scoring in judging: "Grab: any hold of the board during a trick, judged for control and style" (VERIFIED, NBC).

### 2.5 Rail and jib tricks

Sources: [NBC glossary](https://nbcolympics.com/post/220836) and [Burton glossary](https://www.burton.com/en-au/blogs/the-burton-blog/snowboarding-terms).

- **50-50.** Board rides straight over the rail with equal sides either side. Simplest slide (VERIFIED, NBC).
- **Boardslide.** Slide sideways with the rail between the bindings, board at about 45° to 90° (VERIFIED; NBC says 90°, Burton says 45°, so we note the disagreement).
- **Lipslide.** Trailing foot passes over the rail on approach, board slides perpendicular along it (VERIFIED, NBC).
- **Nose press.** Board parallel to rail, weight on the nose, tail lifted (VERIFIED, NBC and Burton).
- **Tail press (5-0).** Board parallel to rail, weight on the tail, nose lifted (VERIFIED, NBC).
- **270 on / off.** Rotation onto or off a rail. NOT FOUND in the glossaries we read. UNVERIFIED as a standard name.
- **Butter.** Leaning onto the nose or tail of the board, usually on snow or a flat box (VERIFIED, Burton).
- **Ollie.** Weight shifts to the back foot and the board pops (VERIFIED, Burton).
- **Jib.** Any slopestyle surface other than snow. Jibbing: riding one (VERIFIED, NBC).

### 2.6 Composing a full trick name

Sources: [NBC glossary](https://nbcolympics.com/post/220836); [Triple Cork explainer, NBC New York](https://www.nbcnewyork.com/news/local/triple-cork-1080-chicken-salad-snowboarding-terms-explained/3543345/?amp=1) (SNIPPET).

A full name is built from parts, in roughly this order:

1. **Entry stance or approach:** frontside, backside, switch, fakie, cab (for the rotation direction).
2. **Rotation:** spin number, such as 540, 720, 1080.
3. **Off-axis modifiers:** cork, double cork, triple cork.
4. **Named trick or invert:** McTwist, rodeo, misty, wildcat, Haakon, Michalchuk.
5. **Grab:** indy, melon, stalefish, and so on, when there is one.

Example: "backside double cork 1080 mute." Reading it: backside rotation, two off-axis inverts, three full spins, Weddle (mute) grab. Note that the NBC glossary says the full name "combines spin direction, number of corks, rotation degrees, and grab type" (SNIPPET from search, VERIFIED on the NBC page).

Our rule for the game: compose names from the same parts so the player learns the vocabulary, and show the composed name on the HUD.

---

## 3. Game systems

### 3.1 SSX Tricky (2001)

- **Boost and Uber meter.** Landing tricks fills the meter. Boost speeds you up. A full Uber meter lets you do Uber tricks, which are normal tricks performed with the Uber button held (SNIPPET, [Giant Bomb, Uber Trick System](https://giantbomb.com/wiki/Concepts/Uber_Trick_System)).
- **TRICKY letters.** Each successful Uber turns a letter of "TRICKY" red. Six Uber tricks spelling out TRICKY on the boost bar gives infinite boost for the rest of the race (SNIPPET, Giant Bomb). Some sources say the count differs; treat as SNIPPET.
- **Knockdown fill.** Knocking an opponent down fills the Tricky meter instantly (SNIPPET, [SuperCheats](https://www.supercheats.com/xbox/ssxtricky.htm)).
- **Trick Book.** A per-character checklist. Completing it unlocks a board (or outfit). Sources disagree on the reward (SNIPPET, [Wikiwand, SSX Tricky](https://www.wikiwand.com/en/articles/SSX_Tricky)).

### 3.2 SSX 3 (2003)

- **Combos.** A visual timer starts after each trick. A second trick inside the window starts or extends a combo. Later tricks in a combo get a bigger bonus (SNIPPET, [GameSpot, SSX3 big air, big scores, big combos](https://www.gamespot.com/articles/ssx3-big-air-big-scores-big-combos/1100-6074830/)).
- **Multipliers.** Pickups double, triple or quadruple the current combo. They do not regenerate within a heat (SNIPPET, GameSpot).
- **Uber tricks.** The meter does not stay full all run, unlike Tricky. Counts conflict across sources (five versus nine). UNVERIFIED.
- **Monster tricks.** Sequenced combinations that earn large points. Sources describe them differently (SNIPPET, GameSpot and forum). Whether the combo resets after a bad landing is disputed. UNVERIFIED.

### 3.3 Tony Hawk's Pro Skater (1+2 and 3)

- **Combos and manuals.** Manuals link tricks. A revert changes stance and keeps the combo going. Balance matters after a revert (VERIFIED in outline, [Red Bull THPS 1+2 tips](https://www.redbull.com/us-en/tony-hawks-pro-skater-1-2-tips); [Sportskeeda, how to revert](https://sportskeeda.com/esports/how-revert-tony-hawk-pro-skater-1-2)).
- **Special meter.** Standard tricks fill it. When full, specials can be performed, and they are the main score makers (SNIPPET, [HyperX](https://blog.hyperx.com/article/10847/how-to-use-specials-in-tony-hawks-pro-skater-1-2)).
- **Repeat penalty.** Repeating a trick in the same combo lowers its score. Variety matters (VERIFIED, [Activision support, THPS 1+2 scoring and combos](https://support.activision.com/uk/en/tony-hawks-pro-skater-1-2/articles/tony-hawks-pro-skater-1-2-scoring-and-combos)).
- **Balance meter.** THPS 3 uses a vertical balance meter for manuals (up and down on the d-pad) and left and right for grinds (SNIPPET, [THPS 3 manual](https://www.video-games-museum.com/en/faqs/Playstation/29332-Tony-Hawks-Pro-Skater-3.pdf)). This is from game 3, not 1+2. Exact multiplier math: UNVERIFIED.

### 3.4 Riders Republic and Steep

- **Landing modes.** Auto lands for you with no landing bonus. Manual gives you control and a landing-quality bonus, with chained perfect landings adding more. Steep mode gives an assisted landing bonus with no chaining (SNIPPET, [GamePur, Riders Republic landing modes](https://www.gamepur.com/guides/riders-republic-landing-mode-options-explained)).
- **Repeat scoring.** The first use of a trick scores full points; later uses score a reduced value. The example is a single 720 left rodeo at 9000 points, from a 2022 fan guide (SNIPPET, [Riders Republic fan guide, Reddit thread](https://axebps-redlib.hf.space/r/RidersRepublic/comments/xet0a9/advanced_tips_for_getting_the_highest_trick/j4z32k8)). Patch-dependent. Treat as UNVERIFIED for current values.
- **Combos can score zero** if a trick is not held long enough to fill its meter (SNIPPET, same fan guide).
- **Shredders.** No source found. UNVERIFIED. We drop it from the first pass.

### 3.5 Shaun White Snowboarding, SSX 2012, Steep

Not researched in depth. Scoring formulas: UNVERIFIED. We do not rely on them.

### 3.6 Landing forgiveness

Across the games we read, forgiveness is set by a landing mode or an assist, not by a fixed rule:

- Auto or assist modes make bad landings hard to fail, and they give no landing bonus (Riders Republic, above).
- Manual modes reward clean landings with bonus points and chain them (Riders Republic).
- SSX Tricky and SSX 3 record landings through the boost and combo systems, with no published tolerance in the sources we read. UNVERIFIED.

Our approach: judge landings by a continuous quality value (rotation error and landing angle), so under-rotation costs points and does not end the run. Tolerances are a tuning parameter.

---

## 4. Real judging

Source status: the FIS handbook was not reachable. Everything here is from search snippets and is SNIPPET unless noted.

- **Freeski and snowboard slopestyle and big air** use a judged score per run, with a degree-of-difficulty value per allowed maneuver (SNIPPET, [KSBY, freestyle skiing scoring](https://www.ksby.com/news/freestyle-skiing-101-scoring)). Maneuver difficulty caps at 5.0 in the snippet.
- **Components.** FIS 2018 and 2024 handbooks name Air, Form and Landing as separately scored items, and the highest and lowest judge marks are discarded (SNIPPET, [FIS 2024 handbook](https://assets.fis-ski.com/f/252177/x/1eedc72758/freestyle-skiing-judging-handbook-august-2024.pdf) and [FIS 2018 handbook](https://res.cloudinary.com/fis-production/image/upload/v1540187845/fis-prod/Freestyle_Skiing_Judging_Handbook.pdf)). Weights in one snippet (Air 20%, Form 50%) are UNVERIFIED.
- **Big air.** Snippets describe a D-E-A-L model: Difficulty, Execution, Amplitude, Landing. Amplitude is tied to landing in the "sweet spot," not just height (SNIPPET, [LEX18](https://www.lex18.com/news/snowboarding-101-scoring)). One snippet also says six judges score each run. The same LEX18 source's 1–100 scale conflicts with FIS 0–10 ranges, so we discount it.
- **Slopestyle.** Tricks are judged on the overall run, not separately (SNIPPET, [Olympics.com](https://olympics.com/en/news/slopestyle-halfpipe-and-big-air-whats-the-difference)). Red Bull's guide describes flow, difficulty and originality (SNIPPET, [Red Bull slopestyle guide](https://www.redbull.com/nz-en/slopestyle-freeskiing-guide)).
- **Variety and progression.** Named as criteria in the sources we read, but no rule text was retrieved. UNVERIFIED.
- **Under-rotation and bad-landing deductions.** Not retrieved. UNVERIFIED.

Gaps to close: the FIS 2025 handbook for snowboard and freeski, and the FIS judges manual for snowboard (in the search results, [FIS Judges Manual Snowboard PDF](https://res.cloudinary.com/fis-production/image/upload/v1536922957/fis-prod/assets/FIS_Judges_Manual_Snowboard.pdf), not fetched).

---

## 5. Recommendations

### 5.1 First feature set for an endless downhill

Sizes are our proposals, anchored to the UCI beginner band. They are not verified snow-park specifications.

| Feature | Proposed size | Why first |
|---|---|---|
| Straight kicker | lip 1.2–1.5 m, deck 2–3 m, lip angle about 20–25° (prior only) | Basic airtime; fastest to read |
| Table top | lip about 1.0–1.3 m, flat 3–4 m, landing downslope | Beginner-friendly per Ski Magazine; tests landing |
| Step-down | lip about 1.0–1.3 m, landing 1 m lower | Teaches landing height |
| Gap | takeoff and landing, 6–10 m gap | Distance records |
| Flat rail | about 0.4 m high, 5–8 m long (length UNVERIFIED) | Rail tricks start here |
| Kinked rail (F-D-F) | same length, two changes of angle | Adds rail variety |
| Quarterpipe | one lip, shallow | Tests vertical airtime and spins |

Spacing: a feature every 40–60 m along a lane, with one open lane between features, is our starting point. Mark it UNVERIFIED and tune it by feel. Keep the Park Smart principle: the first features are small, and bigger ones appear further down the run.

We defer halfpipe, superpipe, big air and cannons until the core loop works.

### 5.2 Trick taxonomy for a gamepad

Keep the input small: one stick for the rotation, one button set for grabs, and a rail button for rails.

- **Spins.** Hold a stick direction in the air to build rotation. Spin count (180, 360, 540, 720, 900, 1080) is set by how long the input is held, or by a stick sweep for big numbers. Rotation direction sets frontside or backside.
- **Flips.** Pull the stick back for a backflip, push forward for a frontflip. Add a second input for an off-axis cork.
- **Corks.** Off-axis modifier: hold a shoulder button while flipping. Each press adds one cork.
- **Grabs.** Face buttons: one per grab family, such as indy, melon, stalefish, mute. Right stick for others. Start with five grabs.
- **Rails and boxes.** Approach, then press a rail button for 50-50. Hold the trigger and angle the stick for boardslide, nose press or tail press.
- **Butter.** Stick down on flat or box, held.
- **Naming.** Compose names from the taxonomy in §2.6, so "backside double cork 1080 mute" appears on the HUD.

Gamepad layout is UNVERIFIED against player testing. Treat as a design hypothesis.

### 5.3 Simple scoring model

Score each trick as a base value times modifiers, then pass it through a combo multiplier.

    trick_points = base(trick) * (1 + 0.5 * rotation_quarters_over_2) * landing_quality * repeat_factor

- `base`: flat per trick type. Grabs cost less than flips, flips less than cork flips.
- `landing_quality`: from 0 (crash) to 1 (clean), based on rotation error and landing angle. Under-rotation lowers it but does not end the run. This follows the Riders Republic pattern of a landing bonus.
- `repeat_factor`: 1.0 for the first use of a trick in a combo, falling for repeats. This matches THPS and Riders Republic.
- Combo: chained tricks inside a timer window multiply the running total, as in SSX 3. A bad landing breaks the combo.
- Boost: a meter filled by landings. When full, it enables an uber-style trick input. Full meter pays out a multiplier. This follows SSX Tricky.

The formula is our design, not a copy of any game. The weights are tuning values.

### 5.4 Records worth tracking

Games commonly track these. We recommend the first five.

1. **Longest airtime.** Seconds from takeoff to landing (SSX and THPS-style hang time).
2. **Longest jump distance.** Horizontal distance from lip to landing (big air and gap jumps).
3. **Highest jump height.** Peak height above the takeoff plane.
4. **Highest speed.** Top speed in the run (SSX boost and speed records).
5. **Most rotations in one jump.** Total spin degrees divided by 360, and the highest single spin number.
6. Longest combo (tricks in one unbroken chain).
7. Most inverts in one jump.
8. Best landing score (cleanest landing).
9. Longest rail slide (distance on a rail or box).
10. Best single trick score.

Store personal bests per run and per session, and optionally per feature. Records should survive a page reload only if we add storage; not required for the first pass.

### 5.5 Open questions

- Judging weights and variety rules need the FIS 2025 handbook. Until then, use the Riders Republic pattern for landing bonuses.
- Snow-park jump dimensions need the ASTM F3237 and F3557 numeric tables or a Snow Park Technologies spec sheet.
- Rail length and table length are UNVERIFIED.
- Frontflip, backflip, tamedog, Haakon and Michalchuk entries need one more glossary source to confirm the exact definitions.
