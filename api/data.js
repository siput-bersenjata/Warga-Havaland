const store = require('../lib/store');
const { setCorsHeaders, handlePreflight, safeErrorResponse } = require('../lib/auth');

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  setCorsHeaders(res);

  if (handlePreflight(req, res)) return;

  if (req.method !== 'GET') {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!store.isConfigured) {
    return res.status(200).json({
      connected: false,
      message: "Database belum terhubung ke Firebase atau Neon PostgreSQL.",
      source: "local"
    });
  }

  try {
    await store.ensureReady();
    const version = await store.getDataVersion();
    const source = store.getSourceLabel();

    // Fast version check for real-time cross-device polling (hanya 1 baca metadata versi)
    const clientSince = req.query && req.query.since !== undefined ? Number(req.query.since) : null;
    if (clientSince !== null && !isNaN(clientSince) && clientSince === version) {
      return res.status(200).json({
        connected: true,
        source,
        version,
        unchanged: true
      });
    }

    const { transaksi, aspirasi, warga, kegiatan, kontak, usulanIde, slides, rekeningKas, iuranBulanan, iuranTarif } = await store.getAllData();

    let totalMasuk = 0;
    let totalKeluar = 0;
    transaksi.forEach(t => {
      if (t.jenis === 'masuk') totalMasuk += t.nominal;
      else totalKeluar += t.nominal;
    });

    return res.status(200).json({
      connected: true,
      source,
      version,
      unchanged: false,
      transaksi,
      aspirasi,
      warga,
      kegiatan,
      kontak,
      usulanIde,
      slides,
      rekeningKas,
      iuranBulanan,
      iuranTarif,
      kasSummary: {
        saldoSaatIni: totalMasuk - totalKeluar,
        pemasukanBulanIni: totalMasuk,
        pengeluaranBulanIni: totalKeluar,
        totalKK: warga.length,
        wargaSudahBayar: warga.filter(w => w.iuranBulanIni).length
      }
    });
  } catch (error) {
    return safeErrorResponse(res, 500, "Gagal mengambil data.", error);
  }
};
