import type { NextFunction, Request, Response } from 'express';

const isProduction = process.env.NODE_ENV === 'production';

/**
 * Sets defensive HTTP security headers across all Express responses.
 * Compatible with Vite dev mode, Firebase popup Auth, and sandboxed studio iframes.
 */
export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader(
    'Permissions-Policy',
    'camera=(self), microphone=(self), autoplay=(self), geolocation=(), payment=(), usb=()'
  );
  if (isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateLimitStores = new Map<string, Map<string, RateBucket>>();
let totalRateLimitedRequests = 0;

// Periodically prune expired rate limit buckets so memory stays bounded
setInterval(() => {
  const now = Date.now();
  for (const store of rateLimitStores.values()) {
    for (const [k, bucket] of store.entries()) {
      if (bucket.resetAt <= now) {
        store.delete(k);
      }
    }
  }
}, 60_000).unref();

export interface RateLimiterOptions {
  keyPrefix: string;
  windowMs: number;
  maxRequests: number;
  message?: string;
}

export function createRateLimiter(options: RateLimiterOptions) {
  let store = rateLimitStores.get(options.keyPrefix);
  if (!store) {
    store = new Map();
    rateLimitStores.set(options.keyPrefix, store);
  }

  return (req: Request, res: Response, next: NextFunction) => {
    const authReq = req as Request & { dbUser?: { id?: number } };
    const ip =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.ip) || 'unknown';
    const key = authReq.dbUser?.id ? `u:${authReq.dbUser.id}` : `ip:${ip}`;
    const now = Date.now();

    let bucket = store!.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      store!.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, options.maxRequests - bucket.count);
    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > options.maxRequests) {
      totalRateLimitedRequests += 1;
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error:
          options.message ||
          `Rate limit exceeded for ${options.keyPrefix}. Please retry in ${retryAfterSec}s.`,
        retryAfterSeconds: retryAfterSec,
      });
    }

    next();
  };
}

export function getRateLimiterMetrics() {
  let activeKeys = 0;
  for (const store of rateLimitStores.values()) {
    activeKeys += store.size;
  }
  return {
    limitersConfigured: rateLimitStores.size,
    activeTrackedKeys: activeKeys,
    rateLimitedRequests: totalRateLimitedRequests,
  };
}
