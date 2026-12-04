/**
 * Data Terpusat Warga Perumahan Havaland
 * Lingkungan RT 04 / RW 08
 * Alamat: 4J58+37W, Babaan, Ngenep, Kec. Karang Ploso, Kabupaten Malang, Jawa Timur 65152
 */

const HavalandData = {
  profile: {
    namaPerumahan: "Perumahan Havaland",
    lingkungan: "RT 04 / RW 08",
    alamatLengkap: "4J58+37W, Babaan, Ngenep, Kec. Karang Ploso, Kabupaten Malang, Jawa Timur 65152",
    plusCode: "4J58+37W",
    dusun: "Babaan",
    desa: "Ngenep",
    kecamatan: "Karang Ploso",
    kabupaten: "Malang",
    kota: "Kabupaten Malang",
    provinsi: "Jawa Timur",
    kodePos: "65152",
    rekeningKas: {
      bank: "Bank Mandiri",
      nomorRekening: "106-00-9823412-1",
      atasNama: "KAS RT 04 WARGA HAVALAND"
    },
    kontakDarurat: [
      { id: "KTK-01", nama: "Pos Keamanan / Satpam 24 Jam", nomor: "0812-6001-9981", wa: "6281260019981", role: "Keamanan Utama", icon: "shield" },
      { id: "KTK-02", nama: "Ketua RT (Bpk. Bambang Sujarwo)", nomor: "0813-7544-2211", wa: "6281375442211", role: "Ketua RT 04", icon: "user-check" },
      { id: "KTK-03", nama: "Bendahara Kas (Ibu Citra Lestari)", nomor: "0821-6577-8899", wa: "6282165778899", role: "Bendahara Kas", icon: "wallet" },
      { id: "KTK-04", nama: "Sekretaris RT (Bpk. Rahmat Hidayat)", nomor: "0852-9811-3456", wa: "6285298113456", role: "Sekretaris", icon: "file-text" },
      { id: "KTK-05", nama: "Koordinator Kebersihan (Bpk. Joko Santoso)", nomor: "0812-6543-7722", wa: "6281265437722", role: "Koor Kebersihan", icon: "trash-2" },
      { id: "KTK-06", nama: "Polsek Karang Ploso", nomor: "0341-461110", wa: "", role: "Kepolisian (Polsek Karang Ploso)", icon: "phone-call" },
      { id: "KTK-07", nama: "Pemadam Kebakaran (Damkar Kab. Malang)", nomor: "113 / 0341-366113", wa: "", role: "Darurat Api (Damkar)", icon: "flame" },
      { id: "KTK-08", nama: "Puskesmas & IGD Karang Ploso", nomor: "118 / 0341-461320", wa: "", role: "Medis Darurat (Karang Ploso)", icon: "activity" }
    ]
  },

  // DATA KAS KEUANGAN (DIHITUNG DINAMIS DARI TRANSAKSI ADMIN / BENDAHARA)
  kasSummary: {
    saldoSaatIni: 0,
    pemasukanBulanIni: 0,
    pengeluaranBulanIni: 0,
    targetIuranBulanIni: 10150000,
    wargaSudahBayar: 25,
    totalKK: 29,
    iuranPerBulan: 350000,
    chartMonthly: [],
    kategoriPengeluaranPersen: []
  },

  // DETAIL TRANSAKSI KAS (DIISI OLEH ADMIN RT / BENDAHARA)
  transaksi: [],

  // JADWAL KEGIATAN & AGENDA GUYUPAN (DIISI OLEH ADMIN RT)
  kegiatan: [],

  // DATA DAFTAR WARGA PERUMAHAN HAVALAND (29 KK TERDATA)
  warga: [
    { id: "W-D01", blok: "D1", cluster: "Blok D (Jl. Havaland)", namaKK: "Bu Tutik", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 3, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-D02", blok: "D2", cluster: "Blok D (Jl. Havaland)", namaKK: "Bu Wati / Pak Herman", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 4, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-D05", blok: "D5", cluster: "Blok D (Jl. Havaland)", namaKK: "Bu Ami / Pak Tama", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 3, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-D06", blok: "D6", cluster: "Blok D (Jl. Havaland)", namaKK: "Bu Ana", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 2, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-D08", blok: "D8", cluster: "Blok D (Jl. Havaland)", namaKK: "Bu Diah", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 4, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-D09", blok: "D9", cluster: "Blok D (Jl. Havaland)", namaKK: "Bu Dewi", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 3, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-D10N", blok: "D10", cluster: "Blok D (Jl. Havaland)", namaKK: "Bu Shinta / Pak Sofian", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 4, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-E04", blok: "E4", cluster: "Blok E (Jl. Havaland)", namaKK: "Bu Gini / Pak Di", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 3, kontak: "-", platKendaraan: ["-"], statusIuran: "Belum", iuranBulanIni: false, terakhirBayar: "Agustus 2026" },
    { id: "W-D10", blok: "F2", cluster: "Blok F (Jl. Havaland)", namaKK: "Sovian", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 3, kontak: "-", platKendaraan: ["-"], statusIuran: "Belum", iuranBulanIni: false, terakhirBayar: "September 2026" },
    { id: "W-F04", blok: "F4", cluster: "Blok F (Jl. Havaland)", namaKK: "Bu Tere / Pak Din", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 4, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-F04-2", blok: "F4", cluster: "Blok F (Jl. Havaland)", namaKK: "Bu Irma", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 3, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-F05", blok: "F5", cluster: "Blok F (Jl. Havaland)", namaKK: "Bu Ratna / Pak Lukman", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 3, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-F06", blok: "F6", cluster: "Blok F (Jl. Havaland)", namaKK: "Bu Irma", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 4, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-F07", blok: "F7", cluster: "Blok F (Jl. Havaland)", namaKK: "Bu Maria / Pak Danu", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 3, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-F08", blok: "F8", cluster: "Blok F (Jl. Havaland)", namaKK: "Pak Toto", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 3, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-G02", blok: "G2", cluster: "Blok G (Jl. Havaland)", namaKK: "Bu Pungki / Pak Doni", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 4, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-G04", blok: "G4", cluster: "Blok G (Jl. Havaland)", namaKK: "Bu Aisyah / Pak Hendra", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 3, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-G05", blok: "G5", cluster: "Blok G (Jl. Havaland)", namaKK: "Bu Mely", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 3, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-G06", blok: "G6", cluster: "Blok G (Jl. Havaland)", namaKK: "Bu Jean / Pak Andre", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 2, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-G07", blok: "G7", cluster: "Blok G (Jl. Havaland)", namaKK: "Bu Melda", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 4, kontak: "-", platKendaraan: ["-"], statusIuran: "Belum", iuranBulanIni: false, terakhirBayar: "Agustus 2026" },
    { id: "W-H03", blok: "H3", cluster: "Blok H (Jl. Havaland)", namaKK: "Bu Icha", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 3, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-H06", blok: "H6", cluster: "Blok H (Jl. Havaland)", namaKK: "Bu Lina / Pak Dodik", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 3, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-H10", blok: "H10", cluster: "Blok H (Jl. Havaland)", namaKK: "Bu Iin", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 4, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-I03", blok: "I3", cluster: "Blok I (Jl. Havaland)", namaKK: "Bu Nia", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 3, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-I08", blok: "I8", cluster: "Blok I (Jl. Havaland)", namaKK: "Bu Lia / Pak Wandi", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 4, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-I1011", blok: "I10-11", cluster: "Blok I (Jl. Havaland)", namaKK: "Bu Natali", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 5, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-J01", blok: "J1", cluster: "Blok J (Jl. Havaland)", namaKK: "Bu Sulaichah / Pak Fatkur", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 3, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-J07", blok: "J7", cluster: "Blok J (Jl. Havaland)", namaKK: "Bu Sulis / Pak Irul", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 4, kontak: "-", platKendaraan: ["-"], statusIuran: "Lunas", iuranBulanIni: true, terakhirBayar: "September 2026" },
    { id: "W-J10", blok: "J10", cluster: "Blok J (Jl. Havaland)", namaKK: "Bu Tanti / Pak Reo", statusHunian: "Tetap", jabatan: "Warga", jumlahJiwa: 3, kontak: "-", platKendaraan: ["-"], statusIuran: "Belum", iuranBulanIni: false, terakhirBayar: "Agustus 2026" }
  ],

  // LAPORAN & ASPIRASI FASILITAS WARGA
  aspirasi: [
    {
      id: "ASP-001",
      pelapor: "Bu Shinta (Blok D10)",
      kategori: "Penerangan Jalan (PJU)",
      judul: "Lampu PJU di dekat belokan Blok D & F agak berkedip saat hujan",
      tanggal: "2026-09-21",
      status: "Diproses",
      tanggapan: "Sudah dijadwalkan teknisi untuk dicek sambungan kabelnya Sabtu ini.",
      urgensi: "Sedang"
    },
    {
      id: "ASP-002",
      pelapor: "Bu Pungky (Blok G2)",
      kategori: "Taman & Lingkungan",
      judul: "Dahan pohon palem di median taman Blok G menutupi cermin cembung",
      tanggal: "2026-09-18",
      status: "Selesai",
      tanggapan: "Sudah dipangkas rapi oleh petugas kebersihan dan satpam tanggal 19 Sep.",
      urgensi: "Penting"
    },
    {
      id: "ASP-003",
      pelapor: "Bu Tere (Blok F4)",
      kategori: "Keamanan",
      judul: "Usul penambahan sensor barcode tamu di pos satpam depan",
      tanggal: "2026-09-14",
      status: "Ditinjau",
      tanggapan: "Akan dibahas pada Rapat Pleno Triwulan 17 Oktober 2026.",
      urgensi: "Rendah"
    }
  ],

  // USULAN & IDE INISIATIF WARGA (SLIDER CAROUSEL BERANDA)
  usulanIde: [
    {
      id: "IDE-001",
      judul: "Turnamen Badminton & Tenis Meja Havaland Cup 2026",
      kategori: "Olahraga & Guyub",
      deskripsi: "Mengadakan kompetisi olahraga santai antar blok D, E, F, G, H, I, J di lapangan fasum setiap Sabtu malam untuk mempererat keakraban antar warga.",
      pengusul: "Bu Tere",
      blok: "F4",
      tanggal: "2026-09-20",
      dukungan: 31,
      status: "Disetujui"
    },
    {
      id: "IDE-002",
      judul: "Pemasangan Karet Speed Bump (Polisi Tidur) Blok D & F",
      kategori: "Keamanan Lingkungan",
      deskripsi: "Pemasangan 2 titik speed bump karet ramah kendaraan di depan jalan Blok D agar kendaraan kurir paket melambat saat anak-anak bermain.",
      pengusul: "Bu Tutik",
      blok: "D1",
      tanggal: "2026-09-17",
      dukungan: 24,
      status: "Masuk Anggaran"
    },
    {
      id: "IDE-003",
      judul: "Penanaman Pohon Tabebuya Bunga Kuning di Boulevard",
      kategori: "Estetika & Taman",
      deskripsi: "Penghijauan tepi jalan boulevard utama dengan bibit pohon tabebuya kuning agar lingkungan perumahan lebih teduh, asri, dan indah saat mekar.",
      pengusul: "Bu Pungky",
      blok: "G2",
      tanggal: "2026-09-15",
      dukungan: 28,
      status: "Disetujui"
    },
    {
      id: "IDE-004",
      judul: "Pengadaan Tabung APAR (Pemadam Api) Tiap Sudut Blok",
      kategori: "Tanggap Darurat",
      deskripsi: "Menempatkan 1 tabung pemadam api powder 6kg di tiang utama setiap blok lengkap dengan kotak pelindung untuk antisipasi dini kebakaran.",
      pengusul: "Pos Keamanan Havaland",
      blok: "Pos Satpam",
      tanggal: "2026-09-11",
      dukungan: 22,
      status: "Dalam Diskusi"
    },
    {
      id: "IDE-005",
      judul: "Filter Air Sumur Resapan & Pembuatan 30 Lubang Biopori",
      kategori: "Fasilitas Warga",
      deskripsi: "Optimalisasi resapan air hujan di area taman barat guna mengantisipasi genangan saat musim penghujan dan menjaga kejernihan air tanah.",
      pengusul: "Bu Sulaicha",
      blok: "J1",
      tanggal: "2026-09-08",
      dukungan: 19,
      status: "Dalam Diskusi"
    }
  ],

  // AKUN PENGGUNA — Hanya metadata untuk simulasi UI.
  // Validasi login sebenarnya dilakukan di server (/api/auth/login).
  // Password TIDAK disimpan di sisi klien.
  akunPengguna: [
    {
      username: "admin",
      nama: "Admin RT 04 Havaland",
      role: "Administrator RT",
      blok: "Kantor RT",
      isAdmin: true
    }
  ],

  // DATA RESMI GOOGLE MAPS PERUMAHAN HAVALAND KARANGPLOSO
  googleMaps: {
    placeName: "Perum Havaland Karangploso",
    address: "4J58+37W, Babaan, Ngenep, Kec. Karang Ploso, Kabupaten Malang, Jawa Timur 65152",
    mapsUrl: "https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6",
    embedUrl: "https://maps.google.com/maps?q=Perum+Havaland+Karangploso&t=&z=17&ie=UTF8&iwloc=&output=embed",
    totalPhotos: 20
  },

  // KOLEKSI 20 FOTO RIIL DARI GOOGLE MAPS (https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6)
  // Disimpan permanen di assets/maps/ agar tidak pernah kedaluwarsa (403 ORB) dari CDN sesi Google Maps
  googleMapsPhotos: [
    {
      id: "gmap-p1",
      title: "Hunian Klaster & Jalan Lingkungan Havaland",
      desc: "Deretan rumah warga Perum Havaland Karangploso dengan fasad minimalis modern dan akses jalan klaster.",
      url: "assets/maps/gmap-p1.jpg",
      badge: "Hunian Klaster"
    },
    {
      id: "gmap-p2",
      title: "Konsep Fasad Resmi Perum Havaland Residence",
      desc: "Tampak konsep desain arsitektur klaster Perum Havaland Karangploso lengkap dengan lampu jalan dan carport.",
      url: "assets/maps/gmap-p2.jpg",
      badge: "Fasad Resmi"
    },
    {
      id: "gmap-p3",
      title: "Panorama Malam & Pencahayaan Blok Havaland",
      desc: "Suasana malam hari kawasan perumahan Havaland Karangploso dengan menara air bersih dan gemerlap lampu Malang Raya.",
      url: "assets/maps/gmap-p3.jpg",
      badge: "Suasana Malam"
    },
    {
      id: "gmap-p4",
      title: "Jalan Paving Utama & Lanskap Karangploso",
      desc: "Akses jalan paving blok lebar menuju kawasan hunian dengan latar perbukitan hijau Karangploso.",
      url: "assets/maps/gmap-p4.jpg",
      badge: "Jalan Paving"
    },
    {
      id: "gmap-p5",
      title: "Akses Menuju Kawasan Sekitar Havaland",
      desc: "Jalur akses penghubung kawasan permukiman sekitar Babaan, Ngenep, Kecamatan Karangploso.",
      url: "assets/maps/gmap-p5.jpg",
      badge: "Akses Sekitar"
    },
    {
      id: "gmap-p6",
      title: "Koridor Alam & Pos Kerja Lingkungan",
      desc: "Lahan hijau pepohonan rindang di sisi jalur akses menuju Perumahan Havaland.",
      url: "assets/maps/gmap-p6.jpg",
      badge: "Lingkungan Hijau"
    },
    {
      id: "gmap-p7",
      title: "Jalur Rindang Pepohonan Bambu Asri",
      desc: "Keteduhaan pepohonan bambu dan tanaman hijau di sepanjang jalur luar kawasan Karangploso.",
      url: "assets/maps/gmap-p7.jpg",
      badge: "Area Rindang"
    },
    {
      id: "gmap-p8",
      title: "Suasana Asri Pepohonan Sekitar Perumahan",
      desc: "Nuansa alam pedesaan yang tenang dan udara segar khas kawasan pegunungan Ngenep Karangploso.",
      url: "assets/maps/gmap-p8.jpg",
      badge: "Udara Sejuk"
    },
    {
      id: "gmap-p9",
      title: "Survei Rute & Kondisi Alam Karangploso",
      desc: "Dokumentasi jalur survei lingkungan sekitar sebelum pengembangan infrastruktur paving klaster.",
      url: "assets/maps/gmap-p9.jpg",
      badge: "Survei Rute"
    },
    {
      id: "gmap-p10",
      title: "Gerbang Jalan Paving & Papan Havaland Property",
      desc: "Jalan paving blok akses masuk utama yang terhubung langsung dengan papan identitas Havaland Property.",
      url: "assets/maps/gmap-p10.jpg",
      badge: "Gerbang Utama"
    },
    {
      id: "gmap-p11",
      title: "Panorama Terbuka Lahan Sekitar Karangploso",
      desc: "Pemandangan langit biru cerah dan lahan pertanian hijau di sekitar kawasan perumahan.",
      url: "assets/maps/gmap-p11.jpg",
      badge: "Lanskap Alam"
    },
    {
      id: "gmap-p12",
      title: "Saung Istirahat & Persimpangan Jalan Paving",
      desc: "Sudut jalan paving dan saung teduh di dekat area masuk kawasan Perum Havaland.",
      url: "assets/maps/gmap-p12.jpg",
      badge: "Sudut Akses"
    },
    {
      id: "gmap-p13",
      title: "Panorama Senja & View Gunung Arjuno",
      desc: "Pemandangan siluet pegunungan biru di kala senja tepat di belakang deretan rumah warga Havaland.",
      url: "assets/maps/gmap-p13.jpg",
      badge: "View Gunung"
    },
    {
      id: "gmap-p14",
      title: "Deretan Hunian Warga & Tiang PJU Blok",
      desc: "Barisan rumah warga Havaland lengkap dengan jaringan penerangan jalan umum dan saluran drainase.",
      url: "assets/maps/gmap-p14.jpg",
      badge: "Hunian Warga"
    },
    {
      id: "gmap-p15",
      title: "Unit Rumah Berpagar Rapi & Asri",
      desc: "Fasad hunian warga yang dilengkapi pagar minimalis rapi serta pepohonan hijau di sekitar blok.",
      url: "assets/maps/gmap-p15.jpg",
      badge: "Hunian Nyaman"
    },
    {
      id: "gmap-p16",
      title: "Tahap Pengembangan Unit Blok Terbaru",
      desc: "Dokumentasi progres pembangunan unit rumah blok Perum Havaland menggunakan material bata merah.",
      url: "assets/maps/gmap-p16.jpg",
      badge: "Pengembangan"
    },
    {
      id: "gmap-p17",
      title: "Unit Hunian Minimalis Siap Finishing",
      desc: "Struktur hunian modern minimalis beratap limasan khas klaster Perum Havaland Residence.",
      url: "assets/maps/gmap-p17.jpg",
      badge: "Unit Minimalis"
    },
    {
      id: "gmap-p18",
      title: "Klaster Hunian Berpenghuni & Pagar Roster",
      desc: "Deretan rumah warga yang sudah dihuni dengan pagar roster estetis dan area parkir luas.",
      url: "assets/maps/gmap-p18.jpg",
      badge: "Klaster Warga"
    },
    {
      id: "gmap-p19",
      title: "Pembangunan Unit Kavling Tengah Havaland",
      desc: "Proses pengerjaan unit kavling di lingkungan Havaland dengan jalan lingkungan berpaving rapi.",
      url: "assets/maps/gmap-p19.jpg",
      badge: "Kavling Blok"
    },
    {
      id: "gmap-p20",
      title: "Tampak Depan Tipe Rumah Tropis Modern",
      desc: "Desain fasad rumah minimalis terang dengan kanopi depan dan halaman asri untuk keluarga.",
      url: "assets/maps/gmap-p20.jpg",
      badge: "Tipe Hunian"
    }
  ],

  // SLIDE TAMPILAN AWAL UNTUK BERANDA (20 FOTO KOLEKSI ASLI GOOGLE MAPS HAVALAND)
  defaultSlides: [
    {
      id: "slide-gmap-1",
      title: "Fasad Resmi & Konsep Cluster Havaland Residence",
      desc: "Visual resmi Perum Havaland Karangploso dengan desain hunian modern minimalis, carport, dan penerangan klaster.",
      url: "assets/maps/gmap-p2.jpg",
      fullUrl: "assets/maps/gmap-p2.jpg",
      badge: "Fasad Resmi",
      source: "Google Maps Resmi",
      mapsUrl: "https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6",
      addedBy: "Sistem (Google Maps)",
      createdAt: "2026-09-20"
    },
    {
      id: "slide-gmap-2",
      title: "Panorama Senja & View Gunung Arjuno",
      desc: "Suasana senja yang sejuk di Perum Havaland RT 04 dengan latar belakang gagahnya panorama pegunungan Malang Raya.",
      url: "assets/maps/gmap-p13.jpg",
      fullUrl: "assets/maps/gmap-p13.jpg",
      badge: "View Gunung",
      source: "Google Maps Resmi",
      mapsUrl: "https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6",
      addedBy: "Sistem (Google Maps)",
      createdAt: "2026-09-20"
    },
    {
      id: "slide-gmap-3",
      title: "Klaster Hunian Berpenghuni & Pagar Roster",
      desc: "Deretan rumah warga Havaland yang tertata rapi, aman, lengkap dengan kanopi depan dan pagar minimalis.",
      url: "assets/maps/gmap-p18.jpg",
      fullUrl: "assets/maps/gmap-p18.jpg",
      badge: "Hunian Warga",
      source: "Google Maps Resmi",
      mapsUrl: "https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6",
      addedBy: "Sistem (Google Maps)",
      createdAt: "2026-09-20"
    },
    {
      id: "slide-gmap-4",
      title: "Panorama Malam & Pencahayaan Blok Havaland",
      desc: "Pemandangan malam kawasan perumahan Havaland lengkap dengan menara air bersih dan kilau lampu Kota Malang.",
      url: "assets/maps/gmap-p3.jpg",
      fullUrl: "assets/maps/gmap-p3.jpg",
      badge: "Suasana Malam",
      source: "Google Maps Resmi",
      mapsUrl: "https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6",
      addedBy: "Sistem (Google Maps)",
      createdAt: "2026-09-20"
    },
    {
      id: "slide-gmap-5",
      title: "Deretan Hunian Warga & Tiang PJU Blok",
      desc: "Barisan rumah warga yang harmonis dengan jaringan listrik, penerangan jalan umum, dan latar pegunungan.",
      url: "assets/maps/gmap-p14.jpg",
      fullUrl: "assets/maps/gmap-p14.jpg",
      badge: "Lingkungan Asri",
      source: "Google Maps Resmi",
      mapsUrl: "https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6",
      addedBy: "Sistem (Google Maps)",
      createdAt: "2026-09-20"
    },
    {
      id: "slide-gmap-6",
      title: "Boulevard Jalan Paving & Havaland Property",
      desc: "Akses jalan paving lebar menuju gerbang dan area pengembangan utama Perum Havaland Karangploso.",
      url: "assets/maps/gmap-p10.jpg",
      fullUrl: "assets/maps/gmap-p10.jpg",
      badge: "Gerbang Utama",
      source: "Google Maps Resmi",
      mapsUrl: "https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6",
      addedBy: "Sistem (Google Maps)",
      createdAt: "2026-09-20"
    }
  ]
};

// Lengkapi defaultSlides agar mencakup seluruh 20 foto koleksi Google Maps resmi tanpa duplikasi
(() => {
  const featuredUrls = new Set(HavalandData.defaultSlides.map((s) => s.url));
  let nextNum = HavalandData.defaultSlides.length + 1;
  HavalandData.googleMapsPhotos.forEach((photo) => {
    if (featuredUrls.has(photo.url)) return;
    HavalandData.defaultSlides.push({
      id: `slide-gmap-${nextNum++}`,
      title: photo.title,
      desc: photo.desc,
      url: photo.url,
      fullUrl: photo.url,
      badge: photo.badge,
      source: "Google Maps Resmi",
      mapsUrl: "https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6",
      addedBy: "Sistem (Google Maps)",
      createdAt: "2026-09-20"
    });
  });
})();

// Export to window object
if (typeof window !== "undefined") {
  window.HavalandData = HavalandData;
}

