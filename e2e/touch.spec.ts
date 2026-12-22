import { expect, test, type Page } from '@playwright/test';

// Emulated touch only. A real phone is still a human check (docs/playtest-checklist.md).
test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

const state = (page: Page) => page.evaluate(() => (window as any).game.scene.getScene('play').state);
const ticks = async (page: Page, n: number) => {
  const target = (await state(page)).tick + n;
  await page.waitForFunction((t) => (window as any).game.scene.getScene('play').state.tick >= t, target);
};

const ready = async (page: Page) => {
  await page.goto('/?seed=1234');
  await page.waitForFunction(() => (window as any).game?.scene.getScene('play')?.state?.tick > 5);
};
type Points = [number, number, number][];
const toucher = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page);
  return (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', points: Points) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })) });
};
const centre = async (page: Page, id: string): Promise<[number, number]> => {
  const box = (await page.locator(id).boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2];
};
/** One harmless Gloop at an offset from the player, and an empty floor. */
const oneGloop = (page: Page, dx: number, dy: number) => page.evaluate(([dx, dy]) => {
  const s = (window as any).game.scene.getScene('play').state;
  s.player.invuln = 1e9;
  s.patches = []; s.shots = []; s.vents = [];
  const e = s.enemies[0] ?? { id: 9000, kind: 'gloop', act: 'walk', actUntil: 0, dirX: 1, dirY: 0, readyAt: 0, scorchAt: 0, burnUntil: 0, burnAt: 0, chillUntil: 0, freezeUntil: 0, immuneUntil: 0 };
  s.enemies = [{ ...e, x: s.player.x + dx, y: s.player.y + dy, hp: 9999 }];
}, [dx, dy]);

