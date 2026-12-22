# Human checks

None of these can be passed by automated tests. Tick them only after a person has done them.

## Milestone 0 exit criterion
- [ ] Four of five fresh testers deliberately repeat a three-patch chain.

## Milestone 1
- [ ] Choosing a card visibly changes the next fight.
- [ ] Each of the six reactions can be told apart without reading the label.
- [ ] Draft cards are understood without asking which element pairs with which.
- [ ] Difficulty: a new player is threatened but can reach 3:00. A scripted bot that circles the
      room finishes with all five hearts, so it may be too easy.
- [ ] Pacing: the scripted bot saw three drafts per run (45 s, about 1:30, about 2:30). Is that
      enough for a three-minute round?
- [ ] Real phone, landscape (`npm run dev -- --host`, then open the printed address): move, aim
      and Spark at the same time; buttons are reachable and do not hide the fight; text is legible.
      Only emulated touch has been tested.
- [ ] Small phone: cards and flask labels are readable. Portrait has no layout or rotate prompt yet.
- [ ] Touch button transparency: vent warnings stay visible under Spark and Dash.
- [ ] Firefox and Safari.
- [ ] Frame rate on a modest device.
