const store = require('../lib/store');

// Hanya gambar raster yang aman disajikan inline (SVG ditolak agar tidak bisa
// menjalankan skrip saat dibuka langsung di browser).
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_BYTES = 5 * 1024 * 1024;

function parseImageDataUrl(value) {
  const s = String(value || '').trim();
  const m = s.match(/^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i);
  if (!m) return null;
  const mime = m[1].toLowerCase();
  if (!ALLOWED_MIME.has(mime)) return null;
  try {
    const buffer = Buffer.from(m[2].replace(/\s/g, ''), 'base64');
    if (!buffer.length || buffer.length > MAX_BYTES) return null;
    return { mime, buffer };
  } catch (_) {
    return null;
  }
}

module.exports = async function handler(req, res) {
  const trxId = String((req.query && req.query.trx) || '').trim();
  if (!trxId || !store.isConfigured) {
    res.statusCode = 404;
    return res.end('Not found');
  }

  try {
    await store.ensureReady();
    const trx = await store.getTransaksiById(trxId);
    const src = trx && typeof trx.buktiFoto === 'string' ? trx.buktiFoto.trim() : '';
    if (!src) {
      res.statusCode = 404;
      return res.end('Not found');
    }

    if (/^https:\/\//i.test(src)) {
      res.statusCode = 302;
      res.setHeader('Location', src);
      return res.end();
    }

    const parsed = parseImageDataUrl(src);
    if (!parsed) {
      res.statusCode = 415;
      return res.end('Unsupported image');
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', parsed.mime);
    res.setHeader('Content-Length', parsed.buffer.length);
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.end(parsed.buffer);
  } catch (_) {
    res.statusCode = 500;
    return res.end('Error');
  }
};

module.exports.parseImageDataUrl = parseImageDataUrl;
