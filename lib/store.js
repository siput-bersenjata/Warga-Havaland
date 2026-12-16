/**
 * Unified Data Store Layer
 * Seamlessly supports:
 * - Firebase (Cloud Firestore + Firebase Cloud Storage) when Firebase env vars are configured
 * - Neon PostgreSQL fallback when Postgres env vars are configured
 */
const crypto = require('crypto');
const db = require('./db');
const firebase = require('./firebase');
const {
  ensureSchema,
  getDataVersion: getPgVersion,
  bumpDataVersion: bumpPgVersion,
  toISODate,
  resolveGoogleMapsPhotoUrl,
  INITIAL_SLIDES_SEED,
  INITIAL_KONTAK_SEED,
  INITIAL_USULAN_SEED
} = require('./schema');

const COLLECTIONS = {
  META: 'portal_meta',
  TRANSAKSI: 'transaksi_kas',
  WARGA: 'warga_havaland',
  KEGIATAN: 'kegiatan_rutin',
  ASPIRASI: 'aspirasi_warga',
  KONTAK: 'kontak_darurat',
  USULAN: 'usulan_ide',
  SLIDES: 'slides_beranda',
  USERS: 'pengguna_havaland',
  IURAN: 'iuran_bulanan'
};

const DEFAULT_MAPS_URL = 'https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6';
const DEFAULT_REKENING_KAS = {
  bank: 'Bank Mandiri',
  nomorRekening: '106-00-9823412-1',
  atasNama: 'KAS RT 04 WARGA HAVALAND',
  keteranganIuran: 'Iuran keamanan dan kebersihan Rp 350.000/KK per bulan disalurkan ke rekening ini.'
};
const DEFAULT_IURAN_TARIF = {
  nominal: 30000
};
const VALID_KEGIATAN_KATEGORI = ['Guyupan', 'Olahraga', 'Kebersihan', 'Keagamaan', 'Pertemuan'];
const VALID_USER_ROLES = ['Warga Tetap', 'Pengurus RT', 'Bendahara RT', 'Administrator RT'];
const FIRESTORE_SAFE_FIELD_CHARS = 750000;

let firestoreReadyPromise = null;

function getProvider() {
  const forced = (process.env.DB_PROVIDER || '').trim().toLowerCase();
  if (forced === 'firebase' && firebase.isConfigured) return 'firebase';
  if (forced === 'postgres' && db.isConfigured) return 'postgres';
  if (firebase.isConfigured) return 'firebase';
  if (db.isConfigured) return 'postgres';
  return 'local';
}

function getSourceLabel() {
  const provider = getProvider();
  return provider === 'firebase' ? 'firebase' : (provider === 'postgres' ? 'postgres' : 'local');
}

function normalizeCreatedAt(val) {
  if (!val) return '';
  if (typeof val.toDate === 'function') {
    return val.toDate().toISOString();
  }
  if (val instanceof Date && !isNaN(val.getTime())) {
    return val.toISOString();
  }
  return String(val);
}

function mapTransaksiDoc(r, { includeInlinePhoto = true } = {}) {
  const rawCatatan = String(r.catatan || '');
  const rawFoto = String(r.bukti_foto ?? r.buktiFoto ?? '').trim();
  const hasPhoto = Boolean(rawFoto);
  const isRemoteUrl = rawFoto.startsWith('https://');
  const exposedFoto = includeInlinePhoto || isRemoteUrl ? rawFoto : '';
  return {
    id: r.id,
    tanggal: toISODate(r.tanggal),
    jenis: r.jenis || 'masuk',
    kategori: r.kategori || 'Iuran Warga',
    uraian: r.uraian || '',
    nominal: parseInt(r.nominal, 10) || 0,
    metode: r.metode || 'Transfer Mandiri',
    pj: r.pj || 'Bendahara RT 04',
    bukti: r.bukti || '-',
    hasBuktiFoto: hasPhoto,
    buktiFoto: exposedFoto,
    status: r.status || 'Verified',
    catatan: rawCatatan,
    isBackdate: Boolean(r.is_backdate || r.isBackdate || /backdate/i.test(rawCatatan)),
    recordedDate: r.recorded_date || r.recordedDate || '',
    backdateNote: r.backdate_note || r.backdateNote || '',
    createdBy: r.created_by || r.createdBy || r.pj || 'Admin / Bendahara',
    updatedBy: r.updated_by || r.updatedBy || '',
    createdAt: normalizeCreatedAt(r.created_at || r.createdAt)
  };
}

function mapWargaDoc(r) {
  const rawPlat = r.plat_kendaraan ?? r.platKendaraan;
  const iuran = Boolean(r.iuran_bulan_ini ?? r.iuranBulanIni);
  return {
    id: r.id,
    blok: r.blok,
    cluster: r.cluster,
    namaKK: r.nama_kk || r.namaKK,
    statusHunian: r.status_hunian || r.statusHunian || 'Tetap',
    jabatan: r.jabatan || 'Warga',
    jumlahJiwa: parseInt(r.jumlah_jiwa ?? r.jumlahJiwa, 10) || 1,
    kontak: r.kontak || '-',
    platKendaraan: Array.isArray(rawPlat) && rawPlat.length > 0 ? rawPlat : ['-'],
    statusIuran: r.status_iuran || r.statusIuran || (iuran ? 'Lunas' : 'Belum'),
    iuranBulanIni: iuran,
    terakhirBayar: r.terakhir_bayar || r.terakhirBayar || '-'
  };
}

function mapAspirasiDoc(r) {
  return {
    id: r.id,
    pelapor: r.pelapor,
    kategori: r.kategori,
    judul: r.judul,
    tanggal: toISODate(r.tanggal),
    status: r.status || 'Diproses',
    tanggapan: r.tanggapan || '',
    urgensi: r.urgensi || 'Sedang',
    createdBy: r.created_by || r.createdBy || r.pelapor
  };
}

function mapKegiatanDoc(r) {
  const statusBadge = r.status_badge || r.statusBadge || 'Agenda Terjadwal';
  return {
    id: r.id,
    judul: r.judul,
    kategori: VALID_KEGIATAN_KATEGORI.includes(r.kategori) ? r.kategori : 'Guyupan',
    tipe: r.tipe || 'Agenda Khusus',
    frekuensi: r.frekuensi || statusBadge || 'Terjadwal',
    waktuNext: r.waktu_next || r.waktuNext || '',
    lokasi: r.lokasi || '',
    koordinator: r.koordinator || 'Admin RT 04',
    deskripsi: r.deskripsi || '',
    statusBadge,
    createdBy: r.created_by || r.createdBy || r.koordinator || 'Admin RT 04',
    createdAt: normalizeCreatedAt(r.created_at || r.createdAt)
  };
}

function mapKontakDoc(r) {
  return {
    id: r.id,
    nama: r.nama,
    role: r.role || 'Kontak Warga',
    nomor: r.nomor,
    wa: r.wa || '',
    icon: r.icon || 'phone'
  };
}

function mapUsulanDoc(r) {
  return {
    id: r.id,
    judul: r.judul,
    kategori: r.kategori || 'Fasilitas Warga',
    deskripsi: r.deskripsi || '',
    pengusul: r.pengusul || 'Warga Havaland',
    blok: r.blok || '-',
    tanggal: toISODate(r.tanggal),
    dukungan: parseInt(r.dukungan, 10) || 0,
    status: r.status || 'Dalam Diskusi'
  };
}

function mapSlideDoc(r) {
  const rawUrl = String(r.url || '');
  const rawFull = String(r.full_url || r.fullUrl || '');
  return {
    id: r.id,
    title: r.title,
    desc: r.description ?? r.desc ?? '',
    url: rawUrl,
    fullUrl: rawFull && rawFull !== rawUrl ? rawFull : '',
    badge: r.badge || 'Dokumentasi Warga',
    source: r.source || 'Google Maps Resmi',
    mapsUrl: r.maps_url || r.mapsUrl || DEFAULT_MAPS_URL,
    addedBy: r.added_by || r.addedBy || 'Admin RT'
  };
}

function sortByDateThenCreatedDesc(items, dateField = 'tanggal') {
  return items.sort((a, b) => {
    const cmp = String(b[dateField] || '').localeCompare(String(a[dateField] || ''));
    if (cmp !== 0) return cmp;
    return String(b.createdAt || b.created_at || b.id || '').localeCompare(String(a.createdAt || a.created_at || a.id || ''));
  });
}

function sortSlidesAsc(slides) {
  return slides.sort((a, b) => {
    const oa = Number(a.order_index ?? a.orderIndex ?? 0);
    const ob = Number(b.order_index ?? b.orderIndex ?? 0);
    if (oa !== ob) return oa - ob;
    return String(b.created_at || b.createdAt || '').localeCompare(String(a.created_at || a.createdAt || ''));
  });
}

async function resolveImageForFirestore(value, pathPrefix) {
  const s = String(value || '').trim();
  if (!s) return '';
  if (!s.startsWith('data:image/')) return s;

  const bucketReady = await firebase.isBucketAvailable();
  if (!bucketReady) {
    if (s.length > FIRESTORE_SAFE_FIELD_CHARS) {
      throw new Error('Bucket Firebase Storage belum aktif dan gambar melebihi batas dokumen 1 MiB Firestore.');
    }
    return s;
  }
  return firebase.uploadDataUrlImage(s, pathPrefix);
}

