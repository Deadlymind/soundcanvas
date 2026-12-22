// Decides how finely the canvases draw. Where a device cannot keep up, coarser
// pictures come faster. But a screen that is held at 30 pictures a second to
// save its battery gains nothing from them, so there they stay fine.

const batch = 45;
/** Milliseconds for each picture: a steady 35 a second or less is slow, nearly 60 is fast. */
const slow = 28;
const fast = 18;

export class Pace {
  /** 1 to 0.5: how many pixels are drawn for each one there could be, along one side. */
  quality = 1;
  private sum = 0;
  private count = 0;
  private slowOnes = 0;
  private fastOnes = 0;
  /** How long a picture took before it was made coarser, until it is known whether that helped. */
  private before = 0;
  private patience = 8;
  private settled = false;

  /** Hears how long the last picture took. */
  hear(milliseconds: number): void {
    if (this.settled) return;
    this.sum += milliseconds;
    this.count += 1;
    if (this.count < batch) return;
    const mean = this.sum / this.count;
    this.sum = 0;
    this.count = 0;
    if (this.before && mean > this.before * 0.9) {
      this.quality += 0.25;
      this.settled = true;
      return;
    }
    this.before = 0;
    this.slowOnes = mean > slow ? this.slowOnes + 1 : 0;
    this.fastOnes = mean < fast ? this.fastOnes + 1 : 0;
    if (this.slowOnes > 1 && this.quality > 0.5) {
      this.before = mean;
      this.quality -= 0.25;
      this.slowOnes = 0;
    } else if (this.fastOnes >= this.patience && this.quality < 1) {
      // The slow stretch may have had another cause. Finer pictures get another try, each time later.
      this.quality += 0.25;
      this.patience *= 2;
      this.fastOnes = 0;
    }
  }
}
