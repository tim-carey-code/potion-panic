import { expect, test, type Page } from '@playwright/test';

const state = (page: Page) => page.evaluate(() => (window as any).game.scene.getScene('play').state);
const ticks = async (page: Page, n: number) => {
  const target = (await state(page)).tick + n;
  await page.waitForFunction(
    (t) => (window as any).game.scene.getScene('play').state.tick >= t, target);
};
/** Logical 480×270 coordinates to page pixels. */
const move = (page: Page, x: number, y: number) => page.mouse.move(x * 2, y * 2);

test('play, chain, pause, die, retry', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?seed=1234');
  await page.waitForFunction(() => (window as any).game?.scene.getScene('play')?.state?.tick > 5);
  await expect(page.locator('#hint')).toContainText('throw goo');

  // Three real clicks make three touching puddles.
  for (const x of [274, 306, 338]) {
    await move(page, x, 150);
    await page.mouse.down();
    await page.mouse.up();
    await ticks(page, 30);
  }
  expect((await state(page)).patches).toHaveLength(3);
  await expect(page.locator('#hint')).toContainText('Spark');
  await page.screenshot({ path: 'test-results/1-linked.png' });

  await move(page, 338, 150);
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await expect(page.locator('#chain')).toHaveText('3× CONDUCTOR!');
  await page.screenshot({ path: 'test-results/2-chain.png' });
  expect((await state(page)).bestChain).toBe(3);

  const x = (await state(page)).player.x;
  await page.keyboard.down('d');
  await ticks(page, 20);
  await page.keyboard.up('d');
  expect((await state(page)).player.x).toBeGreaterThan(x + 20);
  const beforeDash = (await state(page)).player.x;
  await page.keyboard.press('Space');
  await ticks(page, 12);
  expect((await state(page)).player.x).toBeCloseTo(beforeDash + 48, 0);

  await page.keyboard.press('Escape');
  const paused = (await state(page)).tick;
  await page.waitForTimeout(300);
  expect((await state(page)).tick).toBe(paused);
  await page.screenshot({ path: 'test-results/3-paused.png' });
  await page.getByRole('button', { name: 'Resume' }).click();
  await ticks(page, 5);
  expect((await state(page)).shots).toHaveLength(0); // the Resume click did not throw

  // Stand still until the Gloops win.
  await expect(page.getByRole('heading', { name: 'Out of hearts' })).toBeVisible({ timeout: 80_000 });
  await expect(page.locator('#best')).toHaveText('3');
  await page.screenshot({ path: 'test-results/4-results.png' });

  const started = Date.now();
  await page.getByRole('button', { name: 'Retry' }).click();
  await ticks(page, 1);
  expect(Date.now() - started).toBeLessThan(500);
  const fresh = await state(page);
  expect(fresh.player.hearts).toBe(5);
  expect(fresh.bestChain).toBe(0);
  expect(fresh.seed).not.toBe(1234);
  expect(errors).toEqual([]);
});

test('a single pop keeps the tutorial, and Space cannot skip the results', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?seed=1234');
  await page.waitForFunction(() => (window as any).game?.scene.getScene('play')?.state?.tick > 5);

  // One throw, one pop: bestChain 1, so the hints must not stop for good.
  await move(page, 274, 150);
  await page.mouse.down();
  await page.mouse.up();
  await ticks(page, 30);
  await move(page, 274, 150);
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await ticks(page, 30);
  expect((await state(page)).bestChain).toBe(1);
  await ticks(page, 30);
  await page.waitForFunction(() => (window as any).game.scene.getScene('play').state.tick > 8 * 60);
  await expect(page.locator('#hint')).toContainText('Make two puddles touch');

  // Drop to one heart and step onto a Gloop.
  await page.waitForFunction(
    () => (window as any).game.scene.getScene('play').state.enemies.length > 0, null, { timeout: 15_000 });
  await page.evaluate(() => {
    const s = (window as any).game.scene.getScene('play').state;
    s.player.hearts = 1;
  });
  // Space goes down during play and stays down through death.
  await page.keyboard.down('Space');
  await page.waitForFunction(() => {
    const s = (window as any).game.scene.getScene('play').state;
    if (s.enemies.length) { s.player.x = s.enemies[0].x; s.player.y = s.enemies[0].y; s.player.invuln = 0; }
    return s.outcome === 'hearts';
  }, null, { timeout: 30_000 });
  await page.waitForTimeout(800); // the 600 ms freeze plus the results menu
  await expect(page.getByRole('heading', { name: 'Out of hearts' })).toBeVisible();

  // Releasing it over the focused Retry button must not click it.
  await page.keyboard.up('Space');
  await page.waitForTimeout(200);
  await expect(page.getByRole('heading', { name: 'Out of hearts' })).toBeVisible();
  // A fresh tap must not click it either.
  await page.keyboard.press('Space');
  await page.waitForTimeout(200);
  await expect(page.getByRole('heading', { name: 'Out of hearts' })).toBeVisible();

  await page.getByRole('button', { name: 'Retry' }).click();
  await ticks(page, 1);
  expect((await state(page)).player.hearts).toBe(5);

  // After a results card, Space still works on the pause menu.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Resume' }).press('Space');
  await expect(page.locator('#menu')).toBeHidden();
  expect(errors).toEqual([]);
});

test('Space resumes from pause, and a lost keyup does not eat the next dash', async ({ page }) => {
  await page.goto('/?seed=1234');
  await page.waitForFunction(() => (window as any).game?.scene.getScene('play')?.state?.tick > 5);

  // Synthetic keydowns, so Playwright's own keyboard never thinks Space is held.
  const spaceDown = () => page.evaluate(() => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }));
  });
  await spaceDown();
  await ticks(page, 5);
  expect((await state(page)).player.dashCooldown).toBeGreaterThan(0);
  // The window loses focus while Space is down, so its keyup never arrives.
  await page.evaluate(() => { window.dispatchEvent(new Event('blur')); });
  // Resume by click: a Space press here would supply the missing keyup.
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.waitForFunction(
    () => (window as any).game.scene.getScene('play').state.player.dashCooldown === 0);

  await spaceDown();
  await ticks(page, 2);
  expect((await state(page)).player.dashCooldown).toBeGreaterThan(0);

  // A Space still held from play auto-repeats onto the menu and must not resume.
  await page.keyboard.down('Space');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Resume' }).focus();
  await page.keyboard.down('Space'); // Playwright marks this one as a repeat
  await page.keyboard.up('Space');
  await page.waitForTimeout(200);
  await expect(page.locator('#menu')).toBeVisible();

  // A fresh press on the pause menu still works as a button press.
  await page.getByRole('button', { name: 'Resume' }).press('Space');
  await expect(page.locator('#menu')).toBeHidden();
});
