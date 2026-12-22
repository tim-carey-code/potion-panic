import { nearestEnemy, sparkTarget } from '../sim/assist';
import { PLAYER } from '../sim/constants';
import type { Input, State } from '../sim/types';

/** Screen pixels. */
const DEADZONE = 12;
const AIM_FULL = 70;
const TAP_MS = 300;

interface Stick { id: number; x0: number; y0: number; dx: number; dy: number; at: number; dragged: boolean }

/** Keyboard, mouse and touch sampled into the sim's input frame. */
export function createInput(stage: HTMLElement, onPause: () => void, getState: () => State) {
  const keys = new Set<string>();
  const buttons = new Set<number>();
  // Presses shorter than a tick still count once.
  let latchA = false, latchB = false, latchDash = false;
  let tapA = false;
  let spark: { x: number; y: number } | undefined;
  let moveStick: Stick | undefined, aimStick: Stick | undefined;
  const aim = { x: 300, y: 150 };
  const gameKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyE'];

  const clear = () => {
    keys.clear();
    buttons.clear();
    latchA = latchB = latchDash = tapA = false;
    spark = moveStick = aimStick = undefined;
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
    e.preventDefault(); // also keeps a touch button from taking the keyboard
    if ((e.target as HTMLElement).closest('#touch')) return;
    buttons.add(e.button);
    if (e.button === 0) latchA = true;
    if (e.button === 2) latchB = true;
  });
  window.addEventListener('mouseup', (e) => buttons.delete(e.button));
  window.addEventListener('pointermove', point);
  window.addEventListener('pointerdown', point);
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  // A real mouse puts a hybrid laptop back into desktop mode.
  const mouse = (e: PointerEvent) => { if (e.pointerType === 'mouse') stage.classList.remove('touch'); };
  window.addEventListener('pointermove', mouse);
  window.addEventListener('pointerdown', mouse);

  // Touch: left half is a floating move stick, right half aims and throws flask A.
  if (matchMedia('(pointer: coarse)').matches) stage.classList.add('touch');
  stage.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    stage.classList.add('touch');
    if ((e.target as HTMLElement).closest('#menu')) return;
    // Also stops the browser inventing mouse events, which would throw flask A.
    e.preventDefault();
    const button = (e.target as HTMLElement).closest('#touch button');
    if (button) {
      if (button.id === 'touch-dash') latchDash = true;
      if (button.id === 'touch-pause') onPause();
      if (button.id === 'touch-spark') {
        spark = sparkTarget(getState());
        latchB = spark !== undefined;
      }
      return;
    }
    const box = stage.getBoundingClientRect();
    const stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, at: e.timeStamp, dragged: false };
    if (e.clientX < box.left + box.width / 2) moveStick ??= stick;
    else aimStick ??= stick;
  });
  window.addEventListener('pointermove', (e) => {
    for (const stick of [moveStick, aimStick]) {
      if (stick?.id !== e.pointerId) continue;
      stick.dx = e.clientX - stick.x0;
      stick.dy = e.clientY - stick.y0;
      if (Math.hypot(stick.dx, stick.dy) > DEADZONE) stick.dragged = true;
    }
  });
  const lift = (e: PointerEvent) => {
    if (moveStick?.id === e.pointerId) moveStick = undefined;
    if (aimStick?.id !== e.pointerId) return;
    if (e.type === 'pointerup' && !aimStick.dragged && e.timeStamp - aimStick.at < TAP_MS) tapA = true;
    aimStick = undefined;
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
    /** True while the right thumb is dragging an aim. */
    get aiming() { return aimStick?.dragged === true; },
    sample(): Input {
      const p = getState().player;
      let moveX = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
      let moveY = held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp');
      if (moveStick?.dragged && Math.hypot(moveStick.dx, moveStick.dy) > DEADZONE) {
        moveX = moveStick.dx;
        moveY = moveStick.dy;
      }
      let dragging = false;
      if (aimStick?.dragged) {
        const d = Math.hypot(aimStick.dx, aimStick.dy);
        if (d > DEADZONE) {
          const reach = PLAYER.reach * Math.min(1, d / AIM_FULL);
          aim.x = p.x + (aimStick.dx / d) * reach;
          aim.y = p.y + (aimStick.dy / d) * reach;
          dragging = true;
        }
      }
      if (tapA) {
        const target = nearestEnemy(getState()) ?? { x: p.x + p.faceX * 60, y: p.y + p.faceY * 60 };
        aim.x = target.x;
        aim.y = target.y;
      }
      const frame: Input = {
        moveX,
        moveY,
        aimX: aim.x,
        aimY: aim.y,
        fireA: latchA || tapA || dragging || buttons.has(0),
        fireB: latchB || buttons.has(2) || keys.has('KeyE'),
        dash: latchDash,
        sparkAim: spark,
      };
      latchA = latchB = latchDash = tapA = false;
      spark = undefined;
      return frame;
    },
  };
}
