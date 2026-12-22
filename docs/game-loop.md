# Game loop, 2026-12-22

Arcade effort, 8 of 8 passes used. Bots played every pass: they compare builds, they do not judge fun.

| Pass | What play showed | Change | Result |
|---|---|---|---|
| 1 | Monsters died as they arrived | Kiln Crab: shell halves direct hits until a reaction cracks it | Kept |
| 2 | Five monsters in the first 30 s, and no climax | Quicker opening; two-sided "Last call" for the last 30 s | Kept: 15-23 monsters at 2:45, was 4-12 |
| 3 | A kill or a lost heart was a thin ring | Splats, white flash on struck monsters, shake on chains of 5+, 90 ms freeze when hurt | Kept; "reduce motion" turns off the shake, flashes and freeze, but not the splats |
| 4 | Silence | 15 synthesised cues, pops climbing with the chain, mute | Kept; nobody has listened yet |
| 5 | Nothing to beat; a draft opened 2 s before the end | Saved best score and chain; no draft in the last 12 s | Kept |
| 6 | Running without ever throwing won 12 of 12 runs | Monsters head the player off | Kept: 0 of 12 |
| 7 | On a phone the chain label covered the player, and old crystals looked like shots | Label steps aside, far crystals dim, flask label colours fixed | Kept |
| 8 | Hits came a second apart at the end | A hit shoved nearby monsters away | Reverted: no fewer repeat hits over 60 seeds |

An independent review then found, and these commits fixed: the end jingle repeating for as long as the
results were up, monsters turning their back on a player walking straight at them, and thin tests.

Difficulty now, from `PROBE=1 npx vitest run scripts/probe.test.ts` (60 seeds each): a bot reacting after
0.2 s passes 60, after 0.3 s 60, after 0.4 s 37, and one that never throws passes 1. The reviewer's own
bot, before the last fixes, found the game harder (59, 46 and 20), so trust the direction and not the numbers.

Not tried: Mop Mimics, heart drops, music, new art.
