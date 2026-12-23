# Milestone 2: complete combat

**Goal.** Turn the three-minute slice into a full Fizzworks shift: draft a build, survive the waves, and defeat the Grand Bottler before the ten-minute bell. The [game plan](../Potion-Panic-Game-Plan.md#milestones-and-exit-criteria) owns the combat rules and the milestone exit criteria; this brief orders the work and says how to verify it.

**Entry.** Milestone 1 accepted by Tim on 2026-12-22: the updated phone build played much better, felt harder but fair, and he won on his first try. That is one returning player's result, not evidence for every item on the [human checklist](playtest-checklist.md).

## Starting point

Audit based on the phone-test checkout at `5c76826`. Before coding, verify that the latest merged `main` includes that build's changes and start from the verified base. Keep the playtest server on its current build while doing development elsewhere.

| Already in the build | Milestone 2 gap |
|---|---|
| Four elements, six reactions, Bomb and Bolt, Bounce, linked patches and seeded simulation | Trap, Split, Lingering; replace the Bounce-only flag with one modifier socket |
| Seeded draft bags, Wide Mouth, Running Shoes, reroll and skip | Ten more passives, legal paths to every recipe, complete and accurate card previews |
| Gloop, Cork Flea, Spitter, Kiln Crab, warning vents, HP scaling and opposite-edge pressure | Mop Mimic, heart drops and the full encounter schedule |
| Three-minute survival win, results and same-seed replay; landscape touch and reduced motion | Bottler fight, boss kill versus timeout versus death, combat feedback for new entities and attacks |

## Implementation order

### 1. Complete the recipe system

- In [potion content](../src/content/potions.ts), [state types](../src/sim/types.ts) and the [simulation](../src/sim/sim.ts), replace `bounce: boolean` with a nullable modifier ID. Snapshot the recipe and throw-derived stats so projectiles, traps and their children don't change when a later draft changes the flask. Use the existing delivery and reaction paths rather than one script per recipe.
- Implement Trap first, then Split and Lingering across all three deliveries using the [delivery](../Potion-Panic-Game-Plan.md#delivery-methods) and [modifier](../Potion-Panic-Game-Plan.md#modifiers) tables. Make trap arming/armed states and the actual trigger area readable. Traps only become patch fuel when they detonate; bolts cannot intercept an armed trap as a puddle.
- **Done when:** tests cover all 12 plain and 36 modified throws, including misses; Trap arms, proximity-triggers, times out and forces the oldest trap at the per-flask cap. Test Bounce re-arm, Split near walls, Lingering expiry, no grandchildren, and deterministic A/B and ID ordering for simultaneous impacts. Keep the existing chain reservation and hit caps.

### 2. Make every build obtainable in normal play

- Expand the [draft](../src/sim/draft.ts) and [card previews](../src/client/cards.ts) from the same registries. Keep the first offer and third-draft element rule; use the second-draft modifier guarantee when neither flask has one. Modifier swaps replace one socket, and all other sockets survive a swap. Explain the next throw in both card and HUD, including on touch.
- Implement the [twelve-passive table](../Potion-Panic-Game-Plan.md#twelve-passive-upgrades) in the systems that own each effect: throw and dash cooldowns, patch lifetime, pickup reach, health and damage, and reaction size, damage and chain credit. Apply Thick Syrup before Lingering; keep initial-hit boosts off child damage. Use player max health for skips, heals and the HUD.
- **Done when:** tests exercise each passive's effect and rank cap, and regress the 1,000-seed draft legality check (no duplicates, no no-ops or duplicate elements, legal fallback from exhausted bags). Record a reproducible legal draft-and-throw witness for each modified recipe, collectively across seeds, with no injected cards or forced flask state. Emit a stable recipe ID on the first actual throw this run, even on a miss; defer the journal UI and cross-run discoveries.

### 3. Build the nine-minute approach

- Add Mop Mimic in the [enemy rules](../src/sim/enemies.ts), with a visible 0.8 s mop tell and a cap of two including pending vents. **[ASSUMPTION]** Lock the nearest live patch by ID when the tell starts (oldest ID wins a tie); if it expires or is reserved by a chain first, the Mimic cannot eat it and must choose a new target. Without fuel it chases the player.
- Add the [heart-drop rule](../Potion-Panic-Game-Plan.md#starting-values) and wire the [ten-minute schedule](../Potion-Panic-Game-Plan.md#ten-minute-schedule) up to the boss handoff in [simulation tuning](../src/sim/constants.ts). Start with the plan's bands, keep the tested opening fixture and movement/attack tells, and switch the three-minute Last Call to the full-run rush. Keep warning distance and rechecks, cap live + warned enemies, skip excess budget, and count pending vents toward species caps. Tune the early bands if they lose the phone build's pacing rather than copying its compressed rates wholesale.
- **Done when:** seed tests cover roster introduction and caps, rerouted vents, the Mimic losing a patch to expiry or detonation, and drops at the regular-kill threshold with a floor cap and no pickup at full health. At 8:55, stop regular warnings and entries, including pending vents, and sweep pickups; at 9:00 clear remaining regular enemies without kill rewards. Check the actual collected XP and draft count against the [draft pacing target](../Potion-Panic-Game-Plan.md#the-draft) before locking wave rates.

### 4. Make the Grand Bottler determine the result

- Add a fixed-tick boss state and implement the [three phases](../Potion-Panic-Game-Plan.md#boss--the-grand-bottler), including Slime supplies, stagger protection and the open-valve reaction window. Start at the plan's 1,600 HP tuning target. Keep one hit ledger per boss per chain and use the normal per-chain hit cap. Lock new drafts during the fight; keep the damage-before-hostile-contact ordering.
- In the [game scene](../src/client/GameScene.ts), show phase/HP, legible attacks and boss timer using simple combat visuals and existing sound/feedback conventions. Finish as **Passed** only on a boss kill; distinguish **Time's up** at 10:00 from **Out of hearts**. Apply boss and time bonuses once, preserve the score breakdown, and keep fresh-seed Retry separate from Same seed. **[ASSUMPTION]** Resolve a killing hit on the bell tick before evaluating timeout, just as a boss kill wins a simultaneous lethal exchange.
- **Done when:** focused seeded tests cover all phase thresholds and tells, valve damage, crowd-control limits, boss cleanup and same-tick win precedence. Run browser checks for boss entry, draft lock, all three outcomes and retry. A jump-to-phase fixture may speed up those checks, but it is not proof of a full-run win.

### 5. Verify the whole shift and tune it

- **Reachability:** publish the 36 legal draft-and-throw witnesses from step 2. A constructed recipe test proves behavior, not that players can draft it.
- **Build viability:** get one recorded win per [sample build](../Potion-Panic-Game-Plan.md#three-builds-to-playtest)—Extension Cord, Freezer Aisle and Fire Marshal—from a normal fresh run. Record seed, build/commit, draft picks, input replay or recording, and boss time remaining. Require each named loadout and its listed signature passives before the fight. **[ASSUMPTION]** Different seeds are fine; a preloaded build, invulnerability or extra XP doesn't count. Use those only to diagnose balance separately. Target the plan's 30–50 s practiced boss clear without making passive kiting or holding both buttons a winning strategy.
- Run `npm test`, `npm run test:e2e` and `npm run build`. Adapt existing three-minute assertions rather than removing coverage. Require deterministic replay with identical seed, inputs and picks, including a trap waiting to arm and a boss phase transition. This is a simulation state check, not an in-game save feature.
- Do a full run in landscape on Tim's iPhone in Safari. Check that traps, Mimic tells and boss patterns are readable behind touch controls and active effects, that late fights stay responsive, and that pause/rotation resumes safely. Check the late-wave browser budget from the [game plan](../Potion-Panic-Game-Plan.md#browser-budgets); record the browser, device and seed, and label untested targets. Deliver a browser build, replay seeds, test results and any unresolved issues.

**Not in this milestone:** final atlas or effects pass, music, journal screens, long-term unlocks, new input modes, active-run saves or account sync. Keep the existing touch layout and reduced-motion behavior usable; change them here only where combat readability or control requires it.

## Results (2026-12-22)

Base: `5c76826` on `game-loop` with the milestone-2 working tree (uncommitted) on top. All three verification suites pass on the final tree: `npm test` (149 passed, 4 skipped), `npm run test:e2e` (36 passed, including three new boss specs in [e2e/boss.spec.ts](../e2e/boss.spec.ts): the Grand Bottler spawns at 9:00, XP cannot open a draft while it is on the floor, a killing run stamps Passed, Time's up wins if the machine survives the bell, and Same seed replays the seed from a clean shift), `npm run build` (dist/assets/index-BpvpHcMm.js, 1,608 kB / 435 kB gzip; the chunk-size warning is pre-existing).

### Reachability and build viability

- **36 modified recipes** are reachable through normal drafts and have been thrown in reproducible seeded runs by [tests/witnesses.test.ts](../tests/witnesses.test.ts) (legal draft, no injected cards or forced flask state, stable recipe IDs emitted on first throw). The 1,000-seed draft legality check is in the draft tests.
- **Sample-build wins**, one browser run per seed with [scripts/play.mjs](../scripts/play.mjs) picking drafts to hit the named loadout (no cheats, no preloaded builds, no invulnerability; the bot throws, dodges and dashes like a touch player). Each won run completes the required flasks and signature passives before the boss spawns at 9:00. Recorded clears land in the plan's 30–50 s band:

| Build | Seed | Result | Bell remaining | Hearts |
|---|---|---|---|---|
| Extension Cord | 2 | Passed | 39 s | 4 |
| Extension Cord | 3 | Passed | 40 s | 6 |
| Freezer Aisle | 1 | Passed | 44 s | 4 |
| Freezer Aisle | 2 | Passed | 45 s | 2 |
| Fire Marshal | 1 | Passed | 46 s | 6 |
| Fire Marshal | 2 | Passed | 45 s | 6 |
| Fire Marshal | 3 | Passed | 45 s | 5 |

Lost seeds (same bot, no tuning): Extension Cord seed 1 and Freezer Aisle seed 3 ran out of hearts before the boss. Environment: Playwright Chromium headless on the Linux dev machine; per-seed screenshots live in `test-results/builds/<build>/<seed>-*.png` with draft snapshots and end cards. Re-run any line as `node scripts/play.mjs <seed> test-results/builds/<build> - <build>`.

### Determinism

Two replay tests cover the plan's checkpoint states: the long-standing seed-replay test (with a save/load clone mid-run and mid-chain) and a new test that snapshots a trap between landing and arming and carries both copies through a boss phase transition to identical states ([tests/sim.test.ts](../tests/sim.test.ts)).

### Awaiting Tim, and unresolved

- **iPhone Safari landscape playtest is not done** — nobody has performed a real-device check yet. The production build is served at `http://192.168.1.160:4173` (also reachable over Tailscale at `http://100.88.231.90:4173`; both verified serving HTTP 200 on 2026-12-22 after the final build). On the phone: landscape, Safari, add-to-home or plain tab; after a loss the results card offers Same seed for replay.
- Bot-losing seeds 1/3 may be bot skill rather than balance; confirm pacing on the phone test.
- The bot's recorded clears (39–46 s remaining) sit in the middle of the target band, but a practiced human may clear faster; watch the boss fight length on the phone test.
- Bundle size warning is pre-existing (Phaser dominates the single chunk).
