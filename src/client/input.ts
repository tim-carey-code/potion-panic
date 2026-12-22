import { nearestEnemy, sparkTarget } from '../sim/assist';
import { PLAYER } from '../sim/constants';
import type { Input, State } from '../sim/types';

/** Screen pixels. */
const DEADZONE = 12;
/** Dragging further than this from where the throw button was pressed aims by hand. */
const AIM_DEADZONE = 18;
const AIM_FULL = 80;
/**
 * The first throw of a press waits this long for a drag to start, then until the thumb has rested,
 * so it goes where the thumb ends up. A thumb that never rests throws after the longest wait.
 */
const AIM_WAIT_MS = 110;
const AIM_REST_MS = 80;
const AIM_LONGEST_MS = 500;
/** Smaller movements count as resting. */
const AIM_JITTER = 3;
const KNOB_REACH = 38;

interface Stick { id: number; x0: number; y0: number; dx: number; dy: number }
/** Once dragged, a press stays manual (`hand` is the last clear direction) until it is let go. */
interface AimStick extends Stick { at: number; restX: number; restY: number; restAt: number; hand?: { dx: number; dy: number }; fired: boolean }

/** Keyboard, mouse and touch sampled into the sim's input frame. */
export function createInput(stage: HTMLElement, onPause: () => void, getState: () => State) {
  const keys = new Set<string>();
  const buttons = new Set<number>();
  // Presses shorter than a tick still count once.
  let latchA = false, latchB = false, latchDash = false;
  // A touch throw let go before it fired still throws once.
  let tapped: AimStick | undefined;
  let sparkId: number | undefined;
  let moveStick: Stick | undefined, aimStick: AimStick | undefined;
  const aim = { x: 300, y: 150 };
  const gameKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyE'];

  const overlay = document.getElementById('touch')!;
  const ring = document.getElementById('stick')!;
  const knob = ring.querySelector('i')!;
  const showTouch = () => {
    document.getElementById('touch-a')!.classList.toggle('held', aimStick !== undefined);
    document.getElementById('touch-b')!.classList.toggle('held', sparkId !== undefined);
    ring.classList.toggle('held', moveStick !== undefined);
    ring.style.left = moveStick ? `${moveStick.x0}px` : '';
    ring.style.bottom = moveStick ? `${window.innerHeight - moveStick.y0}px` : '';
    const d = moveStick ? Math.hypot(moveStick.dx, moveStick.dy) : 0;
    const k = d > KNOB_REACH ? KNOB_REACH / d : 1;
    knob.style.transform = moveStick ? `translate(${moveStick.dx * k}px, ${moveStick.dy * k}px)` : '';
  };

  const clear = () => {
    keys.clear();
    buttons.clear();
    latchA = latchB = latchDash = false;
    tapped = sparkId = undefined;
    moveStick = aimStick = undefined;
    showTouch();
  };
  const point = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const box = stage.getBoundingClientRect();
    aim.x = ((e.clientX - box.left) / box.width) * 480;
    aim.y = ((e.clientY - box.top) / box.height) * 270;
  };
  // Mouse events rather than pointer events: a second button held down fires no pointerdown.
  stage.addEventListener('mousedown', (e) => {
    if ((e.target as HTMLElement).closest('#menu')) return;
    e.preventDefault();
    buttons.add(e.button);
    if (e.button === 0) latchA = true;
    if (e.button === 2) latchB = true;
  });
  // A mouse click on a touch button must not take the keyboard.
  overlay.addEventListener('mousedown', (e) => e.preventDefault());
  window.addEventListener('mouseup', (e) => buttons.delete(e.button));
  window.addEventListener('pointermove', point);
  window.addEventListener('pointerdown', point);
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  // A real mouse puts a hybrid laptop back into desktop mode.
  const mouse = (e: PointerEvent) => { if (e.pointerType === 'mouse') document.body.classList.remove('touch'); };
  window.addEventListener('pointermove', mouse);
  window.addEventListener('pointerdown', mouse);

  // Touch: the left half of the screen, side bars included, is a floating move stick. On the right
  // the throw button aims itself, or by hand when dragged. A near miss counts as the throw button.
  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
  const inMenu = (e: Event) => (e.target as HTMLElement).closest('#menu, #rotate') !== null;
  // iPhone Safari starts its text magnifier on a long press unless touchstart itself is prevented.
  // That also stops the browser's own clicks, so the menu gets its taps below.
  window.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  // Browsers make no click from a tap while another finger is down, which is how drafts open.
  const menuPress = new Map<number, Element>();
  window.addEventListener('pointerdown', (e) => {
    const button = (e.target as HTMLElement).closest('#menu button');
    if (e.pointerType === 'touch' && button) menuPress.set(e.pointerId, button);
  });
  window.addEventListener('pointerup', (e) => {
    const button = menuPress.get(e.pointerId);
    menuPress.delete(e.pointerId);
    if (button && document.elementFromPoint(e.clientX, e.clientY)?.closest('#menu button') === button) (button as HTMLElement).click();
  });
  window.addEventListener('pointercancel', (e) => menuPress.delete(e.pointerId));
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    document.body.classList.add('touch');
    // Nothing is held while a menu is up, including beside it.
    if (inMenu(e) || !document.getElementById('menu')!.hidden) return;
    // Also stops the browser inventing mouse events, which would throw flask A.
    e.preventDefault();
    const button = (e.target as HTMLElement).closest('#touch button')?.id;
    if (button === 'touch-pause') return onPause();
    if (button === 'touch-dash') { latchDash = true; return; }
    if (button === 'touch-b') {
      sparkId = e.pointerId;
      latchB = true;
    } else {
      const stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0 };
      if (!button && e.clientX < window.innerWidth / 2) moveStick ??= stick;
      else aimStick ??= { ...stick, at: performance.now(), restX: 0, restY: 0, restAt: performance.now(), fired: false };
    }
    showTouch();
  });
  window.addEventListener('pointermove', (e) => {
    for (const stick of [moveStick, aimStick]) {
      if (stick?.id !== e.pointerId) continue;
      stick.dx = e.clientX - stick.x0;
      stick.dy = e.clientY - stick.y0;
      showTouch();
    }
    if (!aimStick) return;
    if (Math.hypot(aimStick.dx - aimStick.restX, aimStick.dy - aimStick.restY) > AIM_JITTER) {
      aimStick.restX = aimStick.dx;
      aimStick.restY = aimStick.dy;
      aimStick.restAt = performance.now();
    }
    if (Math.hypot(aimStick.dx, aimStick.dy) > AIM_DEADZONE) aimStick.hand = { dx: aimStick.dx, dy: aimStick.dy };
  });
  const lift = (e: PointerEvent) => {
    if (moveStick?.id === e.pointerId) moveStick = undefined;
    if (aimStick?.id === e.pointerId) {
      if (e.type === 'pointerup' && !aimStick.fired) tapped = aimStick;
      aimStick = undefined;
    }
    if (sparkId === e.pointerId) sparkId = undefined;
    showTouch();
  };
  window.addEventListener('pointerup', lift);
  window.addEventListener('pointercancel', lift);

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat) onPause();
      return;
    }
    const target = e.target as HTMLElement;
    if (target.closest('button')) {
      // On the results and draft cards a tap meant as a dash would press a button unread.
      // A Space still held from play must not click any menu button either.
      if (e.code === 'Enter' && e.repeat) e.preventDefault();
      if (e.code === 'Space' && (e.repeat || target.closest('[data-guard]'))) e.preventDefault();
      return;
    }
    if (!gameKeys.includes(e.code)) return;
    e.preventDefault();
    // A key still held from before a pause or draft has to be pressed again.
    if (e.repeat && !keys.has(e.code)) return;
    keys.add(e.code);
    if (e.code === 'Space' && !e.repeat) latchDash = true;
    if (e.code === 'KeyE' && !e.repeat) latchB = true;
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    // Backstop in case a browser clicks on keyup despite a prevented keydown.
    if (e.code === 'Space' && (e.target as HTMLElement).closest('[data-guard]')) e.preventDefault();
  });

  const held = (...codes: string[]) => Number(codes.some((c) => keys.has(c)));
  return {
    aim,
    clear,
    /** True while the throw button is held, so the landing circle shows. */
    get aiming() { return aimStick !== undefined; },
    sample(): Input {
      const p = getState().player;
      let moveX = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
      let moveY = held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp');
      if (moveStick && Math.hypot(moveStick.dx, moveStick.dy) > DEADZONE) {
        moveX = moveStick.dx;
        moveY = moveStick.dy;
      }
      const press = aimStick ?? tapped;
      if (aimStick && !aimStick.fired) {
        const now = performance.now(), age = now - aimStick.at;
        aimStick.fired = age >= AIM_LONGEST_MS || (age >= AIM_WAIT_MS && now - aimStick.restAt >= AIM_REST_MS);
      }
      const throwing = tapped !== undefined || aimStick?.fired === true;
      if (press?.hand) {
        const { dx, dy } = press.hand;
        const d = Math.hypot(dx, dy);
        const reach = PLAYER.reach * Math.min(1, d / AIM_FULL);
        aim.x = p.x + (dx / d) * reach;
        aim.y = p.y + (dy / d) * reach;
      } else if (press) {
        const target = nearestEnemy(getState()) ?? { x: p.x + p.faceX * 60, y: p.y + p.faceY * 60 };
        aim.x = target.x;
        aim.y = target.y;
      }
      // On touch, flask B always picks its own target; with none, it stays unthrown.
      const touchB = document.body.classList.contains('touch') && (sparkId !== undefined || latchB);
      const spark = touchB ? sparkTarget(getState()) : undefined;
      if (touchB) latchB = spark !== undefined;
      const frame: Input = {
        moveX,
        moveY,
        aimX: aim.x,
        aimY: aim.y,
        fireA: latchA || throwing || buttons.has(0),
        fireB: latchB || buttons.has(2) || keys.has('KeyE'),
        dash: latchDash,
        sparkAim: spark,
      };
      latchA = latchB = latchDash = false;
      tapped = undefined;
      return frame;
    },
  };
}
