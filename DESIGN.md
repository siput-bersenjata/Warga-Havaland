---
version: beta
name: Havaland Civic Model 4B + 3D Depth
description: Split-hero photo slider, deep emerald-teal header, royal cobalt cash highlights, amber ronda card, and architectural 3D scroll depth for Perumahan Havaland RT 04 / RW 08.
colors:
  header-bg: "#064E3B"
  cobalt: "#1E3A8A"
  cobalt-btn: "#1D4ED8"
  amber-bg: "#FEF3C7"
  primary: "#065F46"
  accent: "#047857"
  whatsapp: "#15803D"
  danger: "#B91C1C"
  warning: "#92400E"
  info: "#1E40AF"
  text-primary: "#0F172A"
  text-secondary: "#475569"
  bg-main: "#EBF3EF"
  bg-subtle: "#F2F7F4"
  surface: "#FFFFFF"
  border: "#D3E1DA"
typography:
  h1:
    fontFamily: Outfit
    fontSize: 1.75rem
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: -0.02em
  h2:
    fontFamily: Outfit
    fontSize: 1.35rem
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: -0.015em
  body-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 0.95rem
    fontWeight: 400
    lineHeight: 1.55
  label-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 0.8rem
    fontWeight: 600
    lineHeight: 1.35
rounded:
  sm: 6px
  md: 10px
  lg: 14px
  full: 9999px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: 10px
  button-whatsapp:
    backgroundColor: "{colors.whatsapp}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: 10px
  card-surface:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.lg}"
    padding: 20px
---

## Overview

Portal Warga Havaland RT 04 / RW 08 adalah aplikasi utilitas warga untuk memantau kas RT, mengecek status iuran bulanan, melihat jadwal ronda malam, mengakses direktori warga, dan menghubungi layanan darurat 24 jam.

Dial: ENERGY 1 / RHYTHM 2 / MOTION 1

Arah visualnya mengutamakan keterbacaan lintas usia, susunan langsung ke inti tugas warga, serta kebersihan antarmuka tanpa emoji atau hiasan berlebihan.

## Colors

Palet dibatasi pada latar netral terang sebagai standar bawaan (dengan mode gelap yang berfungsi penuh), satu warna primer emerald tua, satu warna status bahaya untuk pengeluaran/peringatan, dan teks slate berkontras tinggi.

- **Primary (#065F46):** Emerald tua untuk tombol aksi utama, penanda tab aktif, dan sorotan saldo kas (kontras 7.68:1 dengan teks putih).
- **Accent (#047857):** Emerald teruji AA untuk angka pemasukan dan status lunas di atas latar putih (kontras 5.48:1).
- **WhatsApp Action (#15803D):** Hijau solid yang memenuhi kontras AA dengan teks putih (5.02:1) untuk tombol konfirmasi dan pesan darurat.
- **Danger (#B91C1C):** Merah tua untuk nominal pengeluaran dan status belum lunas (kontras 6.47:1 di atas putih).
- **Neutral Text (#0F172A dan #475569):** Teks utama dan teks sekunder yang tetap terbaca jelas di atas `#FFFFFF` (17.85:1 dan 7.58:1) serta di atas `#F1F5F9` (6.92:1).
- **Surface & Canvas (#F8FAFC, #FFFFFF, #E2E8F0):** Kanvas abu-abu sangat tipis dengan kartu putih dan garis pemisah tegas agar pengguna mudah membedakan area data.

## Typography

Kombinasi `Plus Jakarta Sans` untuk seluruh antarmuka bacaan dan `Outfit` untuk judul halaman serta angka kas utama.

- **Headlines:** Outfit Bold dengan tracking rapat dan tinggi baris 1.2 agar judul langsung terbaca tanpa memakan ruang vertikal.
- **Body & Controls:** Plus Jakarta Sans dengan ukuran dasar 16px (mendukung skala aksesibilitas hingga 125% bagi warga senior).
- **Tabular Numbers:** Seluruh angka Rupiah, persentase iuran, kode transaksi, dan tanggal wajib memakai `font-variant-numeric: tabular-nums` agar kolom angka sejajar lurus.

## Layout

Struktur navigasi disederhanakan menjadi 5 tab utama yang identik antara header desktop dan navigasi bawah mobile: `Beranda`, `Keuangan`, `Agenda`, `Warga`, dan `Darurat`.

- **Beranda (Task-First):** Dimulai dari bilah aksi cepat ringkas (judul portal, info iuran per KK, tombol utama `Cek Iuran Rumah Saya`, dan `Lapor Masalah`), dilanjutkan panel ringkasan kas dan jadwal ronda malam ini, 3 transaksi terakhir, usulan warga, serta galeri kawasan di bagian bawah.
- **Keuangan Terpadu:** Menggabungkan `Kas Warga` dan `Buku Kas` dalam satu tab melalui dua sub-tab (`Ringkasan & Grafik` dan `Buku Kas`), ditambah kartu rekening resmi RT yang konsisten di seluruh halaman.
- **Daftar Warga Ringkas:** Menampilkan direktori 25 KK sebagai baris daftar/tabel ringkas agar mudah dipindai tanpa ruang kosong di dalam kartu.

## Elevation & Depth

Hierarki permukaan mengandalkan perbedaan nada latar (`#F8FAFC` vs `#FFFFFF`) dan border `1px solid #E2E8F0`. Bayangan tipis (`0 1px 2px rgba(15, 23, 42, 0.05)`) hanya dipakai untuk kartu interaktif dan modal agar halaman terasa stabil.

## Shapes

Skala sudut konsisten di seluruh aplikasi:

- **Small (`6px`):** Badge status, input kecil, dan tombol aksi baris.
- **Medium (`10px`):** Tombol utama, input form, dan kotak sub-info.
- **Large (`14px`):** Kartu panel dan dialog modal.
- **Full (`9999px`):** Hanya untuk filter pill dan indikator halaman.

## Components

- **Navigation:** Maksimal 5 item di desktop dan mobile; tombol akun di kanan tidak boleh terpotong di lebar 1024px ke atas.
- **Filter Bar:** Satu baris kontrol tanpa duplikasi antara tombol pill dan dropdown untuk filter periode yang sama.
- **Interactive Controls:** Setiap item yang bisa diklik wajib menggunakan elemen `<button>` atau `<a>` (atau memiliki peran aksesibilitas keyboard penuh dengan `focus-visible`).
- **States:** Tampilan kosong, memuat, dan galat harus menjelaskan kondisi dan langkah berikutnya secara singkat.

## Do's and Don'ts

- **Do:** Gunakan label teks yang lugas (`Lokasi:`, `Koordinator:`, `Frekuensi:`) dan ikon SVG garis seragam hanya pada tombol aksi serta navigasi.
- **Do:** Gunakan satu sumber data rekening kas (`HavalandData.profile.rekeningKas`) di tab Keuangan dan modal Cek Iuran.
- **Don't:** Jangan gunakan emoji atau emotikon di heading, dropdown, badge, tabel, atau tombol.
- **Don't:** Jangan gunakan animasi berdenyut terus-menerus (`pulse`), glow dekoratif, atau `transition: all`.
- **Don't:** Jangan tampilkan eyebrow pill dekoratif di atas judul utama.
