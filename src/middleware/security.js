import { config } from "../config.js";

export function securityHeaders(_req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-XSS-Protection", "0");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), geolocation=(), payment=(), usb=(), microphone=(self)"
  );
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' data: blob: https://covers.openlibrary.org https://archive.org https://*.archive.org https://books.google.com https://books.googleusercontent.com https://i.ytimg.com https://img.youtube.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "connect-src 'self' https://shadow-v2-kohl.vercel.app https://ymparmar.github.io https://api.github.com https://github.com https://objects.githubusercontent.com https://data-api.binance.vision https://api.binance.com https://api.coingecko.com https://api.frankfurter.app https://open.er-api.com https://api.telegram.org https://generativelanguage.googleapis.com https://api.groq.com https://openrouter.ai https://api.openai.com",
      "media-src 'self' https://archive.org https://www.archive.org https://*.archive.org",
      "frame-src https://books.google.com https://books.google.co.in https://www.youtube.com https://www.youtube-nocookie.com https://embed.ted.com",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'"
    ].join("; ")
  );
  res.removeHeader("X-Powered-By");
  next();
}

export function createRateLimiter({
  windowMs = config.rateLimitWindowMs,
  maxRequests = config.rateLimitMaxRequests
} = {}) {
  const hits = new Map();

  const cleanup = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [ip, timestamps] of hits.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) hits.delete(ip);
      else hits.set(ip, fresh);
    }
  }, Math.max(windowMs, 30_000));
  if (typeof cleanup.unref === "function") cleanup.unref();

  return function rateLimitMiddleware(req, res, next) {
    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (hits.get(ip) || []).filter((t) => t > cutoff);

    res.setHeader("X-RateLimit-Limit", String(maxRequests));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, maxRequests - recent.length - 1)));

    if (recent.length >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        error: `Too many chat requests. Please wait ${retryAfterSec}s before trying again.`
      });
    }

    recent.push(now);
    hits.set(ip, recent);
    next();
  };
}

export function isValidId(id) {
  return typeof id === "string" && /^[a-z]{3}_[a-f0-9]{12}$/.test(id);
}