test('left thumb moves while the right thumb throws, and the buttons work', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await ready(page);
  await expect(page.locator('#hint')).toContainText('Hold Slime');
  const touch = await toucher(page);
  const [ax, ay] = await centre(page, '#touch-a');

  // The move stick works from the side bar, outside the game picture.
  const stage = (await page.locator('#stage').boundingBox())!;
  expect(stage.x).toBeGreaterThan(30);
  await oneGloop(page, 0, -70);
  const before = (await state(page)).player;
  await touch('touchStart', [[1, 20, 250]]);
  await touch('touchStart', [[1, 20, 250], [2, ax, ay]]);
  await touch('touchMove', [[1, 80, 250], [2, ax, ay]]);
  await ticks(page, 30);
  const during = await state(page);
  expect(during.player.x).toBeGreaterThan(before.x + 20);
  expect(during.shots.length + during.patches.length).toBeGreaterThan(0);
  expect(await centre(page, '#stick')).toEqual([20, 250]);
  await page.screenshot({ path: 'test-results/9-touch.png' });
  await touch('touchEnd', []);
  await ticks(page, 40);
  const rest = await state(page);
  await ticks(page, 40);
  expect((await state(page)).player.x).toBe(rest.player.x);
  expect((await state(page)).shots).toHaveLength(0);

  // A tap on the left half is the move stick, never a throw.
  await page.evaluate(() => { (window as any).game.scene.getScene('play').state.patches = []; });
  await touch('touchStart', [[4, 200, 200]]);
  await touch('touchEnd', []);
  await ticks(page, 30);
  expect((await state(page)).patches).toHaveLength(0);

  // A cancelled touch lets go of the stick.
  await touch('touchStart', [[5, 200, 250]]);
  await touch('touchMove', [[5, 260, 250]]);
  await ticks(page, 5);
  await touch('touchCancel', []);
  const still = (await state(page)).player.x;
  await ticks(page, 20);
  expect((await state(page)).player.x).toBe(still);

  // Flask B fires at the reachable puddle, not wherever A last aimed.
  await page.evaluate(() => {
    const s = (window as any).game.scene.getScene('play').state;
    s.enemies = [];
    s.patches = [{ id: 9999, element: 'slime', x: s.player.x - 60, y: s.player.y + 40, r: 20, born: s.tick, expires: s.tick + 240 }];
  });
  const popped = (await state(page)).chainsTriggered;
  await page.locator('#touch-b').tap();
  await ticks(page, 40);
  expect((await state(page)).chainsTriggered).toBe(popped + 1);

  await page.locator('#touch-dash').tap();
  await ticks(page, 3);
  expect((await state(page)).player.dashCooldown).toBeGreaterThan(0);

  await page.locator('#touch-pause').tap();
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await expect(page.locator('#menu')).toContainText('Left thumb moves');
  await expect(page.locator('#touch-a')).toBeHidden();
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

test('the throw button aims itself, and by hand when dragged', async ({ page }) => {
  await ready(page);
  const touch = await toucher(page);
  const [x, y] = await centre(page, '#touch-a');
  const landed = async () => {
    await page.waitForFunction(() => (window as any).game.scene.getScene('play').state.patches.length > 0);
    const s = await state(page);
    return { dx: s.patches[0].x - s.player.x, dy: s.patches[0].y - s.player.y };
  };

  // A quick tap throws once, at the Gloop on the left.
  await oneGloop(page, -90, 0);
  await touch('touchStart', [[1, x, y]]);
  await touch('touchEnd', []);
  expect((await landed()).dx).toBeLessThan(-60);
  await ticks(page, 40);
  expect((await state(page)).patches).toHaveLength(1);

  // A thumb that wobbles a little still aims itself.
  await oneGloop(page, -90, 0);
  await touch('touchStart', [[2, x, y]]);
  await touch('touchMove', [[2, x + 15, y]]);
  expect((await landed()).dx).toBeLessThan(-60);
  await touch('touchEnd', []);
  await ticks(page, 40);

  // Dragged up, it lands above the player whatever the Gloop does.
  await touch('touchStart', [[3, x, y]]);
  await touch('touchMove', [[3, x, y - 60]]);
  await ticks(page, 40);
  await oneGloop(page, -90, 0);
  const manual = await landed();
  await touch('touchEnd', []);
  expect(manual.dy).toBeLessThan(-60);
  expect(Math.abs(manual.dx)).toBeLessThan(5);
});

for (const size of [{ width: 568, height: 320 }, { width: 734, height: 330 }, { width: 852, height: 393 }]) {
  test(`touch buttons are on screen and apart at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await ready(page);
    await page.screenshot({ path: `test-results/11-buttons-${size.width}.png` });
    const boxes = await page.evaluate(() => [...document.querySelectorAll('#touch button, #stick')].map((e) => {
      const r = e.getBoundingClientRect();
      return { id: e.id, x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2 };
    }));
    expect(boxes).toHaveLength(5);
    // The pause button covers no HUD text, and no button covers the hint.
    const covered = await page.evaluate(() => {
      const hit = (a: Element, b: Element) => {
        const p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
        return p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom;
      };
      const texts = [...document.querySelectorAll('#hud > span, #hint')];
      return [...document.querySelectorAll('#touch button, #stick')].flatMap((b) => texts.filter((t) => hit(b, t)).map((t) => `${b.id} over ${t.id}`));
    });
    expect(covered).toEqual([]);
    for (const [i, a] of boxes.entries()) {
      expect(a.r, a.id).toBeGreaterThanOrEqual(22);
      expect(a.x - a.r, a.id).toBeGreaterThanOrEqual(0);
      expect(a.y - a.r, a.id).toBeGreaterThanOrEqual(0);
      expect(a.x + a.r, a.id).toBeLessThanOrEqual(size.width);
      expect(a.y + a.r, a.id).toBeLessThanOrEqual(size.height);
      for (const b of boxes.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.id} ${b.id}`).toBeGreaterThan(a.r + b.r);
    }
  });
}

test('an upright phone asks to be turned and keeps the game paused', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 659 });
  await page.goto('/?seed=1234');
  await expect(page.getByRole('heading', { name: 'Turn your phone sideways' })).toBeVisible();
  await page.waitForFunction(() => (window as any).game?.scene.getScene('play')?.state);
  await page.screenshot({ path: 'test-results/12-upright.png' });
  const tick = (await state(page)).tick;
  await page.waitForTimeout(300);
  expect((await state(page)).tick).toBe(tick);

  await page.setViewportSize({ width: 852, height: 393 });
  await expect(page.locator('#rotate')).toBeHidden();
  await page.getByRole('button', { name: 'Resume' }).tap();
  await ticks(page, 5);

  // Turning it upright mid-fight pauses again.
  await page.setViewportSize({ width: 393, height: 659 });
  await expect(page.locator('#rotate')).toBeVisible();
  await expect(page.locator('#menu')).toBeVisible();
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
