// Plays whole runs through the real keyboard and mouse, reacting late and aiming a little off.
// It is a bot: use it to compare builds and to collect screenshots, not to judge fun.
//   npx vite --port 5400 &   then   node scripts/play.mjs [seeds=1,2,3] [out=test-results/play] [touch]
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const seeds = (process.argv[2] ?? '1,2,3').split(',').map(Number);
const out = process.argv[3] ?? 'test-results/play';
const touch = process.argv[4] === 'touch';
mkdirSync(out, { recursive: true });
const system = '/usr/bin/chromium';
const browser = await chromium.launch(existsSync(system) ? { executablePath: system } : {});

async function play(seed) {
  const page = await browser.newPage(touch ? { viewport: { width: 734, height: 343 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:5400/?seed=${seed}`);
  await page.waitForFunction(() => window.game?.scene.getScene('play')?.state);
  await page.evaluate(() => {
    const scene = window.game.scene.getScene('play'), react = scene.react;
    window.log = [];
    scene.react = (e) => {
      if (['hurt', 'pop', 'dash'].includes(e.type)) window.log.push({ ...e, t: scene.state.tick / 60, by: scene.state.hurtBy });
      react.call(scene, e);
    };
  });
  const look = () => page.evaluate(() => {
    const s = window.game.scene.getScene('play').state;
    const at = ({ x, y, kind, act, dirX, dirY, vx, vy, element }) => ({ x, y, kind, act, dirX, dirY, vx, vy, element });
    return { t: s.tick / 60, p: s.player, e: s.enemies.map(at), b: s.bullets.map(at), q: s.patches.map(at), c: s.crystals.map(at), draft: !!s.draft, outcome: s.outcome, a: s.flasks[0].element };
  });
  // Thumbs as pointer events: 1 is the stick, 2 holds flask A, 3 taps B or Dash.
  const thumbs = (stick, hold, tap) => page.evaluate(([stick, hold, tap]) => {
    const w = window.thumbs ??= {};
    const send = (type, id, x, y) => (type === 'pointerdown' ? document.elementFromPoint(x, y) : window)
      .dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true }));
    const middle = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    if (!document.getElementById('menu').hidden) { w.stick = w.hold = false; return; }
    if (!w.stick) { send('pointerdown', 1, 120, 240); w.stick = true; }
    send('pointermove', 1, 120 + stick[0] * 40, 240 + stick[1] * 40);
    if (hold !== !!w.hold) { send(hold ? 'pointerdown' : 'pointerup', 2, ...middle('touch-a')); w.hold = hold; }
    if (tap) { send('pointerdown', 3, ...middle(tap)); send('pointerup', 3, ...middle(tap)); }
  }, [stick, hold, tap]);
  const down = new Set();
  const press = async (key, on) => {
    if (on === down.has(key)) return;
    if (on) down.add(key); else down.delete(key);
    await page.keyboard[on ? 'down' : 'up'](key);
  };
  const seen = [];
  const crowd = [];
  let nextShot = 15, spark = false, firing = false;
  for (;;) {
    const now = await look();
    if (now.outcome) break;
    if (now.draft) {
      for (const k of [...down]) await press(k, false);
      // A draft lets go of everything, so the thumbs have to press again.
      await page.evaluate(() => { for (const id of [1, 2]) window.dispatchEvent(new PointerEvent('pointerup', { pointerId: id, pointerType: 'touch' })); window.thumbs = {}; });
      await page.screenshot({ path: `${out}/${seed}-draft-${Math.round(now.t)}.png` });
      await page.waitForTimeout(900);
      await page.keyboard.press(`Digit${1 + (seed % 3)}`);
      await page.waitForTimeout(60);
      firing = false;
      await page.mouse.up();
      continue;
    }
    if (now.t >= nextShot) {
      await page.screenshot({ path: `${out}/${seed}-t${nextShot}.png` });
      crowd.push(now.e.length);
      nextShot += 15;
    }
    seen.push(now);
    while (seen.length > 1 && now.t - seen[1].t >= 0.2) seen.shift();
    const s = seen[0], me = now.p;
    // Steer to the middle, to crystals, and away from what was dangerous a moment ago.
    let mx = (240 - me.x) / 80, my = (150 - me.y) / 80;
    const pull = s.c.sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
    if (pull) { const d = Math.hypot(pull.x - me.x, pull.y - me.y) || 1; mx += (pull.x - me.x) / d; my += (pull.y - me.y) / d; }
    let close = false;
    for (const o of [...s.e, ...s.b]) {
      const dx = me.x - o.x, dy = me.y - o.y, d = Math.hypot(dx, dy) || 1;
      if (d < 26) close = true;
      if (d < 75) { mx += (dx / d) * (60 / d); my += (dy / d) * (60 / d); }
      const vx = o.vx ?? (o.act === 'tell' ? o.dirX : 0), vy = o.vy ?? (o.act === 'tell' ? o.dirY : 0), v = Math.hypot(vx, vy);
      if (v && d < 130 && dx * vx + dy * vy > 0) {
        const side = Math.sign(dx * -vy + dy * vx) || 1; // step off its line
        mx += (-vy / v) * side * 1.6; my += (vx / v) * side * 1.6;
      }
    }
    const near = s.e.sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
    if (touch) {
      const linked = s.q.filter((q) => q.element === s.a && Math.hypot(q.x - me.x, q.y - me.y) < 140).length >= 2;
      const d = Math.max(1, Math.hypot(mx, my));
      await thumbs([mx / d, my / d], !!near, close && !me.dashCooldown ? 'touch-dash' : linked && !me.cooldownB ? 'touch-b' : null);
      await page.waitForTimeout(30);
      continue;
    }
    await press('KeyD', mx > 0.35); await press('KeyA', mx < -0.35);
    await press('KeyS', my > 0.35); await press('KeyW', my < -0.35);
    if (close && !me.dashCooldown) await page.keyboard.press('Space');
    const fuel = s.q.filter((q) => q.element === s.a && Math.hypot(q.x - me.x, q.y - me.y) < 140);
    spark = !spark && fuel.length >= 2 && !me.cooldownB;
    const goal = spark ? fuel[0] : near;
    if (goal) await page.mouse.move((goal.x + Math.random() * 16 - 8) * 2, (goal.y + Math.random() * 16 - 8) * 2);
    if (spark) await page.keyboard.press('KeyE');
    if (!!near !== firing) { firing = !!near; await page.mouse[firing ? 'down' : 'up'](); }
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/${seed}-end.png` });
  const end = await page.evaluate(() => { const s = window.game.scene.getScene('play').state; return { outcome: s.outcome, t: Math.round(s.tick / 60), hearts: s.player.hearts, kills: s.kills, best: s.bestChain, chains: s.chainsTriggered, flasks: s.flasks.map((f) => `${f.element} ${f.delivery}${f.bounce ? '+b' : ''}`).join(', '), log: window.log }; });
  const { log, ...rest } = end;
  await page.close();
  return { seed, ...rest, crowd: crowd.join(' '), hits: log.filter((e) => e.type === 'hurt').map((e) => `${Math.round(e.t)}s ${e.by}`).join(', '), dashes: log.filter((e) => e.type === 'dash').length, errors };
}

for (const r of await Promise.all(seeds.map(play))) console.log(JSON.stringify(r));
await browser.close();
