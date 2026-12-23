# A sponsor who saw your run

Design and copy for review · December 23, 2026 · Game inspected at `8d7afb0`

**Give the result to the sponsor whose gear the rider just earned.** Finish a first timed run with a handful of points and a few falls. Today one company can joke about those falls while another quietly gives you a jacket. Give Winnie at Spare Mug that moment.

> **Spare Mug**
>
> I put your coat on the warm chair.
>
> **Tomato Soup, To Wear** · Jacket earned for finishing your first run
>
> Ride again · Ride free

Let the game explain the reward. Keep both buttons immediate. The jacket is already in Gear. Show it the next time the player opens Gear and leave their current outfit on until they choose to change.

## Permanent taglines for review

Wrongfoot and Spare Mug already make a promise that fits the product. Keep those two. For the rest, give the product a job and keep the punch line optional.

| Brand | What it stands for | Proposed line |
|---|---|---|
| Halflight | Quiet powder boards for the crew opening the mountain | **Before the lifts start.** |
| Wrongfoot | A park board that treats switch as normal | **Both ends are the front.** Keep |
| Obergrat | Precision skis from a family still disputing the mountain survey | **The last four tenths matter.** |
| Whom | Mirrored goggles for the shy rider | **See everyone. Be anyone.** |
| Kachunk | A binding you can check by ear | **Hear both boots lock.** |
| Big Lump | Down jackets with the warmth of a hotel quilt | **Take the duvet outside.** |
| Sunday Racket | Loud outerwear for the friend who always gets separated | **Find your friends in a whiteout.** |
| Yowl | Lime and spruce fizz from the night crew at the snow guns | **Crack one after last chair.** |
| Spare Mug | A tow hut that welcomes the coldest rider first | **Coldest person goes first.** Keep |
| Uncle Slick's | A wax shop that tells tall tales and prints the actual snow temperature | **Trust the thermometer.** |
| Longabout | Scenic flights and lifts for riders who love the trip up | **We take the long way.** |
| Last Run Mutual | A riders' fund that gets you home after a bad fall | **Nobody walks back alone.** |

Try Halflight at dawn, Sunday Racket in a storm and Last Run Mutual at the lodge. If the image already makes the point, print just the mark. Keep rescue and safety instructions free of advertising.

## Campaign copy for approval

Approve each sign and each note separately. The current column quotes [the existing gear headings](../../game/src/features/goals/sponsorGear.js). The campaign ideas work with the existing marks while permanent lines are under review. Each proposed sign fits the [seven-word brief](../../art/brands/BRIEF.md). Nothing here changes game text or artwork.

