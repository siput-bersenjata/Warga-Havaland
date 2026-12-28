const store = require('../lib/store');
const { validateToken, isAdminUser, setCorsHeaders, handlePreflight, safeErrorResponse, validateStringLength } = require('../lib/auth');

function canManageFinance(user) {
  if (!user) return false;
  if (isAdminUser(user)) return true;
  const role = String(user.role || '').toLowerCase();
  return role.includes('bendahara') || role.includes('admin');
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  setCorsHeaders(res);

  if (handlePreflight(req, res)) return;

  if (req.method === 'GET') {
    if (!store.isConfigured) {
      return res.status(200).json({ success: true, isConfigured: false, data: [], tarif: null });
    }
    try {
      await store.ensureReady();
      const periode = String(req.query?.periode || '').trim();
      const [data, tarif] = await Promise.all([
        store.listIuranBulanan(periode),
        store.getIuranTarif()
      ]);
      return res.status(200).json({ success: true, isConfigured: true, data, tarif });
    } catch (error) {
      return safeErrorResponse(res, 500, 'Gagal mengambil data iuran bulanan.', error);
    }
  }

  if (req.method === 'POST' || req.method === 'PUT') {
    const authHeader = req.headers.authorization || req.headers['Authorization'];
    const user = validateToken(authHeader);
    if (!user) {
      return safeErrorResponse(res, 401, 'Sesi login tidak valid atau kedaluwarsa. Silakan login ulang.');
    }
    if (!canManageFinance(user)) {
      return safeErrorResponse(res, 403, 'Hanya Admin RT atau Bendahara RT yang dapat mengelola status iuran.');
    }
    if (!store.isConfigured) {
      return res.status(200).json({ success: false, isConfigured: false, message: 'Database belum terhubung.' });
    }

    try {
      await store.ensureReady();
      const body = req.body || {};

      if (body.action === 'rekening') {
        const { bank, nomorRekening, atasNama, keteranganIuran } = body;
        if (!bank || !nomorRekening || !atasNama) {
          return safeErrorResponse(res, 400, 'Nama bank, nomor rekening, dan atas nama wajib diisi.');
        }
        const lenErr = [
          validateStringLength(bank, 'Nama Bank', 80),
          validateStringLength(nomorRekening, 'Nomor Rekening', 80),
          validateStringLength(atasNama, 'Atas Nama', 140),
          validateStringLength(keteranganIuran || '', 'Keterangan Iuran', 300)
        ].filter(Boolean);
        if (lenErr.length > 0) return safeErrorResponse(res, 400, lenErr[0]);

        const saved = await store.updateRekeningKas({ bank, nomorRekening, atasNama, keteranganIuran });
        return res.status(200).json({
          success: true,
          version: saved.version,
          data: saved.data,
          message: 'Detail rekening kas berhasil diperbarui.'
        });
      }

      if (body.action === 'tarif') {
        const saved = await store.updateIuranTarif({
          nominal: body.nominal ?? body.pjuNominal
        });
        return res.status(200).json({
          success: true,
          version: saved.version,
          tarif: saved.data,
          message: 'Tarif iuran Listrik PJU & Air berhasil diperbarui.'
        });
      }

      const { periode, wargaId, jenis = 'gabungan', lunas, nominal, tanggal, tanpaKas } = body;
      if (!/^\d{4}-\d{2}$/.test(String(periode || ''))) {
        return safeErrorResponse(res, 400, 'Format periode harus YYYY-MM.');
      }
      if (!wargaId) {
        return safeErrorResponse(res, 400, 'Parameter wargaId wajib diisi.');
      }

      // Batch: beberapa bulan dalam satu request (bayar di muka lintas tahun).
      if (Array.isArray(body.periodes) && body.periodes.length) {
        if (!body.periodes.every((p) => /^\d{4}-\d{2}$/.test(String(p || '')))) {
          return safeErrorResponse(res, 400, 'Format periodes harus YYYY-MM.', null);
        }
        const batchResult = await store.toggleIuranStatusBatch({
          periodes: body.periodes,
          wargaId,
          nominal,
          tanggal,
          tanpaKas: Boolean(tanpaKas),
          actorName: user.nama || user.username
        });
        return res.status(200).json({
          success: true,
          version: batchResult.version,
          data: batchResult.data,
          trxIds: batchResult.trxIds,
          message: 'Status iuran beberapa bulan berhasil diperbarui.'
        });
      }

      const result = await store.toggleIuranStatus({
        periode,
        wargaId,
        jenis,
        lunas: Boolean(lunas),
        nominal,
        tanggal,
        tanpaKas: Boolean(tanpaKas),
        actorName: user.nama || user.username
      });

      return res.status(200).json({
        success: true,
        version: result.version,
        data: result.data,
        trxId: result.trxId,
        message: 'Status iuran Listrik PJU & Air berhasil diperbarui.'
      });
    } catch (error) {
      return safeErrorResponse(res, 500, 'Gagal memperbarui status iuran.', error);
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
