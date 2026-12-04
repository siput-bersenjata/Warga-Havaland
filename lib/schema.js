const db = require('./db');

let schemaReadyPromise = null;

const INITIAL_KONTAK_SEED = [
  { id: 'KTK-01', nama: 'Pos Keamanan / Satpam 24 Jam', nomor: '0812-6001-9981', wa: '6281260019981', role: 'Keamanan Utama', icon: 'shield', sort_order: 1 },
  { id: 'KTK-02', nama: 'Ketua RT (Bpk. Bambang Sujarwo)', nomor: '0813-7544-2211', wa: '6281375442211', role: 'Ketua RT 04', icon: 'user-check', sort_order: 2 },
  { id: 'KTK-03', nama: 'Bendahara Kas (Ibu Citra Lestari)', nomor: '0821-6577-8899', wa: '6282165778899', role: 'Bendahara Kas', icon: 'wallet', sort_order: 3 },
  { id: 'KTK-04', nama: 'Sekretaris RT (Bpk. Rahmat Hidayat)', nomor: '0852-9811-3456', wa: '6285298113456', role: 'Sekretaris', icon: 'file-text', sort_order: 4 },
  { id: 'KTK-05', nama: 'Koordinator Kebersihan (Bpk. Joko Santoso)', nomor: '0812-6543-7722', wa: '6281265437722', role: 'Koor Kebersihan', icon: 'trash-2', sort_order: 5 },
  { id: 'KTK-06', nama: 'Polsek Karang Ploso', nomor: '0341-461110', wa: '', role: 'Kepolisian (Polsek Karang Ploso)', icon: 'phone-call', sort_order: 6 },
  { id: 'KTK-07', nama: 'Pemadam Kebakaran (Damkar Kab. Malang)', nomor: '113 / 0341-366113', wa: '', role: 'Darurat Api (Damkar)', icon: 'flame', sort_order: 7 },
  { id: 'KTK-08', nama: 'Puskesmas & IGD Karang Ploso', nomor: '118 / 0341-461320', wa: '', role: 'Medis Darurat (Karang Ploso)', icon: 'activity', sort_order: 8 }
];

const INITIAL_USULAN_SEED = [
  { id: 'IDE-001', judul: 'Turnamen Badminton & Tenis Meja Havaland Cup 2026', kategori: 'Olahraga & Guyub', deskripsi: 'Mengadakan kompetisi olahraga santai antar blok D, E, F, G, H, I, J di lapangan fasum setiap Sabtu malam untuk mempererat keakraban antar warga.', pengusul: 'Bu Tere', blok: 'F4', tanggal: '2026-09-20', dukungan: 31, status: 'Disetujui' },
  { id: 'IDE-002', judul: 'Pemasangan Karet Speed Bump (Polisi Tidur) Blok D & F', kategori: 'Keamanan Lingkungan', deskripsi: 'Pemasangan 2 titik speed bump karet ramah kendaraan di depan jalan Blok D agar kendaraan kurir paket melambat saat anak-anak bermain.', pengusul: 'Bu Tutik', blok: 'D1', tanggal: '2026-09-17', dukungan: 24, status: 'Masuk Anggaran' },
  { id: 'IDE-003', judul: 'Penanaman Pohon Tabebuya Bunga Kuning di Boulevard', kategori: 'Estetika & Taman', deskripsi: 'Penghijauan tepi jalan boulevard utama dengan bibit pohon tabebuya kuning agar lingkungan perumahan lebih teduh, asri, dan indah saat mekar.', pengusul: 'Bu Pungky', blok: 'G2', tanggal: '2026-09-15', dukungan: 28, status: 'Disetujui' },
  { id: 'IDE-004', judul: 'Pengadaan Tabung APAR (Pemadam Api) Tiap Sudut Blok', kategori: 'Tanggap Darurat', deskripsi: 'Menempatkan 1 tabung pemadam api powder 6kg di tiang utama setiap blok lengkap dengan kotak pelindung untuk antisipasi dini kebakaran.', pengusul: 'Pos Keamanan Havaland', blok: 'Pos Satpam', tanggal: '2026-09-11', dukungan: 22, status: 'Dalam Diskusi' },
  { id: 'IDE-005', judul: 'Filter Air Sumur Resapan & Pembuatan 30 Lubang Biopori', kategori: 'Fasilitas Warga', deskripsi: 'Optimalisasi resapan air hujan di area taman barat guna mengantisipasi genangan saat musim penghujan dan menjaga kejernihan air tanah.', pengusul: 'Bu Sulaicha', blok: 'J1', tanggal: '2026-09-08', dukungan: 19, status: 'Dalam Diskusi' }
];