| Sponsor | Current gear line | Proposed sign | Proposed note and occasion | Placement and purpose |
|---|---|---|---|---|
| Halflight | Good morning. Keep it down. | **The chair is still warm.** | “I saw your line on my way up.” · The One, 1 km total | One track across a peach horizon by the first chair. The greeting becomes a quiet exchange with the lift mechanic. |
| Wrongfoot | Both ends are the front. | **Please read this sign backward.** | “Correction. The second rail was intentional.” · Eight Lefts, Track Change | A proofreader's arrow between two rails on a fence. Keep the letters upright. The correction credits the transfer. |
| Obergrat | There is also a snowboard. | **2,911.4 m. Kindly amend the map.** | “I counted every gate twice.” · Datum print, 12 gates in a row | A survey mark recalls the missing decimal from the family story. Use a lodge poster so unrelated numbers stay off the course. |
| Whom | Don't wave. | **You haven't seen me.** | “The other rider saw a shadow.” · Somebody Else, Heads Up | One mirrored lens on a tower panel. The passing rider supplies the missing half of the picture. |
| Kachunk | Listen for it. | **Two clicks. Lunch is over.** | “Both boots returned. File under Fig. 2.” · Fig. 1 and Fig. 2, land an air at least 12 m high | A lunchbox latch beside a binding at the rental bench. The shop's first product explains the sound. |
| Big Lump | Bring the bed. | **We put sleeves on winter.** | “How was your nap up there?” · The King, land after at least 3 s aloft | Drape a quilted sleeve over a chair back. The slow joke works on the ride up and the float down. |
| Sunday Racket | Turn that jacket down. | **The lining got a noise complaint.** | “We’re sending the loud one.” · The Defendant, bank a 5,000-point chain | Turn a jacket inside out on the lodge wall. Even the hidden fabric causes trouble. |
| Yowl | Open wide. | **Hollis, give the echo back.** | “Hollis ran the whole way!” · The Gullet, land an air at least 50 m across | A running Hollis beside the can on a kicker board. Give the mascot the distance joke and leave noisy clothes to Sunday Racket. |
| Spare Mug | Coldest person goes first. | **We saved you the corner piece.** | “I put your coat on the warm chair.” · Tomato Soup, To Wear, first finished run | A toasted sandwich triangle over the hatch. Winnie's favor matters most to someone who barely finished. |
| Uncle Slick's | Waxed once. Still going. | **The shadow took the next lift.** | “At a hundred I quit counting. The pig kept up.” · The Thermometer, 100 km/h | A pig reflected in a wax tin at the bench. Keep the tall tale beside the real record and out of the speed display. |
| Longabout | Twice around, then we land. | **We've extended the view.** | “You crossed both ropes. How was the view?” · Detour, Cut the Line | A winding flight path on a cabin poster. A polite delay becomes an invitation to look around. Leave departure boards functional. |
| Last Run Mutual | Your deductible is one mitten. | **We have the other mitten.** | “I've brushed the snow off your copy.” · Covered Area, first fall | A mint claim form with one wet mitten at the lodge desk. Walter helps after the fall. Keep the joke off recovery prompts. |

**First art proof** — Wrongfoot at the rail, Halflight by the chair and Spare Mug at the counter cover three distances and voices. If a passing rider recognizes only the orange correction mark, keep it at speed and move the sentence to the rental sign. Test both light conditions. Preserve the seeded [sponsor assignments](../../game/src/brands/assign.js). Changing the ads array alone won't redraw billboards. Follow [WIRING](../../art/brands/WIRING.md) for the artwork. Any line approved for Gear must first belong to that brand's source catalog.

**First results proof** — Spare Mug, Obergrat and Wrongfoot cover a finish, a streak and a named gap. Put the actual value in the factual receipt. A 17 m jump beats a 12 m threshold. Calling it a 12 m jump would be wrong. For cumulative progress, say “in all.” When the occasion is uncertain, use existing fallback copy.

## What a new rider can miss

- [Coach](../../game/src/ui/coach.js) offers jump, air trick and chain lessons in order. Its automatic timed-run invitation needs more than 45 seconds of riding **and a demonstrated chain**. A careful rider can pass gates all evening without seeing it. Preserve the distinction between [seeing a tip and demonstrating the action](../../game/src/ui/coachProgress.js). Starting a run demonstrates the lesson. The jacket needs a finish.
- [Goals](../../game/src/features/goals/goals.js) draws one easy, hard and odd task. Riders can swap unfinished tasks. All three must be done for the next set. Even an [easy draw](../../game/src/features/goals/goalData.js) can ask for three 360s. Keep those optional.
- The [gap book](../features/goals.md) names 38 landings. There are 18 sponsor boards and 10 jackets, including two starter boards. The [first-session test](../../game/src/features/goals/goals.test.mjs) checks a handpicked list of nine items against a ratio. We have no measured first-session unlock rate.
- [Results](../../game/src/features/goals/index.js) shows completed goals, gaps and the next set reward. [The speaker](../../game/src/features/goals/sponsorLine.js) wins by comparing run statistics against thresholds. Halflight and Spare Mug speak only in rotation. The previous speaker sits out. [Placement](../../game/src/game/runs.js) compares matching runs in local history, so avoid suggesting a live opponent.

## A small progression experiment

