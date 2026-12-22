import { expect, test, type Page } from '@playwright/test';

// Emulated touch only. A real phone is still a human check (docs/playtest-checklist.md).
test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

const state = (page: Page) => page.evaluate(() => (window as any).game.scene.getScene('play').state);
const ticks = async (page: Page, n: number) => {
  const target = (await state(page)).tick + n;
  await page.waitForFunction((t) => (window as any).game.scene.getScene('play').state.tick >= t, target);
};

test('two sticks move and throw at once, and the buttons work', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?seed=1234');
  await page.waitForFunction(() => (window as any).game?.scene.getScene('play')?.state?.tick > 5);
  await expect(page.locator('#hint')).toContainText('Drag right');

  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: [number, number, number][]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })) });

  const before = (await state(page)).player;
  await touch('touchStart', [[1, 200, 250]]);
  await touch('touchStart', [[1, 200, 250], [2, 600, 250]]);
  await touch('touchMove', [[1, 260, 250], [2, 600, 190]]);
  await ticks(page, 20);
  const during = await state(page);
  expect(during.player.x).toBeGreaterThan(before.x + 20);
  expect(during.shots.length + during.patches.length).toBeGreaterThan(0);
  await page.screenshot({ path: 'test-results/9-touch.png' });
  await touch('touchEnd', []);
  await ticks(page, 40);
  const rest = await state(page);
  await ticks(page, 40);
  expect((await state(page)).player.x).toBe(rest.player.x);
  expect((await state(page)).shots).toHaveLength(0);

  // A quick tap on the right half throws once.
  await page.evaluate(() => { (window as any).game.scene.getScene('play').state.patches = []; });
  await touch('touchStart', [[3, 600, 200]]);
  await touch('touchEnd', []);
  await ticks(page, 40);
  expect((await state(page)).patches).toHaveLength(1);

  // Spark fires flask B at that puddle: one puddle, one pop.
  const popped = (await state(page)).chainsTriggered;
  await page.locator('#touch-spark').tap();
  await ticks(page, 40);
  expect((await state(page)).chainsTriggered).toBe(popped + 1);

  await page.locator('#touch-dash').tap();
  await ticks(page, 3);
  expect((await state(page)).player.dashCooldown).toBeGreaterThan(0);

  await page.locator('#touch-pause').tap();
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).tap();
  await expect(page.locator('#menu')).toBeHidden();
  expect(errors).toEqual([]);
});
