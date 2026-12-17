const http = require('node:http');
const fsSync = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT_DIR = path.resolve(__dirname);
const DATA_DIR = path.join(ROOT_DIR, 'data');
const AUTH_DB_PATH = path.join(DATA_DIR, 'auth-db.json');
const ENV_FILE_PATH = path.join(ROOT_DIR, '.env');

function loadDotEnv() {
  const vars = {};
  try {
    const raw = fsSync.readFileSync(ENV_FILE_PATH, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      vars[key] = val;
    }
  } catch {
    // .env file is optional
  }
  return vars;
}

const dotEnvVars = loadDotEnv();
const PORT = Number(process.env.PORT || dotEnvVars.PORT) || 3000;
const HOST = '0.0.0.0';
let googleClientId = (process.env.GOOGLE_CLIENT_ID || dotEnvVars.GOOGLE_CLIENT_ID || '').trim();
const DEFAULT_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyA6yEsAsV6XfZuDYYtKd92Q5eaRK23MK2Y',
  authDomain: 'vehical-fab8d.firebaseapp.com',
  projectId: 'vehical-fab8d',
  appId: '1:786862729537:web:ba9f78a960b2e82b57d9c0'
};

let firebaseConfig = {
  apiKey: (process.env.FIREBASE_API_KEY || dotEnvVars.FIREBASE_API_KEY || DEFAULT_FIREBASE_CONFIG.apiKey).trim(),
  authDomain: (process.env.FIREBASE_AUTH_DOMAIN || dotEnvVars.FIREBASE_AUTH_DOMAIN || DEFAULT_FIREBASE_CONFIG.authDomain).trim(),
  projectId: (process.env.FIREBASE_PROJECT_ID || dotEnvVars.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_CONFIG.projectId).trim(),
  appId: (process.env.FIREBASE_APP_ID || dotEnvVars.FIREBASE_APP_ID || DEFAULT_FIREBASE_CONFIG.appId).trim()
};

function isFirebaseConfigured() {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId);
}

const SESSION_COOKIE_NAME = 'fleetpulse_sid';
const REMEMBER_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days
const EPHEMERAL_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const MAX_JSON_BODY_BYTES = 64 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const BLOCKED_FILES = new Set([
  'package.json',
  'package-lock.json',
  'yarn.lock',
  'server.js',
]);

const BLOCKED_DIRS = new Set(['data', 'node_modules']);

/* ==========================================================================
   Password Hashing & Session Token Helpers
   ========================================================================== */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string' || !storedHash.includes(':')) return false;
  const [salt, originalHex] = storedHash.split(':');
  if (!salt || !originalHex) return false;
  try {
    const derived = crypto.scryptSync(String(password), salt, 64);
    const original = Buffer.from(originalHex, 'hex');
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    role: user.role,
    email: user.email,
    authProvider: user.authProvider || 'password',
    isDemo: Boolean(user.isDemo),
    createdAt: user.createdAt
  };
}

/* ==========================================================================
   Google ID Token Verification (Zero-dependency RS256 JWK verification)
   ========================================================================== */
let googleJwksCache = { keys: [], fetchedAt: 0 };

async function getGoogleJwks() {
  const now = Date.now();
  if (googleJwksCache.keys.length && now - googleJwksCache.fetchedAt < 1000 * 60 * 60) {
    return googleJwksCache.keys;
  }
  const res = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!res.ok) {
    throw new Error('Failed to fetch Google signing certificates.');
  }
  const data = await res.json();
  if (!data || !Array.isArray(data.keys)) {
    throw new Error('Invalid Google JWKS response.');
  }
  googleJwksCache = { keys: data.keys, fetchedAt: now };
  return data.keys;
}

function decodeBase64UrlJson(segment) {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
}