async function runEnsureFirestoreReady() {
  const { firestore } = firebase.initFirebase();
  const metaCol = firestore.collection(COLLECTIONS.META);
  const versionRef = metaCol.doc('data_version');
  const versionSnap = await versionRef.get();
  if (!versionSnap.exists) {
    await versionRef.set({
      key: 'data_version',
      val_int: 1,
      val_text: 'initial',
      updated_at: new Date().toISOString()
    });
  }

  // Seed default slides only if completely fresh Firestore DB
  const seededSlidesSnap = await metaCol.doc('seeded_all_20_gmap_slides_v1').get();
  if (!seededSlidesSnap.exists) {
    const existingSlides = await firestore.collection(COLLECTIONS.SLIDES).limit(1).get();
    if (existingSlides.empty) {
      const batch = firestore.batch();
      for (const s of INITIAL_SLIDES_SEED) {
        batch.set(firestore.collection(COLLECTIONS.SLIDES).doc(s.id), {
          id: s.id,
          title: s.title,
          description: s.description,
          url: s.url,
          full_url: s.full_url,
          badge: s.badge,
          source: s.source,
          maps_url: DEFAULT_MAPS_URL,
          order_index: s.order_index,
          added_by: 'Sistem',
          created_at: new Date().toISOString()
        });
      }
      batch.set(metaCol.doc('seeded_slides'), { key: 'seeded_slides', val_int: 1 });
      batch.set(metaCol.doc('seeded_all_20_gmap_slides_v1'), { key: 'seeded_all_20_gmap_slides_v1', val_int: 1 });
      await batch.commit();
    } else {
      await metaCol.doc('seeded_all_20_gmap_slides_v1').set({ key: 'seeded_all_20_gmap_slides_v1', val_int: 1 });
    }
  }

  // Seed default kontak once only when empty
  const seededKontakSnap = await metaCol.doc('seeded_kontak').get();
  if (!seededKontakSnap.exists) {
    const existingKontak = await firestore.collection(COLLECTIONS.KONTAK).limit(1).get();
    if (existingKontak.empty) {
      const batch = firestore.batch();
      for (const c of INITIAL_KONTAK_SEED) {
        batch.set(firestore.collection(COLLECTIONS.KONTAK).doc(c.id), {
          ...c,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        });
      }
      batch.set(metaCol.doc('seeded_kontak'), { key: 'seeded_kontak', val_int: 1 });
      await batch.commit();
    } else {
      await metaCol.doc('seeded_kontak').set({ key: 'seeded_kontak', val_int: 1 });
    }
  }

  // Seed default usulan once only when empty
  const seededUsulanSnap = await metaCol.doc('seeded_usulan').get();
  if (!seededUsulanSnap.exists) {
    const existingUsulan = await firestore.collection(COLLECTIONS.USULAN).limit(1).get();
    if (existingUsulan.empty) {
      const batch = firestore.batch();
      for (const u of INITIAL_USULAN_SEED) {
        batch.set(firestore.collection(COLLECTIONS.USULAN).doc(u.id), {
          ...u,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        });
      }
      batch.set(metaCol.doc('seeded_usulan'), { key: 'seeded_usulan', val_int: 1 });
      await batch.commit();
    } else {
      await metaCol.doc('seeded_usulan').set({ key: 'seeded_usulan', val_int: 1 });
    }
  }
}

async function ensureReady() {
  const provider = getProvider();
  if (provider === 'firebase') {
    if (!firestoreReadyPromise) {
      firestoreReadyPromise = runEnsureFirestoreReady().catch((err) => {
        firestoreReadyPromise = null;
        throw err;
      });
    }
    return firestoreReadyPromise;
  }
  if (provider === 'postgres') {
    return ensureSchema();
  }
}

async function getDataVersion() {
  const provider = getProvider();
  if (provider === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const snap = await firestore.collection(COLLECTIONS.META).doc('data_version').get();
    if (!snap.exists) return 1;
    return Number(snap.data().val_int) || 1;
  }
  if (provider === 'postgres') return getPgVersion();
  return 0;
}

async function bumpDataVersion() {
  const provider = getProvider();
  if (provider === 'firebase') {
    const { firestore, FieldValue } = firebase.initFirebase();
    const ref = firestore.collection(COLLECTIONS.META).doc('data_version');
    await ref.set(
      {
        key: 'data_version',
        val_int: FieldValue.increment(1),
        updated_at: new Date().toISOString()
      },
      { merge: true }
    );
    const snap = await ref.get();
    return Number(snap.data().val_int) || 1;
  }
  if (provider === 'postgres') return bumpPgVersion();
  return 0;
}

async function readCollectionDocs(name) {
  const { firestore } = firebase.initFirebase();
  const snap = await firestore.collection(name).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function getRekeningKas() {
  const provider = getProvider();
  if (provider === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const snap = await firestore.collection(COLLECTIONS.META).doc('rekening_kas').get();
    if (snap.exists && snap.data()?.val_text) {
      try {
        return { ...DEFAULT_REKENING_KAS, ...JSON.parse(snap.data().val_text) };
      } catch (_) {
        return { ...DEFAULT_REKENING_KAS };
      }
    }
    return { ...DEFAULT_REKENING_KAS };
  }
  if (provider === 'postgres') {
    const res = await db.query("SELECT val_text FROM portal_meta WHERE key = 'rekening_kas'");
    if (res.rows.length > 0 && res.rows[0].val_text) {
      try {
        return { ...DEFAULT_REKENING_KAS, ...JSON.parse(res.rows[0].val_text) };
      } catch (_) {
        return { ...DEFAULT_REKENING_KAS };
      }
    }
  }
  return { ...DEFAULT_REKENING_KAS };
}

async function updateRekeningKas(input) {
  const clean = {
    bank: String(input.bank || '').trim() || DEFAULT_REKENING_KAS.bank,
    nomorRekening: String(input.nomorRekening || '').trim() || DEFAULT_REKENING_KAS.nomorRekening,
    atasNama: String(input.atasNama || '').trim() || DEFAULT_REKENING_KAS.atasNama,
    keteranganIuran: String(input.keteranganIuran || '').trim() || DEFAULT_REKENING_KAS.keteranganIuran
  };
  const payloadStr = JSON.stringify(clean);
  const nowIso = new Date().toISOString();

  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    await firestore.collection(COLLECTIONS.META).doc('rekening_kas').set({
      key: 'rekening_kas',
      val_int: null,
      val_text: payloadStr,
      updated_at: nowIso
    }, { merge: true });
    const version = await bumpDataVersion();
    return { version, data: clean };
  }

  await db.query(
    `INSERT INTO portal_meta (key, val_text, updated_at)
     VALUES ('rekening_kas', $1, CURRENT_TIMESTAMP)
     ON CONFLICT (key) DO UPDATE SET val_text = EXCLUDED.val_text, updated_at = CURRENT_TIMESTAMP`,
    [payloadStr]
  );
  const version = await bumpDataVersion();
  return { version, data: clean };
}

async function getIuranTarif() {
  const provider = getProvider();
  if (provider === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const snap = await firestore.collection(COLLECTIONS.META).doc('iuran_tarif').get();
    if (snap.exists && snap.data()?.val_text) {
      try {
        return { ...DEFAULT_IURAN_TARIF, ...JSON.parse(snap.data().val_text) };
      } catch (_) {
        return { ...DEFAULT_IURAN_TARIF };
      }
    }
    return { ...DEFAULT_IURAN_TARIF };
  }
  if (provider === 'postgres') {
    const res = await db.query("SELECT val_text FROM portal_meta WHERE key = 'iuran_tarif'");
    if (res.rows.length > 0 && res.rows[0].val_text) {
      try {
        return { ...DEFAULT_IURAN_TARIF, ...JSON.parse(res.rows[0].val_text) };
      } catch (_) {
        return { ...DEFAULT_IURAN_TARIF };
      }
    }
  }
  return { ...DEFAULT_IURAN_TARIF };
}

async function updateIuranTarif(input) {
  const cleanNom = Math.max(0, parseInt(input.nominal ?? input.pjuNominal, 10) || DEFAULT_IURAN_TARIF.nominal);
  const clean = { nominal: cleanNom };
  const payloadStr = JSON.stringify(clean);
  const nowIso = new Date().toISOString();

  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    await firestore.collection(COLLECTIONS.META).doc('iuran_tarif').set({
      key: 'iuran_tarif',
      val_int: null,
      val_text: payloadStr,
      updated_at: nowIso
    }, { merge: true });
    const version = await bumpDataVersion();
    return { version, data: clean };
  }

  await db.query(
    `INSERT INTO portal_meta (key, val_text, updated_at)
     VALUES ('iuran_tarif', $1, CURRENT_TIMESTAMP)
     ON CONFLICT (key) DO UPDATE SET val_text = EXCLUDED.val_text, updated_at = CURRENT_TIMESTAMP`,
    [payloadStr]
  );
  const version = await bumpDataVersion();
  return { version, data: clean };
}

