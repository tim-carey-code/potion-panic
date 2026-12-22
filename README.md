# Potion Panic · milestone 0

A 90-second prototype of the reaction: throw slime, link the puddles, spark them.
Design: `Potion-Panic-Game-Plan.md`. Agent skills revision: `skills-lock.json`.

```sh
npm install
npm run dev        # http://localhost:5317  (add ?seed=1234 to repeat a room)
npm test           # simulation tests
npm run test:e2e   # browser smoke test (uses /usr/bin/chromium if present)
npm run build      # type check and production build into dist/
```

Controls: WASD/arrows move · mouse aim · left = Slime Bomb · right or E = Lightning Bolt ·
Space dash · Esc/P pause.

Layout: `src/sim/` is the fixed-tick rules with no Phaser import; `src/client/` draws it.

## Choices made where the plan was silent or out of scope
- A bolt flies to the landing circle, not past it (so the reticle stays truthful).
- Surviving 90 s counts as "Passed" and earns 100 per heart.
- No XP, drafts, heart drops or sound yet.
- Spawn rate steps from 0.55/s to 0.8/s at 1:00, as in the ten-minute schedule.

## Not yet verified
- **The exit criterion**: 4 of 5 fresh testers deliberately repeating a three-patch chain.
- Difficulty tuning beyond one playtest by the owner, who approved the gameplay as fun.
- Firefox, Safari, touch devices, frame-time budgets.
