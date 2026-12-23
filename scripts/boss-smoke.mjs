// One-off boss smoke: time-jumps a real browser run to the fight and checks what the player
// would see — the landing, the banner, the telegraphs, phase colours and the sweep band.
//   node scripts/boss-smoke.mjs [seed=7] [out=test-results/boss-smoke]
import { existsSync } from 'node:fs';
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const seed = Number(process.argv[2] ?? 7);
const out = process.argv[3] ?? 'test-results/boss-smoke';
mkdirSync(out, { recursive: true });
const system = '/usr/bin/chromium';
const browser = await chromium.launch(existsSync(system) ? { executablePath: system } : {});
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://localhost:5400/?seed=${seed}`);
await page.waitForFunction(() => window.game?.scene.getScene('play')?.state);
const S = 'window.game.scene.getScene("play").state';
const act = (code) => page.evaluate(code);

// Jump to eight game-seconds before the bell, then let the real loop step the landing.
await act(`${S}.tick = 32400 - 480`);
// The guaranteed pre-boss draft stops the loop until a card is picked, like in play.
for (let i = 0; i < 10 && !(await act(`${S}.boss != null`)); i++) {
  if (await act(`!!${S}.draft`)) {
    await page.screenshot({ path: `${out}/0-draft.png` });
    await page.keyboard.press('Digit1');
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(1200);
}
await page.waitForTimeout(700);
await page.screenshot({ path: `${out}/1-land.png` });
const landed = await act(`(() => { const s = ${S};
  return { boss: !!s.boss, hp: s.boss?.maxHp, phase: s.boss?.phase, timer: document.getElementById('timer').textContent,
    banner: !document.getElementById('boss').hidden, text: document.getElementById('boss-sub').textContent,
    vents: s.vents.length, regulars: s.enemies.length, pattern: s.boss?.pattern?.kind ?? null }; })()`);
console.log('landed', JSON.stringify(landed));

// Force each telegraph briefly for the screenshot: fan, circles, sweep.
// Park the player away from the machine first, so the corks cannot hit (and flash) them.
await act(`${S}.player.x = 360; ${S}.player.y = 210; ${S}.player.invuln = 1e9`);
await act(`${S}.boss.pattern = { kind: 'fan', at: ${S}.tick + 40 }`);
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/2-fan.png` });
await act(`${S}.boss.pattern = null; ${S}.boss.sweep = { x: 240, at: ${S}.tick + 60, side: 'left' }`);
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/3-sweep.png` });
await act(`${S}.boss.sweep = null; ${S}.boss.pattern = { kind: 'circles', spots: [{ x: 240, y: 150 }, { x: 312, y: 150 }, { x: 168, y: 150 }], at: ${S}.tick + 30 }`);
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/4-circles.png` });

// Drop into phase 2: the urgent clock colour and the new banner line.
await act(`${S}.boss.hp = ${S}.boss.maxHp * 0.5; ${S}.boss.pattern = null`);
await page.waitForFunction(`${S}.boss.phase === 2`, null, { timeout: 10_000 });
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/5-phase2.png` });
const phase2 = await act(`(() => { const s = ${S};
  return { phase: s.boss.phase, timer: document.getElementById('timer').textContent,
    urgent: document.getElementById('timer').classList.contains('urgent'),
    text: document.getElementById('boss-sub').textContent, vents: s.vents.length }; })()`);
console.log('phase2', JSON.stringify(phase2));

// Phase 3 shows faster recovery and its own line.
await act(`${S}.boss.hp = 200; ${S}.boss.pattern = null`);
await page.waitForFunction(`${S}.boss.phase === 3`, null, { timeout: 10_000 });
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/6-phase3.png` });

console.log('phase3', await act(`${S}.boss.phase`));
console.log('errors', JSON.stringify(errors));
await browser.close();
