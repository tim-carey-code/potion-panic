import Phaser from 'phaser';
import { ENEMIES, FLEA, MOP, SPITTER } from '../content/enemies';
import { ELEMENTS, REACTIONS, TRAP } from '../content/potions';
import { sparkTarget } from '../sim/assist';
import { maxHearts } from '../sim/health';
import { BOMB_FLIGHT, BOSS, BOSS_AT, CHAIN, CRYSTAL, FLOOR, LAST_CALL, PATCH, PLAYER, ROUND_TICKS, TPS, sec } from '../sim/constants';
import { chooseCard, draftCost, rerollDraft, skipDraft } from '../sim/draft';
import { touching } from '../sim/reactions/patches';
import { VENTS, aimPoint, createState, makePotion, step, totalScore } from '../sim/sim';
import type { Element, EnemyKind, GameEvent, Patch, State } from '../sim/types';
import { speedFactor } from '../sim/status';
import { makeTextures } from './art';
import { loadBest, saveBest } from './best';
import { SYMBOL, cardText, recipe } from './cards';
import { createInput } from './input';
import { createSound } from './sound';

const INK = 0x201b38, PURPLE = 0x7746b8, CREAM = 0xfff0cf, LIME = 0x8ce84d, BOLT = 0xffd84a, FIRE = 0xff6942, ICE = 0x56cff5, PINK = 0xff6fae;
const COLOR: Record<Element, number> = { slime: LIME, lightning: BOLT, fire: FIRE, ice: ICE };
const SPLAT: Record<EnemyKind, number> = { gloop: LIME, flea: FIRE, spitter: PURPLE, crab: CREAM, mop: CREAM };
/** The game holds still this long when a heart is lost. Presses made meanwhile still count. */
const HURT_FREEZE_MS = 90;
/** Shorter chains happen every second or so, and must not rattle the screen. */
const SHAKE_CHAIN = 5;
/** A draft ignores presses this long, so a click meant for the fight picks nothing. */
const CARD_DELAY_MS = 400;
const STEP_MS = 1000 / TPS;

const el = (id: string) => document.getElementById(id)!;
const onTouch = () => document.body.classList.contains('touch');
const newSeed = () => (Math.random() * 1e9) >>> 0;

export default class GameScene extends Phaser.Scene {
  state!: State;
  private controls!: ReturnType<typeof createInput>;
  private floor!: Phaser.GameObjects.Graphics;
  private bossG!: Phaser.GameObjects.Graphics;
  private top!: Phaser.GameObjects.Graphics;
  private hero!: Phaser.GameObjects.Image;
  private monsters = new Map<number, Phaser.GameObjects.Image>();
  private effects: { x: number; y: number; r: number; color: number; life: number }[] = [];
  private bits: { x: number; y: number; vx: number; vy: number; color: number; life: number }[] = [];
  /** Health last drawn, and how long to stay white after losing some. */
  private struck = new Map<number, { hp: number; flash: number }>();
  private freeze = 0;
  private toastTimer = 0;
  private best = loadBest();
  private sfx = createSound();
  private calm = matchMedia('(prefers-reduced-motion: reduce)');
  private accumulator = 0;
  private paused = false;
  private menuDelay = 0;
  private chainTimer = 0;
  private threwA = false;
  private cardsReadyAt = 0;
  /** Ticks the boss banner stays up after it lands or enters a new phase. */
  private bossBanner = 0;

  constructor() {
    super('play');
  }