const INITIAL_SLIDES_SEED = [
  { id: 'slide-gmap-1', title: 'Fasad Resmi & Konsep Cluster Havaland Residence', description: 'Visual resmi Perum Havaland Karangploso dengan desain hunian modern minimalis, carport, dan penerangan klaster.', url: 'assets/maps/gmap-p2.jpg', full_url: 'assets/maps/gmap-p2.jpg', badge: 'Fasad Resmi', source: 'Google Maps Resmi', order_index: 1 },
  { id: 'slide-gmap-2', title: 'Panorama Senja & View Gunung Arjuno', description: 'Suasana senja yang sejuk di Perum Havaland RT 04 dengan latar belakang gagahnya panorama pegunungan Malang Raya.', url: 'assets/maps/gmap-p13.jpg', full_url: 'assets/maps/gmap-p13.jpg', badge: 'View Gunung', source: 'Google Maps Resmi', order_index: 2 },
  { id: 'slide-gmap-3', title: 'Klaster Hunian Berpenghuni & Pagar Roster', description: 'Deretan rumah warga Havaland yang tertata rapi, aman, lengkap dengan kanopi depan dan pagar minimalis.', url: 'assets/maps/gmap-p18.jpg', full_url: 'assets/maps/gmap-p18.jpg', badge: 'Hunian Warga', source: 'Google Maps Resmi', order_index: 3 },
  { id: 'slide-gmap-4', title: 'Panorama Malam & Pencahayaan Blok Havaland', description: 'Pemandangan malam kawasan perumahan Havaland lengkap dengan menara air bersih dan kilau lampu Kota Malang.', url: 'assets/maps/gmap-p3.jpg', full_url: 'assets/maps/gmap-p3.jpg', badge: 'Suasana Malam', source: 'Google Maps Resmi', order_index: 4 },
  { id: 'slide-gmap-5', title: 'Deretan Hunian Warga & Tiang PJU Blok', description: 'Barisan rumah warga yang harmonis dengan jaringan listrik, penerangan jalan umum, dan latar pegunungan.', url: 'assets/maps/gmap-p14.jpg', full_url: 'assets/maps/gmap-p14.jpg', badge: 'Lingkungan Asri', source: 'Google Maps Resmi', order_index: 5 },
  { id: 'slide-gmap-6', title: 'Boulevard Jalan Paving & Havaland Property', description: 'Akses jalan paving lebar menuju gerbang dan area pengembangan utama Perum Havaland Karangploso.', url: 'assets/maps/gmap-p10.jpg', full_url: 'assets/maps/gmap-p10.jpg', badge: 'Gerbang Utama', source: 'Google Maps Resmi', order_index: 6 },
  { id: 'slide-gmap-7', title: 'Hunian Klaster & Jalan Lingkungan Havaland', description: 'Deretan rumah warga Perum Havaland Karangploso dengan fasad minimalis modern dan akses jalan klaster.', url: 'assets/maps/gmap-p1.jpg', full_url: 'assets/maps/gmap-p1.jpg', badge: 'Hunian Klaster', source: 'Google Maps Resmi', order_index: 7 },
  { id: 'slide-gmap-8', title: 'Jalan Paving Utama & Lanskap Karangploso', description: 'Akses jalan paving blok lebar menuju kawasan hunian dengan latar perbukitan hijau Karangploso.', url: 'assets/maps/gmap-p4.jpg', full_url: 'assets/maps/gmap-p4.jpg', badge: 'Jalan Paving', source: 'Google Maps Resmi', order_index: 8 },
  { id: 'slide-gmap-9', title: 'Akses Menuju Kawasan Sekitar Havaland', description: 'Jalur akses penghubung kawasan permukiman sekitar Babaan, Ngenep, Kecamatan Karangploso.', url: 'assets/maps/gmap-p5.jpg', full_url: 'assets/maps/gmap-p5.jpg', badge: 'Akses Sekitar', source: 'Google Maps Resmi', order_index: 9 },
  { id: 'slide-gmap-10', title: 'Koridor Alam & Pos Kerja Lingkungan', description: 'Lahan hijau pepohonan rindang di sisi jalur akses menuju Perumahan Havaland.', url: 'assets/maps/gmap-p6.jpg', full_url: 'assets/maps/gmap-p6.jpg', badge: 'Lingkungan Hijau', source: 'Google Maps Resmi', order_index: 10 },
  { id: 'slide-gmap-11', title: 'Jalur Rindang Pepohonan Bambu Asri', description: 'Keteduhan pepohonan bambu dan tanaman hijau di sepanjang jalur luar kawasan Karangploso.', url: 'assets/maps/gmap-p7.jpg', full_url: 'assets/maps/gmap-p7.jpg', badge: 'Area Rindang', source: 'Google Maps Resmi', order_index: 11 },
  { id: 'slide-gmap-12', title: 'Suasana Asri Pepohonan Sekitar Perumahan', description: 'Nuansa alam pedesaan yang tenang dan udara segar khas kawasan pegunungan Ngenep Karangploso.', url: 'assets/maps/gmap-p8.jpg', full_url: 'assets/maps/gmap-p8.jpg', badge: 'Udara Sejuk', source: 'Google Maps Resmi', order_index: 12 },
  { id: 'slide-gmap-13', title: 'Survei Rute & Kondisi Alam Karangploso', description: 'Dokumentasi jalur survei lingkungan sekitar sebelum pengembangan infrastruktur paving klaster.', url: 'assets/maps/gmap-p9.jpg', full_url: 'assets/maps/gmap-p9.jpg', badge: 'Survei Rute', source: 'Google Maps Resmi', order_index: 13 },
  { id: 'slide-gmap-14', title: 'Panorama Terbuka Lahan Sekitar Karangploso', description: 'Pemandangan langit biru cerah dan lahan pertanian hijau di sekitar kawasan perumahan.', url: 'assets/maps/gmap-p11.jpg', full_url: 'assets/maps/gmap-p11.jpg', badge: 'Lanskap Alam', source: 'Google Maps Resmi', order_index: 14 },
  { id: 'slide-gmap-15', title: 'Saung Istirahat & Persimpangan Jalan Paving', description: 'Sudut jalan paving dan saung teduh di dekat area masuk kawasan Perum Havaland.', url: 'assets/maps/gmap-p12.jpg', full_url: 'assets/maps/gmap-p12.jpg', badge: 'Sudut Akses', source: 'Google Maps Resmi', order_index: 15 },
  { id: 'slide-gmap-16', title: 'Unit Rumah Berpagar Rapi & Asri', description: 'Fasad hunian warga yang dilengkapi pagar minimalis rapi serta pepohonan hijau di sekitar blok.', url: 'assets/maps/gmap-p15.jpg', full_url: 'assets/maps/gmap-p15.jpg', badge: 'Hunian Nyaman', source: 'Google Maps Resmi', order_index: 16 },
  { id: 'slide-gmap-17', title: 'Tahap Pengembangan Unit Blok Terbaru', description: 'Dokumentasi progres pembangunan unit rumah blok Perum Havaland menggunakan material bata merah.', url: 'assets/maps/gmap-p16.jpg', full_url: 'assets/maps/gmap-p16.jpg', badge: 'Pengembangan', source: 'Google Maps Resmi', order_index: 17 },
  { id: 'slide-gmap-18', title: 'Unit Hunian Minimalis Siap Finishing', description: 'Struktur hunian modern minimalis beratap limasan khas klaster Perum Havaland Residence.', url: 'assets/maps/gmap-p17.jpg', full_url: 'assets/maps/gmap-p17.jpg', badge: 'Unit Minimalis', source: 'Google Maps Resmi', order_index: 18 },
  { id: 'slide-gmap-19', title: 'Pembangunan Unit Kavling Tengah Havaland', description: 'Proses pengerjaan unit kavling di lingkungan Havaland dengan jalan lingkungan berpaving rapi.', url: 'assets/maps/gmap-p19.jpg', full_url: 'assets/maps/gmap-p19.jpg', badge: 'Kavling Blok', source: 'Google Maps Resmi', order_index: 19 },
  { id: 'slide-gmap-20', title: 'Tampak Depan Tipe Rumah Tropis Modern', description: 'Desain fasad rumah minimalis terang dengan kanopi depan dan halaman asri untuk keluarga.', url: 'assets/maps/gmap-p20.jpg', full_url: 'assets/maps/gmap-p20.jpg', badge: 'Tipe Hunian', source: 'Google Maps Resmi', order_index: 20 }
];

