import { expect, test } from '@playwright/test';

test('a Flea and a Spitter warn, a shot flies, and the results name the culprit', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?seed=1234');
  await page.waitForFunction(() => (window as any).game?.scene.getScene('play')?.state?.tick > 5);
  await page.evaluate(() => {
    const s = (window as any).game.scene.getScene('play').state;
    const base = { hp: 999, act: 'walk', actUntil: 0, dirX: 1, dirY: 0, readyAt: 0, burnUntil: 0, burnAt: 0, chillUntil: 0, freezeUntil: 0, immuneUntil: 0, scorchAt: 0 };
    s.player.invuln = 1e9;
    s.vents = [];
    s.bullets = [{ id: 9003, x: 200, y: 100, vx: 0.2, vy: 0 }];
    s.enemies = [{ ...base, id: 9001, kind: 'flea', x: 180, y: 170 }, { ...base, id: 9002, kind: 'spitter', x: 340, y: 130 }];
  });
  const s = () => page.evaluate(() => (window as any).game.scene.getScene('play').state);
  await page.waitForFunction(() => (window as any).game.scene.getScene('play').state.enemies[0].act === 'tell');
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'test-results/13-enemies.png' });
  await page.waitForFunction(() => (window as any).game.scene.getScene('play').state.bullets.length > 1);

  await page.evaluate(() => {
    const s = (window as any).game.scene.getScene('play').state;
    s.enemies = [];
    s.player.invuln = 0;
    s.player.hearts = 1;
    s.bullets = [{ id: 9004, x: s.player.x, y: s.player.y, vx: 0, vy: 0 }];
  });
  await expect(page.getByRole('heading', { name: 'Out of hearts' })).toBeVisible();
  await expect(page.locator('#menu')).toContainText("A Spitter's shot got you");
  expect((await s()).bullets).toHaveLength(0);
  expect(errors).toEqual([]);
});
