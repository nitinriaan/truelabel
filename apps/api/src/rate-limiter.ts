export interface RateLimiter {
  tryConsume(): boolean;
}

/**
 * Simple sliding-window rate limiter to respect upstream Open Food Facts
 * request limits and protect server endpoints from abuse.
 */
export class SlidingWindowRateLimiter implements RateLimiter {
  private timestamps: number[] = [];

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
    private readonly now: () => number = () => Date.now(),
  ) {}

  tryConsume(): boolean {
    const current = this.now();
    const cutoff = current - this.windowMs;
    this.timestamps = this.timestamps.filter((t) => t > cutoff);
    if (this.timestamps.length >= this.maxRequests) {
      return false;
    }
    this.timestamps.push(current);
    return true;
  }
}
