# Potion Panic

**Game design and production plan · Revision 1 · December 2026**

> Paint the floor. Light the fuse. Try to keep your eyebrows.

An apprentice spills a batch of living jelly into the academy’s bottling machine. Now the machine is stamping out monsters, the safety inspector is due in ten minutes, and the only things within reach are two bottomless flasks.

**The promise** — Give a player two ordinary shots and let them figure out how to blow up the entire room.

| Decision | Direction |
|---|---|
| Format | Single-player, top-down arcade action roguelite for the web |
| Core | Free movement from Alchemist Arena with deliberate elemental chain reactions |
| Look | Bright SNES/GBA-inspired pixel art, expressive monsters, dark readable floor |
| Session | Ten minutes of combat, plus upgrade decisions and pauses |
| Release target | Desktop browser and landscape touch play, guest access, optional cloud sync |
| First test | Can a new player set up a three-puddle chain, then do it again on purpose? |

The hybrid, three-part potion system, palette, fast browser play and cloud saves are the project brief. Two flasks, controls, timing, technology and numerical values below are proposed starting decisions. Treat the numbers as playtest inputs. The working title still needs a name check before public release.

**Jump to** [First minute](#first-minute) · [Combat](#combat) · [Potions](#potions) · [Reactions](#reactions) · [Builds](#builds) · [Arena](#arena) · [Progression](#progression) · [Art](#art) · [Sound](#sound) · [Engineering](#engineering) · [Cloud saves](#cloud-saves) · [Production](#production) · [First assignment](#first-assignment)

## First minute

The title screen is a crooked safety poster. A green blob chews through the bottom corner. **Play** drops the apprentice into the lab immediately. Returning players with a live run also see **Continue**.

| Time | What happens | What the player learns |
|---|---|---|
| 0–8 s | A jelly waddles in. The cursor shows a dotted landing circle. “Hold to throw goo.” | Move and throw independently. |
| 8–16 s | A second jelly follows the first. Two lime puddles touch and a bright seam joins them. | The floor remembers each throw. |
| 16–25 s | “Spark the goo!” A bolt icon pulses over the nearest puddle. The discharge races along the seam. | The second flask activates the first. |
| 25–40 s | Three jellies arrive in a curved line. No prompt unless the player struggles. | Lead the crowd through a trap. |
| 40–60 s | The first draft pauses the action. Pick a wider puddle, a bouncing spark or faster movement. | A choice changes the next fight immediately. |

Prompts follow actions, with these times as targets. Give the first draft at 12 XP or 45 seconds, whichever comes first. If the player has made no reaction by 25 seconds, a leaky pipe supplies two connected puddles near their feet. Skip hints after the first successful chain. Allow replay from Settings.

**The moment to sell in a trailer** — The apprentice backs into a corner. Six linked puddles trace a crooked line through the horde. One spark travels back across the screen, each pop a little higher in pitch. A huge **6× CONDUCTOR!** appears. The last jelly leaves two blinking eyes in a smoking lab coat.

## Combat

### Two flasks, no inventory screen

Flask A starts as **Slime Bomb**. Flask B starts as **Lightning Bolt**. Each has unlimited ammunition and its own cooldown. Hold either input to repeat. Both can fire together. The interesting decision is when to hold back the spark to let a chain grow. The first successful reaction should feel good with no upgrades.

| Action | Keyboard and mouse | Landscape touch |
|---|---|---|
| Move | WASD or arrows, normalized diagonals | Floating left stick |
| Throw A | Hold left button | Hold the large flask A button to throw at the nearest enemy, drag it to aim by hand, release to stop |
| Throw B | Hold right button or E | Tap or hold the flask B button beside it to fire at the best linked patch |
| Dash | Space | Dash button above flask A, under the same thumb |
| Pause | Escape or P | Pause icon, also pause on focus loss |

Touch assistance prioritizes a visible reachable patch with the most enemies in its connected group, then the nearest enemy. Show the chosen target with a white ring. A quick tap on flask A throws once. Offer automatic B after three connected patches or 1.5 seconds of sustained A fire if a valid patch exists. Make assist optional on desktop. Test simultaneous move, throw and spark on a real phone before polishing the HUD.

### Starting values

| Property | Initial rule |
|---|---|
| Health | Five hearts. All hostile hits cost one. Grant 0.9 s invulnerability after damage. |
| Movement | 116 logical pixels/s, 5 px collision radius, immediate direction changes |
| Dash | Travel 48 px in 0.15 s, invulnerable during travel, cooldown 2.4 s. Use last facing when stationary. |
| Aiming | Aim at floor coordinates. Clamp throws to 144 px and the playable floor. Always show actual landing point. |
| Friendly fire | Player is immune to all friendly effects. Hostile attacks have separate outlines. |
| Pickups | Ingredients fly in from 36 px. Hearts heal one, remain on the floor at full health. |
| Recovery | Every 45th regular kill drops a heart if hurt. Keep at most two hearts on the floor. |
| Death | At zero hearts freeze briefly, show cause, best chain, discoveries and one-button retry. |

Resolve player damage to enemies before hostile hits each tick. Defeated enemies lose pending contact attacks. Existing hostile shots persist until victory. A boss kill wins a simultaneous final exchange. Pause stops every gameplay timer and clears held inputs. Resume only on a deliberate action.

## Potions

A recipe consists of **one element × one delivery method × one modifier**. Each flask has three visible sockets. The modifier starts empty. Socket changes affect future throws. Existing projectiles and patches retain the recipe that produced them.

### Elements

Each impact makes one circular patch on the laboratory floor, even on a miss. Apply the element’s direct effect to enemies in its hit area. Patches supply fuel for reactions. Only Slime has an additional passive floor effect in the first release.

| Element | Direct effect | Patch symbol | Role |
|---|---|---|---|
| Slime | 10 damage. Enemies standing in goo move 30% slower. | Three bubbles | Herd and connect |
| Lightning | 18 damage to the target area | Zigzag | Quick detonation |
| Fire | 12 damage plus 4 per second for 3 s. Reapply to refresh. | Flame | Sustained damage |
| Ice | 12 damage and 40% slow for 1.5 s. A second Ice hit during the slow freezes for 0.6 s. | Diamond | Buy time |

Use the strongest slow. Give enemies 1.5 s freeze immunity after thawing. Boss slows cap at 15% and freezes become a 0.25 s stagger with a 5 s lockout. Direct attacks must remain useful against isolated enemies.

### Delivery methods

| Method | Cooldown | Behavior | Patch radius |
|---|---:|---|---:|
| Bomb | 0.45 s | Arc over enemies to the reticle in 0.22 s. Hit everything in the circle. | 20 px |
| Bolt | 0.32 s | Travel at 420 px/s. Burst on first enemy, first different-element patch or end of range. Hit within 9 px. | 12 px |
| Trap | 0.75 s | Land at reticle, arm after 0.25 s, trigger on enemy within 18 px or after 3 s. Hit within 26 px for 1.5× damage. | 26 px |

Traps wait outside the patch system until triggered. Cap at four per flask. Placing a fifth activates the oldest. Bolt interception makes a distant network vulnerable to an early spark. Bomb delivery lets skilled players bypass the front row.

### Modifiers

| Modifier | Bomb | Bolt | Trap |
|---|---|---|---|
| Split | Two small splashes 24 px either side of landing | Two extra bolts at ±15° | Two small splashes left and right on trigger |
| Bounce | Hop 32 px forward after landing | Jump to nearest different enemy within 56 px | Replant 32 px toward nearest enemy, arm once more |
| Lingering | Double patch lifetime | Double patch lifetime | Double patch lifetime after detonation |

Split children deal 40% direct damage with 60% radius. A bounce repeats once at 60% direct damage with 75% radius. Children make real patches but cannot create further children. Clamp positions at the walls. With no valid target, targeted bounces end. Direct damage multipliers apply to the initial hit only. Status durations and reaction strength stay constant.

**Release count** — 4 × 3 × 3 = **36 modified recipes** plus 12 plain bases. Record the 36 in the journal. A later expansion adds Poison and Arcane, Cloud delivery, Chain and Homing modifiers, bringing the modified total to 6 × 4 × 5 = **120**. A Chain modifier would jump direct hits between enemies independently of the floor system. Keep it out until the naming and visual distinction are clear.

## Reactions

### The rule players see

**Touch matching puddles to link them. Hit one with a different element to set off the whole group.** The order changes the shape of the setup, while the pair determines the result. No chemistry menu, ammo or crafting pause.

| Pair | Reaction | Effect at each activated patch |
|---|---|---|
| Slime + Lightning | Conductor | 34 damage in 30 px, brief electric outline |
| Slime + Fire | Hot Jam | 20 damage in 26 px, then a 2 s hazard dealing 6 every 0.5 s |
| Slime + Ice | Cold Snap | 22 damage in 28 px and freeze for 0.8 s |
| Fire + Ice | Steam Pop | 28 damage in 32 px, erase hostile bullets in the circle |
| Fire + Lightning | Flash Fry | 42 damage in 22 px, bonus 10 against burning enemies |
| Ice + Lightning | Shatter | 30 damage in 26 px, bonus 20 against frozen enemies, then thaw them |

Hot Jam leaves a striped ember decal. It cannot act as fuel. Overlapping hazards refresh duration and never stack damage. Steam remains translucent so incoming attacks stay visible.

### Resolution rules for implementation

1. Spawn impacts in tick order, then flask A before B, then projectile ID. Resolve direct hits and statuses first. Expire old patches before checking overlaps.
2. An incoming patch touching only matching circles joins them without merging their centers. Two patches touch when center distance is at most the sum of their radii. Draw a seam between touching neighbors.
3. If a different element is in reach, select the closest different patch, breaking ties by oldest ID. The incoming patch is consumed as the trigger. It does not connect two separate groups.
4. Starting there, traverse touching patches of the selected element breadth-first, oldest neighbors first. Snapshot and remove up to 12 from the live pool immediately. Excess patches remain available. A second shot cannot detonate reserved fuel.
5. Pop the first patch immediately, then one every 0.05 s in traversal order. Each pop affects enemies currently in range. A creature takes full reaction damage once per chain, then 25% on its next two pops, then none. Apply crowd control at most once per creature per chain. Round damage down after multipliers.
6. Reaction visuals, status ticks and hazard ticks never create new patches. Only player impacts and explicitly designated level fixtures can add fuel. Limit ordinary patches to 40 live circles with a 4 s lifetime. Evict oldest first. Fade and shrink the seam during the final 0.6 s.

**Worked test** — Slime Bombs land at (100, 100), (136, 100) and (172, 100). With radius 20, each touches its neighbor. A Lightning Bolt reaches the first puddle. All three leave the live pool. Conductor pops at 0, 50 and 100 ms. An enemy at (118, 100) standing still takes 34 + 8 = 42 reaction damage from the first two circles, independent of any direct hits. A fourth puddle at (220, 100) survives. This should be an automated test.

**Why wait?** A single pop solves an immediate threat. A long chain reaches around a crowd, earns a higher score and makes the next ingredient pickup safer. Avoid giving longer chains exponential damage that would erase the boss in one throw.

## Builds

### The draft

Enemies drop ingredient crystals worth XP. Collect enough to pause for three large cards. Each shows the affected flask, old and new icons, the exact change and a one-line reaction preview. A player should never need to remember which element pairs with which.

- **First draft** always offers Wide Mouth, Bounce on B and Running Shoes. Give one free reroll per run after this draft.
- **Later drafts** offer one socket swap, one passive and one wildcard from either pool. The second draft guarantees a modifier if neither flask has one. Use the third to introduce a new elemental pair. Keep the flasks different. Never offer an identical replacement or a capped passive.
- **Choices** replace the indicated socket for free and preserve the others. Show the recipe before committing. A skip grants one heart if hurt or 100 points at full health. No shops, equipment bags or currency conversion.
- **Pacing** starts at 12 XP. After draft number n, the next cost is 12 + 6n. Carry excess XP over. If the first draft is time-triggered, consume up to 12 XP. For example, 14 drafts cost 714 XP in total without the timed fallback. Aim for 12–16 drafts per run. Stop new drafts during the final fight and convert leftover crystals to points at results.
- **Fairness** uses a shuffled bag for each card category. Cycle through legal choices before repeating. Substitutions fall back to another legal category. Keep the UI paused until a valid selection.

### Twelve passive upgrades

All stack additively with themselves to two ranks unless specified. Values per rank apply to both flasks unless a card says otherwise.

| Card | Effect | Playstyle |
|---|---|---|
| Wide Mouth | +15% patch radius, unchanged direct hit area | Connect loose throws |
| Quick Cork | −10% base cooldown | Constant pressure |
| Thick Syrup | +1 s patch lifetime before Lingering | Build long routes |
| Running Shoes | +10% move speed | Kite faster crowds |
| Spring Soles | −0.4 s dash cooldown | Escape late |
| Magnet Mitts | +24 px pickup reach | Level while retreating |
| Safety Specs | Block one hit every 60 s, starts ready, one rank | Survive mistakes |
| Spare Flask | Gain one maximum heart and fill it | Endurance |
| Heavy Glass | +20% initial direct hit damage | Boss focus |
| Big Bang | +15% reaction radius | Clear wide groups |
| Perfect Mix | +15% reaction damage on chains of four or more | Reward patience |
| Cleanup Crew | Heal one heart after five chains of six or more, one rank | Sustain through skill |

### Three builds to playtest

**The Extension Cord** — Lingering Slime Bomb + Bounce Lightning Bolt. Take Thick Syrup and Perfect Mix. Lay a loop around the perimeter, draw the crowd inward and cut across with a spark. Strong on open ground. A poorly aimed early bolt wastes the long setup.

**The Freezer Aisle** — Split Ice Trap + Lingering Lightning Bomb. Drop overlapping traps, let runners freeze, then lob a bomb over the front row for Shatter. Strong against predictable rushes. Long trap cooldowns leave gaps against scattered enemies.

**The Fire Marshal** — Split Fire Bomb + Bounce Ice Bolt. Throw fire across incoming bullet lanes and use Steam Pop to punch an escape route. Strong against shooters. Requires attention to timing and sacrifices the raw damage of Flash Fry.

## Arena

### The Fizzworks

One fixed-screen laboratory. Use a 480 × 270 logical canvas, with the top 30 px reserved for status. The 448 × 224 combat floor spans x = 16–464 and y = 38–262. Use 16 px tiles, four animated corner pipes, wall shelves and a large brass bottler above the north edge. Start in the middle. All decoration stays outside the walkable rectangle.

The open floor keeps pursuit simple. Mix up visits through spawn direction, pack composition, fixture timing and draft sequence. No camera scrolling, destructible walls or navigation mesh. At each two-minute bell, light a new set of lamps and change the machine’s expression.

### Enemy roster

| Enemy | HP | Speed in px/s | Behavior and tell | XP |
|---|---:|---:|---|---:|
| Gloop | 24 | 32 | Squashes on each step, follows directly. Ideal chain fodder. | 1 |
| Cork Flea | 18 | 52 | Crouches 0.5 s, then dashes 65 px along a dotted warning. | 1 |
| Spitter | 36 | 28 | Holds about 105 px away. Cheeks inflate for 0.7 s before a straight shot every 3 s. | 2 |
| Kiln Crab | 95 | 21 | Ceramic shell halves initial direct hits. A reaction cracks it permanently. | 3 |
| Mop Mimic | 48 | 40 | Heads for the nearest patch. Raises mop for 0.8 s before eating one. Chase the player if none exist. | 2 |

Spitter shots travel at 78 px/s and vanish at the wall. All bodies can deal contact damage. Use slight separation between monsters so packs remain visible. Mop Mimics are capped at two. Their purpose is to make the player decide whether to cash out a chain early.

### Ten-minute schedule

Rates are intended spawns per second before the active cap. Randomize patches of pressure with equally budgeted groups of two to five. Skip excess spawns instead of queuing a burst. Multiply regular HP by 1 + 0.08 per full minute elapsed at spawn, then round to nearest integer.

| Clock | Rate / cap | Encounter |
|---|---|---|
| 0:00–1:00 | 0.55 / 12 | Teach the combo with Gloops. Guarantee opening sequence. |
| 1:00–2:00 | 0.8 / 18 | Introduce Cork Fleas from one marked edge. |
| 2:00–3:30 | 1.0 / 24 | Add Spitters, initially one at a time. |
| 3:30–5:00 | 1.15 / 30 | Kiln Crabs walk behind Gloop packs. |
| 5:00–6:30 | 1.3 / 36 | First Mop Mimic. Alternate large groups with quiet gaps. |
| 6:30–8:00 | 1.5 / 44 | Mix all types. Telegraph opposite-edge attacks. |
| 8:00–9:00 | 1.8 / 52 | Final rush. Stop spawning at 8:55 and sweep remaining pickups to player. |
| 9:00–10:00 | Boss | Clear regular enemies without kill rewards. Lock drafts. Defeat the bottler before the inspection bell. |

Regular spawns appear at a flashing vent at least 80 px away after 0.7 s warning. Recheck distance just before entry. If blocked, choose a different edge or skip. Never seal all four escape directions with a single attack.

### Boss • The Grand Bottler

A squat brass vending machine with wind-up arms, a pressure gauge for a face and a tiny **PASSED** stamp. It drops into the upper center at 9:00. Give it 1,600 HP as a first tuning target. Its broad base stays vulnerable, with one damage record per chain regardless of sprite size.

1. **100–60%** — Alternate a fan of five corks with a line of three warning circles that burst after one second. Leave 1.5 s between patterns. Every eight seconds, spill three connected Slime patches along a safe side. Any non-Slime flask can use them.
2. **60–25%** — Add two Gloops every six seconds and a slow, clearly marked sweep across one half of the floor. During recovery the machine opens its valve for two seconds and takes 50% more reaction damage.
3. **Below 25%** — The gauge rattles loose. Alternate fans and spills faster, with at least one second of recovery. Preserve telegraph lengths. No new attack to learn in the last seconds.

On victory, the machine stamps **PASSED** on its own forehead and collapses. On timeout, the inspector stamps **RETEST** on the results card. Both outcomes keep discoveries. Record timeout separately from losing all hearts.

## Progression

**During a run** keep recipes, XP, health, upgrades, score, enemies and the arena state. Start every new shift fresh. **Between runs** keep the journal, cosmetic unlocks, optional starting pairs, settings and statistics. No permanent damage grind.

| Achievement | Reward |
|---|---|
| Trigger Conductor | Journal opens to a diagram of the first reaction |
| Discover three reaction pairs | Allow Ice Bomb + Lightning Bolt starts |
| Discover six modified recipes | Allow Fire Bomb + Slime Bolt starts |
| Trigger an eight-patch chain | Animated bubbles on the starting apron |
| Defeat the Grand Bottler | Brass goggles and victory stamp |
| Discover all 36 modified recipes | Rainbow flask trim |

Every element and delivery is available in ordinary drafts from day one. Starting pairs are sidegrades. Journal pages show six reactions separately from the 36 recipe slots. Register a modified recipe on its first actual throw, even on a miss. Store stable IDs, for example `slime.bomb.lingering`. Hidden entries reveal two known parts and a silhouette for the missing part. A results card shows up to three new entries and a link to the rest.

**Score** — Award 10 points per regular kill, 25 for a Crab or Mimic instead, and 2,000 for boss victory. Each triggered chain grants 5 × length² points including single pops. Add 20 per whole second remaining on victory, 100 per remaining heart and 1 per unspent XP. Award chain credit once at reservation so terminal hits count. Show the breakdown including skips. Keep score local or personal until ranked validation exists.

### Screens and accessibility

- **Title** — Play, Continue when applicable, Journal, Settings and optional sign-in. A failed network request never blocks guest play.
- **HUD** — Hearts and dash readiness left, timer and boss warning center, flask icons and cooldown arcs right. Thin XP bar below. Put chain text at the final pop, capped to one large label at a time.
- **Draft** — Compare old and new recipe in place. Support 1/2/3, pointer and tap. Ignore fire inputs carried across the transition. Wait for release after selecting.
- **Pause** — Resume, controls, settings, save and exit, abandon with confirmation. Display save status and last successful sync.
- **Results** — Lead with “Passed”, “Out of hearts” or “Time’s up”. Include cause, build, best chain, journal additions, seed, score and Retry. Retry uses a fresh seed. Offer replay of the same seed separately.
- **Access** — Shape-code all elements. Add high contrast, reduced particles, no shake, no flashes, separate audio sliders, remapping, hold/toggle fire and optional aim assist. Use legible HTML menus, visible keyboard focus and touch targets of at least 44 CSS px. In portrait, keep menus usable and offer a rotate prompt for combat.

## Art

### Palette and hierarchy

| Color | Hex | Primary use |
|---|---|---|
| Ink | `#201B38` | Outlines, recesses, deep background |
| Purple | `#7746B8` | Machinery, architecture, shadow trim |
| Fire | `#FF6942` | Flame tails and embers |
| Ice | `#56CFF5` | Faceted crystals and frost |
| Poison | `#8CE84D` | Lime Slime in release, bubble motif |
| Lightning | `#FFD84A` | Jagged sparks and active seams |
| Arcane | `#F66CB5` | Magic accents, discovery stamp |
| Cream | `#FFF0CF` | Faces, highlights and readable text |

Keep the eight anchors. Use darker derived shades for the floor and pale tints for glints. When Poison arrives, give it angular acid drops and reserve round bubbles for Slime. Hostile bullets have a dark core, bright cream rim and pink ticks. Friendly projectiles have colored centers and a single ink edge. Keep enemy warnings above puddles, then characters, then hostile bullets. Decorative particles never cover a warning.

**Hero** — A tiny apprentice with a huge violet hat, cream goggles and two glass bottles swinging from a crooked belt. Keep a large cream face patch readable at native size. Tilt the hat on a dash. Eyes blink once after a big chain.

### Aseprite production list

| Source | Size | First animation pass |
|---|---|---|
| Apprentice | 24 × 24 | Idle 4, run 6, hurt 2, dash 3. Mirror horizontal facing. |
| Five enemies | 16 × 16 or 24 × 24 | Move 4, tell 2, hit flash in code, shared pop 4 |
| Bottler | 64 × 64 | Idle 4, attack 4, valve 3, breakdown 6 |
| Laboratory | 16 × 16 tiles | 4 floor variants, 8 borders/corners, 4 props, animated vent |
| Potion kit | 8 × 8 bottles, 16 × 16 icons | 3 delivery silhouettes, 4 glyphs, 3 modifiers, 12 passives |
| Effects | 32 × 32 | Splash 5, spark 4, frost 4, smoke 5, impact star 3 |
| HUD | 8–16 px | Hearts, cooldown mask, XP crystal, assist marker, stamp |

Draw the apprentice, Gloop, two bottle silhouettes and one floor first. Review a crowded native-scale screen before expanding. Keep editable `.aseprite` sources separate from generated PNG atlases and JSON frame tags. Use consistent feet pivots, transparent padding, nearest-neighbor sampling, integer positions at render time and no smoothing. Generate seams and circles in code. Blender is optional for reference renders of the Bottler.

**Art acceptance test** — Pause a late wave in grayscale at phone size. Find the hero, a safe path, the next hostile shot and the patch under the reticle within two seconds. If any disappear, simplify the floor and effects first.

## Sound

The laboratory should sound like a pinball machine with a plumbing problem. Use Stable Audio 3 Small for short source sounds during production. Trim, layer, pitch and normalize in REAPER. Keep originals, generation notes and export settings. Check asset usage terms before distributing. No generation during gameplay.

| Sound group | Count | Direction |
|---|---:|---|
| Throws and glass | 4 | Cork flick, short whoosh, two brittle impacts |
| Elements | 4 | Sticky plop, dry zap, warm puff, crystal tick |
| Reactions | 6 | A separate short accent for each pair |
| Player | 4 | Dash, hurt, pickup, heal |
| Enemies and boss | 5 | Pop, leap tell, spit tell, pressure hiss, breakdown |
| UI | 4 | Hover, select, discovery, results stamp |

**27 effects and two original music loops.** Start with a bouncy 150 BPM square-wave lead over a syncopated bass. Bring in a double-kick pattern when the Bottler appears. Keep the first loop under the title screen at reduced volume after user interaction. Let the victory stamp land in silence.

Raise successive pop sounds by two semitones per step up to one octave. On longer chains replay the top note with a bell accent at 8 and 12. Limit simultaneous pops to four voices, keep warning sounds audible and duck music briefly on a big chain. Provide visual equivalents for every cue.

## Engineering

### Suggested stack

Use TypeScript, Vite and Phaser 4 for browser presentation, a small engine-independent simulation for gameplay, IndexedDB for local saves, and Rails with PostgreSQL on the available server. Pin exact dependencies after verifying an empty browser build. Deliver versioned static assets separately from the API. Use the same origin for both where practical.

| Module | Owns |
|---|---|
| `sim/` | Fixed ticks, movement, cooldowns, collisions, AI, damage, score, victory |
| `content/` | Element, delivery, modifier, passive, encounter and enemy tables with stable IDs |
| `sim/reactions/` | Patch overlap queries, traversal, reserved pops, per-target hit limits |
| `client/` | Phaser scenes, input mapping, rendering, audio, DOM menus and responsive scaling |
| `persistence/` | Versioned snapshots, migrations, local transactions and sync outbox |
| `server/` | Accounts, save revisions, profile merge and later challenge services |
| `tests/` | Seeded scenarios, content matrix, save fixtures and browser smoke tests |

Run simulation at 60 ticks/s. A 0.05 s pop interval is three ticks. Accumulate elapsed time and cap catch-up work at five steps per frame. Pause on tab hide or sustained stalls. Resume without simulating missed time. Store timers as integer ticks. Sample input into movement, aim and action flags. Keep a stable entity order and separate seeded random streams for spawns and drafts. Cosmetic randomness must never change outcomes.

Use circle collisions, swept segment checks for fast bolts and a simple list of 40 patches. Profile before adding spatial indexing. Render from events such as `PatchCreated`, `ChainStarted`, `PatchPopped` and `RecipeDiscovered`. Dropping a particle cannot change combat. Reserve space for all scheduled pops. If cosmetic limits are reached, reduce trails and glints first.

### Example content record

```json
{
  "id": "slime.bomb.lingering",
  "element": "slime",
  "delivery": "bomb",
  "modifier": "lingering",
  "label": "Persistent Slime Bomb",
  "iconLayers": ["bottle_bomb", "glyph_bubbles", "badge_clock"]
}
```

Generate valid triples from the three registries. Store balance values once on components. Never hand-maintain 36 independent combat scripts. Validate unique IDs, art references, all six unordered reaction keys, child limits and cooldowns at build time.

### Browser budgets

These are acceptance targets, not measured results. Record device, browser, build and test seed with every performance report.

| Metric | Target and test |
|---|---|
| Initial transfer | ≤3 MB compressed through first control, defer music and boss-only art |
| Cold start | Playable within 4 s at 10 Mbps and 80 ms latency, test with empty cache |
| Restart | Under 500 ms from Retry to control on a warm build |
| Desktop | 60 fps target, 95th percentile frame time ≤18 ms during a 60 s stress wave |
| Mobile | Aim for 60 fps, maintain 30 fps in reduced-effects mode, 95th percentile ≤35 ms |
| Stress scene | 52 enemies, 40 patches, 60 hostile shots and repeated 12-pop chains |
| Resource lifetime | Ten restarts without accumulating listeners, timers, scenes, audio voices or retained entities |
| Save size | Aim below 128 KiB per active snapshot. Exclude graphics, audio and derived overlap data. |

Test Chromium and Firefox on Linux, Safari on iPhone and Chrome on a representative midrange Android device. Record untested targets explicitly. Test touch scrolling, interrupted audio, tab suspension, resize, device rotation, context menus and pointer cancellation. Support uninterrupted local play after the game has loaded. A fully offline cold launch needs a separate asset cache and is outside the first release.

## Cloud saves

**Local first.** Players can start as guests. Account sign-in enables cross-device resume. No gameplay action waits for a request. Keep the last known good snapshot until the replacement has been written and read successfully.

### Data and timing

| Record | Contents | Write policy |
|---|---|---|
| Profile | Discoveries, achievements, starting pairs, cosmetic unlocks, high scores | Local on unlock and results. Sync changed fields in background. |
| Active run | Run ID, schema and rules versions, seed and RNG states, tick, next IDs, player, build, draft offers, XP, enemies, projectiles, traps, pickups, boss, spawns, patches, hazards, pending chains and hit records | At completed ticks every 15 s, draft changes, pause and hide. Send latest local revision every 30 s and at safe checkpoints. |
| Run result | Run ID, outcome, score breakdown, discoveries, best chain, seed and rules version | Atomically mark run ended and remove its active slot. Queue one idempotent result. |
| Preferences | Input mappings, audio, display and assist | Keep device-specific settings local by default. |

A suspended draft restores the exact cards. A suspended chain restores remaining pops and damage limits. Rebuild spatial indexes on load. Resume paused with a countdown. Never rely on a final network request during tab close. Show **Saved locally**, **Syncing**, **Synced** or **Needs review** with timestamp. If local storage fails, keep the run playable, display a persistent warning and offer retry.

### Minimal server contract

| Request | Behavior |
|---|---|
| `GET /api/v1/save` | Return signed-in profile, active slot, revision, run status and server timestamp |
| `PUT /api/v1/save` | Submit snapshot, base revision and operation ID. Accept only the current revision, then increment it. |
| `POST /api/v1/runs/finish` | Record terminal result once per account and run ID. Clear only the matching active run. |
| `PATCH /api/v1/profile` | Union discovered IDs and unlocks, take maximum personal scores, deduplicate completed runs |

Use authenticated account ownership for every operation. Validate schema, allowed IDs, size and numeric ranges. Keep one active slot per account, a recovery copy and terminal run IDs. Apply revision changes transactionally. Never use a browser-supplied score as a verified ranked result.

### Conflicts and recovery

1. On sign-in, merge permanent guest discoveries by set union. When both sides have different active runs, show elapsed time, build, device and last save for each. Ask which to resume and keep the other as a recovery copy.
2. On a stale revision, return HTTP 409. Fetch the current slot and compare both histories. Never combine combat snapshots or silently replace newer progress. A finished run cannot be resurrected by an offline checkpoint.
3. Retry transient failures with backoff and coalesce redundant checkpoints. Never discard a pending terminal result. Flush the outbox in order on reconnect. Separate data by account and isolate guest saves on sign-out.
4. Migrate older schema fixtures before loading. Keep the original if migration fails. For incompatible gameplay versions, preserve the journal and offer a fresh run with a clear explanation. Avoid breaking live runs during routine balance patches.

**Must-pass scenarios** — Continue from desktop on phone, refresh during a draft, close during a chain, lose connectivity at victory, retry the same result twice, open two tabs, sign out on a shared device, restore a corrupt snapshot and resume after a schema upgrade.

## Production

### Milestones and exit criteria

Complete the smallest playable test before producing all the content. Each milestone should end with a browser build, a reproducible seed, test results and a short list of unresolved issues.

| Milestone | Deliverable | Exit criterion |
|---|---|---|
| 0 · Prove the reaction | 90-second room, one Gloop, two starting flasks, movement, dash, health, score, retry | At least 4 of 5 fresh testers deliberately repeat a three-patch chain within 90 seconds. |
| 1 · Prove the draft | Three-minute run, add Fire and Ice, six reactions, Bomb and Bolt, first three upgrade cards | Testers can describe how a choice changed their next attack. No invalid element pair. |
| 2 · Complete combat | Trap, all modifiers and passives, all five enemies, schedule and Bottler. See the [implementation brief](docs/milestone-2.md). | Every modified recipe is reachable. Three sample builds can finish a seeded run. |
| 3 · Finish presentation | Aseprite atlas, 27 effects, two music loops, HUD, touch, reduced effects and journal | Phone readability and input checks pass. Complete a full run without a mouse. |
| 4 · Persist progress | Local snapshots, guest mode, accounts, Rails sync, migrations and recovery | All save scenarios pass, including interrupted and conflicting writes. |
| 5 · Release candidate | Browser matrix, performance captures, balance, deployment and rollback rehearsal | No known save-loss or input-blocking issue. Publish a versioned build after release review. |

Design serializable state from milestone 0. Test a real touchscreen in milestone 1. Schedule cloud integration after the gameplay data has stabilized. If scope grows, cut extra cosmetics, decorative animations and alternate starters first. Keep the two-flask interaction, clear warnings, rapid retry and trustworthy saves.

### Playtest scorecard

- **Understanding** — Observe first intentional reaction and first repeat. Ask “What made that happen?” If players credit random explosions, strengthen seams and delay the first spark hint until two patches connect.
- **Agency** — Compare always holding both buttons against spacing throws deliberately on the same seed. A skilled setup should reach more enemies or score better. If holding both dominates, shorten isolated pop range before reducing all reaction damage.
- **Build diversity** — Log offers, picks, direct versus reaction damage and win rate by pair. Compare picks per offer. Investigate any passive taken on more than 70% of at least 30 offers.
- **Pacing** — Record first level time, drafts per minute, causes of death and boss time remaining. Aim for a first-wave clear by most beginners and a boss fight of 30–50 seconds for a practiced player.
- **Replay** — After a loss, watch whether players voluntarily retry and change their approach. Ask which build they want to try next.
- **Privacy** — Keep development traces local by default. Use anonymous playtest session IDs for shared reports and exclude account details.

### Automated checks

- Enumerate 36 modified recipes and 12 bases. Verify impact, expiry, child limits, journal IDs and cooldowns.
- Exercise each pair in both orders. Test tangent circles, disconnected groups, nearest-target ties, same-tick impacts, 13 connected patches, expiry on contact and a boss overlapping multiple pops.
- Record a seed and input stream. Compare final state before and after save/load at the same tick, including a pending trap, paused draft and boss phase transition.
- Generate 1,000 seeded drafts. Check for duplicate choices, illegal swaps, exhausted pools and impossible unlocks.
- Run desktop and touch smoke tests from title to play, pause, resume, death, retry and journal. Verify offline play, no leaked listeners and no uncaught browser errors.
- In CI run type checks, content validation, simulation tests, browser smoke tests, Rails request tests and a production build with asset-size reporting. Keep a separate manual device checklist.

### Development workflow

Use [Awesome GameDev Agent Skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills) as the shared development guide. Record the chosen revision in the repository. Route game tasks through its router and load only the guides relevant to the current milestone.

| Work | Suggested guides |
|---|---|
| First playable | `prototype-fast`, `game-loop`, `phaser-core`, `input-systems` |
| Runs and drafts | `roguelike`, `procedural-gen`, `game-feel` |
| Aseprite and audio | `create-game-assets`, `game-visuals`, `audio-design` |
| HUD and device testing | `game-ui-ux`, `web-game-playtest`, `performance-optimization` |
| Persistence and handoff | `save-systems`, `game-docs` |

Keep this document under version control. Give each coding task one observable goal, explicit exclusions and an acceptance test. Review combat changes with a seed and recording. Review art at gameplay size. Record balancing changes alongside their playtest evidence.

### Release and later updates

Serve hashed assets with a short-lived entry page, keep the previous build available and rehearse restoring a database backup in staging. Deploy backward-compatible save readers before new writers. Verify launch, cross-device continue and an offline finish against the deployed build. Roll back the client if critical errors rise, preserving newer save data.

1. **Daily Lab** — One shared seed, standard starting pair and pinned ruleset. Add ranked scores only after server replay validation and a retry policy are in place.
2. **Bad Chemistry** — Add Poison first, with a reaction for each existing element. Follow with Arcane, Cloud, Chain and Homing in separate testable updates. Expand the journal without invalidating the original completion badge.
3. **Weekly experiments** — Rotating rules such as extra bounces or vanishing puddles, plus shareable seed and build cards. Defer multiplayer, procedural worlds, shops, crafting inventories and 3D environments.

## First assignment

Copy the following brief into a fresh coding session with this document available.

> Build **Potion Panic milestone 0** as a small TypeScript and Phaser browser game. Use the project’s GameDev router. Create a fixed 480 × 270 arena with the approved palette. Use readable placeholder sprites, a 90-second timer and a repeatable seed. Implement WASD movement, mouse aim, left-held Slime Bomb, right-held or E Lightning Bolt, Space dash, pause and instant retry. Include only Gloops, five hearts, score and the Conductor reaction. Let players see landing circles, linked puddles and a traveling spark. Display the longest chain on the results screen.
>
> Separate simulation from presentation. Test the three-puddle example, disconnected patches, cooldowns, one-time consumption, damage caps, death and reset. Play it in a browser, capture a short demonstration or screenshots, and report what you tested and any unverified behavior. Include run and test commands. Leave out accounts, full menus, extra elements, the boss and final art. Stop after the playable prototype and its tests.
>
> The deciding question is whether somebody who just learned the trick immediately tries to make a bigger explosion.

**First design review** — If the answer is yes, proceed to the draft. If the answer is no, tune landing distance, patch lifetime, seam contrast and chain timing one at a time. Repeat the same room before adding more content.

