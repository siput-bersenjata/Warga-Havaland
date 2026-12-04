const store = require('../lib/store');
const { validateToken, isAdminUser, isPengurusUser, setCorsHeaders, handlePreflight, safeErrorResponse, validateStringLength } = require('../lib/auth');

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  setCorsHeaders(res);

  if (handlePreflight(req, res)) return;

  if (req.method === 'GET') {
    if (!store.isConfigured) {
      return res.status(200).json({ success: true, isConfigured: false, data: [] });
    }
    try {
      await store.ensureReady();
      const data = await store.listAspirasi();
      return res.status(200).json({ success: true, isConfigured: true, data });
    } catch (error) {
      return safeErrorResponse(res, 500, "Gagal mengambil data aspirasi.", error);
    }
  }

  if (['POST', 'PUT', 'DELETE'].includes(req.method)) {
    const authHeader = req.headers.authorization || req.headers['Authorization'];
    const user = validateToken(authHeader);
    if (!user) {
      return safeErrorResponse(res, 401, "Sesi login tidak valid atau kedaluwarsa. Silakan login ulang.");
    }
    if (!store.isConfigured) {
      return res.status(200).json({ success: false, isConfigured: false, message: "Database belum terhubung di Vercel." });
    }

    try {
      await store.ensureReady();

      if (req.method === 'DELETE') {
        if (!isAdminUser(user)) {
          return safeErrorResponse(res, 403, "Hanya Administrator RT yang dapat menghapus laporan aspirasi.");
        }
        const aspId = (req.body && req.body.id) || req.query?.id;
        if (!aspId) return safeErrorResponse(res, 400, "ID aspirasi wajib disertakan.");
        const version = await store.deleteAspirasi(aspId);
        return res.status(200).json({ success: true, version, message: "Laporan aspirasi berhasil dihapus." });
      }

      const { id, pelapor, kategori, judul, urgensi, status, tanggapan, tanggal } = req.body || {};

      if (req.method === 'PUT') {
        if (!isPengurusUser(user)) {
          return safeErrorResponse(res, 403, "Hanya Administrator atau Pengurus RT yang dapat menanggapi laporan.");
        }
        if (!id) return safeErrorResponse(res, 400, "ID aspirasi wajib diisi.");

        const updated = await store.updateAspirasi({ id, pelapor, kategori, judul, status, urgensi, tanggapan });
        if (!updated) {
          return safeErrorResponse(res, 404, "Laporan tidak ditemukan.");
        }
        return res.status(200).json({ success: true, version: updated.version, data: updated.data });
      }

      if (!pelapor || !judul) {
        return safeErrorResponse(res, 400, "Nama pelapor dan rincian laporan wajib diisi.");
      }
      const lengthErrors = [
        validateStringLength(pelapor, 'Nama Pelapor', 150),
        validateStringLength(kategori, 'Kategori', 100),
        validateStringLength(judul, 'Rincian Laporan', 1000),
        validateStringLength(urgensi, 'Urgensi', 50)
      ].filter(Boolean);
      if (lengthErrors.length > 0) {
        return safeErrorResponse(res, 400, lengthErrors[0]);
      }

      const created = await store.createAspirasi(
        { id, pelapor, kategori, judul, tanggal, urgensi },
        `${user.nama} (${user.role})`
      );
      return res.status(201).json({
        success: true,
        version: created.version,
        message: "Laporan fasilitas berhasil dikirim ke database!",
        data: created.data
      });
    } catch (error) {
      return safeErrorResponse(res, 500, "Gagal memproses laporan aspirasi.", error);
    }
  }

  return res.status(405).json({ error: "Method not allowed" });
};
