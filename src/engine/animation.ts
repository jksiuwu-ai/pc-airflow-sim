export const modes = {
  auto: {count:360, fps:60}, eco: {count:150, fps:30},
  standard: {count:250, fps:60}, high: {count:360, fps:60}, ultra: {count:600, fps:120},
};
export type Quality = keyof typeof modes;

export class FrameClock {
  private next = -Infinity;
  private fps:number;
  constructor(fps:number) { this.fps=fps; }
  due(now:number) {
    if(now + .6 < this.next) return false;
    const period = 1000 / this.fps;
    this.next = (now - this.next >= period ? now : this.next) + period;
    return true;
  }
}

export class AutoDensity {
  private spare = 0;
  // One measurement per second. Only adjust visual density, never solver resolution.
  update(count:number, fps:number, drawMs:number) {
    if(fps < 50 || drawMs > 13) {
      this.spare = 0;
      return Math.max(180, count - 60);
    }
    this.spare = fps >= 57 && drawMs < 8 ? this.spare + 1 : 0;
    if(this.spare < 3) return count;
    this.spare = 0;
    return Math.min(500, count + 20);
  }
}
