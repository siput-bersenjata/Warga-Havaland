const store = require('../lib/store');
const { validateToken, isAdminUser, setCorsHeaders, handlePreflight, safeErrorResponse, validateStringLength } = require('../lib/auth');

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
      const data = await store.listKegiatan();
      return res.status(200).json({ success: true, isConfigured: true, data });
    } catch (error) {
      return safeErrorResponse(res, 500, "Gagal mengambil data agenda.", error);
    }
  }

  if (['POST', 'PUT', 'DELETE'].includes(req.method)) {
    const authHeader = req.headers.authorization || req.headers['Authorization'];
    const user = validateToken(authHeader);
    if (!user) {
      return safeErrorResponse(res, 401, "Sesi login tidak valid atau kedaluwarsa. Silakan login ulang.");
    }
    if (!isAdminUser(user)) {
      return safeErrorResponse(res, 403, "Khusus Admin RT: pengelolaan agenda hanya dapat dilakukan oleh Administrator RT.");
    }
    if (!store.isConfigured) {
      return res.status(200).json({ success: false, isConfigured: false, message: "Database belum terhubung di Vercel." });
    }

    try {
      await store.ensureReady();

      if (req.method === 'DELETE') {
        const kegId = (req.body && req.body.id) || req.query?.id;
        if (!kegId) return safeErrorResponse(res, 400, "ID agenda wajib disertakan.");
        const version = await store.deleteKegiatan(kegId);
        return res.status(200).json({ success: true, version, message: "Agenda berhasil dihapus dari database." });
      }

      const { id, judul, kategori, tipe, frekuensi, waktuNext, lokasi, koordinator, deskripsi, statusBadge, createdBy } = req.body || {};
      if (!judul) {
        return safeErrorResponse(res, 400, "Nama agenda wajib diisi.");
      }

      const lenErr = [
        validateStringLength(judul, 'Judul Agenda', 200),
        validateStringLength(lokasi, 'Lokasi', 200),
        validateStringLength(koordinator, 'Koordinator', 150)
      ].filter(Boolean);
      if (lenErr.length > 0) return safeErrorResponse(res, 400, lenErr[0]);

      if (req.method === 'PUT') {
        if (!id) return safeErrorResponse(res, 400, "ID agenda wajib disertakan.");
        const updated = await store.updateKegiatan(
          { id, judul, kategori, tipe, waktuNext, lokasi, koordinator, statusBadge, deskripsi },
          user.nama
        );
        if (!updated) {
          return safeErrorResponse(res, 404, "Agenda tidak ditemukan.");
        }
        return res.status(200).json({ success: true, version: updated.version, data: updated.data });
      }

      const actor = createdBy || `${user.nama} (${user.role})`;
      const created = await store.createKegiatan(
        { id, judul, kategori, tipe, frekuensi, waktuNext, lokasi, koordinator, deskripsi, statusBadge, createdBy },
        actor
      );
      return res.status(201).json({ success: true, version: created.version, data: created.data });
    } catch (error) {
      return safeErrorResponse(res, 500, "Gagal menyimpan agenda ke database.", error);
    }
  }

  return res.status(405).json({ error: "Method not allowed" });
};