async function verifyGoogleIdToken(idToken, expectedClientId) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid Google ID token format.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson(headerB64);
  const payload = decodeBase64UrlJson(payloadB64);

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported Google token algorithm.');
  }

  const keys = await getGoogleJwks();
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    throw new Error('Matching Google signing key not found.');
  }

  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`);
  const signature = Buffer.from(sigB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

  const isValidSig = crypto.verify('RSA-SHA256', signingInput, publicKey, signature);
  if (!isValidSig) {
    throw new Error('Invalid Google token signature.');
  }

  const validIssuers = new Set(['accounts.google.com', 'https://accounts.google.com']);
  if (!validIssuers.has(payload.iss)) {
    throw new Error('Invalid Google token issuer.');
  }
  if (payload.aud !== expectedClientId) {
    throw new Error('Google token audience mismatch.');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || Number(payload.exp) < nowSec) {
    throw new Error('Google token has expired.');
  }
  if (!payload.email || payload.email_verified !== true) {
    throw new Error('Google account email is not verified.');
  }

  return {
    sub: String(payload.sub || ''),
    email: String(payload.email).trim().toLowerCase(),
    name: String(payload.name || payload.email.split('@')[0]).trim()
  };
}

/* ==========================================================================
   Firebase ID Token Verification (Zero-dependency RS256 X.509 verification)
   ========================================================================== */
let firebaseCertsCache = { certs: null, expiresAt: 0 };

async function getFirebaseCerts() {
  const now = Date.now();
  if (firebaseCertsCache.certs && now < firebaseCertsCache.expiresAt) {
    return firebaseCertsCache.certs;
  }
  const res = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!res.ok) {
    throw new Error('Failed to fetch Firebase public certificates.');
  }
  const certs = await res.json();
  if (!certs || typeof certs !== 'object') {
    throw new Error('Invalid Firebase certificate payload.');
  }
  const cc = res.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 1000 * 60 * 60;
  firebaseCertsCache = { certs, expiresAt: now + ttlMs };
  return certs;
}

async function verifyFirebaseIdToken(idToken, expectedProjectId) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid Firebase ID token format.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson(headerB64);
  const payload = decodeBase64UrlJson(payloadB64);

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported Firebase token algorithm.');
  }

  const certs = await getFirebaseCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Matching Firebase signing certificate not found.');
  }

  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`);
  const signature = Buffer.from(sigB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const isValidSig = crypto.verify('RSA-SHA256', signingInput, certPem, signature);
  if (!isValidSig) {
    throw new Error('Invalid Firebase token signature.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIss = `https://securetoken.google.com/${expectedProjectId}`;
  if (payload.iss !== expectedIss) {
    throw new Error('Invalid Firebase token issuer.');
  }
  if (payload.aud !== expectedProjectId) {
    throw new Error('Firebase token audience mismatch.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Missing Firebase user subject.');
  }
  if (!payload.exp || Number(payload.exp) < nowSec) {
    throw new Error('Firebase token has expired.');
  }
  if (payload.iat && Number(payload.iat) > nowSec + 300) {
    throw new Error('Firebase token issued-at timestamp is invalid.');
  }
  const signInProvider = String(payload?.firebase?.sign_in_provider || 'firebase').trim();
  if (!payload.email) {
    throw new Error('Firebase account is missing an email address.');
  }
  if (signInProvider === 'google.com' && payload.email_verified !== true) {
    throw new Error('Google account email is not verified.');
  }

  return {
    sub: String(payload.sub),
    email: String(payload.email).trim().toLowerCase(),
    name: String(payload.name || payload.email.split('@')[0]).trim(),
    signInProvider
  };
}

async function upsertEnvVars(updates) {
  let existingEnv = '';
  try {
    existingEnv = await fs.readFile(ENV_FILE_PATH, 'utf8');
  } catch {
    existingEnv = '';
  }

  const keysToReplace = new Set(Object.keys(updates));
  const lines = existingEnv
    ? existingEnv.split(/\r?\n/).filter((line) => {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) return Boolean(trimmed);
        const eq = trimmed.indexOf('=');
        if (eq === -1) return true;
        return !keysToReplace.has(trimmed.slice(0, eq).trim());
      })
    : [];

  for (const [key, val] of Object.entries(updates)) {
    if (val) lines.push(`${key}=${val}`);
  }
  await fs.writeFile(ENV_FILE_PATH, `${lines.filter(Boolean).join('\n')}\n`, 'utf8');
}

/* ==========================================================================
   Auth JSON Store (with serialized write queue)
   ========================================================================== */
let dbQueue = Promise.resolve();

function withAuthDb(mutator) {
  const run = dbQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    let db;
    try {
      const raw = await fs.readFile(AUTH_DB_PATH, 'utf8');
      db = JSON.parse(raw);
    } catch {
      db = null;
    }

    if (!db || !Array.isArray(db.users) || !Array.isArray(db.sessions)) {
      db = {
        users: [],
        sessions: []
      };
      await fs.writeFile(AUTH_DB_PATH, JSON.stringify(db, null, 2), 'utf8');
    }

    const now = Date.now();
    const beforeCount = db.sessions.length;
    db.sessions = db.sessions.filter((s) => s.expiresAt > now);
    let dirty = db.sessions.length !== beforeCount;

    const result = await mutator(db, () => {
      dirty = true;
    });

    if (dirty) {
      const tempPath = `${AUTH_DB_PATH}.tmp`;
      await fs.writeFile(tempPath, JSON.stringify(db, null, 2), 'utf8');
      await fs.rename(tempPath, AUTH_DB_PATH);
    }

    return result;
  });

  dbQueue = run.catch(() => {});
  return run;
}

