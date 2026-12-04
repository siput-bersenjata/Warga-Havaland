const store = require('../lib/store');
const { validateToken, setCorsHeaders, handlePreflight, safeErrorResponse } = require('../lib/auth');

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  setCorsHeaders(res);

  if (handlePreflight(req, res)) return;

  const authHeader = req.headers.authorization || req.headers['Authorization'];
  const currentUser = validateToken(authHeader);

  if (!currentUser) {
    return safeErrorResponse(res, 401, "Akses ditolak. Silakan login terlebih dahulu.");
  }

  if (!currentUser.isAdmin) {
    return safeErrorResponse(res, 403, "Akses ditolak. Hanya Administrator RT yang berhak mengelola akun pengguna.");
  }

  if (req.method === 'GET') {
    if (!store.isConfigured) {
      return res.status(200).json({ success: true, isConfigured: false, data: [] });
    }

    try {
      await store.ensureReady();
      const data = await store.listUsers();
      return res.status(200).json({ success: true, isConfigured: true, data });
    } catch (error) {
      return safeErrorResponse(res, 500, "Gagal mengambil daftar akun pengguna.", error);
    }
  }

  if (req.method === 'POST') {
    try {
      const { username, password, nama, role, blok } = req.body || {};

      if (!username || !password || !nama) {
        return safeErrorResponse(res, 400, "Username, password, dan nama lengkap wajib diisi.");
      }

      const cleanUsername = String(username).trim().toLowerCase();
      if (!/^[a-z0-9_]{3,30}$/.test(cleanUsername)) {
        return safeErrorResponse(res, 400, "Username harus berupa 3-30 karakter alfanumerik (huruf kecil, angka, garis bawah).");
      }

      if (typeof password !== 'string' || password.length < 6 || password.length > 100) {
        return safeErrorResponse(res, 400, "Password minimal 6 karakter dan maksimal 100 karakter.");
      }

      const cleanNama = String(nama).trim();
      if (cleanNama.length < 2 || cleanNama.length > 100) {
        return safeErrorResponse(res, 400, "Nama lengkap harus antara 2 hingga 100 karakter.");
      }

      if (!store.isConfigured) {
        return res.status(200).json({
          success: false,
          isConfigured: false,
          message: "Database belum terhubung di Vercel."
        });
      }

      await store.ensureReady();
      const cleanBlok = String(blok || '-').trim().slice(0, 20);
      const created = await store.createUser({ cleanUsername, password, cleanNama, role, cleanBlok });

      return res.status(201).json({
        success: true,
        message: `Akun untuk ${cleanNama} (${cleanUsername}) dengan role "${created.role}" berhasil dibuat!`,
        data: created
      });
    } catch (error) {
      if (error.statusCode === 409) {
        return safeErrorResponse(res, 409, error.message);
      }
      return safeErrorResponse(res, 500, "Gagal membuat akun pengguna baru.", error);
    }
  }

  if (req.method === 'DELETE') {
    try {
      const { id, username } = req.body || req.query || {};

      if (!id && !username) {
        return safeErrorResponse(res, 400, "ID atau username pengguna yang akan dihapus wajib disertakan.");
      }

      if (username && String(username).toLowerCase() === 'admin') {
        return safeErrorResponse(res, 403, "Akun Administrator RT utama (admin) dilindungi dan tidak boleh dihapus!");
      }

      if (!store.isConfigured) {
        return res.status(200).json({
          success: false,
          isConfigured: false,
          message: "Database belum terhubung di Vercel."
        });
      }

      await store.ensureReady();
      const resDel = await store.deleteUser({ id, username });
      if (!resDel.found) {
        return safeErrorResponse(res, 404, "Akun pengguna tidak ditemukan.");
      }
      if (resDel.protectedAdmin) {
        return safeErrorResponse(res, 403, "Akun Administrator RT utama (admin) dilindungi dan tidak boleh dihapus!");
      }
      if (resDel.targetUser.username.toLowerCase() === currentUser.username.toLowerCase()) {
        return safeErrorResponse(res, 400, "Anda tidak dapat menghapus akun Anda sendiri saat sedang login.");
      }

      return res.status(200).json({
        success: true,
        message: `Akun "${resDel.targetUser.username}" berhasil dihapus dari sistem.`
      });
    } catch (error) {
      return safeErrorResponse(res, 500, "Gagal menghapus akun pengguna.", error);
    }
  }

  return res.status(405).json({
    success: false,
    error: `Metode ${req.method} tidak diizinkan pada endpoint ini.`
  });
};
