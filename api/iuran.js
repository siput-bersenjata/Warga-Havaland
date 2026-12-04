const store = require('../lib/store');
const { validateToken, isAdminUser, setCorsHeaders, handlePreflight, safeErrorResponse } = require('../lib/auth');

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

      if (body.action === 'tarif') {
        const saved = await store.updateIuranTarif({
          pjuNominal: body.pjuNominal,
          airNominal: body.airNominal
        });
        return res.status(200).json({
          success: true,
          version: saved.version,
          tarif: saved.data,
          message: 'Tarif iuran PJU & Air berhasil diperbarui.'
        });
      }

      const { periode, wargaId, jenis, lunas, nominal, tanggal } = body;
      if (!/^\d{4}-\d{2}$/.test(String(periode || ''))) {
        return safeErrorResponse(res, 400, 'Format periode harus YYYY-MM.');
      }
      if (!wargaId || !['pju', 'air'].includes(jenis)) {
        return safeErrorResponse(res, 400, 'Parameter wargaId dan jenis (pju/air) wajib valid.');
      }

      const result = await store.toggleIuranStatus({
        periode,
        wargaId,
        jenis,
        lunas: Boolean(lunas),
        nominal,
        tanggal,
        actorName: user.nama || user.username
      });

      return res.status(200).json({
        success: true,
        version: result.version,
        data: result.data,
        trxId: result.trxId,
        message: `Status iuran ${jenis === 'pju' ? 'Listrik PJU' : 'Air'} berhasil diperbarui.`
      });
    } catch (error) {
      return safeErrorResponse(res, 500, 'Gagal memperbarui status iuran.', error);
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