const LEGACY_GRASS_CS_TO_LOCAL = {
  ACvplmOOOe0: 'assets/maps/gmap-p1.jpg',
  ACvplmOEGaH: 'assets/maps/gmap-p2.jpg',
  ACvplmMHVrn: 'assets/maps/gmap-p3.jpg',
  ACvplmNUfMR: 'assets/maps/gmap-p4.jpg',
  ACvplmNCKqH: 'assets/maps/gmap-p13.jpg',
  ACvplmM4Bo: 'assets/maps/gmap-p5.jpg',
  ACvplmO_vVc: 'assets/maps/gmap-p6.jpg',
  ACvplmOmZKl: 'assets/maps/gmap-p7.jpg',
  ACvplmOFyFY: 'assets/maps/gmap-p8.jpg',
  ACvplmNqtTY: 'assets/maps/gmap-p9.jpg',
  ACvplmOTVeo: 'assets/maps/gmap-p10.jpg',
  ACvplmMw24k: 'assets/maps/gmap-p11.jpg',
  ACvplmMwRiY: 'assets/maps/gmap-p12.jpg',
  ACvplmPlqHr: 'assets/maps/gmap-p14.jpg',
  ACvplmMTu9R: 'assets/maps/gmap-p15.jpg',
  ACvplmO0llC: 'assets/maps/gmap-p16.jpg',
  ACvplmN_Fu0: 'assets/maps/gmap-p17.jpg',
  ACvplmP: 'assets/maps/gmap-p18.jpg',
  ACvplmP1sNv: 'assets/maps/gmap-p19.jpg',
  ACvplmPGkOT: 'assets/maps/gmap-p20.jpg'
};

