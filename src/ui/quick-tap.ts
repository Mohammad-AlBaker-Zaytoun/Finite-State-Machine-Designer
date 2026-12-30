const SLIP = 12;

/**
 * After a finger drags on the paper, some browsers drop the click of the next tap.
 * Buttons therefore answer the finger itself, and the late click is prevented.
 */
export function answerTapsAtOnce(): void {
  let press: { target: HTMLElement; x: number; y: number } | null = null;
  addEventListener('touchstart', (event) => {
    const touch = event.touches[0];
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('button, summary') : null;
    press = target && touch && event.touches.length === 1 ? { target, x: touch.clientX, y: touch.clientY } : null;
  }, { passive: true });
  addEventListener('touchend', (event) => {
    const touch = event.changedTouches[0];
    const pressed = press;
    press = null;
    if (!pressed || !touch || !event.cancelable || pressed.target.matches(':disabled')) return;
    if (Math.hypot(touch.clientX - pressed.x, touch.clientY - pressed.y) > SLIP) return;
    event.preventDefault();
    pressed.target.click();
  }, { passive: false });
  addEventListener('touchcancel', () => { press = null; });
}