/* ==========================================================================
   HTTP Request & Cookie Helpers
   ========================================================================== */
function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    ...extraHeaders
  });
  res.end(body);
}

function parseCookies(req) {
  const header = req.headers.cookie;
  const cookies = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function buildSessionCookie(token, remember) {
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax'
  ];
  if (remember) {
    attrs.push(`Max-Age=${Math.floor(REMEMBER_TTL_MS / 1000)}`);
  }
  return attrs.join('; ');
}

function buildClearSessionCookie() {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;

    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_JSON_BODY_BYTES) {
        reject(Object.assign(new Error('Request body too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        reject(Object.assign(new Error('Invalid JSON payload'), { statusCode: 400 }));
      }
    });

    req.on('error', () => {
      reject(Object.assign(new Error('Failed to read request body'), { statusCode: 400 }));
    });
  });
}

function createSessionRecord(userId, remember) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const ttl = remember ? REMEMBER_TTL_MS : EPHEMERAL_TTL_MS;
  return {
    rawToken,
    record: {
      tokenHash: hashSessionToken(rawToken),
      userId,
      remember: Boolean(remember),
      createdAt: Date.now(),
      expiresAt: Date.now() + ttl
    }
  };
}

/* ==========================================================================
   Auth API Router (/api/auth/*)
   ========================================================================== */
