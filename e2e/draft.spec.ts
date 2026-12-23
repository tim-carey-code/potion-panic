import { expect, test, type Page } from '@playwright/test';

const state = (page: Page) => page.evaluate(() => (window as any).game.scene.getScene('play').state);
const change = (page: Page, code: string) => page.evaluate(
  (body) => new Function('s', body)((window as any).game.scene.getScene('play').state), code);
const ticks = async (page: Page, n: number) => {
  const target = (await state(page)).tick + n;
  await page.waitForFunction((t) => (window as any).game.scene.getScene('play').state.tick >= t, target);
};
const move = (page: Page, x: number, y: number) => page.mouse.move(x * 2, y * 2);
const start = async (page: Page) => {
  await page.goto('/?seed=1234');
  await page.waitForFunction(() => (window as any).game?.scene.getScene('play')?.state?.tick > 5);
};

test('a draft pauses the game, ignores carried input and changes the next throw', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await start(page);
  await change(page, 's.player.invuln = 1e9;');

  // Fire, move and dash are all held when the draft opens.
  await move(page, 40, 150);
  await page.mouse.down();
  await page.keyboard.down('d');
  await page.keyboard.down('Space');
  await ticks(page, 15); // the dash itself finishes before the draft
  await change(page, 's.xp = 12;');
  await expect(page.getByRole('heading', { name: 'Pick an upgrade' })).toBeVisible();
  await expect(page.locator('.card b')).toHaveText(['Wide Mouth', 'Bounce on Flask B', 'Running Shoes']);
  const open = await state(page);
  await page.waitForTimeout(600);
  expect((await state(page)).tick).toBe(open.tick);

  // Releasing the held button and Space over the cards picks nothing.
  const card = (await page.locator('.card').first().boundingBox())!;
  await page.mouse.move(card.x + card.width / 2, card.y + card.height / 2);
  await page.mouse.up();
  await page.keyboard.up('Space');
  await page.keyboard.press('Space');
  await expect(page.locator('.card')).toHaveCount(3);
  await page.screenshot({ path: 'test-results/5-draft.png' });

  await page.keyboard.press('1'); // Wide Mouth
  await expect(page.locator('#menu')).toBeHidden();
  // D is still physically down, but has to be pressed again.
  await page.keyboard.down('d');
  await ticks(page, 20);
  expect((await state(page)).player.x).toBe(open.player.x);
  await page.keyboard.up('d');

  await change(page, 's.patches = [];');
  await move(page, 300, 150);
  await page.mouse.down();
  await page.mouse.up();
  await ticks(page, 30);
  expect((await state(page)).patches.at(-1).r).toBeCloseTo(23);
  expect(errors).toEqual([]);
});

test('Escape keeps the draft open, and keys 2 and 3 pick their cards', async ({ page }) => {
  await start(page);
  await change(page, 's.xp = 12;');
  await expect(page.locator('.card')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await expect(page.locator('.card')).toHaveCount(3);
  await page.waitForTimeout(450);
  await page.keyboard.press('2');
  await expect(page.locator('#menu')).toBeHidden();
  expect((await state(page)).flasks[1].modifier).toBe('bounce');

  await change(page, 's.xp = 18;');
  await expect(page.locator('.card')).toHaveCount(3);
  await page.waitForTimeout(450);
  const third = await page.locator('.card b').nth(2).textContent();
  const before = JSON.stringify([(await state(page)).flasks, (await state(page)).passives]);
  await page.keyboard.press('3');
  await expect(page.locator('#menu'), `card 3 was ${third}`).toBeHidden();
  const after = await state(page);
  expect(JSON.stringify([after.flasks, after.passives])).not.toBe(before);
});

test('a card click in the first moment is ignored, then a later click picks', async ({ page }) => {
  await start(page);
  await change(page, 's.xp = 12;');
  const bounce = page.getByRole('button', { name: /Bounce on Flask B/ });
  await bounce.click();
  await expect(page.locator('.card')).toHaveCount(3);
  await page.waitForTimeout(450);
  await bounce.click();
  await expect(page.locator('#menu')).toBeHidden();
  expect((await state(page)).flasks[1].modifier).toBe('bounce');
  await expect(page.locator('#flaskB')).toContainText('Lightning Bolt + Bounce');

  // The second draft has a reroll and a skip.
  await change(page, 's.xp = 18; s.player.hearts = 3;');
  await expect(page.getByRole('button', { name: 'Reroll' })).toBeVisible();
  await page.waitForTimeout(450);
  await page.getByRole('button', { name: 'Reroll' }).click();
  await expect(page.getByRole('button', { name: 'Reroll' })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/6-draft-two.png' });
  await page.waitForTimeout(450);
  await page.getByRole('button', { name: 'Skip (+1 heart)' }).click();
  await expect(page.locator('#menu')).toBeHidden();
  expect((await state(page)).player.hearts).toBe(4);
});

test('other elements draw, react by name, and the round ends as Passed', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page);
  await change(page, `s.player.invuln = 1e9; s.draftsTaken = 9;
    s.flasks[0] = { element: 'slime', delivery: 'bomb', modifier: null };
    s.flasks[1] = { element: 'fire', delivery: 'bolt', modifier: null };`);
  for (const x of [274, 306, 338]) {
    await move(page, x, 150);
    await page.mouse.down();
    await page.mouse.up();
    await ticks(page, 30);
  }
  await change(page, `s.flasks[0] = { element: 'ice', delivery: 'bomb', modifier: null };`);
  await move(page, 180, 200);
  await page.mouse.down();
  await page.mouse.up();
  await move(page, 338, 150);
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await expect(page.locator('#chain')).toHaveText('3× HOT JAM!');
  await page.screenshot({ path: 'test-results/7-hot-jam.png' });

  await change(page, 's.tick = 600 * 60 - 5;');
  await expect(page.getByRole('heading', { name: "Time's up" })).toBeVisible();
  await expect(page.locator('#menu')).toContainText('ten-minute bell');
  await page.screenshot({ path: 'test-results/8-passed.png' });
  expect(errors).toEqual([]);
});