const HAVALAND_FALLBACK_SLIDES = [
  'assets/maps/gmap-p2.jpg',
  'assets/maps/gmap-p13.jpg',
  'assets/maps/gmap-p18.jpg',
  'assets/maps/gmap-p3.jpg',
  'assets/maps/gmap-p14.jpg',
  'assets/maps/gmap-p10.jpg',
  'assets/maps/gmap-p1.jpg',
  'assets/maps/gmap-p20.jpg'
];

function resolveGoogleMapsPhotoUrl(url, slideId = '', title = '') {
  const s = String(url || '').trim();
  if (!s) return 'assets/maps/gmap-p2.jpg';

  const idSeed = INITIAL_SLIDES_SEED.find(x => x.id === slideId);
  if (idSeed && (s.includes('lh3.googleusercontent.com/grass-cs/') || s.includes('images.unsplash.com/photo-1570129477492'))) {
    return idSeed.url;
  }

  if (s.includes('lh3.googleusercontent.com/grass-cs/') || s.includes('images.unsplash.com/photo-1570129477492')) {
    const keys = Object.keys(LEGACY_GRASS_CS_TO_LOCAL).sort((a, b) => b.length - a.length);
    for (const prefix of keys) {
      if (s.includes(prefix)) return LEGACY_GRASS_CS_TO_LOCAL[prefix];
    }
    const lowerTitle = String(title || '').toLowerCase();
    if (lowerTitle.includes('penghijauan') || lowerTitle.includes('tanaman')) return 'assets/maps/gmap-p15.jpg';
    if (lowerTitle.includes('boulevard') || lowerTitle.includes('gerbang')) return 'assets/maps/gmap-p10.jpg';
    if (lowerTitle.includes('malam') || lowerTitle.includes('penerangan')) return 'assets/maps/gmap-p3.jpg';
    if (lowerTitle.includes('gunung') || lowerTitle.includes('panorama') || lowerTitle.includes('sore')) return 'assets/maps/gmap-p13.jpg';
    if (lowerTitle.includes('hunian') || lowerTitle.includes('rumah') || lowerTitle.includes('tipe')) return 'assets/maps/gmap-p18.jpg';
    let hash = 0;
    for (let i = 0; i < (s + title).length; i++) hash = ((hash << 5) - hash) + (s + title).charCodeAt(i);
    return HAVALAND_FALLBACK_SLIDES[Math.abs(hash) % HAVALAND_FALLBACK_SLIDES.length];
  }

  return s;
}