async function handleAuthApi(req, res, pathname) {
  const cookies = parseCookies(req);
  const currentToken = cookies[SESSION_COOKIE_NAME] || null;

  if (req.method === 'GET' && pathname === '/api/auth/config') {
    sendJson(res, 200, {
      firebaseConfigured: isFirebaseConfigured(),
      firebaseConfig: isFirebaseConfigured() ? { ...firebaseConfig } : null,
      googleOAuthConfigured: Boolean(googleClientId),
      googleClientId: googleClientId || null
    });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/auth/firebase-config') {
    if (isFirebaseConfigured()) {
      sendJson(res, 409, {
        ok: false,
        error: 'Firebase Auth is already configured on the server. Update .env or environment variables to change it.'
      });
      return;
    }

    const body = await readJsonBody(req);
    const apiKey = String(body.apiKey || '').trim();
    const authDomain = String(body.authDomain || '').trim();
    const projectId = String(body.projectId || '').trim();
    const appId = String(body.appId || '').trim();

    if (!apiKey || apiKey.length < 15) {
      sendJson(res, 400, { ok: false, error: 'Please enter a valid Firebase Web apiKey.' });
      return;
    }
    if (!authDomain || !authDomain.includes('.')) {
      sendJson(res, 400, { ok: false, error: 'Please enter a valid Firebase authDomain (e.g. your-app.firebaseapp.com).' });
      return;
    }
    if (!projectId || !/^[a-z0-9-]+$/i.test(projectId)) {
      sendJson(res, 400, { ok: false, error: 'Please enter a valid Firebase projectId.' });
      return;
    }

    await upsertEnvVars({
      FIREBASE_API_KEY: apiKey,
      FIREBASE_AUTH_DOMAIN: authDomain,
      FIREBASE_PROJECT_ID: projectId,
      FIREBASE_APP_ID: appId
    });

    firebaseConfig = { apiKey, authDomain, projectId, appId };
    sendJson(res, 200, {
      ok: true,
      firebaseConfigured: true,
      firebaseConfig: { ...firebaseConfig }
    });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/auth/google-config') {
    if (googleClientId) {
      sendJson(res, 409, {
        ok: false,
        error: 'Google Client ID is already configured on the server. Update .env or environment variables to change it.'
      });
      return;
    }

    const body = await readJsonBody(req);
    const candidate = String(body.clientId || '').trim();
    if (!/^[0-9]{6,}-[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.test(candidate)) {
      sendJson(res, 400, {
        ok: false,
        error: 'Enter a valid Google OAuth Client ID (ending in .apps.googleusercontent.com).'
      });
      return;
    }

    await upsertEnvVars({ GOOGLE_CLIENT_ID: candidate });
    googleClientId = candidate;

    sendJson(res, 200, {
      ok: true,
      googleOAuthConfigured: true,
      googleClientId
    });
    return;
  }

  if (req.method === 'GET' && pathname === '/api/auth/session') {
    if (!currentToken) {
      sendJson(res, 200, { authenticated: false, user: null });
      return;
    }

    const tokenHash = hashSessionToken(currentToken);
    const data = await withAuthDb((db) => {
      const sess = db.sessions.find((s) => s.tokenHash === tokenHash);
      if (!sess) return null;
      const user = db.users.find((u) => u.id === sess.userId);
      if (!user) return null;
      return { user: sanitizeUser(user), remember: sess.remember };
    });

    if (!data) {
      sendJson(res, 200, { authenticated: false, user: null }, {
        'Set-Cookie': buildClearSessionCookie()
      });
      return;
    }

    sendJson(res, 200, { authenticated: true, user: data.user, remember: data.remember });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req);
    const cleanEmail = String(body.email || '').trim().toLowerCase();
    const rawPassword = String(body.password || '');
    const remember = body.remember !== false;

    if (!cleanEmail) {
      sendJson(res, 400, { ok: false, field: 'email', error: 'Please enter your work email address.' });
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      sendJson(res, 400, { ok: false, field: 'email', error: 'Please enter a valid email address.' });
      return;
    }
    if (!rawPassword) {
      sendJson(res, 400, { ok: false, field: 'password', error: 'Please enter your password.' });
      return;
    }

    const result = await withAuthDb((db, markDirty) => {
      const user = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
      if (!user) {
        return {
          ok: false,
          status: 401,
          field: 'email',
          error: 'No FleetPulse account found for this email. Create an account to get started.'
        };
      }
      if (!user.passwordHash) {
        return {
          ok: false,
          status: 401,
          field: 'password',
          error: 'This account uses Google Sign-In. Click "Continue with Google" or reset your password.'
        };
      }
      if (!verifyPassword(rawPassword, user.passwordHash)) {
        return {
          ok: false,
          status: 401,
          field: 'password',
          error: 'Incorrect password. Please try again.'
        };
      }

      if (currentToken) {
        const oldHash = hashSessionToken(currentToken);
        db.sessions = db.sessions.filter((s) => s.tokenHash !== oldHash);
      }

      const { rawToken, record } = createSessionRecord(user.id, remember);
      db.sessions.push(record);
      markDirty();

      return { ok: true, user: sanitizeUser(user), rawToken, remember };
    });

    if (!result.ok) {
      sendJson(res, result.status, { ok: false, field: result.field, error: result.error });
      return;
    }

    sendJson(
      res,
      200,
      { ok: true, user: result.user, remember: result.remember },
      { 'Set-Cookie': buildSessionCookie(result.rawToken, result.remember) }
    );
    return;
  }

  if (req.method === 'POST' && (pathname === '/api/auth/firebase-session' || pathname === '/api/auth/firebase-google')) {
    if (!isFirebaseConfigured()) {
      sendJson(res, 503, {
        ok: false,
        error: 'Firebase Authentication is not configured on the server yet.'
      });
      return;
    }

    const body = await readJsonBody(req);
    const remember = body.remember !== false;
    const requestedName = String(body.name || '').trim();
    const requestedRole = String(body.role || '').trim();

    if (!body.idToken) {
      sendJson(res, 400, { ok: false, error: 'Missing Firebase ID token.' });
      return;
    }

    let fbIdentity;
    try {
      fbIdentity = await verifyFirebaseIdToken(body.idToken, firebaseConfig.projectId);
    } catch (err) {
      sendJson(res, 401, { ok: false, error: err.message || 'Firebase ID token verification failed.' });
      return;
    }

    const providerLabel = fbIdentity.signInProvider === 'google.com' ? 'firebase-google' : 'firebase-password';

    const result = await withAuthDb((db, markDirty) => {
      let user = db.users.find((u) => u.email.toLowerCase() === fbIdentity.email);
      let created = false;

      if (!user) {
        user = {
          id: `usr-${crypto.randomUUID()}`,
          name: requestedName || fbIdentity.name,
          role: requestedRole || 'Fleet Operations Lead',
          email: fbIdentity.email,
          passwordHash: null,
          authProvider: providerLabel,
          firebaseUid: fbIdentity.sub,
          isDemo: false,
          createdAt: new Date().toISOString()
        };
        db.users.push(user);
        created = true;
      } else {
        if (requestedName && (!user.name || user.name === fbIdentity.email.split('@')[0])) {
          user.name = requestedName;
        }
        if (requestedRole && !user.role) {
          user.role = requestedRole;
        }
        user.authProvider = providerLabel;
        if (!user.firebaseUid && fbIdentity.sub) user.firebaseUid = fbIdentity.sub;
      }

      if (currentToken) {
        const oldHash = hashSessionToken(currentToken);
        db.sessions = db.sessions.filter((s) => s.tokenHash !== oldHash);
      }

      const { rawToken, record } = createSessionRecord(user.id, remember);
      db.sessions.push(record);
      markDirty();

      return { ok: true, user: sanitizeUser(user), rawToken, remember, created };
    });

    sendJson(
      res,
      result.created ? 201 : 200,
      { ok: true, user: result.user, remember: result.remember, created: result.created },
      { 'Set-Cookie': buildSessionCookie(result.rawToken, result.remember) }
    );
    return;
  }

  if (req.method === 'POST' && pathname === '/api/auth/google') {
    if (!googleClientId) {
      sendJson(res, 503, {
        ok: false,
        error: 'Google Sign-In is not configured on the server yet. Add your GOOGLE_CLIENT_ID first.'
      });
      return;
    }

    const body = await readJsonBody(req);
    const remember = body.remember !== false;

    if (!body.credential) {
      sendJson(res, 400, { ok: false, error: 'Missing Google ID token credential.' });
      return;
    }

    let googleIdentity;
    try {
      googleIdentity = await verifyGoogleIdToken(body.credential, googleClientId);
    } catch (err) {
      sendJson(res, 401, { ok: false, error: err.message || 'Google ID token verification failed.' });
      return;
    }

    const result = await withAuthDb((db, markDirty) => {
      let user = db.users.find((u) => u.email.toLowerCase() === googleIdentity.email);
      let created = false;

      if (!user) {
        user = {
          id: `usr-${crypto.randomUUID()}`,
          name: googleIdentity.name,
          role: 'Fleet Operations Lead',
          email: googleIdentity.email,
          passwordHash: null,
          authProvider: 'google',
          googleSub: googleIdentity.sub,
          isDemo: false,
          createdAt: new Date().toISOString()
        };
        db.users.push(user);
        created = true;
      } else {
        user.authProvider = user.passwordHash ? user.authProvider || 'password' : 'google';
        if (!user.googleSub && googleIdentity.sub) user.googleSub = googleIdentity.sub;
      }

      if (currentToken) {
        const oldHash = hashSessionToken(currentToken);
        db.sessions = db.sessions.filter((s) => s.tokenHash !== oldHash);
      }

      const { rawToken, record } = createSessionRecord(user.id, remember);
      db.sessions.push(record);
      markDirty();

      return { ok: true, user: sanitizeUser(user), rawToken, remember, created };
    });

    sendJson(
      res,
      result.created ? 201 : 200,
      { ok: true, user: result.user, remember: result.remember, created: result.created },
      { 'Set-Cookie': buildSessionCookie(result.rawToken, result.remember) }
    );
    return;
  }

  if (req.method === 'POST' && pathname === '/api/auth/signup') {
    const body = await readJsonBody(req);
    const cleanName = String(body.name || '').trim();
    const cleanRole = String(body.role || '').trim() || 'Fleet Manager';
    const cleanEmail = String(body.email || '').trim().toLowerCase();
    const rawPassword = String(body.password || '');
    const rawConfirm = String(body.confirmPassword || '');

    if (cleanName.length < 2) {
      sendJson(res, 400, { ok: false, field: 'name', error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      sendJson(res, 400, { ok: false, field: 'email', error: 'Please enter a valid work email address.' });
      return;
    }
    if (rawPassword.length < 6) {
      sendJson(res, 400, { ok: false, field: 'password', error: 'Password must be at least 6 characters long.' });
      return;
    }
    if (rawPassword !== rawConfirm) {
      sendJson(res, 400, { ok: false, field: 'confirmPassword', error: 'Passwords do not match.' });
      return;
    }

    const result = await withAuthDb((db, markDirty) => {
      if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
        return {
          ok: false,
          status: 409,
          field: 'email',
          error: 'An account with this email already exists. Try signing in instead.'
        };
      }

      const newUser = {
        id: `usr-${crypto.randomUUID()}`,
        name: cleanName,
        role: cleanRole,
        email: cleanEmail,
        passwordHash: hashPassword(rawPassword),
        isDemo: false,
        createdAt: new Date().toISOString()
      };

      db.users.push(newUser);
      const { rawToken, record } = createSessionRecord(newUser.id, true);
      db.sessions.push(record);
      markDirty();

      return { ok: true, user: sanitizeUser(newUser), rawToken };
    });

    if (!result.ok) {
      sendJson(res, result.status, { ok: false, field: result.field, error: result.error });
      return;
    }

    sendJson(
      res,
      201,
      { ok: true, user: result.user, remember: true },
      { 'Set-Cookie': buildSessionCookie(result.rawToken, true) }
    );
    return;
  }

  if (req.method === 'POST' && pathname === '/api/auth/reset-password') {
    const body = await readJsonBody(req);
    const cleanEmail = String(body.email || '').trim().toLowerCase();
    const rawPassword = String(body.newPassword || '');
    const rawConfirm = String(body.confirmPassword || '');

    if (!isValidEmail(cleanEmail)) {
      sendJson(res, 400, { ok: false, field: 'email', error: 'Enter the registered email address.' });
      return;
    }
    if (rawPassword.length < 6) {
      sendJson(res, 400, { ok: false, field: 'password', error: 'New password must be at least 6 characters.' });
      return;
    }
    if (rawPassword !== rawConfirm) {
      sendJson(res, 400, { ok: false, field: 'confirmPassword', error: 'Passwords do not match.' });
      return;
    }

    const result = await withAuthDb((db, markDirty) => {
      const idx = db.users.findIndex((u) => u.email.toLowerCase() === cleanEmail);
      if (idx === -1) {
        return {
          ok: false,
          status: 404,
          field: 'email',
          error: 'No account found with that email address.'
        };
      }

      const targetUserId = db.users[idx].id;
      db.users[idx].passwordHash = hashPassword(rawPassword);
      db.sessions = db.sessions.filter((s) => s.userId !== targetUserId);
      markDirty();
      return { ok: true };
    });

    if (!result.ok) {
      sendJson(res, result.status, { ok: false, field: result.field, error: result.error });
      return;
    }

    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === 'PATCH' && pathname === '/api/auth/profile') {
    if (!currentToken) {
      sendJson(res, 401, { ok: false, error: 'Authentication required.' });
      return;
    }

    const body = await readJsonBody(req);
    const cleanName = String(body.name || '').trim();
    const cleanRole = String(body.role || '').trim();
    const cleanEmail = String(body.email || '').trim().toLowerCase();

    if (!cleanName || !cleanRole || !isValidEmail(cleanEmail)) {
      sendJson(res, 400, { ok: false, error: 'Please provide valid name, role, and email.' });
      return;
    }

    const tokenHash = hashSessionToken(currentToken);
    const result = await withAuthDb((db, markDirty) => {
      const sess = db.sessions.find((s) => s.tokenHash === tokenHash);
      if (!sess) {
        return { ok: false, status: 401, error: 'Session expired. Please sign in again.' };
      }

      const idx = db.users.findIndex((u) => u.id === sess.userId);
      if (idx === -1) {
        return { ok: false, status: 404, error: 'User account not found.' };
      }

      const conflict = db.users.some((u) => u.id !== sess.userId && u.email.toLowerCase() === cleanEmail);
      if (conflict) {
        return { ok: false, status: 409, error: 'Another account already uses this email address.' };
      }

      db.users[idx] = {
        ...db.users[idx],
        name: cleanName,
        role: cleanRole,
        email: cleanEmail
      };
      markDirty();
      return { ok: true, user: sanitizeUser(db.users[idx]) };
    });

    if (!result.ok) {
      sendJson(res, result.status, { ok: false, error: result.error });
      return;
    }

    sendJson(res, 200, { ok: true, user: result.user });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/auth/logout') {
    if (currentToken) {
      const tokenHash = hashSessionToken(currentToken);
      await withAuthDb((db, markDirty) => {
        const prev = db.sessions.length;
        db.sessions = db.sessions.filter((s) => s.tokenHash !== tokenHash);
        if (db.sessions.length !== prev) markDirty();
      });
    }

    sendJson(res, 200, { ok: true }, { 'Set-Cookie': buildClearSessionCookie() });
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Unknown auth endpoint.' });
}

/* ==========================================================================
   Static File Serving
   ========================================================================== */
function resolveSafePath(requestUrl) {
  const { pathname } = new URL(requestUrl, 'http://localhost');
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const segments = relativePath.split('/').filter(Boolean);
  if (
    segments.length === 0 ||
    segments.some((seg) => seg === '..' || seg.startsWith('.') || seg.includes('\\') || seg.includes('\0')) ||
    BLOCKED_DIRS.has(segments[0].toLowerCase()) ||
    BLOCKED_FILES.has(relativePath.toLowerCase())
  ) {
    return null;
  }

  const resolved = path.resolve(ROOT_DIR, relativePath);
  if (!resolved.startsWith(ROOT_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url || '/', 'http://localhost');

  if (pathname.startsWith('/api/auth/')) {
    try {
      await handleAuthApi(req, res, pathname);
    } catch (err) {
      const status = err.statusCode || 500;
      sendJson(res, status, { ok: false, error: err.message || 'Internal Server Error' });
    }
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  const filePath = resolveSafePath(req.url || '/');
  if (!filePath) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = req.method === 'HEAD' ? null : await fs.readFile(filePath);
    const isCodeAsset = ext === '.html' || ext === '.js' || ext === '.css';

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Content-Type-Options': 'nosniff',
      ...(isCodeAsset ? { 'Cache-Control': 'no-cache, must-revalidate' } : {})
    });
    res.end(content);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`FleetPulse server running at http://${HOST}:${PORT}`);
});
