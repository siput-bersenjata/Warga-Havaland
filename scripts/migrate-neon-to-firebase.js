/**
 * Skrip Migrasi Penuh & Verifikasi Paritas: Neon PostgreSQL -> Firebase (Firestore + Cloud Storage)
 * Aman (non-destruktif): TIDAK mengubah atau menghapus data di PostgreSQL sumber.
 *
 * Pemakaian:
 *   node scripts/migrate-neon-to-firebase.js --dry-run   # Ekspor backup + simulasi tanpa menulis ke Firebase
 *   node scripts/migrate-neon-to-firebase.js             # Migrasi penuh ke Firestore & Firebase Storage + verifikasi paritas
 */
const fs = require('fs');
const path = require('path');
const db = require('../lib/db');
const firebase = require('../lib/firebase');
const { COLLECTIONS } = require('../lib/store');
const { toISODate } = require('../lib/schema');

const TABLE_TO_COLLECTION = [
  { table: 'portal_meta', collection: COLLECTIONS.META, keyField: 'key' },
  { table: 'transaksi_kas', collection: COLLECTIONS.TRANSAKSI, keyField: 'id' },
  { table: 'warga_havaland', collection: COLLECTIONS.WARGA, keyField: 'id' },
  { table: 'kegiatan_rutin', collection: COLLECTIONS.KEGIATAN, keyField: 'id' },
  { table: 'aspirasi_warga', collection: COLLECTIONS.ASPIRASI, keyField: 'id' },
  { table: 'kontak_darurat', collection: COLLECTIONS.KONTAK, keyField: 'id' },
  { table: 'usulan_ide', collection: COLLECTIONS.USULAN, keyField: 'id' },
  { table: 'slides_beranda', collection: COLLECTIONS.SLIDES, keyField: 'id' },
  { table: 'pengguna_havaland', collection: COLLECTIONS.USERS, keyField: 'id' }
];

function loadLocalEnvFiles(rootDir) {
  for (const name of ['.env.local', '.env']) {
    const filePath = path.join(rootDir, name);
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (!m || process.env[m[1]]) continue;
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (val && val !== '[SENSITIVE]') {
        process.env[m[1]] = val;
      }
    }
  }
}

function normalizeRowForFirestore(table, row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (v instanceof Date) {
      out[k] = k === 'tanggal' ? toISODate(v) : v.toISOString();
    } else if (v === undefined) {
      out[k] = null;
    } else if (typeof v === 'bigint') {
      out[k] = Number(v);
    } else {
      out[k] = v;
    }
  }
  if ('tanggal' in out && out.tanggal) {
    out.tanggal = toISODate(out.tanggal);
  }
  if (table === 'transaksi_kas' && 'nominal' in out) {
    out.nominal = parseInt(out.nominal, 10) || 0;
  }
  if (table === 'warga_havaland') {
    out.jumlah_jiwa = parseInt(out.jumlah_jiwa, 10) || 1;
    out.iuran_bulan_ini = Boolean(out.iuran_bulan_ini);
  }
  if (table === 'usulan_ide') {
    out.dukungan = parseInt(out.dukungan, 10) || 0;
  }
  if (table === 'slides_beranda') {
    out.order_index = parseInt(out.order_index, 10) || 0;
  }
  if (table === 'portal_meta' && out.val_int !== null && out.val_int !== undefined) {
    out.val_int = Number(out.val_int);
  }
  return out;
}

function summarizeTransaksi(rows) {
  let masuk = 0;
  let keluar = 0;
  for (const r of rows) {
    const nom = parseInt(r.nominal, 10) || 0;
    if (r.jenis === 'masuk') masuk += nom;
    else keluar += nom;
  }
  return { count: rows.length, masuk, keluar, saldo: masuk - keluar };
}

async function exportAllFromPostgres(pgClient = db) {
  const snapshot = {};
  for (const spec of TABLE_TO_COLLECTION) {
    const res = await pgClient.query(`SELECT * FROM ${spec.table}`);
    snapshot[spec.table] = res.rows.map((r) => normalizeRowForFirestore(spec.table, r));
  }
  return snapshot;
}

const FIRESTORE_SAFE_FIELD_CHARS = 750000;

