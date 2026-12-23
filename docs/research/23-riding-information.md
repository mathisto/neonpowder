# Riding information and Controls

The approved direction is a clear riding view, with detail when relevant or on demand. The target is desktop at 1920 by 1080. This is a HUD and Controls redesign, not a career system or a change to the established riding physics.

## Evidence and decisions

| Evidence | Decision for Neon Powder |
|---|---|
| [THPS 1+2 accessibility](https://support.activision.com/tony-hawks-pro-skater-1-2/articles/tony-hawks-pro-skater-1-2-accessibility) offers independent HUD choices; [THPS 3+4](https://news.blizzard.com/en-us/article/24221758/tony-hawks-pro-skater-3-4-customization-accessibility) continues that approach. | Provide a useful contextual default, plus detailed and hidden presets and independent preferences. Avoid requiring a player to configure every element before riding. |
| [Riders Republic](https://news.ubisoft.com/en-us/article/6zMpXnJAI44AWNqmm2N6LK/accessibility-spotlight-riders-republic) documents presets, remapping and HUD choices. | Preserve Classic and Advanced; make keyboard customization explicit and retain alternate bindings, reset and conflict resolution. |
| [skate settings](https://help.ea.com/en/articles/skate/skate/settings-guide/) and [accessibility](https://www.ea.com/games/skate/skate/accessibility?isLocalized=true) distinguish optional information and input visualization. | Put full control reference and device diagrams in Controls. A permanent instructional strip is unnecessary during ordinary riding. |
| The [SSX manual](https://eaassets-a.akamaihd.net/eahelp/manuals/ssx-manuals_Sony%20Playstation%203.pdf) explains ground and air controls and event information where applicable. | Group the reference by context. Show event score and time during events, rather than filling free ride with inactive event information. This source does not establish three separate complete HUD layouts. |
| [Descenders Next patch notes](https://steamcommunity.com/app/2375530/allnews/) include HUD, remapping and binding reset/release fixes. | Treat release, cancel, reset, persistence and held-input safety as core behavior, rather than finishing touches on a rebind dialog. Patch history is evidence of concrete failure modes, not a survey of every player's preference. |
| [Andersen et al., CHI 2012](https://grail.cs.washington.edu/wp-content/uploads/2015/08/andersen2012tio.pdf) found tutorial effectiveness depended on game complexity across three games. [Hodent's onboarding account](https://celiahodent.com/gamers-brain-ux-onboarding/) distinguishes attention, encoding and recall. | Offer short teaching in safe moments; displaying a tip does not establish learning. Permit revisiting or practicing it. Neither source proves a particular timing rule for snowboarding games. |
| Xbox guidance covers [input](https://docs.xbox.com/build/game-principles/accessibility/xag-deep-dives/xag-107-input), [UI context](https://docs.xbox.com/build/game-principles/accessibility/xag-deep-dives/xag-114-ui-context) and [text](https://docs.xbox.com/build/game-principles/accessibility/xag-deep-dives/xag-101-text-display). | Keep text alongside diagrams, visible focus and native dialog behavior. Separate changing HUD visuals from concise event announcements, and provide text enlargement. These choices require behavioral validation; they are not a claim of accessibility certification. |

## Product policy

- Free ride starts without the Records column, three simultaneous goals, an empty boost explanation or the long controller legend. Speed and history are optional. One goal can be explicitly pinned; none is pinned by default.
- Immediate danger and riding control take priority over teaching and celebrations. Charge, balance, combat and pursuit information remain contextual.
- Progress retains records, goals, gaps and gear. Detail moves to a place where the player can read it while paused.
- Controls combines original neutral device diagrams with a complete action list. Text, prompts and capture use the same action registry. Keyboard customization is distinct from the established controller presets.
- A capture suppresses riding, audio and replay shortcuts. It ends safely on cancel, focus loss or release; conflicting assignments offer deliberate resolution. Native text fields keep normal editing behavior.
- Conventional menus use Deliverator components and semantic tokens. The mountain, neon artwork and expressive game typography retain their own identity.

The previous loading legend already faded after six seconds of wall time. Scripted rides made it look persistent in some captures. The redesign still removes it: a fading paragraph is a poor substitute for a findable reference, and the permanent Records and Goals columns were independently crowded.

## Validation boundaries

Exercise free ride, events, danger, enlarged text, hidden HUD, rebinding and reload, keyboard focus and controller navigation in the actual game. Inspect bright snow and night scenes. Check menu composition at narrow and desktop sizes. Automated DOM and input checks do not establish human screen-reader, motor-accessibility or physical-controller acceptance.

The static UI audit flagged the existing dark `#14082c` HUD text shadow. It remains intentional: the edge keeps the game's bright expressive type readable over snow and preserves the approved artwork. The new menu uses opaque surfaces and measured text/focus contrast. Static source checks alone do not establish rendered contrast or usable navigation.
