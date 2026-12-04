# Desain Fitur: Halaman Cek Iuran Bulanan (Listrik PJU & Air) Terintegrasi

## 1. Tujuan
Menyediakan halaman khusus **Cek Iuran** pada navigasi utama yang memantau status pembayaran bulanan setiap warga untuk **Listrik PJU** dan **Air** secara terpisah, terhubung langsung ke **Data Warga**, **Buku Kas**, **Beranda**, dan **WhatsApp** (copy rekap tunggakan / konfirmasi bayar).

## 2. Arsitektur Data & Persistensi (`lib/store.js`, `api/iuran.js`, `api/data.js`)
- **Koleksi / Tabel**: `iuran_bulanan` (di Firestore & PostgreSQL, atau `portal_meta` fallback bila tabel belum ada; lebih bersih pakai koleksi `iuran_bulanan` dengan document ID `${periode}_${wargaId}` misalnya `2026-12_W-D01`, plus `iuran_tarif` di `portal_meta` untuk nominal default PJU & Air yang bisa diubah pengurus!).
- **Struktur Dokumen `iuran_bulanan`**:
  - `id`: `"2026-12_W-D01"`
  - `periode`: `"2026-12"` (`YYYY-MM`)
  - `warga_id`: `"W-D01"`
  - `pju_lunas`: `boolean`
  - `pju_nominal`: `number`
  - `pju_tgl`: `string` (`YYYY-MM-DD` atau `""`)
  - `pju_trx_id`: `string` (ID transaksi di `transaksi_kas` jika tercatat otomatis)
  - `air_lunas`: `boolean`
  - `air_nominal`: `number`
  - `air_tgl`: `string` (`YYYY-MM-DD` atau `""`)
  - `air_trx_id`: `string` (ID transaksi di `transaksi_kas`)
  - `updated_by`, `updated_at`
- **Konfigurasi Tarif Default (`portal_meta` key `iuran_tarif`)**:
  - `pjuNominal` (default mis. `150000`), `airNominal` (default mis. `200000`), bisa diedit Admin/Bendahara langsung dari halaman Cek Iuran.

## 3. Keterhubungan Antar Modul (Single Source of Truth)
1. **Cek Iuran <-> Data Warga**:
   - Daftar warga pada halaman Cek Iuran selalu mengambil data aktif dari `warga_havaland` (`blok`, `namaKK`, `kontak`).
   - Warga dianggap **Lunas Penuh** pada bulan terpilih bila `pju_lunas === true && air_lunas === true`; **Sebagian** bila baru salah satu; **Belum Lunas** bila keduanya `false`.
2. **Cek Iuran <-> Buku Kas & Beranda**:
   - Saat Admin/Bendahara menandai **PJU Lunas** atau **Air Lunas** pada bulan tertentu, sistem:
     - Menyimpan status di `iuran_bulanan`.
     - Secara otomatis membuat transaksi pemasukan di `transaksi_kas` (kategori `Iuran Warga`, uraian `Iuran Listrik PJU <Periode> - Blok <Blok> (<NamaKK>)` atau `Iuran Air <Periode> - Blok <Blok> (<NamaKK>)`, nominal sesuai tarif/input) dan menyimpan `pju_trx_id` / `air_trx_id`.
     - Jika status dibatalkan (`Belum Lunas`), transaksi terkait (`pju_trx_id` / `air_trx_id`) ikut dibersihkan/dihapus agar saldo kas tetap sinkron 100%.
   - **Beranda (`Arus Kas` & `KK Lunas`)**: Kartu Arus Kas Bulan Ini & progress bar KK lunas otomatis ikut ter-update karena `transaksi_kas` & status bulan berjalan diperbarui.
3. **Cek Iuran <-> WhatsApp**:
   - **Warga**: Tombol cepat `Konfirmasi Bayar` membuka WhatsApp ke Bendahara dengan format blok, nama KK, periode, dan tagihan yang belum lunas.
   - **Pengurus**: Tombol `Copy Rekap Belum Lunas` menyalin daftar warga yang belum lunas PJU / Air pada periode terpilih siap paste ke grup WA.

## 4. Tampilan UI (`#view-iuran` di `index.html`, `js/app.js`, `css/components.css`)
- **Navigasi Utama & Bottom Nav Mobile**: Menambah item **`Cek Iuran`** tepat di sebelah `Keuangan`.
- **Header & Filter**:
  - Pemilih **Bulan / Periode** (`<input type="month">` + shortcut `Bulan Ini` / `Bulan Kemarin`).
  - Filter status: `Semua`, `Belum Lunas`, `Sebagian`, `Lunas Penuh`.
  - Pencarian nama KK / blok.
  - Tombol `Copy Rekap WA` dan (khusus Admin/Bendahara) `Atur Tarif PJU & Air`.
- **Ringkasan KPI Bulan Terpilih**:
  - Total KK Lunas Penuh, Belum Lunas PJU, Belum Lunas Air, serta Total Terkumpul PJU & Air.
- **Tabel Desktop & Kartu Mobile**:
  - Menampilkan Blok, Nama KK, status **Listrik PJU** (`Lunas` + tanggal / `Belum`), status **Air** (`Lunas` + tanggal / `Belum`), serta aksi cepat (`Tandai Lunas PJU` / `Tandai Lunas Air` untuk Admin/Bendahara, atau `Konfirmasi WA` untuk warga).

## 5. Pengujian
- Unit test `lib/store.js` untuk `iuran_bulanan` (tandai lunas PJU/Air -> cek transaksi kas terbuat; batalkan -> cek transaksi kas terhapus).
- Uji Playwright desktop & mobile (`#view-iuran`, filter `Belum Lunas`, `Copy Rekap WA`, nol horizontal overflow).