function mapIuranDoc(r) {
  return {
    id: r.id,
    periode: String(r.periode || ''),
    wargaId: String(r.warga_id || r.wargaId || ''),
    pjuLunas: Boolean(r.pju_lunas ?? r.pjuLunas),
    pjuNominal: parseInt(r.pju_nominal ?? r.pjuNominal, 10) || 0,
    pjuTgl: String(r.pju_tgl || r.pjuTgl || ''),
    pjuTrxId: String(r.pju_trx_id || r.pjuTrxId || ''),
    airLunas: Boolean(r.air_lunas ?? r.airLunas),
    airNominal: parseInt(r.air_nominal ?? r.airNominal, 10) || 0,
    airTgl: String(r.air_tgl || r.airTgl || ''),
    airTrxId: String(r.air_trx_id || r.airTrxId || ''),
    updatedBy: String(r.updated_by || r.updatedBy || '')
  };
}

async function listIuranBulanan(periode = '') {
  if (getProvider() === 'firebase') {
    const raw = await readCollectionDocs(COLLECTIONS.IURAN);
    const mapped = raw.map(mapIuranDoc);
    return periode ? mapped.filter((x) => x.periode === periode) : mapped;
  }
  await db.query(`
    CREATE TABLE IF NOT EXISTS iuran_bulanan (
      id VARCHAR(80) PRIMARY KEY,
      periode VARCHAR(10) NOT NULL,
      warga_id VARCHAR(50) NOT NULL,
      pju_lunas BOOLEAN DEFAULT FALSE,
      pju_nominal INT DEFAULT 0,
      pju_tgl VARCHAR(20) DEFAULT '',
      pju_trx_id VARCHAR(80) DEFAULT '',
      air_lunas BOOLEAN DEFAULT FALSE,
      air_nominal INT DEFAULT 0,
      air_tgl VARCHAR(20) DEFAULT '',
      air_trx_id VARCHAR(80) DEFAULT '',
      updated_by VARCHAR(150) DEFAULT '',
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
  `);
  const res = periode
    ? await db.query('SELECT * FROM iuran_bulanan WHERE periode = $1', [periode])
    : await db.query('SELECT * FROM iuran_bulanan');
  return res.rows.map(mapIuranDoc);
}

async function toggleIuranStatus({ periode, wargaId, jenis = 'gabungan', lunas, nominal, tanggal, actorName }) {
  const cleanPeriode = String(periode || '').trim();
  const cleanWargaId = String(wargaId || '').trim();
  const docId = `${cleanPeriode}_${cleanWargaId}`;
  const todayISO = toISODate(tanggal || new Date());
  const nowIso = new Date().toISOString();

  const wargaList = await listWarga();
  const warga = wargaList.find((w) => w.id === cleanWargaId);
  if (!warga) throw new Error('Data warga tidak ditemukan.');

  const tarif = await getIuranTarif();
  const defaultNom = Number(tarif.nominal) || DEFAULT_IURAN_TARIF.nominal;
  const cleanNom = Math.max(0, parseInt(nominal, 10) || defaultNom);
  const trxId = `TRX-IUR-${cleanPeriode.replace('-', '')}-${cleanWargaId}`;

  const existingList = await listIuranBulanan(cleanPeriode);
  const existing = existingList.find((x) => x.id === docId) || {};

  if (lunas) {
    await createTransaksi({
      id: trxId,
      tanggal: todayISO,
      jenis: 'masuk',
      kategori: 'Iuran Warga',
      uraian: `Iuran Listrik PJU & Air (${cleanPeriode}) - Blok ${warga.blok} (${warga.namaKK})`,
      nominalNum: cleanNom,
      metode: 'Transfer / Kas RT',
      pj: actorName || 'Bendahara RT',
      bukti: '-',
      status: 'Terverifikasi',
      catatan: `Otomatis dari Cek Iuran Listrik PJU & Air ${cleanPeriode}`
    }, actorName);
  } else {
    const oldTrxIds = [existing.pjuTrxId, existing.airTrxId, trxId].filter(Boolean);
    for (const oldId of [...new Set(oldTrxIds)]) {
      await deleteTransaksi(oldId);
    }
  }

  const updatedDoc = {
    id: docId,
    periode: cleanPeriode,
    warga_id: cleanWargaId,
    pju_lunas: Boolean(lunas),
    pju_nominal: lunas ? cleanNom : 0,
    pju_tgl: lunas ? todayISO : '',
    pju_trx_id: lunas ? trxId : '',
    air_lunas: Boolean(lunas),
    air_nominal: 0,
    air_tgl: lunas ? todayISO : '',
    air_trx_id: lunas ? trxId : '',
    updated_by: actorName || 'Bendahara RT',
    updated_at: nowIso
  };

  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    await firestore.collection(COLLECTIONS.IURAN).doc(docId).set(updatedDoc, { merge: true });
  } else {
    await db.query(
      `INSERT INTO iuran_bulanan (id, periode, warga_id, pju_lunas, pju_nominal, pju_tgl, pju_trx_id, air_lunas, air_nominal, air_tgl, air_trx_id, updated_by, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,CURRENT_TIMESTAMP)
       ON CONFLICT (id) DO UPDATE SET
         pju_lunas = EXCLUDED.pju_lunas, pju_nominal = EXCLUDED.pju_nominal, pju_tgl = EXCLUDED.pju_tgl, pju_trx_id = EXCLUDED.pju_trx_id,
         air_lunas = EXCLUDED.air_lunas, air_nominal = EXCLUDED.air_nominal, air_tgl = EXCLUDED.air_tgl, air_trx_id = EXCLUDED.air_trx_id,
         updated_by = EXCLUDED.updated_by, updated_at = CURRENT_TIMESTAMP`,
      [
        updatedDoc.id, updatedDoc.periode, updatedDoc.warga_id,
        updatedDoc.pju_lunas, updatedDoc.pju_nominal, updatedDoc.pju_tgl, updatedDoc.pju_trx_id,
        updatedDoc.air_lunas, updatedDoc.air_nominal, updatedDoc.air_tgl, updatedDoc.air_trx_id,
        updatedDoc.updated_by
      ]
    );
  }

  const version = await bumpDataVersion();
  return { version, data: mapIuranDoc(updatedDoc), trxId: lunas ? trxId : '' };
}

// Validasi bulan iuran dari transaksi yang SUDAH ada di Buku Kas.
// Berbeda dengan toggleIuranStatus(lunas=true): fungsi ini TIDAK membuat
// transaksi kas baru, hanya menautkan record iuran ke transaksi existing.
async function validasiIuranDariBukuKas({ periode, wargaId, trxId, actorName }) {
  const cleanPeriode = String(periode || '').trim();
  const cleanWargaId = String(wargaId || '').trim();
  const cleanTrxId = String(trxId || '').trim();
  const docId = `${cleanPeriode}_${cleanWargaId}`;

  const wargaList = await listWarga();
  const warga = wargaList.find((w) => w.id === cleanWargaId);
  if (!warga) throw new Error('Data warga tidak ditemukan.');

  const trx = cleanTrxId ? await getTransaksiById(cleanTrxId) : null;
  if (!trx) {
    return { conflict: true, message: 'Transaksi di Buku Kas tidak ditemukan. Catat dulu di Buku Kas, lalu validasi dari sini.' };
  }
  if (String(trx.jenis || '').toLowerCase() !== 'masuk') {
    return { conflict: true, message: 'Transaksi terpilih bukan kas masuk, tidak bisa dipakai untuk validasi iuran.' };
  }

  const allIuran = await listIuranBulanan();
  const dipakai = allIuran.find((x) =>
    x.id !== docId && (String(x.pjuTrxId || '') === cleanTrxId || String(x.airTrxId || '') === cleanTrxId)
  );
  if (dipakai) {
    return {
      conflict: true,
      message: `Transaksi itu sudah dipakai untuk validasi iuran periode ${dipakai.periode} warga ${dipakai.wargaId}. Pilih transaksi kas lain, atau hapus validasi bulan tersebut dulu.`
    };
  }

  const nominalTrx = parseInt(trx.nominal, 10) || 0;
  if (!(nominalTrx > 0)) {
    return { conflict: true, message: 'Nominal transaksi di Buku Kas tidak valid (Rp0), perbaiki dulu catatannya.' };
  }
  const tglTrx = toISODate(trx.tanggal) || new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  const updatedDoc = {
    id: docId,
    periode: cleanPeriode,
    warga_id: cleanWargaId,
    pju_lunas: true,
    pju_nominal: nominalTrx,
    pju_tgl: tglTrx,
    pju_trx_id: cleanTrxId,
    air_lunas: true,
    air_nominal: 0,
    air_tgl: tglTrx,
    air_trx_id: cleanTrxId,
    updated_by: actorName || 'Bendahara RT',
    updated_at: nowIso
  };

  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    await firestore.collection(COLLECTIONS.IURAN).doc(docId).set(updatedDoc, { merge: true });
  } else {
    await db.query(
      `INSERT INTO iuran_bulanan (id, periode, warga_id, pju_lunas, pju_nominal, pju_tgl, pju_trx_id, air_lunas, air_nominal, air_tgl, air_trx_id, updated_by, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,CURRENT_TIMESTAMP)
       ON CONFLICT (id) DO UPDATE SET
         pju_lunas = EXCLUDED.pju_lunas, pju_nominal = EXCLUDED.pju_nominal, pju_tgl = EXCLUDED.pju_tgl, pju_trx_id = EXCLUDED.pju_trx_id,
         air_lunas = EXCLUDED.air_lunas, air_nominal = EXCLUDED.air_nominal, air_tgl = EXCLUDED.air_tgl, air_trx_id = EXCLUDED.air_trx_id,
         updated_by = EXCLUDED.updated_by, updated_at = CURRENT_TIMESTAMP`,
      [
        updatedDoc.id, updatedDoc.periode, updatedDoc.warga_id,
        updatedDoc.pju_lunas, updatedDoc.pju_nominal, updatedDoc.pju_tgl, updatedDoc.pju_trx_id,
        updatedDoc.air_lunas, updatedDoc.air_nominal, updatedDoc.air_tgl, updatedDoc.air_trx_id,
        updatedDoc.updated_by
      ]
    );
  }

  const version = await bumpDataVersion();
  return { version, data: mapIuranDoc(updatedDoc), trxId: cleanTrxId };
}