**First minute.** Keep free ride at full power. Honor remapping, quiet HUD and explicit lesson selection. At the first safe moment after 45 seconds, offer the actual timed-run binding to anyone who has never started one, even if they have never spun. Let them ignore it and find the run in Ride later. Keep the existing no-repeat rule for the session.

**First finish.** Compare owned item IDs at run start with those after final banking and lifetime updates. Use the existing gear predicates. Preserve old saves and free-ride awards. A free-ride discovery belongs to that ride and should never appear as a fresh timed unlock.

Give Spare Mug the first finish if the jacket is new. Otherwise prefer a new item tied to a pinned gap, then another new gap reward, then another new piece in catalog order. For three rewards, show one note and “2 more in Gear.” Give a genuine unlock priority over the repeat-speaker rule. With none earned, retain the current selector. Preserve [Ride again and Ride free](../../game/src/ui/results.js) and their bindings.

**Second choice.** Let riders follow one item in Gear. Reuse the gap pin for named landings. For a counter, show progress there only when selected. A rider with eight lifetime gates can aim for Obergrat's The Exception at ten. A cruiser can follow Halflight's The One at 1 km. Keep that choice until replaced, earned or dismissed. The gear stays cosmetic.

**Later.** Try a page of dated notes with the feat and the item worn that day. Give Wrongfoot a handwritten correction when a rider improves a saved transfer. Store just the first entry and best result per sponsor locally. If players never revisit them, keep the results copy alone.

## How this compares with career

| Choice | What players gain | Main tradeoff |
|---|---|---|
| Current game | Instant retry and occasional surprises | Use as the control. Prefer this if even a short receipt interrupts retry. |
| Sponsor notes and one optional target | A relationship between a move, a company and something already in Gear | Needs accurate event ordering. Best first test for riders asking what to do next. |
| [Runout career](../CAREER.md) | A home town, paid jobs, flights, passes and a rider who grows | A proposed 1.25 m first jump changes the available routes compared with the proposal's 3.2 m baseline. Requires per-rider stats, rival tuning, saves and economy testing. |

The strongest case for career is the changing mountain. A lamp that comes on after a favor gives a place a memory that a jacket cannot. Try it in an isolated career save. Preserve full handling for links, free ride, rooms and daily challenges. Keep the proposed eight-person handling test and one-mountain pilot ahead of a wider career. Simulated purchase intervals cannot establish that riders enjoy rebuilding their jump.

## Evidence and checks

[Andersen et al., CHI 2012](https://grail.cs.washington.edu/wp-content/uploads/2015/08/andersen2012tio.pdf), full paper, Table 3 and discussion, compared eight tutorial treatments across three games and over 45,000 players. The clearest gains came in the most complex game. Restricting player freedom showed no reliable benefit. One simpler title saw worse return behavior with contextual help. Test the optional invitation against silence. None of these games tested snowboard timing.

[Ubisoft's Steep overview](https://news.ubisoft.com/en-us/article/7jAdiKBdiUehSiZK3OWO2Z/steep-action-sports-go-open-world) describes free exploration beside scored challenges. [EA's original skate. guide](https://www.ea.com/games/skate/skate/news/get-it-done-and-shut-it-down) separates partial completion from full mastery. Its [August 2026 progression update](https://www.ea.com/games/skate/news/progression-update-aug2026) proposes permanent challenges and escalating crew goals after daily rotations. These publisher descriptions provide no causal evidence for retention here. Borrow the ability to return to unfinished work while preserving earned progress.

Give separate groups of new riders ten minutes each with today's flow and the proposal. Include keyboard and pad in both. Ask what they earned, why, and what they would try next. Record time to first controlled jump, timed start, finish, deliberate gear change and retry. Distinguish players who choose free ride from those who never discover timed runs. Keep the change if more riders can explain the reward and find their next action without slowing retry. A small test can reveal confusion but cannot establish retention.

Check an old save, blocked storage, a remapped jump, simultaneous gap and chain unlocks, consecutive rewards from one company and a player who never attempts a trick. A note that interrupts a landing or credits another attempt fails regardless of how good the writing is.
