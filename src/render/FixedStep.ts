import { LOGIC_STEP_MS } from '@core/index';

const MAX_CATCHUP_STEPS = 5;

/**
 * 把可变的渲染帧间隔折算成固定的逻辑帧数。
 * 单次最多推进 maxSteps 帧，避免标签页切回时"追帧"卡死。
 */
export class FixedStep {
  private acc = 0;

  constructor(private readonly maxSteps = MAX_CATCHUP_STEPS) {}

  /** 返回本次应推进的逻辑帧数。 */
  advance(deltaMs: number): number {
    if (!Number.isFinite(deltaMs) || deltaMs <= 0) return 0;
    this.acc += Math.min(deltaMs, LOGIC_STEP_MS * this.maxSteps);
    let steps = 0;
    while (this.acc + 1e-8 >= LOGIC_STEP_MS && steps < this.maxSteps) {
      this.acc = Math.max(0, this.acc - LOGIC_STEP_MS);
      steps++;
    }
    return steps;
  }

  /** 当前逻辑帧内的显示插值比例 [0,1)。 */
  get alpha(): number {
    return this.acc / LOGIC_STEP_MS;
  }
}

/** Detect a stalled foreground renderer using wall-clock gaps before Phaser
 * smooths its delta. Pauses, loading and intentional training speeds are excluded. */
export class RenderPace {
  private last = 0;
  private strikes = 0;

  reset(): void { this.last = this.strikes = 0; }

  stalled(now: number, fightFrame = Infinity): boolean {
    // A new scene can enter update on the frame that also decoded its textures.
    // Wait past one complete catch-up batch before starting the interval clock.
    if (fightFrame <= MAX_CATCHUP_STEPS) {
      this.reset();
      return false;
    }
    const elapsed = now - this.last;
    const previous = this.last;
    this.last = now;
    if (!previous || !Number.isFinite(elapsed) || elapsed <= 0) return false;
    this.strikes = elapsed > 160 ? this.strikes + 1 : Math.max(0, this.strikes - 1);
    if (this.strikes < 3 && elapsed < 1800) return false;
    this.reset();
    return true;
  }
}
