interface RateBucket {
  count: number;
  resetAt: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const globalForRateLimit = globalThis as unknown as {
  __mywavRateLimitBuckets?: Map<string, RateBucket>;
  __mywavRateLimitLastPrune?: number;
};

const buckets =
  globalForRateLimit.__mywavRateLimitBuckets ??
  (globalForRateLimit.__mywavRateLimitBuckets = new Map());

/**
 * Lightweight sliding/fixed-window in-memory rate limiter for API bursts.
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const lastPrune = globalForRateLimit.__mywavRateLimitLastPrune ?? 0;

  // Periodically prune expired entries to prevent unbounded memory growth
  if (now - lastPrune > 60_000 || buckets.size > 5000) {
    for (const [k, b] of buckets.entries()) {
      if (b.resetAt <= now) buckets.delete(k);
    }
    globalForRateLimit.__mywavRateLimitLastPrune = now;
  }

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}
