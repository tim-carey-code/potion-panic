import { expect, test, type Page } from '@playwright/test';

const finish = async (page: Page, kills: number, bestChain: number) => {
  await page.waitForFunction(() => (window as any).game?.scene.getScene('play')?.state?.tick > 5);
  await page.evaluate(([k, chain]) => {
    const s = (window as any).game.scene.getScene('play').state;
    s.score.kills = k;
    s.bestChain = chain;
    s.enemies = [];
    s.player.hearts = 1;
    s.bullets = [{ id: 9001, x: s.player.x, y: s.player.y, vx: 0, vy: 0 }];
  }, [kills, bestChain]);
  await expect(page.locator('#versus')).toBeVisible();
};

test('the results compare with the best run, which survives a reload', async ({ page }) => {
  await page.goto('/?seed=1');
  await finish(page, 500, 4);
  await expect(page.locator('#versus')).toHaveText('Your first score to beat');
  await page.reload();
  await finish(page, 450, 6);
  await expect(page.locator('#versus')).toHaveText('Best 500 · 50 short');
  await expect(page.locator('#menu')).toContainText('6 (new best)');
  await page.getByRole('button', { name: 'Retry' }).click();
  await finish(page, 620, 1);
  await expect(page.locator('#versus')).toHaveText('New best! Up 120');
  await page.screenshot({ path: 'test-results/14-best.png' });
});

test('a damaged saved best does not stop the game', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('potion-panic.best', '{oops'));
  await page.goto('/?seed=1');
  await finish(page, 100, 1);
  await expect(page.locator('#versus')).toHaveText('Your first score to beat');
});
