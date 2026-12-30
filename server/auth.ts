import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import type { StaffUser, UserRole } from './types.ts';

export type StaffRole = Extract<UserRole, 'Admin' | 'Receptionist' | 'Doctor'>;

export interface AuthenticatedStaff {
  id: string;
  email: string;
  fullName: string;
  role: StaffRole;
  doctorId?: string;
}

export interface AuthRequest extends Request {
  staffUser?: AuthenticatedStaff;
}

// Signing key from env when provided; random in-memory key fallback (no hardcoded secret).
const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
export const SESSION_COOKIE_NAME = 'eyecare_session';

// Lightweight in-memory failed-login throttle (per IP)
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_LOGIN_ATTEMPTS = 12;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export function checkLoginRateLimit(ip: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    return { allowed: true };
  }
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true };
}

export function recordFailedLogin(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearFailedLogins(ip: string): void {
  loginAttempts.delete(ip);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, expected.length);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function computePasswordVersion(passwordHash: string): string {
  return crypto.createHash('sha256').update(passwordHash).digest('hex').slice(0, 12);
}

export function getEnvAdminConfig(): {
  configured: boolean;
  email: string;
  password: string;
} {
  const email = (process.env.ADMIN_EMAIL || 'admin@eyecare.local').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  return {
    configured: password.trim().length > 0,
    email,
    password,
  };
}

export function verifyEnvAdminCredentials(email: string, password: string): AuthenticatedStaff | null {
  const envAdmin = getEnvAdminConfig();
  if (!envAdmin.configured) return null;
  if (email.trim().toLowerCase() !== envAdmin.email) return null;
  const a = Buffer.from(password, 'utf-8');
  const b = Buffer.from(envAdmin.password, 'utf-8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return {
    id: 'USR-ENV-ADMIN',
    email: envAdmin.email,
    fullName: 'Clinic Administrator',
    role: 'Admin',
  };
}

interface TokenPayload {
  sub: string;
  email: string;
  fullName: string;
  role: StaffRole;
  doctorId?: string;
  hv?: string;
  exp: number;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): string {
  const pad = '='.repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64').toString('utf-8');
}

export function signSessionToken(user: AuthenticatedStaff, passwordHash?: string): string {
  const payload: TokenPayload = {
    sub: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    doctorId: user.doctorId,
    hv: passwordHash ? computePasswordVersion(passwordHash) : undefined,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const body = base64UrlEncode(JSON.stringify(payload));
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', SESSION_SECRET).update(body).digest()
  );
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', SESSION_SECRET).update(body).digest()
  );
  const a = Buffer.from(sig, 'utf-8');
  const b = Buffer.from(expectedSig, 'utf-8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(body)) as TokenPayload;
    if (!parsed || typeof parsed.sub !== 'string' || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    if (!['Admin', 'Receptionist', 'Doctor'].includes(parsed.role)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setSessionCookie(res: Response, token: string): void {
  const maxAgeSec = Math.floor(TOKEN_TTL_MS / 1000);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function parseCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const raw of pairs) {
    const idx = raw.indexOf('=');
    if (idx === -1) continue;
    const key = raw.slice(0, idx).trim();
    if (key === name) {
      const value = raw.slice(idx + 1).trim();
      try {
        return decodeURIComponent(value) || null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function sanitizeStaffUser(user: StaffUser): AuthenticatedStaff & { createdAt: string; active: boolean } {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    doctorId: user.doctorId,
    active: user.active,
    createdAt: user.createdAt,
  };
}

export function extractBearerToken(req: Request): string | null {
  const header = req.header('authorization') || '';
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

export function extractSessionToken(req: Request): { token: string | null; source: 'bearer' | 'cookie' | null } {
  const bearer = extractBearerToken(req);
  if (bearer) return { token: bearer, source: 'bearer' };
  const cookieToken = parseCookie(req.header('cookie'), SESSION_COOKIE_NAME);
  if (cookieToken) return { token: cookieToken, source: 'cookie' };
  return { token: null, source: null };
}

function isSameOriginOrCustomHeader(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.header('x-requested-with') === 'EyeCareAI') return true;

  const origin = req.header('origin');
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost = (req.header('x-forwarded-host') || '').split(',')[0]?.trim().toLowerCase();
    const host = (req.header('host') || '').trim().toLowerCase();
    return Boolean((forwardedHost && originHost === forwardedHost) || (host && originHost === host));
  } catch {
    return false;
  }
}

export function resolveAuthenticatedStaff(
  req: Request,
  findStaffById: (id: string) => StaffUser | undefined
): { user?: AuthenticatedStaff; source?: 'bearer' | 'cookie'; error?: string; status?: number } {
  const { token, source } = extractSessionToken(req);
  if (!token || !source) {
    return { status: 401, error: 'Authentication required. Please sign in.' };
  }

  if (source === 'cookie' && !isSameOriginOrCustomHeader(req)) {
    return { status: 403, error: 'Request origin could not be verified. Please refresh and try again.' };
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    return { status: 401, error: 'Session expired or invalid. Please sign in again.' };
  }

  // Env-configured admin user is valid only while ADMIN_PASSWORD is set
  if (payload.sub === 'USR-ENV-ADMIN') {
    const envAdmin = getEnvAdminConfig();
    if (!envAdmin.configured || envAdmin.email !== payload.email) {
      return { status: 401, error: 'Session is no longer valid. Please sign in again.' };
    }
    return {
      source,
      user: {
        id: 'USR-ENV-ADMIN',
        email: envAdmin.email,
        fullName: 'Clinic Administrator',
        role: 'Admin',
      },
    };
  }

  const user = findStaffById(payload.sub);
  if (!user || !user.active) {
    return { status: 401, error: 'Account is disabled or removed. Please sign in again.' };
  }

  // Verify password version so changing or resetting a password immediately invalidates old sessions
  const expectedHv = computePasswordVersion(user.passwordHash);
  if (
    !payload.hv ||
    payload.hv.length !== expectedHv.length ||
    !crypto.timingSafeEqual(Buffer.from(payload.hv, 'utf-8'), Buffer.from(expectedHv, 'utf-8'))
  ) {
    return { status: 401, error: 'Your password was updated. Please sign in again.' };
  }

  return {
    source,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      doctorId: user.doctorId,
    },
  };
}

export function createRequireAuth(
  findStaffById: (id: string) => StaffUser | undefined
) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const result = resolveAuthenticatedStaff(req, findStaffById);
    if (!result.user) {
      res.status(result.status || 401).json({ error: result.error || 'Authentication required.' });
      return;
    }
    req.staffUser = result.user;
    next();
  };
}

export function requireRoles(...allowed: StaffRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.staffUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowed.includes(req.staffUser.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}
