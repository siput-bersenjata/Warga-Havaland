const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

// Hanya gambar raster yang aman disajikan inline (SVG ditolak agar tidak bisa
// menjalankan skrip saat dibuka langsung di browser).
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_BYTES = 5 * 1024 * 1024;

let sharpLib = null;
try { sharpLib = require('sharp'); } catch (_) { sharpLib = null; }

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function formatTanggal(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso || '-');
  return `${parseInt(m[3], 10)} ${NAMA_BULAN[parseInt(m[2], 10) - 1] || m[2]} ${m[1]}`;
}

function formatRupiah(nominal) {
  const n = parseInt(nominal, 10) || 0;
  return `Rp ${n.toLocaleString('id-ID')}`;
}

function detectImageMime(src) {
  const s = String(src || '').trim();
  const m = s.match(/^data:(image\/[a-z0-9.+-]+);base64,/i);
  if (m) return m[1].toLowerCase();
  const clean = s.split('?')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  return '';
}

function getOrigin(headers = {}) {
  const proto = String(headers['x-forwarded-proto'] || 'https').split(',')[0].trim() || 'https';
  const host = String(headers['x-forwarded-host'] || headers.host || 'warga-havaland.vercel.app').split(',')[0].trim();
  return `${proto}://${host}`;
}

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

// WhatsApp paling konsisten menampilkan pratinjau JPG/PNG. WebP dikonversi
// ke JPEG bila sharp tersedia; jika tidak, gambar asli tetap disajikan.
async function toOgFriendlyImage(buffer, mime) {
  if (!buffer) return null;
  if (mime !== 'image/webp' || !sharpLib) return { buffer, mime };
  try {
    const out = await sharpLib(buffer)
      .resize({ width: 1200, withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer();
    return { buffer: out, mime: 'image/jpeg' };
  } catch (_) {
    return { buffer, mime };
  }
}

function buildKwitansiShareHtml(trx, { origin, trxId = '' } = {}) {
  const id = String((trx && trx.id) || trxId || '').trim();
  const hasPhoto = Boolean(trx && trx.buktiFoto && String(trx.buktiFoto).trim());
  const isMasuk = Boolean(trx && trx.jenis === 'masuk');
  const nominal = trx ? `${isMasuk ? '+' : '-'} ${formatRupiah(trx.nominal)}` : '';
  const title = trx
    ? `Kwitansi ${id} - Portal Warga Havaland`
    : `Kwitansi ${id || ''} Tidak Ditemukan - Portal Warga Havaland`.replace(/\s+/g, ' ').trim();
  const description = trx
    ? `${trx.uraian || '-'} • ${nominal} • ${formatTanggal(trx.tanggal)}${hasPhoto ? ' • Foto kwitansi tersedia' : ''}`
    : `Transaksi ${id || 'tersebut'} tidak ditemukan atau sudah dihapus.`;
  const canonical = `${origin}/kwitansi/${encodeURIComponent(id)}`;
  const imageUrl = hasPhoto
    ? `${origin}/api/transaksi?kwitansi=${encodeURIComponent(id)}&foto=1`
    : '';
  const imageMime = hasPhoto ? detectImageMime(trx.buktiFoto) : '';
  const ogImageType = (imageMime === 'image/jpeg' || imageMime === 'image/png') ? imageMime : '';
  const redirectUrl = id
    ? `${origin}/#arus-kas?trx=${encodeURIComponent(id)}`
    : `${origin}/#rincian`;

  const metaImage = imageUrl
    ? `<meta property="og:image" content="${escapeHtml(imageUrl)}">
  <meta property="og:image:alt" content="Foto kwitansi ${escapeHtml(id)}">
  ${ogImageType ? `<meta property="og:image:type" content="${escapeHtml(ogImageType)}">` : ''}`
    : '';

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Portal Warga Havaland RT 04 / RW 08">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(canonical)}">
  ${metaImage}
  <meta name="twitter:card" content="${imageUrl ? 'summary_large_image' : 'summary'}">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  ${imageUrl ? `<meta name="twitter:image" content="${escapeHtml(imageUrl)}">` : ''}
  <meta http-equiv="refresh" content="0;url=${escapeHtml(redirectUrl)}">
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0B1120; color: #E2E8F0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; padding: 24px; }
    main { max-width: 460px; text-align: center; }
    .badge { display: inline-block; padding: 6px 14px; border-radius: 999px; background: rgba(16, 185, 129, 0.16); color: #34D399; font-weight: 700; font-size: 13px; margin-bottom: 14px; }
    h1 { font-size: 20px; margin: 0 0 8px; }
    p { color: #94A3B8; font-size: 14px; line-height: 1.6; margin: 0 0 18px; }
    a { display: inline-block; padding: 10px 18px; border-radius: 10px; background: #10B981; color: #052E16; font-weight: 800; text-decoration: none; }
  </style>
</head>
<body>
  <main>
    <div class="badge">Portal Warga Havaland</div>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(description)}</p>
    <p>Membuka detail kwitansi di aplikasi…</p>
    <a href="${escapeHtml(redirectUrl)}">Buka Kwitansi</a>
  </main>
</body>
</html>`;
}

module.exports = {
  buildKwitansiShareHtml,
  detectImageMime,
  parseImageDataUrl,
  toOgFriendlyImage,
  getOrigin,
  escapeHtml
};
