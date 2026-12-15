import "server-only";
import { ForbiddenError } from "@/lib/auth/permissions";

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, private",
} as const;

/**
 * Verifies that browser state-changing requests originate from the same host,
 * defending against Cross-Site Request Forgery (CSRF).
 */
export function assertSameOrigin(request: Request): void {
  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    const secFetchSite = request.headers
      .get("sec-fetch-site")
      ?.trim()
      .toLowerCase();
    if (secFetchSite === "cross-site") {
      throw new ForbiddenError("Cross-origin requests are not allowed.");
    }
    return;
  }

  let originHost: string;
  try {
    originHost = new URL(originHeader).host.toLowerCase();
  } catch {
    throw new ForbiddenError("Invalid request origin.");
  }

  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const directHost = request.headers.get("host")?.trim();
  let urlHost = "";
  try {
    urlHost = new URL(request.url).host;
  } catch {
    urlHost = "";
  }

  const expectedHost = (forwardedHost || directHost || urlHost).toLowerCase();
  if (!expectedHost || originHost !== expectedHost) {
    throw new ForbiddenError("Cross-origin requests are not allowed.");
  }
}

/**
 * Sliding-window per-instance rate limiter for authentication attempts.
 * Note: In serverless deployments, each instance maintains its own window;
 * this complements Supabase Auth's built-in project-level rate limits.
 */
interface AttemptBucket {
  timestamps: number[];
}

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 10;
const attemptStore = new Map<string, AttemptBucket>();

export function getClientRateLimitKey(request: Request, email: string): string {
  const forwardedFor = request.headers
    .get("x-forwarded-for")
    ?.split(",")[0]
    ?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  const ip = forwardedFor || realIp || "unknown-ip";
  return `${ip}:${email.trim().toLowerCase()}`;
}

export function checkLoginRateLimit(
  key: string,
  nowMs: number = Date.now()
): { allowed: boolean; retryAfterSeconds: number } {
  const cutoff = nowMs - LOGIN_WINDOW_MS;
  const bucket = attemptStore.get(key);

  if (!bucket) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const recent = bucket.timestamps.filter((ts) => ts > cutoff);
  if (recent.length === 0) {
    attemptStore.delete(key);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  bucket.timestamps = recent;

  if (recent.length >= MAX_LOGIN_ATTEMPTS) {
    const oldest = recent[0];
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + LOGIN_WINDOW_MS - nowMs) / 1000)
    );
    return { allowed: false, retryAfterSeconds };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordFailedLoginAttempt(
  key: string,
  nowMs: number = Date.now()
): void {
  const cutoff = nowMs - LOGIN_WINDOW_MS;
  const bucket = attemptStore.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);
  bucket.timestamps.push(nowMs);
  attemptStore.set(key, bucket);
}

export function resetLoginRateLimit(key: string): void {
  attemptStore.delete(key);
}

export function clearAllRateLimitsForTests(): void {
  attemptStore.clear();
}
