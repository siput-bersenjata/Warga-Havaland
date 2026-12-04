const store = require('../lib/store');
const { validateToken, isAdminUser, isFinanceUser, setCorsHeaders, handlePreflight, safeErrorResponse, validateStringLength } = require('../lib/auth');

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
      const data = await store.listWarga();
      return res.status(200).json({ success: true, isConfigured: true, data });
    } catch (error) {
      return safeErrorResponse(res, 500, "Gagal mengambil data warga.", error);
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
          return safeErrorResponse(res, 403, "Hanya Administrator RT yang berhak menghapus data warga.");
        }
        const wargaId = (req.body && req.body.id) || req.query?.id;
        if (!wargaId) return safeErrorResponse(res, 400, "ID warga wajib disertakan.");
        const version = await store.deleteWarga(wargaId);
        return res.status(200).json({ success: true, version, message: "Data warga berhasil dihapus dari database." });
      }

      const body = req.body || {};
      const id = body.id;
      const blok = body.blok;
      const namaKK = body.namaKK || body.nama_kk;
      const cluster = body.cluster;
      const statusHunian = body.statusHunian || body.status_hunian;
      const jabatan = body.jabatan;
      const jumlahJiwa = body.jumlahJiwa !== undefined ? body.jumlahJiwa : body.jumlah_jiwa;
      const kontak = body.kontak;
      const platKendaraan = body.platKendaraan || body.plat_kendaraan;
      const iuranBulanIni = body.iuranBulanIni !== undefined ? body.iuranBulanIni : body.iuran_bulan_ini;
      const statusIuran = body.statusIuran || body.status_iuran || (iuranBulanIni !== undefined ? (iuranBulanIni ? 'Lunas' : 'Belum') : undefined);
      const terakhirBayar = body.terakhirBayar || body.terakhir_bayar;

      if (req.method === 'POST') {
        if (!isAdminUser(user)) {
          return safeErrorResponse(res, 403, "Hanya Administrator RT yang berhak menambah data warga.");
        }
        if (!blok || !namaKK) {
          return safeErrorResponse(res, 400, "Nomor blok dan nama Kepala Keluarga wajib diisi.");
        }
        const created = await store.upsertWarga({
          id, blok, namaKK, cluster, statusHunian, jabatan,
          jumlahJiwa, kontak, platKendaraan, iuranBulanIni, statusIuran, terakhirBayar
        });
        return res.status(201).json({ success: true, version: created.version, data: created.data });
      }

      if (!id) return safeErrorResponse(res, 400, "ID warga wajib disertakan.");
      const isProfileEdit = Boolean(blok || namaKK || cluster || statusHunian || jabatan || kontak || platKendaraan || jumlahJiwa !== undefined);
      if (isProfileEdit && !isAdminUser(user)) {
        return safeErrorResponse(res, 403, "Hanya Administrator RT yang berhak mengubah profil warga.");
      }
      if (!isProfileEdit && !isFinanceUser(user)) {
        return safeErrorResponse(res, 403, "Hanya Administrator RT atau Bendahara RT yang dapat memperbarui status iuran.");
      }

      const lenErr = validateStringLength(namaKK, 'Nama KK', 150);
      if (lenErr) return safeErrorResponse(res, 400, lenErr);

      const updated = await store.updateWarga({
        id, blok, namaKK, cluster, statusHunian, jabatan,
        jumlahJiwa, kontak, platKendaraan, iuranBulanIni, statusIuran, terakhirBayar
      });

      if (!updated) {
        return safeErrorResponse(res, 404, "Data warga tidak ditemukan.");
      }
      return res.status(200).json({ success: true, version: updated.version, data: updated.data });
    } catch (error) {
      return safeErrorResponse(res, 500, "Gagal memperbarui data warga.", error);
    }
  }

  return res.status(405).json({ error: "Method not allowed" });
};