  create() {
    makeTextures(this);
    this.drawRoom();
    this.floor = this.add.graphics().setDepth(1);
    this.bossG = this.add.graphics().setDepth(2);
    this.hero = this.add.image(0, 0, 'apprentice').setDepth(3);
    this.top = this.add.graphics().setDepth(4);
    this.controls = createInput(el('stage'), () => this.setPaused(!this.paused), () => this.state);
    window.addEventListener('keydown', (e) => {
      const index = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
      if (index >= 0 && !e.repeat) this.pickCard(index);
      if (e.code === 'KeyM' && !e.repeat) this.toggleSound();
    });
    window.addEventListener('blur', () => this.setPaused(true));
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.setPaused(true); });
    // Held upright, a phone shows only the "turn your phone" screen.
    const upright = matchMedia('(orientation: portrait) and (pointer: coarse) and (max-width: 600px)');
    upright.addEventListener('change', () => { if (upright.matches) this.setPaused(true); });
    const fromUrl = new URLSearchParams(location.search).get('seed');
    this.restart(fromUrl === null ? newSeed() : Number(fromUrl) >>> 0);
    if (upright.matches) this.setPaused(true);
  }

  restart(seed: number) {
    this.state = createState(seed);
    for (const sprite of this.monsters.values()) sprite.destroy();
    this.monsters.clear();
    this.effects = [];
    this.bits = [];
    this.struck.clear();
    this.freeze = 0;
    this.best = loadBest();
    this.accumulator = 0;
    this.paused = false;
    this.menuDelay = 0;
    this.chainTimer = 0;
    this.threwA = false;
    this.controls.clear();
    this.cameras.main.resetFX();
    el('menu').hidden = true;
    el('chain').textContent = '';
    (document.activeElement as HTMLElement | null)?.blur();
    this.render(0);
  }

  update(_time: number, delta: number) {
    if (this.paused) return;
    if (this.freeze > 0) {
      this.freeze -= delta;
      return;
    }
    // At most five catch-up steps; anything longer is dropped, not simulated.
    this.accumulator = Math.min(this.accumulator + delta, STEP_MS * 5);
    while (this.accumulator >= STEP_MS && !this.state.draft && !this.state.outcome) {
      this.accumulator -= STEP_MS;
      const events = step(this.state, this.controls.sample());
      for (const event of events) this.react(event);
      if (this.state.tick === BOSS_AT) this.sfx.play('phase'); // the machine lands with a klaxon
      if (this.state.tick === LAST_CALL) this.sfx.play('lastCall');
      if (this.state.outcome) this.sfx.play(this.state.outcome === 'passed' ? 'passed' : 'lost');
    }
    this.render(delta);
    if (this.state.draft && el('menu').hidden) this.showDraft();
    // Freeze for a moment on the final frame before the results card.
    if (this.state.outcome && el('menu').hidden) {
      this.menuDelay += delta;
      if (this.menuDelay > 600) this.showResults();
    }
  }

  setPaused(paused: boolean) {
    // A draft has already stopped the game, and resuming must not dismiss it.
    if (this.state.outcome || this.state.draft || paused === this.paused) {
      if (paused) this.controls.clear();
      return;
    }
    this.paused = paused;
    this.controls.clear();
    if (!paused) {
      el('menu').hidden = true;
      (document.activeElement as HTMLElement | null)?.blur();
      return;
    }
    const [a, b] = this.state.flasks.map((f) => ELEMENTS[f.element].name);
    const help = onTouch()
      ? `Left thumb moves · hold ${a} to throw, drag it to aim · ${b} aims itself`
      : 'WASD move · mouse aim · Space dash · M sound · Esc/P pause';
    this.showMenu(`<h1>Paused</h1><p>${help}</p>`, [
      ['Resume', () => this.setPaused(false)],
      ['Restart', () => this.restart(newSeed())],
      [this.soundLabel(), () => this.toggleSound()],
    ]);
    el('menu').querySelector('.row')!.lastElementChild!.id = 'sound';
  }

  private showMenu(html: string, actions: [string, () => void][]) {
    const menu = el('menu');
    menu.innerHTML = `${html}<div class="row"></div>`;
    delete menu.dataset.guard;
    for (const [label, action] of actions) {
      const button = document.createElement('button');
      button.textContent = label;
      button.onclick = action;
      menu.querySelector('.row')!.append(button);
    }
    menu.hidden = false;
    menu.querySelector('button')!.focus();
  }

  private showDraft() {
    const s = this.state;
    this.controls.clear();
    this.accumulator = 0;
    this.cardsReadyAt = performance.now() + CARD_DELAY_MS;
    const ready = () => performance.now() >= this.cardsReadyAt;
    const actions: [string, () => void][] = [];
    if (s.rerolls > 0) actions.push(['Reroll', () => { if (ready() && rerollDraft(s)) this.showDraft(); }]);
    const skip = s.player.hearts < maxHearts(s) ? 'Skip (+1 heart)' : 'Skip (+100)';
    actions.push([skip, () => { if (ready()) { skipDraft(s); this.closeDraft(); } }]);
    this.showMenu('<h1>Pick an upgrade</h1><div class="cards"></div>', actions);

    const menu = el('menu');
    menu.dataset.guard = '';
    s.draft!.cards.forEach((id, i) => {
      const card = cardText(s, id);
      const line = (v: typeof card.before) => `<span class="${v.element ?? ''}">${v.text}</span>`;
      const button = document.createElement('button');
      button.className = 'card';
      button.innerHTML = `<kbd>${i + 1}</kbd><b>${card.title}</b>${line(card.before)}<span>↓</span>${line(card.after)}<small>${card.detail}</small>`;
      button.onclick = () => this.pickCard(i);
      menu.querySelector('.cards')!.append(button);
    });
    menu.querySelector<HTMLButtonElement>('.card')!.focus();
  }

  private pickCard(index: number) {
    if (!this.state.draft || performance.now() < this.cardsReadyAt) return;
    if (!chooseCard(this.state, index)) return;
    this.sfx.play('pick');
    this.closeDraft();
  }

  private closeDraft() {
    this.controls.clear();
    el('menu').hidden = true;
    (document.activeElement as HTMLElement | null)?.blur();
  }

  private showResults() {
    const s = this.state;
    const title = s.outcome === 'passed' ? 'Passed' : s.outcome === 'retest' ? "Time's up" : 'Out of hearts';
    const seconds = Math.floor(s.tick / TPS);
    const why = s.outcome === 'passed' ? 'The Grand Bottler stamped PASSED.'
      : s.outcome === 'retest' ? 'The inspector stamped RETEST at the ten-minute bell.'
        : `${s.hurtBy === 'shot' ? "A Spitter's shot" : s.hurtBy === 'cork' ? 'A cork'
          : s.hurtBy === 'burst' ? 'A warning circle' : s.hurtBy === 'sweep' ? 'The valve sweep'
            : `A ${ENEMIES[s.hurtBy ?? 'gloop'].name}`} got you at ${seconds} s.`;
    const score = totalScore(s);
    const old = saveBest({ score, chain: s.bestChain });
    const beaten = score > old.score;
    const short = old.score - score;
    const versus = beaten ? (old.score ? `New best! Up ${score - old.score}` : 'Your first score to beat')
      : short ? `Best ${old.score} · ${short} short` : score ? 'Level with your best' : 'No points this time';
    const parts = ['kills', 'chains', 'hearts', 'skips', 'xp', 'boss', 'time'] as const;
    const breakdown = parts.filter((k) => s.score[k]).map((k) => `${k} ${s.score[k]}`).join(' + ');
    this.showMenu(
      `<h1>${title}</h1>
       <p>${why}</p>
       <p class="total">${score}</p>
       <p id="versus"${beaten ? ' class="beaten"' : ''}>${versus}</p>
       <p>Longest chain: <strong id="best">${s.bestChain}</strong>${s.bestChain > old.chain && old.chain ? ' (new best)' : ''} · Chains: ${s.chainsTriggered}</p>
       <p>${recipe(s.flasks[0])} · ${recipe(s.flasks[1])}</p>
       <p class="small">${breakdown || 'No points'} · Seed ${s.seed}</p>`,
      [['Retry', () => this.restart(newSeed())], ['Same seed', () => this.restart(s.seed)]],
    );
    el('menu').dataset.guard = '';
  }

  private toggleSound() {
    this.sfx.toggle();
    el('toast').textContent = this.soundLabel();
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { el('toast').textContent = ''; }, 1200);
    const button = document.getElementById('sound');
    if (button) button.textContent = this.soundLabel();
  }

  private soundLabel() {
    return `Sound: ${this.sfx.muted ? 'off' : 'on'}`;
  }

  private react(event: GameEvent) {
    const s = this.state;
    this.sfx.event(event);
    if (event.type === 'throw' && event.flask === 0) this.threwA = true;
    if (event.type === 'impact') {
      this.effects.push({ x: event.x, y: event.y, r: event.r, color: COLOR[event.element], life: 160 });
    }
    if (event.type === 'crack') this.effects.push({ x: event.x, y: event.y, r: 14, color: CREAM, life: 220 });
    if (event.type === 'crack') this.splat(event.x, event.y, CREAM, 8);
    if (event.type === 'kill') {
      this.effects.push({ x: event.x, y: event.y, r: 10, color: CREAM, life: 200 });
      this.splat(event.x, event.y, SPLAT[event.kind], event.kind === 'crab' ? 14 : 7);
    }
    if (event.type === 'pop') {
      const reaction = REACTIONS.find((r) => r.id === event.reaction)!;
      for (const element of reaction.pair) {
        const r = element === reaction.pair[0] ? event.r : event.r * 0.7;
        this.effects.push({ x: event.x, y: event.y, r, color: COLOR[element], life: 220 });
      }
      if (event.index === event.size - 1 && event.size >= SHAKE_CHAIN && !this.calm.matches) {
        this.cameras.main.shake(140, 0.0012 * Math.min(event.size, 10));
      }
      if (event.index === event.size - 1 && event.size > 1) {
        const label = el('chain');
        label.textContent = `${event.size}× ${reaction.name.toUpperCase()}!`;
        label.classList.toggle('small', event.size < SHAKE_CHAIN);
        const left = Phaser.Math.Clamp(event.x, 90, 390);
        label.style.left = `${left / 4.8}%`;
        // Never on top of the player, who has to see what is coming.
        const { x, y } = this.state.player;
        const covers = Math.abs(left - x) < (label.offsetWidth / el('stage').clientWidth) * 240 + 10 && Math.max(event.y, 65) > y - 14 && Math.max(event.y, 65) < y + 40;
        const top = !covers ? event.y : y > 90 ? y - 16 : y + 42;
        label.style.top = `${Math.max(top, 65) / 2.7}%`;
        this.chainTimer = 1200;
      }
    }
    if (event.type === 'hurt') {
      const { x, y } = this.state.player;
      this.splat(x, y, FIRE, 12);
      this.effects.push({ x, y, r: 26, color: FIRE, life: 220 });
      if (this.calm.matches) return;
      this.cameras.main.flash(120, 255, 105, 66);
      this.cameras.main.shake(180, 0.008, true); // over any chain shake
      this.freeze = HURT_FREEZE_MS;
    }
    if (event.type === 'bossPhase') this.bossBanner = s.tick + sec(3);
    if (event.type === 'burst') {
      this.effects.push({ x: event.x, y: event.y, r: event.r, color: ICE, life: 260 });
      this.splat(event.x, event.y, CREAM, 9);
    }
    if (event.type === 'win') {
      this.freeze = HURT_FREEZE_MS; // A calm beat on the final frame before the results card.
      this.effects.push({ x: s.boss!.x, y: s.boss!.y, r: 44, color: CREAM, life: 420 });
      this.splat(s.boss!.x, s.boss!.y, CREAM, 16);
    }
  }

  private splat(x: number, y: number, color: number, count: number) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, speed = 25 + Math.random() * 70;
      this.bits.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, color, life: 200 + Math.random() * 180 });
    }
  }

  private drawRoom() {
    const g = this.add.graphics().setDepth(0);
    g.fillStyle(INK).fillRect(0, 0, 480, 270);
    const { x1, y1, x2, y2 } = FLOOR;
    for (let y = y1; y < y2; y += 16) {
      for (let x = x1; x < x2; x += 16) {
        g.fillStyle((x / 16 + y / 16) % 2 ? 0x2c2649 : 0x302a50).fillRect(x, y, 16, 16);
      }
    }
    g.lineStyle(2, PURPLE).strokeRect(x1 - 1, y1 - 1, x2 - x1 + 2, y2 - y1 + 2);
    for (const [x, y] of [[x1 - 8, y1], [x2 + 8, y1], [x1 - 8, y2], [x2 + 8, y2]]) {
      g.fillStyle(PURPLE).fillCircle(x, y, 7).fillStyle(INK).fillCircle(x, y, 3);
    }
    g.lineStyle(1, PURPLE, 0.7);
    for (const v of VENTS) g.strokeRect(v.x - 7, v.y - 5, 14, 10);
  }

  private drawPatches() {
    const g = this.floor;
    const { patches, tick } = this.state;
    const fade = (p: Patch) => Math.min(1, (p.expires - tick) / PATCH.fade);
    // Hot Jam: a striped ember decal, visibly not fuel.
    for (const h of this.state.hazards) {
      g.fillStyle(FIRE, 0.18).fillCircle(h.x, h.y, h.r);
      g.lineStyle(2, FIRE, 0.6);
      for (let dx = -h.r + 5; dx < h.r; dx += 8) {
        const half = Math.sqrt(h.r * h.r - dx * dx) * 0.8;
        g.lineBetween(h.x + dx - 3, h.y + half, h.x + dx + 3, h.y - half);
      }
    }
    for (const p of patches) {
      const k = fade(p);
      const color = COLOR[p.element];
      const r = p.r * (0.6 + 0.4 * k);
      g.fillStyle(color, 0.28 * k).fillCircle(p.x, p.y, r);
      g.lineStyle(1, color, 0.8 * k).strokeCircle(p.x, p.y, r);
      g.lineStyle(1, color, k);
      // Each element has its own shape as well as its colour.
      if (p.element === 'slime') {
        g.strokeCircle(p.x - 6, p.y + 3, 3).strokeCircle(p.x + 5, p.y + 5, 2).strokeCircle(p.x + 2, p.y - 6, 4);
      } else if (p.element === 'lightning') {
        g.lineBetween(p.x - 5, p.y - 6, p.x + 3, p.y - 2).lineBetween(p.x + 3, p.y - 2, p.x - 3, p.y + 2)
          .lineBetween(p.x - 3, p.y + 2, p.x + 5, p.y + 6);
      } else if (p.element === 'fire') {
        g.strokeTriangle(p.x - 6, p.y + 5, p.x + 6, p.y + 5, p.x + 1, p.y - 8).lineBetween(p.x - 2, p.y + 5, p.x, p.y - 1);
      } else {
        g.strokeTriangle(p.x - 6, p.y, p.x, p.y - 7, p.x + 6, p.y).strokeTriangle(p.x - 6, p.y, p.x, p.y + 7, p.x + 6, p.y);
      }
    }
    // Bright seams between linked neighbours of the same element.
    for (let i = 0; i < patches.length; i++) {
      for (let j = i + 1; j < patches.length; j++) {
        const a = patches[i], b = patches[j];
        if (a.element !== b.element || !touching(a, b)) continue;
        const k = Math.min(fade(a), fade(b));
        g.lineStyle(5 * k, INK, k).lineBetween(a.x, a.y, b.x, b.y);
        g.lineStyle(3 * k, COLOR[a.element], k).lineBetween(a.x, a.y, b.x, b.y);
        g.fillStyle(CREAM, k).fillCircle(a.x, a.y, 2).fillCircle(b.x, b.y, 2);
      }
    }
  }

  /** The line an attack is about to take: a Flea's whole dash, or the start of a shot. */
  private drawTell(e: State['enemies'][0]) {
    const length = e.kind === 'flea' ? FLEA.distance * speedFactor(this.state, e) : 26;
    for (let d = 8; d <= length; d += 7) {
      const x = e.x + e.dirX * d, y = e.y + e.dirY * d;
      if (x < FLOOR.x1 || x > FLOOR.x2 || y < FLOOR.y1 || y > FLOOR.y2) break;
      // The ink edge keeps it apart from fire puddles and seams.
      this.top.fillStyle(INK).fillRect(x - 2, y - 2, 5, 5).fillStyle(e.kind === 'flea' ? FIRE : PINK).fillRect(x - 1, y - 1, 3, 3);
    }
  }

  /** An armed trap: a bottle on the floor with its trigger ring, dim while it arms. */
  private drawTraps() {
    const g = this.floor;
    const { traps, tick } = this.state;
    for (const t of traps) {
      const color = COLOR[t.potion.element];
      const arming = tick < t.armedAt;
      const fade = arming ? 0.35 : 0.9;
      g.fillStyle(color, 0.22 * fade).fillCircle(t.x, t.y, t.potion.r);
      // The actual trigger area, readable as a dashed ring.
      g.lineStyle(1.5, color, fade);
      const ring = TRAP.trigger;
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
        g.lineBetween(t.x + Math.cos(a) * ring, t.y + Math.sin(a) * ring,
          t.x + Math.cos(a + Math.PI / 9) * ring, t.y + Math.sin(a + Math.PI / 9) * ring);
      }
      // A small flask icon: dark while arming, lit once armed.
      g.fillStyle(INK, fade).fillRoundedRect(t.x - 3, t.y - 7, 6, 14, 2);
      g.fillStyle(color, fade).fillRect(t.x - 2, t.y - 4, 4, 8);
      if (arming) {
        const k = 1 - (t.armedAt - tick) / TRAP.arm;
        g.lineStyle(2, CREAM, 0.9).beginPath();
        g.arc(t.x, t.y, t.potion.r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
        g.strokePath();
      }
    }
  }

  private render(delta: number) {
    const s = this.state;
    const p = s.player;
    this.floor.clear();
    this.bossG.clear();
    this.top.clear();
    this.drawPatches();
    this.drawTraps();

    for (const v of s.vents) {
      if (Math.floor(v.ticks / 6) % 2) this.floor.fillStyle(FIRE, 0.8).fillRect(v.x - 7, v.y - 5, 14, 10);
      this.floor.lineStyle(1, CREAM).strokeRect(v.x - 8, v.y - 6, 16, 12);
    }

    this.drawBoss();

    const alive = new Set<number>();
    for (const e of s.enemies) {
      alive.add(e.id);
      let sprite = this.monsters.get(e.id);
      if (!sprite) {
        sprite = this.add.image(e.x, e.y, e.kind === 'mop' ? 'gloop' : e.kind).setDepth(2);
        this.monsters.set(e.id, sprite);
      }
      const squash = Math.sin((s.tick + e.id * 7) / 7) * 0.12;
      const frozen = e.freezeUntil > s.tick;
      const telling = e.act === 'tell' && !frozen;
      // A Flea flattens before its dash. A Spitter's cheeks swell before its shot.
      const swell = telling && e.kind === 'spitter' ? 0.5 * (1 - (e.actUntil - s.tick) / SPITTER.tell) : 0;
      const [sx, sy] = frozen ? [1, 1]
        : telling ? (e.kind === 'flea' ? [1.25, 0.65] : [1 + swell, 1 + swell * 0.5])
        : e.act === 'dash' ? [0.8, 1.2] : [1 + squash, 1 - squash];
      if (e.kind === 'crab') sprite.setTexture(e.shell ? 'crab' : 'cracked');
      const last = this.struck.get(e.id) ?? { hp: e.hp, flash: 0 };
      last.flash = e.hp < last.hp && !this.calm.matches ? 80 : last.flash - delta;
      last.hp = e.hp;
      this.struck.set(e.id, last);
      if (e.kind === 'mop') {
        const height = telling ? 12 : 5;
        this.top.lineStyle(2, CREAM).lineBetween(e.x + 3, e.y + 4, e.x + 8, e.y - height);
        this.top.fillStyle(ICE).fillRect(e.x + 5, e.y - height - 2, 6, 3);
        const patch = telling && s.patches.find((q) => q.id === e.patchId);
        if (patch) {
          this.top.lineStyle(2, CREAM).strokeCircle(patch.x, patch.y, 6);
          this.top.fillStyle(INK).fillRect(e.x - 8, e.y - 17, 16, 3)
            .fillStyle(ICE).fillRect(e.x - 8, e.y - 17, 16 * (1 - (e.actUntil - s.tick) / MOP.tell), 3);
        }
      } else if (telling) this.drawTell(e);
      sprite.setPosition(Math.round(e.x), Math.round(e.y)).setScale(sx, sy)
        .setTintMode(last.flash > 0 ? Phaser.TintModes.FILL : Phaser.TintModes.MULTIPLY)
        .setTint(last.flash > 0 ? CREAM : frozen ? ICE : e.burnUntil > s.tick ? 0xffa080 : e.chillUntil > s.tick ? 0xc8f0ff : 0xffffff);
      if (frozen) this.top.lineStyle(1, CREAM).strokeRect(e.x - 8, e.y - 7, 16, 14);
      if (e.burnUntil > s.tick) this.top.fillStyle(FIRE).fillTriangle(e.x - 3, e.y - 6, e.x + 3, e.y - 6, e.x, e.y - 11 - (s.tick % 12 < 6 ? 2 : 0));
    }
    for (const [id, sprite] of this.monsters) {
      if (alive.has(id)) continue;
      sprite.destroy();
      this.monsters.delete(id);
      this.struck.delete(id);
    }

    // Drawn on the floor, so bits never hide a monster, a warning or a shot.
    this.bits = this.bits.filter((b) => (b.life -= delta) > 0);
    for (const b of this.bits) {
      b.x += (b.vx * delta) / 1000;
      b.y += (b.vy * delta) / 1000;
      this.floor.fillStyle(b.color, Math.min(1, b.life / 120)).fillRect(Math.round(b.x) - 1, Math.round(b.y) - 1, 2, 2);
    }

    for (const c of s.crystals) {
      // Dim until close, so dozens left behind do not hide the shots among them.
      const shine = c.pulled || Math.hypot(c.x - p.x, c.y - p.y) < CRYSTAL.reach * 2 ? 1 : 0.4;
      this.floor.fillStyle(CREAM, shine).fillTriangle(c.x - 3, c.y, c.x + 3, c.y, c.x, c.y - 4)
        .fillStyle(PURPLE, shine).fillTriangle(c.x - 3, c.y, c.x + 3, c.y, c.x, c.y + 4);
    }

    for (const h of s.hearts) {
      this.floor.fillStyle(INK).fillCircle(h.x, h.y, 7)
        .fillStyle(PINK).fillCircle(h.x - 2, h.y - 2, 3).fillCircle(h.x + 2, h.y - 2, 3)
        .fillTriangle(h.x - 5, h.y - 1, h.x + 5, h.y - 1, h.x, h.y + 5);
    }

    // Landing circle: dotted, at the point the throw will actually reach.
    const touch = onTouch();
    if (!touch || this.controls.aiming) {
      const aim = aimPoint(p, this.controls.aim.x, this.controls.aim.y);
      const radius = makePotion(s, s.flasks[0]).r;
      for (let i = 0; i < 16; i += 2) {
        const a = (i / 16) * Math.PI * 2;
        this.floor.lineStyle(1, CREAM, 0.8).beginPath().arc(aim.x, aim.y, radius, a, a + 0.3).strokePath();
      }
    }
    // White ring: where the flask B button will fire.
    const target = touch ? sparkTarget(s) : undefined;
    if (target) this.top.lineStyle(2, 0xffffff).strokeCircle(target.x, target.y, 9);

    for (const shot of s.shots) {
      const color = COLOR[shot.potion.element];
      if (shot.potion.delivery === 'bomb') {
        const lift = Math.sin((shot.age / BOMB_FLIGHT) * Math.PI) * 22;
        this.top.fillStyle(INK, 0.5).fillCircle(shot.x, shot.y, 3);
        this.top.fillStyle(INK).fillCircle(shot.x, shot.y - lift, 5).fillStyle(color).fillCircle(shot.x, shot.y - lift, 4);
      } else {
        const angle = Math.atan2(shot.toY - shot.fromY, shot.toX - shot.fromX);
        this.top.lineStyle(3, color).lineBetween(shot.x, shot.y, shot.x - Math.cos(angle) * 9, shot.y - Math.sin(angle) * 9);
        this.top.fillStyle(CREAM).fillCircle(shot.x, shot.y, 2);
      }
    }

    // The spark visibly travels along the seam between scheduled pops.
    for (const chain of s.chains) {
      const from = chain.pops[chain.next - 1], to = chain.pops[chain.next];
      if (!from || !to) continue;
      const t = 1 - Math.max(0, chain.nextTick - s.tick) / CHAIN.popEvery;
      this.top.lineStyle(2, BOLT);
      for (let i = chain.next; i < chain.pops.length; i++) {
        this.top.lineBetween(chain.pops[i - 1].x, chain.pops[i - 1].y, chain.pops[i].x, chain.pops[i].y);
      }
      this.top.fillStyle(CREAM).fillCircle(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, 4);
    }

    this.effects = this.effects.filter((fx) => (fx.life -= delta) > 0);
    for (const fx of this.effects) {
      const k = fx.life / 220;
      this.top.lineStyle(2, fx.color, k).strokeCircle(fx.x, fx.y, fx.r * (1.1 - k * 0.5));
    }

    // Dark core, cream rim, pink ticks: nothing friendly looks like this, or covers it.
    for (const b of s.bullets) {
      const a = s.tick / 6;
      this.top.lineStyle(1, PINK);
      for (let i = 0; i < 4; i++) {
        const c = Math.cos(a + (i * Math.PI) / 2), d = Math.sin(a + (i * Math.PI) / 2);
        this.top.lineBetween(b.x + c * 4, b.y + d * 4, b.x + c * 7, b.y + d * 7);
      }
      this.top.fillStyle(CREAM).fillCircle(b.x, b.y, 4).fillStyle(INK).fillCircle(b.x, b.y, 2.5);
    }

    const blink = p.invuln > 0 && Math.floor(p.invuln / 5) % 2 === 0;
    this.hero.setPosition(Math.round(p.x), Math.round(p.y) - 3)
      .setAlpha(blink ? 0.35 : 1)
      .setFlipX(p.faceX < 0)
      .setAngle(p.dashLeft > 0 ? 18 * Math.sign(p.faceX || 1) : 0);
    this.floor.lineStyle(1, CREAM, 0.6).strokeCircle(p.x, p.y, PLAYER.radius);

    this.chainTimer = Math.max(0, this.chainTimer - delta);
    if (!this.chainTimer) el('chain').textContent = '';
    this.renderHud();
  }

  /** The Grand Bottler: a capped machine with a glowing valve, plus every telegraph it gives. */
  private drawBoss() {
    const s = this.state;
    const b = s.boss;
    if (!b || b.hp <= 0 || s.outcome === 'hearts') {
      this.bossG.clear();
      return;
    }
    const g = this.bossG;
    // Broad dark machine body, cream-rimmed, with the capped pipe it barks through.
    g.fillStyle(INK).fillRoundedRect(b.x - 30, b.y - 22, 60, 44, 6);
    g.lineStyle(2, CREAM).strokeRoundedRect(b.x - 30, b.y - 22, 60, 44, 6);
    g.fillStyle(PURPLE).fillRect(b.x - 8, b.y - 33, 16, 12);
    g.lineStyle(2, CREAM).strokeRect(b.x - 8, b.y - 33, 16, 12);
    g.fillStyle(CREAM).fillRect(b.x - 12, b.y - 37, 24, 5);
    // Phase tally marks and the fuel gauge above it all.
    for (let i = 0; i < b.phase; i++) g.fillStyle(FIRE).fillRect(b.x - 18 + i * 12, b.y - 8, 8, 8);
    const width = 70;
    g.fillStyle(INK).fillRect(b.x - width / 2, b.y - 47, width, 6);
    g.fillStyle(CREAM).fillRect(b.x - width / 2, b.y - 47, width * Math.max(0, b.hp) / b.maxHp, 6);
    g.lineStyle(1, CREAM).strokeRect(b.x - width / 2, b.y - 47, width, 6);
    // The valve: cream and speaking while open, dim between attacks.
    const open = s.tick < b.valveUntil;
    g.lineStyle(2, open ? CREAM : PURPLE, open ? 1 : 0.7).strokeCircle(b.x, b.y + 10, 7);
    if (open) {
      const turn = this.calm.matches ? 0.5 : (s.tick % 60) / 60;
      for (let i = 0; i < 4; i++) {
        const a = turn * Math.PI + (i * Math.PI) / 2;
        g.lineStyle(1, CREAM).lineBetween(b.x, b.y + 10, b.x + Math.cos(a) * 7, b.y + 10 + Math.sin(a) * 7);
      }
    }
    const pattern = b.pattern;
    if (pattern?.kind === 'circles') {
      for (const spot of pattern.spots) {
        const k = 1 - (pattern.at - s.tick) / BOSS.circles.fuse;
        g.fillStyle(FIRE, 0.14).fillCircle(spot.x, spot.y, BOSS.circles.radius);
        g.lineStyle(2, FIRE).strokeCircle(spot.x, spot.y, BOSS.circles.radius);
        g.lineStyle(3, CREAM, 0.9).beginPath();
        g.arc(spot.x, spot.y, BOSS.circles.radius - 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
        g.strokePath();
      }
    } else if (pattern?.kind === 'fan') {
      // A fan of dashed lines through the player's current bearing; the pipe swells as it loads.
      const k = 1 - (pattern.at - s.tick) / BOSS.fanTell;
      const angle = Math.atan2(s.player.y - b.y, s.player.x - b.x);
      g.lineStyle(3, FIRE, this.calm.matches ? 0.9 : 0.4 + 0.5 * k);
      for (let i = 0; i < BOSS.fanCorks; i++) {
        const a = angle + (BOSS.fanSpread * 2 * (i - (BOSS.fanCorks - 1) / 2)) / (BOSS.fanCorks - 1);
        g.lineBetween(b.x + Math.cos(a) * 42, b.y + Math.sin(a) * 42, b.x + Math.cos(a) * 76, b.y + Math.sin(a) * 76);
      }
      g.fillStyle(FIRE, this.calm.matches ? 1 : 0.6 + 0.4 * k).fillRect(b.x - 12, b.y - 37, 24, 5);
    }
    if (b.sweep) {
      const half = BOSS.sweep.width / 2;
      const marked = s.tick < b.sweep.at;
      const pulse = marked && !this.calm.matches ? 0.7 + 0.3 * Math.sin(s.tick / 2) : marked ? 0.8 : 0.5;
      g.fillStyle(FIRE, 0.05 + 0.1 * pulse).fillRect(b.sweep.x - half, FLOOR.y1, BOSS.sweep.width, FLOOR.y2 - FLOOR.y1);
      g.lineStyle(2, FIRE, pulse).lineBetween(b.sweep.x - half, FLOOR.y1, b.sweep.x - half, FLOOR.y2)
        .lineBetween(b.sweep.x + half, FLOOR.y1, b.sweep.x + half, FLOOR.y2);
    }
  }

  private renderHud() {
    const s = this.state;
    const p = s.player;
    const text = (id: string, value: string) => { if (el(id).textContent !== value) el(id).textContent = value; };
    const left = Math.ceil((ROUND_TICKS - s.tick) / TPS);
    const max = maxHearts(s);
    text('hearts', '♥'.repeat(Math.max(0, p.hearts)) + '♡'.repeat(Math.max(0, max - Math.max(0, p.hearts))));
    text('dash', p.dashCooldown ? `Dash ${(p.dashCooldown / TPS).toFixed(1)}` : 'Dash ready');
    if (s.boss && !s.outcome) {
      // The clock stops for the fight; the phases and the fuel gauge carry the urgency.
      text('timer', '9:00');
      el('timer').classList.toggle('last-call', false);
      el('timer').classList.toggle('urgent', s.boss.phase >= 2);
      if (!this.bossBanner && s.tick >= BOSS_AT) this.bossBanner = s.tick + sec(3.5);
      const shown = s.tick < this.bossBanner;
      el('boss').hidden = !shown;
      if (shown) {
        text('boss-sub', s.boss.phase === 1 ? 'Shut it down — chains do the work'
          : s.boss.phase === 2 ? 'Half fuelled — the valve opens between attacks'
          : 'Final stretch — nothing new, just faster');
      }
    } else {
      text('timer', `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
      el('timer').classList.toggle('last-call', s.tick >= LAST_CALL);
      el('timer').classList.remove('urgent');
      el('boss').hidden = true;
    }
    el('last-call').hidden = s.tick < LAST_CALL || s.tick > LAST_CALL + 2.5 * TPS;
    text('score', String(totalScore(s)));
    el('score').classList.toggle('beaten', this.best.score > 0 && totalScore(s) > this.best.score);
    const touch = onTouch();
    text('xp', `XP ${s.xp}/${draftCost(s)}`);
    const [a, b] = s.flasks;
    const flask = (id: string, key: string, f: State['flasks'][0]) => {
      text(id, touch ? recipe(f) : `${key} ${recipe(f)}`);
      el(id).className = f.element;
    };
    flask('flaskA', 'LMB', a);
    flask('flaskB', 'RMB/E', b);
    el('flaskA').classList.toggle('cooling', p.cooldownA > 0);
    el('flaskB').classList.toggle('cooling', p.cooldownB > 0);

    const button = (id: string, f: State['flasks'][0], cooldown: number) => {
      text(id, ELEMENTS[f.element].name);
      const classes = el(id).classList;
      for (const element of Object.keys(COLOR)) classes.toggle(element, element === f.element);
      classes.toggle('cooling', cooldown > 0);
    };
    button('touch-a', a, p.cooldownA);
    button('touch-b', b, p.cooldownB);
    el('touch-dash').classList.toggle('cooling', p.dashCooldown > 0);

    // Hints follow actions and stop for good once a real chain (2+) has happened.
    const fuel = s.patches.filter((q) => q.element === a.element);
    const linked = fuel.some((q, i) => fuel.slice(i + 1).some((r) => touching(q, r)));
    const thing = a.element === 'slime' ? 'goo' : ELEMENTS[a.element].name.toLowerCase();
    let hint = '';
    if (s.bestChain < 2 && !s.outcome && el('last-call').hidden) {
      const spark = touch ? `Tap ${ELEMENTS[b.element].name}` : 'Right button or E';
      if (linked) hint = `${SYMBOL[b.element]} ${a.element === 'slime' && b.element === 'lightning' ? 'Spark the goo' : 'Set it off'}! ${spark}`;
      else if (!this.threwA) {
        hint = touch ? `Hold ${ELEMENTS[a.element].name} to throw ${thing}. Left thumb moves.` : `Hold left button to throw ${thing}. WASD to move.`;
      } else if (s.tick > 8 * TPS) hint = 'Make two puddles touch.';
    }
    text('hint', hint);
  }
}
