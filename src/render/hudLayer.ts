/**
 * The HUD of one view, kept as an image and painted again only now and then.
 *
 * A HUD is a lot of small drawings (panels, text, bars, icons), and when the screen is shared every view has one:
 * painting four of them on every frame costs more than the world they sit on. Its numbers change a few times a second,
 * not sixty, so each view paints its HUD every `period` seconds and shows the picture in between. The views take
 * turns, so a frame never has all of them to paint at once.
 */
export class HudLayer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private width = 0;
  private height = 0;
  /** Seconds since the picture was painted, less the delay that keeps this view's turn apart from the others'. */
  private age = Infinity;
  private readonly delay: number;

  /** This is view `index` of `count`; it repaints every `period` seconds. */
  constructor(
    index: number,
    count: number,
    private readonly period: number,
  ) {
    this.delay = (index / count) * period;
  }

  /** Lets time pass; call once per frame the game advances. */
  tick(dt: number): void {
    this.age += dt;
  }

  /**
   * Draws the picture at the origin of `ctx`, painting it first (with `paint`, which gets a context of the same size)
   * when it is due, when it has never been painted or when the view changed size. Returns false when there is no
   * canvas to keep it on, so the caller can draw the HUD directly.
   */
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): boolean {
    const wi = Math.max(1, Math.ceil(w));
    const hi = Math.max(1, Math.ceil(h));
    if (!this.canvas) {
      if (typeof document === 'undefined') return false;
      this.canvas = document.createElement('canvas');
      this.ctx = this.canvas.getContext('2d');
    }
    const g = this.ctx;
    if (!g) return false;
    const resized = wi !== this.width || hi !== this.height;
    if (resized) {
      this.canvas.width = wi;
      this.canvas.height = hi;
      this.width = wi;
      this.height = hi;
    }
    const due = this.age >= this.period;
    if (resized || due) {
      const first = this.age === Infinity;
      g.clearRect(0, 0, wi, hi);
      paint(g);
      // The next turn comes a period later, offset from the other views' so they do not all paint on the same frame.
      // After a stall one repaint is enough: there is no catching up, and what is left over after whole periods is this
      // view's place in the rota (every view saw the same time pass), so the views stay spread out. A repaint forced by a
      // resize keeps the turn as it was.
      if (first) this.age = -this.delay;
      else if (due) this.age %= this.period;
    }
    ctx.drawImage(this.canvas, 0, 0);
    return true;
  }

  dispose(): void {
    if (this.canvas) {
      this.canvas.width = 0;
      this.canvas.height = 0;
    }
    this.canvas = null;
    this.ctx = null;
    this.width = 0;
    this.height = 0;
    this.age = Infinity;
  }
}
