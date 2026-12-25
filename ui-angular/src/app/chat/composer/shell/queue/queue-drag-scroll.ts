const EDGE = 24;
const MAX_SPEED = 12;

/** Scrolls a list while something is dragged near its upper or lower edge. */
export class QueueDragScroll {
  private active: { element: HTMLElement; velocity: number; frame: number } | undefined;

  update(element: HTMLElement, pointerY: number): void {
    const bounds = element.getBoundingClientRect();
    const near = (distance: number) => Math.min(EDGE, Math.max(0, EDGE - distance));
    const below = near(bounds.bottom - pointerY);
    const velocity = ((below > 0 ? below : -near(pointerY - bounds.top)) / EDGE) * MAX_SPEED;
    if (velocity === 0) {
      this.stop();
    } else if (this.active?.element === element) {
      this.active.velocity = velocity;
    } else {
      this.stop();
      this.active = { element, velocity, frame: requestAnimationFrame(this.step) };
    }
  }

  stop(): void {
    if (this.active) {
      cancelAnimationFrame(this.active.frame);
      this.active = undefined;
    }
  }

  private readonly step = (): void => {
    const active = this.active;
    if (!active) {
      return;
    }
    const previous = active.element.scrollTop;
    active.element.scrollTop += active.velocity;
    if (active.element.scrollTop === previous) {
      this.active = undefined;
    } else {
      active.frame = requestAnimationFrame(this.step);
    }
  };
}