async function getAllData() {
  const provider = getProvider();
  if (provider === 'firebase') {
    const [trxRaw, aspRaw, wargaRaw, kegRaw, kontakRaw, usulanRaw, slidesRaw, rekeningKas, iuranBulanan, iuranTarif] = await Promise.all([
      readCollectionDocs(COLLECTIONS.TRANSAKSI),
      readCollectionDocs(COLLECTIONS.ASPIRASI),
      readCollectionDocs(COLLECTIONS.WARGA),
      readCollectionDocs(COLLECTIONS.KEGIATAN),
      readCollectionDocs(COLLECTIONS.KONTAK),
      readCollectionDocs(COLLECTIONS.USULAN),
      readCollectionDocs(COLLECTIONS.SLIDES),
      getRekeningKas(),
      listIuranBulanan(),
      getIuranTarif()
    ]);

    const transaksi = sortByDateThenCreatedDesc(
      trxRaw.map((r) => mapTransaksiDoc(r, { includeInlinePhoto: false }))
    );
    const aspirasi = sortByDateThenCreatedDesc(aspRaw.map(mapAspirasiDoc));
    const warga = wargaRaw
      .map(mapWargaDoc)
      .sort((a, b) => String(a.blok || '').localeCompare(String(b.blok || '')) || String(a.id).localeCompare(String(b.id)));
    const kegiatan = kegRaw
      .map(mapKegiatanDoc)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const kontak = kontakRaw
      .sort((a, b) => (Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0)) || String(a.created_at || '').localeCompare(String(b.created_at || '')))
      .map(mapKontakDoc);
    const usulanIde = sortByDateThenCreatedDesc(usulanRaw.map(mapUsulanDoc));
    const slides = sortSlidesAsc(slidesRaw).map(mapSlideDoc);

    return { transaksi, aspirasi, warga, kegiatan, kontak, usulanIde, slides, rekeningKas, iuranBulanan, iuranTarif };
  }

  const [trxRes, aspRes, wargaRes, kegRes, kontakRes, usulanRes, slidesRes, rekeningKas, iuranBulanan, iuranTarif] = await Promise.all([
    db.query('SELECT * FROM transaksi_kas ORDER BY tanggal DESC, created_at DESC'),
    db.query('SELECT * FROM aspirasi_warga ORDER BY tanggal DESC, created_at DESC'),
    db.query('SELECT * FROM warga_havaland ORDER BY blok ASC, id ASC'),
    db.query('SELECT * FROM kegiatan_rutin ORDER BY created_at DESC'),
    db.query('SELECT * FROM kontak_darurat ORDER BY sort_order ASC, created_at ASC'),
    db.query('SELECT * FROM usulan_ide ORDER BY tanggal DESC, created_at DESC'),
    db.query('SELECT * FROM slides_beranda ORDER BY order_index ASC, created_at DESC'),
    getRekeningKas(),
    listIuranBulanan(),
    getIuranTarif()
  ]);

  return {
    transaksi: trxRes.rows.map((r) => mapTransaksiDoc(r, { includeInlinePhoto: false })),
    aspirasi: aspRes.rows.map(mapAspirasiDoc),
    warga: wargaRes.rows.map(mapWargaDoc),
    kegiatan: kegRes.rows.map(mapKegiatanDoc),
    kontak: kontakRes.rows.map(mapKontakDoc),
    usulanIde: usulanRes.rows.map(mapUsulanDoc),
    slides: slidesRes.rows.map(mapSlideDoc),
    rekeningKas,
    iuranBulanan,
    iuranTarif
  };
}

// ==========================================
// TRANSAKSI KAS (LAZY PHOTO SUPPORT + STORAGE)
// ==========================================
async function listTransaksi({ includePhotos = true } = {}) {
  if (getProvider() === 'firebase') {
    const raw = await readCollectionDocs(COLLECTIONS.TRANSAKSI);
    return sortByDateThenCreatedDesc(raw.map((r) => mapTransaksiDoc(r, { includeInlinePhoto: includePhotos })));
  }
  const result = await db.query('SELECT * FROM transaksi_kas ORDER BY tanggal DESC, created_at DESC');
  return result.rows.map((r) => mapTransaksiDoc(r, { includeInlinePhoto: includePhotos }));
}

async function getTransaksiById(id) {
  if (!id) return null;
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const snap = await firestore.collection(COLLECTIONS.TRANSAKSI).doc(id).get();
    if (!snap.exists) return null;
    return mapTransaksiDoc({ id: snap.id, ...snap.data() }, { includeInlinePhoto: true });
  }
  const res = await db.query('SELECT * FROM transaksi_kas WHERE id = $1 LIMIT 1', [id]);
  if (res.rowCount === 0) return null;
  return mapTransaksiDoc(res.rows[0], { includeInlinePhoto: true });
}

async function createTransaksi(input, actor) {
  const safeTanggal = toISODate(input.tanggal) || new Date().toISOString().slice(0, 10);
  const generatedId = input.id || `TRX-${safeTanggal.replace(/-/g, '').slice(0, 6)}-${Date.now().toString().slice(-4)}`;
  const normalizedBukti = input.bukti === undefined ? '-' : (String(input.bukti || '').trim() || '-');
  const rawFoto = input.buktiFoto ? String(input.buktiFoto).trim() : '';

  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const storedFoto = rawFoto
      ? await resolveImageForFirestore(rawFoto, `kwitansi/${generatedId}-${Date.now()}`)
      : '';
    const nowIso = new Date().toISOString();
    const docData = {
      id: generatedId,
      tanggal: safeTanggal,
      jenis: input.jenis || 'masuk',
      kategori: input.kategori || 'Iuran Warga',
      uraian: input.uraian,
      nominal: parseInt(input.nominalNum ?? input.nominal, 10) || 0,
      metode: input.metode || 'Transfer Mandiri',
      pj: input.pj || actor,
      bukti: normalizedBukti,
      bukti_foto: storedFoto,
      status: 'Verified',
      catatan: input.catatan || '',
      is_backdate: Boolean(input.isBackdate),
      recorded_date: input.recordedDate || new Date().toISOString().slice(0, 10),
      backdate_note: input.backdateNote || '',
      created_by: input.createdBy || actor,
      updated_by: '',
      created_at: nowIso,
      updated_at: nowIso
    };
    await firestore.collection(COLLECTIONS.TRANSAKSI).doc(generatedId).set(docData);
    const version = await bumpDataVersion();
    return { version, data: mapTransaksiDoc(docData, { includeInlinePhoto: true }) };
  }

  const result = await db.query(
    `INSERT INTO transaksi_kas
      (id, tanggal, jenis, kategori, uraian, nominal, metode, pj, bukti, bukti_foto, status, catatan, is_backdate, recorded_date, backdate_note, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'Verified', $11, $12, $13, $14, $15)
     RETURNING *;`,
    [
      generatedId,
      safeTanggal,
      input.jenis || 'masuk',
      input.kategori || 'Iuran Warga',
      input.uraian,
      input.nominalNum,
      input.metode || 'Transfer Mandiri',
      input.pj || actor,
      normalizedBukti,
      rawFoto || null,
      input.catatan || '',
      Boolean(input.isBackdate),
      input.recordedDate || new Date().toISOString().slice(0, 10),
      input.backdateNote || '',
      input.createdBy || actor
    ]
  );
  const version = await bumpDataVersion();
  return { version, data: mapTransaksiDoc(result.rows[0], { includeInlinePhoto: true }) };
}

