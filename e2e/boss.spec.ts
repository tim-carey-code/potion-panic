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

/** Hand the state to the last half-second before the boss handoff, with a complete loadout. */
const beforeBoss = async (page: Page) => {
  await start(page);
  await change(page, `s.player.invuln = 1e9; s.tick = 540 * 60 - 12;
    s.flasks[0] = { element: 'slime', delivery: 'bomb', modifier: 'lingering' };
    s.flasks[1] = { element: 'lightning', delivery: 'bolt', modifier: 'bounce' };`);
  await move(page, 240, 205);
  // Jumping past 8:55 can hand the sweep's XP to one last draft. The game eats
  // clicks that land within ~half a second of the draft opening (carried-input
  // guard), so let the guard window pass before picking the first card.
  const menu = page.locator('#menu');
  if (await menu.isVisible()) {
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: /^1 / }).first().click();
    await expect(menu).toBeHidden();
  }
};

test('the boss enters at 9:00, drafts stay locked, and a killing run ends as Passed', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await beforeBoss(page);
  await ticks(page, 20);
  await expect.poll(() => state(page).then((s: any) => !!s.boss)).toBe(true);

  // Drafts are locked while the machine is on the floor: XP cannot open one.
  await change(page, 's.xp = 12;');
  await page.mouse.down();
  await ticks(page, 90);
  await expect(page.locator('#menu')).toBeHidden();
  expect((await state(page)).draft).toBeNull();

  // A fixture shortens the fight; the real full-run wins are recorded separately.
  // Nothing fires on its own in the browser, so hold the trigger on the machine.
  const target = await state(page);
  await page.mouse.move(target.boss.x * 2, target.boss.y * 2);
  await page.mouse.up();
  await change(page, 's.boss.hp = 1;');
  await page.mouse.down();
  await expect.poll(() => state(page).then((s: any) => s.outcome)).toBe('passed');
  await expect(page.getByRole('heading', { name: 'Passed' })).toBeVisible({ timeout: 60_000 });
  const s = await state(page);
  expect(s.boss.hp).toBeLessThanOrEqual(0);
  expect(s.score.boss).toBe(2000);
  expect(errors).toEqual([]);
});

test("Time's up beats the machine if it survives the bell", async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await beforeBoss(page);
  await ticks(page, 20);
  await expect.poll(() => state(page).then((s: any) => !!s.boss)).toBe(true);
  // Hide in a corner and stop firing so the machine can take the bell intact.
  await page.mouse.up();
  await change(page, 's.player.x = 60; s.player.y = 60; s.boss.hp = s.boss.maxHp;');
  await change(page, 's.tick = 600 * 60 - 30;');
  await expect(page.getByRole('heading', { name: "Time's up" })).toBeVisible();
  expect((await state(page)).boss).not.toBeNull();
  expect(errors).toEqual([]);
});

test('Same seed after a boss win replays the same seed from a clean shift', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await beforeBoss(page);
  await ticks(page, 20);
  await expect.poll(() => state(page).then((s: any) => !!s.boss)).toBe(true);
  await page.mouse.down();
  await change(page, 's.boss.hp = 1;');
  const target = await state(page);
  await page.mouse.move(target.boss.x * 2, target.boss.y * 2);
  await expect.poll(() => state(page).then((s: any) => s.outcome)).toBe('passed');
  await expect(page.getByRole('heading', { name: 'Passed' })).toBeVisible({ timeout: 60_000 });
  const seed = (await state(page)).seed;
  await page.getByRole('button', { name: 'Same seed' }).click();
  await expect(page.locator('#menu')).toBeHidden();
  await ticks(page, 20);
  const s = await state(page);
  expect(s.seed).toBe(seed);
  expect(s.boss).toBeNull();
  expect(s.tick).toBeLessThan(60 * 5);
  expect(s.flasks.map((f: any) => f.element)).toEqual(['slime', 'lightning']);
  expect(errors).toEqual([]);
});
