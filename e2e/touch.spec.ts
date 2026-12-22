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
  await expect(page.locator('#stick')).toHaveClass('held');
  await expect(page.locator('#touch-a')).toHaveClass(/held/);
  expect((await centre(page, '#stick i'))[0]).toBeGreaterThan(50); // the knob follows the thumb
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
  // Every landing since the last call, relative to the player, who stands still.
  await page.evaluate(() => {
    const scene = (window as any).game.scene.getScene('play'), react = scene.react;
    (window as any).landings = [];
    scene.react = (e: any) => {
      if (e.type === 'impact') (window as any).landings.push({ dx: e.x - scene.state.player.x, dy: e.y - scene.state.player.y });
      react.call(scene, e);
    };
  });
  const landings = () => page.evaluate(() => (window as any).landings.splice(0) as { dx: number; dy: number }[]);

  // A quick tap throws once, at the Gloop on the left.
  await oneGloop(page, -90, 0);
  await touch('touchStart', [[1, x, y]]);
  await touch('touchEnd', []);
  await ticks(page, 60);
  const tap = await landings();
  expect(tap).toHaveLength(1);
  expect(tap[0].dx).toBeLessThan(-60);

  // A thumb that wobbles a little still aims itself.
  await oneGloop(page, -90, 0);
  await touch('touchStart', [[2, x, y]]);
  await touch('touchMove', [[2, x + 12, y]]);
  await ticks(page, 60);
  await touch('touchEnd', []);
  await ticks(page, 40);
  const wobble = await landings();
  expect(wobble.length).toBeGreaterThan(1);
  for (const l of wobble) expect(l.dx).toBeLessThan(-60);

  // Dragged up, every throw goes up, the first one included, and also while the thumb sweeps
  // back through the middle of the button.
  await oneGloop(page, -90, 0);
  await touch('touchStart', [[3, x, y]]);
  await touch('touchMove', [[3, x, y - 60]]);
  await ticks(page, 40);
  await touch('touchMove', [[3, x, y - 2]]);
  await ticks(page, 40);
  await touch('touchEnd', []);
  await ticks(page, 40);
  const manual = await landings();
  expect(manual.length).toBeGreaterThan(1);
  for (const l of manual) {
    expect(Math.abs(l.dx)).toBeLessThan(5);
    expect(l.dy).toBeLessThan(-15);
  }
  expect(manual[0].dy).toBeLessThan(-60);

  // A real thumb takes its time. The first throw still goes most of the way up. These events are
  // made in the page, at 60 a second: the browser's own test input only moves every 50 ms.
  for (const ms of [100, 200, 400, 700]) {
    await oneGloop(page, -90, 0);
    await page.evaluate(([x, y, ms]) => new Promise<void>((done) => {
      const send = (type: string, dy: number) => document.getElementById('touch-a')!.dispatchEvent(new PointerEvent(type, {
        pointerId: 77, pointerType: 'touch', clientX: x, clientY: y - dy, bubbles: true, cancelable: true }));
      send('pointerdown', 0);
      const start = performance.now();
      const timer = setInterval(() => {
        const t = performance.now() - start;
        send('pointermove', 60 * Math.min(1, t / ms));
        if (t < ms + 700) return;
        clearInterval(timer);
        send('pointerup', 60);
        done();
      }, 16);
    }), [x, y, ms]);
    await ticks(page, 40);
    const [first] = await landings();
    expect(Math.abs(first.dx), `${ms} ms drag`).toBeLessThan(5);
    expect(first.dy, `${ms} ms drag`).toBeLessThan(-60);
  }

  // A thumb that never rests still throws.
  await touch('touchStart', [[5, x, y]]);
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(20);
    await touch('touchMove', [[5, x + (i % 2) * 10, y - 50]]);
  }
  const restless = await landings();
  await touch('touchEnd', []);
  expect(restless.length).toBeGreaterThan(0);
});

