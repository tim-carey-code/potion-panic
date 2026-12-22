# Human checks

None of these can be passed by automated tests. Tick them only after a person has done them.

## Milestone 0 exit criterion
- [ ] Four of five fresh testers deliberately repeat a three-patch chain.

## Milestone 1
- [ ] Choosing a card visibly changes the next fight.
- [ ] Each of the six reactions can be told apart without reading the label.
- [ ] Draft cards are understood without asking which element pairs with which.
- [ ] Difficulty: a new player is threatened but can reach 3:00. Tim, 2026-12-21: failed at c420a99,
      "definitely too easy". Changed since; needs a new try.
- [ ] A Cork Flea's dash and a Spitter's shot can be seen coming and dodged, on a phone too.
- [ ] Hostile shots stand out from puddles and friendly throws.
- [ ] Pacing: is the number and timing of drafts right for a three-minute round?
- [ ] Real phone, landscape (`npm run dev -- --host`, then open the printed address): move, throw
      and Spark; all three right-hand buttons are comfortable for one thumb. Tim, 2026-12-21,
      iPhone 14 Pro: failed at c420a99 (did not fit, awkward). Changed since; needs a new try.
- [ ] Self-aiming flask A feels helpful, and dragging it to aim by hand is discoverable.
- [ ] The whole game is visible in iPhone Safari with its bars showing, and clear of the notch.
- [ ] Holding a button never brings up the iPhone text magnifier or menu.
- [ ] Small phone: cards and flask labels are readable.
- [ ] Turning the phone upright shows the "turn your phone" screen, and turning back shows the
      paused menu, where Resume continues.
- [ ] Touch button transparency: vent warnings stay visible under the buttons.
- [ ] Firefox and Safari.
- [ ] Frame rate on a modest device.

## Game loop, 2026-12-22 (details in docs/game-loop.md)
- [ ] The run feels threatening without feeling unfair, especially the last 30 seconds.
- [ ] Being headed off by monsters reads as clever, not as bad luck.
- [ ] A Kiln Crab makes you want to chain it, and its cracked shell is noticed.
- [ ] Every sound: none is annoying over a full run, and warnings can be heard in a crowd.
- [ ] Sound works on a real iPhone, including after a phone call or switching apps.
- [ ] The shake, flash and short freeze feel good, not nauseating.
- [ ] After a loss, you want to press Retry.