async function prepareDocsWithStorage(snapshot, { dryRun = false } = {}) {
  const prepared = {};
  let uploadedCount = 0;
  const bucketReady = dryRun ? false : await firebase.isBucketAvailable();

  for (const spec of TABLE_TO_COLLECTION) {
    const rows = snapshot[spec.table] || [];
    const list = [];

    for (const row of rows) {
      const doc = { ...row };
      if (spec.table === 'transaksi_kas' && doc.bukti_foto && String(doc.bukti_foto).startsWith('data:image/')) {
        if (!dryRun) {
          if (bucketReady) {
            doc.bukti_foto = await firebase.uploadDataUrlImage(doc.bukti_foto, `kwitansi/${doc.id}`);
            uploadedCount++;
          } else if (String(doc.bukti_foto).length > FIRESTORE_SAFE_FIELD_CHARS) {
            throw new Error(`Transaksi ${doc.id} melebihi batas dokumen Firestore 1 MiB dan bucket Storage belum aktif.`);
          }
        }
      }
      if (spec.table === 'slides_beranda') {
        const rawUrl = String(doc.url || '');
        const rawFull = String(doc.full_url || '');
        if (rawUrl.startsWith('data:image/') && !dryRun) {
          if (bucketReady) {
            doc.url = await firebase.uploadDataUrlImage(rawUrl, `slides/${doc.id}`);
            uploadedCount++;
          } else if (rawUrl.length > FIRESTORE_SAFE_FIELD_CHARS) {
            throw new Error(`Slide ${doc.id} (url) melebihi batas dokumen Firestore 1 MiB dan bucket Storage belum aktif.`);
          }
        }
        if (rawFull.startsWith('data:image/') && !dryRun) {
          if (bucketReady) {
            if (rawFull === rawUrl) {
              doc.full_url = doc.url;
            } else {
              doc.full_url = await firebase.uploadDataUrlImage(rawFull, `slides/${doc.id}-full`);
              uploadedCount++;
            }
          } else if (rawFull === rawUrl) {
            // Avoid storing duplicate Base64 payload in a single Firestore slide doc.
            doc.full_url = '';
          } else if (rawFull.length > FIRESTORE_SAFE_FIELD_CHARS) {
            throw new Error(`Slide ${doc.id} (full_url) melebihi batas dokumen Firestore 1 MiB dan bucket Storage belum aktif.`);
          }
        }
      }
      list.push(doc);
    }
    prepared[spec.collection] = list;
  }

  return { prepared, uploadedCount, storageBucketActive: bucketReady };
}

async function writePreparedToFirestore(prepared) {
  const { firestore } = firebase.initFirebase();
  let written = 0;

  for (const spec of TABLE_TO_COLLECTION) {
    const docs = prepared[spec.collection] || [];
    for (let i = 0; i < docs.length; i += 400) {
      const chunk = docs.slice(i, i + 400);
      const batch = firestore.batch();
      for (const doc of chunk) {
        const docId = String(doc[spec.keyField]);
        batch.set(firestore.collection(spec.collection).doc(docId), doc, { merge: true });
        written++;
      }
      await batch.commit();
    }
  }
  return written;
}

