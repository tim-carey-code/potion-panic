# Potion Panic · milestone 1

A three-minute run: throw potions, link the puddles, set them off, and pick upgrades that change
the next throw. Design: `Potion-Panic-Game-Plan.md`. Brief: `docs/milestone-1.md`. Agent skills
revision: `skills-lock.json`.

```sh
npm install
npm run dev        # http://localhost:5317  (add ?seed=1234 to repeat a room)
npm test           # simulation tests
npm run test:e2e   # browser tests (uses /usr/bin/chromium if present)
node scripts/play.mjs 1,2,3 test-results/play [touch]   # a bot plays; needs `npx vite --port 5400`
PROBE=1 npx vitest run scripts/probe.test.ts   # how often bots of different speeds pass
npm run build      # type check and production build into dist/
```

Controls: WASD/arrows move · mouse aim · left = flask A · right or E = flask B ·
Space dash · 1/2/3 pick a card · M sound · Esc/P pause.
Touch (landscape): left thumb anywhere on the left half moves · hold the big flask A button to
throw at the nearest monster, or drag it to aim by hand · the smaller flask button picks its own
target (white ring) · Dash and pause buttons. Held upright, a phone asks to be turned.

Layout: `src/content/` holds the potion tables, `src/sim/` the fixed-tick rules with no Phaser
import, and `src/client/` draws them.

## Choices made where the plan was silent or out of scope
- A bolt flies to the landing circle, not past it (so the reticle stays truthful).
- Surviving three minutes counts as "Passed" and earns 100 per heart.
- Monsters head off a walking player (`LEAD` in `src/content/enemies.ts`); the plan has them all chase
  directly, but then running in circles without ever throwing won every run.
- The last 30 seconds ("Last call") send groups from opposite sides at once.
- Sound effects are synthesised in `src/client/sound.ts`, not recorded as the plan suggests. No music yet.
- No heart drops, Mop Mimics or boss yet.
- See also "Decisions where the plan is silent" in `docs/milestone-1.md`.

## Not yet verified
Everything that needs a person is listed in `docs/playtest-checklist.md`.
