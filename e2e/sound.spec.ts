import { expect, test } from '@playwright/test';

test('every cue makes a sound, none is too loud, and pops climb with the chain', async ({ page }) => {
  await page.goto('/');
  const levels = await page.evaluate(async () => {
    const { playCue } = await import(/* @vite-ignore */ '/src/client/sound.ts' as string);
    const render = async (cue: string, step = 0) => {
      const ctx = new OfflineAudioContext(1, 48000, 48000);
      playCue(ctx, ctx.destination, cue, 0, step);
      const data = (await ctx.startRendering()).getChannelData(0);
      let peak = 0, crossings = 0;
      for (let i = 1; i < data.length; i++) {
        peak = Math.max(peak, Math.abs(data[i]));
        if (data[i] > 0 !== data[i - 1] > 0) crossings++;
      }
      return { peak, crossings, tail: Math.abs(data[47999]) };
    };
    const out: Record<string, { peak: number; crossings: number; tail: number }> = {};
    for (const cue of ['throw', 'splash', 'pop', 'kill', 'crack', 'pickup', 'draft', 'pick', 'hurt', 'dash', 'fleaTell', 'spitterTell', 'lastCall', 'passed', 'lost']) out[cue] = await render(cue);
    out.topPop = await render('pop', 6);
    return out;
  });
  for (const [cue, { peak, tail }] of Object.entries(levels)) {
    expect(peak, cue).toBeGreaterThan(0.03);
    expect(peak, cue).toBeLessThan(0.8);
    expect(tail, cue).toBeLessThan(0.01);
  }
  expect(levels.topPop.crossings).toBeGreaterThan(levels.pop.crossings * 1.6);
});

test('sound can be turned off from the pause menu or with M, and stays off', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?seed=1');
  await page.waitForFunction(() => (window as any).game?.scene.getScene('play')?.state?.tick > 5);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Sound: on' }).click();
  await expect(page.getByRole('button', { name: 'Sound: off' })).toBeVisible();
  await page.reload();
  await page.waitForFunction(() => (window as any).game?.scene.getScene('play')?.state?.tick > 5);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Sound: off' })).toBeVisible();
  await page.keyboard.press('m');
  await expect(page.getByRole('button', { name: 'Sound: on' })).toBeVisible();
  expect(errors).toEqual([]);
});
