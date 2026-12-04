const store = require('../lib/store');
const { validateToken, isAdminUser, setCorsHeaders, handlePreflight, safeErrorResponse } = require('../lib/auth');

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  setCorsHeaders(res);

  if (handlePreflight(req, res)) return;

  if (req.method === 'GET') {
    if (!store.isConfigured) {
      return res.status(200).json({ success: true, source: 'local', data: [] });
    }
    try {
      await store.ensureReady();
      const data = await store.listSlides();
      return res.status(200).json({
        success: true,
        source: store.getSourceLabel(),
        data
      });
    } catch (error) {
      return safeErrorResponse(res, 500, "Gagal mengambil data slide.", error);
    }
  }

  const authHeader = req.headers.authorization || req.headers['Authorization'];
  const currentUser = validateToken(authHeader);

  if (!currentUser) {
    return safeErrorResponse(res, 401, "Sesi login tidak valid atau kedaluwarsa. Silakan login ulang.");
  }

  if (!isAdminUser(currentUser)) {
    return safeErrorResponse(res, 403, "Akses ditolak. Hanya Administrator RT yang berhak mengelola slide.");
  }

  if (!store.isConfigured) {
    return res.status(200).json({
      success: false,
      source: 'local',
      message: 'Database belum terhubung di Vercel.'
    });
  }

  try {
    await store.ensureReady();

    if (req.method === 'POST') {
      const { id, title, desc, url, fullUrl, badge, source, mapsUrl } = req.body || {};

      if (!title || !url) {
        return safeErrorResponse(res, 400, "Judul dan URL gambar slide wajib diisi.");
      }

      const created = await store.createSlide(
        { id, title, desc, url, fullUrl, badge, source, mapsUrl },
        currentUser.nama || 'Admin RT'
      );

      return res.status(201).json({
        success: true,
        version: created.version,
        message: `Slide "${title}" berhasil disimpan ke database.`,
        id: created.id,
        url: created.url
      });
    }

    if (req.method === 'PUT') {
      const { action, orderedIds } = req.body || {};

      if (action === 'reset') {
        const version = await store.resetSlides(currentUser.nama || 'Sistem');
        return res.status(200).json({ success: true, version, message: "Slide direset ke default Google Maps." });
      }

      if (Array.isArray(orderedIds)) {
        const version = await store.reorderSlides(orderedIds);
        return res.status(200).json({ success: true, version, message: "Urutan slide diperbarui." });
      }

      return safeErrorResponse(res, 400, "Aksi PUT slide tidak dikenali.");
    }

    if (req.method === 'DELETE') {
      const slideId = req.query?.id || req.body?.id;
      if (!slideId) {
        return safeErrorResponse(res, 400, "ID slide wajib disertakan.");
      }

      const version = await store.deleteSlide(slideId);
      return res.status(200).json({
        success: true,
        version,
        message: "Slide berhasil dihapus dari database."
      });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    return safeErrorResponse(res, 500, "Gagal memproses operasi slide di database.", error);
  }
};
