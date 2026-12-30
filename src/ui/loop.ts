type Part = (seconds: number) => boolean;

/**
 * One animation loop for the whole page. Every part says whether it is still moving;
 * when none is, the loop stops until something calls `wake()`.
 */
export class Loop {
  private readonly parts: Part[] = [];
  private request = 0;
  private last = 0;

  add(part: Part): void {
    this.parts.push(part);
  }

  wake(): void {
    if (this.request) return;
    this.last = performance.now();
    this.request = requestAnimationFrame(this.frame);
  }

  private readonly frame = (now: number): void => {
    this.request = 0;
    const seconds = Math.min(0.05, Math.max(0, now - this.last) / 1000);
    this.last = now;
    let moving = false;
    for (const part of this.parts) moving = part(seconds) || moving;
    if (moving && !this.request) this.request = requestAnimationFrame(this.frame);
  };
}
