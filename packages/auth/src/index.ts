import { SignJWT, jwtVerify, type JWTPayload } from "jose";

// ─── Types ─────────────────────────────────────────────────────────────────────

export interface TokenPayload extends JWTPayload {
  userId: string;
  tenantId: string;
  role: string;
}

export interface AuthConfig {
  /** Must be at least 32 chars. Load from env, never hardcode. */
  jwtSecret: string;
  accessTokenTtl?: string;  // default: "15m"
  refreshTokenTtl?: string; // default: "30d"
}

// ─── Token utilities ───────────────────────────────────────────────────────────

export function createAuthService(config: AuthConfig) {
  const secret = new TextEncoder().encode(config.jwtSecret);
  const accessTtl = config.accessTokenTtl ?? "15m";
  const refreshTtl = config.refreshTokenTtl ?? "30d";

  async function signAccessToken(payload: Omit<TokenPayload, keyof JWTPayload>): Promise<string> {
    return new SignJWT({ ...payload })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime(accessTtl)
      .sign(secret);
  }

  async function signRefreshToken(payload: Omit<TokenPayload, keyof JWTPayload>): Promise<string> {
    return new SignJWT({ ...payload })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime(refreshTtl)
      .sign(secret);
  }

  async function verifyToken(token: string): Promise<TokenPayload> {
    const { payload } = await jwtVerify(token, secret);
    return payload as TokenPayload;
  }

  return { signAccessToken, signRefreshToken, verifyToken };
}

// ─── Password hashing ──────────────────────────────────────────────────────────
// Using Web Crypto API (available in Node 20+, Edge, browser)
// Avoids bcrypt's native dependency issues in edge runtimes.

const ITERATIONS = 600_000;
const HASH_ALGO = "SHA-256";

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: ITERATIONS, hash: HASH_ALGO },
    keyMaterial,
    256
  );
  const saltHex = Buffer.from(salt).toString("hex");
  const hashHex = Buffer.from(bits).toString("hex");
  return `pbkdf2:${ITERATIONS}:${saltHex}:${hashHex}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [, iterations, saltHex, hashHex] = stored.split(":");
  if (!iterations || !saltHex || !hashHex) return false;

  const salt = Buffer.from(saltHex, "hex");
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: parseInt(iterations, 10), hash: HASH_ALGO },
    keyMaterial,
    256
  );
  const candidate = Buffer.from(bits).toString("hex");

  // Constant-time comparison to prevent timing attacks
  return timingSafeEqual(candidate, hashHex);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)!;
  }
  return diff === 0;
}

// ─── Tenant resolution ─────────────────────────────────────────────────────────

/**
 * Resolves the tenant slug from a hostname.
 * Supports: slug.platform.com  →  slug
 *           custom-domain.com  →  looked up separately in DB
 */
export function extractTenantSlug(hostname: string, baseDomain: string): string | null {
  if (hostname === baseDomain) return null;
  if (hostname.endsWith(`.${baseDomain}`)) {
    return hostname.slice(0, -(baseDomain.length + 1)) || null;
  }
  return null; // custom domain — caller must look up in TenantSettings
}
