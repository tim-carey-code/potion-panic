import type { Input } from '../sim/types';

/** Keyboard and mouse sampled into the sim's input frame. */
export function createInput(stage: HTMLElement, onPause: () => void) {
  const keys = new Set<string>();
  const buttons = new Set<number>();
  // Presses shorter than a tick still count once.
  let latchA = false, latchB = false, latchDash = false;
  const aim = { x: 300, y: 150 };
  const gameKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyE'];

  const clear = () => {
    keys.clear();
    buttons.clear();
    latchA = latchB = latchDash = false;
  };
  const point = (e: PointerEvent) => {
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
  window.addEventListener('mouseup', (e) => buttons.delete(e.button));
  window.addEventListener('pointermove', point);
  window.addEventListener('pointerdown', point);
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat) onPause();
      return;
    }
    const target = e.target as HTMLElement;
    if (target.closest('button')) {
      // On the results card a tap meant as a dash would hit Retry and skip it.
      // A Space still held from play must not click any menu button either.
      if (e.code === 'Space' && (e.repeat || target.closest('[data-results]'))) e.preventDefault();
      return;
    }
    if (!gameKeys.includes(e.code)) return;
    e.preventDefault();
    keys.add(e.code);
    if (e.code === 'Space' && !e.repeat) latchDash = true;
    if (e.code === 'KeyE' && !e.repeat) latchB = true;
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    // Backstop in case a browser clicks on keyup despite a prevented keydown.
    if (e.code === 'Space' && (e.target as HTMLElement).closest('[data-results]')) e.preventDefault();
  });

  const held = (...codes: string[]) => Number(codes.some((c) => keys.has(c)));
  return {
    aim,
    clear,
    sample(): Input {
      const frame: Input = {
        moveX: held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft'),
        moveY: held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp'),
        aimX: aim.x,
        aimY: aim.y,
        fireA: latchA || buttons.has(0),
        fireB: latchB || buttons.has(2) || keys.has('KeyE'),
        dash: latchDash,
      };
      latchA = latchB = latchDash = false;
      return frame;
    },
  };
}