async function runEnsureSchema() {
  if (!db.isConfigured) return;

  await db.query(`
    CREATE TABLE IF NOT EXISTS portal_meta (
      key VARCHAR(60) PRIMARY KEY,
      val_int BIGINT DEFAULT 1,
      val_text TEXT,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS transaksi_kas (
      id VARCHAR(50) PRIMARY KEY,
      tanggal DATE NOT NULL,
      jenis VARCHAR(20) NOT NULL,
      kategori VARCHAR(100) NOT NULL,
      uraian TEXT NOT NULL,
      nominal BIGINT NOT NULL,
      metode VARCHAR(50) DEFAULT 'Transfer Mandiri',
      pj VARCHAR(100) DEFAULT 'Bendahara RT 04',
      bukti VARCHAR(100),
      bukti_foto TEXT,
      status VARCHAR(30) DEFAULT 'Verified',
      catatan TEXT,
      is_backdate BOOLEAN DEFAULT FALSE,
      recorded_date VARCHAR(20),
      backdate_note TEXT,
      created_by VARCHAR(150),
      updated_by VARCHAR(150),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    ALTER TABLE transaksi_kas ADD COLUMN IF NOT EXISTS is_backdate BOOLEAN DEFAULT FALSE;
    ALTER TABLE transaksi_kas ADD COLUMN IF NOT EXISTS recorded_date VARCHAR(20);
    ALTER TABLE transaksi_kas ADD COLUMN IF NOT EXISTS backdate_note TEXT;
    ALTER TABLE transaksi_kas ADD COLUMN IF NOT EXISTS created_by VARCHAR(150);
    ALTER TABLE transaksi_kas ADD COLUMN IF NOT EXISTS updated_by VARCHAR(150);
    ALTER TABLE transaksi_kas ADD COLUMN IF NOT EXISTS bukti_foto TEXT;
    ALTER TABLE transaksi_kas ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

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
      tipe VARCHAR(50) DEFAULT 'Agenda Khusus',
      frekuensi VARCHAR(150),
      waktu_next VARCHAR(150),
      lokasi VARCHAR(200),
      koordinator VARCHAR(150),
      deskripsi TEXT,
      status_badge VARCHAR(50),
      created_by VARCHAR(150),
      jadwal_piket JSONB DEFAULT '[]'::jsonb,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    ALTER TABLE kegiatan_rutin ADD COLUMN IF NOT EXISTS created_by VARCHAR(150);
    ALTER TABLE kegiatan_rutin ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

    CREATE TABLE IF NOT EXISTS aspirasi_warga (
      id VARCHAR(50) PRIMARY KEY,
      pelapor VARCHAR(150) NOT NULL,
      kategori VARCHAR(100) NOT NULL,
      judul TEXT NOT NULL,
      tanggal DATE DEFAULT CURRENT_DATE,
      status VARCHAR(50) DEFAULT 'Diproses',
      tanggapan TEXT DEFAULT 'Laporan telah diterima sistem dan dalam penanganan pengurus RT.',
      urgensi VARCHAR(50) DEFAULT 'Sedang',
      created_by VARCHAR(150),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    ALTER TABLE aspirasi_warga ADD COLUMN IF NOT EXISTS created_by VARCHAR(150);
    ALTER TABLE aspirasi_warga ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

    CREATE TABLE IF NOT EXISTS kontak_darurat (
      id VARCHAR(60) PRIMARY KEY,
      nama VARCHAR(150) NOT NULL,
      role VARCHAR(150),
      nomor VARCHAR(60),
      wa VARCHAR(60),
      icon VARCHAR(50) DEFAULT 'phone',
      sort_order INT DEFAULT 0,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS usulan_ide (
      id VARCHAR(50) PRIMARY KEY,
      judul VARCHAR(250) NOT NULL,
      kategori VARCHAR(100) NOT NULL,
      deskripsi TEXT,
      pengusul VARCHAR(150),
      blok VARCHAR(40),
      tanggal DATE DEFAULT CURRENT_DATE,
      dukungan INT DEFAULT 1,
      status VARCHAR(60) DEFAULT 'Dalam Diskusi',
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS slides_beranda (
      id VARCHAR(50) PRIMARY KEY,
      title VARCHAR(200) NOT NULL,
      description TEXT,
      url TEXT NOT NULL,
      full_url TEXT,
      badge VARCHAR(100) DEFAULT 'Google Maps Resmi',
      source VARCHAR(100) DEFAULT 'Google Maps Resmi',
      maps_url TEXT DEFAULT 'https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6',
      order_index INT DEFAULT 0,
      added_by VARCHAR(150) DEFAULT 'Admin RT',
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
  `);

  // Ensure initial data_version exists
  await db.query(`
    INSERT INTO portal_meta (key, val_int, val_text)
    VALUES ('data_version', 1, 'initial')
    ON CONFLICT (key) DO NOTHING;
  `);

  // One-time cleanup of legacy dummy Ronda / seeded sample agenda rows
  const kClean = await db.query(`SELECT val_int FROM portal_meta WHERE key = 'cleaned_dummy_kegiatan'`);
  if (kClean.rows.length === 0) {
    await db.query(`DELETE FROM kegiatan_rutin WHERE id IN ('ACT-001','ACT-002','ACT-003','ACT-004','ACT-005','ACT-006') OR LOWER(kategori) = 'keamanan'`);
    await db.query(`INSERT INTO portal_meta (key, val_int) VALUES ('cleaned_dummy_kegiatan', 1) ON CONFLICT (key) DO NOTHING`);
  }

  // Ensure initial slides seeded once if brand new DB
  const sSeed = await db.query(`SELECT val_int FROM portal_meta WHERE key = 'seeded_slides'`);
  if (sSeed.rows.length === 0) {
    const existingS = await db.query(`SELECT COUNT(*) FROM slides_beranda`);
    if (parseInt(existingS.rows[0].count, 10) === 0) {
      for (const s of INITIAL_SLIDES_SEED) {
        await db.query(
          `INSERT INTO slides_beranda (id, title, description, url, full_url, badge, source, order_index, added_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Sistem') ON CONFLICT (id) DO NOTHING`,
          [s.id, s.title, s.description, s.url, s.full_url, s.badge, s.source, s.order_index]
        );
      }
    }
    await db.query(`INSERT INTO portal_meta (key, val_int) VALUES ('seeded_slides', 1) ON CONFLICT (key) DO NOTHING`);
  }

  // One-time migration of expired ephemeral Google grass-cs CDN URLs -> permanent assets/maps/*.jpg
  const mMaps = await db.query(`SELECT val_int FROM portal_meta WHERE key = 'migrated_maps_local_v1'`);
  if (mMaps.rows.length === 0) {
    const allSlides = await db.query(`SELECT id, title, url, full_url FROM slides_beranda`);
    let touched = false;
    for (const row of allSlides.rows) {
      const seedMatch = INITIAL_SLIDES_SEED.find(x => x.id === row.id);
      const needsFix = String(row.url || '').includes('lh3.googleusercontent.com/grass-cs/') ||
        String(row.url || '').includes('images.unsplash.com/photo-1570129477492') ||
        (seedMatch && String(row.url || '').startsWith('https://lh3.googleusercontent.com'));
      if (needsFix) {
        const nextUrl = seedMatch ? seedMatch.url : resolveGoogleMapsPhotoUrl(row.url, row.id, row.title);
        const nextTitle = seedMatch ? seedMatch.title : row.title;
        const nextDesc = seedMatch ? seedMatch.description : undefined;
        const nextBadge = seedMatch ? seedMatch.badge : undefined;
        if (seedMatch) {
          await db.query(
            `UPDATE slides_beranda SET title = $2, description = $3, url = $4, full_url = $5, badge = $6 WHERE id = $1`,
            [row.id, nextTitle, nextDesc, nextUrl, nextUrl, nextBadge]
          );
        } else {
          await db.query(
            `UPDATE slides_beranda SET url = $2, full_url = $3 WHERE id = $1`,
            [row.id, nextUrl, nextUrl]
          );
        }
        touched = true;
      }
    }
    if (touched) {
      await bumpDataVersion();
    }
    await db.query(`INSERT INTO portal_meta (key, val_int) VALUES ('migrated_maps_local_v1', 1) ON CONFLICT (key) DO NOTHING`);
  }

  // One-time idempotent addition of all 20 Google Maps collection photos into slides_beranda (never deletes or overwrites custom/existing slides)
  const sAll20 = await db.query(`SELECT val_int FROM portal_meta WHERE key = 'seeded_all_20_gmap_slides_v1'`);
  if (sAll20.rows.length === 0) {
    let addedAny = false;
    for (const s of INITIAL_SLIDES_SEED) {
      const ins = await db.query(
        `INSERT INTO slides_beranda (id, title, description, url, full_url, badge, source, order_index, added_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Sistem')
         ON CONFLICT (id) DO NOTHING
         RETURNING id`,
        [s.id, s.title, s.description, s.url, s.full_url, s.badge, s.source, s.order_index]
      );
      if (ins.rows.length > 0) addedAny = true;
    }
    if (addedAny) {
      await bumpDataVersion();
    }
    await db.query(`INSERT INTO portal_meta (key, val_int) VALUES ('seeded_all_20_gmap_slides_v1', 1) ON CONFLICT (key) DO NOTHING`);
  }

  // Seed kontak_darurat ONCE only if never initialized (respects Admin deletions afterward)
  const kSeed = await db.query(`SELECT val_int FROM portal_meta WHERE key = 'seeded_kontak'`);
  if (kSeed.rows.length === 0) {
    const existingK = await db.query(`SELECT COUNT(*) FROM kontak_darurat`);
    if (parseInt(existingK.rows[0].count, 10) === 0) {
      for (const c of INITIAL_KONTAK_SEED) {
        await db.query(
          `INSERT INTO kontak_darurat (id, nama, role, nomor, wa, icon, sort_order) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
          [c.id, c.nama, c.role, c.nomor, c.wa, c.icon, c.sort_order]
        );
      }
    }
    await db.query(`INSERT INTO portal_meta (key, val_int) VALUES ('seeded_kontak', 1) ON CONFLICT (key) DO NOTHING`);
  }

  // Seed usulan_ide ONCE only if never initialized
  const uSeed = await db.query(`SELECT val_int FROM portal_meta WHERE key = 'seeded_usulan'`);
  if (uSeed.rows.length === 0) {
    const existingU = await db.query(`SELECT COUNT(*) FROM usulan_ide`);
    if (parseInt(existingU.rows[0].count, 10) === 0) {
      for (const u of INITIAL_USULAN_SEED) {
        await db.query(
          `INSERT INTO usulan_ide (id, judul, kategori, deskripsi, pengusul, blok, tanggal, dukungan, status) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (id) DO NOTHING`,
          [u.id, u.judul, u.kategori, u.deskripsi, u.pengusul, u.blok, u.tanggal, u.dukungan, u.status]
        );
      }
    }
    await db.query(`INSERT INTO portal_meta (key, val_int) VALUES ('seeded_usulan', 1) ON CONFLICT (key) DO NOTHING`);
  }
}

async function ensureSchema() {
  if (!db.isConfigured) return;
  if (!schemaReadyPromise) {
    schemaReadyPromise = runEnsureSchema().catch(err => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

async function getDataVersion() {
  if (!db.isConfigured) return 0;
  const res = await db.query(`SELECT val_int FROM portal_meta WHERE key = 'data_version'`);
  return res.rows.length > 0 ? Number(res.rows[0].val_int) : 1;
}

async function bumpDataVersion() {
  if (!db.isConfigured) return 0;
  const res = await db.query(`
    INSERT INTO portal_meta (key, val_int, updated_at)
    VALUES ('data_version', 2, CURRENT_TIMESTAMP)
    ON CONFLICT (key) DO UPDATE
      SET val_int = portal_meta.val_int + 1,
          updated_at = CURRENT_TIMESTAMP
    RETURNING val_int;
  `);
  return Number(res.rows[0].val_int);
}

function toISODate(val) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(val);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s;
}

module.exports = {
  ensureSchema,
  getDataVersion,
  bumpDataVersion,
  toISODate,
  resolveGoogleMapsPhotoUrl,
  INITIAL_SLIDES_SEED,
  INITIAL_KONTAK_SEED,
  INITIAL_USULAN_SEED
};
