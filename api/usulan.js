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
      const data = await store.listUsulan();
      return res.status(200).json({ success: true, isConfigured: true, data });
    } catch (error) {
      return safeErrorResponse(res, 500, "Gagal mengambil data usulan.", error);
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
          return safeErrorResponse(res, 403, "Hanya Administrator RT yang dapat menghapus usulan warga.");
        }
        const ideaId = (req.body && req.body.id) || req.query?.id;
        if (!ideaId) return safeErrorResponse(res, 400, "ID usulan wajib disertakan.");
        const version = await store.deleteUsulan(ideaId);
        return res.status(200).json({ success: true, version, message: "Usulan berhasil dihapus." });
      }

      if (req.method === 'PUT') {
        const { id, delta, status } = req.body || {};
        if (!id) return safeErrorResponse(res, 400, "ID usulan wajib disertakan.");
        const updated = await store.updateUsulan({ id, delta, status }, isAdminUser(user));
        if (!updated) return safeErrorResponse(res, 404, "Usulan tidak ditemukan.");
        return res.status(200).json({ success: true, version: updated.version, data: updated.data });
      }

      const { id, judul, kategori, deskripsi, pengusul, blok, tanggal } = req.body || {};
      if (!judul || !deskripsi) {
        return safeErrorResponse(res, 400, "Judul dan deskripsi usulan wajib diisi.");
      }
      const lenErr = validateStringLength(judul, 'Judul Usulan', 250);
      if (lenErr) return safeErrorResponse(res, 400, lenErr);

      const created = await store.createUsulan({ id, judul, kategori, deskripsi, pengusul, blok, tanggal }, user);
      return res.status(201).json({ success: true, version: created.version, data: created.data });
    } catch (error) {
      return safeErrorResponse(res, 500, "Gagal memproses usulan warga.", error);
    }
  }

  return res.status(405).json({ error: "Method not allowed" });
};
