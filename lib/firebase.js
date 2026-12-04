/**
 * Firebase Admin SDK Initialization (Cloud Firestore + Firebase Storage)
 * Supports:
 * 1. FIREBASE_SERVICE_ACCOUNT_JSON (raw JSON string or base64-encoded JSON)
 * 2. FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY
 * Optional: FIREBASE_STORAGE_BUCKET (defaults to <projectId>.firebasestorage.app)
 */
const crypto = require('crypto');

let fbApp = null;
let fbFirestore = null;
let fbStorage = null;
try {
  fbApp = require('firebase-admin/app');
  fbFirestore = require('firebase-admin/firestore');
  fbStorage = require('firebase-admin/storage');
} catch (e) {
  fbApp = null;
  fbFirestore = null;
  fbStorage = null;
}

let cachedClients = null;
let mockOverride = null;

function parseServiceAccountFromEnv() {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (rawJson && String(rawJson).trim()) {
    const trimmed = String(rawJson).trim();
    const candidates = [trimmed];
    if (!trimmed.startsWith('{')) {
      try {
        candidates.push(Buffer.from(trimmed, 'base64').toString('utf8'));
      } catch (_) {}
    }
    for (const candidate of candidates) {
      try {
        const parsed = JSON.parse(candidate);
        if (parsed && parsed.project_id && parsed.client_email && parsed.private_key) {
          return {
            projectId: parsed.project_id,
            clientEmail: parsed.client_email,
            privateKey: String(parsed.private_key).replace(/\\n/g, '\n')
          };
        }
      } catch (_) {}
    }
  }

  const projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
  if (projectId && clientEmail && privateKey) {
    return { projectId, clientEmail, privateKey };
  }
  return null;
}

function getBucketName(projectId) {
  const explicit = (process.env.FIREBASE_STORAGE_BUCKET || '').trim();
  if (explicit) return explicit.replace(/^gs:\/\//i, '').replace(/\/+$/, '');
  return projectId ? `${projectId}.firebasestorage.app` : '';
}

function isFirebaseConfigured() {
  if (mockOverride) return Boolean(mockOverride.firestore);
  return Boolean(fbApp && fbFirestore && fbStorage && parseServiceAccountFromEnv());
}

function initFirebase() {
  if (mockOverride) return mockOverride;
  if (cachedClients) return cachedClients;
  if (!fbApp || !fbFirestore || !fbStorage) {
    throw new Error('FIREBASE_SDK_MISSING: Paket firebase-admin belum terpasang.');
  }

  const creds = parseServiceAccountFromEnv();
  if (!creds) {
    throw new Error('FIREBASE_NOT_CONFIGURED: Environment Variables Firebase belum diisi.');
  }

  const bucketName = getBucketName(creds.projectId);
  const appName = 'warga-havaland-app';
  let app = fbApp.getApps().find((a) => a && a.name === appName);
  if (!app) {
    app = fbApp.initializeApp(
      {
        credential: fbApp.cert(creds),
        storageBucket: bucketName || undefined
      },
      appName
    );
  }

  const firestore = fbFirestore.getFirestore(app);
  try {
    firestore.settings({ ignoreUndefinedProperties: true });
  } catch (_) {}

  const storage = fbStorage.getStorage(app);
  const bucket = bucketName ? storage.bucket(bucketName) : null;

  cachedClients = {
    app,
    firestore,
    bucket,
    bucketName,
    FieldValue: fbFirestore.FieldValue
  };
  return cachedClients;
}

let cachedBucketStatus = { bucketName: '', exists: false, checkedAt: 0 };

async function isBucketAvailable() {
  if (mockOverride) return Boolean(mockOverride.bucket);
  try {
    const { bucket, bucketName } = initFirebase();
    if (!bucket || !bucketName) return false;
    const now = Date.now();
    if (
      cachedBucketStatus.bucketName === bucketName &&
      (cachedBucketStatus.exists || now - cachedBucketStatus.checkedAt < 60000)
    ) {
      return cachedBucketStatus.exists;
    }
    if (typeof bucket.exists !== 'function') return true;
    const [exists] = await bucket.exists();
    cachedBucketStatus = { bucketName, exists: Boolean(exists), checkedAt: now };
    return Boolean(exists);
  } catch (_) {
    return false;
  }
}

function parseDataUrl(dataUrl) {
  const m = String(dataUrl || '').trim().match(/^data:(image\/(?:webp|jpeg|jpg|png|gif));base64,([A-Za-z0-9+/=]+)$/i);
  if (!m) return null;
  const rawMime = m[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const ext = mimeType.split('/')[1].replace('jpeg', 'jpg');
  const buffer = Buffer.from(m[2], 'base64');
  return { mimeType, ext, buffer };
}

function buildFirebaseDownloadUrl(bucketName, objectPath, token) {
  return `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(objectPath)}?alt=media&token=${token}`;
}

async function uploadDataUrlImage(dataUrl, pathPrefix) {
  const clean = String(dataUrl || '').trim();
  if (!clean) return '';
  if (!clean.startsWith('data:image/')) return clean;

  const parsed = parseDataUrl(clean);
  if (!parsed) {
    throw new Error('Format data gambar tidak valid untuk diunggah ke Firebase Storage.');
  }

  const { bucket, bucketName } = initFirebase();
  if (!bucket || !bucketName) {
    throw new Error('FIREBASE_STORAGE_BUCKET belum dikonfigurasi.');
  }

  const token = crypto.randomUUID();
  const safePrefix = String(pathPrefix || 'uploads/img').replace(/[^a-zA-Z0-9/_-]/g, '_');
  const objectPath = `${safePrefix}.${parsed.ext}`;

  await bucket.file(objectPath).save(parsed.buffer, {
    resumable: false,
    validation: false,
    metadata: {
      contentType: parsed.mimeType,
      cacheControl: 'public, max-age=31536000',
      metadata: {
        firebaseStorageDownloadTokens: token
      }
    }
  });

  return buildFirebaseDownloadUrl(bucketName, objectPath, token);
}

function extractStoragePathFromUrl(url) {
  const s = String(url || '').trim();
  const m = s.match(/^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/([^/]+)\/o\/([^?]+)/i);
  if (!m) return null;
  return {
    bucketName: decodeURIComponent(m[1]),
    objectPath: decodeURIComponent(m[2])
  };
}

async function deleteStorageObjectByUrl(url) {
  const target = extractStoragePathFromUrl(url);
  if (!target) return false;
  try {
    const { bucket, bucketName } = initFirebase();
    if (!bucket || (bucketName && target.bucketName !== bucketName)) return false;
    await bucket.file(target.objectPath).delete({ ignoreNotFound: true });
    return true;
  } catch (err) {
    console.warn('[Firebase Storage Cleanup Warning]', err.message);
    return false;
  }
}

function _setMockClients(mock) {
  mockOverride = mock;
  cachedClients = null;
  cachedBucketStatus = { bucketName: '', exists: false, checkedAt: 0 };
}

module.exports = {
  get isConfigured() {
    return isFirebaseConfigured();
  },
  initFirebase,
  isBucketAvailable,
  parseServiceAccountFromEnv,
  getBucketName,
  parseDataUrl,
  uploadDataUrlImage,
  deleteStorageObjectByUrl,
  _setMockClients
};
