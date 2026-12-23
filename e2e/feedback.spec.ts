import { expect, test, type Page } from '@playwright/test';

/** Counts sounds made and reads the master volume. */
const listen = (page: Page) => page.addInitScript(() => {
  const w = window as any;
  w.sounds = 0;
  const osc = AudioContext.prototype.createOscillator, noise = AudioContext.prototype.createBufferSource, gain = AudioContext.prototype.createGain;
  AudioContext.prototype.createOscillator = function () { w.sounds++; return osc.call(this); };
  AudioContext.prototype.createBufferSource = function () { w.sounds++; return noise.call(this); };
  AudioContext.prototype.createGain = function () { const g = gain.call(this); w.master ??= g; w.audio = this; return g; };
});
const ready = (page: Page) => page.waitForFunction(() => (window as any).game?.scene.getScene('play')?.state?.tick > 5);
const sounds = (page: Page) => page.evaluate(() => (window as any).sounds);
/** A struck crab, and a shot on the player. Reads the scene in the same frame the heart goes. */
const hurt = (page: Page) => page.evaluate(() => new Promise<any>((done) => {
  const g = (window as any).game.scene.getScene('play'), s = g.state, react = g.react;
  g.react = (e: any) => {
    react.call(g, e);
    if (e.type !== 'hurt') return;
    g.react = react;
    const cam = g.cameras.main;
    const now = { shake: cam.shakeEffect.isRunning, flash: cam.flashEffect.isRunning, freeze: g.freeze, bits: g.bits.length };
    done(now);
  };
  s.bullets = [{ id: 9001, x: s.player.x, y: s.player.y, vx: 0, vy: 0 }];
}));
/** The tint of a monster in the frame after it loses health. */
const strike = (page: Page) => page.evaluate(() => new Promise<number>((done) => {
  const g = (window as any).game.scene.getScene('play'), s = g.state;
  s.vents = [];
  s.enemies = [{ id: 901, kind: 'crab', x: 100, y: 100, hp: 95, act: 'walk', actUntil: 0, dirX: 1, dirY: 0, readyAt: 1e9, burnUntil: 0, burnAt: 0, chillUntil: 0, freezeUntil: 0, immuneUntil: 0, scorchAt: 0, shell: true }];
  g.render(0);
  s.enemies[0].hp = 80;
  g.render(0);
  done(g.monsters.get(901).tintMode);
}));

test('a throw, a hit and the last call are heard, and muting silences them', async ({ page }) => {
  await listen(page);
  await page.goto('/?seed=1');
  await ready(page);
  await page.mouse.click(600, 300);
  await page.waitForFunction(() => (window as any).audio?.state === 'running');
  await page.mouse.click(600, 300);
  await page.waitForFunction(() => (window as any).sounds > 0);
  expect(await page.evaluate(() => (window as any).master.gain.value)).toBeGreaterThan(0.3);
  await page.waitForTimeout(600);

  let before = await sounds(page);
  await hurt(page);
  expect(await sounds(page)).toBeGreaterThan(before);
  await page.waitForTimeout(400);

  before = await sounds(page);
  await page.evaluate(() => { const s = (window as any).game.scene.getScene('play').state; s.player.invuln = 1e9; s.draftsTaken = 9; s.bestChain = 0; s.tick = 480 * 60 - 3; });
  await expect(page.locator('#last-call')).toBeVisible();
  await expect(page.locator('#hint')).toBeEmpty();
  expect(await sounds(page)).toBeGreaterThan(before);

  await page.keyboard.press('m');
  await expect(page.locator('#toast')).toHaveText('Sound: off');
  expect(await page.evaluate(() => (window as any).master.gain.value)).toBe(0);
  await expect(page.locator('#toast')).toBeEmpty();
});

test('losing a heart shakes, flashes and holds the game for a moment', async ({ page }) => {
  await page.goto('/?seed=1');
  await ready(page);
  expect(await strike(page)).toBe(1);
  const now = await hurt(page);
  expect(now).toMatchObject({ shake: true, flash: true });
  expect(now.freeze).toBeGreaterThan(50);
  expect(now.bits).toBeGreaterThan(5);
});

test('reduced motion turns off the shake, flashes and freeze', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?seed=1');
  await ready(page);
  expect(await strike(page)).toBe(0);
  const now = await hurt(page);
  expect(now).toMatchObject({ shake: false, flash: false, freeze: 0 });
});

test('the chain label keeps off the player, even for a pop by the wall', async ({ page }) => {
  await page.goto('/?seed=1');
  await ready(page);
  for (const [x, y, popX, popY] of [[150, 150, 30, 156], [240, 60, 240, 66], [330, 250, 450, 256], [240, 55, 240, 38]]) {
    const clear = await page.evaluate(([x, y, popX, popY]) => {
      const g = (window as any).game.scene.getScene('play');
      Object.assign(g.state.player, { x, y });
      g.react({ type: 'pop', reaction: 'conductor', x: popX, y: popY, r: 30, index: 11, size: 12 });
      const box = document.getElementById('chain')!.getBoundingClientRect(), px = x * 2, py = y * 2;
      return box.right < px - 10 || box.left > px + 10 || box.bottom < py - 16 || box.top > py + 10;
    }, [x, y, popX, popY]);
    expect(clear, `player ${x},${y}`).toBe(true);
  }
});
