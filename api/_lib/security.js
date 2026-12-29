import crypto from 'node:crypto';

const SESSION_COOKIE_NAME = 'lifesaver_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours

// Use env SESSION_SECRET if provided, otherwise generate a cryptographically strong ephemeral key per server process.
const EPHEMERAL_SESSION_KEY = crypto.randomBytes(32);

function getSessionSecret() {
  const configured = process.env.SESSION_SECRET;
  if (configured && configured.length >= 16) {
    return configured;
  }
  return EPHEMERAL_SESSION_KEY;
}

// In-memory first-run claimed admin credentials (used ONLY when ADMIN_EMAIL/ADMIN_PASSWORD_HASH env vars are unset in preview).
let claimedAdmin = null;

// In-memory sliding-window rate limiter store.
const rateLimitBuckets = new Map();

function cleanupRateBuckets() {
  const now = Date.now();
  if (rateLimitBuckets.size < 2000) return;
  for (const [key, entry] of rateLimitBuckets.entries()) {
    if (now > entry.resetAt) {
      rateLimitBuckets.delete(key);
    }
  }
}

export function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function checkRateLimit(req, bucketName, maxRequests = 30, windowMs = 60_000) {
  cleanupRateBuckets();
  const ip = getClientIp(req);
  const key = `${bucketName}:${ip}`;
  const now = Date.now();
  let entry = rateLimitBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + windowMs };
    rateLimitBuckets.set(key, entry);
  }
  entry.count += 1;
  return {
    allowed: entry.count <= maxRequests,
    remaining: Math.max(0, maxRequests - entry.count),
    resetAt: entry.resetAt
  };
}

export function verifyCsrfRequest(req) {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  // Accept explicit custom header from our same-origin frontend fetch client.
  const customHeader = req.headers['x-requested-with'];
  if (typeof customHeader === 'string' && customHeader.toLowerCase() === 'lifesaver') {
    return true;
  }
  // Otherwise require Origin matching Host / X-Forwarded-Host.
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (!origin || !host) return false;
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host === host.split(',')[0].trim();
  } catch {
    return false;
  }
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function createSessionToken(email) {
  const payload = {
    email: String(email).toLowerCase(),
    role: 'admin',
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
    jti: crypto.randomBytes(12).toString('hex')
  };
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(base64UrlDecode(encoded));
    if (!payload || payload.role !== 'admin' || typeof payload.exp !== 'number') return null;
    if (Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export function getAuthenticatedAdmin(req) {
  const cookies = parseCookies(req.headers.cookie);
  const tokenFromCookie = cookies[SESSION_COOKIE_NAME];
  const session = verifySessionToken(tokenFromCookie);
  if (session) return session;
  return null;
}

export function setSessionCookie(res, token) {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const cookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`;
  res.setHeader('Set-Cookie', cookie);
}

export function clearSessionCookie(res) {
  const cookie = `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`;
  res.setHeader('Set-Cookie', cookie);
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordHash(password, storedHash) {
  if (!password || !storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const derived = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(hexHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function getConfiguredEnvAdmins() {
  const admins = [];
  const email1 = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const hash1 = (process.env.ADMIN_PASSWORD_HASH || '').trim();
  if (email1 && hash1) {
    admins.push({ email: email1, passwordHash: hash1, slot: 1 });
  }

  const email2 = (process.env.ADMIN_EMAIL_2 || '').trim().toLowerCase();
  const hash2 = (process.env.ADMIN_PASSWORD_HASH_2 || '').trim() || hash1;
  if (email2 && hash2 && email2 !== email1) {
    admins.push({ email: email2, passwordHash: hash2, slot: 2 });
  }
  return admins;
}

export function getAdminAuthStatus() {
  const envAdmins = getConfiguredEnvAdmins();
  if (envAdmins.length > 0) {
    return { configured: true, mode: 'env', needsSetup: false, adminCount: envAdmins.length };
  }
  if (claimedAdmin) {
    return { configured: true, mode: 'claimed', needsSetup: false, adminCount: 1 };
  }
  return {
    configured: false,
    mode: process.env.VERCEL ? 'unconfigured_vercel' : 'setup_available',
    needsSetup: !process.env.VERCEL,
    adminCount: 0
  };
}

export function claimFirstRunAdmin(email, password) {
  const status = getAdminAuthStatus();
  if (!status.needsSetup) {
    return { ok: false, error: 'Admin account is already configured.' };
  }
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!isValidEmail(cleanEmail)) {
    return { ok: false, error: 'Please provide a valid admin email address.' };
  }
  if (typeof password !== 'string' || password.length < 10) {
    return { ok: false, error: 'Admin password must be at least 10 characters long.' };
  }
  claimedAdmin = {
    email: cleanEmail,
    passwordHash: hashPassword(password)
  };
  return { ok: true, email: cleanEmail };
}

export function verifyAdminCredentials(email, password) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const envAdmins = getConfiguredEnvAdmins();

  if (envAdmins.length > 0) {
    let matched = false;
    for (const admin of envAdmins) {
      const emailOk = safeStringEqual(cleanEmail, admin.email);
      const passOk = verifyPasswordHash(password, admin.passwordHash);
      if (emailOk && passOk) {
        matched = true;
      }
    }
    return matched;
  }
  if (claimedAdmin) {
    const emailOk = safeStringEqual(cleanEmail, claimedAdmin.email);
    const passOk = verifyPasswordHash(password, claimedAdmin.passwordHash);
    return emailOk && passOk;
  }
  return false;
}

function safeStringEqual(a, b) {
  const bufA = Buffer.from(String(a || ''));
  const bufB = Buffer.from(String(b || ''));
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function sanitizeText(value, maxLength = 200) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function normalizeIndianMobile(value) {
  let digits = String(value == null ? '' : value).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits;
}

export function isValidIndianMobile(digits) {
  return /^[6-9]\d{9}$/.test(String(digits || ''));
}

export function isValidEmail(email) {
  if (!email) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email)) && String(email).length <= 160;
}

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
export const EMERGENCY_LEVELS = ['Normal', 'Urgent', 'Critical'];
export const AVAILABILITY_OPTIONS = ['Available', 'Temporarily Unavailable'];
export const ADMIN_AVAILABILITY_OPTIONS = ['Available', 'Temporarily Unavailable', 'Deactivated'];
export const REQUEST_STATUS_OPTIONS = ['Pending', 'Fulfilled', 'Cancelled'];
export const CONTACT_STATUS_OPTIONS = ['Pending', 'Reviewed', 'Contacted', 'Donor Approved', 'Declined', 'Closed'];
export const MESSAGE_STATUS_OPTIONS = ['New', 'Reviewed', 'Resolved'];

export function escapeCsvCell(value) {
  let str = String(value == null ? '' : value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function parseJsonBody(req) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 100_000) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

export function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}
