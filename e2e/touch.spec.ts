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
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', points: [number, number, number][]) =>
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

  // A tap on the left half is the move stick, never a throw.
  const count = (await state(page)).patches.length;
  await touch('touchStart', [[4, 200, 200]]);
  await touch('touchEnd', []);
  await ticks(page, 30);
  expect((await state(page)).patches).toHaveLength(count);

  // A cancelled touch lets go of the stick.
  await touch('touchStart', [[5, 200, 250]]);
  await touch('touchMove', [[5, 260, 250]]);
  await ticks(page, 5);
  await touch('touchCancel', []);
  const still = (await state(page)).player.x;
  await ticks(page, 20);
  expect((await state(page)).player.x).toBe(still);

  // Spark fires flask B at the reachable puddle, not wherever A last aimed.
  await page.evaluate(() => {
    const s = (window as any).game.scene.getScene('play').state;
    s.enemies = [];
    s.patches = [{ id: 9999, element: 'slime', x: s.player.x - 60, y: s.player.y + 40, r: 20, born: s.tick, expires: s.tick + 240 }];
  });
  const popped = (await state(page)).chainsTriggered;
  await page.locator('#touch-spark').tap();
  await ticks(page, 40);
  expect((await state(page)).chainsTriggered).toBe(popped + 1);

  await page.locator('#touch-dash').tap();
  await ticks(page, 3);
  expect((await state(page)).player.dashCooldown).toBeGreaterThan(0);

  await page.locator('#touch-pause').tap();
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await expect(page.locator('#menu')).toContainText('Drag left to move');
  await page.getByRole('button', { name: 'Resume' }).tap();
  await expect(page.locator('#menu')).toBeHidden();

  // Cards can be tapped.
  await page.evaluate(() => { (window as any).game.scene.getScene('play').state.xp = 12; });
  await expect(page.locator('.card')).toHaveCount(3);
  await page.waitForTimeout(450);
  await page.getByRole('button', { name: /Running Shoes/ }).tap();
  await expect(page.locator('#menu')).toBeHidden();
  expect((await state(page)).passives.shoes).toBe(1);
  expect(errors).toEqual([]);
});

test('a mouse on a touch machine keeps the keyboard and returns to desktop mode', async ({ page }) => {
  await page.goto('/?seed=1234');
  await page.waitForFunction(() => (window as any).game?.scene.getScene('play')?.state?.tick > 5);
  await expect(page.locator('#touch-dash')).toBeVisible();
  const box = (await page.locator('#touch-dash').boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const mouse = (type: 'mousePressed' | 'mouseReleased') => cdp.send('Input.dispatchMouseEvent', {
    type, x: box.x + box.width / 2, y: box.y + box.height / 2, button: 'left', clickCount: 1,
  });
  await mouse('mousePressed');
  await mouse('mouseReleased');
  await expect(page.locator('#touch-dash')).toBeHidden();
  const x = (await state(page)).player.x;
  await page.keyboard.down('d');
  await ticks(page, 20);
  expect((await state(page)).player.x).toBeGreaterThan(x + 20);
});

for (const size of [{ width: 568, height: 320 }, { width: 667, height: 375 }]) {
  test(`draft cards fit and stay legible at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/?seed=1234');
    await page.waitForFunction(() => (window as any).game?.scene.getScene('play')?.state?.tick > 5);
    await page.evaluate(() => { (window as any).game.scene.getScene('play').state.xp = 12; });
    await expect(page.locator('.card')).toHaveCount(3);
    const fit = await page.evaluate(() => {
      const stage = document.getElementById('stage')!.getBoundingClientRect();
      const inside = [...document.querySelectorAll('#menu h1, #menu button')].every((e) => {
        const r = e.getBoundingClientRect();
        return r.top >= stage.top && r.bottom <= stage.bottom && r.left >= stage.left && r.right <= stage.right;
      });
      return { inside, font: parseFloat(getComputedStyle(document.querySelector('.card small')!).fontSize) };
    });
    await page.screenshot({ path: `test-results/10-small-${size.width}.png` });
    expect(fit.inside).toBe(true);
    expect(fit.font).toBeGreaterThanOrEqual(11);
  });
}