async function updateTransaksi(input, actor) {
  const safeTanggal = toISODate(input.tanggal) || new Date().toISOString().slice(0, 10);
  const normalizedBukti = input.bukti === undefined ? undefined : (String(input.bukti || '').trim() || '-');
  const normalizedBuktiFoto = input.buktiFoto === undefined ? undefined : (input.buktiFoto ? String(input.buktiFoto).trim() : '');

  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const ref = firestore.collection(COLLECTIONS.TRANSAKSI).doc(input.id);
    const snap = await ref.get();
    if (!snap.exists) return null;

    const existing = snap.data();
    let nextFoto = existing.bukti_foto || '';
    if (normalizedBuktiFoto !== undefined) {
      if (!normalizedBuktiFoto) {
        if (nextFoto) await firebase.deleteStorageObjectByUrl(nextFoto);
        nextFoto = '';
      } else if (normalizedBuktiFoto.startsWith('data:image/')) {
        const uploaded = await resolveImageForFirestore(normalizedBuktiFoto, `kwitansi/${input.id}-${Date.now()}`);
        if (nextFoto && nextFoto !== uploaded) await firebase.deleteStorageObjectByUrl(nextFoto);
        nextFoto = uploaded;
      } else {
        nextFoto = normalizedBuktiFoto;
      }
    }

    const updated = {
      ...existing,
      id: input.id,
      tanggal: safeTanggal,
      jenis: input.jenis || 'masuk',
      kategori: input.kategori || 'Iuran Warga',
      uraian: input.uraian,
      nominal: parseInt(input.nominalNum ?? input.nominal, 10) || 0,
      metode: input.metode || 'Transfer Mandiri',
      pj: input.pj || actor,
      catatan: input.catatan || '',
      is_backdate: Boolean(input.isBackdate),
      recorded_date: input.recordedDate || existing.recorded_date || '',
      backdate_note: input.backdateNote || '',
      updated_by: actor,
      bukti: normalizedBukti === undefined ? (existing.bukti || '-') : normalizedBukti,
      bukti_foto: nextFoto,
      updated_at: new Date().toISOString()
    };
    await ref.set(updated);
    const version = await bumpDataVersion();
    return { version, data: mapTransaksiDoc(updated, { includeInlinePhoto: true }) };
  }

  const result = await db.query(
    `UPDATE transaksi_kas
     SET tanggal = $2, jenis = $3, kategori = $4, uraian = $5, nominal = $6,
         metode = $7, pj = $8, catatan = $9, is_backdate = $10,
         recorded_date = COALESCE($11, recorded_date), backdate_note = $12,
         updated_by = $13, bukti = COALESCE($14::text, bukti),
         bukti_foto = CASE WHEN $15::text IS NULL THEN bukti_foto ELSE NULLIF($15::text, '') END,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $1
     RETURNING *;`,
    [
      input.id,
      safeTanggal,
      input.jenis || 'masuk',
      input.kategori || 'Iuran Warga',
      input.uraian,
      input.nominalNum,
      input.metode || 'Transfer Mandiri',
      input.pj || actor,
      input.catatan || '',
      Boolean(input.isBackdate),
      input.recordedDate || null,
      input.backdateNote || '',
      actor,
      normalizedBukti === undefined ? null : normalizedBukti,
      normalizedBuktiFoto === undefined ? null : normalizedBuktiFoto
    ]
  );
  if (result.rowCount === 0) return null;
  const version = await bumpDataVersion();
  return { version, data: mapTransaksiDoc(result.rows[0], { includeInlinePhoto: true }) };
}

async function deleteTransaksi(id) {
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const ref = firestore.collection(COLLECTIONS.TRANSAKSI).doc(id);
    const snap = await ref.get();
    if (snap.exists && snap.data().bukti_foto) {
      await firebase.deleteStorageObjectByUrl(snap.data().bukti_foto);
    }
    await ref.delete();
    return bumpDataVersion();
  }
  await db.query('DELETE FROM transaksi_kas WHERE id = $1', [id]);
  return bumpDataVersion();
}

// ==========================================
// WARGA HAVALAND
// ==========================================
async function listWarga() {
  if (getProvider() === 'firebase') {
    const raw = await readCollectionDocs(COLLECTIONS.WARGA);
    return raw
      .map(mapWargaDoc)
      .sort((a, b) => String(a.blok || '').localeCompare(String(b.blok || '')) || String(a.id).localeCompare(String(b.id)));
  }
  const result = await db.query('SELECT * FROM warga_havaland ORDER BY blok ASC, id ASC');
  return result.rows.map(mapWargaDoc);
}

async function upsertWarga(input) {
  const cleanBlok = String(input.blok).trim().toUpperCase().slice(0, 20);
  const newId = input.id || `W-${cleanBlok.replace(/[^a-zA-Z0-9]/g, '') || Date.now().toString(36)}-${String(Date.now()).slice(-3)}`;
  const platArray = Array.isArray(input.platKendaraan) && input.platKendaraan.length > 0 ? input.platKendaraan : ['-'];
  const iuranFlag = input.iuranBulanIni !== undefined ? Boolean(input.iuranBulanIni) : true;
  const docData = {
    id: newId,
    blok: cleanBlok,
    cluster: input.cluster || `Blok ${cleanBlok.charAt(0)} (Jl. Havaland)`,
    nama_kk: String(input.namaKK).trim().slice(0, 150),
    status_hunian: input.statusHunian || 'Tetap',
    jabatan: input.jabatan || 'Warga',
    jumlah_jiwa: parseInt(input.jumlahJiwa, 10) || 1,
    kontak: input.kontak || '-',
    plat_kendaraan: platArray,
    status_iuran: input.statusIuran || 'Lunas',
    iuran_bulan_ini: iuranFlag,
    terakhir_bayar: input.terakhirBayar || 'September 2026',
    updated_at: new Date().toISOString()
  };

  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    await firestore.collection(COLLECTIONS.WARGA).doc(newId).set(docData, { merge: true });
    const version = await bumpDataVersion();
    return { version, data: mapWargaDoc(docData) };
  }

  const resInsert = await db.query(
    `INSERT INTO warga_havaland
      (id, blok, cluster, nama_kk, status_hunian, jabatan, jumlah_jiwa, kontak, plat_kendaraan, status_iuran, iuran_bulan_ini, terakhir_bayar, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,CURRENT_TIMESTAMP)
     ON CONFLICT (id) DO UPDATE SET
       blok = EXCLUDED.blok, cluster = EXCLUDED.cluster, nama_kk = EXCLUDED.nama_kk,
       status_hunian = EXCLUDED.status_hunian, jabatan = EXCLUDED.jabatan,
       jumlah_jiwa = EXCLUDED.jumlah_jiwa, kontak = EXCLUDED.kontak,
       plat_kendaraan = EXCLUDED.plat_kendaraan, status_iuran = EXCLUDED.status_iuran,
       iuran_bulan_ini = EXCLUDED.iuran_bulan_ini, terakhir_bayar = EXCLUDED.terakhir_bayar,
       updated_at = CURRENT_TIMESTAMP
     RETURNING *;`,
    [
      docData.id,
      docData.blok,
      docData.cluster,
      docData.nama_kk,
      docData.status_hunian,
      docData.jabatan,
      docData.jumlah_jiwa,
      docData.kontak,
      JSON.stringify(docData.plat_kendaraan),
      docData.status_iuran,
      docData.iuran_bulan_ini,
      docData.terakhir_bayar
    ]
  );
  const version = await bumpDataVersion();
  return { version, data: mapWargaDoc(resInsert.rows[0]) };
}

async function updateWarga(input) {
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const ref = firestore.collection(COLLECTIONS.WARGA).doc(input.id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const ex = snap.data();
    const updated = {
      ...ex,
      blok: input.blok ? String(input.blok).trim().toUpperCase() : ex.blok,
      cluster: input.cluster || ex.cluster,
      nama_kk: input.namaKK ? String(input.namaKK).trim() : ex.nama_kk,
      status_hunian: input.statusHunian || ex.status_hunian,
      jabatan: input.jabatan || ex.jabatan,
      jumlah_jiwa: input.jumlahJiwa !== undefined ? (parseInt(input.jumlahJiwa, 10) || 1) : ex.jumlah_jiwa,
      kontak: input.kontak || ex.kontak,
      plat_kendaraan: Array.isArray(input.platKendaraan) ? input.platKendaraan : ex.plat_kendaraan,
      iuran_bulan_ini: input.iuranBulanIni !== undefined ? Boolean(input.iuranBulanIni) : ex.iuran_bulan_ini,
      status_iuran: input.statusIuran || ex.status_iuran,
      terakhir_bayar: input.terakhirBayar || ex.terakhir_bayar,
      updated_at: new Date().toISOString()
    };
    await ref.set(updated);
    const version = await bumpDataVersion();
    return { version, data: mapWargaDoc(updated) };
  }

  const platJson = Array.isArray(input.platKendaraan) ? JSON.stringify(input.platKendaraan) : null;
  const result = await db.query(
    `UPDATE warga_havaland
     SET blok = COALESCE($2, blok),
         cluster = COALESCE($3, cluster),
         nama_kk = COALESCE($4, nama_kk),
         status_hunian = COALESCE($5, status_hunian),
         jabatan = COALESCE($6, jabatan),
         jumlah_jiwa = COALESCE($7, jumlah_jiwa),
         kontak = COALESCE($8, kontak),
         plat_kendaraan = COALESCE($9::jsonb, plat_kendaraan),
         iuran_bulan_ini = COALESCE($10, iuran_bulan_ini),
         status_iuran = COALESCE($11, status_iuran),
         terakhir_bayar = COALESCE($12, terakhir_bayar),
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $1
     RETURNING *;`,
    [
      input.id,
      input.blok ? String(input.blok).trim().toUpperCase() : null,
      input.cluster || null,
      input.namaKK ? String(input.namaKK).trim() : null,
      input.statusHunian || null,
      input.jabatan || null,
      input.jumlahJiwa !== undefined ? parseInt(input.jumlahJiwa, 10) : null,
      input.kontak || null,
      platJson,
      input.iuranBulanIni !== undefined ? Boolean(input.iuranBulanIni) : null,
      input.statusIuran || null,
      input.terakhirBayar || null
    ]
  );
  if (result.rowCount === 0) return null;
  const version = await bumpDataVersion();
  return { version, data: mapWargaDoc(result.rows[0]) };
}

