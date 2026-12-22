# Milestone 1: prove the draft

Task brief for milestone 1 of `Potion-Panic-Game-Plan.md`.

**Goal.** A three-minute run in which choosing an upgrade card visibly changes the next attack.

## In scope
- Elements Slime, Lightning, Fire and Ice; deliveries Bomb and Bolt.
- All six reactions, resolved by the plan's "Resolution rules for implementation".
- Burn, slow, freeze (with immunity after thawing) and the Hot Jam hazard.
- XP crystals, drafts at 12 XP or 45 s, then 12 + 6n. Three cards, one reroll after the first
  draft, skip, keys 1/2/3, pointer and tap.
- First draft: Wide Mouth, Bounce on flask B, Running Shoes. Later drafts: one socket card,
  one passive, one wildcard. Socket cards swap an element or a delivery, or add Bounce.
- A 180 s round. After the first playtest ("definitely too easy", see `playtests/`), the Cork Flea
  and Spitter came forward from milestone 2, and spawns are faster than the plan's.
- Minimal landscape touch controls, so a real touchscreen can be tried (plan, "Milestones"):
  move and aim sticks, quick tap, Spark with its white target ring, Dash and Pause.

## Out of scope
Trap, Split, Lingering, the other ten passives, automatic flask B and optional desktop assist, Kiln Crab, Mop Mimic, the boss, hearts on the floor,
journal, sound, final art, settings, saves, portrait layout and its rotate prompt.

## Acceptance checks
1. Each of the six element pairs triggers its named reaction in both orders.
2. Damage, radius, status and bonus values match the plan's reaction table.
3. No draft ever offers a choice that leaves both flasks with the same element, a card that
   changes nothing, or a capped passive (checked over 1,000 seeded drafts).
4. The second draft offers Bounce if neither flask has it; the third offers a new element.
5. The same seed and inputs replay identically, including a save and load during a draft.
6. In the browser: a draft pauses the game, a fire or dash input carried into it picks nothing,
   and the chosen card changes the next throw.
7. A full 180 s run can finish as "Passed".

## Decisions where the plan is silent
- "First three upgrade cards" is read as the three-card draft, opening with the plan's three.
- Flasks "stay different" by element. Both may use the same delivery.
- Frozen Gloops cannot move but still hurt on contact.
- Burn ticks 4 damage once a second, three times. Reapplying restarts the three seconds.
- Steam Pop erases a Spitter's shot when the shot's centre is inside the pop's circle.
- A Cork Flea crouches within 75 px, locks its line then, dashes for 0.25 s and rests 1.2 s. A
  Spitter also locks its line when its cheeks start to swell. Freezing cancels either attack.
- A Spitter group has one Spitter; the rest are Gloops or Fleas.
- A Bolt Bounce jumps only if another Gloop is within 56 px; a Bomb Bounce always hops.

## Human checks
Not passed by automation. See `playtest-checklist.md`.
