/**
 * Utilities & Helper Functions for Havaland Community Portal
 */

const HavalandUtils = {
  // Format angka ke format mata uang Rupiah
  formatRupiah(amount) {
    if (isNaN(amount)) return "Rp 0";
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(amount);
  },

  // Format nilai input nominal menjadi "Rp 150.000" dengan titik pemisah ribuan
  formatRupiahInputVal(val) {
    const digits = String(val ?? "").replace(/[^0-9]/g, "");
    if (!digits) return "";
    const num = parseInt(digits, 10);
    if (isNaN(num)) return "";
    return "Rp " + num.toLocaleString("id-ID");
  },

  // Parse input "Rp 150.000" kembali menjadi integer 150000
  parseRupiahInput(val) {
    const digits = String(val ?? "").replace(/[^0-9]/g, "");
    if (!digits) return 0;
    const num = parseInt(digits, 10);
    return isNaN(num) ? 0 : num;
  },

  // Pasang auto-format Rupiah live pada elemen input
  bindRupiahInputs(root = document) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll(".rupiah-input").forEach((el) => {
      if (el.dataset.rupiahBound === "1") return;
      el.dataset.rupiahBound = "1";
      el.addEventListener("input", () => {
        const formatted = HavalandUtils.formatRupiahInputVal(el.value);
        if (el.value !== formatted) {
          el.value = formatted;
        }
      });
    });
  },

  // Format tanggal lengkap Bahasa Indonesia
  formatTanggal(dateStr) {
    if (!dateStr) return "-";
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return dateStr;
    const bulan = [
      "Januari", "Februari", "Maret", "April", "Mei", "Juni",
      "Juli", "Agustus", "September", "Oktober", "November", "Desember"
    ];
    return `${date.getDate()} ${bulan[date.getMonth()]} ${date.getFullYear()}`;
  },

  // Format tanggal ringkas (misal: 22 Sep 2026)
  formatTanggalSingkat(dateStr) {
    if (!dateStr) return "-";
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return dateStr;
    const bulan = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    return `${date.getDate()} ${bulan[date.getMonth()]} ${date.getFullYear()}`;
  },

  // Toast Notification System yang Elegan
  showToast(title, message, type = "success") {
    let container = document.getElementById("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      container.className = "toast-container";
      document.body.appendChild(container);
    }

    while (container.children.length >= 2) {
      container.firstElementChild.remove();
    }

    const toast = document.createElement("div");
    toast.className = `toast-item toast-${type} animate-fade-in-up`;
    
    // Icon type mapping
    let iconSvg = "";
    if (type === "success") {
      iconSvg = `<svg class="w-5 h-5 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>`;
    } else if (type === "error" || type === "danger") {
      iconSvg = `<svg class="w-5 h-5 text-rose-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>`;
    } else {
      iconSvg = `<svg class="w-5 h-5 text-teal-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>`;
    }

    toast.innerHTML = `
      <div class="toast-icon">${iconSvg}</div>
      <div class="toast-content">
        <h4 class="toast-title">${title}</h4>
        <p class="toast-message">${message}</p>
      </div>
      <button type="button" class="toast-close" onclick="this.parentElement.remove()" aria-label="Tutup notifikasi">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
      </button>
    `;

    container.appendChild(toast);

    // Auto dismiss after 4 seconds
    setTimeout(() => {
      toast.classList.add("toast-fade-out");
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  },

  // Simpan data ke LocalStorage
  saveStorage(key, value) {
    try {
      localStorage.setItem(`havaland_${key}`, JSON.stringify(value));
    } catch (e) {
      if (Array.isArray(value) && value.some(item => item && typeof item === "object" && "buktiFoto" in item)) {
        try {
          const compact = value.map(item => {
            if (!item || typeof item !== "object" || !("buktiFoto" in item)) return item;
            const { buktiFoto, ...rest } = item;
            return { ...rest, buktiFoto: "" };
          });
          localStorage.setItem(`havaland_${key}`, JSON.stringify(compact));
          return;
        } catch (innerErr) {
          console.warn("Gagal menyimpan fallback compact ke LocalStorage:", innerErr);
        }
      }
      console.warn("Gagal menyimpan ke LocalStorage:", e);
    }
  },

  // Ambil data dari LocalStorage
  loadStorage(key, defaultValue = null) {
    try {
      const data = localStorage.getItem(`havaland_${key}`);
      return data ? JSON.parse(data) : defaultValue;
    } catch (e) {
      console.warn("Gagal membaca LocalStorage:", e);
      return defaultValue;
    }
  },

  // Hapus data dari LocalStorage
  removeStorage(key) {
    try {
      localStorage.removeItem(`havaland_${key}`);
    } catch (e) {
      console.warn("Gagal menghapus dari LocalStorage:", e);
    }
  },

  // Ekspor Transaksi Kas ke format CSV
  exportKasCSV(transaksiList) {
    if (!transaksiList || transaksiList.length === 0) {
      HavalandUtils.showToast("Peringatan", "Tidak ada data transaksi untuk diekspor", "warning");
      return;
    }

    const headers = ["ID Transaksi", "Tanggal", "Jenis", "Kategori", "Uraian", "Nominal (Rp)", "Metode", "Penanggung Jawab", "No Bukti", "Status", "Tipe Input", "Catatan Audit"];
    const rows = transaksiList.map(t => {
      const tipeInput = t.isBackdate ? "Input Backdate" : "Normal";
      const auditNote = [t.backdateNote, t.catatan].filter(Boolean).join(" | ") || "-";
      return [
        `"${t.id}"`,
        `"${t.tanggal}"`,
        `"${t.jenis === 'masuk' ? 'Pemasukan' : 'Pengeluaran'}"`,
        `"${t.kategori}"`,
        `"${t.uraian.replace(/"/g, '""')}"`,
        t.nominal,
        `"${t.metode || '-'}"`,
        `"${t.pj || '-'}"`,
        `"${t.bukti || '-'}"`,
        `"${t.status || '-'}"`,
        `"${tipeInput}"`,
        `"${auditNote.replace(/"/g, '""')}"`
      ];
    });

    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" 
      + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Laporan_Kas_Havaland_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    HavalandUtils.showToast("Berhasil", "Laporan Kas CSV berhasil diunduh!", "success");
  },

  // Format tanggal ISO (YYYY-MM-DD) secara aman tanpa pergeseran zona waktu
  formatISODateShort(dateStr) {
    if (!dateStr) return "-";
    const isoMatch = String(dateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
      const bulan = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
      const mIdx = parseInt(isoMatch[2], 10) - 1;
      const day = parseInt(isoMatch[3], 10);
      if (mIdx >= 0 && mIdx < 12 && !isNaN(day)) {
        return `${day} ${bulan[mIdx]} ${isoMatch[1]}`;
      }
    }
    return this.formatTanggalSingkat(dateStr);
  },

  // Format laporan transaksi kas sesuai periode terpilih agar siap paste ke grup WhatsApp
  formatKasWhatsAppReport(transaksiList, options = {}) {
    const cleanRp = (val) => this.formatRupiah(Number(val) || 0).replace(/\u00a0/g, " ");
    const sorted = (Array.isArray(transaksiList) ? transaksiList.slice() : []).sort((a, b) => {
      const dateCmp = String(a?.tanggal || "").localeCompare(String(b?.tanggal || ""));
      if (dateCmp !== 0) return dateCmp;
      return String(a?.id || "").localeCompare(String(b?.id || ""));
    });

    const preset = options.preset || "semua";
    const periodLabel = options.periodLabel || "Semua Waktu";
    let startDate = options.startDate || "";
    let endDate = options.endDate || "";

    let periodText = periodLabel;
    if (preset === "kustom") {
      periodText = periodLabel === "Rentang Tertentu" ? "Rentang Tanggal Tertentu" : `Rentang Tanggal (${periodLabel})`;
    } else if (startDate && endDate) {
      periodText = `${periodLabel} (${this.formatISODateShort(startDate)} - ${this.formatISODateShort(endDate)})`;
    } else if (preset === "semua" && sorted.length > 0) {
      const validDates = sorted.map((t) => String(t.tanggal || "")).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
      if (validDates.length > 0) {
        startDate = validDates[0];
        endDate = validDates[validDates.length - 1];
        periodText = `${periodLabel} (${this.formatISODateShort(startDate)} - ${this.formatISODateShort(endDate)})`;
      }
    }

    let totalMasuk = 0;
    let totalKeluar = 0;
    const masukItems = [];
    const keluarItems = [];
    for (const t of sorted) {
      const nom = Number(t?.nominal) || 0;
      if (t?.jenis === "masuk") {
        totalMasuk += nom;
        masukItems.push(t);
      } else {
        totalKeluar += nom;
        keluarItems.push(t);
      }
    }

    const filterJenis = options.filterJenis || "semua";
    const filterKategori = options.filterKategori || "semua";
    const searchQuery = String(options.searchQuery || "").trim();
    const activeFilters = [];
    if (filterJenis === "masuk") activeFilters.push("Pemasukan");
    else if (filterJenis === "keluar") activeFilters.push("Pengeluaran");
    if (filterKategori !== "semua") activeFilters.push(`Kategori: ${filterKategori}`);
    if (searchQuery) activeFilters.push(`Kata kunci: "${searchQuery}"`);

    const lines = [
      "*LAPORAN KAS WARGA HAVALAND (RT 04 / RW 08)*",
      `*Periode:* ${periodText}`
    ];
    if (activeFilters.length > 0) {
      lines.push(`*Filter Aktif:* ${activeFilters.join(" | ")}`);
    }

    lines.push("", "*Ringkasan Periode:*");
    if (filterJenis === "masuk") {
      lines.push(`- Pemasukan: ${cleanRp(totalMasuk)}`);
    } else if (filterJenis === "keluar") {
      lines.push(`- Pengeluaran: ${cleanRp(totalKeluar)}`);
    } else {
      const selisih = totalMasuk - totalKeluar;
      const selisihText = selisih > 0
        ? `+${cleanRp(selisih)}`
        : (selisih < 0 ? `-${cleanRp(Math.abs(selisih))}` : cleanRp(0));
      lines.push(`- Pemasukan: ${cleanRp(totalMasuk)}`);
      lines.push(`- Pengeluaran: ${cleanRp(totalKeluar)}`);
      lines.push(`- Selisih Periode: ${selisihText}`);
    }
    lines.push(`- Jumlah Transaksi: ${sorted.length} transaksi`);
    if (options.saldoSaatIni !== undefined && options.saldoSaatIni !== null) {
      lines.push(`- *Saldo Kas RT 04 Saat Ini:* ${cleanRp(options.saldoSaatIni)}`);
    }

    const formatLine = (t, idx) => {
      const tgl = this.formatISODateShort(t.tanggal);
      const uraian = String(t.uraian || "-").replace(/\s+/g, " ").trim();
      const sign = t.jenis === "masuk" ? "+" : "-";
      return `${idx + 1}. ${tgl} | ${uraian} | ${sign}${cleanRp(t.nominal)}`;
    };

    if (masukItems.length > 0) {
      lines.push("", `*RINCIAN PEMASUKAN (${masukItems.length}):*`);
      masukItems.forEach((t, idx) => lines.push(formatLine(t, idx)));
    }
    if (keluarItems.length > 0) {
      lines.push("", `*RINCIAN PENGELUARAN (${keluarItems.length}):*`);
      keluarItems.forEach((t, idx) => lines.push(formatLine(t, idx)));
    }

    const portalUrl = options.portalUrl || "https://warga-havaland.vercel.app/#rincian";
    lines.push("", `Detail & bukti kwitansi: ${portalUrl}`);
    return lines.join("\n");
  },

  // Salin teks ke clipboard dengan fallback textarea untuk browser mobile/lama
  async copyTextToClipboard(text) {
    if (!text) return false;
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {
        // Lanjut ke fallback execCommand
      }
    }
    if (typeof document === "undefined" || !document.body) return false;
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    ta.style.left = "-9999px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (_) {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  },

  // Cetak Dokumen / Kwitansi
  printKwitansi() {
    window.print();
  },

  // Escape HTML helper
  escapeHtml(str) {
    if (!str) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }
};

// Export to window
if (typeof window !== "undefined") {
  window.HavalandUtils = HavalandUtils;
}