async function deleteWarga(id) {
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    await firestore.collection(COLLECTIONS.WARGA).doc(id).delete();
    return bumpDataVersion();
  }
  await db.query('DELETE FROM warga_havaland WHERE id = $1', [id]);
  return bumpDataVersion();
}

// ==========================================
// KEGIATAN RUTIN
// ==========================================
async function listKegiatan() {
  if (getProvider() === 'firebase') {
    const raw = await readCollectionDocs(COLLECTIONS.KEGIATAN);
    return raw.map(mapKegiatanDoc).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }
  const result = await db.query('SELECT * FROM kegiatan_rutin ORDER BY created_at DESC');
  return result.rows.map(mapKegiatanDoc);
}

async function createKegiatan(input, actor) {
  const newId = input.id || `ACT-${Date.now().toString().slice(-6)}`;
  const safeKategori = VALID_KEGIATAN_KATEGORI.includes(input.kategori) ? input.kategori : 'Guyupan';
  const nowIso = new Date().toISOString();
  const docData = {
    id: newId,
    judul: input.judul.trim(),
    kategori: safeKategori,
    tipe: input.tipe || 'Agenda Khusus',
    frekuensi: input.frekuensi || input.statusBadge || 'Agenda Terjadwal',
    waktu_next: input.waktuNext || '',
    lokasi: input.lokasi || '',
    koordinator: input.koordinator || actor,
    deskripsi: input.deskripsi || '',
    status_badge: input.statusBadge || 'Agenda Terjadwal',
    created_by: input.createdBy || actor,
    created_at: nowIso,
    updated_at: nowIso
  };
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    await firestore.collection(COLLECTIONS.KEGIATAN).doc(newId).set(docData);
    const version = await bumpDataVersion();
    return { version, data: mapKegiatanDoc(docData) };
  }
  const resInsert = await db.query(
    `INSERT INTO kegiatan_rutin
      (id, judul, kategori, tipe, frekuensi, waktu_next, lokasi, koordinator, deskripsi, status_badge, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING *;`,
    [
      docData.id, docData.judul, docData.kategori, docData.tipe, docData.frekuensi,
      docData.waktu_next, docData.lokasi, docData.koordinator, docData.deskripsi,
      docData.status_badge, docData.created_by
    ]
  );
  const version = await bumpDataVersion();
  return { version, data: mapKegiatanDoc(resInsert.rows[0]) };
}

async function updateKegiatan(input, fallbackName) {
  const safeKategori = VALID_KEGIATAN_KATEGORI.includes(input.kategori) ? input.kategori : 'Guyupan';
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const ref = firestore.collection(COLLECTIONS.KEGIATAN).doc(input.id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const ex = snap.data();
    const updated = {
      ...ex,
      judul: input.judul.trim(),
      kategori: safeKategori,
      tipe: input.tipe || 'Agenda Khusus',
      waktu_next: input.waktuNext || '',
      lokasi: input.lokasi || '',
      koordinator: input.koordinator || fallbackName,
      status_badge: input.statusBadge || 'Agenda Terjadwal',
      deskripsi: input.deskripsi || '',
      updated_at: new Date().toISOString()
    };
    await ref.set(updated);
    const version = await bumpDataVersion();
    return { version, data: mapKegiatanDoc(updated) };
  }
  const resUpdate = await db.query(
    `UPDATE kegiatan_rutin
     SET judul = $2, kategori = $3, tipe = $4, waktu_next = $5,
         lokasi = $6, koordinator = $7, status_badge = $8, deskripsi = $9,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $1
     RETURNING *;`,
    [
      input.id, input.judul.trim(), safeKategori, input.tipe || 'Agenda Khusus',
      input.waktuNext || '', input.lokasi || '', input.koordinator || fallbackName,
      input.statusBadge || 'Agenda Terjadwal', input.deskripsi || ''
    ]
  );
  if (resUpdate.rowCount === 0) return null;
  const version = await bumpDataVersion();
  return { version, data: mapKegiatanDoc(resUpdate.rows[0]) };
}

async function deleteKegiatan(id) {
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    await firestore.collection(COLLECTIONS.KEGIATAN).doc(id).delete();
    return bumpDataVersion();
  }
  await db.query('DELETE FROM kegiatan_rutin WHERE id = $1', [id]);
  return bumpDataVersion();
}

// ==========================================
// ASPIRASI WARGA
// ==========================================
async function listAspirasi() {
  if (getProvider() === 'firebase') {
    const raw = await readCollectionDocs(COLLECTIONS.ASPIRASI);
    return sortByDateThenCreatedDesc(raw.map(mapAspirasiDoc));
  }
  const result = await db.query('SELECT * FROM aspirasi_warga ORDER BY tanggal DESC, created_at DESC');
  return result.rows.map(mapAspirasiDoc);
}

async function createAspirasi(input, actor) {
  const generatedId = input.id || `ASP-${Date.now().toString().slice(-5)}`;
  const nowIso = new Date().toISOString();
  const docData = {
    id: generatedId,
    pelapor: input.pelapor,
    kategori: input.kategori || 'Fasilitas Umum',
    judul: input.judul,
    tanggal: toISODate(input.tanggal) || nowIso.slice(0, 10),
    status: 'Diproses',
    tanggapan: 'Laporan telah diterima sistem dan segera diteruskan ke Seksi terkait.',
    urgensi: input.urgensi || 'Sedang',
    created_by: actor,
    created_at: nowIso,
    updated_at: nowIso
  };
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    await firestore.collection(COLLECTIONS.ASPIRASI).doc(generatedId).set(docData);
    const version = await bumpDataVersion();
    return { version, data: mapAspirasiDoc(docData) };
  }
  const result = await db.query(
    `INSERT INTO aspirasi_warga (id, pelapor, kategori, judul, tanggal, status, tanggapan, urgensi, created_by)
     VALUES ($1, $2, $3, $4, $5, 'Diproses', 'Laporan telah diterima sistem dan segera diteruskan ke Seksi terkait.', $6, $7)
     RETURNING *;`,
    [docData.id, docData.pelapor, docData.kategori, docData.judul, docData.tanggal, docData.urgensi, docData.created_by]
  );
  const version = await bumpDataVersion();
  return { version, data: mapAspirasiDoc(result.rows[0]) };
}

async function updateAspirasi(input) {
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const ref = firestore.collection(COLLECTIONS.ASPIRASI).doc(input.id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const ex = snap.data();
    const updated = {
      ...ex,
      pelapor: input.pelapor || ex.pelapor,
      kategori: input.kategori || ex.kategori,
      judul: input.judul || ex.judul,
      status: input.status || ex.status,
      urgensi: input.urgensi || ex.urgensi,
      tanggapan: input.tanggapan !== undefined && input.tanggapan !== null ? input.tanggapan : ex.tanggapan,
      updated_at: new Date().toISOString()
    };
    await ref.set(updated);
    const version = await bumpDataVersion();
    return { version, data: mapAspirasiDoc(updated) };
  }
  const result = await db.query(
    `UPDATE aspirasi_warga
     SET pelapor = COALESCE($2, pelapor),
         kategori = COALESCE($3, kategori),
         judul = COALESCE($4, judul),
         status = COALESCE($5, status),
         urgensi = COALESCE($6, urgensi),
         tanggapan = COALESCE($7, tanggapan),
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $1
     RETURNING *;`,
    [input.id, input.pelapor || null, input.kategori || null, input.judul || null, input.status || null, input.urgensi || null, input.tanggapan || null]
  );
  if (result.rowCount === 0) return null;
  const version = await bumpDataVersion();
  return { version, data: mapAspirasiDoc(result.rows[0]) };
}

async function deleteAspirasi(id) {
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    await firestore.collection(COLLECTIONS.ASPIRASI).doc(id).delete();
    return bumpDataVersion();
  }
  await db.query('DELETE FROM aspirasi_warga WHERE id = $1', [id]);
  return bumpDataVersion();
}

// ==========================================
// KONTAK DARURAT
// ==========================================
async function listKontak() {
  if (getProvider() === 'firebase') {
    const raw = await readCollectionDocs(COLLECTIONS.KONTAK);
    return raw
      .sort((a, b) => (Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0)) || String(a.created_at || '').localeCompare(String(b.created_at || '')))
      .map(mapKontakDoc);
  }
  const result = await db.query('SELECT * FROM kontak_darurat ORDER BY sort_order ASC, created_at ASC');
  return result.rows.map(mapKontakDoc);
}

