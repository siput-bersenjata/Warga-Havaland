/**
 * Auth Middleware — Validates session tokens for protected API endpoints
 * Used by: api/transaksi.js, api/aspirasi.js, api/warga.js
 */

const crypto = require('crypto');

// Statless HMAC-SHA256 Token Signing (works reliably across all Vercel Serverless instances)
const revokedTokenIds = new Set();

// Session TTL: 30 days
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

// User accounts with PRE-COMPUTED SHA-256 password hashes.
// Plaintext passwords are NEVER stored in source code.
const ADMIN_HASH = process.env.ADMIN_PASSWORD_HASH || '5d34f17cb4318d6afabdd2db5296372fc55c87be9591fdd57af1771eaef123f9';

function getSigningSecret() {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  const seedSource =
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
    (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL
      ? `${process.env.FIREBASE_PROJECT_ID}|${process.env.FIREBASE_CLIENT_EMAIL}`
      : '') ||
    '';
  const seed = seedSource + '|' + ADMIN_HASH + '|havaland-token-secret-v2';
  return crypto.createHash('sha256').update(seed).digest('hex');
}

function base64UrlEncode(str) {
  return Buffer.from(str, 'utf8').toString('base64url');
}

function base64UrlDecode(str) {
  return Buffer.from(str, 'base64url').toString('utf8');
}

function signTokenPayload(payload) {
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifySignedToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(payloadB64).digest('base64url');
  const sigBuf = Buffer.from(sigB64);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(payloadB64));
    if (!payload || !payload.username || !payload.exp) return null;
    if (Date.now() > payload.exp) return null;
    if (payload.jti && revokedTokenIds.has(payload.jti)) return null;
    return payload;
  } catch (e) {
    return null;
  }
}

const USERS = [
  {
    username: "admin",
    passwordHash: ADMIN_HASH,
    nama: "Admin RT 04 Havaland",
    role: "Administrator RT",
    blok: "Kantor RT",
    isAdmin: true
  }
];

/**
 * Authenticate a user by username + password
 * Supports Firebase Firestore, Neon PostgreSQL, and fallback USERS array.
 * @returns {Promise<object|null>} session object or null
 */
async function authenticate(username, password) {
  const cleanUsername = (username || '').toLowerCase().trim();
  if (!cleanUsername || !password) return null;

  const hash = crypto.createHash('sha256').update(password).digest('hex');
  let user = null;

  const store = require('./store');
  if (store && store.isConfigured) {
    try {
      const row = await store.findUserByUsername(cleanUsername);
      if (row && hash === row.password_hash) {
        user = {
          id: row.id,
          username: row.username,
          nama: row.nama,
          role: row.role,
          blok: row.blok,
          isAdmin: Boolean(row.is_admin)
        };
      }
    } catch (err) {
      console.error('[Auth Database Error]', err.message);
      // Fall through to memory fallback
    }
  }

  // 2. Fallback to in-memory USERS (e.g. default admin or offline mode)
  if (!user) {
    const memoryUser = USERS.find(u => u.username.toLowerCase() === cleanUsername);
    if (memoryUser && hash === memoryUser.passwordHash) {
      user = {
        username: memoryUser.username,
        nama: memoryUser.nama,
        role: memoryUser.role,
        blok: memoryUser.blok,
        isAdmin: memoryUser.isAdmin
      };
    }
  }

  if (!user) return null;

  // Create stateless signed HMAC session token
  const createdAt = Date.now();
  const expiresAt = createdAt + SESSION_TTL_MS;
  const jti = crypto.randomUUID();
  const safeUser = {
    username: user.username,
    nama: user.nama,
    role: user.role,
    blok: user.blok,
    isAdmin: Boolean(user.isAdmin)
  };
  const token = signTokenPayload({
    ...safeUser,
    jti,
    iat: createdAt,
    exp: expiresAt
  });

  return {
    token,
    user: safeUser,
    createdAt,
    expiresAt
  };
}

/**
 * Validate a session token from Authorization header
 * @param {string} authHeader - "Bearer <token>"
 * @returns {object|null} user object or null
 */
function validateToken(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const payload = verifySignedToken(token);
  if (!payload) return null;
  return {
    username: payload.username,
    nama: payload.nama,
    role: payload.role,
    blok: payload.blok,
    isAdmin: Boolean(payload.isAdmin)
  };
}

/**
 * Remove a session (logout)
 */
function revokeToken(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const payload = verifySignedToken(token);
  if (payload && payload.jti) {
    revokedTokenIds.add(payload.jti);
    return true;
  }
  return false;
}

/**
 * Set standard CORS and security headers on API response
 */
function setCorsHeaders(res, allowedOrigin) {
  const origin = allowedOrigin || process.env.ALLOWED_ORIGIN || '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');
}

/**
 * Handle OPTIONS preflight
 */
function handlePreflight(req, res) {
  if (req.method === 'OPTIONS') {
    setCorsHeaders(res);
    res.status(204).end();
    return true;
  }
  return false;
}

/**
 * Sanitize error messages — never leak internal details to client
 */
function safeErrorResponse(res, statusCode, userMessage, internalError) {
  if (internalError) {
    console.error(`[API Error ${statusCode}]`, internalError);
  }
  return res.status(statusCode).json({
    success: false,
    error: userMessage
  });
}

/**
 * Validate string input length
 */
function validateStringLength(value, fieldName, maxLen = 500) {
  if (typeof value !== 'string') return null;
  if (value.length > maxLen) {
    return `${fieldName} terlalu panjang (maks ${maxLen} karakter).`;
  }
  return null;
}

function isAdminUser(user) {
  return Boolean(user && (user.isAdmin || user.role === 'Administrator RT' || user.role === 'Admin RT'));
}

function isFinanceUser(user) {
  return isAdminUser(user) || Boolean(user && user.role === 'Bendahara RT');
}

function isPengurusUser(user) {
  return isAdminUser(user) || Boolean(user && (user.role === 'Pengurus RT' || user.role === 'Bendahara RT'));
}

module.exports = {
  authenticate,
  validateToken,
  revokeToken,
  isAdminUser,
  isFinanceUser,
  isPengurusUser,
  setCorsHeaders,
  handlePreflight,
  safeErrorResponse,
  validateStringLength,
  USERS
};