test('holding flask B keeps firing', async ({ page }) => {
  await ready(page);
  const touch = await toucher(page);
  await touch('touchStart', [[1, ...await centre(page, '#touch-b')]]);
  for (let shot = 1; shot <= 2; shot++) {
    await page.evaluate(() => {
      const s = (window as any).game.scene.getScene('play').state;
      s.enemies = []; s.vents = [];
      s.patches = [{ id: 9999, element: 'slime', x: s.player.x - 60, y: s.player.y + 40, r: 20, born: s.tick, expires: s.tick + 240 }];
    });
    await page.waitForFunction((n) => (window as any).game.scene.getScene('play').state.chainsTriggered >= n, shot, { timeout: 3000 });
  }
  await touch('touchEnd', []);
});

test('the game stays centred on a tablet', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await ready(page);
  await expect(page.locator('#touch-a')).toBeVisible();
  const box = (await page.locator('#stage').boundingBox())!;
  expect(box.y).toBeCloseTo((768 - box.height) / 2, 0);
});

test('a second finger can use the menus, and a held stick does not outlive them', async ({ page }) => {
  await ready(page);
  const touch = await toucher(page);
  await oneGloop(page, 0, -100);
  await touch('touchStart', [[1, 100, 250]]);
  await touch('touchMove', [[1, 160, 250]]);
  await ticks(page, 5);
  await page.evaluate(() => { (window as any).game.scene.getScene('play').state.xp = 12; });
  await expect(page.locator('.card')).toHaveCount(3);
  await page.waitForTimeout(450);
  const card = await centre(page, '.card:last-child');
  await touch('touchStart', [[1, 160, 250], [2, ...card]]);
  await touch('touchEnd', [[2, ...card]]); // names the finger that lifts
  await expect(page.locator('#menu')).toBeHidden();
  const s = await state(page);
  expect(s.passives.shoes).toBe(1);
  await ticks(page, 20);
  expect((await state(page)).player.x).toBe(s.player.x);
  await touch('touchEnd', []);

  // A finger that slides off a button does not press it.
  await page.locator('#touch-pause').tap();
  const resume = await centre(page, '#menu button:first-child');
  await touch('touchStart', [[3, ...resume]]);
  await touch('touchMove', [[3, 10, 10]]);
  await touch('touchEnd', []);
  await expect(page.locator('#menu')).toBeVisible();
});

test('the page asks iPhone Safari for the visible area and no long-press menu', async ({ page }) => {
  await ready(page);
  await expect(page.locator('meta[name=viewport]')).toHaveAttribute('content', /viewport-fit=cover/);
  const css = await page.evaluate(() => [...document.styleSheets].flatMap((s) => [...s.cssRules]).map((r) => r.cssText).find((t) => t.startsWith('#stage {')));
  expect(css).toContain('dvh');
  await page.evaluate(() => window.addEventListener('touchstart', (e) => { (window as any).prevented = e.defaultPrevented; }));
  await page.locator('#touch-a').tap();
  expect(await page.evaluate(() => (window as any).prevented)).toBe(true);
});

const NOTCH = { left: 59, right: 59, top: 0, bottom: 21 };
for (const { insets, ...size } of [
  { width: 568, height: 320, insets: null }, { width: 734, height: 330, insets: null },
  { width: 852, height: 393, insets: null }, { width: 852, height: 340, insets: NOTCH }, { width: 852, height: 393, insets: NOTCH },
  { width: 760, height: 393, insets: NOTCH }, // squarer, so the notch limits the width
]) {
  test(`touch buttons are on screen and apart at ${size.width}x${size.height}${insets ? ' with a notch' : ''}`, async ({ page }) => {
    await page.setViewportSize(size);
    if (insets) await (await page.context().newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride' as any, { insets });
    await ready(page);
    const side = insets?.left ?? 0;
    const stage = (await page.locator('#stage').boundingBox())!;
    expect(stage.x).toBeGreaterThanOrEqual(side);
    expect(stage.x + stage.width).toBeLessThanOrEqual(size.width - side + 0.1);
    expect(stage.y + stage.height).toBeLessThanOrEqual(size.height + 0.1);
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
      expect(a.x - a.r, a.id).toBeGreaterThanOrEqual(side);
      expect(a.y - a.r, a.id).toBeGreaterThanOrEqual(0);
      expect(a.x + a.r, a.id).toBeLessThanOrEqual(size.width - side);
      expect(a.y + a.r, a.id).toBeLessThanOrEqual(size.height - (insets?.bottom ?? 0));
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
