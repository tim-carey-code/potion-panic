// Plays whole runs through the real keyboard and mouse, reacting late and aiming a little off.
// It is a bot: use it to compare builds and to collect screenshots, not to judge fun.
//   npx vite --port 5400 &   then   node scripts/play.mjs [seeds=1,2,3] [out=test-results/play] [touch] [build=cord|freezer|marshal]
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const seeds = (process.argv[2] ?? '1,2,3').split(',').map(Number);
const out = process.argv[3] ?? 'test-results/play';
const touch = process.argv[4] === 'touch';

// The three sample builds. Targets are [element, delivery, modifier] per flask.
const BUILDS = {
  cord: { name: 'Extension Cord', t: { 0: ['slime', 'bomb', 'lingering'], 1: ['lightning', 'bolt', 'bounce'] }, passives: ['syrup', 'mix'] },
  freezer: { name: 'Freezer Aisle', t: { 0: ['ice', 'trap', 'split'], 1: ['lightning', 'bomb', 'lingering'] }, passives: [] },
  marshal: { name: 'Fire Marshal', t: { 0: ['fire', 'bomb', 'split'], 1: ['ice', 'bolt', 'bounce'] }, passives: [] },
};
const buildName = process.argv[5] && (process.argv[5].startsWith('build=') ? process.argv[5].slice(6) : process.argv[5]);
const build = buildName ? BUILDS[buildName] : undefined;
if (buildName && !build) { console.error(`unknown build ${buildName}`); process.exit(2); }
const RANKS = { specs: 1, crew: 1 };
const SURVIVAL = ['flask', 'specs', 'soles', 'shoes', 'mitts', 'glass', 'bang', 'cork', 'wide', 'crew'];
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
    const boss = s.boss ? {
      x: s.boss.x, y: s.boss.y, hp: s.boss.hp,
      pattern: s.boss.pattern ? { kind: s.boss.pattern.kind, at: s.boss.pattern.at, spots: s.boss.pattern.spots } : null,
      sweep: s.boss.sweep ? { x: s.boss.sweep.x } : null,
    } : null;
    return { t: s.tick / 60, p: s.player, e: s.enemies.map(at), b: s.bullets.map(at), q: s.patches.map(at), c: s.crystals.map(at), draft: !!s.draft, boss, outcome: s.outcome, a: s.flasks[0].element };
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
  const picks = [];
  let nextShot = 15, spark = false, firing = false;
  for (;;) {
    const now = await look();
    if (now.outcome) break;
    if (now.draft) {
      for (const k of [...down]) await press(k, false);
      // A draft lets go of everything, so the thumbs have to press again.
      await page.evaluate(() => { for (const id of [1, 2]) window.dispatchEvent(new PointerEvent('pointerup', { pointerId: id, pointerType: 'touch' })); window.thumbs = {}; });
      await page.screenshot({ path: `${out}/${seed}-draft-${Math.round(now.t)}.png` });
      if (build) {
        await pickForBuild(page, build, picks, now.t);
      } else {
        await page.waitForTimeout(900);
        await page.keyboard.press(`Digit${1 + (seed % 3)}`);
        await page.waitForTimeout(60);
      }
      firing = false;
      await page.mouse.up();
      continue;
    }
    if (build && !build.done && now.boss) {
      const st = await page.evaluate(() => {
        const s = window.game.scene.getScene('play').state;
        return { flasks: s.flasks.map((f) => [f.element, f.delivery, f.modifier]), passives: s.passives };
      });
      const ok = [0, 1].every((f) => st.flasks[f].every((v, slot) => v === build.t[f][slot]))
        && build.passives.every((p) => st.passives[p] >= 1);
      if (!ok) {
        await page.close();
        return { seed, aborted: 'loadout', flasks: st.flasks.map((f) => f.join('.')).join(' · '), passives: st.passives, picks: picks.join(' | ') };
      }
      picks.push(`${Math.round(now.t)}s loadout complete`);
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
    const pull = now.boss ? null : s.c.sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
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
    // Boss tactics: hold under the machine so chain pops reach it, dodge its marks.
    let bossAim = null;
    if (now.boss) {
      mx += (240 - me.x) / 60; my += (205 - me.y) / 60;
      if (now.boss.sweep && Math.abs(me.x - now.boss.sweep.x) < 55) {
        mx += (now.boss.sweep.x < me.x ? 1 : -1) * 2.5;
      }
      if (now.boss.pattern?.spots) {
        for (const spot of now.boss.pattern.spots) {
          const d = Math.hypot(spot.x - me.x, spot.y - me.y) || 1;
          if (d < 46) { mx += ((me.x - spot.x) / d) * 1.8; my += ((me.y - spot.y) / d) * 1.8; }
        }
      }
      bossAim = { x: 240 + Math.random() * 24 - 12, y: 132 + Math.random() * 10 };
    }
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
    const goal = spark ? fuel[0] : bossAim ?? near;
    if (goal) await page.mouse.move((goal.x + Math.random() * 16 - 8) * 2, (goal.y + Math.random() * 16 - 8) * 2);
    if (spark) await page.keyboard.press('KeyE');
    const wantFiring = now.boss ? true : !!near;
    if (wantFiring !== firing) { firing = wantFiring; await page.mouse[firing ? 'down' : 'up'](); }
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/${seed}-end.png` });
  const end = await page.evaluate(() => {
    const s = window.game.scene.getScene('play').state;
    return { outcome: s.outcome, t: Math.round(s.tick / 60), hearts: s.player.hearts, kills: s.kills, best: s.bestChain, chains: s.chainsTriggered, flasks: s.flasks.map((f) => `${f.element} ${f.delivery}${f.modifier ? '+' + f.modifier : ''}`).join(', '), passives: s.passives, score: s.score, log: window.log };
  });
  const { log, ...rest } = end;
  await page.close();
  return { seed, ...rest, build: build?.name, crowd: crowd.join(' '), hits: log.filter((e) => e.type === 'hurt').map((e) => `${Math.round(e.t)}s ${e.by}`).join(', '), dashes: log.filter((e) => e.type === 'dash').length, picks: picks.join(' | '), errors };
}

/** Pick the offer card that best advances the build; reroll once, else skip. */
async function pickForBuild(page, build, picks, t) {
  for (;;) {
    const st = await page.evaluate(() => {
      const s = window.game.scene.getScene('play').state;
      return { cards: s.draft?.cards, flasks: s.flasks.map((f) => [f.element, f.delivery, f.modifier]), passives: s.passives, rerolls: s.rerolls };
    });
    if (!st.cards) return;
    const need = (slot, f) => st.flasks[f][slot] !== build.t[f][slot];
    const needPieces = [0, 1].some((f) => [0, 1, 2].some((slot) => need(slot, f)))
      || build.passives.some((p) => st.passives[p] < 1);
    let best = 0, bi = -1;
    st.cards.forEach((id, i) => {
      const [kind, f, v] = id.split(':');
      let sc = 0;
      if (kind === 'modifier' || kind === 'element' || kind === 'delivery') {
        const slot = kind === 'modifier' ? 2 : kind === 'element' ? 0 : 1;
        if (need(slot, Number(f)) && v === build.t[f][slot]) sc = 2;
      } else if (build.passives.includes(kind)) {
        sc = st.passives[kind] < 1 ? 1.5 : 0.5;
      } else if (!needPieces && SURVIVAL.includes(kind) && st.passives[kind] < (RANKS[kind] ?? 2)) {
        sc = 0.5;
      }
      if (sc > best) { best = sc; bi = i; }
    });
    if (bi >= 0) {
      picks.push(`${Math.round(t)}s card${bi + 1} ${st.cards[bi]}`);
      await page.keyboard.press(`Digit${bi + 1}`);
      await page.waitForTimeout(150);
      return;
    }
    if (needPieces && st.rerolls > 0) {
      picks.push(`${Math.round(t)}s reroll`);
      await page.getByText('Reroll').first().click();
      await page.waitForTimeout(300);
      continue;
    }
    picks.push(`${Math.round(t)}s skip`);
    await page.locator('button', { hasText: 'Skip' }).first().click();
    await page.waitForTimeout(150);
    return;
  }
}

for (const r of await Promise.all(seeds.map(play))) console.log(JSON.stringify(r));
await browser.close();