async function createKontak(input) {
  const newId = input.id || `KTK-${Date.now().toString().slice(-6)}`;
  const nowIso = new Date().toISOString();
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const all = await readCollectionDocs(COLLECTIONS.KONTAK);
    const maxOrder = all.reduce((mx, item) => Math.max(mx, Number(item.sort_order || 0)), 0);
    const nextOrder = input.sort_order !== undefined ? parseInt(input.sort_order, 10) : maxOrder + 1;
    const docData = {
      id: newId,
      nama: input.nama.trim(),
      role: (input.role || 'Kontak Warga').trim(),
      nomor: input.nomor.trim(),
      wa: (input.wa || '').trim(),
      icon: input.icon || 'phone',
      sort_order: nextOrder,
      created_at: nowIso,
      updated_at: nowIso
    };
    await firestore.collection(COLLECTIONS.KONTAK).doc(newId).set(docData, { merge: true });
    const version = await bumpDataVersion();
    return { version, data: mapKontakDoc(docData) };
  }
  const maxRes = await db.query('SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order FROM kontak_darurat');
  const nextOrder = input.sort_order !== undefined ? parseInt(input.sort_order, 10) : parseInt(maxRes.rows[0].next_order, 10);
  const insertRes = await db.query(
    `INSERT INTO kontak_darurat (id, nama, role, nomor, wa, icon, sort_order)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (id) DO UPDATE SET nama = EXCLUDED.nama, role = EXCLUDED.role, nomor = EXCLUDED.nomor, wa = EXCLUDED.wa, updated_at = CURRENT_TIMESTAMP
     RETURNING *;`,
    [newId, input.nama.trim(), (input.role || 'Kontak Warga').trim(), input.nomor.trim(), (input.wa || '').trim(), input.icon || 'phone', nextOrder]
  );
  const version = await bumpDataVersion();
  return { version, data: mapKontakDoc(insertRes.rows[0]) };
}

async function updateKontak(input) {
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const ref = firestore.collection(COLLECTIONS.KONTAK).doc(input.id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const ex = snap.data();
    const updated = {
      ...ex,
      nama: input.nama.trim(),
      role: (input.role || 'Kontak Warga').trim(),
      nomor: input.nomor.trim(),
      wa: (input.wa || '').trim(),
      icon: input.icon || ex.icon || 'phone',
      updated_at: new Date().toISOString()
    };
    await ref.set(updated);
    const version = await bumpDataVersion();
    return { version, data: mapKontakDoc(updated) };
  }
  const result = await db.query(
    `UPDATE kontak_darurat
     SET nama = $2, role = $3, nomor = $4, wa = $5, icon = COALESCE($6, icon), updated_at = CURRENT_TIMESTAMP
     WHERE id = $1
     RETURNING *;`,
    [input.id, input.nama.trim(), (input.role || 'Kontak Warga').trim(), input.nomor.trim(), (input.wa || '').trim(), input.icon || null]
  );
  if (result.rowCount === 0) return null;
  const version = await bumpDataVersion();
  return { version, data: mapKontakDoc(result.rows[0]) };
}

async function deleteKontak(id) {
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    await firestore.collection(COLLECTIONS.KONTAK).doc(id).delete();
    return bumpDataVersion();
  }
  await db.query('DELETE FROM kontak_darurat WHERE id = $1', [id]);
  return bumpDataVersion();
}

// ==========================================
// USULAN IDE
// ==========================================
async function listUsulan() {
  if (getProvider() === 'firebase') {
    const raw = await readCollectionDocs(COLLECTIONS.USULAN);
    return sortByDateThenCreatedDesc(raw.map(mapUsulanDoc));
  }
  const result = await db.query('SELECT * FROM usulan_ide ORDER BY tanggal DESC, created_at DESC');
  return result.rows.map(mapUsulanDoc);
}

async function createUsulan(input, user) {
  const newId = input.id || `IDE-${Date.now().toString().slice(-5)}`;
  const nowIso = new Date().toISOString();
  const docData = {
    id: newId,
    judul: input.judul.trim(),
    kategori: input.kategori || 'Fasilitas Warga',
    deskripsi: input.deskripsi.trim(),
    pengusul: input.pengusul || user.nama,
    blok: input.blok || user.blok || 'Warga',
    tanggal: toISODate(input.tanggal) || nowIso.slice(0, 10),
    dukungan: 1,
    status: 'Dalam Diskusi',
    created_at: nowIso,
    updated_at: nowIso
  };
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    await firestore.collection(COLLECTIONS.USULAN).doc(newId).set(docData);
    const version = await bumpDataVersion();
    return { version, data: mapUsulanDoc(docData) };
  }
  const resInsert = await db.query(
    `INSERT INTO usulan_ide (id, judul, kategori, deskripsi, pengusul, blok, tanggal, dukungan, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,1,'Dalam Diskusi')
     RETURNING *;`,
    [docData.id, docData.judul, docData.kategori, docData.deskripsi, docData.pengusul, docData.blok, docData.tanggal]
  );
  const version = await bumpDataVersion();
  return { version, data: mapUsulanDoc(resInsert.rows[0]) };
}

async function updateUsulan(input, isAdmin) {
  const safeDelta = input.delta === -1 ? -1 : (input.delta === 1 ? 1 : 0);
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const ref = firestore.collection(COLLECTIONS.USULAN).doc(input.id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const ex = snap.data();
    const updated = {
      ...ex,
      dukungan: Math.max(0, (parseInt(ex.dukungan, 10) || 0) + safeDelta),
      status: isAdmin && input.status ? input.status : (ex.status || 'Dalam Diskusi'),
      updated_at: new Date().toISOString()
    };
    await ref.set(updated);
    const version = await bumpDataVersion();
    return { version, data: mapUsulanDoc(updated) };
  }
  const result = await db.query(
    `UPDATE usulan_ide
     SET dukungan = GREATEST(0, dukungan + $2),
         status = COALESCE($3, status),
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $1
     RETURNING *;`,
    [input.id, safeDelta, isAdmin ? (input.status || null) : null]
  );
  if (result.rowCount === 0) return null;
  const version = await bumpDataVersion();
  return { version, data: mapUsulanDoc(result.rows[0]) };
}

async function deleteUsulan(id) {
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    await firestore.collection(COLLECTIONS.USULAN).doc(id).delete();
    return bumpDataVersion();
  }
  await db.query('DELETE FROM usulan_ide WHERE id = $1', [id]);
  return bumpDataVersion();
}

// ==========================================
// SLIDES BERANDA
// ==========================================
async function listSlides() {
  if (getProvider() === 'firebase') {
    const raw = await readCollectionDocs(COLLECTIONS.SLIDES);
    return sortSlidesAsc(raw).map(mapSlideDoc);
  }
  const result = await db.query('SELECT * FROM slides_beranda ORDER BY order_index ASC, created_at DESC');
  return result.rows;
}

async function createSlide(input, actorName) {
  const slideId = input.id || ('slide-custom-' + Date.now());
  const safeUrl = resolveGoogleMapsPhotoUrl(input.url, slideId, input.title);
  const safeFullUrl = resolveGoogleMapsPhotoUrl(input.fullUrl || input.url, slideId, input.title);

  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const col = firestore.collection(COLLECTIONS.SLIDES);
    const existingSnap = await col.get();
    const batch = firestore.batch();
    existingSnap.docs.forEach((doc) => {
      const nextIdx = Number(doc.data().order_index || 0) + 1;
      batch.update(doc.ref, { order_index: nextIdx });
    });

    const bucketReady = await firebase.isBucketAvailable();
    const uploadedUrl = await resolveImageForFirestore(safeUrl, `slides/${slideId}`);
    let uploadedFull = '';
    if (safeFullUrl && safeFullUrl !== safeUrl) {
      uploadedFull = await resolveImageForFirestore(safeFullUrl, `slides/${slideId}-full`);
      if (!bucketReady && uploadedFull === uploadedUrl) {
        uploadedFull = '';
      }
    } else if (bucketReady) {
      uploadedFull = uploadedUrl;
    }

    const docData = {
      id: slideId,
      title: input.title,
      description: input.desc || '',
      url: uploadedUrl,
      full_url: uploadedFull,
      badge: input.badge || 'Dokumentasi Warga',
      source: input.source || 'Google Maps Resmi',
      maps_url: input.mapsUrl || DEFAULT_MAPS_URL,
      order_index: 0,
      added_by: actorName || 'Admin RT',
      created_at: new Date().toISOString()
    };
    batch.set(col.doc(slideId), docData, { merge: true });
    await batch.commit();
    const version = await bumpDataVersion();
    return { version, id: slideId, url: uploadedUrl };
  }

  await db.query('UPDATE slides_beranda SET order_index = order_index + 1');
  await db.query(
    `INSERT INTO slides_beranda (id, title, description, url, full_url, badge, source, maps_url, order_index, added_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, $9)
     ON CONFLICT (id) DO UPDATE SET
       title = EXCLUDED.title, description = EXCLUDED.description,
       url = EXCLUDED.url, full_url = EXCLUDED.full_url,
       badge = EXCLUDED.badge, source = EXCLUDED.source, order_index = 0`,
    [
      slideId,
      input.title,
      input.desc || '',
      safeUrl,
      safeFullUrl,
      input.badge || 'Dokumentasi Warga',
      input.source || 'Google Maps Resmi',
      input.mapsUrl || DEFAULT_MAPS_URL,
      actorName || 'Admin RT'
    ]
  );
  const version = await bumpDataVersion();
  return { version, id: slideId, url: safeUrl };
}

