// Small token-bucket rate limiters (per WebSocket, and per IP for room creation).

export class TokenBucket {
  private tokens: number;
  constructor(
    private capacity: number,
    private perSecond: number,
    private last: number,
  ) {
    this.tokens = capacity;
  }

  take(now: number): boolean {
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) / 1000) * this.perSecond);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

/** Buckets keyed by a string (e.g. client IP), with a cap on how many keys it remembers. */
export class KeyedLimiter {
  private buckets = new Map<string, TokenBucket>();
  constructor(
    private capacity: number,
    private perSecond: number,
    private maxKeys = 10_000,
  ) {}

  get size() {
    return this.buckets.size;
  }

  take(key: string, now: number): boolean {
    let b = this.buckets.get(key);
    if (!b) {
      if (this.buckets.size >= this.maxKeys) this.buckets.delete(this.buckets.keys().next().value!);
      b = new TokenBucket(this.capacity, this.perSecond, now);
      this.buckets.set(key, b);
    }
    return b.take(now);
  }
}
