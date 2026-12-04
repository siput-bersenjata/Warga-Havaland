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
      return res.status(200).json({ success: true, isConfigured: false, data: null });
    }
    try {
      await store.ensureReady();
      const data = await store.getRekeningKas();
      return res.status(200).json({ success: true, isConfigured: true, data });
    } catch (error) {
      return safeErrorResponse(res, 500, 'Gagal mengambil detail rekening.', error);
    }
  }

  if (req.method === 'PUT' || req.method === 'POST') {
    const authHeader = req.headers.authorization || req.headers['Authorization'];
    const user = validateToken(authHeader);
    if (!user) {
      return safeErrorResponse(res, 401, 'Sesi login tidak valid atau kedaluwarsa. Silakan login ulang.');
    }
    if (!canManageFinance(user)) {
      return safeErrorResponse(res, 403, 'Hanya Admin RT atau Bendahara RT yang dapat mengubah detail rekening.');
    }
    if (!store.isConfigured) {
      return res.status(200).json({ success: false, isConfigured: false, message: 'Database belum terhubung.' });
    }

    try {
      const { bank, nomorRekening, atasNama, keteranganIuran } = req.body || {};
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

      await store.ensureReady();
      const saved = await store.updateRekeningKas({ bank, nomorRekening, atasNama, keteranganIuran });
      return res.status(200).json({
        success: true,
        version: saved.version,
        data: saved.data,
        message: 'Detail rekening kas berhasil diperbarui.'
      });
    } catch (error) {
      return safeErrorResponse(res, 500, 'Gagal menyimpan detail rekening.', error);
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