async function resetSlides(actorName) {
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const col = firestore.collection(COLLECTIONS.SLIDES);
    const snap = await col.get();
    for (const d of snap.docs) {
      if (d.data().url) await firebase.deleteStorageObjectByUrl(d.data().url);
    }
    const batch = firestore.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    for (const s of INITIAL_SLIDES_SEED) {
      batch.set(col.doc(s.id), {
        id: s.id,
        title: s.title,
        description: s.description,
        url: s.url,
        full_url: s.full_url,
        badge: s.badge,
        source: s.source,
        maps_url: DEFAULT_MAPS_URL,
        order_index: s.order_index,
        added_by: actorName || 'Sistem',
        created_at: new Date().toISOString()
      });
    }
    await batch.commit();
    return bumpDataVersion();
  }

  await db.query('DELETE FROM slides_beranda');
  for (const s of INITIAL_SLIDES_SEED) {
    await db.query(
      `INSERT INTO slides_beranda (id, title, description, url, full_url, badge, source, order_index, added_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [s.id, s.title, s.description, s.url, s.full_url, s.badge, s.source, s.order_index, actorName || 'Sistem']
    );
  }
  return bumpDataVersion();
}

async function reorderSlides(orderedIds) {
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const col = firestore.collection(COLLECTIONS.SLIDES);
    const batch = firestore.batch();
    for (let i = 0; i < orderedIds.length; i++) {
      batch.set(col.doc(orderedIds[i]), { order_index: i }, { merge: true });
    }
    await batch.commit();
    return bumpDataVersion();
  }
  for (let i = 0; i < orderedIds.length; i++) {
    await db.query('UPDATE slides_beranda SET order_index = $2 WHERE id = $1', [orderedIds[i], i]);
  }
  return bumpDataVersion();
}

async function deleteSlide(slideId) {
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const ref = firestore.collection(COLLECTIONS.SLIDES).doc(slideId);
    const snap = await ref.get();
    if (snap.exists) {
      if (snap.data().url) await firebase.deleteStorageObjectByUrl(snap.data().url);
      if (snap.data().full_url && snap.data().full_url !== snap.data().url) {
        await firebase.deleteStorageObjectByUrl(snap.data().full_url);
      }
    }
    await ref.delete();
    return bumpDataVersion();
  }
  await db.query('DELETE FROM slides_beranda WHERE id = $1', [slideId]);
  return bumpDataVersion();
}

// ==========================================
// PENGGUNA HAVALAND (AUTH & RBAC USERS)
// ==========================================
async function findUserByUsername(username) {
  const clean = String(username || '').toLowerCase().trim();
  if (!clean) return null;

  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    const snap = await firestore.collection(COLLECTIONS.USERS).get();
    const match = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .find((u) => String(u.username || '').toLowerCase().trim() === clean);
    if (!match) return null;
    return {
      id: match.id,
      username: match.username,
      password_hash: match.password_hash,
      nama: match.nama,
      role: match.role,
      blok: match.blok || '-',
      is_admin: Boolean(match.is_admin)
    };
  }

  if (getProvider() === 'postgres') {
    const res = await db.query(
      'SELECT id, username, password_hash, nama, role, blok, is_admin FROM pengguna_havaland WHERE LOWER(username) = $1 LIMIT 1',
      [clean]
    );
    return res.rows && res.rows.length > 0 ? res.rows[0] : null;
  }

  return null;
}

async function listUsers() {
  if (getProvider() === 'firebase') {
    const raw = await readCollectionDocs(COLLECTIONS.USERS);
    return raw
      .map((u) => ({
        id: u.id,
        username: u.username,
        nama: u.nama,
        role: u.role,
        blok: u.blok || '-',
        is_admin: Boolean(u.is_admin),
        created_at: normalizeCreatedAt(u.created_at),
        updated_at: normalizeCreatedAt(u.updated_at)
      }))
      .sort((a, b) => {
        if (String(a.username).toLowerCase() === 'admin') return -1;
        if (String(b.username).toLowerCase() === 'admin') return 1;
        return String(a.created_at || '').localeCompare(String(b.created_at || ''));
      });
  }

  const result = await db.query(`
    SELECT id, username, nama, role, blok, is_admin, created_at, updated_at
    FROM pengguna_havaland
    ORDER BY CASE WHEN username = 'admin' THEN 0 ELSE 1 END, created_at ASC
  `);
  return result.rows;
}

async function createUser({ cleanUsername, password, cleanNama, role, cleanBlok }) {
  const selectedRole = VALID_USER_ROLES.includes(role) ? role : 'Warga Tetap';
  const isAdmin = selectedRole === 'Administrator RT' || selectedRole === 'Admin RT';
  const passwordHash = crypto.createHash('sha256').update(password).digest('hex');
  const userId = `USR-${Date.now()}`;
  const nowIso = new Date().toISOString();

  if (getProvider() === 'firebase') {
    const existing = await findUserByUsername(cleanUsername);
    if (existing) {
      const err = new Error(`Username "${cleanUsername}" sudah digunakan oleh warga lain.`);
      err.statusCode = 409;
      throw err;
    }
    const { firestore } = firebase.initFirebase();
    const docData = {
      id: userId,
      username: cleanUsername,
      password_hash: passwordHash,
      nama: cleanNama,
      role: selectedRole,
      blok: cleanBlok,
      is_admin: isAdmin,
      created_at: nowIso,
      updated_at: nowIso
    };
    await firestore.collection(COLLECTIONS.USERS).doc(userId).set(docData);
    return {
      id: docData.id,
      username: docData.username,
      nama: docData.nama,
      role: docData.role,
      blok: docData.blok,
      is_admin: docData.is_admin,
      created_at: docData.created_at
    };
  }

  const existing = await db.query(
    'SELECT id FROM pengguna_havaland WHERE LOWER(username) = $1 LIMIT 1',
    [cleanUsername]
  );
  if (existing.rows && existing.rows.length > 0) {
    const err = new Error(`Username "${cleanUsername}" sudah digunakan oleh warga lain.`);
    err.statusCode = 409;
    throw err;
  }

  const insertResult = await db.query(
    `INSERT INTO pengguna_havaland (id, username, password_hash, nama, role, blok, is_admin)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, username, nama, role, blok, is_admin, created_at`,
    [userId, cleanUsername, passwordHash, cleanNama, selectedRole, cleanBlok, isAdmin]
  );
  return insertResult.rows[0];
}

async function deleteUser({ id, username }) {
  if (getProvider() === 'firebase') {
    const { firestore } = firebase.initFirebase();
    let targetDoc = null;
    if (id) {
      const snap = await firestore.collection(COLLECTIONS.USERS).doc(id).get();
      if (snap.exists) targetDoc = { id: snap.id, ...snap.data() };
    } else if (username) {
      targetDoc = await findUserByUsername(username);
    }
    if (!targetDoc) return { found: false };
    if (String(targetDoc.username || '').toLowerCase() === 'admin') {
      return { found: true, protectedAdmin: true };
    }
    await firestore.collection(COLLECTIONS.USERS).doc(targetDoc.id).delete();
    return { found: true, targetUser: targetDoc };
  }

  const targetQuery = id
    ? await db.query('SELECT id, username FROM pengguna_havaland WHERE id = $1', [id])
    : await db.query('SELECT id, username FROM pengguna_havaland WHERE LOWER(username) = $1', [String(username).toLowerCase()]);

  if (!targetQuery.rows || targetQuery.rows.length === 0) return { found: false };
  const targetUser = targetQuery.rows[0];
  if (targetUser.username.toLowerCase() === 'admin') {
    return { found: true, protectedAdmin: true };
  }
  await db.query('DELETE FROM pengguna_havaland WHERE id = $1', [targetUser.id]);
  return { found: true, targetUser };
}

module.exports = {
  COLLECTIONS,
  getProvider,
  getSourceLabel,
  get isConfigured() {
    return getProvider() !== 'local';
  },
  ensureReady,
  getDataVersion,
  bumpDataVersion,
  getRekeningKas,
  updateRekeningKas,
  getIuranTarif,
  updateIuranTarif,
  listIuranBulanan,
  toggleIuranStatus,
  validasiIuranDariBukuKas,
  getAllData,
  listTransaksi,
  getTransaksiById,
  createTransaksi,
  updateTransaksi,
  deleteTransaksi,
  listWarga,
  upsertWarga,
  updateWarga,
  deleteWarga,
  listKegiatan,
  createKegiatan,
  updateKegiatan,
  deleteKegiatan,
  listAspirasi,
  createAspirasi,
  updateAspirasi,
  deleteAspirasi,
  listKontak,
  createKontak,
  updateKontak,
  deleteKontak,
  listUsulan,
  createUsulan,
  updateUsulan,
  deleteUsulan,
  listSlides,
  createSlide,
  resetSlides,
  reorderSlides,
  deleteSlide,
  findUserByUsername,
  listUsers,
  createUser,
  deleteUser
};
