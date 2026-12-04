const store = require('../lib/store');
const db = require('../lib/db');
const fs = require('fs');
const path = require('path');
const { validateToken, safeErrorResponse, setCorsHeaders } = require('../lib/auth');

module.exports = async function handler(req, res) {
  setCorsHeaders(res);

  // Protection: require either INIT_DB_SECRET query param or admin auth token
  const secretParam = req.query?.secret || req.headers['x-init-secret'];
  const envSecret = process.env.INIT_DB_SECRET;

  if (envSecret && secretParam === envSecret) {
    // Authorized via environment secret — proceed
  } else {
    // Fallback: require admin auth token
    const authHeader = req.headers.authorization || req.headers['Authorization'];
    const user = validateToken(authHeader);
    if (!user || !user.isAdmin) {
      return safeErrorResponse(res, 403, "Akses ditolak. Endpoint ini membutuhkan otorisasi admin atau INIT_DB_SECRET.");
    }
  }

  if (store.getProvider() === 'firebase') {
    await store.ensureReady();
    return res.status(200).json({
      success: true,
      source: 'firebase',
      message: "Firestore & Firebase Storage siap digunakan!",
      isConfigured: true
    });
  }

  if (!db.isConfigured) {
    return res.status(200).json({
      success: false,
      message: "Database belum terhubung. Silakan hubungkan Firebase atau Neon PostgreSQL di Environment Variables Vercel.",
      isConfigured: false
    });
  }

  try {
    // 1. Create Tables
    await db.query(`
      CREATE TABLE IF NOT EXISTS transaksi_kas (
        id VARCHAR(50) PRIMARY KEY,
        tanggal DATE NOT NULL,
        jenis VARCHAR(20) NOT NULL,
        kategori VARCHAR(100) NOT NULL,
        uraian TEXT NOT NULL,
        nominal BIGINT NOT NULL,
        metode VARCHAR(50) DEFAULT 'Transfer Mandiri',
        pj VARCHAR(100) DEFAULT 'Bendahara (Citra L.)',
        bukti VARCHAR(100),
        status VARCHAR(30) DEFAULT 'Verified',
        catatan TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS warga_havaland (
        id VARCHAR(50) PRIMARY KEY,
        blok VARCHAR(20) NOT NULL,
        cluster VARCHAR(100) NOT NULL,
        nama_kk VARCHAR(150) NOT NULL,
        status_hunian VARCHAR(50) DEFAULT 'Tetap',
        jabatan VARCHAR(100) DEFAULT 'Warga',
        jumlah_jiwa INT DEFAULT 1,
        kontak VARCHAR(50),
        plat_kendaraan JSONB DEFAULT '[]'::jsonb,
        status_iuran VARCHAR(50) DEFAULT 'Lunas',
        iuran_bulan_ini BOOLEAN DEFAULT TRUE,
        terakhir_bayar VARCHAR(100),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS kegiatan_rutin (
        id VARCHAR(50) PRIMARY KEY,
        judul VARCHAR(200) NOT NULL,
        kategori VARCHAR(100) NOT NULL,
        tipe VARCHAR(50) DEFAULT 'Rutin',
        frekuensi VARCHAR(150),
        waktu_next VARCHAR(150),
        lokasi VARCHAR(200),
        koordinator VARCHAR(150),
        deskripsi TEXT,
        status_badge VARCHAR(50),
        jadwal_piket JSONB DEFAULT '[]'::jsonb,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS aspirasi_warga (
        id VARCHAR(50) PRIMARY KEY,
        pelapor VARCHAR(150) NOT NULL,
        kategori VARCHAR(100) NOT NULL,
        judul TEXT NOT NULL,
        tanggal DATE DEFAULT CURRENT_DATE,
        status VARCHAR(50) DEFAULT 'Diproses',
        tanggapan TEXT DEFAULT 'Laporan telah diterima sistem dan dalam penanganan pengurus RT.',
        urgensi VARCHAR(50) DEFAULT 'Sedang',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS pengguna_havaland (
        id VARCHAR(50) PRIMARY KEY,
        username VARCHAR(50) UNIQUE NOT NULL,
        password_hash VARCHAR(128) NOT NULL,
        nama VARCHAR(150) NOT NULL,
        role VARCHAR(50) NOT NULL DEFAULT 'Warga Tetap',
        blok VARCHAR(20) DEFAULT '-',
        is_admin BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_pengguna_username ON pengguna_havaland(username);
    `);

    // 2. Transaksi kas dibiarkan kosong saat inisialisasi agar diisi oleh Admin RT / Bendahara
    const wargaCountCheck = await db.query('SELECT count(*) FROM warga_havaland');
    if (parseInt(wargaCountCheck.rows[0].count, 10) === 0) {
      // Seed 29 default residents
      await db.query(`
        INSERT INTO warga_havaland (id, blok, cluster, nama_kk, status_hunian, jabatan, jumlah_jiwa, kontak, plat_kendaraan, status_iuran, iuran_bulan_ini, terakhir_bayar)
        VALUES
        ('W-D01', 'D1', 'Blok D (Jl. Havaland)', 'Bu Tutik', 'Tetap', 'Warga', 3, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-D02', 'D2', 'Blok D (Jl. Havaland)', 'Bu Wati / Pak Herman', 'Tetap', 'Warga', 4, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-D05', 'D5', 'Blok D (Jl. Havaland)', 'Bu Ami / Pak Tama', 'Tetap', 'Warga', 3, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-D06', 'D6', 'Blok D (Jl. Havaland)', 'Bu Ana', 'Tetap', 'Warga', 2, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-D08', 'D8', 'Blok D (Jl. Havaland)', 'Bu Diah', 'Tetap', 'Warga', 4, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-D09', 'D9', 'Blok D (Jl. Havaland)', 'Bu Dewi', 'Tetap', 'Warga', 3, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-D10N', 'D10', 'Blok D (Jl. Havaland)', 'Bu Shinta / Pak Sofian', 'Tetap', 'Warga', 4, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-E04', 'E4', 'Blok E (Jl. Havaland)', 'Bu Gini / Pak Di', 'Tetap', 'Warga', 3, '-', '["-"]'::jsonb, 'Belum', false, 'Agustus 2026'),
        ('W-D10', 'F2', 'Blok F (Jl. Havaland)', 'Sovian', 'Tetap', 'Warga', 3, '-', '["-"]'::jsonb, 'Belum', false, 'September 2026'),
        ('W-F04', 'F4', 'Blok F (Jl. Havaland)', 'Bu Tere / Pak Din', 'Tetap', 'Warga', 4, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-F04-2', 'F4', 'Blok F (Jl. Havaland)', 'Bu Irma', 'Tetap', 'Warga', 3, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-F05', 'F5', 'Blok F (Jl. Havaland)', 'Bu Ratna / Pak Lukman', 'Tetap', 'Warga', 3, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-F06', 'F6', 'Blok F (Jl. Havaland)', 'Bu Irma', 'Tetap', 'Warga', 4, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-F07', 'F7', 'Blok F (Jl. Havaland)', 'Bu Maria / Pak Danu', 'Tetap', 'Warga', 3, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-F08', 'F8', 'Blok F (Jl. Havaland)', 'Pak Toto', 'Tetap', 'Warga', 3, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-G02', 'G2', 'Blok G (Jl. Havaland)', 'Bu Pungki / Pak Doni', 'Tetap', 'Warga', 4, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-G04', 'G4', 'Blok G (Jl. Havaland)', 'Bu Aisyah / Pak Hendra', 'Tetap', 'Warga', 3, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-G05', 'G5', 'Blok G (Jl. Havaland)', 'Bu Mely', 'Tetap', 'Warga', 3, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-G06', 'G6', 'Blok G (Jl. Havaland)', 'Bu Jean / Pak Andre', 'Tetap', 'Warga', 2, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-G07', 'G7', 'Blok G (Jl. Havaland)', 'Bu Melda', 'Tetap', 'Warga', 4, '-', '["-"]'::jsonb, 'Belum', false, 'Agustus 2026'),
        ('W-H03', 'H3', 'Blok H (Jl. Havaland)', 'Bu Icha', 'Tetap', 'Warga', 3, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-H06', 'H6', 'Blok H (Jl. Havaland)', 'Bu Lina / Pak Dodik', 'Tetap', 'Warga', 3, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-H10', 'H10', 'Blok H (Jl. Havaland)', 'Bu Iin', 'Tetap', 'Warga', 4, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-I03', 'I3', 'Blok I (Jl. Havaland)', 'Bu Nia', 'Tetap', 'Warga', 3, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-I08', 'I8', 'Blok I (Jl. Havaland)', 'Bu Lia / Pak Wandi', 'Tetap', 'Warga', 4, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-I1011', 'I10-11', 'Blok I (Jl. Havaland)', 'Bu Natali', 'Tetap', 'Warga', 5, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-J01', 'J1', 'Blok J (Jl. Havaland)', 'Bu Sulaichah / Pak Fatkur', 'Tetap', 'Warga', 3, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-J07', 'J7', 'Blok J (Jl. Havaland)', 'Bu Sulis / Pak Irul', 'Tetap', 'Warga', 4, '-', '["-"]'::jsonb, 'Lunas', true, 'September 2026'),
        ('W-J10', 'J10', 'Blok J (Jl. Havaland)', 'Bu Tanti / Pak Reo', 'Tetap', 'Warga', 3, '-', '["-"]'::jsonb, 'Belum', false, 'Agustus 2026')
      `);
    }

    // 3. Seed default admin in pengguna_havaland if empty
    const usersCountCheck = await db.query('SELECT count(*) FROM pengguna_havaland');
    if (parseInt(usersCountCheck.rows[0].count, 10) === 0) {
      await db.query(`
        INSERT INTO pengguna_havaland (id, username, password_hash, nama, role, blok, is_admin)
        VALUES ('USR-ADMIN-01', 'admin', '5d34f17cb4318d6afabdd2db5296372fc55c87be9591fdd57af1771eaef123f9', 'Admin RT 04 Havaland', 'Admin RT', 'Kantor RT', TRUE)
        ON CONFLICT (username) DO NOTHING;
      `);
    }

    // 4. Create slides_beranda table and seed if empty
    await db.query(`
      CREATE TABLE IF NOT EXISTS slides_beranda (
        id VARCHAR(50) PRIMARY KEY,
        title VARCHAR(200) NOT NULL,
        description TEXT,
        url TEXT NOT NULL,
        full_url TEXT,
        badge VARCHAR(100) DEFAULT 'Google Maps Resmi 📍',
        source VARCHAR(100) DEFAULT 'Google Maps Resmi',
        maps_url TEXT DEFAULT 'https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6',
        order_index INT DEFAULT 0,
        added_by VARCHAR(150) DEFAULT 'Admin RT',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    const slidesCountCheck = await db.query('SELECT count(*) FROM slides_beranda');
    if (parseInt(slidesCountCheck.rows[0].count, 10) === 0) {
      await db.query(`
        INSERT INTO slides_beranda (id, title, description, url, full_url, badge, source, maps_url, order_index, added_by)
        VALUES
        ('slide-gmap-1', 'Fasad Resmi & Konsep Cluster Havaland Residence', 'Visual resmi Perum Havaland Karangploso dengan desain hunian modern minimalis, carport, dan penerangan klaster.', 'assets/maps/gmap-p2.jpg', 'assets/maps/gmap-p2.jpg', 'Fasad Resmi', 'Google Maps Resmi', 'https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6', 1, 'Sistem'),
        ('slide-gmap-2', 'Panorama Senja & View Gunung Arjuno', 'Suasana senja yang sejuk di Perum Havaland RT 04 dengan latar belakang gagahnya panorama pegunungan Malang Raya.', 'assets/maps/gmap-p13.jpg', 'assets/maps/gmap-p13.jpg', 'View Gunung', 'Google Maps Resmi', 'https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6', 2, 'Sistem'),
        ('slide-gmap-3', 'Klaster Hunian Berpenghuni & Pagar Roster', 'Deretan rumah warga Havaland yang tertata rapi, aman, lengkap dengan kanopi depan dan pagar minimalis.', 'assets/maps/gmap-p18.jpg', 'assets/maps/gmap-p18.jpg', 'Hunian Warga', 'Google Maps Resmi', 'https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6', 3, 'Sistem'),
        ('slide-gmap-4', 'Panorama Malam & Pencahayaan Blok Havaland', 'Pemandangan malam kawasan perumahan Havaland lengkap dengan menara air bersih dan kilau lampu Kota Malang.', 'assets/maps/gmap-p3.jpg', 'assets/maps/gmap-p3.jpg', 'Suasana Malam', 'Google Maps Resmi', 'https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6', 4, 'Sistem'),
        ('slide-gmap-5', 'Deretan Hunian Warga & Tiang PJU Blok', 'Barisan rumah warga yang harmonis dengan jaringan listrik, penerangan jalan umum, dan latar pegunungan.', 'assets/maps/gmap-p14.jpg', 'assets/maps/gmap-p14.jpg', 'Lingkungan Asri', 'Google Maps Resmi', 'https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6', 5, 'Sistem'),
        ('slide-gmap-6', 'Boulevard Jalan Paving & Havaland Property', 'Akses jalan paving lebar menuju gerbang dan area pengembangan utama Perum Havaland Karangploso.', 'assets/maps/gmap-p10.jpg', 'assets/maps/gmap-p10.jpg', 'Gerbang Utama', 'Google Maps Resmi', 'https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6', 6, 'Sistem')
        ON CONFLICT (id) DO NOTHING;
      `);
    }

    return res.status(200).json({
      success: true,
      message: "Database tabel & indeks berhasil diinisialisasi!",
      isConfigured: true
    });
  } catch (error) {
    return safeErrorResponse(res, 500, "Gagal menginisialisasi database.", error);
  }
};