async function verifyParity(sourceSnapshot) {
  const { firestore } = firebase.initFirebase();
  const errors = [];
  const report = {};

  for (const spec of TABLE_TO_COLLECTION) {
    const srcRows = sourceSnapshot[spec.table] || [];
    const dstSnap = await firestore.collection(spec.collection).get();
    const dstRows = dstSnap.docs.map((d) => ({ [spec.keyField]: d.id, ...d.data() }));

    report[spec.collection] = { sourceCount: srcRows.length, destCount: dstRows.length };
    if (srcRows.length !== dstRows.length) {
      errors.push(`Jumlah data tidak cocok di ${spec.collection}: Postgres=${srcRows.length}, Firestore=${dstRows.length}`);
    }

    const dstById = new Map(dstRows.map((d) => [String(d[spec.keyField]), d]));
    for (const src of srcRows) {
      const id = String(src[spec.keyField]);
      const dst = dstById.get(id);
      if (!dst) {
        errors.push(`Dokumen hilang di ${spec.collection}: ${id}`);
        continue;
      }
      if (spec.collection === COLLECTIONS.TRANSAKSI) {
        if (Number(src.nominal) !== Number(dst.nominal) || src.jenis !== dst.jenis || toISODate(src.tanggal) !== toISODate(dst.tanggal)) {
          errors.push(`Data transaksi ${id} tidak identik (nominal/jenis/tanggal berubah).`);
        }
        if (src.bukti_foto && !dst.bukti_foto) {
          errors.push(`Foto kwitansi transaksi ${id} hilang setelah migrasi.`);
        }
        if (dst.bukti_foto && String(dst.bukti_foto).startsWith('data:image/') && String(dst.bukti_foto).length > 750000) {
          errors.push(`Foto kwitansi ${id} belum terunggah ke Cloud Storage dan berisiko melebihi 1 MiB.`);
        }
      }
      if (spec.collection === COLLECTIONS.USERS) {
        if (src.username !== dst.username || src.password_hash !== dst.password_hash) {
          errors.push(`Akun pengguna ${id} (${src.username}) tidak cocok hash/username-nya.`);
        }
      }
      if (spec.collection === COLLECTIONS.SLIDES) {
        if (dst.url && String(dst.url).startsWith('data:image/') && String(dst.url).length > 750000) {
          errors.push(`Slide ${id} belum terunggah ke Cloud Storage dan berisiko melebihi 1 MiB.`);
        }
      }
    }

    if (spec.collection === COLLECTIONS.TRANSAKSI) {
      const srcSum = summarizeTransaksi(srcRows);
      const dstSum = summarizeTransaksi(dstRows);
      report.kasParity = { srcSum, dstSum };
      if (srcSum.saldo !== dstSum.saldo || srcSum.masuk !== dstSum.masuk || srcSum.keluar !== dstSum.keluar) {
        errors.push(`Rekonsiliasi saldo gagal: Postgres saldo=${srcSum.saldo}, Firestore saldo=${dstSum.saldo}`);
      }
    }
  }

  return { ok: errors.length === 0, errors, report };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run');
  const rootDir = path.resolve(__dirname, '..');
  loadLocalEnvFiles(rootDir);

  if (!db.isConfigured) {
    throw new Error('POSTGRES_URL atau DATABASE_URL belum ditemukan di environment untuk membaca data sumber.');
  }
  if (!dryRun && !firebase.isConfigured) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON atau FIREBASE_PROJECT_ID/CLIENT_EMAIL/PRIVATE_KEY belum diset.');
  }

  console.log('1. Mengekspor seluruh 9 tabel dari PostgreSQL secara read-only...');
  const snapshot = await exportAllFromPostgres(db);

  const backupDir = path.join(rootDir, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `neon-backup-${stamp}.json`);
  fs.writeFileSync(backupPath, JSON.stringify({ exportedAt: new Date().toISOString(), snapshot }, null, 2));
  console.log(`   Backup lengkap disimpan ke ${backupPath}`);

  const kasSum = summarizeTransaksi(snapshot.transaksi_kas);
  console.log('   Ringkasan sumber:', Object.fromEntries(TABLE_TO_COLLECTION.map((s) => [s.table, snapshot[s.table].length])));
  console.log(`   Rekonsiliasi kas sumber: masuk=${kasSum.masuk}, keluar=${kasSum.keluar}, saldo=${kasSum.saldo}`);

  const { prepared, uploadedCount } = await prepareDocsWithStorage(snapshot, { dryRun });
  if (dryRun) {
    console.log('Mode --dry-run selesai. Tidak ada data yang ditulis ke Firebase.');
    if (db.pool) await db.pool.end();
    return;
  }

  console.log(`2. Mengunggah gambar ke Firebase Storage (${uploadedCount} file) & menulis dokumen ke Firestore...`);
  const written = await writePreparedToFirestore(prepared);
  console.log(`   Berhasil menulis ${written} dokumen.`);

  console.log('3. Menjalankan verifikasi paritas 9 koleksi & rekonsiliasi saldo...');
  const parity = await verifyParity(snapshot);
  console.log('   Laporan paritas:', JSON.stringify(parity.report, null, 2));

  if (!parity.ok) {
    console.error('VERIFIKASI PARITAS GAGAL:', parity.errors);
    process.exitCode = 1;
  } else {
    console.log('MIGRASI & VERIFIKASI 100% LOLOS TANPA DATA HILANG!');
  }

  if (db.pool) await db.pool.end();
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Error migrasi:', err.message);
    process.exit(1);
  });
}

module.exports = {
  TABLE_TO_COLLECTION,
  normalizeRowForFirestore,
  summarizeTransaksi,
  exportAllFromPostgres,
  prepareDocsWithStorage,
  writePreparedToFirestore,
  verifyParity
};
