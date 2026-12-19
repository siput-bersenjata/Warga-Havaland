const store = require('../lib/store');
const { validateToken, isFinanceUser, setCorsHeaders, handlePreflight, safeErrorResponse, validateStringLength } = require('../lib/auth');
const { toISODate } = require('../lib/schema');
const { buildKwitansiShareHtml, parseImageDataUrl, getOrigin, toOgFriendlyImage } = require('../lib/kwitansi-share');

// Halaman pratinjau (Open Graph) & gambar kwitansi untuk tautan yang dibagikan.
// Dipisah di dalam fungsi transaksi agar tidak menambah jumlah Serverless Function.
async function handleKwitansiShare(req, res) {
  const trxId = String((req.query && req.query.kwitansi) || '').trim();
  const wantsFoto = String((req.query && req.query.foto) || '') === '1';

  if (wantsFoto) {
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
      const friendly = await toOgFriendlyImage(parsed.buffer, parsed.mime);
      res.statusCode = 200;
      res.setHeader('Content-Type', friendly.mime);
      res.setHeader('Content-Length', friendly.buffer.length);
      res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.end(friendly.buffer);
    } catch (_) {
      res.statusCode = 500;
      return res.end('Error');
    }
  }

  const origin = getOrigin(req.headers || {});
  let trx = null;
  if (trxId && store.isConfigured) {
    try {
      await store.ensureReady();
      trx = await store.getTransaksiById(trxId);
    } catch (_) {
      trx = null;
    }
  }
  const html = buildKwitansiShareHtml(trx, { origin, trxId });
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=86400');
  if (req.method === 'HEAD') return res.end();
  return res.end(html);
}

function validateBuktiFoto(val) {
  if (val === undefined || val === null || val === '') return null;
  const s = String(val).trim();
  if (s.length > 2600000) {
    return "Ukuran foto kwitansi terlalu besar. Pilih foto dengan ukuran lebih kecil.";
  }
  if (!s.startsWith('data:image/') && !s.startsWith('https://')) {
    return "Format foto kwitansi harus berupa gambar yang valid.";
  }
  return null;
}

module.exports = async function handler(req, res) {
  if (req.method === 'GET' && req.query && req.query.kwitansi) {
    return handleKwitansiShare(req, res);
  }

  res.setHeader('Content-Type', 'application/json');
  setCorsHeaders(res);

  if (handlePreflight(req, res)) return;

  if (req.method === 'GET') {
    if (!store.isConfigured) {
      return res.status(200).json({ success: true, isConfigured: false, data: [] });
    }
    try {
      await store.ensureReady();
      const targetId = req.query && req.query.id ? String(req.query.id).trim() : '';
      if (targetId) {
        const trx = await store.getTransaksiById(targetId);
        if (!trx) {
          return safeErrorResponse(res, 404, "Transaksi tidak ditemukan di database.");
        }
        return res.status(200).json({ success: true, isConfigured: true, data: trx });
      }
      const includePhotos = !(req.query && req.query.light === '1');
      const list = await store.listTransaksi({ includePhotos });
      return res.status(200).json({ success: true, isConfigured: true, data: list });
    } catch (error) {
      return safeErrorResponse(res, 500, "Gagal mengambil data transaksi.", error);
    }
  }

  if (['POST', 'PUT', 'DELETE'].includes(req.method)) {
    const authHeader = req.headers.authorization || req.headers['Authorization'];
    const user = validateToken(authHeader);
    if (!user) {
      return safeErrorResponse(res, 401, "Sesi login tidak valid atau kedaluwarsa. Silakan login ulang.");
    }
    if (!isFinanceUser(user)) {
      return safeErrorResponse(res, 403, "Akses ditolak. Hanya Admin RT dan Bendahara RT yang dapat memperbarui kas.");
    }

    if (!store.isConfigured) {
      return res.status(200).json({
        success: false,
        message: "Database belum terhubung di Vercel.",
        isConfigured: false
      });
    }

    try {
      await store.ensureReady();

      if (req.method === 'DELETE') {
        const trxId = (req.body && req.body.id) || req.query?.id;
        if (!trxId) {
          return safeErrorResponse(res, 400, "ID transaksi wajib disertakan untuk menghapus.");
        }
        const version = await store.deleteTransaksi(trxId);
        return res.status(200).json({ success: true, version, message: "Transaksi berhasil dihapus dari database." });
      }

      const {
        id, tanggal, jenis, kategori, uraian, nominal,
        metode, pj, bukti, buktiFoto, catatan,
        isBackdate, recordedDate, backdateNote, createdBy
      } = req.body || {};

      if (!uraian || !nominal || isNaN(nominal)) {
        return safeErrorResponse(res, 400, "Uraian dan nominal wajib diisi dengan benar.");
      }

      const nominalNum = parseInt(nominal, 10);
      if (nominalNum <= 0 || nominalNum > 999999999999) {
        return safeErrorResponse(res, 400, "Nominal tidak valid (harus antara 1 - 999.999.999.999).");
      }

      if (jenis && !['masuk', 'keluar'].includes(jenis)) {
        return safeErrorResponse(res, 400, "Jenis transaksi harus 'masuk' atau 'keluar'.");
      }

      const lengthErrors = [
        validateStringLength(uraian, 'Uraian', 500),
        validateStringLength(kategori, 'Kategori', 100),
        validateStringLength(metode, 'Metode', 50),
        validateStringLength(pj, 'Penanggung Jawab', 100),
        validateStringLength(bukti, 'Bukti', 100),
        validateStringLength(catatan, 'Catatan', 500),
        validateStringLength(backdateNote, 'Catatan Backdate', 500),
        validateBuktiFoto(buktiFoto)
      ].filter(Boolean);

      if (lengthErrors.length > 0) {
        return safeErrorResponse(res, 400, lengthErrors[0]);
      }

      const safeTanggal = toISODate(tanggal) || new Date().toISOString().slice(0, 10);
      const actor = `${user.nama} (${user.role})`;

      if (req.method === 'PUT') {
        if (!id) return safeErrorResponse(res, 400, "ID transaksi wajib diisi untuk memperbarui.");
        const updated = await store.updateTransaksi({
          id,
          tanggal: safeTanggal,
          jenis,
          kategori,
          uraian,
          nominalNum,
          metode,
          pj,
          bukti,
          buktiFoto,
          catatan,
          isBackdate,
          recordedDate,
          backdateNote
        }, actor);

        if (!updated) {
          return safeErrorResponse(res, 404, "Transaksi tidak ditemukan di database.");
        }
        return res.status(200).json({
          success: true,
          version: updated.version,
          message: "Transaksi berhasil diperbarui di database.",
          data: updated.data
        });
      }

      const created = await store.createTransaksi({
        id,
        tanggal: safeTanggal,
        jenis,
        kategori,
        uraian,
        nominalNum,
        metode,
        pj,
        bukti,
        buktiFoto,
        catatan,
        isBackdate,
        recordedDate,
        backdateNote,
        createdBy
      }, actor);

      return res.status(201).json({
        success: true,
        version: created.version,
        message: "Transaksi berhasil disimpan ke database.",
        data: created.data
      });
    } catch (error) {
      return safeErrorResponse(res, 500, "Gagal menyimpan transaksi ke database.", error);
    }
  }

  return res.status(405).json({ error: "Method not allowed" });
};
