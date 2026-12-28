/**
 * Havaland Community Portal - Main Application Logic
 * RT 04 / RW 08, Babaan, Ngenep, Kec. Karang Ploso, Kabupaten Malang, Jawa Timur 65152
 */

const HavalandApp = {
  activeTab: "beranda",
  activeFinanceSubTab: "ringkasan",
  currentTheme: "light",
  wargaViewMode: "grid",
  currentKegiatanFilter: "semua",
  filteredTransaksi: [],
  filteredWarga: [],
  selectedWargaIuran: null,
  currentBlokFilter: "semua",
  activeAutocompleteIndex: -1,
  currentMatchingWarga: [],
  currentFilterPeriode: "semua",
  filterCustomStartDate: "",
  filterCustomEndDate: "",
  currentIuranPeriode: "",
  currentIuranStatusFilter: "semua",
  isCloudConnected: false,
  cloudDataVersion: null,
  _isMutatingCloud: false,
  _pendingMutations: 0,
  _mutationSeq: 0,
  _realtimeTimer: null,

  // Inisialisasi Aplikasi
  init() {
    this.initTheme();
    this.initWargaView();
    this.loadPersistedData();
    HavalandSettings.init();
    HavalandAuth.init();
    HavalandProposals.init();
    HavalandUserManagement.init();
    HavalandSlider.init();
    this.syncRekeningInfo();
    this.renderKPIs();
    this.renderMiniChart();
    this.renderExpenseAllocations();
    this.renderBerandaHighlights();
    this.renderTransaksi();
    this.renderKegiatan("semua");
    this.renderWarga();
    this.renderKontak();
    this.renderAspirasi();
    this.populateRumahDropdown();
    this.initAutocomplete();
    this.initDateInputs();
    this.initTrxPhotoIntake();
    HavalandUtils.bindRupiahInputs(document);

    // Coba hubungkan ke Cloud Database Neon PostgreSQL & mulai sinkronisasi realtime
    this.fetchCloudData(false);
    this.startRealtimeSync();

    // Pulihkan tab & sub-tab terakhir saat refresh
    const savedSubTab = localStorage.getItem("havaland_last_finance_subtab");
    if (savedSubTab && ["ringkasan", "buku-kas"].includes(savedSubTab)) {
      this.activeFinanceSubTab = savedSubTab;
    }
    const validTabs = ["beranda", "keuangan", "iuran", "kas", "rincian", "kegiatan", "warga", "kontak"];
    const initialRoute = this.parseRouteHash(window.location.hash);
    const savedTab = localStorage.getItem("havaland_last_tab");
    const targetInitialTab = validTabs.includes(initialRoute.tab)
      ? initialRoute.tab
      : (validTabs.includes(savedTab) ? savedTab : "beranda");
    if (initialRoute.params.trx) {
      this._pendingKwitansiTrxId = initialRoute.params.trx;
      this.schedulePendingKwitansiFallback();
    }
    if (targetInitialTab !== "beranda") {
      this.navigate(targetInitialTab, false);
    }
    this.tryOpenPendingKwitansi();

    // Listener URL hash & popstate
    window.addEventListener("hashchange", () => {
      const route = this.parseRouteHash(window.location.hash);
      if (route.params.trx) {
        if (this._activeKwitansiTrxId && route.params.trx !== this._activeKwitansiTrxId) {
          this.closeModal("modal-kwitansi");
        }
        this._pendingKwitansiTrxId = route.params.trx;
        this.schedulePendingKwitansiFallback();
      }
      if (route.tab && validTabs.includes(route.tab)) {
        this.navigate(route.tab, false);
      }
      this.tryOpenPendingKwitansi();
    });

    // Keyboard ESC to close modals and lightbox
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        const lightbox = document.getElementById("modal-lightbox-slide");
        if (lightbox && lightbox.classList.contains("active") && typeof HavalandSlider !== "undefined") {
          HavalandSlider.closeLightbox();
        }
        document.querySelectorAll(".modal-overlay.active").forEach(m => m.classList.remove("active"));
        document.body.style.overflow = "";
      }
    });

    this.initialized = true;
    this.initScroll3DParallax();
    HavalandAuth.updateUI();
  },

  // Inisialisasi efek latar 3D saat scrolling (dinonaktifkan di Mode Ringan / Reduced Motion)
  initScroll3DParallax() {
    this._scroll3DRaf = null;
    this._pointerTiltX = 0;
    this._pointerTiltY = 0;

    const scheduleUpdate = () => {
      if (this._scroll3DRaf) return;
      this._scroll3DRaf = window.requestAnimationFrame(() => {
        this._scroll3DRaf = null;
        this.updateScroll3D();
      });
    };

    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });

    if (window.matchMedia && !window.matchMedia("(pointer: coarse)").matches) {
      window.addEventListener("pointermove", (e) => {
        const w = window.innerWidth || 1;
        const h = window.innerHeight || 1;
        this._pointerTiltX = ((e.clientX / w) - 0.5) * 2;
        this._pointerTiltY = ((e.clientY / h) - 0.5) * 2;
        scheduleUpdate();
      }, { passive: true });
    }

    this.updateScroll3D();
  },

  updateScroll3D() {
    const stage = document.getElementById("bg-3d-stage");
    if (!stage) return;

    const layers = stage.querySelectorAll(".bg-3d-layer");
    const reduceMotion = document.body.classList.contains("lite-mode") ||
      (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

    if (reduceMotion) {
      layers.forEach(el => {
        el.style.transform = "";
      });
      return;
    }

    const scrollY = window.scrollY || window.pageYOffset || 0;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const progress = Math.min(1, Math.max(0, scrollY / maxScroll));
    const px = this._pointerTiltX || 0;
    const py = this._pointerTiltY || 0;

    layers.forEach(el => {
      const depth = parseFloat(el.getAttribute("data-depth") || "0.2");
      const yShift = -(scrollY * depth * 0.24);
      const zShift = Math.round(scrollY * depth * 0.12);

      if (el.classList.contains("bg-3d-grid")) {
        const rx = (62 - progress * 8 - py * 1.8).toFixed(2);
        const rz = (-8 + progress * 4 + px * 1.4).toFixed(2);
        el.style.transform = `perspective(1100px) rotateX(${rx}deg) rotateZ(${rz}deg) translate3d(${(px * -10).toFixed(1)}px, ${(yShift * 0.55).toFixed(1)}px, ${(-140 + zShift * 0.4).toFixed(1)}px)`;
      } else if (el.classList.contains("bg-3d-monolith-a")) {
        const rx = (16 + progress * 10 - py * 4).toFixed(2);
        const ry = (-24 + progress * 12 + px * 5).toFixed(2);
        el.style.transform = `translate3d(${(px * 16).toFixed(1)}px, ${yShift.toFixed(1)}px, ${(-90 + zShift).toFixed(1)}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${(6 - progress * 5).toFixed(2)}deg)`;
      } else if (el.classList.contains("bg-3d-monolith-b")) {
        const rx = (-14 - progress * 9 + py * 4).toFixed(2);
        const ry = (26 - progress * 14 + px * 5).toFixed(2);
        el.style.transform = `translate3d(${(px * -14).toFixed(1)}px, ${yShift.toFixed(1)}px, ${(-60 + zShift * 1.2).toFixed(1)}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${(-8 + progress * 6).toFixed(2)}deg)`;
      } else if (el.classList.contains("bg-3d-monolith-c")) {
        const rx = (18 - progress * 8 - py * 3).toFixed(2);
        const ry = (20 + progress * 10 - px * 4).toFixed(2);
        el.style.transform = `translate3d(${(px * 12).toFixed(1)}px, ${(yShift * 0.9).toFixed(1)}px, ${(-40 + zShift * 0.9).toFixed(1)}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${(-5 + progress * 4).toFixed(2)}deg)`;
      } else {
        el.style.transform = `translate3d(${(px * -8).toFixed(1)}px, ${(yShift * 0.4).toFixed(1)}px, -200px)`;
      }
    });
  },

  // =========================================================================
  // REAL-TIME CLOUD DATABASE SYNC (NEON POSTGRESQL)
  // =========================================================================
  async syncCloudMutation(endpoint, method = "POST", body = null) {
    if (!this.isCloudConnected) return { offline: true };

    const token = (typeof HavalandAuth !== "undefined" && HavalandAuth.getToken) ? HavalandAuth.getToken() : null;
    if (!token || !token.includes(".")) {
      if (typeof HavalandAuth !== "undefined" && HavalandAuth.isLoggedIn()) {
        HavalandUtils.showToast(
          "Perlu Login Ulang",
          "Sesi lokal lama tidak memiliki token Cloud DB. Silakan masuk kembali agar perubahan tersinkron ke semua perangkat.",
          "warning"
        );
        HavalandAuth.clearSession();
        HavalandAuth.updateUI();
        HavalandAuth.openLoginModal();
      }
      return { unauthorized: true };
    }

    let targetUrl = endpoint;
    if (method === "DELETE" && body && body.id && !String(endpoint).includes("?")) {
      targetUrl = `${endpoint}?id=${encodeURIComponent(body.id)}`;
    }

    this._pendingMutations = (this._pendingMutations || 0) + 1;
    this._mutationSeq = (this._mutationSeq || 0) + 1;
    this._isMutatingCloud = true;
    try {
      const res = await fetch(targetUrl, {
        method,
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: body ? JSON.stringify(body) : undefined
      });
      const json = await res.json().catch(() => ({}));

      if (res.status === 401) {
        HavalandUtils.showToast(
          "Sesi Berakhir",
          json.error || "Silakan login ulang agar perubahan tersinkron ke database cloud.",
          "warning"
        );
        if (typeof HavalandAuth !== "undefined") {
          HavalandAuth.clearSession();
          HavalandAuth.updateUI();
          HavalandAuth.openLoginModal();
        }
        return { unauthorized: true };
      }

      if (!res.ok || json.success === false) {
        HavalandUtils.showToast("Gagal Simpan ke Database", json.error || json.message || "Perubahan gagal dikirim ke server.", "error");
        return { error: true, json };
      }

      if (json.version !== undefined && json.version !== null) {
        const nextVer = Number(json.version);
        if (this.cloudDataVersion === null || nextVer > this.cloudDataVersion) {
          this.cloudDataVersion = nextVer;
        }
      }
      return { ok: true, json };
    } catch (err) {
      HavalandUtils.showToast("Koneksi Cloud Terganggu", "Perubahan disimpan di perangkat ini dan akan disinkronkan saat online.", "warning");
      return { networkError: true };
    } finally {
      this._pendingMutations = Math.max(0, (this._pendingMutations || 1) - 1);
      this._isMutatingCloud = this._pendingMutations > 0;
    }
  },

  startRealtimeSync() {
    if (this._realtimeTimer) clearInterval(this._realtimeTimer);
    this._realtimeIntervalMs = 4000;

    this._realtimeTimer = setInterval(() => {
      if (document.visibilityState === "visible" && this._pendingMutations === 0 && !this._isMutatingCloud && this.isCloudConnected) {
        this.fetchCloudData(true);
      }
    }, this._realtimeIntervalMs);

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && this._pendingMutations === 0 && !this._isMutatingCloud) {
        this.fetchCloudData(true);
      }
    });

    window.addEventListener("focus", () => {
      if (this._pendingMutations === 0 && !this._isMutatingCloud) {
        this.fetchCloudData(true);
      }
    });
  },

  // Sinkronisasi data dari Neon PostgreSQL Cloud Database (penuh + pengecekan versi)
  async fetchCloudData(onlyIfChanged = true) {
    const seqAtStart = this._mutationSeq || 0;
    try {
      const hasVer = onlyIfChanged && this.cloudDataVersion !== null;
      const url = hasVer ? `/api/data?since=${encodeURIComponent(this.cloudDataVersion)}` : "/api/data";
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return;

      const data = await res.json();
      if (!data || !data.connected) return;

      this.isCloudConnected = true;
      if (this._pendingMutations > 0 || seqAtStart !== (this._mutationSeq || 0)) {
        return;
      }
      if (typeof HavalandSlider !== "undefined" && typeof HavalandSlider.flushUnsyncedSlides === "function") {
        HavalandSlider.flushUnsyncedSlides();
      }
      if (data.unchanged) return;

      if (data.version !== undefined) {
        const srvVer = Number(data.version);
        if (this.cloudDataVersion !== null && srvVer < this.cloudDataVersion) {
          return;
        }
        this.cloudDataVersion = srvVer;
      }

      // Hydrate all 7 domain stores straight from server (mempertahankan foto yang sudah di-lazy-load di sesi ini)
      if (Array.isArray(data.transaksi)) {
        const cachedPhotosById = new Map();
        (HavalandData.transaksi || []).forEach(prev => {
          if (prev && prev.id && prev.buktiFoto) {
            cachedPhotosById.set(prev.id, prev.buktiFoto);
          }
        });
        HavalandData.transaksi = data.transaksi.map(t => {
          const normalized = this.normalizeTransaksi(t);
          if (!normalized.buktiFoto && normalized.hasBuktiFoto && cachedPhotosById.has(normalized.id)) {
            normalized.buktiFoto = cachedPhotosById.get(normalized.id);
          }
          return normalized;
        });
        this.sortTransaksiList();
        HavalandUtils.saveStorage("custom_transaksi_v2", HavalandData.transaksi);
      }
      if (Array.isArray(data.aspirasi)) {
        HavalandData.aspirasi = data.aspirasi;
        HavalandUtils.saveStorage("custom_aspirasi_v2", HavalandData.aspirasi);
      }
      if (Array.isArray(data.warga) && data.warga.length > 0) {
        HavalandData.warga = data.warga;
        HavalandUtils.saveStorage("custom_warga_v2", HavalandData.warga);
      }
      if (Array.isArray(data.kegiatan)) {
        HavalandData.kegiatan = data.kegiatan;
        HavalandUtils.saveStorage("custom_kegiatan_v2", HavalandData.kegiatan);
      }
      if (Array.isArray(data.kontak)) {
        HavalandData.profile.kontakDarurat = data.kontak;
        HavalandUtils.saveStorage("custom_kontak_v1", HavalandData.profile.kontakDarurat);
      }
      if (Array.isArray(data.usulanIde)) {
        HavalandData.usulanIde = data.usulanIde;
        HavalandUtils.saveStorage("custom_usulan", HavalandData.usulanIde);
      }

      if (Array.isArray(data.slides) && typeof HavalandSlider !== "undefined") {
        const normalizedCloudSlides = HavalandSlider.normalizeSlideList
          ? HavalandSlider.normalizeSlideList(data.slides)
          : data.slides;
        const finalSlides = HavalandSlider.mergeWithUnsyncedSlides
          ? HavalandSlider.mergeWithUnsyncedSlides(normalizedCloudSlides, !onlyIfChanged)
          : normalizedCloudSlides;

        const slidesChanged = JSON.stringify(HavalandSlider.slides.map(s => (s.id || "") + (s.title || "") + (s.url || ""))) !==
          JSON.stringify(finalSlides.map(s => (s.id || "") + (s.title || "") + (s.url || "")));
        const modalManageActive = document.getElementById("modal-kelola-slides")?.classList.contains("active");
        const modalAddActive = document.getElementById("modal-tambah-slide")?.classList.contains("active");
        const lightboxActive = document.getElementById("modal-lightbox-slide")?.classList.contains("active");
        HavalandSlider.slides = finalSlides;
        HavalandSlider.saveSlides();
        if (slidesChanged && !modalAddActive && !lightboxActive) {
          HavalandSlider.render();
          if (modalManageActive) HavalandSlider.renderManageList();
        }
      }

      this.recalculateSummary();
      if (data.kasSummary) {
        HavalandData.kasSummary = { ...HavalandData.kasSummary, ...data.kasSummary };
      }
      if (data.rekeningKas && HavalandData.profile) {
        HavalandData.profile.rekeningKas = { ...HavalandData.profile.rekeningKas, ...data.rekeningKas };
        this.syncRekeningInfo();
      }
      if (Array.isArray(data.iuranBulanan)) {
        HavalandData.iuranBulanan = data.iuranBulanan;
      }
      if (data.iuranTarif) {
        HavalandData.iuranTarif = data.iuranTarif;
      }

      this.renderKPIs();
      this.renderMiniChart();
      this.renderExpenseAllocations();
      this.renderBerandaHighlights();
      this.filterTransaksi();
      this.renderIuranBulanan();
      this.renderKegiatan(this.currentKegiatanFilter || "semua");
      this.filterWarga();
      this.renderKontak();
      this.renderAspirasi();
      this.populateRumahDropdown();
      this.initAutocomplete();
      if (typeof HavalandProposals !== "undefined") {
        HavalandProposals.renderSlider();
      }
      this.tryOpenPendingKwitansi();
    } catch (e) {
      if (!this.isCloudConnected) {
        console.log("Berjalan dalam mode lokal / offline.");
      }
    }
  },

  // Inisialisasi Tema (Light / Dark / AMOLED Mode - Default: Terang)
  initTheme() {
    const savedTheme = localStorage.getItem("havaland_theme") || "light";
    this.setTheme(savedTheme, false);
  },

  toggleTheme() {
    // Siklus: light -> dark -> amoled -> light
    let nextTheme = "light";
    if (this.currentTheme === "light") nextTheme = "dark";
    else if (this.currentTheme === "dark") nextTheme = "amoled";
    else nextTheme = "light";

    this.setTheme(nextTheme, true);
  },

  setTheme(theme, notify = false) {
    if (!["light", "dark", "amoled"].includes(theme)) theme = "light";
    this.currentTheme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("havaland_theme", theme);

    // Update meta theme-color peramban mobile
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      if (theme === "amoled") metaThemeColor.setAttribute("content", "#000000");
      else if (theme === "dark") metaThemeColor.setAttribute("content", "#0B1120");
      else metaThemeColor.setAttribute("content", "#065F46");
    }

    // Update active button state di Modal Pengaturan
    document.querySelectorAll(".theme-mode-btn").forEach(btn => {
      const isMatch = btn.getAttribute("data-theme-mode") === theme;
      btn.classList.toggle("active", isMatch);
      btn.setAttribute("aria-pressed", isMatch ? "true" : "false");
    });

    const themeLabels = {
      light: "Mode Terang",
      dark: "Mode Gelap",
      amoled: "Mode Gelap AMOLED"
    };

    const lbl = document.getElementById("settings-theme-label");
    if (lbl) {
      lbl.textContent = themeLabels[theme] || theme;
    }

    const sunIcon = document.getElementById("theme-icon-sun");
    const moonIcon = document.getElementById("theme-icon-moon");
    if (theme === "dark" || theme === "amoled") {
      sunIcon?.classList.remove("hidden");
      moonIcon?.classList.add("hidden");
    } else {
      sunIcon?.classList.add("hidden");
      moonIcon?.classList.remove("hidden");
    }

    if (notify) {
      HavalandUtils.showToast("Tema Diubah", `${themeLabels[theme]} aktif`, "info");
    }
  },

  // Sinkronisasi single source of truth rekening kas dari data.js ke semua panel
  syncRekeningInfo() {
    const rek = HavalandData?.profile?.rekeningKas;
    if (!rek) return;

    const berandaBank = document.getElementById("beranda-rek-bank");
    const berandaNo = document.getElementById("beranda-rek-nomor");
    const kasBank = document.getElementById("kas-rek-bank");
    const kasNo = document.getElementById("kas-rek-nomor");
    const kasAn = document.getElementById("kas-rek-an");
    const kasDesc = document.getElementById("kas-rek-desc");
    const cekBank = document.getElementById("cek-rekening-bank");
    const cekNo = document.getElementById("cek-rekening-nomor");
    const cekAn = document.getElementById("cek-rekening-an");

    if (berandaBank) berandaBank.textContent = `${rek.bank}:`;
    if (berandaNo) berandaNo.textContent = rek.nomorRekening;
    if (kasBank) kasBank.textContent = rek.bank;
    if (kasNo) kasNo.textContent = rek.nomorRekening;
    if (kasAn) kasAn.textContent = `a.n. ${rek.atasNama}`;
    if (kasDesc && rek.keteranganIuran) kasDesc.textContent = rek.keteranganIuran;
    if (cekBank) cekBank.textContent = `${rek.bank}:`;
    if (cekNo) cekNo.textContent = rek.nomorRekening;
    if (cekAn) cekAn.textContent = `a.n. ${rek.atasNama}`;
  },

  // Helper tanggal lokal YYYY-MM-DD (mengikuti jam lokal WIB)
  getLocalTodayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  },

  normalizeTransaksi(t) {
    if (!t || typeof t !== "object") return t;
    const rawCatatan = String(t.catatan || "");
    const rawFoto = typeof t.buktiFoto === "string" ? t.buktiFoto.trim() : "";
    const inferredBackdate = Boolean(t.isBackdate || /backdate/i.test(rawCatatan));
    return {
      ...t,
      nominal: parseInt(t.nominal, 10) || 0,
      bukti: t.bukti || "-",
      buktiFoto: rawFoto,
      hasBuktiFoto: Boolean(t.hasBuktiFoto || rawFoto),
      isBackdate: inferredBackdate,
      backdateNote: t.backdateNote || (inferredBackdate ? rawCatatan : "")
    };
  },

  formatByteSize(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2).replace(".", ",")} MB`;
  },

  supportsWebpEncoding() {
    if (this._webpSupported !== undefined) return this._webpSupported;
    try {
      const testCanvas = document.createElement("canvas");
      testCanvas.width = 2;
      testCanvas.height = 2;
      this._webpSupported = testCanvas.toDataURL("image/webp").startsWith("data:image/webp");
    } catch (_) {
      this._webpSupported = false;
    }
    return this._webpSupported;
  },

  drawScaledHighQualityCanvas(img, targetW, targetH) {
    let curW = img.naturalWidth || img.width;
    let curH = img.naturalHeight || img.height;
    let source = img;

    // Step-down bertahap saat resolusi asli jauh lebih besar agar tulisan/angka kwitansi tetap tajam
    while (curW * 0.5 >= targetW && curH * 0.5 >= targetH) {
      const nextW = Math.max(targetW, Math.round(curW * 0.5));
      const nextH = Math.max(targetH, Math.round(curH * 0.5));
      const stepCanvas = document.createElement("canvas");
      stepCanvas.width = nextW;
      stepCanvas.height = nextH;
      const stepCtx = stepCanvas.getContext("2d");
      stepCtx.imageSmoothingEnabled = true;
      stepCtx.imageSmoothingQuality = "high";
      stepCtx.drawImage(source, 0, 0, nextW, nextH);
      source = stepCanvas;
      curW = nextW;
      curH = nextH;
    }

    const outCanvas = document.createElement("canvas");
    outCanvas.width = targetW;
    outCanvas.height = targetH;
    const ctx = outCanvas.getContext("2d");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, targetW, targetH);
    return outCanvas;
  },

  compressImageFile(
    file,
    { maxWidth = 1280, maxHeight = 1280, quality = 0.84, targetLength = 320000, maxLength = 750000, preferWebp = true } = {},
    onSuccess
  ) {
    if (!file || !file.type || !file.type.startsWith("image/")) {
      HavalandUtils.showToast("File Tidak Valid", "Harap pilih file berformat gambar (JPG, PNG, atau WebP).", "warning");
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w > maxWidth || h > maxHeight) {
          const ratio = Math.min(maxWidth / w, maxHeight / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
        }

        const useWebp = preferWebp && this.supportsWebpEncoding();
        const mimeType = useWebp ? "image/webp" : "image/jpeg";
        const formatLabel = useWebp ? "WebP" : "JPEG";

        let canvas = this.drawScaledHighQualityCanvas(img, w, h);
        const qualities = [quality, Math.min(quality, 0.76), 0.68, 0.58];
        let dataUrl = canvas.toDataURL(mimeType, qualities[0]);

        for (let i = 1; i < qualities.length && dataUrl.length > targetLength; i++) {
          const candidate = canvas.toDataURL(mimeType, qualities[i]);
          if (candidate.length < dataUrl.length) {
            dataUrl = candidate;
          }
        }

        // Jika masih terlalu besar, perkecil dimensi sedikit dengan tetap menjaga keterbacaan teks
        if (dataUrl.length > maxLength && (w > 960 || h > 960)) {
          const scale = 960 / Math.max(w, h);
          canvas = this.drawScaledHighQualityCanvas(img, Math.round(w * scale), Math.round(h * scale));
          dataUrl = canvas.toDataURL(mimeType, 0.72);
        }

        const commaIdx = dataUrl.indexOf(",");
        const compressedBytes = commaIdx >= 0 ? Math.round((dataUrl.length - commaIdx - 1) * 0.75) : dataUrl.length;
        const originalBytes = Number(file.size) || compressedBytes;
        const savedPercent = originalBytes > compressedBytes
          ? Math.round(((originalBytes - compressedBytes) / originalBytes) * 100)
          : 0;

        if (typeof onSuccess === "function") {
          onSuccess(dataUrl, {
            width: canvas.width,
            height: canvas.height,
            mimeType,
            formatLabel,
            originalBytes,
            compressedBytes,
            savedPercent
          });
        }
      };
      img.onerror = () => {
        HavalandUtils.showToast("Gagal Memuat Gambar", "File gambar tidak dapat dibaca. Silakan pilih gambar lain.", "error");
      };
      img.src = e.target.result;
    };
    reader.onerror = () => {
      HavalandUtils.showToast("Gagal Membaca File", "Terjadi kendala saat membaca file gambar dari perangkat.", "error");
    };
    reader.readAsDataURL(file);
  },

  setTrxPhotoPreview(prefix, dataUrl = "", meta = null) {
    const cleanUrl = typeof dataUrl === "string" ? dataUrl.trim() : "";
    const hiddenInput = document.getElementById(`${prefix}-trx-bukti-foto`);
    const fileInput = document.getElementById(`${prefix}-trx-bukti-foto-input`);
    const previewBox = document.getElementById(`${prefix}-trx-photo-preview-box`);
    const previewImg = document.getElementById(`${prefix}-trx-photo-preview-img`);
    const metaEl = document.getElementById(`${prefix}-trx-photo-meta`);
    const fileNameEl = document.getElementById(`${prefix}-trx-file-name`);

    if (hiddenInput) hiddenInput.value = cleanUrl;
    if (!cleanUrl && fileInput) fileInput.value = "";
    if (fileNameEl) {
      if (!cleanUrl) fileNameEl.textContent = "Belum ada file dipilih";
      else if (!meta) fileNameEl.textContent = "Foto kwitansi tersimpan";
    }
    if (previewImg) {
      if (cleanUrl) {
        previewImg.src = cleanUrl;
      } else {
        previewImg.removeAttribute("src");
      }
    }
    if (metaEl) {
      if (!cleanUrl) {
        metaEl.textContent = "";
      } else if (meta && meta.compressedBytes) {
        const savedText = meta.savedPercent > 0 ? ` • Hemat ${meta.savedPercent}%` : "";
        metaEl.innerHTML = `<div><strong>Terkompresi Otomatis (${meta.formatLabel})</strong></div><div>${this.formatByteSize(meta.originalBytes)} &rarr; ${this.formatByteSize(meta.compressedBytes)} (${meta.width}x${meta.height}${savedText})</div>`;
      } else {
        metaEl.innerHTML = `<div><strong>Foto Kwitansi Tersimpan</strong></div><div>Klik Simpan Perubahan untuk menyimpan atau Hapus Foto.</div>`;
      }
    }
    if (previewBox) previewBox.style.display = cleanUrl ? "flex" : "none";
  },

  clearTrxPhoto(prefix) {
    this.setTrxPhotoPreview(prefix, "");
  },

  handleTrxPhotoSelect(prefix, event) {
    const file = event?.target?.files?.[0];
    if (!file) return;
    this.processTrxPhotoFile(prefix, file, "file");
  },

  // Ambil file gambar pertama dari clipboard / drag & drop
  getImageFileFromEvent(event) {
    const dt = event?.clipboardData || event?.dataTransfer;
    if (!dt) return null;
    const items = dt.items ? Array.from(dt.items) : [];
    for (const item of items) {
      if (item.kind === "file" && String(item.type || "").startsWith("image/")) {
        const file = item.getAsFile();
        if (file) return file;
      }
    }
    const files = dt.files ? Array.from(dt.files) : [];
    return files.find(f => f && String(f.type || "").startsWith("image/")) || null;
  },

  eventHasImagePayload(event) {
    const dt = event?.dataTransfer || event?.clipboardData;
    if (!dt) return false;
    if (dt.types && Array.from(dt.types).includes("Files")) return true;
    return Boolean(this.getImageFileFromEvent(event));
  },

  // Proses foto kwitansi dari file, tempel clipboard, atau seret file
  processTrxPhotoFile(prefix, file, source = "file") {
    if (!file || !file.type || !file.type.startsWith("image/")) {
      HavalandUtils.showToast("File Tidak Valid", "Gunakan gambar JPG, PNG, atau WebP untuk foto kwitansi.", "warning");
      return;
    }
    const sourceLabel = source === "paste"
      ? "dari clipboard"
      : source === "drop"
        ? "hasil seret file"
        : "dari perangkat";

    const fileNameEl = document.getElementById(`${prefix}-trx-file-name`);
    if (fileNameEl) {
      fileNameEl.textContent = file.name || (source === "paste" ? "Gambar dari clipboard" : "Gambar siap diproses");
    }

    this.compressImageFile(
      file,
      { maxWidth: 1280, maxHeight: 1280, quality: 0.84, targetLength: 320000, maxLength: 750000, preferWebp: true },
      (dataUrl, meta) => {
        this.setTrxPhotoPreview(prefix, dataUrl, meta);
        const detail = meta
          ? `Gambar ${sourceLabel} dioptimalkan ${this.formatByteSize(meta.originalBytes)} -> ${this.formatByteSize(meta.compressedBytes)} (${meta.formatLabel}).`
          : `Foto kwitansi ${sourceLabel} berhasil dimuat dan dikompresi.`;
        HavalandUtils.showToast("Foto Kwitansi Siap", detail, "success");
        const previewBox = document.getElementById(`${prefix}-trx-photo-preview-box`);
        if (previewBox && previewBox.scrollIntoView) {
          previewBox.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
      }
    );
  },

  getActiveTrxPhotoPrefix() {
    if (document.getElementById("modal-edit-transaksi")?.classList.contains("active")) return "edit";
    if (document.getElementById("modal-tambah-trx")?.classList.contains("active")) return "new";
    return null;
  },

  // Dukungan tempel (Ctrl+V) & seret file untuk foto kwitansi di modal transaksi
  initTrxPhotoIntake() {
    const zones = [
      { id: "new-trx-photo-dropzone", prefix: "new" },
      { id: "edit-trx-photo-dropzone", prefix: "edit" }
    ];

    zones.forEach(({ id, prefix }) => {
      const zone = document.getElementById(id);
      if (!zone) return;
      const setActive = (active) => zone.classList.toggle("is-dragover", active);

      zone.addEventListener("dragenter", (e) => {
        if (!this.eventHasImagePayload(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setActive(true);
      });
      zone.addEventListener("dragover", (e) => {
        if (!this.eventHasImagePayload(e)) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
        setActive(true);
      });
      zone.addEventListener("dragleave", (e) => {
        e.preventDefault();
        if (!zone.contains(e.relatedTarget)) setActive(false);
      });
      zone.addEventListener("drop", (e) => {
        e.preventDefault();
        e.stopPropagation();
        setActive(false);
        const file = this.getImageFileFromEvent(e);
        if (file) this.processTrxPhotoFile(prefix, file, "drop");
      });
    });

    document.addEventListener("paste", (e) => {
      const prefix = this.getActiveTrxPhotoPrefix();
      if (!prefix) return;
      const file = this.getImageFileFromEvent(e);
      if (!file) return;

      // Jangan rebut paste teks biasa saat kursor berada di kolom teks
      const target = e.target;
      const isTextField = Boolean(target && (
        (target.tagName === "TEXTAREA") ||
        target.isContentEditable ||
        (target.tagName === "INPUT" && target.type !== "file")
      ));
      const hasTextPayload = Boolean(e.clipboardData && Array.from(e.clipboardData.types || []).includes("text/plain"));
      if (isTextField && hasTextPayload) return;

      e.preventDefault();
      this.processTrxPhotoFile(prefix, file, "paste");
    });
  },

  sortTransaksiList() {
    if (!Array.isArray(HavalandData.transaksi)) {
      HavalandData.transaksi = [];
      return;
    }
    HavalandData.transaksi.sort((a, b) => {
      const dateCmp = String(b.tanggal || "").localeCompare(String(a.tanggal || ""));
      if (dateCmp !== 0) return dateCmp;
      return String(b.createdAt || b.id || "").localeCompare(String(a.createdAt || a.id || ""));
    });
  },

  buildBackdateMeta(tanggal, explicitChecked, existingTrx = null, isEdit = false) {
    const todayISO = this.getLocalTodayISO();
    const isPastDate = Boolean(tanggal && tanggal < todayISO);
    const isBackdate = Boolean(isPastDate || explicitChecked);
    const recordedDate = (existingTrx && existingTrx.recordedDate) || todayISO;
    const tglTrxText = HavalandUtils.formatTanggalSingkat(tanggal || todayISO);
    const tglInputText = HavalandUtils.formatTanggalSingkat(todayISO);

    let backdateNote = "";
    if (isBackdate) {
      backdateNote = isEdit
        ? `Input Backdate • Diperbarui ${tglInputText} untuk transaksi tgl ${tglTrxText}`
        : `Input Backdate • Diinput ${tglInputText} untuk transaksi tgl ${tglTrxText}`;
    }

    return { todayISO, isPastDate, isBackdate, recordedDate, backdateNote };
  },

  updateBackdatePreview(prefix, fromCheckbox = false) {
    const dateInput = document.getElementById(`${prefix}-trx-tanggal`);
    const checkbox = document.getElementById(`${prefix}-trx-is-backdate`);
    const banner = document.getElementById(`${prefix}-trx-backdate-banner`);
    if (!dateInput || !checkbox || !banner) return;

    const todayISO = this.getLocalTodayISO();
    const val = dateInput.value;
    const isPastDate = Boolean(val && val < todayISO);

    if (!fromCheckbox) {
      checkbox.checked = isPastDate || (prefix === "edit" && Boolean(this._editingTrxWasBackdate) && !val);
    }

    if (isPastDate || checkbox.checked) {
      const tglLabel = val ? HavalandUtils.formatTanggalSingkat(val) : "-";
      const todayLabel = HavalandUtils.formatTanggalSingkat(todayISO);
      banner.innerHTML = isPastDate
        ? `<strong>Catatan Backdate Otomatis:</strong> Tanggal transaksi <strong>${tglLabel}</strong> lebih awal dari hari ini (${todayLabel}). Riwayat kas akan ditandai sebagai <strong>Input Backdate</strong>.`
        : `<strong>Mode Backdate Dipilih:</strong> Transaksi ini akan ditandai sebagai <strong>Input Backdate</strong> pada riwayat buku kas.`;
      banner.style.display = "block";
    } else {
      banner.style.display = "none";
      banner.innerHTML = "";
    }
  },

  ensureDatePresetCovers(tanggal) {
    if (!tanggal) return;
    const range = this.getDateRangeForPreset(this.currentFilterPeriode || "bulan-ini");
    const outOfRange =
      (range.start && tanggal < range.start) ||
      (range.end && tanggal > range.end);
    if (outOfRange) {
      this.currentFilterPeriode = "semua";
      document.querySelectorAll("#trx-date-pills .pill-btn").forEach(btn => {
        btn.classList.toggle("active", btn.getAttribute("data-preset") === "semua");
      });
      const customContainer = document.getElementById("trx-custom-date-container");
      if (customContainer) customContainer.style.display = "none";
    }
  },

  // Muat data lokal tambahan (jika ada transaksi/aspirasi/kegiatan/usulan baru di localStorage)
  loadPersistedData() {
    // Purge legacy dummy cash caches; sumber kas dikelola penuh Admin & Bendahara
    if (HavalandUtils.loadStorage("custom_transaksi_full", null) !== null) {
      HavalandUtils.removeStorage("custom_transaksi_full");
    }
    if (HavalandUtils.loadStorage("custom_transaksi", null) !== null) {
      HavalandUtils.removeStorage("custom_transaksi");
    }
    const customTrxV2 = HavalandUtils.loadStorage("custom_transaksi_v2", null);
    if (customTrxV2 && Array.isArray(customTrxV2)) {
      HavalandData.transaksi = customTrxV2.map(t => this.normalizeTransaksi(t));
      this.sortTransaksiList();
    }
    this.recalculateSummary();

    // Purge legacy dummy agenda cache; biarkan agenda diisi penuh oleh Admin RT
    if (HavalandUtils.loadStorage("custom_kegiatan", null) !== null) {
      HavalandUtils.removeStorage("custom_kegiatan");
    }
    const customKegV2 = HavalandUtils.loadStorage("custom_kegiatan_v2", null);
    if (customKegV2 && Array.isArray(customKegV2)) {
      HavalandData.kegiatan = customKegV2;
    }

    const customUsulan = HavalandUtils.loadStorage("custom_usulan", null);
    if (customUsulan !== null && Array.isArray(customUsulan)) {
      HavalandData.usulanIde = customUsulan;
    }

    const customAspV2 = HavalandUtils.loadStorage("custom_aspirasi_v2", null);
    if (customAspV2 !== null && Array.isArray(customAspV2)) {
      HavalandData.aspirasi = customAspV2;
    } else {
      const customAsp = HavalandUtils.loadStorage("custom_aspirasi", null);
      if (customAsp !== null && Array.isArray(customAsp)) {
        HavalandData.aspirasi = customAsp;
      }
    }

    const customKontak = HavalandUtils.loadStorage("custom_kontak_v1", null);
    if (customKontak !== null && Array.isArray(customKontak)) {
      HavalandData.profile.kontakDarurat = customKontak;
    }

    // Purge outdated custom_warga cache from previous version
    if (HavalandUtils.loadStorage("custom_warga", null)) {
      HavalandUtils.removeStorage("custom_warga");
    }
    const customWarga = HavalandUtils.loadStorage("custom_warga_v2", null);
    if (customWarga && Array.isArray(customWarga) && customWarga.length > 0) {
      HavalandData.warga = customWarga;
    }
  },

  recalculateSummary() {
    const list = Array.isArray(HavalandData.transaksi) ? HavalandData.transaksi : [];
    let masukTotal = 0;
    let keluarTotal = 0;
    const monthMap = {};
    const expenseCatMap = {};
    const shortMonths = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    const catColors = ["#0D9488", "#10B981", "#F59E0B", "#6366F1", "#EC4899", "#1E40AF"];

    list.forEach(t => {
      const nom = parseInt(t.nominal, 10) || 0;
      if (t.jenis === "masuk") {
        masukTotal += nom;
      } else {
        keluarTotal += nom;
        const katName = t.kategori || "Lainnya";
        expenseCatMap[katName] = (expenseCatMap[katName] || 0) + nom;
      }

      const ym = String(t.tanggal || "").slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) {
        if (!monthMap[ym]) monthMap[ym] = { ym, masuk: 0, keluar: 0 };
        if (t.jenis === "masuk") monthMap[ym].masuk += nom;
        else monthMap[ym].keluar += nom;
      }
    });

    const sortedMonths = Object.values(monthMap)
      .sort((a, b) => a.ym.localeCompare(b.ym))
      .slice(-6)
      .map(m => {
        const [yr, mo] = m.ym.split("-");
        const mLabel = shortMonths[Math.max(0, Math.min(11, parseInt(mo, 10) - 1))];
        return {
          bulan: `${mLabel} ${yr}`,
          masuk: m.masuk,
          keluar: m.keluar
        };
      });

    const expenseEntries = Object.entries(expenseCatMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([kategori, nominal], idx) => ({
        kategori,
        nominal,
        persen: keluarTotal > 0 ? Math.round((nominal / keluarTotal) * 100) : 0,
        warna: catColors[idx % catColors.length]
      }));

    HavalandData.kasSummary.pemasukanBulanIni = masukTotal;
    HavalandData.kasSummary.pengeluaranBulanIni = keluarTotal;
    HavalandData.kasSummary.saldoSaatIni = masukTotal - keluarTotal;
    HavalandData.kasSummary.chartMonthly = sortedMonths;
    HavalandData.kasSummary.kategoriPengeluaranPersen = expenseEntries;
  },

  // Switcher Sub-Tab di Halaman Keuangan
  switchFinanceTab(subTab = "ringkasan") {
    if (!["ringkasan", "buku-kas"].includes(subTab)) subTab = "ringkasan";
    this.activeFinanceSubTab = subTab;
    try { localStorage.setItem("havaland_last_finance_subtab", subTab); } catch (_) {}

    const btnRingkasan = document.getElementById("subtab-btn-ringkasan");
    const btnBukuKas = document.getElementById("subtab-btn-buku-kas");
    const panelRingkasan = document.getElementById("finance-panel-ringkasan");
    const panelBukuKas = document.getElementById("finance-panel-buku-kas");

    if (btnRingkasan) {
      btnRingkasan.classList.toggle("active", subTab === "ringkasan");
      btnRingkasan.setAttribute("aria-selected", subTab === "ringkasan" ? "true" : "false");
    }
    if (btnBukuKas) {
      btnBukuKas.classList.toggle("active", subTab === "buku-kas");
      btnBukuKas.setAttribute("aria-selected", subTab === "buku-kas" ? "true" : "false");
    }
    if (panelRingkasan) panelRingkasan.classList.toggle("active", subTab === "ringkasan");
    if (panelBukuKas) panelBukuKas.classList.toggle("active", subTab === "buku-kas");

    if (subTab === "buku-kas") {
      this.filterTransaksi();
    }
  },

  // Parse hash rute: mendukung format lama (#keuangan) dan deep link (#arus-kas?trx=TRX-...)
  parseRouteHash(rawHash = window.location.hash) {
    const clean = String(rawHash || "").replace(/^#/, "");
    const [rawTab = "", rawQuery = ""] = clean.split("?");
    const params = {};
    if (rawQuery) {
      new URLSearchParams(rawQuery).forEach((value, key) => {
        params[key] = value;
      });
    }
    const aliases = { "arus-kas": "rincian", "buku-kas": "rincian" };
    return { tab: aliases[rawTab] || rawTab, params };
  },

  // Buka kwitansi yang dituju deep link setelah data transaksi tersedia (lokal/cloud)
  tryOpenPendingKwitansi() {
    const trxId = this._pendingKwitansiTrxId;
    if (!trxId) return false;
    const trx = (HavalandData.transaksi || []).find(t => t.id === trxId);
    if (!trx) return false;
    clearTimeout(this._pendingKwitansiTimer);
    this._pendingKwitansiTrxId = null;
    this.openKwitansi(trx.id);
    return true;
  },

  schedulePendingKwitansiFallback() {
    clearTimeout(this._pendingKwitansiTimer);
    if (!this._pendingKwitansiTrxId) return;
    this._pendingKwitansiTimer = setTimeout(() => {
      if (!this._pendingKwitansiTrxId) return;
      const trxId = this._pendingKwitansiTrxId;
      this._pendingKwitansiTrxId = null;
      HavalandUtils.showToast(
        "Kwitansi Tidak Ditemukan",
        `Transaksi ${trxId} tidak tersedia atau tautan sudah tidak berlaku.`,
        "warning"
      );
    }, 10000);
  },

  // Router Navigasi Tab (6 Tab Utama + backward-compatible #kas & #rincian)
  navigate(tabName, updateHash = true) {
    if (!["beranda", "keuangan", "iuran", "kas", "rincian", "kegiatan", "warga", "kontak"].includes(tabName)) return;
    if (tabName === "iuran") {
      this.renderIuranBulanan();
    }

    const hashTarget = tabName;
    if (tabName === "kas") {
      tabName = "keuangan";
      this.switchFinanceTab("ringkasan");
    } else if (tabName === "rincian") {
      tabName = "keuangan";
      this.switchFinanceTab("buku-kas");
    } else if (tabName === "keuangan") {
      this.switchFinanceTab(this.activeFinanceSubTab || "ringkasan");
    }

    this.activeTab = tabName;
    try { localStorage.setItem("havaland_last_tab", hashTarget); } catch (_) {}
    if (updateHash) window.location.hash = hashTarget;

    // Sembunyikan semua tab & tampilkan yang aktif
    document.querySelectorAll(".tab-view").forEach(view => {
      view.classList.remove("active");
    });
    const targetView = document.getElementById(`view-${tabName}`);
    if (targetView) targetView.classList.add("active");

    // Update Desktop Nav Active
    document.querySelectorAll(".desktop-nav .nav-link").forEach(btn => {
      if (btn.getAttribute("data-nav") === tabName) btn.classList.add("active");
      else btn.classList.remove("active");
    });

    // Update Mobile Bottom Nav Active
    document.querySelectorAll(".bottom-nav .bottom-nav-item").forEach(btn => {
      if (btn.getAttribute("data-bottom-nav") === tabName) btn.classList.add("active");
      else btn.classList.remove("active");
    });

    const reduceMotion = document.body.classList.contains("lite-mode") ||
      (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  },

  // Render KPI Card Ringkasan
  renderKPIs() {
    const s = HavalandData.kasSummary;
    const elSaldo = document.getElementById("kpi-saldo");
    const elMasuk = document.getElementById("kpi-masuk");
    const elKeluar = document.getElementById("kpi-keluar");
    const elMasukPrev = document.getElementById("kpi-masuk-kemarin");
    const elKeluarPrev = document.getElementById("kpi-keluar-kemarin");
    const elLabelIni = document.getElementById("kpi-bulan-ini-label");
    const elLabelPrev = document.getElementById("kpi-bulan-kemarin-label");
    const elPartisipasi = document.getElementById("kpi-partisipasi");
    const elKKCount = document.getElementById("kpi-kk-count");

    const refDate = this.getEffectiveDate();
    const curYear = refDate.getFullYear();
    const curMonth = refDate.getMonth();
    const prevDate = new Date(curYear, curMonth - 1, 1);
    const pad2 = (n) => String(n).padStart(2, "0");
    const curYM = `${curYear}-${pad2(curMonth + 1)}`;
    const prevYM = `${prevDate.getFullYear()}-${pad2(prevDate.getMonth() + 1)}`;
    const bulanShort = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

    let curMasuk = 0;
    let curKeluar = 0;
    let prevMasuk = 0;
    let prevKeluar = 0;
    (HavalandData.transaksi || []).forEach(t => {
      const tgl = String(t.tanggal || "");
      const nom = Number(t.nominal) || 0;
      if (tgl.startsWith(curYM)) {
        if (t.jenis === "masuk") curMasuk += nom;
        else curKeluar += nom;
      } else if (tgl.startsWith(prevYM)) {
        if (t.jenis === "masuk") prevMasuk += nom;
        else prevKeluar += nom;
      }
    });

    if (elSaldo) elSaldo.textContent = HavalandUtils.formatRupiah(s.saldoSaatIni);
    if (elLabelIni) elLabelIni.textContent = `${bulanShort[curMonth]} ${curYear}`;
    if (elLabelPrev) elLabelPrev.textContent = `${bulanShort[prevDate.getMonth()]} ${prevDate.getFullYear()}`;
    if (elMasuk) elMasuk.textContent = HavalandUtils.formatRupiah(curMasuk);
    if (elKeluar) elKeluar.textContent = HavalandUtils.formatRupiah(curKeluar);
    if (elMasukPrev) elMasukPrev.textContent = HavalandUtils.formatRupiah(prevMasuk);
    if (elKeluarPrev) elKeluarPrev.textContent = HavalandUtils.formatRupiah(prevKeluar);

    const pct = ((s.wargaSudahBayar / s.totalKK) * 100).toFixed(1);
    if (elPartisipasi) elPartisipasi.textContent = `${pct}%`;
    if (elKKCount) elKKCount.textContent = `${s.wargaSudahBayar} dari ${s.totalKK} KK lunas`;
    const elPartisipasiBar = document.getElementById("kpi-partisipasi-bar");
    if (elPartisipasiBar) elPartisipasiBar.style.width = `${Math.min(100, Math.max(0, Number(pct)))}%`;
  },

  // Render Grafik Batang Mini Arus Kas (CSS Bars)
  renderMiniChart() {
    const container = document.getElementById("chart-bars-container");
    const subtitleEl = document.getElementById("chart-trend-subtitle");
    if (!container) return;

    const months = Array.isArray(HavalandData.kasSummary.chartMonthly) ? HavalandData.kasSummary.chartMonthly : [];
    if (months.length === 0) {
      if (subtitleEl) subtitleEl.textContent = "Menunggu pencatatan transaksi kas oleh Admin RT atau Bendahara";
      container.innerHTML = `<div style="width: 100%; text-align: center; padding: 2rem 1rem; color: var(--text-muted); font-size: 0.84rem;">Belum ada transaksi kas tercatat. Grafik tren bulanan akan terbentuk otomatis setelah Admin atau Bendahara mencatat transaksi.</div>`;
      return;
    }

    if (subtitleEl) {
      subtitleEl.textContent = months.length === 1
        ? `Rekap pemasukan dan pengeluaran (${months[0].bulan})`
        : `Perbandingan pemasukan dan pengeluaran (${months[0].bulan} - ${months[months.length - 1].bulan})`;
    }

    // Cari nilai tertinggi untuk skala persentase tinggi batang (maks 100%)
    let maxVal = 0;
    months.forEach(m => {
      if (m.masuk > maxVal) maxVal = m.masuk;
      if (m.keluar > maxVal) maxVal = m.keluar;
    });
    if (maxVal <= 0) maxVal = 1;

    let html = "";
    months.forEach(m => {
      const hIn = Math.round((m.masuk / maxVal) * 100);
      const hOut = Math.round((m.keluar / maxVal) * 100);
      html += `
        <div class="bar-col">
          <div class="bar-pair">
            <div class="bar-in" style="height: ${hIn}%;" data-tooltip="Masuk: ${HavalandUtils.formatRupiah(m.masuk)}"></div>
            <div class="bar-out" style="height: ${hOut}%;" data-tooltip="Keluar: ${HavalandUtils.formatRupiah(m.keluar)}"></div>
          </div>
          <span class="bar-month">${m.bulan.split(" ")[0]}</span>
        </div>
      `;
    });

    container.innerHTML = html;
  },

  // Render Proporsi Pengeluaran Kas
  renderExpenseAllocations() {
    const container = document.getElementById("expense-allocation-container");
    if (!container) return;

    const list = Array.isArray(HavalandData.kasSummary.kategoriPengeluaranPersen) ? HavalandData.kasSummary.kategoriPengeluaranPersen : [];
    if (list.length === 0) {
      container.innerHTML = `<div class="beranda-agenda-empty">Belum ada catatan pengeluaran kas.</div>`;
      return;
    }

    const ea = HavalandUtils.escapeHtml.bind(HavalandUtils);
    let html = "";
    list.forEach(item => {
      html += `
        <div class="alloc-item">
          <div class="alloc-header">
            <span style="color: var(--text-primary);">${ea(item.kategori)}</span>
            <span><strong>${item.persen}%</strong> (${HavalandUtils.formatRupiah(item.nominal)})</span>
          </div>
          <div class="alloc-bar-track">
            <div class="alloc-bar-fill" style="width: ${item.persen}%; background: ${item.warna};"></div>
          </div>
        </div>
      `;
    });

    container.innerHTML = html;
  },

  // Render Sorotan Agenda Guyupan secara dinamis (Beranda & Tab Agenda)
  renderGuyupanHighlight() {
    const agendaList = Array.isArray(HavalandData.kegiatan) ? HavalandData.kegiatan : [];
    const featured = agendaList.find(k => (k.kategori || "").toLowerCase() === "guyupan") || agendaList[0] || null;
    const isAdmin = typeof HavalandAuth !== "undefined" && HavalandAuth.isAdmin();
    const er = HavalandUtils.escapeHtml.bind(HavalandUtils);

    const badgeBeranda = document.getElementById("beranda-guyupan-badge");
    const boxBeranda = document.getElementById("beranda-guyupan-isi");

    const badgeAgenda = document.getElementById("agenda-highlight-badge");
    const countdownAgenda = document.getElementById("agenda-highlight-countdown");
    const titleAgenda = document.getElementById("agenda-highlight-title");
    const descAgenda = document.getElementById("agenda-highlight-desc");

    if (!featured) {
      if (badgeBeranda) badgeBeranda.textContent = "Menunggu Admin";
      if (boxBeranda) {
        boxBeranda.innerHTML = `
          <div class="guyupan-today-title">Belum Ada Agenda Guyupan</div>
          <div class="guyupan-today-sub">Jadwal kebersamaan dan kegiatan warga belum ditambahkan.</div>
          <div class="guyupan-today-meta">Pengisian dan pembaruan agenda dilakukan oleh Admin RT.</div>
          ${isAdmin ? `
            <div class="guyupan-panel-actions">
              <button type="button" class="btn btn-primary btn-sm" onclick="HavalandApp.openTambahKegiatanModal()">
                Tambah Agenda
              </button>
            </div>
          ` : ""}
        `;
      }

      if (badgeAgenda) badgeAgenda.textContent = "Agenda Guyupan";
      if (countdownAgenda) countdownAgenda.textContent = "Belum Terjadwal";
      if (titleAgenda) titleAgenda.textContent = "Belum Ada Agenda Guyupan";
      if (descAgenda) descAgenda.textContent = "Belum ada jadwal guyupan atau kegiatan warga. Pengisian agenda dilakukan oleh Admin RT.";
      return;
    }

    if (badgeBeranda) badgeBeranda.textContent = featured.kategori || "Guyupan";
    if (boxBeranda) {
      boxBeranda.innerHTML = `
        <div class="guyupan-today-title">${er(featured.judul)}</div>
        <div class="guyupan-today-sub">${er(featured.waktuNext || featured.frekuensi || "Jadwal Terbuka")}</div>
        <div class="guyupan-today-meta">${er(featured.lokasi || "Lingkungan Havaland")}${featured.koordinator ? ` • Koor: ${er(featured.koordinator)}` : ''}</div>
      `;
    }

    if (badgeAgenda) badgeAgenda.textContent = featured.kategori === "Guyupan" ? "Agenda Guyupan" : (featured.kategori || "Agenda Warga");
    if (countdownAgenda) countdownAgenda.textContent = featured.waktuNext || featured.frekuensi || "Terjadwal";
    if (titleAgenda) titleAgenda.textContent = featured.judul;
    if (descAgenda) descAgenda.textContent = featured.deskripsi || `Bertempat di ${featured.lokasi || "Lingkungan Havaland"}.`;
  },

  // Render Beranda Previews (Agenda Terdekat & 3 Transaksi Terbaru)
  renderBerandaHighlights() {
    this.renderGuyupanHighlight();

    // 2 Agenda terdekat (kompak untuk kolom Agenda & Kontak Cepat Model 4B)
    const agendaContainer = document.getElementById("beranda-agenda-preview");
    if (agendaContainer) {
      const topKegiatan = (HavalandData.kegiatan || []).slice(0, 2);
      if (topKegiatan.length === 0) {
        agendaContainer.innerHTML = `
          <div class="beranda-agenda-empty">
            Belum ada agenda terjadwal. Menunggu pengisian agenda dari Admin RT.
          </div>
        `;
      } else {
        const ea = HavalandUtils.escapeHtml.bind(HavalandUtils);
        let html = "";
        topKegiatan.forEach(k => {
          const shortTag = (k.kategori || "AGENDA").slice(0, 7).toUpperCase();
          const tipeTag = k.tipe === "Rutin" ? "RUTIN" : "AGENDA";
          html += `
            <div style="display: flex; align-items: flex-start; gap: 0.65rem; padding: 0.55rem 0.7rem; background: var(--bg-subtle); border: 1px solid var(--surface-border-subtle); border-radius: var(--radius-md);">
              <div style="min-width: 54px; padding: 0.3rem 0.35rem; border-radius: var(--radius-sm); background: var(--surface); border: 1px solid var(--surface-border); text-align: center; flex-shrink: 0;">
                <div style="font-size: 0.58rem; font-weight: 800; color: var(--primary); text-transform: uppercase;">${ea(tipeTag)}</div>
                <div style="font-size: 0.64rem; font-weight: 700; color: var(--text-primary);">${ea(shortTag)}</div>
              </div>
              <div style="min-width: 0; flex: 1;">
                <div style="font-size: 0.84rem; font-weight: 700; color: var(--text-primary); line-height: 1.25;">${ea(k.judul)}</div>
                <div style="font-size: 0.74rem; color: var(--text-muted); margin-top: 2px;">${ea(k.waktuNext || "-")} • ${ea(k.lokasi || "-")}</div>
              </div>
            </div>
          `;
        });
        agendaContainer.innerHTML = html;
      }
    }

    // Sinkronisasi kontak Pos Satpam di Beranda
    const satpam = (HavalandData?.profile?.kontakDarurat || []).find(c =>
      (c.nama || "").toLowerCase().includes("satpam") || (c.role || "").toLowerCase().includes("keamanan")
    ) || HavalandData?.profile?.kontakDarurat?.[0];
    if (satpam) {
      const sNama = document.getElementById("beranda-satpam-nama");
      const sNomor = document.getElementById("beranda-satpam-nomor");
      const sWa = document.getElementById("beranda-satpam-wa");
      const sTel = document.getElementById("beranda-satpam-tel");
      if (sNama) sNama.textContent = satpam.nama;
      if (sNomor) sNomor.textContent = satpam.nomor;
      if (sWa && satpam.wa) sWa.href = `https://wa.me/${satpam.wa}?text=${encodeURIComponent("Halo " + satpam.nama + ", saya warga Havaland")}`;
      if (sTel && satpam.nomor) sTel.href = `tel:${satpam.nomor.replace(/[^0-9]/g, "")}`;
    }

    // 3 Transaksi Terbaru
    const trxContainer = document.getElementById("beranda-trx-preview");
    if (trxContainer) {
      const topTrx = (HavalandData.transaksi || []).slice(0, 3);
      if (topTrx.length === 0) {
        trxContainer.innerHTML = `
          <div class="beranda-agenda-empty">
            Belum ada transaksi kas tercatat. Pencatatan kas dilakukan oleh Admin RT atau Bendahara RT.
          </div>
        `;
        return;
      }

      const et = HavalandUtils.escapeHtml.bind(HavalandUtils);
      let html = "";
      topTrx.forEach(t => {
        const isMasuk = t.jenis === "masuk";
        const hasPhoto = Boolean(t.hasBuktiFoto || (t.buktiFoto && String(t.buktiFoto).trim()));
        html += `
          <button type="button" class="trx-mobile-card" style="width: 100%; text-align: left;" onclick="HavalandApp.openKwitansi('${et(t.id)}')" title="${hasPhoto ? 'Lihat Foto Kwitansi' : 'Belum Ada Kwitansi'}">
            <div class="trx-left">
              <div class="trx-icon-circle ${isMasuk ? 'icon-emerald' : 'icon-rose'}">
                ${isMasuk ?
            `<svg class="w-4 h-4" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 11l5-5m0 0l5 5m-5-5v12"/></svg>` :
            `<svg class="w-4 h-4" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 13l-5 5m0 0l-5-5m5 5V6"/></svg>`
          }
              </div>
              <div class="trx-info">
                <h4>${et(t.uraian)}</h4>
                <p>${HavalandUtils.formatTanggalSingkat(t.tanggal)} • ${et(t.kategori)}</p>
                ${t.isBackdate ? `<div style="margin-top: 3px;"><span class="badge badge-warning badge-backdate">Input Backdate</span></div>` : ""}
              </div>
            </div>
            <div class="trx-right">
              <div class="trx-amount tabular-nums ${isMasuk ? 'masuk' : 'keluar'}">
                ${isMasuk ? '+' : '-'} ${HavalandUtils.formatRupiah(t.nominal)}
              </div>
              <span class="badge ${hasPhoto ? 'badge-success' : 'badge-secondary'}">${hasPhoto ? 'Foto Kwitansi' : 'Kwitansi'}</span>
            </div>
          </button>
        `;
      });
      trxContainer.innerHTML = html;
    }
  },

  // =========================================================================
  // DETAIL RINCIAN KAS (FILTER, SEARCH, & RENDERING)
  // =========================================================================
  getEffectiveDate() {
    const now = new Date();
    if (now.getFullYear() >= 2026) return now;
    if (HavalandData.transaksi && HavalandData.transaksi.length > 0) {
      const dates = HavalandData.transaksi
        .map(t => new Date(t.tanggal).getTime())
        .filter(t => !isNaN(t));
      if (dates.length > 0) {
        return new Date(Math.max(...dates));
      }
    }
    return now;
  },

  getDateRangeForPreset(preset) {
    const ref = this.getEffectiveDate();
    const y = ref.getFullYear();
    const m = ref.getMonth(); // 0 - 11

    const toISO = (d) => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${year}-${month}-${day}`;
    };

    if (preset === "bulan-ini") {
      const start = new Date(y, m, 1);
      const end = new Date(y, m + 1, 0); // hari terakhir bulan ini
      return { start: toISO(start), end: toISO(end), label: "Bulan Ini" };
    }
    if (preset === "bulan-kemarin") {
      const start = new Date(y, m - 1, 1);
      const end = new Date(y, m, 0); // hari terakhir bulan kemarin
      return { start: toISO(start), end: toISO(end), label: "Bulan Kemarin" };
    }
    if (preset === "7-hari") {
      const end = ref;
      const start = new Date(ref.getTime() - 6 * 24 * 60 * 60 * 1000);
      return { start: toISO(start), end: toISO(end), label: "7 Hari Terakhir" };
    }
    if (preset === "30-hari") {
      const end = ref;
      const start = new Date(ref.getTime() - 29 * 24 * 60 * 60 * 1000);
      return { start: toISO(start), end: toISO(end), label: "30 Hari Terakhir" };
    }
    if (preset === "kustom") {
      const start = document.getElementById("trx-date-start")?.value || this.filterCustomStartDate || "";
      const end = document.getElementById("trx-date-end")?.value || this.filterCustomEndDate || "";
      let label = "Rentang Tertentu";
      if (start && end) {
        label = `${HavalandUtils.formatISODateShort(start)} s/d ${HavalandUtils.formatISODateShort(end)}`;
      } else if (start) {
        label = `Sejak ${HavalandUtils.formatISODateShort(start)}`;
      } else if (end) {
        label = `Hingga ${HavalandUtils.formatISODateShort(end)}`;
      }
      return { start, end, label };
    }
    // "semua"
    return { start: null, end: null, label: "Semua Waktu" };
  },

  setDatePreset(preset) {
    this.currentFilterPeriode = preset;

    // Sinkronisasi status active tombol pill
    const pills = document.querySelectorAll("#trx-date-pills .pill-btn");
    pills.forEach(btn => {
      if (btn.getAttribute("data-preset") === preset) {
        btn.classList.add("active");
      } else {
        btn.classList.remove("active");
      }
    });

    // Sinkronisasi select dropdown periode
    const selectPeriode = document.getElementById("trx-filter-periode");
    if (selectPeriode && selectPeriode.value !== preset) {
      selectPeriode.value = preset;
    }

    // Tampilkan / sembunyikan bar input tanggal kustom
    const customContainer = document.getElementById("trx-custom-date-container");
    if (customContainer) {
      if (preset === "kustom") {
        customContainer.style.display = "flex";
        const startInput = document.getElementById("trx-date-start");
        const endInput = document.getElementById("trx-date-end");
        if (startInput && !startInput.value) {
          const range = this.getDateRangeForPreset("bulan-ini");
          startInput.value = range.start;
          if (endInput && !endInput.value) endInput.value = range.end;
        }
      } else {
        customContainer.style.display = "none";
      }
    }

    // Sinkronkan nilai input tanggal jika preset bukan kustom
    if (preset !== "kustom") {
      const range = this.getDateRangeForPreset(preset);
      const startInput = document.getElementById("trx-date-start");
      const endInput = document.getElementById("trx-date-end");
      if (startInput && range.start) startInput.value = range.start;
      if (endInput && range.end) endInput.value = range.end;
    }

    this.filterTransaksi();
  },

  onCustomDateChange() {
    this.currentFilterPeriode = "kustom";
    const pills = document.querySelectorAll("#trx-date-pills .pill-btn");
    pills.forEach(btn => {
      if (btn.getAttribute("data-preset") === "kustom") {
        btn.classList.add("active");
      } else {
        btn.classList.remove("active");
      }
    });
    const selectPeriode = document.getElementById("trx-filter-periode");
    if (selectPeriode) selectPeriode.value = "kustom";
    this.filterTransaksi();
  },

  applyCustomDateRange() {
    this.setDatePreset("kustom");
  },

  getFilteredTransaksiState() {
    const qRaw = (document.getElementById("trx-search")?.value || "").trim();
    const q = qRaw.toLowerCase();
    const filterJenis = document.getElementById("trx-filter-jenis")?.value || "semua";
    const filterKategori = document.getElementById("trx-filter-kategori")?.value || "semua";
    const preset = this.currentFilterPeriode || "semua";
    const dateRange = this.getDateRangeForPreset(preset);

    const list = (HavalandData.transaksi || []).filter(t => {
      // Keyword search
      const matchSearch = !q ||
        t.uraian.toLowerCase().includes(q) ||
        t.kategori.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        (t.bukti && t.bukti.toLowerCase().includes(q)) ||
        (t.pj && t.pj.toLowerCase().includes(q));

      // Filter Jenis
      const matchJenis = filterJenis === "semua" || t.jenis === filterJenis;

      // Filter Kategori
      const matchKategori = filterKategori === "semua" || t.kategori.includes(filterKategori);

      // Filter Rentang Tanggal
      let matchTanggal = true;
      if (dateRange.start && dateRange.end) {
        matchTanggal = t.tanggal >= dateRange.start && t.tanggal <= dateRange.end;
      } else if (dateRange.start) {
        matchTanggal = t.tanggal >= dateRange.start;
      } else if (dateRange.end) {
        matchTanggal = t.tanggal <= dateRange.end;
      }

      return matchSearch && matchJenis && matchKategori && matchTanggal;
    });

    return { list, preset, dateRange, filterJenis, filterKategori, searchQuery: qRaw };
  },

  getActiveLaporanTransaksi() {
    return this.getFilteredTransaksiState().list;
  },

  async copyLaporanKasWA(triggerBtn = null) {
    const state = this.getFilteredTransaksiState();
    if (!state.list || state.list.length === 0) {
      HavalandUtils.showToast(
        "Tidak Ada Transaksi",
        `Belum ada transaksi pada periode "${state.dateRange.label}" untuk disalin ke WhatsApp.`,
        "warning"
      );
      return;
    }

    const portalBase = (typeof window !== "undefined" && window.location && window.location.origin && !window.location.origin.startsWith("file"))
      ? window.location.origin
      : "https://warga-havaland.vercel.app";

    const reportText = HavalandUtils.formatKasWhatsAppReport(state.list, {
      preset: state.preset,
      periodLabel: state.dateRange.label,
      startDate: state.dateRange.start,
      endDate: state.dateRange.end,
      filterJenis: state.filterJenis,
      filterKategori: state.filterKategori,
      searchQuery: state.searchQuery,
      saldoSaatIni: Number(HavalandData.kasSummary?.saldoSaatIni) || 0,
      portalUrl: `${portalBase}/#rincian`
    });

    const copied = await HavalandUtils.copyTextToClipboard(reportText);
    if (!copied) {
      HavalandUtils.showToast(
        "Gagal Menyalin",
        "Browser memblokir akses clipboard otomatis. Silakan beri izin salin atau coba browser lain.",
        "error"
      );
      return;
    }

    if (triggerBtn) {
      const labelEl = triggerBtn.querySelector(".copy-wa-label");
      if (labelEl) {
        if (!triggerBtn.dataset.origLabel) {
          triggerBtn.dataset.origLabel = labelEl.textContent;
        }
        labelEl.textContent = "Tersalin!";
        clearTimeout(triggerBtn._copyTimer);
        triggerBtn._copyTimer = setTimeout(() => {
          labelEl.textContent = triggerBtn.dataset.origLabel || "Copy Laporan WA";
        }, 2000);
      }
    }

    HavalandUtils.showToast(
      "Laporan WA Disalin",
      `Laporan periode ${state.dateRange.label} (${state.list.length} transaksi) siap di-paste ke grup WhatsApp.`,
      "success"
    );
  },

  renderTransaksi() {
    this.filterTransaksi();
  },

  filterTransaksi() {
    const { list: filtered, filterJenis, dateRange } = this.getFilteredTransaksiState();

    this.filteredTransaksi = filtered;

    // Hitung Subtotal
    let subtotalIn = 0;
    let subtotalOut = 0;
    filtered.forEach(t => {
      if (t.jenis === "masuk") subtotalIn += t.nominal;
      else subtotalOut += t.nominal;
    });

    const elCount = document.getElementById("trx-count-display");
    const elSubIn = document.getElementById("trx-subtotal-in");
    const elSubOut = document.getElementById("trx-subtotal-out");
    if (elCount) elCount.textContent = filtered.length;
    if (elSubIn) elSubIn.textContent = HavalandUtils.formatRupiah(subtotalIn);
    if (elSubOut) elSubOut.textContent = HavalandUtils.formatRupiah(subtotalOut);

    const elBadge = document.getElementById("trx-filter-info-badge");
    if (elBadge) {
      let jenisText = "Semua Aliran Kas";
      if (filterJenis === "keluar") jenisText = "Pengeluaran";
      else if (filterJenis === "masuk") jenisText = "Pemasukan";

      elBadge.textContent = `${dateRange.label} • ${jenisText}`;
      if (filterJenis === "keluar") {
        elBadge.className = "badge badge-danger";
      } else if (filterJenis === "masuk") {
        elBadge.className = "badge badge-success";
      } else {
        elBadge.className = "badge badge-info";
      }
    }

    const canEditKas = typeof HavalandAuth !== "undefined" && HavalandAuth.isFinanceManager();
    const hasAnyTrx = Array.isArray(HavalandData.transaksi) && HavalandData.transaksi.length > 0;

    // Render ke Desktop Table Body
    const tbody = document.getElementById("trx-table-body");
    if (tbody) {
      if (filtered.length === 0) {
        tbody.innerHTML = !hasAnyTrx
          ? `<tr><td colspan="6" style="text-align: center; padding: 2.25rem 1rem; color: var(--text-muted);">
              <div style="font-weight: 700; color: var(--text-primary); margin-bottom: 0.25rem;">Belum Ada Transaksi Kas Tercatat</div>
              <div style="font-size: 0.82rem; margin-bottom: 0.75rem;">Pembukuan kas RT 04 diisi dan diperbarui secara resmi oleh Admin RT atau Bendahara RT.</div>
              ${canEditKas ? `<button type="button" class="btn btn-primary btn-sm" onclick="HavalandApp.openTambahTransaksiModal()">Catat Transaksi Pertama</button>` : ""}
            </td></tr>`
          : `<tr><td colspan="6" style="text-align: center; padding: 2rem; color: var(--text-muted);">Tidak ditemukan transaksi yang cocok dengan kriteria pencarian.</td></tr>`;
      } else {
        let tHtml = "";
        const e = HavalandUtils.escapeHtml.bind(HavalandUtils);
        filtered.forEach(t => {
          const isMasuk = t.jenis === "masuk";
          const hasPhoto = Boolean(t.hasBuktiFoto || (t.buktiFoto && String(t.buktiFoto).trim()));
          const showExtraNote = t.catatan && !t.catatan.startsWith("Dicatat oleh ") && !t.catatan.startsWith("Input Backdate") && t.catatan !== t.backdateNote;
          tHtml += `
            <tr>
              <td style="white-space: nowrap; font-size: 0.82rem; color: var(--text-muted);">${HavalandUtils.formatTanggalSingkat(t.tanggal)}</td>
              <td>
                <code class="tabular-nums" style="font-size: 0.78rem; font-weight: 700; color: ${isMasuk ? 'var(--accent)' : 'var(--danger)'};">${e(t.id)}</code>
                <div style="font-size: 0.72rem; color: var(--text-muted); margin-top: 2px;">Ref: ${e(t.bukti || '-')}</div>
              </td>
              <td>
                <div style="font-weight: 700; color: var(--text-primary);">${e(t.uraian)}</div>
                <div style="display: flex; gap: 0.4rem; align-items: center; flex-wrap: wrap; margin-top: 3px;">
                  <span style="font-size: 0.75rem; color: var(--primary-light); font-weight: 600;">${e(t.kategori)}</span>
                  <span class="audit-badge" title="Pencatat Transaksi">Pencatat: ${e(t.createdBy || t.pj)}</span>
                  ${t.isBackdate ? `<span class="badge badge-warning badge-backdate">Input Backdate</span>` : ""}
                </div>
                ${t.isBackdate ? `<div class="trx-backdate-note">${e(t.backdateNote || "Data diinput dengan tanggal mundur (backdate)")}</div>` : ""}
                ${showExtraNote ? `<div class="trx-audit-note-sub">Catatan: ${e(t.catatan)}</div>` : ""}
              </td>
              <td>
                <div style="font-size: 0.82rem;">${e(t.metode)}</div>
                <div style="font-size: 0.72rem; color: var(--text-muted);">PJ: ${e(t.pj)}</div>
              </td>
              <td style="text-align: right; white-space: nowrap;">
                <span class="tabular-nums" style="font-family: var(--font-heading); font-size: 1rem; font-weight: 800; color: ${isMasuk ? 'var(--accent)' : 'var(--danger)'};">
                  ${isMasuk ? '+' : '-'} ${HavalandUtils.formatRupiah(t.nominal)}
                </span>
              </td>
              <td style="text-align: center; white-space: nowrap;">
                <div style="display: inline-flex; gap: 4px; align-items: center;">
                  <button class="btn btn-secondary btn-sm" onclick="HavalandApp.openKwitansi('${e(t.id)}')" title="${hasPhoto ? 'Lihat Foto Kwitansi' : 'Belum Ada Kwitansi'}">
                    <svg class="w-4 h-4 mr-1 ${hasPhoto ? 'text-emerald-600' : ''}" style="${hasPhoto ? '' : 'color: var(--text-muted);'}" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                    ${hasPhoto ? 'Foto Kwitansi' : 'Kwitansi'}
                  </button>
                  <button class="btn btn-whatsapp btn-sm" style="padding: 4px 6px;" onclick="HavalandApp.shareKwitansi('${e(t.id)}', event)" title="Salin pesan kwitansi" aria-label="Salin pesan kwitansi ${e(t.id)}">
                    <svg class="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24"><path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.669-.699c.969.54 1.764.819 2.791.819h.005c3.18 0 5.767-2.586 5.768-5.766 0-3.18-2.587-5.765-5.773-5.765zm3.364 8.163c-.144.405-.837.774-1.17.824-.312.045-.634.055-1.921-.479-1.503-.623-2.47-2.148-2.545-2.247-.075-.1-1.01-1.344-1.01-2.564 0-1.22.639-1.82.866-2.066.227-.247.498-.309.664-.309.166 0 .332.002.477.01.155.008.363-.058.567.433.21.505.719 1.752.782 1.88.063.128.105.279.021.446-.084.167-.126.27-.25.417-.125.148-.263.33-.375.443-.125.125-.255.261-.11.51.145.249.645 1.066 1.385 1.725.952.848 1.755 1.111 2.004 1.236.249.125.395.104.541-.063.146-.167.625-.729.791-.979.166-.25.332-.208.562-.125.229.083 1.458.687 1.708.812.25.125.417.188.479.292.062.104.062.604-.082 1.009z"/></svg>
                  </button>
                  ${canEditKas ? `
                  <button class="btn btn-secondary btn-sm" style="padding: 4px 6px;" onclick="HavalandApp.openEditTransaksiModal('${e(t.id)}', event)" title="Edit Transaksi">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                  </button>
                  <button class="btn btn-sm" style="color: var(--danger); padding: 4px 6px; border: 1px solid rgba(239, 68, 68, 0.25); background: transparent;" onclick="HavalandApp.hapusTransaksi('${e(t.id)}', event)" title="Hapus Transaksi (Admin / Bendahara)">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                  </button>
                  ` : ''}
                </div>
              </td>
            </tr>
          `;
        });
        tbody.innerHTML = tHtml;
      }
    }

    // Render ke Mobile Card Stream
    const mobileStream = document.getElementById("trx-mobile-stream");
    if (mobileStream) {
      if (filtered.length === 0) {
        mobileStream.innerHTML = !hasAnyTrx
          ? `<div class="card" style="text-align: center; padding: 2rem 1rem; color: var(--text-muted);">
              <div style="font-weight: 700; color: var(--text-primary); margin-bottom: 0.25rem;">Belum Ada Transaksi Kas</div>
              <div style="font-size: 0.82rem; margin-bottom: 0.75rem;">Pembukuan kas hanya diisi dan diperbarui oleh Admin RT atau Bendahara RT.</div>
              ${canEditKas ? `<button type="button" class="btn btn-primary btn-sm" onclick="HavalandApp.openTambahTransaksiModal()">Catat Transaksi Pertama</button>` : ""}
            </div>`
          : `<div class="card" style="text-align: center; padding: 2rem; color: var(--text-muted);">Tidak ditemukan transaksi.</div>`;
      } else {
        let mHtml = "";
        const e2 = HavalandUtils.escapeHtml.bind(HavalandUtils);
        filtered.forEach(t => {
          const isMasuk = t.jenis === "masuk";
          const hasPhoto = Boolean(t.hasBuktiFoto || (t.buktiFoto && String(t.buktiFoto).trim()));
          const showExtraNoteM = t.catatan && !t.catatan.startsWith("Dicatat oleh ") && !t.catatan.startsWith("Input Backdate") && t.catatan !== t.backdateNote;
          mHtml += `
            <div class="trx-mobile-card" role="button" tabindex="0" onclick="HavalandApp.openKwitansi('${e2(t.id)}')" onkeydown="if((event.key==='Enter'||event.key===' ')&&!event.target.closest('button')){event.preventDefault();HavalandApp.openKwitansi('${e2(t.id)}');}" title="${hasPhoto ? 'Lihat Foto Kwitansi' : 'Belum Ada Kwitansi'}">
              <div class="trx-left">
                <div class="trx-icon-circle ${isMasuk ? 'icon-emerald' : 'icon-rose'}">
                  ${isMasuk ?
              `<svg class="w-5 h-5" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 11l5-5m0 0l5 5m-5-5v12"/></svg>` :
              `<svg class="w-5 h-5" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 13l-5 5m0 0l-5-5m5 5V6"/></svg>`
            }
                </div>
                <div class="trx-info">
                  <h4>${e2(t.uraian)}</h4>
                  <p>${HavalandUtils.formatTanggalSingkat(t.tanggal)} • ${e2(t.kategori)}</p>
                  <div style="margin-top: 3px; display: flex; gap: 4px; flex-wrap: wrap; align-items: center;">
                    <span class="audit-badge">Pencatat: ${e2(t.createdBy || t.pj)}</span>
                    ${t.isBackdate ? `<span class="badge badge-warning badge-backdate">Input Backdate</span>` : ""}
                  </div>
                  ${t.isBackdate ? `<div class="trx-backdate-note">${e2(t.backdateNote || "Data diinput dengan tanggal mundur (backdate)")}</div>` : ""}
                  ${showExtraNoteM ? `<div class="trx-audit-note-sub">Catatan: ${e2(t.catatan)}</div>` : ""}
                </div>
              </div>
              <div class="trx-right">
                <div class="trx-amount tabular-nums ${isMasuk ? 'masuk' : 'keluar'}">
                  ${isMasuk ? '+' : '-'} ${HavalandUtils.formatRupiah(t.nominal)}
                </div>
                <div style="display: flex; gap: 4px; align-items: center; justify-content: flex-end; margin-top: 4px;">
                  <span class="badge ${hasPhoto ? 'badge-success' : 'badge-secondary'}">${hasPhoto ? 'Foto Kwitansi' : 'Kwitansi'}</span>
                  <button type="button" class="btn btn-whatsapp btn-sm" style="padding: 2px 6px;" onclick="HavalandApp.shareKwitansi('${e2(t.id)}', event)" title="Salin pesan kwitansi" aria-label="Salin pesan kwitansi ${e2(t.id)}">
                    <svg class="w-3.5 h-3.5" aria-hidden="true" fill="currentColor" viewBox="0 0 24 24"><path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.669-.699c.969.54 1.764.819 2.791.819h.005c3.18 0 5.767-2.586 5.768-5.766 0-3.18-2.587-5.765-5.773-5.765zm3.364 8.163c-.144.405-.837.774-1.17.824-.312.045-.634.055-1.921-.479-1.503-.623-2.47-2.148-2.545-2.247-.075-.1-1.01-1.344-1.01-2.564 0-1.22.639-1.82.866-2.066.227-.247.498-.309.664-.309.166 0 .332.002.477.01.155.008.363-.058.567.433.21.505.719 1.752.782 1.88.063.128.105.279.021.446-.084.167-.126.27-.25.417-.125.148-.263.33-.375.443-.125.125-.255.261-.11.51.145.249.645 1.066 1.385 1.725.952.848 1.755 1.111 2.004 1.236.249.125.395.104.541-.063.146-.167.625-.729.791-.979.166-.25.332-.208.562-.125.229.083 1.458.687 1.708.812.25.125.417.188.479.292.062.104.062.604-.082 1.009z"/></svg>
                  </button>
                  ${canEditKas ? `
                  <button type="button" class="btn btn-secondary btn-sm" style="padding: 2px 6px;" onclick="HavalandApp.openEditTransaksiModal('${e2(t.id)}', event)" title="Edit Transaksi">
                    <svg class="w-3.5 h-3.5" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                  </button>
                  <button type="button" class="btn btn-sm" style="color: var(--danger); padding: 2px 6px; border: 1px solid rgba(239, 68, 68, 0.25); background: transparent;" onclick="HavalandApp.hapusTransaksi('${e2(t.id)}', event)" title="Hapus Transaksi (Admin / Bendahara)">
                    <svg class="w-3.5 h-3.5" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                  </button>
                  ` : ''}
                </div>
              </div>
            </div>
          `;
        });
        mobileStream.innerHTML = mHtml;
      }
    }
  },

  isValidPhotoSrc(url) {
    const s = typeof url === "string" ? url.trim() : "";
    return Boolean(s && (s.startsWith("data:image/") || s.startsWith("https://")));
  },

  getReceiptDownloadFilename(trxId, src) {
    const s = String(src || "").toLowerCase();
    let ext = "jpg";
    if (s.startsWith("data:image/webp") || s.includes(".webp")) ext = "webp";
    else if (s.startsWith("data:image/png") || s.includes(".png")) ext = "png";
    return `kwitansi-${trxId}.${ext}`;
  },

  populateKwitansiMetadata(trx) {
    const ekw = HavalandUtils.escapeHtml.bind(HavalandUtils);
    const fieldValues = {
      tanggal: HavalandUtils.formatTanggal(trx.tanggal),
      kategori: trx.kategori || "-",
      uraian: trx.uraian || "-",
      metode: trx.metode || "-",
      pj: trx.pj || "-",
      bukti: trx.bukti || "-",
      nominal: HavalandUtils.formatRupiah(trx.nominal)
    };

    ["kwt-empty-", "kwt-"].forEach(prefix => {
      Object.entries(fieldValues).forEach(([key, val]) => {
        const el = document.getElementById(`${prefix}${key}`);
        if (el) el.textContent = val;
      });

      const backdateRow = document.getElementById(`${prefix}backdate-row`);
      const backdateVal = document.getElementById(`${prefix}backdate-val`);
      if (backdateRow && backdateVal) {
        if (trx.isBackdate) {
          const noteText = trx.backdateNote || trx.catatan || "Diinput dengan tanggal mundur (backdate)";
          backdateVal.innerHTML = `<span class="badge badge-warning badge-backdate">Input Backdate</span> <span style="font-size: 0.78rem;">${ekw(noteText)}</span>`;
          backdateRow.style.display = "flex";
        } else {
          backdateRow.style.display = "none";
          backdateVal.textContent = "-";
        }
      }
    });

    const emptyIdEl = document.getElementById("kwt-empty-id");
    if (emptyIdEl) emptyIdEl.textContent = trx.id;
    const nomorIdEl = document.getElementById("kwt-nomor-id");
    if (nomorIdEl) nomorIdEl.textContent = `No. Transaksi: ${trx.id}`;
  },

  renderKwitansiState(trx, isLoading = false) {
    const rawFoto = typeof trx.buktiFoto === "string" ? trx.buktiFoto.trim() : "";
    const hasPhoto = !isLoading && this.isValidPhotoSrc(rawFoto);
    const isFinance = typeof HavalandAuth !== "undefined" && HavalandAuth.isFinanceManager();

    const titleEl = document.getElementById("modal-kwitansi-title");
    const subtitleEl = document.getElementById("modal-kwitansi-subtitle");
    if (titleEl) {
      titleEl.textContent = isLoading || hasPhoto ? `Kwitansi Transaksi: ${trx.id}` : "Belum Ada Kwitansi";
    }
    if (subtitleEl) {
      if (isLoading) {
        subtitleEl.textContent = "Mengambil dokumentasi foto kwitansi dari server...";
      } else {
        subtitleEl.textContent = hasPhoto
          ? "Dokumentasi foto kwitansi atau nota resmi yang diunggah"
          : `Transaksi ${trx.id} belum memiliki gambar atau foto kwitansi`;
      }
    }

    const loadingStateEl = document.getElementById("kwt-loading-state");
    const emptyStateEl = document.getElementById("kwt-empty-state");
    const photoViewEl = document.getElementById("kwt-photo-view");
    const photoImgEl = document.getElementById("kwt-photo-img");
    const downloadBtn = document.getElementById("kwt-download-btn");
    const printBtn = document.getElementById("kwt-print-btn");
    const uploadShortcutBtn = document.getElementById("kwt-upload-shortcut-btn");
    const photoAdminBar = document.getElementById("kwt-photo-admin-bar");

    if (loadingStateEl) loadingStateEl.style.display = isLoading ? "block" : "none";
    if (emptyStateEl) emptyStateEl.style.display = !isLoading && !hasPhoto ? "block" : "none";
    if (photoViewEl) photoViewEl.style.display = hasPhoto ? "block" : "none";

    if (photoImgEl) {
      if (hasPhoto) {
        photoImgEl.src = rawFoto;
        photoImgEl.alt = `Foto kwitansi ${trx.uraian || trx.id}`;
      } else {
        photoImgEl.removeAttribute("src");
      }
    }

    if (downloadBtn) {
      if (hasPhoto) {
        downloadBtn.href = rawFoto;
        downloadBtn.download = this.getReceiptDownloadFilename(trx.id, rawFoto);
        downloadBtn.style.display = "inline-flex";
      } else {
        downloadBtn.setAttribute("href", "#");
        downloadBtn.style.display = "none";
      }
    }

    if (printBtn) printBtn.style.display = hasPhoto ? "inline-flex" : "none";
    if (uploadShortcutBtn) uploadShortcutBtn.style.display = (!isLoading && !hasPhoto && isFinance) ? "inline-flex" : "none";
    if (photoAdminBar) photoAdminBar.style.display = (hasPhoto && isFinance) ? "flex" : "none";
  },

  // Buka Modal Kwitansi (Foto Asli atau Pop-up Belum Ada Kwitansi; dukung lazy-load dari API)
  async openKwitansi(trxId) {
    const trx = HavalandData.transaksi.find(t => t.id === trxId);
    if (!trx) return;

    this._activeKwitansiTrxId = trx.id;
    this.populateKwitansiMetadata(trx);

    const hasLoadedPhoto = this.isValidPhotoSrc(trx.buktiFoto);
    const needsLazyFetch = !hasLoadedPhoto && Boolean(trx.hasBuktiFoto) && this.isCloudConnected;

    this.renderKwitansiState(trx, needsLazyFetch);
    this.openModal("modal-kwitansi");

    const modalBodyEl = document.querySelector("#modal-kwitansi .modal-body");
    if (modalBodyEl) modalBodyEl.scrollTop = 0;

    if (needsLazyFetch) {
      try {
        const res = await fetch(`/api/transaksi?id=${encodeURIComponent(trx.id)}`, { cache: "no-store" });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json && json.success && json.data && this.isValidPhotoSrc(json.data.buktiFoto)) {
          trx.buktiFoto = json.data.buktiFoto;
          trx.hasBuktiFoto = true;
        } else {
          trx.hasBuktiFoto = false;
        }
      } catch (_) {
        // Fallback bersih ke status Belum Ada Kwitansi jika foto gagal diambil
      }
      if (this._activeKwitansiTrxId === trx.id) {
        this.renderKwitansiState(trx, false);
        if (modalBodyEl) modalBodyEl.scrollTop = 0;
      }
    }
  },

  openEditFromKwitansi() {
    const trxId = this._activeKwitansiTrxId;
    if (!trxId) return;
    this.closeModal("modal-kwitansi");
    this.openEditTransaksiModal(trxId);
    setTimeout(() => {
      document.getElementById("edit-trx-bukti-foto-input")?.focus();
    }, 150);
  },

  // Tautan publik dengan kartu pratinjau (Open Graph) yang langsung membuka kwitansi
  getKwitansiShareUrl(trxId) {
    const basePath = window.location.pathname.replace(/index\.html$/, "");
    return `${window.location.origin}${basePath}kwitansi/${encodeURIComponent(trxId)}`;
  },

  buildKwitansiShareText(trx, url = this.getKwitansiShareUrl(trx.id)) {
    const isMasuk = trx.jenis === "masuk";
    const nominalText = `${isMasuk ? "+" : "-"} ${HavalandUtils.formatRupiah(trx.nominal)}`;
    const hasPhoto = Boolean(trx.hasBuktiFoto || (trx.buktiFoto && String(trx.buktiFoto).trim()));
    const lines = [
      "🧾 *KWITANSI KAS RT 04 HAVALAND*",
      "",
      `No. Transaksi: ${trx.id}`,
      `Tanggal: ${HavalandUtils.formatTanggal(trx.tanggal)}`,
      `Uraian: ${trx.uraian || "-"}`,
      `Kategori: ${trx.kategori || "-"}`,
      `Nominal: ${nominalText}`,
      `Metode: ${trx.metode || "-"}`,
      `PJ: ${trx.pj || "-"}`,
      `Ref. Nota: ${trx.bukti || "-"}`
    ];
    if (trx.isBackdate) {
      lines.push(`Catatan Input: ${trx.backdateNote || trx.catatan || "Input backdate"}`);
    }
    lines.push(
      "",
      hasPhoto ? "📎 Bukti kwitansi: TERSEDIA (foto/nota)" : "📎 Bukti kwitansi: belum diunggah",
      `🔗 Buka detail kwitansi: ${url}`,
      "",
      "_Dikirim dari Portal Warga Havaland RT 04 / RW 08._"
    );
    return lines.join("\n");
  },

  async shareKwitansi(trxId, event) {
    if (event) event.stopPropagation();
    const trx = (HavalandData.transaksi || []).find(t => t.id === trxId);
    if (!trx) {
      HavalandUtils.showToast("Transaksi Tidak Ditemukan", "Kwitansi tidak tersedia untuk dibagikan.", "warning");
      return;
    }
    const url = this.getKwitansiShareUrl(trx.id);
    const text = this.buildKwitansiShareText(trx, url);
    const ok = await HavalandUtils.copyTextToClipboard(text);
    if (ok) {
      HavalandUtils.showToast("Pesan Kwitansi Disalin", "Template kwitansi + tautan siap ditempel di WhatsApp atau mana saja.", "success");
    } else {
      HavalandUtils.showToast("Gagal Menyalin", `Salin manual: ${url}`, "warning");
    }
  },

  // =========================================================================
  // AGENDA GUYUPAN & KEGIATAN WARGA (DIKELOLA ADMIN RT)
  // =========================================================================
  filterKegiatan(kategori, btnEl) {
    this.currentKegiatanFilter = kategori || "semua";
    // Update active pill
    if (btnEl) {
      document.querySelectorAll("#kegiatan-filter-pills .pill-btn").forEach(p => p.classList.remove("active"));
      btnEl.classList.add("active");
    }

    this.renderKegiatan(this.currentKegiatanFilter);
  },

  renderKegiatan(kategoriFilter = this.currentKegiatanFilter || "semua") {
    this.currentKegiatanFilter = kategoriFilter || "semua";
    this.renderGuyupanHighlight();

    const container = document.getElementById("kegiatan-cards-stream");
    if (!container) return;

    const allKegiatan = Array.isArray(HavalandData.kegiatan) ? HavalandData.kegiatan : [];
    const list = allKegiatan.filter(k => {
      if (this.currentKegiatanFilter === "semua") return true;
      return k.kategori === this.currentKegiatanFilter;
    });

    const isAdmin = typeof HavalandAuth !== "undefined" && HavalandAuth.isAdmin();

    if (allKegiatan.length === 0) {
      container.innerHTML = `
        <div class="card agenda-empty-state">
          <div class="agenda-empty-icon" aria-hidden="true">
            <svg width="26" height="26" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
          </div>
          <h3 class="agenda-empty-title">Belum Ada Agenda Kegiatan</h3>
          <p class="agenda-empty-desc">
            Daftar agenda guyupan, senam, kerja bakti, pengajian, maupun rapat warga masih kosong. Pengisian agenda dilakukan secara resmi oleh Admin RT.
          </p>
          ${isAdmin ? `
            <div class="agenda-empty-actions">
              <button type="button" class="btn btn-primary btn-sm" onclick="HavalandApp.openTambahKegiatanModal()">
                Tambah Agenda Pertama
              </button>
            </div>
          ` : ""}
        </div>
      `;
      return;
    }

    if (list.length === 0) {
      const ekEmpty = HavalandUtils.escapeHtml.bind(HavalandUtils);
      container.innerHTML = `
        <div class="card agenda-empty-state">
          <h3 class="agenda-empty-title">Belum Ada Agenda di Kategori Ini</h3>
          <p class="agenda-empty-desc">Tidak ada agenda untuk filter kategori "${ekEmpty(this.currentKegiatanFilter)}".</p>
          <div class="agenda-empty-actions">
            <button type="button" class="btn btn-secondary btn-sm" onclick="HavalandApp.filterKegiatan('semua', document.querySelector('#kegiatan-filter-pills .pill-btn'))">
              Tampilkan Semua Agenda
            </button>
          </div>
        </div>
      `;
      return;
    }

    let html = "";
    list.forEach(k => {
      const ek2 = HavalandUtils.escapeHtml.bind(HavalandUtils);
      html += `
        <div class="activity-card">
          <div class="activity-main" style="flex: 1;">
            <div class="activity-date-badge">
              <div class="activity-date-day">${k.tipe === 'Rutin' || k.tipe === 'Rutin Mingguan' ? 'RUTIN' : 'AGENDA'}</div>
              <div class="activity-date-month">${ek2(k.kategori)}</div>
            </div>
            <div class="activity-details" style="flex: 1;">
              <div style="display: flex; gap: 0.5rem; align-items: center; margin-bottom: 4px; flex-wrap: wrap;">
                <span class="badge badge-success">${ek2(k.statusBadge || 'Terjadwal')}</span>
                <span style="font-size: 0.78rem; font-weight: 700; color: var(--primary);">${ek2(k.waktuNext)}</span>
              </div>
              <h3 style="font-size: 1.15rem; font-weight: 800;">${ek2(k.judul)}</h3>
              ${k.deskripsi ? `<p style="font-size: 0.85rem; color: var(--text-secondary);">${ek2(k.deskripsi)}</p>` : ''}
              
              <div class="activity-meta-tags">
                <span>Lokasi: <strong>${ek2(k.lokasi)}</strong></span>
                ${k.koordinator ? `<span>Koordinator: <strong>${ek2(k.koordinator)}</strong></span>` : ''}
                <span>Frekuensi: ${ek2(k.frekuensi)}</span>
                <span class="audit-badge">Pencatat: ${ek2(k.createdBy || k.koordinator || 'Pengurus RT')}</span>
              </div>
            </div>
          </div>
          <div class="activity-actions" style="flex-direction: column; align-self: flex-start;">
            <button class="btn btn-whatsapp btn-sm" onclick="HavalandApp.shareKegiatanWA('${ek2(k.id)}')">
              <svg class="w-4 h-4 mr-1" fill="currentColor" viewBox="0 0 24 24"><path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.669-.699c.969.54 1.764.819 2.791.819h.005c3.18 0 5.767-2.586 5.768-5.766 0-3.18-2.587-5.765-5.773-5.765zm3.364 8.163c-.144.405-.837.774-1.17.824-.312.045-.634.055-1.921-.479-1.503-.623-2.47-2.148-2.545-2.247-.075-.1-1.01-1.344-1.01-2.564 0-1.22.639-1.82.866-2.066.227-.247.498-.309.664-.309.166 0 .332.002.477.01.155.008.363-.058.567.433.21.505.719 1.752.782 1.88.063.128.105.279.021.446-.084.167-.126.27-.25.417-.125.148-.263.33-.375.443-.125.125-.255.261-.11.51.145.249.645 1.066 1.385 1.725.952.848 1.755 1.111 2.004 1.236.249.125.395.104.541-.063.146-.167.625-.729.791-.979.166-.25.332-.208.562-.125.229.083 1.458.687 1.708.812.25.125.417.188.479.292.062.104.062.604-.082 1.009z"/></svg>
              Bagikan ke Grup WA
            </button>
            <button class="btn btn-secondary btn-sm" onclick="HavalandApp.simpanKalender('${ek2(k.id)}')">
              <svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
              Simpan ke Kalender
            </button>
            ${isAdmin ? `
            <button class="btn btn-secondary btn-sm" style="font-size: 0.75rem;" onclick="HavalandApp.openEditKegiatanModal('${ek2(k.id)}')" title="Edit Jadwal Agenda">
              <svg class="w-3.5 h-3.5 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
              Edit Agenda
            </button>
            <button class="btn btn-sm" style="color: var(--danger); border: 1px solid rgba(239, 68, 68, 0.25); background: transparent; font-size: 0.75rem;" onclick="HavalandApp.hapusKegiatan('${ek2(k.id)}')" title="Hapus Agenda">
              <svg class="w-3.5 h-3.5 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
              Hapus
            </button>
            ` : ''}
          </div>
        </div>
      `;
    });

    container.innerHTML = html;
  },

  shareKegiatanWA(actId) {
    const k = HavalandData.kegiatan.find(item => item.id === actId);
    if (!k) return;

    const barisPj = k.koordinator ? `%0A*Koordinator:* ${encodeURIComponent(k.koordinator)}` : "";
    const barisDesk = k.deskripsi ? `%0A%0A${encodeURIComponent(k.deskripsi)}` : "";
    const pesan = `*PENGUMUMAN WARGA HAVALAND (RT 04 / RW 08)*%0A%0A*Kegiatan:* ${encodeURIComponent(k.judul)}%0A*Waktu:* ${encodeURIComponent(k.waktuNext || '')}%0A*Lokasi:* ${encodeURIComponent(k.lokasi || '')}${barisPj}${barisDesk}%0A%0ASalam kompak warga Havaland.`;
    window.open(`https://api.whatsapp.com/send?text=${pesan}`, "_blank");
  },

  simpanKalender(actId) {
    const k = HavalandData.kegiatan.find(item => item.id === actId);
    if (!k) return;

    // Simple ICS file download
    const icsData = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Havaland Residential//Citizen Portal//ID
BEGIN:VEVENT
SUMMARY:${k.judul} - Warga Havaland
DESCRIPTION:${[k.deskripsi, k.koordinator ? `Koor: ${k.koordinator}` : ""].filter(Boolean).join(" - ") || "-"}
LOCATION:${k.lokasi}
STATUS:CONFIRMED
END:VEVENT
END:VCALENDAR`;

    const blob = new Blob([icsData], { type: "text/calendar;charset=utf-8" });
    const link = document.createElement("a");
    link.href = window.URL.createObjectURL(blob);
    link.setAttribute("download", `${k.judul.replace(/\s+/g, '_')}.ics`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    HavalandUtils.showToast("Kalender Siap", "Jadwal kegiatan berhasil disimpan ke file kalender!", "success");
  },

  // =========================================================================
  // DATA WARGA HAVALAND (DIREKTORI WARGA)
  // =========================================================================
  initWargaView() {
    let savedView = "grid";
    try {
      const stored = localStorage.getItem("havaland_warga_view");
      if (stored === "grid" || stored === "list") {
        savedView = stored;
      }
    } catch (e) { }
    this.wargaViewMode = savedView;
    this.syncWargaViewUI();
  },

  setWargaView(mode) {
    const nextMode = mode === "list" ? "list" : "grid";
    this.wargaViewMode = nextMode;
    try {
      localStorage.setItem("havaland_warga_view", nextMode);
    } catch (e) { }
    this.syncWargaViewUI();
  },

  syncWargaViewUI() {
    const mode = this.wargaViewMode === "list" ? "list" : "grid";
    const grid = document.getElementById("warga-grid-container");
    if (grid) {
      grid.classList.toggle("resident-grid", mode === "grid");
      grid.classList.toggle("resident-list", mode === "list");
      grid.setAttribute("data-view-mode", mode);
    }
    document.querySelectorAll("[data-warga-view]").forEach(btn => {
      const isMatch = btn.getAttribute("data-warga-view") === mode;
      btn.classList.toggle("active", isMatch);
      btn.setAttribute("aria-pressed", isMatch ? "true" : "false");
    });
  },

  renderWarga() {
    this.filterWarga();
  },

  filterWarga() {
    const q = (document.getElementById("warga-search")?.value || "").toLowerCase().trim();
    const filterBlok = document.getElementById("warga-filter-blok")?.value || "semua";
    const filterStatus = document.getElementById("warga-filter-status")?.value || "semua";

    const filtered = HavalandData.warga.filter(w => {
      // Search by name, block, or car plates
      const matchSearch = !q ||
        w.namaKK.toLowerCase().includes(q) ||
        w.blok.toLowerCase().includes(q) ||
        w.platKendaraan.some(p => p.toLowerCase().includes(q));

      // Filter Blok
      const matchBlok = filterBlok === "semua" || w.blok.startsWith(filterBlok);

      // Filter Status
      let matchStatus = true;
      if (filterStatus === "belum_bayar") {
        matchStatus = !w.iuranBulanIni;
      } else if (filterStatus !== "semua") {
        matchStatus = w.statusHunian === filterStatus;
      }

      return matchSearch && matchBlok && matchStatus;
    });

    this.filteredWarga = filtered;

    const elTotalKK = document.getElementById("warga-total-kk");
    if (elTotalKK) elTotalKK.textContent = `${filtered.length} KK`;

    const grid = document.getElementById("warga-grid-container");
    if (!grid) return;

    this.syncWargaViewUI();

    if (filtered.length === 0) {
      grid.innerHTML = `<div class="card" style="grid-column: 1 / -1; text-align: center; padding: 2rem; color: var(--text-muted);">Tidak ada warga yang sesuai pencarian.</div>`;
      return;
    }

    const ew = HavalandUtils.escapeHtml.bind(HavalandUtils);
    let html = "";
    filtered.forEach(w => {
      const isLunas = w.iuranBulanIni;
      let badgeHunian = "badge-info";
      if (w.statusHunian === "Tetap") badgeHunian = "badge-success";
      else if (w.statusHunian === "Kontrak") badgeHunian = "badge-warning";
      else if (w.statusHunian === "Kosong") badgeHunian = "badge-purple";

      let vehiclesHtml = "";
      w.platKendaraan.forEach(plat => {
        if (plat && plat !== "-") {
          vehiclesHtml += `<span class="vehicle-pill tabular-nums">${ew(plat)}</span> `;
        }
      });

      html += `
        <div class="resident-row">
          <div class="resident-row-left">
            <div class="house-badge tabular-nums">${ew(w.blok)}</div>
            <div class="resident-row-identity">
              <div class="resident-row-name">${ew(w.namaKK)}</div>
              <div class="resident-row-sub">${ew(w.jabatan || 'Warga Havaland')} • ${w.jumlahJiwa} jiwa</div>
            </div>
          </div>

          <div class="resident-row-middle">
            <span class="badge ${badgeHunian}">${ew(w.statusHunian)}</span>
            <span class="badge ${isLunas ? 'badge-success' : 'badge-danger'}">
              ${isLunas ? 'Iuran Lunas' : 'Belum Lunas'}
            </span>
            ${vehiclesHtml}
          </div>

          <div class="resident-row-actions">
            <button type="button" class="btn btn-secondary btn-sm" onclick="HavalandApp.openDetailWarga('${ew(w.id)}')">
              Detail
            </button>
            ${(typeof HavalandAuth !== 'undefined' && HavalandAuth.isAdmin()) ? `
              <button type="button" class="btn btn-secondary btn-sm" onclick="HavalandApp.openFormWargaModal('${ew(w.id)}')" title="Edit Data Warga">
                Edit
              </button>
              <button type="button" class="btn btn-sm" style="color: var(--danger); border: 1px solid rgba(239, 68, 68, 0.25); background: transparent;" onclick="HavalandApp.hapusWarga('${ew(w.id)}')" title="Hapus Warga">
                Hapus
              </button>
            ` : ''}
          </div>
        </div>
      `;
    });

    grid.innerHTML = html;
  },

  openDetailWarga(wargaId) {
    const w = HavalandData.warga.find(item => item.id === wargaId);
    if (!w) return;

    document.getElementById("modal-warga-title").textContent = `Profil Warga: ${w.blok} - ${w.namaKK}`;

    let vehicleList = "";
    w.platKendaraan.forEach(v => {
      vehicleList += `<li style="margin-bottom: 3px;">${v}</li>`;
    });

    const isLunas = w.iuranBulanIni;
    const bodyHtml = `
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 1rem;">
        <div>
          <div class="house-badge" style="display: inline-flex; margin-bottom: 4px;">${w.blok}</div>
          <h3 style="font-size: 1.25rem; font-weight: 800;">${w.namaKK}</h3>
          <div style="font-size: 0.85rem; color: var(--primary); font-weight: 600;">${w.cluster}</div>
        </div>
        <span class="badge ${isLunas ? 'badge-success' : 'badge-danger'}" style="font-size: 0.85rem; padding: 0.35rem 0.75rem;">
          ${isLunas ? 'Iuran Lunas' : 'Belum Lunas'}
        </span>
      </div>

      <div style="display: flex; flex-direction: column; gap: 0.85rem; font-size: 0.9rem; border-top: 1px solid var(--surface-border); padding-top: 1rem;">
        <div style="display: flex; justify-content: space-between;">
          <span style="color: var(--text-muted);">Status Hunian:</span>
          <strong>${w.statusHunian}</strong>
        </div>
        <div style="display: flex; justify-content: space-between;">
          <span style="color: var(--text-muted);">Peran / Jabatan:</span>
          <strong>${w.jabatan || 'Warga'}</strong>
        </div>
        <div style="display: flex; justify-content: space-between;">
          <span style="color: var(--text-muted);">Jumlah Anggota Keluarga:</span>
          <strong>${w.jumlahJiwa} Jiwa</strong>
        </div>
        <div style="display: flex; justify-content: space-between;">
          <span style="color: var(--text-muted);">Iuran Terakhir Bayar:</span>
          <strong>${w.terakhirBayar}</strong>
        </div>
        <div style="display: flex; justify-content: space-between;">
          <span style="color: var(--text-muted);">No. Kontak / WA:</span>
          <strong>${w.kontak}</strong>
        </div>
      </div>

      <div style="margin-top: 1.25rem; background: var(--bg-subtle); padding: 1rem; border-radius: var(--radius-md);">
        <div style="font-size: 0.85rem; font-weight: 700; margin-bottom: 0.35rem; color: var(--primary);">Kendaraan Terdata untuk Keamanan Satpam:</div>
        <ul style="padding-left: 1.25rem; font-size: 0.82rem; color: var(--text-secondary);">
          ${vehicleList}
        </ul>
      </div>

      <div style="margin-top: 1.25rem; display: flex; gap: 0.75rem; flex-wrap: wrap;">
        <a href="https://wa.me/${w.kontak.replace(/[^0-9]/g, '')}" target="_blank" rel="noopener" class="btn btn-whatsapp" style="flex: 1; min-width: 140px;">
          <svg class="w-4 h-4 mr-1" fill="currentColor" viewBox="0 0 24 24"><path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.669-.699c.969.54 1.764.819 2.791.819h.005c3.18 0 5.767-2.586 5.768-5.766 0-3.18-2.587-5.765-5.773-5.765zm3.364 8.163c-.144.405-.837.774-1.17.824-.312.045-.634.055-1.921-.479-1.503-.623-2.47-2.148-2.545-2.247-.075-.1-1.01-1.344-1.01-2.564 0-1.22.639-1.82.866-2.066.227-.247.498-.309.664-.309.166 0 .332.002.477.01.155.008.363-.058.567.433.21.505.719 1.752.782 1.88.063.128.105.279.021.446-.084.167-.126.27-.25.417-.125.148-.263.33-.375.443-.125.125-.255.261-.11.51.145.249.645 1.066 1.385 1.725.952.848 1.755 1.111 2.004 1.236.249.125.395.104.541-.063.146-.167.625-.729.791-.979.166-.25.332-.208.562-.125.229.083 1.458.687 1.708.812.25.125.417.188.479.292.062.104.062.604-.082 1.009z"/></svg>
          Chat WhatsApp
        </a>
        ${(typeof HavalandAuth !== 'undefined' && HavalandAuth.isAdmin()) ? `
          <button type="button" class="btn btn-secondary" style="flex: 1; min-width: 110px;" onclick="HavalandApp.closeModal('modal-detail-warga'); HavalandApp.openFormWargaModal('${w.id}')">
            Edit Data
          </button>
          <button type="button" class="btn btn-danger" style="flex: 0 0 auto;" onclick="HavalandApp.closeModal('modal-detail-warga'); HavalandApp.hapusWarga('${w.id}')">
            Hapus
          </button>
        ` : ''}
      </div>
    `;

    document.getElementById("modal-warga-body").innerHTML = bodyHtml;
    this.openModal("modal-detail-warga");
  },

  // =========================================================================
  // KONTAK DARURAT & ASPIRASI FASILITAS
  // =========================================================================
  renderKontak() {
    const container = document.getElementById("kontak-list-container");
    if (!container) return;

    const ea = HavalandUtils.escapeHtml.bind(HavalandUtils);
    const isAdmin = typeof HavalandAuth !== "undefined" && HavalandAuth.isAdmin();
    let html = "";

    HavalandData.profile.kontakDarurat.forEach((c, index) => {
      const telDigits = String(c.nomor || "").replace(/[^0-9]/g, "");
      const hasWa = !!c.wa;
      const primaryColsClass = hasWa ? "kontak-primary-pair" : "kontak-primary-single";

      html += `
        <div class="kontak-card-item">
          <div class="kontak-card-info">
            <div class="kontak-card-icon" aria-hidden="true">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/></svg>
            </div>
            <div class="kontak-card-text">
              <div class="kontak-card-title">${ea(c.nama)}</div>
              <div class="kontak-card-meta">
                <span>${ea(c.role)}</span>
                <span class="kontak-meta-sep" aria-hidden="true">•</span>
                <span class="kontak-card-number tabular-nums">${ea(c.nomor)}</span>
              </div>
            </div>
          </div>
          <div class="kontak-card-actions">
            <div class="kontak-actions-primary ${primaryColsClass}">
              <a href="tel:${telDigits}" class="btn btn-secondary btn-sm kontak-action-btn" title="Telepon Langsung">
                <svg class="w-3.5 h-3.5" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/></svg>
                <span>Panggil</span>
              </a>
              ${hasWa ? `
                <a href="https://wa.me/${encodeURIComponent(c.wa)}?text=Halo%20${encodeURIComponent(c.nama)},%20saya%20warga%20Havaland" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm kontak-action-btn" title="Chat WhatsApp">
                  <svg class="w-3.5 h-3.5" aria-hidden="true" fill="currentColor" viewBox="0 0 24 24"><path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.669-.699c.969.54 1.764.819 2.791.819h.005c3.18 0 5.767-2.586 5.768-5.766 0-3.18-2.587-5.765-5.773-5.765zm3.364 8.163c-.144.405-.837.774-1.17.824-.312.045-.634.055-1.921-.479-1.503-.623-2.47-2.148-2.545-2.247-.075-.1-1.01-1.344-1.01-2.564 0-1.22.639-1.82.866-2.066.227-.247.498-.309.664-.309.166 0 .332.002.477.01.155.008.363-.058.567.433.21.505.719 1.752.782 1.88.063.128.105.279.021.446-.084.167-.126.27-.25.417-.125.148-.263.33-.375.443-.125.125-.255.261-.11.51.145.249.645 1.066 1.385 1.725.952.848 1.755 1.111 2.004 1.236.249.125.395.104.541-.063.146-.167.625-.729.791-.979.166-.25.332-.208.562-.125.229.083 1.458.687 1.708.812.25.125.417.188.479.292.062.104.062.604-.082 1.009z"/></svg>
                  <span>WA</span>
                </a>
              ` : ""}
            </div>
            ${isAdmin ? `
              <div class="kontak-actions-admin">
                <button type="button" class="btn btn-secondary btn-sm kontak-admin-btn" onclick="HavalandApp.openFormKontakModal(${index})" title="Edit Kontak">
                  <span>Edit</span>
                </button>
                <button type="button" class="btn btn-outline-danger btn-sm kontak-admin-btn kontak-btn-hapus" onclick="HavalandApp.hapusKontak(${index})" title="Hapus Kontak">
                  <span>Hapus</span>
                </button>
              </div>
            ` : ""}
          </div>
        </div>
      `;
    });

    container.innerHTML = html;
  },

  renderAspirasi() {
    const container = document.getElementById("aspirasi-list-container");
    const list = Array.isArray(HavalandData.aspirasi) ? HavalandData.aspirasi : [];
    const badgeCount = document.getElementById("aspirasi-count-badge");
    if (badgeCount) badgeCount.textContent = `${list.length} Laporan`;

    if (container) {
      if (list.length === 0) {
        container.innerHTML = `
          <div class="aspirasi-empty-state">
            Belum ada laporan atau aspirasi fasilitas yang tercatat. Klik <strong>Kirim Laporan Baru</strong> untuk menyampaikan laporan fasilitas umum.
          </div>
        `;
      } else {
        let html = "";
        const ea = HavalandUtils.escapeHtml.bind(HavalandUtils);
        const canAdmin = typeof HavalandAuth !== 'undefined' && HavalandAuth.isAdmin();
        const canPengurus = typeof HavalandAuth !== 'undefined' && (canAdmin || HavalandAuth.isPengurus());
        list.forEach(a => {
          let badgeStatus = "badge-warning";
          if (a.status === "Selesai") badgeStatus = "badge-success";
          else if (a.status === "Diproses") badgeStatus = "badge-info";

          html += `
            <div class="aspirasi-card">
              <div class="aspirasi-card-top">
                <div class="aspirasi-badges">
                  <span class="badge ${badgeStatus}">${ea(a.status)}</span>
                  <span class="badge badge-purple">${ea(a.kategori)}</span>
                  <span class="aspirasi-date tabular-nums">${HavalandUtils.formatTanggalSingkat(a.tanggal)}</span>
                </div>
                <div class="aspirasi-actions">
                  <span class="aspirasi-urgency">Urgensi: ${ea(a.urgensi)}</span>
                  ${canPengurus ? `
                  <button type="button" class="btn btn-secondary btn-sm aspirasi-btn" onclick="HavalandApp.openEditAspirasiModal('${ea(a.id)}')" title="Edit / Tanggapi Laporan">
                    Edit & Tanggapi
                  </button>
                  ` : ''}
                  ${canAdmin ? `
                  <button type="button" class="btn btn-outline-danger btn-sm aspirasi-btn" onclick="HavalandApp.hapusAspirasi('${ea(a.id)}')" title="Hapus Aspirasi (Admin RT)">
                    Hapus
                  </button>
                  ` : ''}
                </div>
              </div>

              <h4 class="aspirasi-title">${ea(a.judul)}</h4>
              <div class="aspirasi-reporter">Oleh: <strong>${ea(a.pelapor)}</strong></div>

              <div class="aspirasi-reply">
                <strong>Tanggapan Pengurus RT:</strong> ${ea(a.tanggapan)}
              </div>
            </div>
          `;
        });
        container.innerHTML = html;
      }
    }

    if (typeof HavalandProposals !== "undefined") {
      HavalandProposals.renderSlider();
    }
  },

  async handleKirimAspirasi(event) {
    event.preventDefault();
    if (!HavalandAuth.isLoggedIn()) {
      HavalandUtils.showToast("Akses Masuk Diperlukan", "Anda dalam Mode Tamu. Silakan masuk akun warga terlebih dahulu untuk mengirim aspirasi.", "warning");
      HavalandAuth.openLoginModal();
      return;
    }

    const user = HavalandAuth.getCurrentUser();
    const nama = document.getElementById("asp-nama").value.trim();
    const kategori = document.getElementById("asp-kategori").value;
    const urgensi = document.getElementById("asp-urgensi").value;
    const isi = document.getElementById("asp-isi").value.trim();

    if (!nama || !isi) return;

    const newAspirasi = {
      id: `ASP-${Date.now().toString().slice(-6)}`,
      pelapor: nama,
      kategori: kategori,
      judul: isi,
      tanggal: this.getLocalTodayISO ? this.getLocalTodayISO() : new Date().toISOString().slice(0, 10),
      status: "Diproses",
      tanggapan: "Laporan telah diterima sistem dan segera diteruskan ke Seksi terkait.",
      urgensi: urgensi,
      createdBy: `${user.nama} (${user.role})`
    };

    HavalandData.aspirasi.unshift(newAspirasi);
    HavalandUtils.saveStorage("custom_aspirasi_v2", HavalandData.aspirasi);
    HavalandUtils.saveStorage("custom_aspirasi", HavalandData.aspirasi);

    this.renderAspirasi();
    this.closeModal("modal-aspirasi");
    document.getElementById("form-aspirasi").reset();

    if (typeof HavalandBackup !== "undefined") HavalandBackup.autoSnapshot();
    HavalandUtils.showToast("Laporan Terkirim", "Terima kasih, aspirasi fasilitas Anda telah dicatat pengurus RT!", "success");

    this.syncCloudMutation("/api/aspirasi", "POST", newAspirasi)
      .then(res => { if (res && (res.unauthorized || res.error)) this.fetchCloudData(false); });
  },

  hapusAspirasi(aspId) {
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Administrator RT yang dapat menghapus catatan aspirasi.", "error");
      return;
    }
    const user = HavalandAuth.getCurrentUser();
    if (!confirm(`Hapus catatan aspirasi ${aspId}? Tindakan ini akan dicatat atas nama ${user.nama}.`)) return;

    HavalandData.aspirasi = HavalandData.aspirasi.filter(a => a.id !== aspId);
    HavalandUtils.saveStorage("custom_aspirasi_v2", HavalandData.aspirasi);
    HavalandUtils.saveStorage("custom_aspirasi", HavalandData.aspirasi);
    this.renderAspirasi();
    if (typeof HavalandBackup !== "undefined") HavalandBackup.autoSnapshot();
    HavalandUtils.showToast("Aspirasi Dihapus", `Laporan ${aspId} berhasil dihapus oleh ${user.nama}`, "info");
    this.syncCloudMutation("/api/aspirasi", "DELETE", { id: aspId })
      .then(res => { if (res && (res.unauthorized || res.error)) this.fetchCloudData(false); });
  },

  // =========================================================================
  // CRUD LENGKAP ADMINISTRATOR RT: DATA WARGA
  // =========================================================================
  openFormWargaModal(wargaId = null) {
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Administrator RT yang dapat mengelola data kependudukan warga.", "error");
      return;
    }
    const modalTitle = document.getElementById("modal-form-warga-title");
    const idInput = document.getElementById("form-warga-id");
    const blokInput = document.getElementById("form-warga-blok");
    const namaInput = document.getElementById("form-warga-nama");
    const clusterInput = document.getElementById("form-warga-cluster");
    const hunianInput = document.getElementById("form-warga-hunian");
    const jabatanInput = document.getElementById("form-warga-jabatan");
    const jiwaInput = document.getElementById("form-warga-jiwa");
    const kontakInput = document.getElementById("form-warga-kontak");
    const platInput = document.getElementById("form-warga-plat");
    const iuranInput = document.getElementById("form-warga-iuran");
    const terakhirInput = document.getElementById("form-warga-terakhir");

    if (wargaId) {
      const w = HavalandData.warga.find(item => item.id === wargaId);
      if (!w) return;
      if (modalTitle) modalTitle.textContent = `Edit Data Warga: ${w.blok} - ${w.namaKK}`;
      if (idInput) idInput.value = w.id;
      if (blokInput) blokInput.value = w.blok;
      if (namaInput) namaInput.value = w.namaKK;
      if (clusterInput) clusterInput.value = w.cluster || `Blok ${w.blok.charAt(0)} (Jl. Havaland)`;
      if (hunianInput) hunianInput.value = w.statusHunian || "Tetap";
      if (jabatanInput) jabatanInput.value = w.jabatan || "Warga";
      if (jiwaInput) jiwaInput.value = w.jumlahJiwa || 3;
      if (kontakInput) kontakInput.value = w.kontak || "-";
      if (platInput) platInput.value = Array.isArray(w.platKendaraan) ? w.platKendaraan.filter(p => p !== "-").join(", ") : "";
      if (iuranInput) iuranInput.value = w.iuranBulanIni ? "Lunas" : "Belum";
      if (terakhirInput) terakhirInput.value = w.terakhirBayar || "September 2026";
    } else {
      if (modalTitle) modalTitle.textContent = "Tambah Data Warga Baru";
      if (idInput) idInput.value = "";
      document.getElementById("form-data-warga").reset();
      if (clusterInput) clusterInput.value = "Blok D (Jl. Havaland)";
      if (jabatanInput) jabatanInput.value = "Warga";
      if (jiwaInput) jiwaInput.value = "3";
      if (terakhirInput) terakhirInput.value = "September 2026";
    }

    this.openModal("modal-form-warga");
  },

  simpanDataWarga(event) {
    event.preventDefault();
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Administrator RT yang dapat menyimpan perubahan data warga.", "error");
      return;
    }

    const idVal = document.getElementById("form-warga-id").value.trim();
    const blokVal = document.getElementById("form-warga-blok").value.trim().toUpperCase();
    const namaVal = document.getElementById("form-warga-nama").value.trim();
    const clusterVal = document.getElementById("form-warga-cluster").value.trim() || `Blok ${blokVal.charAt(0)} (Jl. Havaland)`;
    const hunianVal = document.getElementById("form-warga-hunian").value;
    const jabatanVal = document.getElementById("form-warga-jabatan").value.trim() || "Warga";
    const jiwaVal = parseInt(document.getElementById("form-warga-jiwa").value, 10) || 1;
    const kontakVal = document.getElementById("form-warga-kontak").value.trim() || "-";
    const platRaw = document.getElementById("form-warga-plat").value.trim();
    const platArray = platRaw ? platRaw.split(",").map(p => p.trim()).filter(p => p.length > 0) : ["-"];
    const iuranVal = document.getElementById("form-warga-iuran").value;
    const terakhirVal = document.getElementById("form-warga-terakhir").value.trim() || "September 2026";

    const isLunas = iuranVal === "Lunas";

    let savedWarga = null;
    let isEdit = false;

    if (idVal) {
      // Edit data yang sudah ada
      const idx = HavalandData.warga.findIndex(w => w.id === idVal);
      if (idx !== -1) {
        HavalandData.warga[idx] = {
          ...HavalandData.warga[idx],
          blok: blokVal,
          namaKK: namaVal,
          cluster: clusterVal,
          statusHunian: hunianVal,
          jabatan: jabatanVal,
          jumlahJiwa: jiwaVal,
          kontak: kontakVal,
          platKendaraan: platArray,
          statusIuran: iuranVal,
          iuranBulanIni: isLunas,
          terakhirBayar: terakhirVal
        };
        savedWarga = HavalandData.warga[idx];
        isEdit = true;
      }
      HavalandUtils.showToast("Data Diperbarui", `Data warga ${blokVal} (${namaVal}) berhasil diperbarui!`, "success");
    } else {
      // Tambah warga baru
      let newId = `W-${blokVal.replace(/[^a-zA-Z0-9]/g, '') || Date.now().toString(36)}`;
      if (HavalandData.warga.some(w => w.id === newId)) {
        newId = `${newId}-${Date.now().toString().slice(-3)}`;
      }
      const newWarga = {
        id: newId,
        blok: blokVal,
        cluster: clusterVal,
        namaKK: namaVal,
        statusHunian: hunianVal,
        jabatan: jabatanVal,
        jumlahJiwa: jiwaVal,
        kontak: kontakVal,
        platKendaraan: platArray,
        statusIuran: iuranVal,
        iuranBulanIni: isLunas,
        terakhirBayar: terakhirVal
      };
      HavalandData.warga.push(newWarga);
      savedWarga = newWarga;
      HavalandUtils.showToast("Warga Ditambahkan", `Warga baru ${blokVal} (${namaVal}) berhasil ditambahkan ke direktori!`, "success");
    }

    // Perbarui statistik kas summary
    if (HavalandData.kasSummary) {
      HavalandData.kasSummary.totalKK = HavalandData.warga.length;
      HavalandData.kasSummary.wargaSudahBayar = HavalandData.warga.filter(w => w.iuranBulanIni).length;
    }

    HavalandUtils.saveStorage("custom_warga_v2", HavalandData.warga);
    this.closeModal("modal-form-warga");
    this.filterWarga();
    this.renderKPIs();
    if (typeof HavalandBackup !== "undefined") HavalandBackup.autoSnapshot();
    if (savedWarga) {
      this.syncCloudMutation("/api/warga", isEdit ? "PUT" : "POST", savedWarga);
    }
  },

  hapusWarga(wargaId) {
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Administrator RT yang dapat menghapus data warga.", "error");
      return;
    }
    const w = HavalandData.warga.find(item => item.id === wargaId);
    if (!w) return;

    if (!confirm(`Yakin ingin menghapus data warga ${w.blok} - ${w.namaKK}? Data akan dihapus dari direktori perumahan.`)) return;

    HavalandData.warga = HavalandData.warga.filter(item => item.id !== wargaId);
    if (HavalandData.kasSummary) {
      HavalandData.kasSummary.totalKK = HavalandData.warga.length;
      HavalandData.kasSummary.wargaSudahBayar = HavalandData.warga.filter(w => w.iuranBulanIni).length;
    }

    HavalandUtils.saveStorage("custom_warga_v2", HavalandData.warga);
    this.filterWarga();
    this.renderKPIs();
    if (typeof HavalandBackup !== "undefined") HavalandBackup.autoSnapshot();
    HavalandUtils.showToast("Warga Dihapus", `Data warga ${w.blok} (${w.namaKK}) berhasil dihapus.`, "info");
    this.syncCloudMutation("/api/warga", "DELETE", { id: wargaId });
  },

  // =========================================================================
  // CRUD LENGKAP ADMINISTRATOR RT: DIREKTORI KONTAK DARURAT & PENTING
  // =========================================================================
  openFormKontakModal(index = -1) {
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Administrator RT yang dapat mengelola direktori kontak darurat.", "error");
      return;
    }
    const modalTitle = document.getElementById("modal-form-kontak-title");
    const idxInput = document.getElementById("form-kontak-index");
    const namaInput = document.getElementById("form-kontak-nama");
    const roleInput = document.getElementById("form-kontak-role");
    const nomorInput = document.getElementById("form-kontak-nomor");
    const waInput = document.getElementById("form-kontak-wa");

    if (index >= 0 && HavalandData.profile.kontakDarurat[index]) {
      const c = HavalandData.profile.kontakDarurat[index];
      if (modalTitle) modalTitle.textContent = `Edit Kontak: ${c.nama}`;
      if (idxInput) idxInput.value = index;
      if (namaInput) namaInput.value = c.nama;
      if (roleInput) roleInput.value = c.role;
      if (nomorInput) nomorInput.value = c.nomor;
      if (waInput) waInput.value = c.wa || "";
    } else {
      if (modalTitle) modalTitle.textContent = "Tambah Kontak Darurat Baru";
      if (idxInput) idxInput.value = "";
      document.getElementById("form-data-kontak").reset();
    }

    this.openModal("modal-form-kontak");
  },

  simpanKontak(event) {
    event.preventDefault();
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Administrator RT yang dapat menyimpan kontak.", "error");
      return;
    }

    const idxVal = document.getElementById("form-kontak-index").value;
    const namaVal = document.getElementById("form-kontak-nama").value.trim();
    const roleVal = document.getElementById("form-kontak-role").value.trim();
    const nomorVal = document.getElementById("form-kontak-nomor").value.trim();
    const waVal = document.getElementById("form-kontak-wa").value.trim().replace(/[^0-9]/g, '');

    const idxParsed = idxVal !== "" ? parseInt(idxVal, 10) : NaN;
    const existing = (!isNaN(idxParsed) && HavalandData.profile.kontakDarurat[idxParsed])
      ? HavalandData.profile.kontakDarurat[idxParsed]
      : null;

    const contactObj = {
      id: (existing && existing.id) ? existing.id : `KTK-${Date.now().toString().slice(-6)}`,
      nama: namaVal,
      role: roleVal,
      nomor: nomorVal,
      wa: waVal,
      icon: (existing && existing.icon) ? existing.icon : "phone"
    };

    const isCloudUpdate = !!(existing && existing.id);
    if (existing) {
      HavalandData.profile.kontakDarurat[idxParsed] = contactObj;
      HavalandUtils.showToast("Kontak Diperbarui", `Kontak "${namaVal}" berhasil diperbarui!`, "success");
    } else {
      HavalandData.profile.kontakDarurat.push(contactObj);
      HavalandUtils.showToast("Kontak Ditambahkan", `Kontak baru "${namaVal}" berhasil ditambahkan!`, "success");
    }

    HavalandUtils.saveStorage("custom_kontak_v1", HavalandData.profile.kontakDarurat);
    this.closeModal("modal-form-kontak");
    this.renderKontak();
    if (typeof HavalandBackup !== "undefined") HavalandBackup.autoSnapshot();
    this.syncCloudMutation("/api/kontak", isCloudUpdate ? "PUT" : "POST", contactObj);
  },

  hapusKontak(index) {
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Administrator RT yang dapat menghapus kontak.", "error");
      return;
    }
    const c = HavalandData.profile.kontakDarurat[index];
    if (!c) return;

    if (!confirm(`Hapus kontak "${c.nama}" (${c.role}) dari daftar nomor penting Havaland?`)) return;

    HavalandData.profile.kontakDarurat.splice(index, 1);
    HavalandUtils.saveStorage("custom_kontak_v1", HavalandData.profile.kontakDarurat);
    this.renderKontak();
    if (typeof HavalandBackup !== "undefined") HavalandBackup.autoSnapshot();
    HavalandUtils.showToast("Kontak Dihapus", `Kontak "${c.nama}" telah dihapus.`, "info");
    if (c.id) {
      this.syncCloudMutation("/api/kontak", "DELETE", { id: c.id });
    }
  },

  // =========================================================================
  // CRUD LENGKAP ADMINISTRATOR RT & PENGURUS: EDIT & TANGGAPI ASPIRASI
  // =========================================================================
  openEditAspirasiModal(aspId) {
    if (!HavalandAuth.isAdmin() && !HavalandAuth.isPengurus()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Administrator atau Pengurus RT yang dapat mengedit/menanggapi laporan.", "error");
      return;
    }
    const a = HavalandData.aspirasi.find(item => item.id === aspId);
    if (!a) return;

    document.getElementById("edit-asp-id").value = a.id;
    document.getElementById("edit-asp-pelapor").value = a.pelapor;
    document.getElementById("edit-asp-kategori").value = a.kategori;
    document.getElementById("edit-asp-judul").value = a.judul;
    document.getElementById("edit-asp-status").value = a.status;
    document.getElementById("edit-asp-urgensi").value = a.urgensi;
    document.getElementById("edit-asp-tanggapan").value = a.tanggapan || "";

    this.openModal("modal-edit-aspirasi");
  },

  simpanEditAspirasi(event) {
    event.preventDefault();
    if (!HavalandAuth.isAdmin() && !HavalandAuth.isPengurus()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Administrator atau Pengurus RT yang dapat menyimpan tanggapan aspirasi.", "error");
      return;
    }

    const aspId = document.getElementById("edit-asp-id").value;
    const a = HavalandData.aspirasi.find(item => item.id === aspId);
    if (!a) return;

    a.pelapor = document.getElementById("edit-asp-pelapor").value.trim();
    a.kategori = document.getElementById("edit-asp-kategori").value;
    a.judul = document.getElementById("edit-asp-judul").value.trim();
    a.status = document.getElementById("edit-asp-status").value;
    a.urgensi = document.getElementById("edit-asp-urgensi").value;
    a.tanggapan = document.getElementById("edit-asp-tanggapan").value.trim();

    HavalandUtils.saveStorage("custom_aspirasi_v2", HavalandData.aspirasi);
    HavalandUtils.saveStorage("custom_aspirasi", HavalandData.aspirasi);
    this.closeModal("modal-edit-aspirasi");
    this.renderAspirasi();
    if (typeof HavalandBackup !== "undefined") HavalandBackup.autoSnapshot();
    HavalandUtils.showToast("Laporan Diperbarui", `Status laporan "${a.judul.slice(0, 30)}..." berhasil diperbarui ke "${a.status}"!`, "success");
    this.syncCloudMutation("/api/aspirasi", "PUT", a);
  },

  // =========================================================================
  // CRUD KHUSUS ADMINISTRATOR RT: EDIT AGENDA / KEGIATAN WARGA
  // =========================================================================
  openEditKegiatanModal(kegId) {
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Administrator RT yang dapat mengedit agenda kegiatan.", "error");
      return;
    }
    const k = HavalandData.kegiatan.find(item => item.id === kegId);
    if (!k) return;

    const validCategories = ["Guyupan", "Kebersihan", "Olahraga", "Keagamaan", "Pertemuan"];
    const normalizedKategori = validCategories.includes(k.kategori) ? k.kategori : "Guyupan";

    document.getElementById("edit-keg-id").value = k.id;
    document.getElementById("edit-keg-judul").value = k.judul;
    document.getElementById("edit-keg-kategori").value = normalizedKategori;
    document.getElementById("edit-keg-tipe").value = k.tipe || "Rutin";
    document.getElementById("edit-keg-waktu").value = k.waktuNext || k.frekuensi;
    document.getElementById("edit-keg-lokasi").value = k.lokasi;
    document.getElementById("edit-keg-koordinator").value = k.koordinator || "";
    document.getElementById("edit-keg-badge").value = k.statusBadge || "";
    document.getElementById("edit-keg-deskripsi").value = k.deskripsi || "";

    this.openModal("modal-edit-kegiatan");
  },

  handleEditKegiatan(event) {
    event.preventDefault();
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Administrator RT yang dapat mengedit agenda kegiatan.", "error");
      return;
    }

    const kegId = document.getElementById("edit-keg-id").value;
    const k = HavalandData.kegiatan.find(item => item.id === kegId);
    if (!k) return;

    k.judul = document.getElementById("edit-keg-judul").value.trim();
    k.kategori = document.getElementById("edit-keg-kategori").value;
    k.tipe = document.getElementById("edit-keg-tipe").value;
    k.waktuNext = document.getElementById("edit-keg-waktu").value.trim();
    k.lokasi = document.getElementById("edit-keg-lokasi").value.trim();
    k.koordinator = document.getElementById("edit-keg-koordinator").value.trim();
    k.statusBadge = document.getElementById("edit-keg-badge").value.trim();
    k.deskripsi = document.getElementById("edit-keg-deskripsi").value.trim();

    HavalandUtils.saveStorage("custom_kegiatan_v2", HavalandData.kegiatan);
    this.closeModal("modal-edit-kegiatan");
    this.renderKegiatan(this.currentKegiatanFilter || "semua");
    this.renderBerandaHighlights();
    if (typeof HavalandBackup !== "undefined") HavalandBackup.autoSnapshot();
    HavalandUtils.showToast("Agenda Diperbarui", `Agenda "${k.judul}" berhasil diperbarui!`, "success");
    this.syncCloudMutation("/api/kegiatan", "PUT", k);
  },

  // =========================================================================
  // CRUD LENGKAP ADMINISTRATOR RT & BENDAHARA: EDIT TRANSAKSI KAS (TERMASUK BACKDATE)
  // =========================================================================
  async openEditTransaksiModal(trxId, e) {
    if (e) e.stopPropagation();
    if (!HavalandAuth.isFinanceManager()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Administrator RT atau Bendahara RT yang dapat mengedit transaksi kas.", "error");
      return;
    }
    const t = HavalandData.transaksi.find(item => item.id === trxId);
    if (!t) return;

    this._editingTrxId = t.id;
    this._editingTrxWasBackdate = Boolean(t.isBackdate);
    document.getElementById("edit-trx-id").value = t.id;
    document.getElementById("edit-trx-tanggal").value = t.tanggal;
    document.getElementById("edit-trx-jenis").value = t.jenis;
    document.getElementById("edit-trx-kategori").value = t.kategori;
    document.getElementById("edit-trx-nominal").value = HavalandUtils.formatRupiahInputVal(t.nominal);
    document.getElementById("edit-trx-uraian").value = t.uraian;
    document.getElementById("edit-trx-metode").value = t.metode;
    document.getElementById("edit-trx-pj").value = t.pj;
    const buktiEditEl = document.getElementById("edit-trx-bukti");
    if (buktiEditEl) buktiEditEl.value = (t.bukti && t.bukti !== "-") ? t.bukti : "";
    document.getElementById("edit-trx-catatan").value = t.catatan || "";
    this.setTrxPhotoPreview("edit", t.buktiFoto || "");

    const chk = document.getElementById("edit-trx-is-backdate");
    if (chk) {
      chk.checked = Boolean(t.isBackdate || (t.tanggal && t.tanggal < this.getLocalTodayISO()));
    }
    this.updateBackdatePreview("edit", true);

    this.openModal("modal-edit-transaksi");

    // Jika foto tersimpan lazy di server, muat otomatis untuk pratinjau Edit
    if (t.hasBuktiFoto && !t.buktiFoto && this.isCloudConnected) {
      try {
        const res = await fetch(`/api/transaksi?id=${encodeURIComponent(t.id)}`, { cache: "no-store" });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json && json.success && json.data && this.isValidPhotoSrc(json.data.buktiFoto)) {
          t.buktiFoto = json.data.buktiFoto;
          const modalOpen = document.getElementById("modal-edit-transaksi")?.classList.contains("active");
          if (modalOpen && this._editingTrxId === t.id && !document.getElementById("edit-trx-bukti-foto-input")?.files?.length) {
            this.setTrxPhotoPreview("edit", t.buktiFoto);
          }
        }
      } catch (_) { }
    }
  },

  async handleEditTransaksi(event) {
    event.preventDefault();
    if (!HavalandAuth.isFinanceManager()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Administrator RT atau Bendahara RT yang dapat mengedit transaksi kas.", "error");
      return;
    }

    const trxId = document.getElementById("edit-trx-id").value;
    const t = HavalandData.transaksi.find(item => item.id === trxId);
    if (!t) return;

    const user = HavalandAuth.getCurrentUser();
    const prevTanggal = t.tanggal;
    const tanggal = document.getElementById("edit-trx-tanggal").value;
    const explicitBackdate = Boolean(document.getElementById("edit-trx-is-backdate")?.checked);
    const movedBackward = Boolean(tanggal && prevTanggal && tanggal < prevTanggal);
    const bdMeta = this.buildBackdateMeta(tanggal, explicitBackdate || movedBackward, t, true);

    t.tanggal = tanggal;
    t.jenis = document.getElementById("edit-trx-jenis").value;
    t.kategori = document.getElementById("edit-trx-kategori").value.trim();
    t.nominal = HavalandUtils.parseRupiahInput(document.getElementById("edit-trx-nominal").value);
    t.uraian = document.getElementById("edit-trx-uraian").value.trim();
    t.metode = document.getElementById("edit-trx-metode").value.trim();
    t.pj = document.getElementById("edit-trx-pj").value.trim();
    t.bukti = document.getElementById("edit-trx-bukti")?.value.trim() || "-";
    t.buktiFoto = (document.getElementById("edit-trx-bukti-foto")?.value || "").trim();
    t.hasBuktiFoto = Boolean(t.buktiFoto);
    t.catatan = document.getElementById("edit-trx-catatan").value.trim();
    t.isBackdate = bdMeta.isBackdate;
    t.recordedDate = bdMeta.recordedDate;
    t.backdateNote = bdMeta.backdateNote;
    t.updatedAt = new Date().toISOString();
    t.updatedBy = user ? `${user.nama} (${user.role})` : "Admin / Bendahara";

    this.sortTransaksiList();
    HavalandUtils.saveStorage("custom_transaksi_v2", HavalandData.transaksi);
    this.recalculateSummary();
    this.ensureDatePresetCovers(t.tanggal);
    this.closeModal("modal-edit-transaksi");
    this.renderKPIs();
    this.renderMiniChart();
    this.renderExpenseAllocations();
    this.filterTransaksi();
    this.renderBerandaHighlights();
    if (typeof HavalandBackup !== "undefined") HavalandBackup.autoSnapshot();

    HavalandUtils.showToast(
      t.isBackdate ? "Transaksi Backdate Diperbarui" : "Transaksi Diperbarui",
      t.isBackdate ? `${t.id} diperbarui dengan catatan Input Backdate.` : `Catatan transaksi ${t.id} berhasil diperbarui!`,
      "success"
    );

    const syncRes = await this.syncCloudMutation("/api/transaksi", "PUT", t);
    if (syncRes && syncRes.ok && syncRes.json && syncRes.json.data) {
      t.buktiFoto = syncRes.json.data.buktiFoto || "";
      t.hasBuktiFoto = Boolean(syncRes.json.data.hasBuktiFoto || t.buktiFoto);
      HavalandUtils.saveStorage("custom_transaksi_v2", HavalandData.transaksi);
      this.filterTransaksi();
      this.renderBerandaHighlights();
    }
  },

  // =========================================================================
  // TAMBAH & KELOLA TRANSAKSI KAS (KHUSUS ADMIN RT & BENDAHARA, SUPPORT BACKDATE)
  // =========================================================================
  openTambahTransaksiModal() {
    if (!HavalandAuth.isLoggedIn()) {
      HavalandUtils.showToast("Akses Diperlukan", "Pencatatan buku kas hanya tersedia untuk Admin RT dan Bendahara RT. Silakan masuk terlebih dahulu.", "info");
      HavalandAuth.openLoginModal();
      return;
    }
    if (!HavalandAuth.isFinanceManager()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Administrator RT atau Bendahara RT yang dapat memperbarui keuangan kas.", "warning");
      return;
    }
    const user = HavalandAuth.getCurrentUser();
    const pjInput = document.getElementById("new-trx-pj");
    if (pjInput && user) {
      pjInput.value = `${user.nama} (${user.role})`;
    }
    const tanggalEl = document.getElementById("new-trx-tanggal");
    if (tanggalEl) tanggalEl.value = this.getLocalTodayISO();
    const chk = document.getElementById("new-trx-is-backdate");
    if (chk) chk.checked = false;
    const buktiEl = document.getElementById("new-trx-bukti");
    if (buktiEl) buktiEl.value = "";
    const catEl = document.getElementById("new-trx-catatan");
    if (catEl) catEl.value = "";
    this.clearTrxPhoto("new");
    this.updateBackdatePreview("new", true);
    this.openModal("modal-tambah-trx");
  },

  async handleTambahTransaksi(event) {
    event.preventDefault();
    if (!HavalandAuth.isLoggedIn()) {
      HavalandUtils.showToast("Akses Masuk Diperlukan", "Silakan masuk akun Admin RT atau Bendahara terlebih dahulu untuk mencatat transaksi.", "warning");
      HavalandAuth.openLoginModal();
      return;
    }
    if (!HavalandAuth.isFinanceManager()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Administrator RT atau Bendahara RT yang dapat memperbarui keuangan kas.", "warning");
      return;
    }
    const user = HavalandAuth.getCurrentUser();
    const jenis = document.getElementById("new-trx-jenis").value;
    const tanggal = document.getElementById("new-trx-tanggal").value;
    const kategori = document.getElementById("new-trx-kategori").value;
    const uraian = document.getElementById("new-trx-uraian").value.trim();
    const nominal = HavalandUtils.parseRupiahInput(document.getElementById("new-trx-nominal").value);
    const metode = document.getElementById("new-trx-metode").value;
    const pj = document.getElementById("new-trx-pj").value.trim();
    const bukti = document.getElementById("new-trx-bukti").value.trim() || "-";
    const buktiFoto = (document.getElementById("new-trx-bukti-foto")?.value || "").trim();
    const customCatatan = (document.getElementById("new-trx-catatan")?.value || "").trim();
    const explicitBackdate = Boolean(document.getElementById("new-trx-is-backdate")?.checked);

    if (!uraian || isNaN(nominal) || nominal <= 0) {
      HavalandUtils.showToast("Gagal", "Mohon isi uraian dan nominal yang valid", "error");
      return;
    }

    const pencatatInfo = user ? `${user.nama} (${user.role})` : "Admin / Bendahara RT 04";
    const bdMeta = this.buildBackdateMeta(tanggal, explicitBackdate, null, false);
    const suffixNum = String(Date.now()).slice(-4);

    const newTrx = {
      id: `TRX-${tanggal.replace(/-/g, '').slice(0, 6)}-${suffixNum}`,
      tanggal: tanggal,
      jenis: jenis,
      kategori: kategori,
      uraian: uraian,
      nominal: nominal,
      metode: metode,
      pj: pj,
      bukti: bukti,
      buktiFoto: buktiFoto,
      hasBuktiFoto: Boolean(buktiFoto),
      status: "Verified",
      createdBy: pencatatInfo,
      createdAt: new Date().toISOString(),
      recordedDate: bdMeta.recordedDate,
      isBackdate: bdMeta.isBackdate,
      backdateNote: bdMeta.backdateNote,
      catatan: customCatatan
    };

    HavalandData.transaksi.unshift(newTrx);
    this.sortTransaksiList();
    HavalandUtils.saveStorage("custom_transaksi_v2", HavalandData.transaksi);

    this.recalculateSummary();
    this.ensureDatePresetCovers(newTrx.tanggal);
    this.renderKPIs();
    this.renderMiniChart();
    this.renderExpenseAllocations();
    this.filterTransaksi();
    this.renderBerandaHighlights();

    this.closeModal("modal-tambah-trx");
    document.getElementById("form-tambah-trx").reset();
    this.clearTrxPhoto("new");
    const banner = document.getElementById("new-trx-backdate-banner");
    if (banner) banner.style.display = "none";

    // Trigger auto snapshot backup jika aktif
    if (typeof HavalandBackup !== "undefined") {
      HavalandBackup.autoSnapshot();
    }

    HavalandUtils.showToast(
      newTrx.isBackdate ? "Transaksi Backdate Dicatat" : "Berhasil Dicatat",
      newTrx.isBackdate
        ? `Transaksi ${newTrx.id} dicatat sebagai Input Backdate oleh ${pencatatInfo}!`
        : `Transaksi ${newTrx.id} dicatat oleh ${pencatatInfo}!`,
      "success"
    );

    const syncRes = await this.syncCloudMutation("/api/transaksi", "POST", newTrx);
    if (syncRes && syncRes.ok && syncRes.json && syncRes.json.data) {
      newTrx.buktiFoto = syncRes.json.data.buktiFoto || "";
      newTrx.hasBuktiFoto = Boolean(syncRes.json.data.hasBuktiFoto || newTrx.buktiFoto);
      HavalandUtils.saveStorage("custom_transaksi_v2", HavalandData.transaksi);
      this.filterTransaksi();
      this.renderBerandaHighlights();
    }
  },

  hapusTransaksi(trxId, e) {
    if (e) e.stopPropagation();
    if (!HavalandAuth.isLoggedIn()) {
      HavalandUtils.showToast("Akses Terbatas", "Anda dalam Mode Tamu (Hanya Lihat). Silakan masuk sebagai Admin atau Bendahara untuk menghapus transaksi kas.", "warning");
      HavalandAuth.openLoginModal();
      return;
    }
    if (!HavalandAuth.isFinanceManager()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Administrator RT atau Bendahara RT yang dapat menghapus transaksi buku kas.", "warning");
      return;
    }
    const user = HavalandAuth.getCurrentUser();
    if (!confirm(`Hapus catatan transaksi ${trxId}? Tindakan ini akan dicatat atas nama ${user.nama}.`)) return;

    HavalandData.transaksi = HavalandData.transaksi.filter(t => t.id !== trxId);
    HavalandUtils.saveStorage("custom_transaksi_v2", HavalandData.transaksi);
    this.recalculateSummary();
    this.renderKPIs();
    this.renderMiniChart();
    this.renderExpenseAllocations();
    this.filterTransaksi();
    this.renderBerandaHighlights();
    if (typeof HavalandBackup !== "undefined") HavalandBackup.autoSnapshot();
    HavalandUtils.showToast("Dihapus", `Transaksi ${trxId} berhasil dihapus oleh ${user.nama}`, "info");
    this.syncCloudMutation("/api/transaksi", "DELETE", { id: trxId });
  },

  // =========================================================================
  // TAMBAH & KELOLA AGENDA GUYUPAN / KEGIATAN (KHUSUS ADMIN RT)
  // =========================================================================
  openTambahKegiatanModal() {
    if (!HavalandAuth.isLoggedIn()) {
      HavalandUtils.showToast("Akses Masuk Diperlukan", "Pengisian agenda hanya tersedia untuk Admin RT. Silakan masuk sebagai Admin terlebih dahulu.", "info");
      HavalandAuth.openLoginModal();
      return;
    }
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Khusus Admin RT", "Penambahan maupun pengelolaan agenda kegiatan hanya dapat dilakukan oleh Administrator RT.", "warning");
      return;
    }
    // Penanggung Jawab sengaja dibiarkan kosong: opsional, diisi hanya bila perlu.
    const pjInput = document.getElementById("keg-pj");
    if (pjInput) pjInput.value = "";
    // Tanggal lampau dilarang dipilih; jam memakai pemilih 24-jam.
    const tglInput = document.getElementById("keg-jadwal");
    if (tglInput) {
      tglInput.min = this.getLocalTodayISO();
      tglInput.value = "";
    }
    this.onKegDateChange();
    this.resetTimeRangePicker(true);
    this.openModal("modal-tambah-kegiatan");
  },

  // ===== Pemilih Tanggal & Jam Agenda (24 jam, anti tanggal lampau) =====
  formatAgendaTanggal(iso) {
    const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return "";
    const d = new Date(`${iso}T00:00:00`);
    if (isNaN(d.getTime())) return "";
    return `${HARI[d.getDay()]}, ${HavalandUtils.formatTanggalSingkat(iso)}`;
  },

  onKegDateChange() {
    const el = document.getElementById("keg-jadwal");
    const hint = document.getElementById("keg-jadwal-hint");
    if (!el || !hint) return;
    const today = this.getLocalTodayISO();
    if (el.value && el.value < today) {
      el.value = "";
      hint.textContent = "Tanggal lampau tidak bisa dipilih.";
      hint.classList.add("is-danger");
      return;
    }
    hint.classList.remove("is-danger");
    hint.textContent = el.value
      ? this.formatAgendaTanggal(el.value)
      : "Tanggal lampau tidak bisa dipilih.";
  },

  _timePick: { startHour: null, startMin: null, endHour: null, endMin: null },
  _timeColsReady: false,

  _initTimeCols() {
    if (this._timeColsReady) return;
    const isi = (el, maks) => {
      if (!el) return;
      let html = "";
      for (let v = 0; v <= maks; v++) {
        const s = String(v).padStart(2, "0");
        html += `<button type="button" class="time-item" data-val="${s}">${s}</button>`;
      }
      el.innerHTML = html;
      el.addEventListener("click", (e) => {
        const btn = e.target.closest(".time-item");
        if (!btn) return;
        this.pickTimePart(el.getAttribute("data-kind"), btn.getAttribute("data-val"));
      });
    };
    isi(document.getElementById("tp-start-hour"), 23);
    isi(document.getElementById("tp-start-min"), 59);
    isi(document.getElementById("tp-end-hour"), 23);
    isi(document.getElementById("tp-end-min"), 59);
    this._timeColsReady = true;
  },

  toggleTimeRangePicker() {
    const pop = document.getElementById("keg-time-popover");
    if (!pop) return;
    if (pop.hidden) this.openTimeRangePicker();
    else this.closeTimeRangePicker();
  },

  openTimeRangePicker() {
    this._initTimeCols();
    const pop = document.getElementById("keg-time-popover");
    const trigger = document.getElementById("keg-waktu-trigger");
    if (!pop) return;
    pop.hidden = false;
    if (trigger) trigger.setAttribute("aria-expanded", "true");
    this._syncTimeCols();
    this.updateTimePreview();
  },

  closeTimeRangePicker() {
    const pop = document.getElementById("keg-time-popover");
    const trigger = document.getElementById("keg-waktu-trigger");
    if (pop) pop.hidden = true;
    if (trigger) trigger.setAttribute("aria-expanded", "false");
  },

  pickTimePart(kind, val) {
    const tp = this._timePick;
    const keyMap = {
      "start-hour": "startHour", "start-min": "startMin",
      "end-hour": "endHour", "end-min": "endMin"
    };
    const key = keyMap[kind];
    if (!key) return;
    tp[key] = (tp[key] === val) ? null : val;
    // Memilih jam selesai tanpa jam mulai tidak masuk akal: isi mulai otomatis.
    if (kind.startsWith("end") && (tp.startHour === null)) {
      tp.startHour = tp.endHour;
      tp.startMin = tp.endMin;
    }
    this._syncTimeCols();
    this.updateTimePreview();
  },

  _syncTimeCols() {
    const tp = this._timePick;
    const map = {
      "tp-start-hour": tp.startHour, "tp-start-min": tp.startMin,
      "tp-end-hour": tp.endHour, "tp-end-min": tp.endMin
    };
    Object.keys(map).forEach(id => {
      const col = document.getElementById(id);
      if (!col) return;
      let activeEl = null;
      col.querySelectorAll(".time-item").forEach(item => {
        const aktif = item.getAttribute("data-val") === map[id];
        item.classList.toggle("is-active", aktif);
        if (aktif) activeEl = item;
      });
      if (activeEl && col.scrollTo) {
        col.scrollTo({ top: Math.max(0, activeEl.offsetTop - col.clientHeight / 2 + activeEl.clientHeight / 2), behavior: "smooth" });
      }
    });
  },

  _timeRangeText() {
    const tp = this._timePick;
    if (tp.startHour === null) return "";
    const mulai = `${tp.startHour}.${tp.startMin || "00"}`;
    if (tp.endHour === null) return `${mulai} WIB`;
    const selesai = `${tp.endHour}.${tp.endMin || "00"}`;
    return `${mulai} - ${selesai} WIB`;
  },

  _timeRangeInvalid() {
    const tp = this._timePick;
    if (tp.startHour === null || tp.endHour === null) return false;
    const m = (+tp.startHour) * 60 + (+(tp.startMin || 0));
    const n = (+tp.endHour) * 60 + (+(tp.endMin || 0));
    return n <= m;
  },

  updateTimePreview() {
    const el = document.getElementById("tp-preview");
    if (!el) return;
    const teks = this._timeRangeText();
    if (this._timeRangeInvalid()) {
      el.textContent = "Jam selesai harus setelah jam mulai";
      el.classList.add("is-danger");
    } else {
      el.textContent = teks || "--.-- WIB";
      el.classList.remove("is-danger");
    }
  },

  resetTimeRangePicker(silent = false) {
    this._timePick = { startHour: null, startMin: null, endHour: null, endMin: null };
    const hidden = document.getElementById("keg-waktu");
    if (hidden) hidden.value = "";
    const label = document.getElementById("keg-waktu-label");
    if (label) {
      label.textContent = "Pilih jam mulai - selesai";
      label.style.color = "var(--text-muted)";
    }
    this._syncTimeCols();
    this.updateTimePreview();
    if (!silent) this.closeTimeRangePicker();
  },

  applyTimeRangePicker() {
    const tp = this._timePick;
    if (tp.startHour === null) {
      HavalandUtils.showToast("Jam Belum Dipilih", "Pilih jam mulai (dan selesai bila perlu).", "warning");
      return;
    }
    if (this._timeRangeInvalid()) {
      HavalandUtils.showToast("Jam Tidak Valid", "Jam selesai harus setelah jam mulai.", "error");
      return;
    }
    const teks = this._timeRangeText().replace(" WIB", "");
    const hidden = document.getElementById("keg-waktu");
    if (hidden) hidden.value = teks;
    const label = document.getElementById("keg-waktu-label");
    if (label) {
      label.textContent = `${teks} WIB`;
      label.style.color = "var(--text-primary)";
    }
    this.closeTimeRangePicker();
  },

  handleTambahKegiatan(event) {
    event.preventDefault();
    if (!HavalandAuth.isLoggedIn()) {
      HavalandUtils.showToast("Akses Masuk Diperlukan", "Silakan masuk sebagai Admin RT terlebih dahulu untuk menambah agenda.", "warning");
      HavalandAuth.openLoginModal();
      return;
    }
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Khusus Admin RT", "Hanya Administrator RT yang dapat menambah agenda kegiatan.", "warning");
      return;
    }
    const user = HavalandAuth.getCurrentUser();
    const nama = document.getElementById("keg-nama").value.trim();
    const kategori = document.getElementById("keg-kategori").value;
    const status = document.getElementById("keg-status").value;
    const tanggalIso = document.getElementById("keg-jadwal").value;
    const waktu = document.getElementById("keg-waktu").value.trim();
    const lokasi = document.getElementById("keg-lokasi").value.trim();

    // Tanggal wajib hari ini atau setelahnya (validasi bentuk bebas ISBN browser).
    const today = this.getLocalTodayISO();
    if (!tanggalIso) {
      HavalandUtils.showToast("Tanggal Kosong", "Pilih hari & tanggal pelaksanaan.", "warning");
      return;
    }
    if (tanggalIso < today) {
      HavalandUtils.showToast("Tanggal Lampau", "Tanggal sudah lewat tidak bisa dipakai. Pilih hari ini atau tanggal mendatang.", "error");
      return;
    }
    if (!waktu) {
      HavalandUtils.showToast("Jam Kosong", "Pilih waktu / pukul pelaksanaan (format 24 jam).", "warning");
      return;
    }
    const jadwal = this.formatAgendaTanggal(tanggalIso);
    const pj = document.getElementById("keg-pj").value.trim();
    const deskripsi = document.getElementById("keg-deskripsi").value.trim();

    const pencatatInfo = `${user.nama} (${user.role})`;

    const newKeg = {
      id: `ACT-${Date.now().toString().slice(-6)}`,
      tipe: status.includes("Rutin") ? "Rutin" : "Agenda Khusus",
      kategori: kategori,
      judul: nama,
      waktuNext: `${jadwal} • ${waktu} WIB`,
      lokasi: lokasi,
      koordinator: pj,
      frekuensi: status,
      statusBadge: status,
      deskripsi: deskripsi,
      createdBy: pencatatInfo,
      createdAt: new Date().toISOString()
    };

    HavalandData.kegiatan.unshift(newKeg);
    HavalandUtils.saveStorage("custom_kegiatan_v2", HavalandData.kegiatan);

    this.currentKegiatanFilter = "semua";
    document.querySelectorAll("#kegiatan-filter-pills .pill-btn").forEach((p, idx) => {
      p.classList.toggle("active", idx === 0);
    });

    this.renderKegiatan("semua");
    this.renderBerandaHighlights();
    this.closeModal("modal-tambah-kegiatan");
    document.getElementById("form-tambah-kegiatan").reset();
    this.resetTimeRangePicker(true);
    this.onKegDateChange();

    if (typeof HavalandBackup !== "undefined") HavalandBackup.autoSnapshot();
    HavalandUtils.showToast("Agenda Ditambahkan", `Agenda '${nama}' dicatat oleh ${user.nama}!`, "success");
    this.syncCloudMutation("/api/kegiatan", "POST", newKeg);
  },

  hapusKegiatan(kegId) {
    if (!HavalandAuth.isLoggedIn()) {
      HavalandUtils.showToast("Akses Terbatas", "Silakan masuk sebagai Admin RT untuk menghapus agenda.", "warning");
      HavalandAuth.openLoginModal();
      return;
    }
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Khusus Admin RT", "Hanya Administrator RT yang dapat menghapus agenda kegiatan.", "warning");
      return;
    }
    const user = HavalandAuth.getCurrentUser();
    if (!confirm(`Hapus agenda kegiatan ini? Tindakan ini akan dicatat atas nama ${user.nama}.`)) return;

    HavalandData.kegiatan = HavalandData.kegiatan.filter(k => k.id !== kegId);
    HavalandUtils.saveStorage("custom_kegiatan_v2", HavalandData.kegiatan);
    this.renderKegiatan(this.currentKegiatanFilter || "semua");
    this.renderBerandaHighlights();
    if (typeof HavalandBackup !== "undefined") HavalandBackup.autoSnapshot();
    HavalandUtils.showToast("Agenda Dihapus", `Agenda berhasil dihapus oleh ${user.nama}`, "info");
    this.syncCloudMutation("/api/kegiatan", "DELETE", { id: kegId });
  },

  openSettingsModal() {
    if (typeof HavalandSettings !== "undefined") {
      HavalandSettings.openModal();
    } else {
      this.openModal("modal-pengaturan");
    }
  },

  // =========================================================================
  // CEK IURAN RUMAH SAYA & AUTOCOMPLETE REKOMENDASI BLOK
  // =========================================================================
  initAutocomplete() {
    // Populate datalist for transaction description suggestions
    const datalistTrx = document.getElementById("datalist-warga-trx");
    if (datalistTrx && HavalandData.warga) {
      datalistTrx.innerHTML = HavalandData.warga.map(w =>
        `<option value="Iuran Kas September - ${w.namaKK} (${w.blok})"></option>`
      ).join("");
    }

    // Close autocomplete dropdowns when clicking outside
    document.addEventListener("click", (e) => {
      const blokWrapper = document.getElementById("autocomplete-blok-wrapper");
      const dropBlok = document.getElementById("autocomplete-dropdown-blok");
      if (dropBlok && blokWrapper && !blokWrapper.contains(e.target)) {
        dropBlok.style.display = "none";
      }

      const aspWrapper = document.getElementById("autocomplete-asp-wrapper");
      const dropAsp = document.getElementById("autocomplete-dropdown-aspirasi");
      if (dropAsp && aspWrapper && !aspWrapper.contains(e.target)) {
        dropAsp.style.display = "none";
      }
    });
  },

  populateRumahDropdown() {
    const select = document.getElementById("select-rumah-iuran");
    if (select) {
      let options = `<option value="">-- Pilih Nomor Blok Rumah Anda --</option>`;
      HavalandData.warga.forEach(w => {
        options += `<option value="${w.id}">${w.blok} - ${w.namaKK} (${w.statusHunian})</option>`;
      });
      select.innerHTML = options;
    }

    this.renderBlokRecommendations("", "semua");
  },

  // =========================================================================
  // CEK IURAN BULANAN (LISTRIK PJU & AIR) TERINTEGRASI
  // =========================================================================
  getDefaultIuranPeriode() {
    const ref = this.getEffectiveDate();
    return `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, "0")}`;
  },

  setIuranPeriode(periode) {
    if (/^\d{4}-\d{2}$/.test(String(periode || ""))) {
      this.currentIuranPeriode = periode;
      this.renderIuranBulanan();
    }
  },

  setIuranPeriodePreset(preset) {
    const ref = this.getEffectiveDate();
    const d = preset === "bulan-kemarin"
      ? new Date(ref.getFullYear(), ref.getMonth() - 1, 1)
      : new Date(ref.getFullYear(), ref.getMonth(), 1);
    const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    this.currentIuranPeriode = val;
    const inp = document.getElementById("iuran-periode-input");
    if (inp) inp.value = val;
    this.renderIuranBulanan();
  },

  setIuranStatusFilter(status) {
    this.currentIuranStatusFilter = status || "semua";
    document.querySelectorAll("#iuran-status-pills .pill-btn").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-iuran-status") === this.currentIuranStatusFilter);
    });
    this.renderIuranBulanan();
  },

  formatPeriodeBulanLabel(ym) {
    const m = String(ym || "").match(/^(\d{4})-(\d{2})$/);
    if (!m) return ym || "-";
    const bulan = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
    const idx = parseInt(m[2], 10) - 1;
    return `${bulan[idx] || m[2]} ${m[1]}`;
  },

  formatPeriodeShort(ym) {
    const m = String(ym || "").match(/^(\d{4})-(\d{2})$/);
    if (!m) return "Belum";
    const bulan = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    const idx = parseInt(m[2], 10) - 1;
    return `${bulan[idx] || m[2]} ${m[1]}`;
  },

  parseBulanIndonesiaToYM(text) {
    const s = String(text || "").trim().toLowerCase();
    if (!s || s === "-") return "";
    if (/^\d{4}-\d{2}$/.test(s)) return s;
    const bulanMap = {
      januari: "01", jan: "01", februari: "02", feb: "02", maret: "03", mar: "03",
      april: "04", apr: "04", mei: "05", juni: "06", jun: "06", juli: "07", jul: "07",
      agustus: "08", agu: "08", ags: "08", september: "09", sep: "09",
      oktober: "10", okt: "10", november: "11", nov: "11", desember: "12", des: "12"
    };
    const m = s.match(/([a-z]+)\s+(\d{4})/);
    if (m && bulanMap[m[1]]) return `${m[2]}-${bulanMap[m[1]]}`;
    return "";
  },

  addMonthsYM(ym, n) {
    const m = String(ym || "").match(/^(\d{4})-(\d{2})$/);
    if (!m) return "";
    const total = (+m[1]) * 12 + (+m[2] - 1) + (parseInt(n, 10) || 0);
    const y = Math.floor(total / 12);
    return `${y}-${String(total - y * 12 + 1).padStart(2, "0")}`;
  },

  monthRangeYM(start, end) {
    const out = [];
    if (!/^\d{4}-\d{2}$/.test(String(start || "")) || !/^\d{4}-\d{2}$/.test(String(end || "")) || start > end) return out;
    let p = start;
    let guard = 0;
    while (p <= end && guard < 600) {
      out.push(p);
      p = this.addMonthsYM(p, 1);
      guard++;
    }
    return out;
  },

  formatPeriodeRangeLabel(first, last) {
    if (!first) return "-";
    if (!last || last === first) return this.formatPeriodeBulanLabel(first);
    return `${this.formatPeriodeBulanLabel(first)} – ${this.formatPeriodeBulanLabel(last)}`;
  },

  // Hitung tunggakan PJU & Air seorang warga dari iuranBulanan.
  // Bulan dianggap lunas penuh bila PJU dan Air keduanya lunas.
  // Bulan tanpa record tapi <= terakhirBayar lama dianggap lunas (migrasi).
  getWargaIuranInfo(wargaId) {
    const warga = (HavalandData.warga || []).find(w => w.id === wargaId) || null;
    const records = (Array.isArray(HavalandData.iuranBulanan) ? HavalandData.iuranBulanan : [])
      .filter(r => r && r.wargaId === wargaId && /^\d{4}-\d{2}$/.test(String(r.periode || "")));
    const byPeriode = {};
    records.forEach(r => { byPeriode[String(r.periode)] = r; });

    const legacyLast = warga ? this.parseBulanIndonesiaToYM(warga.terakhirBayar) : "";
    const legacyStart = legacyLast ? `${legacyLast.slice(0, 4)}-01` : "";
    const recPeriods = Object.keys(byPeriode).sort();
    const currentPeriode = this.getDefaultIuranPeriode();

    let startPeriode = recPeriods[0] || legacyStart || currentPeriode;
    if (legacyStart && legacyStart < startPeriode) startPeriode = legacyStart;

    const isFull = (p) => {
      const r = byPeriode[p];
      if (r) return Boolean(r.pjuLunas && r.airLunas);
      return Boolean(legacyLast && p >= legacyStart && p <= legacyLast);
    };
    const isPartial = (p) => {
      const r = byPeriode[p];
      return Boolean(r && (r.pjuLunas || r.airLunas) && !(r.pjuLunas && r.airLunas));
    };

    const universeEnd = (recPeriods.length && recPeriods[recPeriods.length - 1] > currentPeriode)
      ? recPeriods[recPeriods.length - 1] : currentPeriode;
    const months = this.monthRangeYM(startPeriode, universeEnd);
    const arrears = this.monthRangeYM(startPeriode, currentPeriode).filter(p => !isFull(p));

    // Batas lunas beruntun harus mencakup bulan yang dibayar di muka
    // (mis. Jan–Mar 2027 saat bulan berjalan Des 2026), bukan berhenti
    // di bulan berjalan — kalau tidak pill daftar tertinggal di Des 2026
    // padahal modal Edit sudah menampilkan "Lunas s/d Maret 2027".
    let coveredThrough = null;
    for (const p of this.monthRangeYM(startPeriode, universeEnd)) {
      if (isFull(p)) coveredThrough = p;
      else break;
    }

    return {
      warga,
      byPeriode,
      legacyLast,
      startPeriode,
      currentPeriode,
      months,
      arrears,
      firstUnpaid: arrears[0] || "",
      coveredThrough,
      paidFull: months.filter(isFull),
      paidPartial: months.filter(isPartial),
      isFull,
      isPartial
    };
  },

  // Bulan belum-lunas berikutnya: tunggakan pertama, atau bulan setelah cakupan
  // lunas (dipakai untuk pembayaran di muka / tahun depan tanpa batas tahun).
  getIuranNextUnpaid(info) {
    if (!info) return "";
    let p = info.firstUnpaid || info.currentPeriode;
    let guard = 0;
    while (p && info.isFull(p) && guard < 600) {
      p = this.addMonthsYM(p, 1);
      guard++;
    }
    return p;
  },

  // Cakupan lunas berurutan, termasuk bulan yang sudah dibayar di muka.
  getIuranCoveredThrough(info) {
    if (!info) return "";
    let p = info.currentPeriode;
    let covered = "";
    let guard = 0;
    while (p && info.isFull(p) && guard < 600) {
      covered = p;
      p = this.addMonthsYM(p, 1);
      guard++;
    }
    return covered;
  },

  // Daftar bulan yang akan dibayar dari pilihan centang (multi-bulan).
  getEditIuranPlannedMonths(info) {
    if (!info) return [];
    const selected = this._editIuranSelectedMonths;
    if (!selected || !selected.size) return [];
    return Array.from(selected).sort().filter(p => !info.isFull(p));
  },

  formatPeriodeSelectionLabel(months) {
    if (!months || !months.length) return "-";
    if (months.length === 1) return this.formatPeriodeBulanLabel(months[0]);
    const contiguous = months.every((p, i) => i === 0 || p === this.addMonthsYM(months[i - 1], 1));
    if (contiguous) return this.formatPeriodeRangeLabel(months[0], months[months.length - 1]);
    if (months.length <= 4) return months.map(p => this.formatPeriodeBulanLabel(p)).join(", ");
    return `${months.length} bulan (${this.formatPeriodeBulanLabel(months[0])} – ${this.formatPeriodeBulanLabel(months[months.length - 1])})`;
  },

  getLatestPaidMonthForWarga(wargaId, jenis) {
    const records = Array.isArray(HavalandData.iuranBulanan) ? HavalandData.iuranBulanan : [];
    const paidMonths = records
      .filter(r => r && r.wargaId === wargaId && (jenis === "air" ? r.airLunas : r.pjuLunas))
      .map(r => String(r.periode || ""))
      .filter(p => /^\d{4}-\d{2}$/.test(p))
      .sort()
      .reverse();
    if (paidMonths[0]) return paidMonths[0];

    const warga = (HavalandData.warga || []).find(w => w.id === wargaId);
    if (warga && warga.terakhirBayar) {
      return this.parseBulanIndonesiaToYM(warga.terakhirBayar);
    }
    return "";
  },

  getIuranRowsForPeriode(periode) {
    const wargaList = Array.isArray(HavalandData.warga) ? HavalandData.warga : [];
    const records = Array.isArray(HavalandData.iuranBulanan) ? HavalandData.iuranBulanan : [];
    const byWarga = new Map();
    records.forEach(r => {
      if (r && r.periode === periode) byWarga.set(r.wargaId, r);
    });
    return wargaList.map(w => {
      const rec = byWarga.get(w.id) || {};
      const pjuLunas = Boolean(rec.pjuLunas);
      const airLunas = Boolean(rec.airLunas);
      const status = (pjuLunas && airLunas) ? "lunas" : ((pjuLunas || airLunas) ? "sebagian" : "belum");
      return {
        warga: w,
        pjuLunas,
        pjuNominal: Number(rec.pjuNominal) || 0,
        pjuTgl: rec.pjuTgl || "",
        airLunas,
        airNominal: Number(rec.airNominal) || 0,
        airTgl: rec.airTgl || "",
        status
      };
    });
  },

  renderIuranBulanan() {
    if (!this.currentIuranPeriode) {
      this.currentIuranPeriode = this.getDefaultIuranPeriode();
    }
    const periode = this.currentIuranPeriode;
    const inp = document.getElementById("iuran-periode-input");
    if (inp && inp.value !== periode) inp.value = periode;

    const tarif = HavalandData.iuranTarif || { nominal: 30000 };
    const tarifNom = Number(tarif.nominal ?? tarif.pjuNominal) || 30000;
    const tarifEl = document.getElementById("iuran-tarif-info-badge");
    if (tarifEl) {
      tarifEl.textContent = `Tarif PJU & Air: ${HavalandUtils.formatRupiah(tarifNom)} / bulan`;
    }

    const allRows = this.getIuranRowsForPeriode(periode);
    let lunasCount = 0;
    let belumPju = 0;
    let belumAir = 0;
    let totalTerkumpul = 0;
    allRows.forEach(r => {
      if (r.status === "lunas") lunasCount++;
      if (!r.pjuLunas) belumPju++;
      if (!r.airLunas) belumAir++;
      if (r.pjuLunas || r.airLunas) totalTerkumpul += (r.pjuNominal || tarifNom);
    });

    const elLunas = document.getElementById("iuran-kpi-lunas");
    const elBelumPju = document.getElementById("iuran-kpi-belum-pju");
    const elBelumAir = document.getElementById("iuran-kpi-belum-air");
    const elTotal = document.getElementById("iuran-kpi-total");
    if (elLunas) elLunas.textContent = `${lunasCount} / ${allRows.length} KK`;
    if (elBelumPju) elBelumPju.textContent = `${belumPju} KK`;
    if (elBelumAir) elBelumAir.textContent = `${belumAir} KK`;
    if (elTotal) elTotal.textContent = HavalandUtils.formatRupiah(totalTerkumpul);

    const q = (document.getElementById("iuran-search")?.value || "").toLowerCase().trim();
    const statusFilter = this.currentIuranStatusFilter || "semua";
    const filtered = allRows.filter(r => {
      const matchSearch = !q ||
        String(r.warga.blok || "").toLowerCase().includes(q) ||
        String(r.warga.namaKK || "").toLowerCase().includes(q);
      const matchStatus = statusFilter === "semua" || r.status === statusFilter;
      return matchSearch && matchStatus;
    });

    const canManage = typeof HavalandAuth !== "undefined" && HavalandAuth.isFinanceManager();
    const esc = (s) => HavalandUtils.escapeHtml(s);
    const currentNowYM = this.getDefaultIuranPeriode();

    const tbody = document.getElementById("iuran-table-body");
    if (tbody) {
      if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; padding: 2rem; color: var(--text-muted);">Tidak ada data warga yang cocok dengan filter ini.</td></tr>`;
      } else {
        tbody.innerHTML = filtered.map(r => {
          const lastPju = this.getLatestPaidMonthForWarga(r.warga.id, "pju");
          const lastAir = this.getLatestPaidMonthForWarga(r.warga.id, "air");
          const lastPaid = [lastPju, lastAir].filter(Boolean).sort().reverse()[0] || "";
          const infoWargaBaris = this.getWargaIuranInfo(r.warga.id);
          // Pill menampilkan batas lunas beruntun; bila ada bulan bolong,
          // pill tidak lagi menunjuk bulan dimuka yang menyesatkan.
          const pillMonth = infoWargaBaris.coveredThrough || lastPaid;
          // >= agar bayar di muka (pill > bulan berjalan) tetap hijau, bukan merah.
          const isCurrent = Boolean(pillMonth) && pillMonth >= currentNowYM && !infoWargaBaris.arrears.length;

          const lastPaidBadge = `<span class="iuran-last-month ${isCurrent ? 'is-current' : 'is-overdue'}">${esc(pillMonth ? this.formatPeriodeShort(pillMonth) : 'Belum')}</span>`;
          const gabBadge = r.status === "lunas"
            ? `<span class="badge badge-success">Lunas</span>`
            : `<span class="badge badge-danger">Belum Lunas</span>`;

          const wIdAttr = esc(r.warga.id);
          const arrearsTxtDesktop = infoWargaBaris.arrears.length
            ? `<div style="font-size:0.72rem;font-weight:700;color:var(--danger);margin-top:2px;">Tunggakan ${esc(this.formatPeriodeRangeLabel(infoWargaBaris.arrears[0], infoWargaBaris.arrears[infoWargaBaris.arrears.length - 1]))} (${infoWargaBaris.arrears.length} bulan)</div>`
            : "";
          const aksiHtml = canManage
            ? `<button type="button" class="btn btn-secondary btn-sm" onclick="HavalandApp.openEditIuranWargaModal('${wIdAttr}')">Edit</button>`
            : (r.status === "lunas"
              ? `<span style="font-size:0.78rem;color:var(--text-muted);">Lunas</span>`
              : `<button type="button" class="btn btn-whatsapp btn-sm" onclick="HavalandApp.konfirmasiIuranBulanWA('${wIdAttr}')">Konfirmasi WA</button>`);

          return `<tr>
            <td><strong>${esc(r.warga.blok)}</strong></td>
            <td>${esc(r.warga.namaKK)}${arrearsTxtDesktop}</td>
            <td style="text-align: center;">${lastPaidBadge}</td>
            <td style="text-align: center;">${gabBadge}</td>
            <td style="text-align: center;">${aksiHtml}</td>
          </tr>`;
        }).join("");
      }
    }

    const mob = document.getElementById("iuran-mobile-stream");
    if (mob) {
      if (filtered.length === 0) {
        mob.innerHTML = `<div class="card" style="text-align:center;color:var(--text-muted);">Tidak ada data warga yang cocok dengan filter ini.</div>`;
      } else {
        mob.innerHTML = filtered.map(r => {
          const wIdAttr = esc(r.warga.id);
          const lastPju = this.getLatestPaidMonthForWarga(r.warga.id, "pju");
          const lastAir = this.getLatestPaidMonthForWarga(r.warga.id, "air");
          const pjuIsCurrent = Boolean(lastPju) && lastPju >= currentNowYM;
          const airIsCurrent = Boolean(lastAir) && lastAir >= currentNowYM;
          const gabBadge = r.status === "lunas"
            ? `<span class="badge badge-success">Lunas Penuh</span>`
            : (r.status === "sebagian" ? `<span class="badge badge-warning">Sebagian</span>` : `<span class="badge badge-danger">Belum Lunas</span>`);
          const aksiHtml = canManage
            ? `<div style="margin-top:0.65rem;"><button type="button" class="btn btn-secondary btn-sm" onclick="HavalandApp.openEditIuranWargaModal('${wIdAttr}')">Edit</button></div>`
            : (r.status === "lunas" ? "" : `<div style="margin-top:0.65rem;"><button type="button" class="btn btn-whatsapp btn-sm" onclick="HavalandApp.konfirmasiIuranBulanWA('${wIdAttr}')">Konfirmasi WA</button></div>`);

          return `<div class="card trx-mobile-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
              <strong>Blok ${esc(r.warga.blok)} - ${esc(r.warga.namaKK)}</strong>
              ${gabBadge}
            </div>
            <div style="display:flex;gap:0.75rem;margin-top:0.5rem;font-size:0.82rem;flex-wrap:wrap;">
              <span>PJU: <strong class="${pjuIsCurrent ? 'text-masuk' : 'text-keluar'}">${esc(lastPju ? this.formatPeriodeShort(lastPju) : 'Belum')}</strong></span>
              <span>Air: <strong class="${airIsCurrent ? 'text-masuk' : 'text-keluar'}">${esc(lastAir ? this.formatPeriodeShort(lastAir) : 'Belum')}</strong></span>
            </div>
            ${(() => {
              const infoMob = this.getWargaIuranInfo(r.warga.id);
              return infoMob.arrears.length
                ? `<div style="margin-top:0.35rem;font-size:0.76rem;font-weight:700;color:var(--danger);">Tunggakan ${esc(this.formatPeriodeRangeLabel(infoMob.arrears[0], infoMob.arrears[infoMob.arrears.length - 1]))} (${infoMob.arrears.length} bulan)</div>`
                : "";
            })()}
            ${aksiHtml}
          </div>`;
        }).join("");
      }
    }
  },

  openEditIuranWargaModal(wargaId) {
    if (!HavalandAuth.isFinanceManager()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Admin RT atau Bendahara RT yang dapat mengedit iuran.", "error");
      return;
    }
    const w = (HavalandData.warga || []).find(item => item.id === wargaId);
    if (!w) return;
    const info = this.getWargaIuranInfo(wargaId);
    // Langsung tuju bulan tunggakan pertama agar warga tahu harus bayar
    // dari bulan apa. Bila tidak ada tunggakan, tuju bulan berjalan.
    const target = info.firstUnpaid || info.currentPeriode;
    this._editIuranSelectedMonths = new Set();
    document.getElementById("edit-iuran-warga-id").value = wargaId;
    document.getElementById("edit-iuran-title").textContent = `Edit Iuran: Blok ${w.blok} (${w.namaKK})`;
    document.getElementById("edit-iuran-bulan").value = target;
    this._editIuranYear = parseInt(String(target).slice(0, 4), 10) || parseInt(info.currentPeriode.slice(0, 4), 10);
    this.onEditIuranMonthChange();
    this.openModal("modal-edit-iuran-warga");
  },

  gantiTahunEditIuran(delta) {
    const wargaId = document.getElementById("edit-iuran-warga-id")?.value;
    if (!wargaId) return;
    this._editIuranYear = (this._editIuranYear || parseInt(this.getDefaultIuranPeriode().slice(0, 4), 10)) + (parseInt(delta, 10) || 0);
    const info = this.getWargaIuranInfo(wargaId);
    this.renderEditIuranMonths(info);
    const detailEl = document.getElementById("edit-iuran-month-detail");
    if (detailEl) detailEl.textContent = "Klik beberapa bulan (bisa lintas tahun) untuk memilih; klik lagi untuk membatalkan. Bulan hijau menampilkan rincian pembayaran.";
  },

  renderEditIuranMonths(info) {
    const grid = document.getElementById("edit-iuran-months");
    const yearEl = document.getElementById("edit-iuran-year");
    if (!grid || !info) return;
    const year = this._editIuranYear || parseInt(info.currentPeriode.slice(0, 4), 10);
    if (yearEl) yearEl.textContent = String(year);
    const selected = this._editIuranSelectedMonths instanceof Set ? this._editIuranSelectedMonths : new Set();
    const namaBulan = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    let html = "";
    for (let m = 1; m <= 12; m++) {
      const p = `${year}-${String(m).padStart(2, "0")}`;
      const full = info.isFull(p);
      const partial = info.isPartial(p);
      const beforeStart = p < info.startPeriode;
      const disabled = beforeStart;
      const isSelected = selected.has(p) && !full && !partial;
      let cls = "ei-chip";
      if (full) cls += " is-paid";
      else if (partial) cls += " is-partial";
      else if (!disabled) cls += " is-unpaid";
      if (isSelected) cls += " is-selected";
      if (disabled) cls += " is-disabled";
      const mark = full ? "✓" : (partial ? "✓*" : (disabled ? "–" : (isSelected ? "✓" : "!")));
      const judul = full || partial
        ? `${this.formatPeriodeBulanLabel(p)} sudah dibayar - klik untuk rincian`
        : disabled
          ? `${this.formatPeriodeBulanLabel(p)} tidak tersedia`
          : isSelected
            ? `${this.formatPeriodeBulanLabel(p)} dipilih - klik untuk membatalkan`
            : `${this.formatPeriodeBulanLabel(p)} - klik untuk memilih`;
      const action = (full || partial) ? "selectEditIuranMonth" : "toggleEditIuranMonth";
      html += `<button type="button" class="${cls}" data-periode="${p}" ${disabled ? "disabled" : ""} aria-pressed="${isSelected ? "true" : "false"}" onclick="HavalandApp.${action}('${p}')" title="${HavalandUtils.escapeHtml(judul)}">${namaBulan[m - 1]}<span>${mark}</span></button>`;
    }
    grid.innerHTML = html;
  },

  _renderEditIuranSummary(info) {
    const el = document.getElementById("edit-iuran-summary");
    if (!el || !info) return;
    const tarif = HavalandData.iuranTarif || { nominal: 30000 };
    const tarifNom = Number(tarif.nominal ?? tarif.pjuNominal) || 30000;
    if (info.arrears.length) {
      const range = this.formatPeriodeRangeLabel(info.arrears[0], info.arrears[info.arrears.length - 1]);
      el.className = "ei-summary ei-summary-danger";
      el.innerHTML = `Tunggakan PJU &amp; Air: <strong>${HavalandUtils.escapeHtml(range)}</strong> (${info.arrears.length} bulan × ${HavalandUtils.formatRupiah(tarifNom)})`;
    } else {
      const covered = this.getIuranCoveredThrough(info);
      el.className = "ei-summary ei-summary-success";
      el.innerHTML = covered
        ? `Lunas s/d <strong>${HavalandUtils.escapeHtml(this.formatPeriodeBulanLabel(covered))}</strong> ✓`
        : `Belum ada pembayaran tercatat.`;
    }
  },

  _updateEditIuranPreview() {
    const wargaId = document.getElementById("edit-iuran-warga-id")?.value;
    const previewEl = document.getElementById("edit-iuran-range-preview");
    const submitEl = document.getElementById("btn-save-edit-iuran");
    if (!wargaId || !previewEl) return;
    const info = this.getWargaIuranInfo(wargaId);
    const checked = document.getElementById("edit-iuran-pju-check")?.checked;
    const nomRaw = HavalandUtils.parseRupiahInput(document.getElementById("edit-iuran-pju-nom")?.value || "");
    // Mode Arus Kas hanya bila centang aktif DAN nominal diisi > 0.
    // Nominal 0 atau centang mati = validasi lunas tanpa masuk Arus Kas.
    const modeKas = Boolean(checked && nomRaw > 0);
    const months = this.getEditIuranPlannedMonths(info);
    if (!months.length) {
      previewEl.innerHTML = info.arrears.length
        ? `Belum ada bulan dipilih. Klik bulan yang ingin dibayar (bisa lebih dari satu).`
        : `Tidak ada tunggakan s/d ${HavalandUtils.escapeHtml(this.formatPeriodeBulanLabel(info.currentPeriode))}. Pilih bulan berikutnya, termasuk tahun depan, untuk membayar di muka.`;
      if (submitEl) submitEl.textContent = "Simpan Perubahan";
      return;
    }
    const selectionLabel = HavalandUtils.escapeHtml(this.formatPeriodeSelectionLabel(months));
    if (modeKas) {
      const total = months.length * nomRaw;
      previewEl.innerHTML = `Akan dicatat ke Arus Kas: <strong>${selectionLabel}</strong> (${months.length} bulan × ${HavalandUtils.formatRupiah(nomRaw)}) = <strong>${HavalandUtils.formatRupiah(total)}</strong>`;
      if (submitEl) submitEl.textContent = `Simpan Perubahan · ${HavalandUtils.formatRupiah(total)}`;
    } else {
      const lastMonth = months[months.length - 1];
      const sisa = info.arrears.filter(p => p > lastMonth);
      const sisaTxt = sisa.length
        ? HavalandUtils.escapeHtml(this.formatPeriodeRangeLabel(sisa[0], sisa[sisa.length - 1]))
        : `tidak ada s/d ${HavalandUtils.escapeHtml(this.formatPeriodeBulanLabel(info.currentPeriode))}`;
      previewEl.innerHTML = `Validasi tanpa Arus Kas: <strong>${selectionLabel}</strong> (${months.length} bulan) ditandai lunas Rp0, tidak masuk Buku Kas. Tunggakan berikutnya: ${sisaTxt}.`;
      if (submitEl) submitEl.textContent = "Validasi Lunas (Tanpa Arus Kas)";
    }
  },

  toggleEditIuranMonth(periode) {
    const wargaId = document.getElementById("edit-iuran-warga-id")?.value;
    if (!wargaId || !/^\d{4}-\d{2}$/.test(String(periode || ""))) return;
    const info = this.getWargaIuranInfo(wargaId);
    if (info.isFull(periode) || info.isPartial(periode)) {
      this.selectEditIuranMonth(periode);
      return;
    }
    const selected = this._editIuranSelectedMonths instanceof Set ? this._editIuranSelectedMonths : new Set();
    if (selected.has(periode)) selected.delete(periode);
    else selected.add(periode);
    this._editIuranSelectedMonths = selected;

    const sorted = Array.from(selected).sort();
    const bulanEl = document.getElementById("edit-iuran-bulan");
    if (bulanEl) bulanEl.value = sorted.length ? sorted[sorted.length - 1] : this.getIuranNextUnpaid(info);
    this._editIuranYear = parseInt(String(periode).slice(0, 4), 10) || this._editIuranYear;

    const checkEl = document.getElementById("edit-iuran-pju-check");
    if (checkEl && sorted.length) checkEl.checked = true;

    this._renderEditIuranSummary(info);
    this.renderEditIuranMonths(info);
    this._updateEditIuranPreview();
  },

  selectEditIuranMonth(periode) {
    const wargaId = document.getElementById("edit-iuran-warga-id")?.value;
    const detailEl = document.getElementById("edit-iuran-month-detail");
    if (!wargaId || !detailEl) return;
    document.querySelectorAll(".ei-chip").forEach(chip => {
      chip.classList.toggle("is-selected", chip.getAttribute("data-periode") === periode);
    });
    const info = this.getWargaIuranInfo(wargaId);
    const esc = (s) => HavalandUtils.escapeHtml(s);
    const bulanLabel = esc(this.formatPeriodeBulanLabel(periode));
    const tarif = HavalandData.iuranTarif || { nominal: 30000 };
    const tarifNom = Number(tarif.nominal ?? tarif.pjuNominal) || 30000;

    if (info.isFull(periode) || info.isPartial(periode)) {
      const rec = info.byPeriode[periode];
      const nomTxt = rec
        ? (Number(rec.pjuNominal) > 0 ? HavalandUtils.formatRupiah(Number(rec.pjuNominal)) : "Rp0 (validasi tanpa kas)")
        : HavalandUtils.formatRupiah(tarifNom);
      const tglTxt = rec && rec.pjuTgl ? ` · ${esc(rec.pjuTgl)}` : "";
      const refTxt = rec && rec.pjuTrxId ? ` · ${esc(rec.pjuTrxId)}` : "";
      const statusTxt = info.isFull(periode) ? "PJU &amp; Air lunas penuh" : "PJU &amp; Air sebagian lunas";
      detailEl.innerHTML =
        `<div class="ei-detail-title">${bulanLabel}</div>` +
        `<div class="ei-detail-row"><span>${statusTxt} ✓ <strong>${nomTxt}</strong>${tglTxt}${refTxt}</span>` +
        `<button type="button" class="btn btn-sm ei-btn-hapus" onclick="HavalandApp.hapusBulanIuranWarga('${periode}')">🗑 Hapus Bulan Ini</button></div>`;
    } else {
      detailEl.innerHTML = `<div class="ei-detail-row"><span><strong>${bulanLabel}</strong> — belum dibayar. Klik bulan ini untuk memilih/membatalkan pembayaran.</span></div>`;
    }
  },

  async hapusBulanIuranWarga(periode) {
    if (!HavalandAuth.isFinanceManager()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Admin RT atau Bendahara RT yang dapat menghapus bulan iuran.", "error");
      return;
    }
    const wargaId = document.getElementById("edit-iuran-warga-id")?.value;
    if (!wargaId || !/^\d{4}-\d{2}$/.test(String(periode || ""))) return;
    const info = this.getWargaIuranInfo(wargaId);
    const w = info.warga || {};
    const label = this.formatPeriodeBulanLabel(periode);
    if (!confirm(`Hapus pembayaran PJU & Air ${label} Blok ${w.blok || ""} (${w.namaKK || ""})? Bulan ini kembali Belum Lunas dan catatannya terhapus otomatis dari Buku Kas.`)) return;

    const ok = await this.toggleIuranLunas(wargaId, "gabungan", false, null, periode, { silentToast: true });
    if (!ok) return;
    HavalandUtils.showToast("Bulan Dihapus", `PJU & Air ${label} Blok ${w.blok || ""} terhapus dari Buku Kas dan kembali Belum Lunas.`, "success");
    this._editIuranYear = parseInt(String(periode).slice(0, 4), 10) || this._editIuranYear;
    this.onEditIuranMonthChange();
    this.renderIuranBulanan();
  },

  onEditIuranMonthChange() {
    const wargaId = document.getElementById("edit-iuran-warga-id")?.value;
    const bulanEl = document.getElementById("edit-iuran-bulan");
    if (!wargaId || !bulanEl) return;
    const info = this.getWargaIuranInfo(wargaId);
    const nextUnpaid = this.getIuranNextUnpaid(info);
    let periode = bulanEl.value || nextUnpaid || info.currentPeriode;
    if (info.firstUnpaid && periode < info.firstUnpaid) {
      periode = info.firstUnpaid;
      bulanEl.value = periode;
    }
    // Pilihan multi-bulan mengikuti rentang dari bulan belum-lunas berikutnya
    // sampai bulan yang dipilih pada input (bisa lintas tahun).
    this._editIuranSelectedMonths = (nextUnpaid && periode >= nextUnpaid)
      ? new Set(this.monthRangeYM(nextUnpaid, periode).filter(p => !info.isFull(p)))
      : new Set();
    this._editIuranYear = parseInt(String(periode).slice(0, 4), 10) || this._editIuranYear;
    this._renderEditIuranSummary(info);
    this.renderEditIuranMonths(info);
    const detailEl = document.getElementById("edit-iuran-month-detail");
    if (detailEl) detailEl.textContent = "Klik beberapa bulan (bisa lintas tahun) untuk memilih; klik lagi untuk membatalkan. Bulan hijau menampilkan rincian pembayaran.";

    const tarif = HavalandData.iuranTarif || { nominal: 30000 };
    const tarifNom = Number(tarif.nominal ?? tarif.pjuNominal) || 30000;
    const checkEl = document.getElementById("edit-iuran-pju-check");
    const nomEl = document.getElementById("edit-iuran-pju-nom");
    const rec = info.byPeriode[periode];
    const months = this.getEditIuranPlannedMonths(info);
    if (checkEl) checkEl.checked = months.length ? true : Boolean(rec && (rec.pjuLunas || rec.airLunas));
    if (nomEl) nomEl.value = HavalandUtils.formatRupiahInputVal((rec && Number(rec.pjuNominal) > 0 ? Number(rec.pjuNominal) : tarifNom));
    this._updateEditIuranPreview();
  },

  async saveEditIuranWarga(event) {
    event.preventDefault();
    if (!HavalandAuth.isFinanceManager()) return;
    const wargaId = document.getElementById("edit-iuran-warga-id")?.value;
    const periode = document.getElementById("edit-iuran-bulan")?.value;
    const isLunas = document.getElementById("edit-iuran-pju-check").checked;
    const nomRaw = HavalandUtils.parseRupiahInput(document.getElementById("edit-iuran-pju-nom").value);
    // Centang aktif + nominal > 0 = catat ke Arus Kas.
    // Nominal 0 atau centang mati = validasi lunas tanpa Arus Kas.
    const modeKas = Boolean(isLunas && nomRaw > 0);
    if (!wargaId || !/^\d{4}-\d{2}$/.test(String(periode || ""))) return;

    const btn = document.getElementById("btn-save-edit-iuran");
    if (btn) { btn.disabled = true; btn.textContent = "Menyimpan..."; }
    try {
      const info = this.getWargaIuranInfo(wargaId);
      const months = this.getEditIuranPlannedMonths(info);
      if (!months.length) {
        HavalandUtils.showToast(
          "Belum Ada Bulan Dipilih",
          info.arrears.length
            ? "Pilih minimal satu bulan yang ingin dibayar."
            : "Pilih bulan berikutnya (termasuk tahun depan) untuk membayar di muka.",
          "info"
        );
        return;
      }
      const endPeriode = months[months.length - 1];
      const selectionLabel = this.formatPeriodeSelectionLabel(months);
      // Satu request batch untuk semua bulan (dulu: satu POST per bulan
      // secara berurutan + render ulang penuh tiap bulan → sangat lama).
      const okCount = await this.saveIuranBatch(wargaId, months, modeKas ? nomRaw : 0, !modeKas);
      if (okCount) {
        if (modeKas) {
          HavalandUtils.showToast("Tersimpan", `${okCount} bulan PJU & Air tercatat (${selectionLabel}) sebesar ${HavalandUtils.formatRupiah(okCount * nomRaw)} dan masuk Buku Kas.`, "success");
        } else {
          const sisa = info.arrears.filter(p => p > endPeriode);
          const sisaTxt = sisa.length
            ? this.formatPeriodeRangeLabel(sisa[0], sisa[sisa.length - 1])
            : `tidak ada s/d ${this.formatPeriodeBulanLabel(info.currentPeriode)}`;
          HavalandUtils.showToast("Tervalidasi", `${okCount} bulan PJU & Air ditandai lunas tanpa Arus Kas (Rp0). Tunggakan berikutnya: ${sisaTxt}.`, "success");
        }
      }
      this._editIuranSelectedMonths = new Set();
      this.closeModal("modal-edit-iuran-warga");
      this.renderIuranBulanan();
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "Simpan Perubahan"; }
    }
  },

  // Simpan banyak bulan lunas dalam satu POST /api/iuran (batch), lalu
  // terapkan record + transaksi kas lokal dan render hanya sekali.
  async saveIuranBatch(wargaId, months, nominal, tanpaKas) {
    try {
      const token = HavalandAuth.getToken();
      const res = await fetch("/api/iuran", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          periode: months[months.length - 1],
          periodes: months,
          wargaId, jenis: "gabungan", lunas: true,
          nominal: tanpaKas ? 0 : nominal, tanpaKas: Boolean(tanpaKas)
        })
      });
      const json = await res.json();
      if (!res.ok || !json.success || !Array.isArray(json.data)) {
        throw new Error(json.error || json.message || "Gagal menyimpan iuran.");
      }
      if (!Array.isArray(HavalandData.iuranBulanan)) HavalandData.iuranBulanan = [];
      const w = (HavalandData.warga || []).find(item => item.id === wargaId) || {};
      json.data.forEach(rec => {
        const idx = HavalandData.iuranBulanan.findIndex(x => x.id === rec.id);
        if (idx >= 0) HavalandData.iuranBulanan[idx] = rec;
        else HavalandData.iuranBulanan.push(rec);
        if (!tanpaKas) {
          const trxId = `TRX-IUR-${String(rec.periode).replace("-", "")}-${wargaId}`;
          const newTrx = this.normalizeTransaksi({
            id: trxId,
            tanggal: rec.pjuTgl || this.getLocalTodayISO(),
            jenis: "masuk",
            kategori: "Iuran Warga",
            uraian: `Iuran Listrik PJU & Air (${rec.periode}) - Blok ${w.blok || ""} (${w.namaKK || ""})`,
            nominal: rec.pjuNominal || 30000,
            metode: "Transfer / Kas RT",
            pj: HavalandAuth.getCurrentUser()?.nama || "Bendahara RT",
            bukti: "-",
            status: "Terverifikasi"
          });
          const tIdx = (HavalandData.transaksi || []).findIndex(t => t.id === trxId);
          if (tIdx >= 0) HavalandData.transaksi[tIdx] = newTrx;
          else HavalandData.transaksi.unshift(newTrx);
        }
      });
      if (json.version) this.lastDataVersion = json.version;
      this.sortTransaksiList();
      this.recalculateSummary();
      this.renderKPIs();
      this.renderMiniChart();
      this.renderExpenseAllocations();
      this.renderBerandaHighlights();
      this.filterTransaksi();
      this.renderIuranBulanan();
      return json.data.length;
    } catch (err) {
      HavalandUtils.showToast("Gagal", err.message || "Gagal menyimpan iuran.", "error");
      return 0;
    }
  },

  async toggleIuranLunas(wargaId, jenis, lunas, customNominal = null, periodeOverride = null, opts = {}) {
    const silentToast = Boolean(opts && opts.silentToast);
    if (!HavalandAuth.isFinanceManager()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Admin RT atau Bendahara RT yang dapat mengubah status iuran.", "error");
      return false;
    }
    const periode = periodeOverride || this.currentIuranPeriode || this.getDefaultIuranPeriode();
    try {
      const token = HavalandAuth.getToken();
      const res = await fetch("/api/iuran", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ periode, wargaId, jenis, lunas, nominal: customNominal, tanpaKas: Boolean(opts && opts.tanpaKas) })
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || json.message || "Gagal memperbarui status iuran.");
      }

      if (!Array.isArray(HavalandData.iuranBulanan)) HavalandData.iuranBulanan = [];
      const idx = HavalandData.iuranBulanan.findIndex(x => x.id === json.data.id);
      if (idx >= 0) HavalandData.iuranBulanan[idx] = json.data;
      else HavalandData.iuranBulanan.push(json.data);

      const expectedTrxId = `TRX-IUR-${periode.replace("-", "")}-${wargaId}`;
      if (lunas && json.trxId) {
        const w = (HavalandData.warga || []).find(item => item.id === wargaId) || {};
        const nom = json.data.pjuNominal || 30000;
        const tgl = json.data.pjuTgl || this.getLocalTodayISO();
        const newTrx = this.normalizeTransaksi({
          id: json.trxId,
          tanggal: tgl,
          jenis: "masuk",
          kategori: "Iuran Warga",
          uraian: `Iuran Listrik PJU & Air (${periode}) - Blok ${w.blok || ""} (${w.namaKK || ""})`,
          nominal: nom,
          metode: "Transfer / Kas RT",
          pj: HavalandAuth.getCurrentUser()?.nama || "Bendahara RT",
          bukti: "-",
          status: "Terverifikasi"
        });
        const tIdx = HavalandData.transaksi.findIndex(t => t.id === json.trxId);
        if (tIdx >= 0) HavalandData.transaksi[tIdx] = newTrx;
        else HavalandData.transaksi.unshift(newTrx);
      } else if (!lunas) {
        HavalandData.transaksi = (HavalandData.transaksi || []).filter(t => !String(t.id || "").startsWith(expectedTrxId));
      }
      // Lunas tanpa kas (validasi Rp0): transaksi lokal tidak ditambah/dihapus.

      if (json.version) this.lastDataVersion = json.version;
      this.sortTransaksiList();
      this.recalculateSummary();
      this.renderKPIs();
      this.renderMiniChart();
      this.renderExpenseAllocations();
      this.renderBerandaHighlights();
      this.filterTransaksi();
      this.renderIuranBulanan();
      if (!silentToast) {
        HavalandUtils.showToast("Tersimpan", json.message || "Status iuran diperbarui & disinkronkan ke Buku Kas.", "success");
      }
      return true;
    } catch (err) {
      if (!silentToast) {
        HavalandUtils.showToast("Gagal", err.message || "Gagal memperbarui status iuran.", "error");
      }
      return false;
    }
  },

  async copyRekapIuranWA(triggerBtn = null) {
    const periode = this.currentIuranPeriode || this.getDefaultIuranPeriode();
    const rows = this.getIuranRowsForPeriode(periode);
    const belumRows = rows.filter(r => r.status !== "lunas");
    const lunasCount = rows.length - belumRows.length;
    const periodeLabel = this.formatPeriodeBulanLabel(periode);

    const lines = [
      `*REKAP IURAN LISTRIK PJU & AIR HAVALAND (RT 04 / RW 08)*`,
      `*Periode:* ${periodeLabel}`,
      `*Status:* ${lunasCount} dari ${rows.length} KK Lunas Penuh`,
      ""
    ];
    if (belumRows.length === 0) {
      lines.push("Alhamdulillah seluruh warga sudah lunas Listrik PJU & Air pada periode ini.");
    } else {
      lines.push(`*Daftar Belum Lunas (${belumRows.length} KK):*`);
      belumRows.forEach((r, idx) => {
        const kurang = [];
        if (!r.pjuLunas) kurang.push("Listrik PJU");
        if (!r.airLunas) kurang.push("Air");
        lines.push(`${idx + 1}. Blok ${r.warga.blok} (${r.warga.namaKK}) - Belum: ${kurang.join(" & ")}`);
      });
    }
    const portalBase = (typeof window !== "undefined" && window.location && window.location.origin && !window.location.origin.startsWith("file"))
      ? window.location.origin
      : "https://warga-havaland.vercel.app";
    lines.push("", `Cek detail iuran: ${portalBase}/#iuran`);

    const ok = await HavalandUtils.copyTextToClipboard(lines.join("\n"));
    if (!ok) {
      HavalandUtils.showToast("Gagal", "Clipboard diblokir browser.", "error");
      return;
    }
    if (triggerBtn) {
      const labelEl = triggerBtn.querySelector(".copy-wa-label");
      if (labelEl) {
        labelEl.textContent = "Tersalin!";
        setTimeout(() => { labelEl.textContent = "Copy Rekap WA"; }, 2000);
      }
    }
    HavalandUtils.showToast("Rekap WA Disalin", `Rekap iuran ${periodeLabel} siap di-paste ke grup WhatsApp.`, "success");
  },

  konfirmasiIuranBulanWA(wargaId) {
    const periode = this.currentIuranPeriode || this.getDefaultIuranPeriode();
    const rows = this.getIuranRowsForPeriode(periode);
    const row = rows.find(r => r.warga.id === wargaId);
    if (!row) return;
    const tarif = HavalandData.iuranTarif || { nominal: 30000 };
    const total = Number(tarif.nominal ?? tarif.pjuNominal) || 30000;
    const msg = `Halo Bendahara RT 04 Havaland, saya ingin konfirmasi pembayaran iuran Listrik PJU & Air periode ${this.formatPeriodeBulanLabel(periode)} untuk Blok ${row.warga.blok} (${row.warga.namaKK}) sebesar ${HavalandUtils.formatRupiah(total)}.`;
    window.open(`https://wa.me/6282165778899?text=${encodeURIComponent(msg)}`, "_blank");
  },

  openTarifIuranModal() {
    if (!HavalandAuth.isFinanceManager()) return;
    const tarif = HavalandData.iuranTarif || { nominal: 30000 };
    const tarifNom = Number(tarif.nominal ?? tarif.pjuNominal) || 30000;
    const pjuEl = document.getElementById("tarif-pju-nominal");
    if (pjuEl) pjuEl.value = HavalandUtils.formatRupiahInputVal(tarifNom);
    this.openModal("modal-tarif-iuran");
  },

  async saveTarifIuran(event) {
    event.preventDefault();
    if (!HavalandAuth.isFinanceManager()) return;
    const nominal = HavalandUtils.parseRupiahInput(document.getElementById("tarif-pju-nominal")?.value);
    try {
      const token = HavalandAuth.getToken();
      const res = await fetch("/api/iuran", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ action: "tarif", nominal })
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Gagal menyimpan tarif.");
      HavalandData.iuranTarif = json.tarif;
      if (json.version) this.lastDataVersion = json.version;
      this.closeModal("modal-tarif-iuran");
      this.renderIuranBulanan();
      HavalandUtils.showToast("Tarif Disimpan", "Tarif Listrik PJU & Air berhasil diperbarui.", "success");
    } catch (err) {
      HavalandUtils.showToast("Gagal", err.message || "Gagal menyimpan tarif.", "error");
    }
  },

  openCekIuranModal() {
    this.openModal("modal-cek-iuran");
    this.currentBlokFilter = "semua";
    this.activeAutocompleteIndex = -1;

    // Reset filter pills
    const pills = document.querySelectorAll("#blok-filter-pills .pill-btn");
    pills.forEach(p => {
      if (p.getAttribute("data-blok") === "semua") p.classList.add("active");
      else p.classList.remove("active");
    });

    const searchInput = document.getElementById("input-cari-blok");
    const clearBtn = document.getElementById("btn-clear-cari-blok");

    if (searchInput) {
      searchInput.value = "";
      if (clearBtn) clearBtn.style.display = "none";
    }

    // Auto-select first house if none currently selected, so user immediately sees rich data!
    if (!this.selectedWargaIuran && HavalandData.warga.length > 0) {
      this.selectedWargaIuran = HavalandData.warga[0];
      const select = document.getElementById("select-rumah-iuran");
      if (select) select.value = this.selectedWargaIuran.id;
    }

    this.renderBlokRecommendations("", "semua");
    this.updateCekIuranDetail();

    if (searchInput) {
      setTimeout(() => {
        searchInput.focus();
      }, 150);
    }
  },

  setBlokQuickFilter(blok, btn) {
    this.currentBlokFilter = blok;
    const pills = document.querySelectorAll("#blok-filter-pills .pill-btn");
    pills.forEach(p => p.classList.remove("active"));
    if (btn) btn.classList.add("active");

    const input = document.getElementById("input-cari-blok");
    let query = input ? input.value : "";
    if (query.includes(" - ")) {
      query = "";
      if (input) input.value = "";
      const clearBtn = document.getElementById("btn-clear-cari-blok");
      if (clearBtn) clearBtn.style.display = "none";
    }

    this.renderBlokRecommendations(query, blok);
  },

  handleCariBlokInput(e) {
    const query = e.target.value;
    const clearBtn = document.getElementById("btn-clear-cari-blok");
    if (clearBtn) {
      clearBtn.style.display = query.trim().length > 0 ? "flex" : "none";
    }
    this.renderBlokRecommendations(query, this.currentBlokFilter);
  },

  clearCariBlok() {
    const input = document.getElementById("input-cari-blok");
    const clearBtn = document.getElementById("btn-clear-cari-blok");
    if (input) {
      input.value = "";
      input.focus();
    }
    if (clearBtn) clearBtn.style.display = "none";

    this.renderBlokRecommendations("", this.currentBlokFilter);
  },

  showBlokDropdown() {
    const dropdown = document.getElementById("autocomplete-dropdown-blok");
    if (dropdown) dropdown.style.display = "flex";
  },

  hideBlokDropdown(delay = 180) {
    // In-line house list stays visible; no auto-hide needed
  },

  highlightMatch(text, query) {
    if (!query || !query.trim()) return HavalandUtils.escapeHtml(text);
    const q = query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const safeText = HavalandUtils.escapeHtml(text);
    const regex = new RegExp(`(${q})`, "gi");
    return safeText.replace(regex, '<span class="autocomplete-highlight">$1</span>');
  },

  renderBlokRecommendations(query = "", filterBlok = "semua") {
    const dropdown = document.getElementById("autocomplete-dropdown-blok");
    if (!dropdown) return;

    const rawQ = (query || "").trim();
    const qLower = rawQ.toLowerCase();
    const qClean = qLower.replace(/[\s\-]/g, "");

    let matches = HavalandData.warga.filter(w => {
      // 1. Filter by Blok Cluster if active
      if (filterBlok && filterBlok !== "semua") {
        const b = w.blok.toUpperCase();
        const f = filterBlok.toUpperCase();
        if (!b.startsWith(f) && !b.startsWith(f + "-")) {
          return false;
        }
      }

      // If no query string, keep all for this cluster
      if (!rawQ) return true;

      const blokLower = w.blok.toLowerCase();
      const blokClean = blokLower.replace(/[\s\-]/g, "");
      const namaLower = w.namaKK.toLowerCase();
      const clusterLower = w.cluster.toLowerCase();
      const hunianLower = (w.statusHunian || "").toLowerCase();

      return (
        blokLower.includes(qLower) ||
        blokClean.includes(qClean) ||
        namaLower.includes(qLower) ||
        clusterLower.includes(qLower) ||
        hunianLower.includes(qLower)
      );
    });

    // Sort: exact/prefix match on blok or nama first
    if (rawQ) {
      matches.sort((a, b) => {
        const aBlokMatch = a.blok.toLowerCase().startsWith(qLower) || a.blok.toLowerCase().replace(/[\s\-]/g, "").startsWith(qClean);
        const bBlokMatch = b.blok.toLowerCase().startsWith(qLower) || b.blok.toLowerCase().replace(/[\s\-]/g, "").startsWith(qClean);
        if (aBlokMatch && !bBlokMatch) return -1;
        if (!aBlokMatch && bBlokMatch) return 1;

        const aNamaMatch = a.namaKK.toLowerCase().startsWith(qLower);
        const bNamaMatch = b.namaKK.toLowerCase().startsWith(qLower);
        if (aNamaMatch && !bNamaMatch) return -1;
        if (!aNamaMatch && bNamaMatch) return 1;

        return a.blok.localeCompare(b.blok);
      });
    }

    this.currentMatchingWarga = matches;
    this.activeAutocompleteIndex = -1;

    if (matches.length === 0) {
      dropdown.innerHTML = `
        <div class="autocomplete-empty">
          <svg class="w-8 h-8" style="margin: 0 auto 0.5rem; opacity: 0.5; stroke: var(--text-muted);" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          <div>Tidak ada data rumah terdaftar yang cocok dengan <strong>"${HavalandUtils.escapeHtml(rawQ)}"</strong></div>
          <div style="font-size: 0.72rem; margin-top: 0.35rem; color: var(--text-muted);">Coba ketik nomor blok lain (misal: D1, F7) atau klik tombol tab blok di atas.</div>
        </div>
      `;
      return;
    }

    let html = `
      <div class="autocomplete-header-tip" style="position: sticky; top: 0; background: var(--surface); z-index: 1;">
        <span>Daftar Rumah (${matches.length})</span>
        <span style="font-size: 0.65rem; color: var(--text-muted);">Pilih untuk lihat status</span>
      </div>
    `;

    matches.slice(0, 30).forEach((w, index) => {
      const blokHighlighted = this.highlightMatch(w.blok, rawQ);
      const namaHighlighted = this.highlightMatch(w.namaKK, rawQ);
      const isLunas = w.iuranBulanIni;
      const isSelected = this.selectedWargaIuran && this.selectedWargaIuran.id === w.id;
      const statusBadge = isLunas
        ? `<span class="badge badge-success autocomplete-item-badge">Lunas</span>`
        : `<span class="badge badge-danger autocomplete-item-badge">Belum Bayar</span>`;

      html += `
        <div class="autocomplete-item ${isSelected ? 'selected' : ''} ${index === 0 && rawQ ? 'active' : ''}" 
             data-index="${index}" 
             data-id="${w.id}" 
             onclick="HavalandApp.pilihRumahFromAutocomplete('${w.id}')"
             onmouseenter="HavalandApp.highlightAutocompleteItem(${index})">
          <div class="autocomplete-item-left">
            <span class="autocomplete-item-blok">${blokHighlighted}</span>
            <div class="autocomplete-item-info">
              <span class="autocomplete-item-name">${namaHighlighted}</span>
              <span class="autocomplete-item-sub">${w.cluster} • <em>${w.statusHunian}</em></span>
            </div>
          </div>
          <div>
            ${statusBadge}
          </div>
        </div>
      `;
    });

    if (matches.length > 30) {
      html += `<div style="text-align: center; padding: 0.4rem; font-size: 0.72rem; color: var(--text-muted);">Menampilkan 30 dari ${matches.length} rumah. Ketik lebih spesifik untuk menyaring.</div>`;
    }

    dropdown.innerHTML = html;
    if (rawQ && matches.length > 0) {
      this.activeAutocompleteIndex = 0;
    }
  },

  highlightAutocompleteItem(index) {
    this.activeAutocompleteIndex = index;
    const items = document.querySelectorAll("#autocomplete-dropdown-blok .autocomplete-item");
    items.forEach((item, i) => {
      if (i === index) item.classList.add("active");
      else item.classList.remove("active");
    });
  },

  handleCariBlokKeydown(e) {
    const dropdown = document.getElementById("autocomplete-dropdown-blok");
    const items = dropdown ? dropdown.querySelectorAll(".autocomplete-item") : [];
    if (!items.length) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      this.activeAutocompleteIndex = (this.activeAutocompleteIndex + 1) % items.length;
      this.highlightAutocompleteItem(this.activeAutocompleteIndex);
      if (items[this.activeAutocompleteIndex]) {
        items[this.activeAutocompleteIndex].scrollIntoView({ block: "nearest" });
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      this.activeAutocompleteIndex = (this.activeAutocompleteIndex - 1 + items.length) % items.length;
      this.highlightAutocompleteItem(this.activeAutocompleteIndex);
      if (items[this.activeAutocompleteIndex]) {
        items[this.activeAutocompleteIndex].scrollIntoView({ block: "nearest" });
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (this.activeAutocompleteIndex >= 0 && this.currentMatchingWarga[this.activeAutocompleteIndex]) {
        const selected = this.currentMatchingWarga[this.activeAutocompleteIndex];
        this.pilihRumahFromAutocomplete(selected.id);
      }
    }
  },

  pilihRumahFromAutocomplete(wargaId) {
    const w = HavalandData.warga.find(x => x.id === wargaId);
    if (!w) return;

    this.selectedWargaIuran = w;

    const select = document.getElementById("select-rumah-iuran");
    if (select) {
      select.value = w.id;
    }

    // Highlight selected card in the in-line list
    const items = document.querySelectorAll("#autocomplete-dropdown-blok .autocomplete-item");
    items.forEach(el => {
      if (el.getAttribute("data-id") === w.id) {
        el.classList.add("selected");
      } else {
        el.classList.remove("selected");
      }
    });

    this.updateCekIuranDetail();
  },

  // =========================================================================
  // AUTOCOMPLETE ASPIRASI PELAPOR & BLOK
  // =========================================================================
  handleAspirasiPelaporInput(e) {
    const query = e.target.value;
    const dropdown = document.getElementById("autocomplete-dropdown-aspirasi");
    if (!dropdown) return;

    if (!query || query.trim().length === 0) {
      dropdown.style.display = "none";
      return;
    }

    const qLower = query.trim().toLowerCase();
    const qClean = qLower.replace(/[\s\-]/g, "");

    const matches = HavalandData.warga.filter(w => {
      const blokLower = w.blok.toLowerCase();
      const blokClean = blokLower.replace(/[\s\-]/g, "");
      const namaLower = w.namaKK.toLowerCase();
      return (
        blokLower.includes(qLower) ||
        blokClean.includes(qClean) ||
        namaLower.includes(qLower)
      );
    });

    if (matches.length === 0) {
      dropdown.style.display = "none";
      return;
    }

    let html = `
      <div class="autocomplete-header-tip">
        <span>Rekomendasi Warga Havaland</span>
        <span style="font-size: 0.65rem; color: var(--text-muted);">Pilih untuk isi otomatis</span>
      </div>
    `;

    matches.slice(0, 8).forEach(w => {
      const blokHighlighted = this.highlightMatch(w.blok, query);
      const namaHighlighted = this.highlightMatch(w.namaKK, query);
      html += `
        <div class="autocomplete-item" onclick="HavalandApp.pilihAspirasiPelapor('${HavalandUtils.escapeHtml(w.namaKK)}', '${w.blok}')">
          <div class="autocomplete-item-left">
            <span class="autocomplete-item-blok">${blokHighlighted}</span>
            <div class="autocomplete-item-info">
              <span class="autocomplete-item-name">${namaHighlighted}</span>
              <span class="autocomplete-item-sub">${w.cluster}</span>
            </div>
          </div>
          <span class="badge badge-info" style="font-size: 0.65rem;">Pilih</span>
        </div>
      `;
    });

    dropdown.innerHTML = html;
    dropdown.style.display = "block";
  },

  showAspirasiDropdown() {
    const input = document.getElementById("asp-nama");
    if (input && input.value.trim().length > 0) {
      this.handleAspirasiPelaporInput({ target: input });
    }
  },

  pilihAspirasiPelapor(nama, blok) {
    const input = document.getElementById("asp-nama");
    if (input) {
      input.value = `${nama} (Blok ${blok})`;
    }
    const dropdown = document.getElementById("autocomplete-dropdown-aspirasi");
    if (dropdown) dropdown.style.display = "none";
  },

  updateCekIuranDetail() {
    const select = document.getElementById("select-rumah-iuran");
    const resultBox = document.getElementById("cek-iuran-result");
    const emptyState = document.getElementById("cek-iuran-empty-state");
    let wargaId = select ? select.value : null;

    if (!wargaId && this.selectedWargaIuran) {
      wargaId = this.selectedWargaIuran.id;
      if (select) select.value = wargaId;
    }

    if (!wargaId) {
      if (resultBox) resultBox.style.display = "none";
      if (emptyState) emptyState.style.display = "flex";
      this.selectedWargaIuran = null;
      return;
    }

    const w = HavalandData.warga.find(item => item.id === wargaId);
    if (!w) {
      if (resultBox) resultBox.style.display = "none";
      if (emptyState) emptyState.style.display = "flex";
      return;
    }

    this.selectedWargaIuran = w;
    if (emptyState) emptyState.style.display = "none";
    if (resultBox) resultBox.style.display = "block";

    const blokLabel = document.getElementById("cek-blok-label");
    const namaKKLabel = document.getElementById("cek-nama-kk");
    const clusterLabel = document.getElementById("cek-cluster-label");
    const terakhirBayarLabel = document.getElementById("cek-terakhir-bayar");

    if (blokLabel) blokLabel.textContent = `Blok ${w.blok}`;
    if (namaKKLabel) namaKKLabel.textContent = w.namaKK;
    if (clusterLabel) clusterLabel.textContent = `${w.cluster} (${w.statusHunian})`;
    if (terakhirBayarLabel) terakhirBayarLabel.textContent = w.terakhirBayar || "Belum ada riwayat";

    const isLunas = w.iuranBulanIni;
    const badgeContainer = document.getElementById("cek-status-badge");
    const statusText = document.getElementById("cek-bulan-status");

    if (badgeContainer && statusText) {
      if (isLunas) {
        badgeContainer.innerHTML = `<span class="badge badge-success" style="font-size: 0.85rem;">Lunas Terverifikasi</span>`;
        statusText.innerHTML = `<span style="color: var(--accent); font-weight: 700;">Lunas (September 2026)</span>`;
      } else {
        badgeContainer.innerHTML = `<span class="badge badge-danger" style="font-size: 0.85rem;">Belum Terbayar</span>`;
        statusText.innerHTML = `<span style="color: var(--danger); font-weight: 700;">Menunggu Pembayaran (Rp 350.000)</span>`;
      }
    }

    // Render area aksi otentikasi iuran (Hanya Admin RT & Bendahara yang dapat memperbarui kas/iuran)
    const actionArea = document.getElementById("iuran-auth-action-area");
    if (actionArea) {
      if (typeof HavalandAuth !== "undefined" && HavalandAuth.isFinanceManager()) {
        const user = HavalandAuth.getCurrentUser();
        if (isLunas) {
          actionArea.innerHTML = `
            <div style="background: rgba(16, 185, 129, 0.08); border: 1px solid rgba(16, 185, 129, 0.3); border-radius: var(--radius-md); padding: 0.75rem 0.9rem; font-size: 0.8rem; color: var(--accent); display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap;">
              <div style="display: flex; align-items: center; gap: 0.4rem;">
                <svg class="w-4 h-4 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd"/></svg>
                <span>Status: <strong>Lunas Terverifikasi</strong></span>
              </div>
              <button type="button" class="btn btn-sm" style="color: var(--danger); background: transparent; border: 1px solid rgba(239, 68, 68, 0.3); font-size: 0.72rem; padding: 3px 8px;" onclick="HavalandApp.batalkanIuranRumahIni('${w.id}')" title="Batalkan status lunas (Admin / Bendahara)">
                Batalkan Lunas
              </button>
            </div>
          `;
        } else {
          actionArea.innerHTML = `
            <button type="button" class="btn btn-primary" onclick="HavalandApp.catatIuranRumahIni('${w.id}')" style="display: flex; align-items: center; justify-content: center; gap: 0.5rem; width: 100%; font-weight: 700;">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              Verifikasi & Catat Masuk ke Buku Kas (Rp 350.000)
            </button>
            <div style="font-size: 0.72rem; color: var(--text-muted); text-align: center;">
              Pencatat: <strong>${HavalandUtils.escapeHtml(user.nama)} (${HavalandUtils.escapeHtml(user.role)})</strong> • Otomatis masuk ke Buku Kas
            </div>
          `;
        }
      } else if (typeof HavalandAuth !== "undefined" && HavalandAuth.isLoggedIn()) {
        actionArea.innerHTML = `
          <div style="background: var(--bg-subtle); border: 1px dashed var(--surface-border); border-radius: var(--radius-md); padding: 0.75rem 0.9rem; font-size: 0.8rem; color: var(--text-secondary);">
            <div style="font-weight: 700; color: var(--text-primary); font-size: 0.82rem;">Akses Pembaruan Kas Terbatas</div>
            <div style="font-size: 0.74rem; color: var(--text-muted); margin-top: 2px;">
              Verifikasi pembayaran iuran dan pencatatan Buku Kas hanya dapat dilakukan oleh Admin RT atau Bendahara RT.
            </div>
          </div>
        `;
      } else {
        actionArea.innerHTML = `
          <div style="background: var(--bg-subtle); border: 1px dashed var(--surface-border); border-radius: var(--radius-md); padding: 0.75rem 0.9rem; font-size: 0.8rem; display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap;">
            <div>
              <div style="font-weight: 700; color: var(--text-primary); font-size: 0.82rem; display: flex; align-items: center; gap: 0.35rem;">
                Mode Tamu (Hanya Lihat Data)
              </div>
              <div style="font-size: 0.72rem; color: var(--text-muted); margin-top: 2px;">
                Untuk memperbarui status iuran atau mutasi kas, silakan masuk sebagai Admin RT atau Bendahara RT.
              </div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" style="font-size: 0.75rem; white-space: nowrap;" onclick="HavalandAuth.openLoginModal()">
              Masuk Akun
            </button>
          </div>
        `;
      }
    }

    if (resultBox) resultBox.style.display = "block";
  },

  catatIuranRumahIni(wargaId) {
    if (!HavalandAuth.isLoggedIn()) {
      HavalandUtils.showToast("Akses Terbatas", "Silakan masuk sebagai Admin RT atau Bendahara untuk mencatat pembayaran iuran.", "warning");
      HavalandAuth.openLoginModal();
      return;
    }
    if (!HavalandAuth.isFinanceManager()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Admin RT dan Bendahara RT yang dapat memperbarui kas & iuran.", "warning");
      return;
    }

    const w = HavalandData.warga.find(item => item.id === wargaId);
    if (!w) return;

    const user = HavalandAuth.getCurrentUser();
    const nominal = 350000;
    const tanggal = this.getLocalTodayISO();
    const pencatatInfo = `${user.nama} (${user.role})`;

    const newTrx = {
      id: `TRX-${tanggal.replace(/-/g, '').slice(0, 6)}-${String(Date.now()).slice(-4)}`,
      tanggal: tanggal,
      jenis: "masuk",
      kategori: "Iuran Warga",
      uraian: `Iuran Kas Bulanan - ${w.namaKK} (${w.blok})`,
      nominal: nominal,
      metode: "Transfer Bank",
      pj: pencatatInfo,
      bukti: `IUR-${w.blok.replace(/[^a-zA-Z0-9]/g, '')}-${Date.now().toString().slice(-4)}`,
      buktiFoto: "",
      status: "Verified",
      createdBy: pencatatInfo,
      createdAt: new Date().toISOString(),
      recordedDate: tanggal,
      isBackdate: false,
      backdateNote: "",
      catatan: `Pembayaran iuran dikonfirmasi oleh ${pencatatInfo}`
    };

    // Update status warga
    w.iuranBulanIni = true;
    w.statusIuran = "Lunas";
    w.terakhirBayar = HavalandUtils.formatTanggalSingkat(tanggal);

    // Simpan data transaksi ke cache terpusat v2
    HavalandData.transaksi.unshift(newTrx);
    this.sortTransaksiList();
    HavalandUtils.saveStorage("custom_transaksi_v2", HavalandData.transaksi);

    // Simpan data warga
    HavalandUtils.saveStorage("custom_warga_v2", HavalandData.warga);

    this.recalculateSummary();
    this.ensureDatePresetCovers(tanggal);
    this.renderKPIs();
    this.renderMiniChart();
    this.renderExpenseAllocations();
    this.filterTransaksi();
    this.filterWarga();
    this.renderBerandaHighlights();
    this.updateCekIuranDetail();

    if (typeof HavalandBackup !== "undefined") {
      HavalandBackup.autoSnapshot();
    }

    HavalandUtils.showToast(
      "Iuran Berhasil Dicatat",
      `Iuran ${w.blok} (${w.namaKK}) Rp 350.000 telah diverifikasi dan masuk Buku Kas atas nama ${user.nama}!`,
      "success"
    );

    this.syncCloudMutation("/api/warga", "PUT", {
      id: w.id,
      iuranBulanIni: true,
      statusIuran: "Lunas",
      terakhirBayar: w.terakhirBayar
    });
    this.syncCloudMutation("/api/transaksi", "POST", newTrx);
  },

  batalkanIuranRumahIni(wargaId) {
    if (!HavalandAuth.isLoggedIn()) {
      HavalandUtils.showToast("Akses Terbatas", "Silakan masuk akun terlebih dahulu.", "warning");
      HavalandAuth.openLoginModal();
      return;
    }
    if (!HavalandAuth.isFinanceManager()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Admin RT dan Bendahara RT yang dapat mengubah status iuran.", "warning");
      return;
    }
    const w = HavalandData.warga.find(item => item.id === wargaId);
    if (!w) return;
    if (!confirm(`Batalkan status lunas iuran untuk rumah ${w.blok} (${w.namaKK})?`)) return;

    w.iuranBulanIni = false;
    w.statusIuran = "Belum";
    HavalandUtils.saveStorage("custom_warga_v2", HavalandData.warga);
    this.recalculateSummary();
    this.renderKPIs();
    this.filterWarga();
    this.updateCekIuranDetail();
    HavalandUtils.showToast("Dibatalkan", `Status iuran ${w.blok} diubah menjadi Belum Terbayar.`, "info");
    this.syncCloudMutation("/api/warga", "PUT", {
      id: w.id,
      iuranBulanIni: false,
      statusIuran: "Belum"
    });
  },

  kirimWAKonfirmasi() {
    if (!this.selectedWargaIuran) {
      HavalandUtils.showToast("Pilih Rumah", "Silakan pilih nomor rumah terlebih dahulu", "warning");
      return;
    }

    const w = this.selectedWargaIuran;
    const pesan = `Halo Ibu Citra Lestari (Bendahara RT 04 Havaland),%0A%0ASaya ingin konfirmasi pembayaran iuran kas bulanan:%0A*Nama KK:* ${encodeURIComponent(w.namaKK)}%0A*Blok/No. Rumah:* ${w.blok}%0A*Nominal:* Rp 350.000 (September 2026)%0A%0ABerikut saya lampirkan bukti transfer terlampir. Terima kasih.`;
    window.open(`https://wa.me/6282165778899?text=${pesan}`, "_blank");
  },

  openKonfirmasiWAPopup() {
    const pesan = `Halo Ibu Citra (Bendahara RT 04 Havaland), saya ingin konfirmasi pembayaran iuran kas bulanan warga Havaland. Berikut saya lampirkan bukti transfer.`;
    window.open(`https://wa.me/6282165778899?text=${encodeURIComponent(pesan)}`, "_blank");
  },

  salinRekening(norek) {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(norek).then(() => {
        HavalandUtils.showToast("Disalin", `Nomor Rekening ${norek} berhasil disalin ke clipboard!`, "success");
      });
    } else {
      HavalandUtils.showToast("Nomor Rekening", norek, "info");
    }
  },

  openEditRekeningModal() {
    if (!HavalandAuth.isFinanceManager()) {
      HavalandUtils.showToast("Akses Terbatas", "Hanya Admin RT atau Bendahara RT yang dapat mengubah detail rekening.", "error");
      return;
    }
    const rek = HavalandData?.profile?.rekeningKas || {};
    const bankEl = document.getElementById("edit-rek-bank");
    const noEl = document.getElementById("edit-rek-nomor");
    const anEl = document.getElementById("edit-rek-an");
    const descEl = document.getElementById("edit-rek-desc");
    if (bankEl) bankEl.value = rek.bank || "";
    if (noEl) noEl.value = rek.nomorRekening || "";
    if (anEl) anEl.value = rek.atasNama || "";
    if (descEl) descEl.value = rek.keteranganIuran || "Iuran keamanan dan kebersihan Rp 350.000/KK per bulan disalurkan ke rekening ini.";
    this.openModal("modal-edit-rekening");
  },

  async saveRekening(event) {
    event.preventDefault();
    if (!HavalandAuth.isFinanceManager()) return;
    const bank = (document.getElementById("edit-rek-bank")?.value || "").trim();
    const nomorRekening = (document.getElementById("edit-rek-nomor")?.value || "").trim();
    const atasNama = (document.getElementById("edit-rek-an")?.value || "").trim();
    const keteranganIuran = (document.getElementById("edit-rek-desc")?.value || "").trim();

    if (!bank || !nomorRekening || !atasNama) {
      HavalandUtils.showToast("Validasi", "Nama bank, nomor rekening, dan atas nama wajib diisi.", "error");
      return;
    }

    const btn = document.getElementById("btn-save-rekening");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Menyimpan...";
    }

    try {
      const token = HavalandAuth.getToken();
      const res = await fetch("/api/iuran", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ action: "rekening", bank, nomorRekening, atasNama, keteranganIuran })
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || json.message || "Gagal menyimpan rekening.");
      }

      if (HavalandData.profile) {
        HavalandData.profile.rekeningKas = { ...HavalandData.profile.rekeningKas, ...json.data };
      }
      if (json.version) this.lastDataVersion = json.version;
      this.syncRekeningInfo();
      this.closeModal("modal-edit-rekening");
      HavalandUtils.showToast("Tersimpan", "Detail rekening kas berhasil diperbarui!", "success");
    } catch (err) {
      HavalandUtils.showToast("Gagal", err.message || "Gagal menyimpan detail rekening.", "error");
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Simpan Rekening";
      }
    }
  },

  openAspirasiModal() {
    if (!HavalandAuth.isLoggedIn()) {
      HavalandUtils.showToast(
        "Akses Masuk Diperlukan",
        "Anda dalam Mode Tamu (Hanya Lihat). Silakan masuk akun warga terlebih dahulu untuk mengirim aspirasi dan keluhan.",
        "info"
      );
      HavalandAuth.openLoginModal();
      return;
    }
    const user = HavalandAuth.getCurrentUser();
    const namaInput = document.getElementById("asp-nama");
    if (namaInput && user) {
      namaInput.value = `${user.nama} (${user.blok ? 'Blok ' + user.blok : user.role})`;
    }
    this.openModal("modal-aspirasi");
  },

  // Modal Helpers
  openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.add("active");
      document.body.style.overflow = "hidden"; // Prevent background scroll
    }
  },

  closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.remove("active");
      document.body.style.overflow = "";
    }
  },

  handleBackdropClick(event, modalId) {
    if (event.target.id === modalId) {
      this.closeModal(modalId);
    }
  },

  initDateInputs() {
    const today = this.getLocalTodayISO();
    const dateInput = document.getElementById("new-trx-tanggal");
    if (dateInput) dateInput.value = today;

    // Inisialisasi rentang tanggal filter transaksi ke Bulan Ini
    const range = this.getDateRangeForPreset("bulan-ini");
    const startInput = document.getElementById("trx-date-start");
    const endInput = document.getElementById("trx-date-end");
    if (startInput) startInput.value = range.start;
    if (endInput) endInput.value = range.end;
  }
};

// =============================================================================
// MODUL 1: AUTENTIKASI PENGGUNA (WARGA & PENGURUS RT) DENGAN REMEMBER ME 30 HARI
// =============================================================================
const HavalandAuth = {
  currentUser: null,
  currentSession: null,
  serverToken: null,
  THIRTY_DAYS_MS: 30 * 24 * 60 * 60 * 1000, // 30 hari dalam milidetik (2.592.000.000 ms)

  getToken() {
    if (this.serverToken && String(this.serverToken).includes(".")) {
      return this.serverToken;
    }
    const candidate = this.currentSession && (this.currentSession.serverToken || this.currentSession.token);
    if (candidate && String(candidate).includes(".")) {
      return candidate;
    }
    return null;
  },

  init() {
    try {
      const sessionStr = localStorage.getItem("havaland_auth_session") || sessionStorage.getItem("havaland_auth_session");
      if (sessionStr) {
        const session = JSON.parse(sessionStr);
        const now = Date.now();

        // 1. Cek apakah sesi dibatasi 30 hari dan sudah kedaluwarsa (> 30 hari)
        if (session.expiresAt && now > session.expiresAt) {
          console.warn("Masa aktif login 30 hari telah berakhir. Pengguna diminta login kembali.");
          this.clearSession();
          this.currentUser = null;
          this.currentSession = null;
          this.serverToken = null;
          this.updateUI();

          setTimeout(() => {
            HavalandUtils.showToast(
              "Sesi Berakhir (30 Hari)",
              "Masa aktif login 30 hari Anda telah berakhir demi keamanan. Silakan masuk kembali.",
              "warning"
            );
            this.openLoginModal();
          }, 800);
          return;
        }

        // 2. Sesi masih sah dan berlaku dalam 30 hari
        if (session.user) {
          this.currentUser = session.user;
          this.currentSession = session;
          this.serverToken = this.getToken();
          const sisaHari = session.expiresAt
            ? Math.max(1, Math.ceil((session.expiresAt - now) / (24 * 60 * 60 * 1000)))
            : null;
          console.log(`Pengguna otomatis masuk via Remember Me: ${this.currentUser.nama} (Sisa masa aktif: ${sisaHari || 'Sesi Tab'} hari)`);
        }
      } else {
        // Fallback backward compatibility untuk data lama
        const savedUser = localStorage.getItem("havaland_auth_user");
        if (savedUser) {
          const userObj = JSON.parse(savedUser);
          this.saveSession(userObj, true);
        }
      }
    } catch (e) {
      this.clearSession();
      this.currentUser = null;
      this.currentSession = null;
      this.serverToken = null;
    }
    this.updateUI();
  },

  saveSession(user, rememberMe = true, serverToken = null) {
    this.currentUser = user;
    const now = Date.now();
    const expiresAt = rememberMe ? now + this.THIRTY_DAYS_MS : null;

    // Use crypto.randomUUID for secure client-side token, or server token if available
    const clientToken = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : 'havaland_' + Date.now().toString(36) + Math.random().toString(36).slice(2);

    const session = {
      user: user,
      rememberMe: !!rememberMe,
      loginAt: now,
      expiresAt: expiresAt,
      token: serverToken || clientToken,
      serverToken: serverToken || null
    };

    this.currentSession = session;
    this.serverToken = serverToken || null;

    if (rememberMe) {
      localStorage.setItem("havaland_auth_session", JSON.stringify(session));
      localStorage.setItem("havaland_auth_user", JSON.stringify(user));
      sessionStorage.removeItem("havaland_auth_session");
    } else {
      sessionStorage.setItem("havaland_auth_session", JSON.stringify(session));
      localStorage.removeItem("havaland_auth_session");
      localStorage.removeItem("havaland_auth_user");
    }

    if (typeof HavalandSlider !== "undefined" && typeof HavalandSlider.flushUnsyncedSlides === "function" && this.isAdmin() && serverToken) {
      HavalandSlider.flushUnsyncedSlides();
    }
  },

  clearSession() {
    this.currentUser = null;
    this.currentSession = null;
    localStorage.removeItem("havaland_auth_session");
    localStorage.removeItem("havaland_auth_user");
    sessionStorage.removeItem("havaland_auth_session");
  },

  isLoggedIn() {
    return !!this.currentUser;
  },

  isAdmin() {
    return !!(this.currentUser && (this.currentUser.isAdmin || this.currentUser.role === 'Administrator RT' || this.currentUser.role === 'Admin RT'));
  },

  isBendahara() {
    if (!this.currentUser) return false;
    return this.isAdmin() || this.currentUser.role === 'Bendahara RT';
  },

  isFinanceManager() {
    return this.isAdmin() || this.isBendahara();
  },

  isPengurus() {
    if (!this.currentUser) return false;
    return this.isAdmin() || this.currentUser.role === 'Pengurus RT' || this.currentUser.role === 'Bendahara RT';
  },

  getCurrentUser() {
    return this.currentUser;
  },

  togglePasswordVisibility(inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const isMasked = input.type === "password";
    input.type = isMasked ? "text" : "password";
    if (btn) {
      btn.setAttribute("aria-pressed", isMasked ? "true" : "false");
      const openIcon = btn.querySelector(".icon-eye-open");
      const closedIcon = btn.querySelector(".icon-eye-closed");
      if (openIcon) openIcon.style.display = isMasked ? "none" : "block";
      if (closedIcon) closedIcon.style.display = isMasked ? "block" : "none";
    }
  },

  resetPasswordField(inputId) {
    const input = document.getElementById(inputId);
    if (!input) return;
    input.type = "password";
    const wrapper = input.closest ? input.closest(".password-input-wrapper") : null;
    const btn = wrapper ? wrapper.querySelector(".password-toggle-btn") : null;
    if (btn) {
      btn.setAttribute("aria-pressed", "false");
      const openIcon = btn.querySelector(".icon-eye-open");
      const closedIcon = btn.querySelector(".icon-eye-closed");
      if (openIcon) openIcon.style.display = "block";
      if (closedIcon) closedIcon.style.display = "none";
    }
  },

  openLoginModal(targetRole = null) {
    const userInput = document.getElementById("login-username");
    const passInput = document.getElementById("login-password");
    const errMsg = document.getElementById("login-error-msg");
    const rememberCheckbox = document.getElementById("login-remember-me");

    if (userInput) userInput.value = "";
    if (passInput) passInput.value = "";
    this.resetPasswordField("login-password");
    if (errMsg) errMsg.style.display = "none";
    if (rememberCheckbox) rememberCheckbox.checked = true;

    HavalandApp.openModal("modal-login");
  },

  async handleFormLogin(event) {
    event.preventDefault();
    const userVal = document.getElementById("login-username").value.trim().toLowerCase();
    const passVal = document.getElementById("login-password").value.trim();
    const errMsg = document.getElementById("login-error-msg");
    const rememberCheckbox = document.getElementById("login-remember-me");
    const rememberMe = rememberCheckbox ? rememberCheckbox.checked : true;
    const loginBtn = event.target.querySelector('button[type="submit"]');

    if (!userVal || !passVal) {
      if (errMsg) { errMsg.textContent = "Nama pengguna dan kata sandi wajib diisi."; errMsg.style.display = "block"; }
      return;
    }

    // Disable button during request
    if (loginBtn) { loginBtn.disabled = true; loginBtn.textContent = "Memproses..."; }

    try {
      // Try server-side authentication first
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: userVal, password: passVal })
      });

      let result = {};
      try { result = await response.json(); } catch (parseErr) { }

      if (response.ok && result.success && result.user) {
        // Server auth succeeded — save session with server token
        const serverUser = result.user;
        this.serverToken = result.token;
        this.saveSession(serverUser, rememberMe, result.token);
        this.updateUI();
        HavalandApp.closeModal("modal-login");

        const durasiMsg = rememberMe ? " (Ingat Saya: Tetap masuk 30 hari)" : " (Sesi sementara)";
        HavalandUtils.showToast(
          "Berhasil Masuk",
          `Selamat datang, ${serverUser.nama}! Anda masuk sebagai ${serverUser.role}.${durasiMsg}`,
          "success"
        );
        if (typeof HavalandSettings !== "undefined") {
          HavalandSettings.renderBackupSection();
        }
        HavalandApp.fetchCloudData(false);
        if (loginBtn) { loginBtn.disabled = false; loginBtn.textContent = "Masuk"; }
        return;
      }

      if (response.status !== 404 && response.status !== 405 && response.status !== 501) {
        if (errMsg) {
          errMsg.textContent = result.error || "Nama pengguna atau kata sandi tidak cocok. Silakan coba lagi.";
          errMsg.style.display = "block";
        }
        if (loginBtn) { loginBtn.disabled = false; loginBtn.textContent = "Masuk"; }
        return;
      }
    } catch (fetchErr) {
      // Server not available — fallback to local-only mode (demo/offline)
      console.warn("Server auth unavailable, trying local fallback:", fetchErr.message);
    }

    // Fallback: local authentication for offline mode
    if (userVal === "admin" && passVal === "Amalia2125") {
      const adminUser = HavalandData.akunPengguna.find(u => u.username === "admin") || {
        username: "admin",
        nama: "Admin RT 04 Havaland",
        role: "Administrator RT",
        blok: "Kantor RT",
        isAdmin: true
      };
      this.saveSession(adminUser, rememberMe);
      this.updateUI();
      HavalandApp.closeModal("modal-login");
      const durasiMsg = rememberMe ? " (Ingat Saya: 30 hari aktif)" : "";
      HavalandUtils.showToast(
        "Berhasil Masuk",
        `Selamat datang, ${adminUser.nama}! Anda masuk sebagai Administrator RT.${durasiMsg}`,
        "success"
      );
      if (typeof HavalandSettings !== "undefined") {
        HavalandSettings.renderBackupSection();
      }
    } else {
      // Check custom users created in localStorage
      let foundUser = null;
      const local = localStorage.getItem("havaland_custom_users");
      if (local) {
        try {
          const list = JSON.parse(local);
          foundUser = list.find(u => u.username.toLowerCase() === userVal && u.password === passVal);
        } catch (e) { }
      }

      if (foundUser) {
        const sessionUser = {
          username: foundUser.username,
          nama: foundUser.nama,
          role: foundUser.role,
          blok: foundUser.blok,
          isAdmin: Boolean(foundUser.is_admin)
        };
        this.saveSession(sessionUser, rememberMe);
        this.updateUI();
        HavalandApp.closeModal("modal-login");
        const durasiMsg = rememberMe ? " (Ingat Saya: 30 hari aktif)" : "";
        HavalandUtils.showToast(
          "Berhasil Masuk",
          `Selamat datang, ${sessionUser.nama}! Anda masuk sebagai ${sessionUser.role}.${durasiMsg}`,
          "success"
        );
        if (typeof HavalandSettings !== "undefined") {
          HavalandSettings.renderBackupSection();
        }
      } else {
        if (errMsg) {
          errMsg.textContent = "Nama pengguna atau kata sandi tidak cocok. Silakan coba lagi.";
          errMsg.style.display = "block";
        }
      }
    }

    if (loginBtn) { loginBtn.disabled = false; loginBtn.textContent = "Masuk"; }
  },

  quickLogin(accountKey) {
    if (accountKey === "admin") {
      const target = HavalandData.akunPengguna.find(u => u.username === "admin");
      if (target) {
        const rememberCheckbox = document.getElementById("login-remember-me");
        const rememberMe = rememberCheckbox ? rememberCheckbox.checked : true;

        this.saveSession(target, rememberMe);
        this.updateUI();
        HavalandApp.closeModal("modal-login");
        HavalandUtils.showToast(
          "Masuk Berhasil",
          `Masuk sebagai ${target.nama} (${target.role})`,
          "success"
        );
        if (typeof HavalandSettings !== "undefined") {
          HavalandSettings.renderBackupSection();
        }
      }
    }
  },

  logout() {
    const token = this.getToken();
    // Notify server to revoke token (fire-and-forget)
    if (token) {
      try {
        fetch("/api/auth/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({ action: "logout" })
        }).catch(() => { });
      } catch (e) { /* ignore */ }
    }
    this.serverToken = null;
    this.clearSession();
    this.updateUI();
    if (typeof HavalandSettings !== "undefined") {
      HavalandSettings.renderBackupSection();
    }
    HavalandUtils.showToast("Keluar Akun", "Anda telah keluar dari akun. Berjalan dalam mode pengunjung.", "info");
  },

  handleClickAuth() {
    if (this.currentUser) {
      let infoSesi = "";
      if (this.currentSession && this.currentSession.expiresAt) {
        const sisaHari = Math.max(1, Math.ceil((this.currentSession.expiresAt - Date.now()) / (24 * 60 * 60 * 1000)));
        infoSesi = `\nStatus Sesi: Ingat Saya aktif (Sisa masa berlaku: ${sisaHari} hari lagi)\n`;
      } else if (this.currentSession && !this.currentSession.rememberMe) {
        infoSesi = `\nStatus Sesi: Sementara (akan keluar saat tab ditutup)\n`;
      }

      const msg = `Halo ${this.currentUser.nama} (${this.currentUser.role})!${infoSesi}\nApakah Anda ingin keluar (Logout) atau mengganti akun?`;
      if (confirm(msg)) {
        this.logout();
      }
    } else {
      this.openLoginModal();
    }
  },

  updateUI() {
    const btn = document.getElementById("user-auth-indicator");
    const nameLabel = document.getElementById("user-auth-name");
    const btnKelola = document.getElementById("btn-kelola-akun");
    if (!btn || !nameLabel) return;

    if (this.currentUser) {
      let roleBadge = "Warga";
      if (this.isAdmin()) {
        roleBadge = "Admin";
      } else if (this.currentUser.role === "Bendahara RT") {
        roleBadge = "Bendahara";
      } else if (this.currentUser.role === "Pengurus RT") {
        roleBadge = "Pengurus";
      }

      const rawName = this.currentUser.nama.split(",")[0].trim();
      const parts = rawName.split(" ").filter(p => !["Ir.", "dr.", "H.", "Hj.", "Drs.", "Dr.", "ST", "S.T."].includes(p));
      const shortName = parts[0] || rawName.split(" ")[0];
      nameLabel.innerHTML = `${HavalandUtils.escapeHtml(shortName)} <span class="auth-role-hint" style="font-size: 0.7rem; opacity: 0.85;">(${roleBadge})</span>`;
      btn.classList.add("logged-in");
      btn.classList.remove("guest-mode");
      document.body.setAttribute("data-auth-state", "logged-in");

      let sisaText = "";
      if (this.currentSession && this.currentSession.expiresAt) {
        const sisaHari = Math.max(1, Math.ceil((this.currentSession.expiresAt - Date.now()) / (24 * 60 * 60 * 1000)));
        sisaText = ` • Sesi aktif 30 hari (${sisaHari} hari lagi)`;
      }

      btn.setAttribute("title", `Masuk sebagai: ${this.currentUser.nama} (${this.currentUser.role})${sisaText} • Klik untuk keluar`);
    } else {
      nameLabel.innerHTML = `<span>Mode Tamu</span> <span class="auth-role-hint" style="font-size: 0.7rem; opacity: 0.85;">(Hanya Lihat)</span>`;
      btn.classList.remove("logged-in");
      btn.classList.add("guest-mode");
      btn.setAttribute("title", "Anda dalam Mode Tamu (Hanya Lihat Data). Klik untuk Masuk Akun Warga/Pengurus.");
      document.body.setAttribute("data-auth-state", "guest");
    }

    // Toggle Kelola Akun button visibility for Administrator RT only
    if (btnKelola) {
      btnKelola.style.display = this.isAdmin() ? "inline-flex" : "none";
    }

    // Toggle tombol khusus admin (Tambah Warga, Tambah Agenda, Tambah Kontak, dll.)
    document.querySelectorAll(".admin-only-btn").forEach(el => {
      el.style.display = this.isAdmin() ? "inline-flex" : "none";
    });

    // Toggle tombol khusus pengelola keuangan kas (Admin RT & Bendahara RT)
    document.querySelectorAll(".finance-only-btn").forEach(el => {
      el.style.display = this.isFinanceManager() ? "inline-flex" : "none";
    });

    // Refresh antarmuka dinamis sesuai status hak akses (CRUD/Hapus/Vote/Iuran)
    if (typeof HavalandApp !== "undefined" && HavalandApp.initialized) {
      HavalandApp.filterWarga();
      HavalandApp.renderKontak();
      HavalandApp.renderKPIs();
      HavalandApp.renderMiniChart();
      HavalandApp.renderExpenseAllocations();
      HavalandApp.filterTransaksi();
      HavalandApp.renderKegiatan(HavalandApp.currentKegiatanFilter || "semua");
      HavalandApp.renderBerandaHighlights();
      HavalandApp.renderAspirasi();
      HavalandApp.updateCekIuranDetail();
    }
    if (typeof HavalandProposals !== "undefined") {
      HavalandProposals.renderSlider();
    }
    if (typeof HavalandSlider !== "undefined") {
      HavalandSlider.updateAdminUI();
      HavalandSlider.render(); // refresh to show/hide delete buttons on slides
    }
  }
};

// =============================================================================
// MODUL 2: PENGATURAN TAMPILAN, MODEL TEMA, BAYANGAN & MODE RINGAN
// =============================================================================
const HavalandSettings = {
  palette: "emerald",
  shadow: "medium",
  liteMode: false,
  fontSize: "normal",
  btnSize: "normal",

  init() {
    const savedPalette = localStorage.getItem("havaland_palette") || "emerald";
    const savedShadow = localStorage.getItem("havaland_card_shadow") || "medium";
    const savedLite = localStorage.getItem("havaland_litemode") === "true";
    const savedFontSize = localStorage.getItem("havaland_font_size") || "normal";
    const savedBtnSize = localStorage.getItem("havaland_btn_size") || "normal";

    this.setPalette(savedPalette, false);
    this.setShadow(savedShadow, false);
    this.toggleLiteMode(savedLite, false);
    this.setFontSize(savedFontSize, false);
    this.setBtnSize(savedBtnSize, false);
    this.updateThemeLabel();
  },

  setFontSize(size, notify = true) {
    this.fontSize = size;
    document.documentElement.setAttribute("data-font-size", size);
    localStorage.setItem("havaland_font_size", size);

    document.querySelectorAll(".font-size-btn").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-font-size") === size);
    });

    if (notify) {
      const labels = {
        small: "Kecil (90%)",
        normal: "Standar (100%)",
        large: "Besar (112%)",
        xlarge: "Ekstra Besar (125%)"
      };
      HavalandUtils.showToast(
        "Ukuran Tulisan Diubah",
        `Ukuran huruf sekarang: ${labels[size] || size}`,
        "info"
      );
    }
  },

  setBtnSize(size, notify = true) {
    this.btnSize = size;
    document.documentElement.setAttribute("data-btn-size", size);
    localStorage.setItem("havaland_btn_size", size);

    document.querySelectorAll(".btn-size-btn").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-btn-size") === size);
    });

    if (notify) {
      const labels = {
        compact: "Kompak (Hemat Ruang)",
        normal: "Standar (100%)",
        large: "Besar (Mudah Diklik)",
        xlarge: "Ekstra Luas (Aksesibilitas)"
      };
      HavalandUtils.showToast(
        "Ukuran Tombol & Ikon Diubah",
        `Ukuran tombol & ikon: ${labels[size] || size}`,
        "info"
      );
    }
  },

  setPalette(paletteName, notify = true) {
    this.palette = paletteName;
    document.documentElement.setAttribute("data-theme-palette", paletteName);
    localStorage.setItem("havaland_palette", paletteName);

    document.querySelectorAll(".palette-item").forEach(item => {
      item.classList.toggle("active", item.getAttribute("data-palette") === paletteName);
    });

    if (notify) {
      HavalandUtils.showToast(
        "Nuansa Tema Diubah",
        `Model tema ${paletteName.toUpperCase()} aktif`,
        "info"
      );
    }
  },

  setShadow(shadowLevel, notify = true) {
    this.shadow = shadowLevel;
    document.documentElement.setAttribute("data-card-shadow", shadowLevel);
    localStorage.setItem("havaland_card_shadow", shadowLevel);

    document.querySelectorAll(".shadow-btn").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-shadow") === shadowLevel);
    });

    if (notify) {
      HavalandUtils.showToast(
        "Bayangan Kartu Diubah",
        `Tingkat bayangan kartu: ${shadowLevel.toUpperCase()}`,
        "info"
      );
    }
  },

  toggleLiteMode(forceVal = null, notify = true) {
    if (forceVal !== null) {
      this.liteMode = !!forceVal;
    } else {
      this.liteMode = !this.liteMode;
    }

    localStorage.setItem("havaland_litemode", this.liteMode ? "true" : "false");
    document.body.classList.toggle("lite-mode", this.liteMode);

    const switchEl = document.getElementById("switch-lite-mode");
    if (switchEl) {
      switchEl.classList.toggle("active", this.liteMode);
      switchEl.setAttribute("aria-checked", this.liteMode ? "true" : "false");
    }

    if (typeof HavalandApp !== "undefined" && typeof HavalandApp.updateScroll3D === "function") {
      HavalandApp.updateScroll3D();
    }

    if (notify) {
      if (this.liteMode) {
        HavalandUtils.showToast(
          "Mode Ringan Aktif",
          "Semua animasi scroll, efek hover, dan transisi dimatikan untuk performa hemat daya.",
          "info"
        );
      } else {
        HavalandUtils.showToast(
          "Mode Ringan Dinonaktifkan",
          "Website kembali menampilkan animasi visual penuh.",
          "info"
        );
      }
    }
  },

  updateThemeLabel() {
    const themeLabels = {
      light: "Mode Terang",
      dark: "Mode Gelap",
      amoled: "Mode Gelap AMOLED"
    };
    const lbl = document.getElementById("settings-theme-label");
    if (lbl) {
      lbl.textContent = themeLabels[HavalandApp.currentTheme] || "Mode Terang";
    }

    document.querySelectorAll(".theme-mode-btn").forEach(btn => {
      const isMatch = btn.getAttribute("data-theme-mode") === HavalandApp.currentTheme;
      btn.classList.toggle("active", isMatch);
      btn.setAttribute("aria-pressed", isMatch ? "true" : "false");
    });
  },

  openModal() {
    this.renderBackupSection();
    this.updateThemeLabel();

    // Sync active button states with current values
    document.querySelectorAll(".font-size-btn").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-font-size") === this.fontSize);
    });
    document.querySelectorAll(".btn-size-btn").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-btn-size") === this.btnSize);
    });
    document.querySelectorAll(".palette-item").forEach(item => {
      item.classList.toggle("active", item.getAttribute("data-palette") === this.palette);
    });
    document.querySelectorAll(".shadow-btn").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-shadow") === this.shadow);
    });

    HavalandApp.openModal("modal-pengaturan");
  },

  renderBackupSection() {
    const container = document.getElementById("backup-controls-container");
    if (!container) return;

    const isAdmin = HavalandAuth.isAdmin();
    const folder = localStorage.getItem("havaland_backup_folder") || "D:\\koding\\Warga Havaland\\backups";
    const autoBackup = localStorage.getItem("havaland_auto_backup") === "true";
    const lastSnapshot = localStorage.getItem("havaland_last_snapshot_time") || "Belum ada snapshot";

    if (!isAdmin) {
      container.innerHTML = `
        <div class="admin-locked-box">
          <svg class="w-5 h-5" style="color: var(--accent-gold); flex-shrink: 0; margin-top: 2px;" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>
          <div style="flex: 1;">
            <div style="font-weight: 700; color: var(--text-primary); margin-bottom: 2px;">Fitur Khusus Administrator / Pengurus RT</div>
            <div style="margin-bottom: 0.6rem; line-height: 1.4;">Pengaturan cadangan (backup), pemulihan data (restore), dan penunjukan folder otomatis hanya dapat diakses oleh Admin RT / Bendahara demi keamanan data warga.</div>
            <button type="button" class="btn btn-secondary btn-sm" onclick="HavalandAuth.openLoginModal('admin')" style="font-size: 0.75rem;">
              Masuk Sebagai Admin RT (Pak RT / Bendahara)
            </button>
          </div>
        </div>
      `;
      return;
    }

    // Tampilan Admin Terverifikasi
    container.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 0.85rem;">
        <div style="display: flex; align-items: center; justify-content: space-between; background: rgba(16, 185, 129, 0.1); border: 1px solid var(--accent); padding: 0.6rem 0.85rem; border-radius: var(--radius-md);">
          <div style="display: flex; align-items: center; gap: 0.5rem; font-size: 0.82rem; font-weight: 700; color: var(--primary);">
            <span>Akses Terverifikasi:</span>
            <span>${HavalandAuth.getCurrentUser()?.nama} (${HavalandAuth.getCurrentUser()?.role})</span>
          </div>
          <span class="badge badge-success" style="font-size: 0.7rem;">Akses Penuh</span>
        </div>

        <!-- Tombol Manajemen Akun Warga & Akses -->
        <button type="button" class="btn btn-outline-primary btn-sm" onclick="HavalandApp.closeModal('modal-pengaturan'); HavalandUserManagement.openModal();" style="justify-content: center; width: 100%; padding: 0.5rem 0.85rem; font-weight: 600;">
          <svg class="w-4 h-4 mr-1.5" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"/></svg>
          Buka Manajemen Akun & Hak Akses Warga
        </button>

        <!-- Tombol Backup Manual & Restore -->
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.6rem;">
          <button type="button" class="btn btn-primary btn-sm" onclick="HavalandBackup.exportJSON()" style="justify-content: center;">
            <svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
            Unduh Backup JSON
          </button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="HavalandBackup.triggerFileInput()" style="justify-content: center;">
            <svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l4-4m0 0l4 4m-4-4v12"/></svg>
            Pulihkan Data JSON
          </button>
        </div>

        <!-- Folder Penunjukan & Auto Backup -->
        <div class="card" style="background: var(--bg-subtle); padding: 0.85rem; border-radius: var(--radius-md); border: 1px solid var(--surface-border);">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 0.5rem;">
            <div>
              <div style="font-size: 0.82rem; font-weight: 700; color: var(--text-primary);">Lokasi Folder Penyimpanan Cadangan:</div>
              <div style="font-size: 0.75rem; color: var(--text-muted); word-break: break-all;" id="backup-folder-display">${folder}</div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" onclick="HavalandBackup.selectFolder()" style="font-size: 0.72rem; padding: 3px 8px; flex-shrink: 0;">
              Ganti Folder
            </button>
          </div>

          <div style="display: flex; align-items: center; justify-content: space-between; border-top: 1px dashed var(--surface-border); padding-top: 0.6rem; margin-top: 0.6rem;">
            <div>
              <div style="font-size: 0.82rem; font-weight: 700; color: var(--text-primary);">Otomatis Cadangkan Setiap Ada CRUD</div>
              <div style="font-size: 0.72rem; color: var(--text-muted);">Simpan snapshot lokal otomatis saat ada transaksi, kegiatan, atau usulan baru</div>
            </div>
            <div class="switch-input ${autoBackup ? 'active' : ''}" style="cursor: pointer;" onclick="HavalandBackup.toggleAutoBackup()"></div>
          </div>

          <div style="display: flex; align-items: center; justify-content: space-between; border-top: 1px dashed var(--surface-border); padding-top: 0.6rem; margin-top: 0.6rem; font-size: 0.75rem;">
            <span style="color: var(--text-muted);">Snapshot Terakhir: <strong style="color: var(--text-primary);">${lastSnapshot}</strong></span>
            <button type="button" class="btn btn-sm" style="font-size: 0.72rem; color: var(--primary); text-decoration: underline; background: transparent; padding: 0;" onclick="HavalandBackup.restoreLastSnapshot()">
              Pulihkan dari Snapshot
            </button>
          </div>
        </div>
      </div>
    `;
  }
};

// =============================================================================
// MODUL 3: CADANGAN & PEMULIHAN DATA (BACKUP & RESTORE DENGAN HAK ADMIN)
// =============================================================================
const HavalandBackup = {
  directoryHandle: null,

  exportJSON() {
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Ditolak", "Hanya Administrator RT yang berhak mengunduh cadangan data.", "error");
      return;
    }

    const payload = {
      havalandMeta: {
        portal: "Pusat Informasi Warga Havaland RT 04 / RW 08",
        versi: "2.1",
        diexportPada: new Date().toISOString(),
        diexportOleh: HavalandAuth.getCurrentUser()?.nama || "Admin RT"
      },
      transaksi: HavalandData.transaksi,
      kegiatan: HavalandData.kegiatan,
      warga: HavalandData.warga,
      aspirasi: HavalandData.aspirasi,
      usulanIde: HavalandData.usulanIde,
      kasSummary: HavalandData.kasSummary,
      slides: (typeof HavalandSlider !== "undefined" && Array.isArray(HavalandSlider.slides)) ? HavalandSlider.slides : []
    };

    const jsonString = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonString], { type: "application/json;charset=utf-8" });
    const filename = `havaland_backup_${new Date().toISOString().slice(0, 10)}.json`;

    // Download trigger
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    // Save as latest snapshot (aman terhadap batas kuota localStorage jika ada banyak gambar base64)
    try {
      localStorage.setItem("havaland_latest_snapshot", jsonString);
      localStorage.setItem("havaland_last_snapshot_time", new Date().toLocaleString("id-ID"));
    } catch (e) {
      console.warn("Snapshot JSON penuh di localStorage, menyimpan versi ringkas:", e);
      try {
        const compactPayload = {
          ...payload,
          slides: payload.slides.filter(s => s && !String(s.url || "").startsWith("data:image/"))
        };
        localStorage.setItem("havaland_latest_snapshot", JSON.stringify(compactPayload));
        localStorage.setItem("havaland_last_snapshot_time", new Date().toLocaleString("id-ID"));
      } catch (e2) { }
    }
    if (typeof HavalandSettings !== "undefined") {
      HavalandSettings.renderBackupSection();
    }

    HavalandUtils.showToast("Backup Berhasil", `Berkas cadangan ${filename} berhasil diunduh!`, "success");
  },

  triggerFileInput() {
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Ditolak", "Hanya Administrator RT yang berhak memulihkan data.", "error");
      return;
    }
    const input = document.getElementById("backup-file-input");
    if (input) {
      input.value = "";
      input.click();
    }
  },

  handleFileSelected(event) {
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Ditolak", "Hanya Administrator RT yang berhak memulihkan data.", "error");
      return;
    }

    const file = event.target.files && event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsed = JSON.parse(e.target.result);

        // Validasi struktur data
        if (!parsed.transaksi && !parsed.kegiatan && !parsed.data) {
          throw new Error("Format berkas backup tidak valid.");
        }

        const dataSrc = parsed.data ? parsed.data : parsed;

        if (dataSrc.transaksi && Array.isArray(dataSrc.transaksi)) {
          HavalandData.transaksi = dataSrc.transaksi.map(t => HavalandApp.normalizeTransaksi(t));
          HavalandApp.sortTransaksiList();
          HavalandUtils.saveStorage("custom_transaksi_v2", HavalandData.transaksi);
        }
        if (dataSrc.kegiatan && Array.isArray(dataSrc.kegiatan)) {
          HavalandData.kegiatan = dataSrc.kegiatan;
          HavalandUtils.saveStorage("custom_kegiatan_v2", dataSrc.kegiatan);
        }
        if (dataSrc.usulanIde && Array.isArray(dataSrc.usulanIde)) {
          HavalandData.usulanIde = dataSrc.usulanIde;
          HavalandUtils.saveStorage("custom_usulan", dataSrc.usulanIde);
        }
        if (dataSrc.warga && Array.isArray(dataSrc.warga)) {
          HavalandData.warga = dataSrc.warga;
        }
        if (dataSrc.aspirasi && Array.isArray(dataSrc.aspirasi)) {
          HavalandData.aspirasi = dataSrc.aspirasi;
          HavalandUtils.saveStorage("custom_aspirasi", dataSrc.aspirasi);
        }
        if (dataSrc.slides && Array.isArray(dataSrc.slides) && typeof HavalandSlider !== "undefined") {
          HavalandSlider.slides = HavalandSlider.normalizeSlideList(dataSrc.slides);
          HavalandSlider.slides.forEach((s) => {
            if (HavalandSlider.isCustomSlide(s)) {
              HavalandSlider.markSlideUnsynced(s.id, true);
            }
          });
          HavalandSlider.saveSlides();
          HavalandSlider.render();
          if (typeof HavalandSlider.flushUnsyncedSlides === "function") {
            HavalandSlider.flushUnsyncedSlides();
          }
        }

        // Re-render semua antarmuka
        HavalandApp.recalculateSummary();
        HavalandApp.renderKPIs();
        HavalandApp.renderMiniChart();
        HavalandApp.renderExpenseAllocations();
        HavalandApp.renderBerandaHighlights();
        HavalandApp.renderTransaksi();
        HavalandApp.renderKegiatan("semua");
        HavalandApp.renderWarga();
        HavalandProposals.renderSlider();

        HavalandUtils.showToast(
          "Pemulihan Berhasil",
          "Seluruh data transaksi, kegiatan, dan usulan berhasil dipulihkan dari berkas backup!",
          "success"
        );
      } catch (err) {
        alert("Gagal membaca file backup: " + err.message);
      }
    };
    reader.readAsText(file);
  },

  async selectFolder() {
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Ditolak", "Hanya Administrator RT yang berhak mengatur lokasi folder backup.", "error");
      return;
    }

    if ("showDirectoryPicker" in window) {
      try {
        const dirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
        this.directoryHandle = dirHandle;
        localStorage.setItem("havaland_backup_folder", dirHandle.name);
        HavalandUtils.showToast(
          "Folder Ditunjuk",
          `Folder '${dirHandle.name}' berhasil ditetapkan sebagai lokasi backup otomatis.`,
          "success"
        );
        HavalandSettings.renderBackupSection();
      } catch (e) {
        // User cancelled picker
      }
    } else {
      const cur = localStorage.getItem("havaland_backup_folder") || "D:\\koding\\Warga Havaland\\backups";
      const manual = prompt("Tentukan path folder lokasi pencadangan otomatis di komputer Anda:", cur);
      if (manual && manual.trim()) {
        localStorage.setItem("havaland_backup_folder", manual.trim());
        HavalandUtils.showToast("Lokasi Disimpan", `Lokasi folder disetel ke: ${manual.trim()}`, "info");
        HavalandSettings.renderBackupSection();
      }
    }
  },

  toggleAutoBackup() {
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Ditolak", "Hanya Administrator RT yang dapat mengubah pengaturan backup otomatis.", "error");
      return;
    }

    const current = localStorage.getItem("havaland_auto_backup") === "true";
    const nextVal = !current;
    localStorage.setItem("havaland_auto_backup", nextVal ? "true" : "false");
    HavalandSettings.renderBackupSection();
    HavalandUtils.showToast(
      "Backup Otomatis",
      nextVal ? "Pencadangan otomatis setiap operasi CRUD diaktifkan!" : "Pencadangan otomatis dinonaktifkan.",
      "info"
    );
  },

  autoSnapshot() {
    const isAuto = localStorage.getItem("havaland_auto_backup") === "true";
    if (!isAuto) return;

    const payload = {
      timestamp: new Date().toISOString(),
      transaksi: HavalandData.transaksi,
      kegiatan: HavalandData.kegiatan,
      usulanIde: HavalandData.usulanIde,
      kasSummary: HavalandData.kasSummary,
      slides: (typeof HavalandSlider !== "undefined" && Array.isArray(HavalandSlider.slides)) ? HavalandSlider.slides : []
    };

    try {
      localStorage.setItem("havaland_latest_snapshot", JSON.stringify(payload));
      localStorage.setItem("havaland_last_snapshot_time", new Date().toLocaleString("id-ID"));
    } catch (e) {
      try {
        const compactPayload = {
          ...payload,
          slides: payload.slides.filter(s => s && !String(s.url || "").startsWith("data:image/"))
        };
        localStorage.setItem("havaland_latest_snapshot", JSON.stringify(compactPayload));
        localStorage.setItem("havaland_last_snapshot_time", new Date().toLocaleString("id-ID"));
      } catch (e2) { }
    }
    console.log("Auto-snapshot data Havaland berhasil disimpan.");
  },

  restoreLastSnapshot() {
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Ditolak", "Hanya Administrator RT yang dapat memulihkan snapshot.", "error");
      return;
    }

    const snap = localStorage.getItem("havaland_latest_snapshot");
    if (!snap) {
      HavalandUtils.showToast("Snapshot Kosong", "Belum ada snapshot cadangan yang tersimpan.", "warning");
      return;
    }

    if (!confirm("Pulihkan data dari snapshot terakhir yang tersimpan secara lokal?")) return;

    try {
      const parsed = JSON.parse(snap);
      if (parsed.transaksi) {
        HavalandData.transaksi = parsed.transaksi.map(t => HavalandApp.normalizeTransaksi(t));
        HavalandApp.sortTransaksiList();
        HavalandUtils.saveStorage("custom_transaksi_v2", HavalandData.transaksi);
      }
      if (parsed.kegiatan) {
        HavalandData.kegiatan = parsed.kegiatan;
        HavalandUtils.saveStorage("custom_kegiatan_v2", parsed.kegiatan);
      }
      if (parsed.usulanIde) HavalandData.usulanIde = parsed.usulanIde;
      if (Array.isArray(parsed.slides) && typeof HavalandSlider !== "undefined") {
        HavalandSlider.slides = HavalandSlider.normalizeSlideList(parsed.slides);
        HavalandSlider.slides.forEach((s) => {
          if (HavalandSlider.isCustomSlide(s)) {
            HavalandSlider.markSlideUnsynced(s.id, true);
          }
        });
        HavalandSlider.saveSlides();
        HavalandSlider.render();
        if (typeof HavalandSlider.flushUnsyncedSlides === "function") {
          HavalandSlider.flushUnsyncedSlides();
        }
      }

      HavalandApp.recalculateSummary();
      HavalandApp.renderKPIs();
      HavalandApp.renderMiniChart();
      HavalandApp.renderExpenseAllocations();
      HavalandApp.renderTransaksi();
      HavalandApp.renderKegiatan("semua");
      HavalandApp.renderBerandaHighlights();
      HavalandProposals.renderSlider();

      HavalandUtils.showToast("Dipulihkan", "Data berhasil dikembalikan dari snapshot terakhir!", "success");
    } catch (e) {
      HavalandUtils.showToast("Gagal", "Format snapshot rusak.", "error");
    }
  }
};

// =============================================================================
// MODUL 4: SLIDER LAPORAN & ASPIRASI FASILITAS (TERHUBUNG PENUH DENGAN #KONTAK)
// =============================================================================
const HavalandProposals = {
  init() {
    this.renderSlider();
  },

  renderSlider() {
    const track = document.getElementById("ideas-track");
    const list = (typeof HavalandData !== "undefined" && Array.isArray(HavalandData.aspirasi))
      ? HavalandData.aspirasi
      : [];

    const countBadge = document.getElementById("beranda-aspirasi-count-badge");
    if (countBadge) countBadge.textContent = `${list.length} Laporan`;

    if (!track) return;

    if (list.length === 0) {
      track.innerHTML = `<div style="padding: 1.5rem; color: var(--text-muted); font-size: 0.85rem;">Belum ada laporan atau aspirasi fasilitas yang terdaftar. Klik Kirim Laporan Baru untuk menyampaikan laporan fasilitas umum!</div>`;
      return;
    }

    const esc = HavalandUtils.escapeHtml.bind(HavalandUtils);
    const canAdmin = typeof HavalandAuth !== "undefined" && HavalandAuth.isAdmin();
    const canPengurus = typeof HavalandAuth !== "undefined" && (canAdmin || HavalandAuth.isPengurus());

    let html = "";
    list.forEach(a => {
      let badgeStatus = "badge-warning";
      if (a.status === "Selesai") badgeStatus = "badge-success";
      else if (a.status === "Diproses") badgeStatus = "badge-info";

      const safeIdAttr = esc(a.id);
      const tanggapanText = a.tanggapan || "Laporan telah diterima sistem dan sedang dipantau pengurus RT.";

      html += `
        <div class="idea-card">
          <div>
            <div class="idea-top">
              <span class="badge ${badgeStatus}" style="font-size: 0.7rem;">${esc(a.status || "Diproses")}</span>
              <span class="badge badge-purple" style="font-size: 0.72rem;">${esc(a.kategori)}</span>
            </div>
            <div class="aspirasi-meta-row">
              <span style="color: var(--text-muted);">${HavalandUtils.formatTanggalSingkat(a.tanggal)}</span>
              <span style="font-weight: 700; color: var(--danger);">Urgensi: ${esc(a.urgensi || "Sedang")}</span>
            </div>
            <h4 class="idea-title">${esc(a.judul)}</h4>
            <div class="aspirasi-response-box">
              <strong>Tanggapan Pengurus RT:</strong> ${esc(tanggapanText)}
            </div>
          </div>

          <div>
            <div class="idea-author">
              <div class="quick-action-icon icon-emerald" style="width: 26px; height: 26px; min-width: 26px; min-height: 26px; border-radius: 50%;">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>
              </div>
              <div style="flex: 1;">
                <div>Oleh: <strong>${esc(a.pelapor)}</strong></div>
              </div>
            </div>

            <div class="idea-footer">
              <button type="button" class="btn btn-sm" style="font-size: 0.72rem; color: var(--primary); background: transparent; padding: 0;" onclick="HavalandProposals.shareIdeaWA('${safeIdAttr}')">
                Bagikan WA
              </button>
              <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
                ${canPengurus ? `
                <button type="button" class="btn btn-secondary btn-sm" style="padding: 1px 7px; font-size: 0.7rem; height: 24px;" onclick="HavalandApp.openEditAspirasiModal('${safeIdAttr}')" title="Edit / Tanggapi Laporan">
                  Edit & Tanggapi
                </button>
                ` : `
                <button type="button" class="btn btn-sm" style="font-size: 0.72rem; color: var(--text-muted); background: transparent; padding: 0;" onclick="HavalandApp.navigate('kontak')">
                  Detail
                </button>
                `}
                ${canAdmin ? `
                <button type="button" class="btn btn-sm" style="font-size: 0.7rem; color: var(--danger); background: transparent; border: 1px solid rgba(239, 68, 68, 0.25); padding: 1px 6px; height: 24px;" onclick="HavalandApp.hapusAspirasi('${safeIdAttr}')" title="Hapus Aspirasi (Admin RT)">
                  Hapus
                </button>
                ` : ''}
              </div>
            </div>
          </div>
        </div>
      `;
    });

    track.innerHTML = html;
  },

  slide(direction) {
    const track = document.getElementById("ideas-track");
    if (!track) return;
    track.scrollBy({ left: direction * 350, behavior: "smooth" });
  },

  shareIdeaWA(aspId) {
    const item = (HavalandData.aspirasi || []).find(a => a.id === aspId);
    if (!item) return;
    const pesan = `*LAPORAN & ASPIRASI FASILITAS HAVALAND*%0A%0A*Laporan:* ${encodeURIComponent(item.judul)}%0A*Kategori:* ${encodeURIComponent(item.kategori)}%0A*Pelapor:* ${encodeURIComponent(item.pelapor)}%0A*Urgensi:* ${encodeURIComponent(item.urgensi || "Sedang")}%0A*Status:* ${encodeURIComponent(item.status || "Diproses")}%0A%0A*Tanggapan Pengurus:* ${encodeURIComponent(item.tanggapan || "-")}`;
    window.open(`https://api.whatsapp.com/send?text=${pesan}`, "_blank");
  },

  openTambahModal() {
    if (typeof HavalandApp !== "undefined" && HavalandApp.openAspirasiModal) {
      HavalandApp.openAspirasiModal();
    }
  },

  handleSubmit(event) {
    event.preventDefault();
    if (!HavalandAuth.isLoggedIn()) {
      HavalandUtils.showToast("Akses Masuk Diperlukan", "Anda dalam Mode Tamu. Silakan masuk akun warga terlebih dahulu untuk mengajukan usulan ide.", "warning");
      HavalandAuth.openLoginModal();
      return;
    }

    const user = HavalandAuth.getCurrentUser();
    const judul = document.getElementById("usulan-judul").value.trim();
    const kategori = document.getElementById("usulan-kategori").value;
    const deskripsi = document.getElementById("usulan-deskripsi").value.trim();
    const manfaat = document.getElementById("usulan-manfaat").value.trim();

    if (!judul || !deskripsi) {
      HavalandUtils.showToast("Gagal", "Mohon lengkapi judul dan deskripsi usulan ide Anda", "error");
      return;
    }

    const newIdea = {
      id: `IDE-${Date.now().toString().slice(-6)}`,
      judul: judul,
      kategori: kategori,
      deskripsi: manfaat ? `${deskripsi} (Manfaat: ${manfaat})` : deskripsi,
      pengusul: user.nama,
      blok: user.blok || "Warga",
      tanggal: (typeof HavalandApp !== "undefined" && HavalandApp.getLocalTodayISO) ? HavalandApp.getLocalTodayISO() : new Date().toISOString().slice(0, 10),
      dukungan: 1,
      status: "Dalam Diskusi"
    };

    HavalandData.usulanIde.unshift(newIdea);
    HavalandUtils.saveStorage("custom_usulan", HavalandData.usulanIde);

    this.renderSlider();
    HavalandApp.closeModal("modal-tambah-usulan");
    document.getElementById("form-tambah-usulan").reset();

    if (typeof HavalandBackup !== "undefined") {
      HavalandBackup.autoSnapshot();
    }

    HavalandUtils.showToast(
      "Usulan Terkirim",
      `Gagasan '${judul}' dari ${user.nama} berhasil dicatat dan masuk ke kotak suara warga!`,
      "success"
    );

    if (typeof HavalandApp !== "undefined") {
      HavalandApp.syncCloudMutation("/api/usulan", "POST", newIdea)
        .then(res => { if (res && (res.unauthorized || res.error)) HavalandApp.fetchCloudData(false); });
    }
  }
};

// =============================================================================
// MODUL 5: MANAJEMEN AKUN & HAK AKSES WARGA (ROLE-BASED ACCESS CONTROL)
// =============================================================================
const HavalandUserManagement = {
  users: [],
  isLoading: false,

  init() {
    this.loadUsers();
  },

  async loadUsers() {
    this.isLoading = true;
    this.render();

    try {
      const token = HavalandAuth.getToken();
      if (token) {
        const res = await fetch("/api/users", {
          headers: { "Authorization": `Bearer ${token}` }
        });
        if (res.ok) {
          const result = await res.json();
          if (result.success && Array.isArray(result.data) && result.data.length > 0) {
            this.users = result.data;
            this.isLoading = false;
            this.render();
            return;
          }
        }
      }
    } catch (e) {
      console.warn("Gagal memuat akun dari server API, menggunakan data lokal:", e.message);
    }

    // Fallback: Local storage custom users + default admin
    const local = localStorage.getItem("havaland_custom_users");
    let customUsers = [];
    if (local) {
      try { customUsers = JSON.parse(local); } catch (e) { }
    }

    const defaultAdmin = {
      id: "USR-ADMIN-01",
      username: "admin",
      nama: "Admin RT 04 Havaland",
      role: "Administrator RT",
      blok: "Kantor RT",
      is_admin: true,
      created_at: "2026-09-01T00:00:00Z"
    };

    // Ensure admin is always present and first
    this.users = [defaultAdmin, ...customUsers.filter(u => u.username !== "admin")];
    this.isLoading = false;
    this.render();
  },

  openModal() {
    if (!HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Ditolak", "Hanya Administrator RT yang dapat mengelola akun warga.", "danger");
      return;
    }
    this.loadUsers();
    HavalandApp.openModal("modal-kelola-akun");
  },

  openTambahModal() {
    this.populateWargaDropdown();
    const form = document.getElementById("form-tambah-akun");
    if (form) form.reset();
    if (typeof HavalandAuth !== "undefined" && HavalandAuth.resetPasswordField) {
      HavalandAuth.resetPasswordField("akun-password");
    }
    const err = document.getElementById("tambah-akun-error-msg");
    if (err) err.style.display = "none";
    HavalandApp.openModal("modal-tambah-akun");
  },

  populateWargaDropdown() {
    const sel = document.getElementById("akun-select-warga");
    if (!sel) return;

    let optionsHtml = '<option value="">-- Pilih Warga dari Direktori (Otomatis Isi) --</option>';
    if (HavalandData && HavalandData.warga) {
      HavalandData.warga.forEach(w => {
        const nama = w.namaKK || w.nama_kk || "";
        optionsHtml += `<option value="${w.id}" data-nama="${HavalandUtils.escapeHtml(nama)}" data-blok="${HavalandUtils.escapeHtml(w.blok)}">${HavalandUtils.escapeHtml(nama)} (Blok ${HavalandUtils.escapeHtml(w.blok)})</option>`;
      });
    }
    optionsHtml += '<option value="manual">Input Manual (Warga Lain / Baru)</option>';
    sel.innerHTML = optionsHtml;
  },

  onWargaSelected() {
    const sel = document.getElementById("akun-select-warga");
    const namaInput = document.getElementById("akun-nama");
    const blokInput = document.getElementById("akun-blok");
    const userInput = document.getElementById("akun-username");
    if (!sel) return;

    const opt = sel.options[sel.selectedIndex];
    if (!opt || !opt.value) return;

    if (opt.value === "manual") {
      if (namaInput) { namaInput.value = ""; namaInput.focus(); }
      if (blokInput) blokInput.value = "";
      if (userInput) userInput.value = "";
      return;
    }

    const nama = opt.dataset.nama || "";
    const blok = opt.dataset.blok || "";

    if (namaInput) namaInput.value = nama;
    if (blokInput) blokInput.value = blok;

    if (userInput && nama) {
      // Suggest clean username from name & blok
      let clean = nama.toLowerCase().replace(/^(bu|pak|bapak|ibu|mbak|mas)\s+/i, "").trim();
      clean = clean.replace(/[^a-z0-9]/g, "");
      const blokClean = blok.toLowerCase().replace(/[^a-z0-9]/g, "");
      userInput.value = `${clean}_${blokClean}`.slice(0, 25);
    }
  },

  async handleFormSubmit(event) {
    event.preventDefault();
    const nama = document.getElementById("akun-nama").value.trim();
    const blok = document.getElementById("akun-blok").value.trim() || "-";
    const username = document.getElementById("akun-username").value.trim().toLowerCase();
    const password = document.getElementById("akun-password").value;
    const role = document.getElementById("akun-role").value;
    const errEl = document.getElementById("tambah-akun-error-msg");
    const submitBtn = event.target.querySelector('button[type="submit"]');

    if (!username || !password || !nama) {
      if (errEl) { errEl.textContent = "Semua bidang wajib diisi."; errEl.style.display = "block"; }
      return;
    }

    if (password.length < 6) {
      if (errEl) { errEl.textContent = "Kata sandi minimal 6 karakter."; errEl.style.display = "block"; }
      return;
    }

    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Menyimpan..."; }

    let createdOnServer = false;
    try {
      const token = HavalandAuth.getToken();
      if (token) {
        const res = await fetch("/api/users", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({ username, password, nama, role, blok })
        });
        const result = await res.json();
        if (!result.success) {
          throw new Error(result.error || result.message || "Gagal membuat akun di server.");
        }
        createdOnServer = true;
      }
    } catch (e) {
      console.warn("API server call:", e.message);
      // If error is 409 Conflict (username already used), show it
      if (e.message && e.message.toLowerCase().includes("sudah digunakan")) {
        if (errEl) { errEl.textContent = e.message; errEl.style.display = "block"; }
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "Simpan Akun Baru"; }
        return;
      }
    }

    // Always mirror to local storage for instant offline functionality
    const local = localStorage.getItem("havaland_custom_users");
    let customUsers = [];
    if (local) {
      try { customUsers = JSON.parse(local); } catch (err) { }
    }

    if (username === "admin" || customUsers.some(u => u.username === username)) {
      if (!createdOnServer) {
        if (errEl) { errEl.textContent = `Username "${username}" sudah digunakan.`; errEl.style.display = "block"; }
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "Simpan Akun Baru"; }
        return;
      }
    }

    const newUser = {
      id: `USR-${Date.now()}`,
      username: username,
      password: password,
      nama: nama,
      role: role,
      blok: blok,
      is_admin: (role === "Administrator RT" || role === "Admin RT"),
      created_at: new Date().toISOString()
    };

    customUsers.push(newUser);
    localStorage.setItem("havaland_custom_users", JSON.stringify(customUsers));

    HavalandUtils.showToast("Akun Berhasil Dibuat", `Akun warga "${nama}" (${role}) berhasil didaftarkan dan siap login!`, "success");
    HavalandApp.closeModal("modal-tambah-akun");
    this.loadUsers();
    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "Simpan Akun Baru"; }
  },

  async deleteUser(userId, username) {
    if (username === "admin") {
      HavalandUtils.showToast("Proteksi Keamanan", "Akun admin utama tidak boleh dihapus demi keamanan sistem.", "danger");
      return;
    }

    if (!confirm(`Apakah Anda yakin ingin menghapus akun "${username}"? Akses login warga ini akan dicabut.`)) {
      return;
    }

    try {
      const token = HavalandAuth.getToken();
      if (token) {
        await fetch("/api/users", {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({ id: userId, username })
        });
      }
    } catch (e) {
      console.warn("API delete error:", e.message);
    }

    // Remove from local storage
    const local = localStorage.getItem("havaland_custom_users");
    if (local) {
      try {
        let customUsers = JSON.parse(local);
        customUsers = customUsers.filter(u => u.id !== userId && u.username !== username);
        localStorage.setItem("havaland_custom_users", JSON.stringify(customUsers));
      } catch (err) { }
    }

    HavalandUtils.showToast("Akun Dihapus", `Akun "${username}" telah berhasil dihapus dari sistem.`, "info");
    this.loadUsers();
  },

  render() {
    const container = document.getElementById("daftar-pengguna-container");
    if (!container) return;

    if (this.isLoading) {
      container.innerHTML = '<div style="text-align: center; padding: 2rem; color: var(--text-muted);">Memuat daftar akun warga...</div>';
      return;
    }

    if (!this.users || this.users.length === 0) {
      container.innerHTML = '<div style="text-align: center; padding: 2rem; color: var(--text-muted);">Belum ada akun terdaftar.</div>';
      return;
    }

    let html = `<div style="display: flex; flex-direction: column; gap: 0.75rem;">`;

    this.users.forEach(u => {
      const isPrimaryAdmin = (u.username === "admin");
      let roleBadgeClass = "badge-secondary";
      if (u.role === "Administrator RT" || u.role === "Admin RT") {
        roleBadgeClass = "badge-danger";
      } else if (u.role === "Bendahara RT") {
        roleBadgeClass = "badge-warning";
      } else if (u.role === "Pengurus RT") {
        roleBadgeClass = "badge-info";
      } else if (u.role === "Warga Tetap") {
        roleBadgeClass = "badge-success";
      }
      const initial = (u.nama || "W").trim().charAt(0).toUpperCase();

      html += `
        <div class="card" style="padding: 0.85rem 1rem; display: flex; align-items: center; justify-content: space-between; gap: 1rem; border: 1px solid var(--surface-border); border-radius: var(--radius-md);">
          <div style="display: flex; align-items: center; gap: 0.85rem; min-width: 0;">
            <div style="width: 40px; height: 40px; border-radius: 50%; background: ${isPrimaryAdmin ? 'var(--primary-subtle)' : 'var(--bg-subtle)'}; color: ${isPrimaryAdmin ? 'var(--primary)' : 'var(--text-secondary)'}; font-weight: 700; display: flex; align-items: center; justify-content: center; font-size: 1rem; flex-shrink: 0;">
              ${HavalandUtils.escapeHtml(initial)}
            </div>
            <div style="min-width: 0;">
              <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                <span style="font-weight: 700; font-size: 0.95rem; color: var(--text-primary);">${HavalandUtils.escapeHtml(u.nama)}</span>
                <span class="badge ${roleBadgeClass}" style="font-size: 0.7rem;">${HavalandUtils.escapeHtml(u.role)}</span>
                ${isPrimaryAdmin ? '<span class="badge badge-primary" style="font-size: 0.65rem;">Utama</span>' : ''}
              </div>
              <div style="font-size: 0.78rem; color: var(--text-muted); display: flex; align-items: center; gap: 0.6rem; margin-top: 0.2rem; flex-wrap: wrap;">
                <span>Username: <code style="font-size: 0.75rem; background: var(--surface); padding: 1px 4px; border-radius: 3px;">${HavalandUtils.escapeHtml(u.username)}</code></span>
                <span>•</span>
                <span>Blok: <strong>${HavalandUtils.escapeHtml(u.blok || '-')}</strong></span>
              </div>
            </div>
          </div>
          <div>
            ${isPrimaryAdmin ? `
              <span class="badge" style="background: rgba(16, 185, 129, 0.1); color: var(--primary); font-size: 0.72rem; padding: 0.35rem 0.65rem; border-radius: var(--radius-full); font-weight: 600;">
                Dilindungi
              </span>
            ` : `
              <button type="button" class="btn btn-outline-danger btn-sm" style="font-size: 0.72rem; padding: 0.3rem 0.6rem; display: inline-flex; align-items: center; gap: 0.3rem;" onclick="HavalandUserManagement.deleteUser('${u.id}', '${HavalandUtils.escapeHtml(u.username)}')">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                Hapus
              </button>
            `}
          </div>
        </div>
      `;
    });

    html += `</div>`;
    container.innerHTML = html;
  }
};

// =============================================================================
// MODUL 7: GOOGLE MAPS PHOTO SLIDER & CAROUSEL BERANDA (DENGAN CRUD ADMIN)
// =============================================================================
const HavalandSlider = {
  slides: [],
  currentIndex: 0,
  autoplayInterval: null,
  autoplayDuration: 5000,
  isPaused: false,
  controlsVisible: true,
  controlsHideTimer: null,
  controlsHideDelay: 2800,
  activeSourceTab: "gmap",
  selectedLibraryIndex: -1,
  lightboxCurrentIndex: 0,
  touchStartX: 0,
  touchEndX: 0,

  stripEmojis(text) {
    return String(text || "")
      .replace(/[\p{Extended_Pictographic}\u2600-\u27BF\uFE0F]/gu, "")
      .replace(/\s{2,}/g, " ")
      .trim();
  },

  init() {
    this.loadSlides();
    this.render();
    this.setupEvents();
    this.startAutoPlay();
    this.updateAdminUI();
  },

  showControls(autoHideAfter = true) {
    this.controlsVisible = true;
    const box = document.getElementById("havaland-slider-box");
    if (box && box.classList) {
      box.classList.remove("controls-auto-hidden");
    }
    if (this.controlsHideTimer && typeof clearTimeout !== "undefined") {
      clearTimeout(this.controlsHideTimer);
      this.controlsHideTimer = null;
    }
    if (autoHideAfter && !this.isPaused && typeof setTimeout !== "undefined") {
      this.controlsHideTimer = setTimeout(() => {
        this.hideControls();
      }, this.controlsHideDelay);
    }
  },

  hideControls() {
    if (this.isPaused) return;
    this.controlsVisible = false;
    const box = document.getElementById("havaland-slider-box");
    if (box && box.classList) {
      box.classList.add("controls-auto-hidden");
    }
    if (this.controlsHideTimer && typeof clearTimeout !== "undefined") {
      clearTimeout(this.controlsHideTimer);
      this.controlsHideTimer = null;
    }
  },

  handleSlideClick(index, event) {
    if (event && event.target && event.target.closest && event.target.closest("button")) {
      return;
    }
    if (!this.controlsVisible) {
      this.showControls(true);
      return;
    }
    this.openLightbox(index);
  },

  normalizeSlideUrl(url, slideId = "", title = "") {
    const raw = String(url || "").trim();
    if (!raw) return "assets/maps/gmap-p2.jpg";

    const isExpiredGmap = raw.includes("lh3.googleusercontent.com/grass-cs/");
    const isOldFallback = raw.includes("images.unsplash.com/photo-1570129477492");
    if (!isExpiredGmap && !isOldFallback) return raw;

    if (typeof HavalandData !== "undefined" && Array.isArray(HavalandData.defaultSlides)) {
      const seedMatch = HavalandData.defaultSlides.find(d => d.id === slideId);
      if (seedMatch && seedMatch.url) return seedMatch.url;
    }

    const legacyHashMap = {
      ACvplmOOOe0: "assets/maps/gmap-p1.jpg",
      ACvplmOEGaH: "assets/maps/gmap-p2.jpg",
      ACvplmMHVrn: "assets/maps/gmap-p3.jpg",
      ACvplmNUfMR: "assets/maps/gmap-p4.jpg",
      ACvplmNCKqH: "assets/maps/gmap-p13.jpg",
      ACvplmM4Bo: "assets/maps/gmap-p5.jpg",
      ACvplmO_vVc: "assets/maps/gmap-p6.jpg",
      ACvplmOmZKl: "assets/maps/gmap-p7.jpg",
      ACvplmOFyFY: "assets/maps/gmap-p8.jpg",
      ACvplmNqtTY: "assets/maps/gmap-p9.jpg",
      ACvplmOTVeo: "assets/maps/gmap-p10.jpg",
      ACvplmMw24k: "assets/maps/gmap-p11.jpg",
      ACvplmMwRiY: "assets/maps/gmap-p12.jpg",
      ACvplmPlqHr: "assets/maps/gmap-p14.jpg",
      ACvplmMTu9R: "assets/maps/gmap-p15.jpg",
      ACvplmO0llC: "assets/maps/gmap-p16.jpg",
      ACvplmN_Fu0: "assets/maps/gmap-p17.jpg",
      ACvplmP: "assets/maps/gmap-p18.jpg",
      ACvplmP1sNv: "assets/maps/gmap-p19.jpg",
      ACvplmPGkOT: "assets/maps/gmap-p20.jpg"
    };
    const prefixes = Object.keys(legacyHashMap).sort((a, b) => b.length - a.length);
    for (const prefix of prefixes) {
      if (raw.includes(prefix)) return legacyHashMap[prefix];
    }

    const lt = String(title || "").toLowerCase();
    if (lt.includes("penghijauan") || lt.includes("tanaman")) return "assets/maps/gmap-p15.jpg";
    if (lt.includes("boulevard") || lt.includes("gerbang")) return "assets/maps/gmap-p10.jpg";
    if (lt.includes("malam") || lt.includes("penerangan")) return "assets/maps/gmap-p3.jpg";
    if (lt.includes("gunung") || lt.includes("panorama") || lt.includes("sore")) return "assets/maps/gmap-p13.jpg";
    if (lt.includes("hunian") || lt.includes("rumah") || lt.includes("tipe")) return "assets/maps/gmap-p18.jpg";

    return "assets/maps/gmap-p2.jpg";
  },

  normalizeSlideList(list) {
    if (!Array.isArray(list)) return [];
    return list.map(s => {
      const nextUrl = this.normalizeSlideUrl(s.url, s.id, s.title);
      const nextFull = this.normalizeSlideUrl(s.fullUrl || s.url, s.id, s.title);
      return { ...s, url: nextUrl, fullUrl: nextFull };
    });
  },

  isCustomSlide(slide) {
    if (!slide || !slide.id) return false;
    const idStr = String(slide.id);
    const urlStr = String(slide.url || "");
    return (
      idStr.startsWith("slide-custom-") ||
      slide.source === "Upload Admin" ||
      slide.source === "Link Online" ||
      urlStr.startsWith("data:image/")
    );
  },

  getUnsyncedSlideIds() {
    try {
      if (typeof localStorage === "undefined") return [];
      const raw = localStorage.getItem("havaland_unsynced_slide_ids");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch (e) {
      return [];
    }
  },

  markSlideUnsynced(slideId, isUnsynced = true) {
    if (!slideId) return;
    try {
      if (typeof localStorage === "undefined") return;
      const idStr = String(slideId);
      const current = this.getUnsyncedSlideIds();
      const next = isUnsynced
        ? (current.includes(idStr) ? current : [...current, idStr])
        : current.filter((id) => id !== idStr);
      localStorage.setItem("havaland_unsynced_slide_ids", JSON.stringify(next));
    } catch (e) {
      console.warn("Gagal memperbarui antrean sinkronisasi slide:", e);
    }
  },

  async _syncPreservedSlides(preservedSlides) {
    if (this._syncingPreservedSlides || !Array.isArray(preservedSlides) || preservedSlides.length === 0) return;
    if (typeof HavalandAuth === "undefined" || !HavalandAuth.isAdmin() || !HavalandAuth.getToken()) return;
    if (typeof HavalandApp === "undefined" || typeof HavalandApp.syncCloudMutation !== "function") return;

    this._syncingPreservedSlides = true;
    try {
      for (const slide of preservedSlides) {
        try {
          const res = await HavalandApp.syncCloudMutation("/api/slides", "POST", slide);
          if (res && res.ok) {
            this.markSlideUnsynced(slide.id, false);
          }
        } catch (err) {
          console.warn("Gagal unggah ulang slide lokal ke cloud:", slide && slide.id, err);
        }
      }
    } finally {
      this._syncingPreservedSlides = false;
    }
  },

  flushUnsyncedSlides() {
    const unsyncedIds = this.getUnsyncedSlideIds();
    if (!unsyncedIds.length || !Array.isArray(this.slides)) return;
    const unsyncedSet = new Set(unsyncedIds);
    const pendingSlides = this.slides.filter((s) => s && s.id && unsyncedSet.has(String(s.id)));
    if (pendingSlides.length > 0) {
      this._syncPreservedSlides(pendingSlides);
    }
  },

  mergeWithUnsyncedSlides(cloudSlides, isInitialSync = false) {
    const cloudList = Array.isArray(cloudSlides) ? cloudSlides.filter(Boolean) : [];
    const cloudIds = new Set(cloudList.map((s) => String(s.id)));
    const unsyncedIds = this.getUnsyncedSlideIds();
    const hasMigrated = typeof localStorage !== "undefined" && localStorage.getItem("havaland_slides_cloud_migrated_v1") === "1";

    const localList = Array.isArray(this.slides) ? this.slides : [];
    const preserved = [];
    const seenIds = new Set();

    localList.forEach((slide) => {
      if (!slide || !slide.id) return;
      const idStr = String(slide.id);
      if (cloudIds.has(idStr) || seenIds.has(idStr)) return;
      const shouldPreserve = this.isCustomSlide(slide) && (unsyncedIds.includes(idStr) || (isInitialSync && !hasMigrated));
      if (shouldPreserve) {
        seenIds.add(idStr);
        preserved.push(slide);
        if (!unsyncedIds.includes(idStr)) {
          this.markSlideUnsynced(idStr, true);
        }
      }
    });

    if (preserved.length > 0) {
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem("havaland_precloud_slides_backup", JSON.stringify(preserved));
        }
      } catch (e) {
        // Ignore quota warning for safety mirror
      }
      this._syncPreservedSlides(preserved);
    }

    if (typeof localStorage !== "undefined" && isInitialSync && !hasMigrated) {
      try {
        localStorage.setItem("havaland_slides_cloud_migrated_v1", "1");
      } catch (e) {
        // Ignore storage error
      }
    }

    return [...preserved, ...cloudList];
  },

  loadSlides() {
    try {
      const saved = localStorage.getItem("havaland_slides_v2");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.slides = this.normalizeSlideList(parsed);
          return;
        }
      }
    } catch (e) {
      console.warn("Gagal membaca slide tersimpan:", e);
    }
    // Fallback default foto Google Maps
    this.slides = (typeof HavalandData !== "undefined" && HavalandData.defaultSlides)
      ? JSON.parse(JSON.stringify(HavalandData.defaultSlides))
      : [];
  },

  saveSlides() {
    try {
      if (typeof localStorage === "undefined") return;
      localStorage.setItem("havaland_slides_v2", JSON.stringify(this.slides));
    } catch (e) {
      console.warn("Gagal menyimpan slide ke localStorage:", e);
      // Jika kuota localStorage penuh oleh base64 besar, simpan slide non-base64 & 1 slide unsynced terbaru agar tidak corrupt
      try {
        const unsynced = new Set(this.getUnsyncedSlideIds());
        const compact = this.slides.filter((s) => {
          if (!s) return false;
          const isDataUrl = String(s.url || "").startsWith("data:image/");
          return !isDataUrl || unsynced.has(String(s.id));
        });
        localStorage.setItem("havaland_slides_v2", JSON.stringify(compact));
      } catch (e2) {
        console.warn("Fallback compact saveSlides juga melebihi kuota:", e2);
      }
    }
  },

  render() {
    const track = document.getElementById("slider-track");
    const dotsContainer = document.getElementById("slider-dots");
    const counter = document.getElementById("slider-counter");
    const countBadge = document.getElementById("slider-count-badge");
    if (!track) return;

    if (this.slides.length === 0) {
      this.slides = JSON.parse(JSON.stringify(HavalandData.defaultSlides || []));
    }

    if (this.currentIndex >= this.slides.length) {
      this.currentIndex = 0;
    }

    const isAdmin = typeof HavalandAuth !== "undefined" && HavalandAuth.isAdmin();

    // 1. Render Slides ke Track Carousel
    track.innerHTML = this.slides.map((s, idx) => {
      const cleanTitle = this.stripEmojis(s.title);
      const cleanDesc = this.stripEmojis(s.desc);
      const cleanBadge = this.stripEmojis(s.badge || "Havaland") || "Havaland";
      const cleanSource = this.stripEmojis(s.source || "Google Maps") || "Google Maps";
      const imgUrl = this.normalizeSlideUrl(s.url, s.id, s.title);
      return `
      <div class="slider-slide" role="button" tabindex="0" data-slide-index="${idx}" onclick="HavalandSlider.handleSlideClick(${idx}, event)" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();HavalandSlider.handleSlideClick(${idx}, event);}" title="Klik slide untuk menampilkan kontrol, klik lagi untuk ukuran penuh">
        <img src="${imgUrl}" alt="${HavalandUtils.escapeHtml(cleanTitle)}" class="slide-bg-img" loading="lazy" onerror="this.onerror=null;this.src='assets/maps/gmap-p2.jpg'">
        <div class="slide-gradient-overlay"></div>
        <div class="slide-content-overlay">
          <div class="slide-badge-row">
            <span class="slide-badge">${HavalandUtils.escapeHtml(cleanBadge)}</span>
            <span class="slide-source-tag">
              <svg class="w-3 h-3 text-emerald-400" aria-hidden="true" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/></svg>
              <span>${HavalandUtils.escapeHtml(cleanSource)}</span>
            </span>
            ${isAdmin ? `
              <button type="button" class="btn btn-xs" style="padding: 2px 9px; font-size: 0.68rem; font-weight: 600; z-index: 5; color: #ffffff; background: rgba(185, 28, 28, 0.9); border: 1px solid rgba(254, 202, 202, 0.55); border-radius: 999px; box-shadow: 0 2px 6px rgba(0,0,0,0.35);" onclick="event.stopPropagation(); HavalandSlider.deleteSlide('${s.id}')" onkeydown="event.stopPropagation();">
                Hapus
              </button>
            ` : ''}
          </div>
          <h3 class="slide-title">${HavalandUtils.escapeHtml(cleanTitle)}</h3>
          <p class="slide-desc">${HavalandUtils.escapeHtml(cleanDesc)}</p>
        </div>
      </div>
      `;
    }).join("");

    // Clear dot scrollbar strip cleanly (uses counter & auto-hide controls instead)
    if (dotsContainer) {
      dotsContainer.innerHTML = "";
    }

    // 3. Update Text Counter & Badges
    if (counter) {
      counter.textContent = `${this.currentIndex + 1} / ${this.slides.length}`;
    }
    if (countBadge) {
      countBadge.textContent = this.slides.length;
    }

    // 4. Update Posisi Transform
    this.goTo(this.currentIndex, false);
  },

  goTo(index, smooth = true) {
    if (this.slides.length === 0) return;
    if (index < 0) index = this.slides.length - 1;
    if (index >= this.slides.length) index = 0;

    this.currentIndex = index;
    const track = document.getElementById("slider-track");
    if (track) {
      track.style.transition = smooth ? "transform 0.5s cubic-bezier(0.2, 1, 0.3, 1)" : "none";
      track.style.transform = `translateX(-${this.currentIndex * 100}%)`;
    }

    // Update active dot & keep active dot scrolled cleanly without scrollbar clutter
    const dots = document.querySelectorAll(".slider-dot");
    dots.forEach((dot, idx) => {
      const isAct = idx === this.currentIndex;
      dot.classList.toggle("active", isAct);
      if (isAct && dot.parentElement) {
        const parent = dot.parentElement;
        const targetLeft = dot.offsetLeft - (parent.clientWidth / 2) + (dot.offsetWidth / 2);
        parent.scrollLeft = Math.max(0, targetLeft);
      }
    });

    // Update Counter
    const counter = document.getElementById("slider-counter");
    if (counter) {
      counter.textContent = `${this.currentIndex + 1} / ${this.slides.length}`;
    }
  },

  next() {
    this.showControls(true);
    this.goTo(this.currentIndex + 1);
    this.restartAutoPlay(false);
  },

  prev() {
    this.showControls(true);
    this.goTo(this.currentIndex - 1);
    this.restartAutoPlay(false);
  },

  startAutoPlay(fadeControls = true) {
    this.stopAutoPlay();
    if (this.isPaused) return;
    this.autoplayInterval = setInterval(() => {
      this.goTo(this.currentIndex + 1);
    }, this.autoplayDuration);
    this.updateAutoPlayIcon(true);
    if (fadeControls) {
      this.showControls(true);
    }
  },

  stopAutoPlay() {
    if (this.autoplayInterval) {
      clearInterval(this.autoplayInterval);
      this.autoplayInterval = null;
    }
  },

  restartAutoPlay(fadeControls = true) {
    if (!this.isPaused) {
      this.startAutoPlay(fadeControls);
    }
  },

  toggleAutoPlay() {
    this.isPaused = !this.isPaused;
    if (this.isPaused) {
      this.stopAutoPlay();
      this.updateAutoPlayIcon(false);
      this.showControls(false);
      HavalandUtils.showToast("Slider Dijeda", "Pemutaran otomatis slide beranda dihentikan sementara.", "info");
    } else {
      this.startAutoPlay(true);
      this.updateAutoPlayIcon(true);
      HavalandUtils.showToast("Slider Diputar", "Pemutaran otomatis slide beranda diaktifkan kembali.", "success");
    }
  },

  updateAutoPlayIcon(isPlaying) {
    const icon = document.getElementById("slider-autoplay-icon");
    if (!icon) return;
    if (isPlaying) {
      icon.innerHTML = `<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z"/>`;
    } else {
      icon.innerHTML = `<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>`;
    }
  },

  handleMouseEnter() {
    // Biarkan autoplay tetap berjalan normal agar kontrol menghilang otomatis; klik gambar untuk memunculkan kontrol
  },

  handleMouseLeave() {
    if (!this.isPaused && this.controlsVisible && !this.controlsHideTimer) {
      this.showControls(true);
    }
  },

  setupEvents() {
    const box = document.getElementById("havaland-slider-box");
    if (box) {
      box.addEventListener("touchstart", (e) => {
        this.touchStartX = e.changedTouches[0].screenX;
        this.stopAutoPlay();
      }, { passive: true });

      box.addEventListener("touchend", (e) => {
        this.touchEndX = e.changedTouches[0].screenX;
        const diff = this.touchStartX - this.touchEndX;
        if (Math.abs(diff) > 40) {
          if (diff > 0) this.next();
          else this.prev();
        } else if (!this.isPaused) {
          this.startAutoPlay(false);
        }
      }, { passive: true });
    }

    // Keyboard navigation when user is on beranda
    document.addEventListener("keydown", (e) => {
      const lightbox = document.getElementById("modal-lightbox-slide");
      if (lightbox && lightbox.classList.contains("active")) {
        if (e.key === "ArrowLeft") this.lightboxPrev();
        else if (e.key === "ArrowRight") this.lightboxNext();
        else if (e.key === "Escape") this.closeLightbox();
        return;
      }

      if (HavalandApp.activeTab === "beranda") {
        if (e.key === "ArrowLeft") this.prev();
        else if (e.key === "ArrowRight") this.next();
      }
    });
  },

  updateAdminUI() {
    const adminBox = document.getElementById("slider-admin-actions");
    const countBadge = document.getElementById("slider-count-badge");
    const isAdmin = typeof HavalandAuth !== "undefined" && HavalandAuth.isAdmin();

    if (adminBox) {
      adminBox.style.display = isAdmin ? "inline-flex" : "none";
    }
    if (countBadge) {
      countBadge.textContent = this.slides.length;
    }
  },

  // -------------------------------------------------------------
  // ADMIN ACTIONS: TAMBAH SLIDE
  // -------------------------------------------------------------
  openAddModal() {
    if (typeof HavalandAuth !== "undefined" && !HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Ditolak", "Hanya Administrator RT yang dapat menambahkan gambar slide.", "warning");
      return;
    }

    const form = document.getElementById("form-tambah-slide");
    if (form) form.reset();

    this.switchSourceTab("gmap");
    this.renderGmapLibrary();
    // Default select photo index 0
    this.selectLibraryPhoto(0);

    HavalandApp.openModal("modal-tambah-slide");
  },

  switchSourceTab(tabKey) {
    this.activeSourceTab = tabKey;
    document.querySelectorAll(".slide-tab-btn").forEach(btn => btn.classList.remove("active"));
    document.querySelectorAll(".slide-source-panel").forEach(p => p.classList.remove("active"));

    const btn = document.getElementById(`tab-src-${tabKey}`);
    const panel = document.getElementById(`panel-src-${tabKey}`);
    if (btn) btn.classList.add("active");
    if (panel) panel.classList.add("active");

    const srcInput = document.getElementById("slide-selected-source");
    if (srcInput) {
      srcInput.value = tabKey === "gmap" ? "Google Maps Resmi" : (tabKey === "upload" ? "Upload Admin" : "Link Online");
    }
  },

  renderGmapLibrary() {
    const grid = document.getElementById("gmap-library-grid");
    if (!grid || typeof HavalandData === "undefined" || !HavalandData.googleMapsPhotos) return;

    grid.innerHTML = HavalandData.googleMapsPhotos.map((p, idx) => {
      const thumbSrc = String(p.url || "").startsWith("http") ? `${p.url}=w300-h200-k-no` : p.url;
      return `
      <div class="gmap-library-card ${idx === this.selectedLibraryIndex ? 'selected' : ''}" onclick="HavalandSlider.selectLibraryPhoto(${idx})">
        <img src="${thumbSrc}" alt="${HavalandUtils.escapeHtml(p.title)}" loading="lazy" onerror="this.onerror=null;this.src='assets/maps/gmap-p2.jpg'">
        <div class="gmap-card-check">
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"/></svg>
        </div>
        <div class="gmap-card-badge">${HavalandUtils.escapeHtml(p.badge || `Foto #${idx + 1}`)}</div>
      </div>
      `;
    }).join("");
  },

  selectLibraryPhoto(index) {
    if (!HavalandData.googleMapsPhotos || !HavalandData.googleMapsPhotos[index]) return;
    this.selectedLibraryIndex = index;
    const photo = HavalandData.googleMapsPhotos[index];

    // Update active UI cards
    const cards = document.querySelectorAll(".gmap-library-card");
    cards.forEach((c, i) => c.classList.toggle("selected", i === index));

    // Set hidden image URL (high resolution / local permanent Google Maps asset)
    const hiddenUrl = document.getElementById("slide-selected-image-url");
    const hiddenSrc = document.getElementById("slide-selected-source");
    if (hiddenUrl) hiddenUrl.value = String(photo.url || "").startsWith("http") ? (photo.url + "=w1200-h675-k-no") : photo.url;
    if (hiddenSrc) hiddenSrc.value = "Google Maps Resmi";

    // Auto fill title & desc if empty or matching previous gmap selections
    const titleInput = document.getElementById("slide-add-title");
    const descInput = document.getElementById("slide-add-desc");
    const badgeSelect = document.getElementById("slide-add-badge");

    if (titleInput && (!titleInput.value || titleInput.value.length < 50)) {
      titleInput.value = photo.title;
    }
    if (descInput && (!descInput.value || descInput.value.length < 80)) {
      descInput.value = photo.desc;
    }
    if (badgeSelect && photo.badge) {
      badgeSelect.value = "Google Maps Resmi";
    }

    this.updateLivePreview();
  },

  handleUrlInput() {
    const input = document.getElementById("slide-input-url");
    const hiddenUrl = document.getElementById("slide-selected-image-url");
    const hiddenSrc = document.getElementById("slide-selected-source");
    if (!input || !input.value.trim()) return;

    const url = input.value.trim();
    if (hiddenUrl) hiddenUrl.value = url;
    if (hiddenSrc) hiddenSrc.value = "Link Online";
    this.updateLivePreview();
  },

  handleFileUpload(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    HavalandApp.compressImageFile(
      file,
      { maxWidth: 1280, maxHeight: 768, quality: 0.84, targetLength: 420000, maxLength: 900000, preferWebp: true },
      (dataUrl, meta) => {
        const hiddenUrl = document.getElementById("slide-selected-image-url");
        const hiddenSrc = document.getElementById("slide-selected-source");
        if (hiddenUrl) hiddenUrl.value = dataUrl;
        if (hiddenSrc) hiddenSrc.value = "Upload Admin";
        this.updateLivePreview();
        const detail = meta
          ? `Foto siap (${HavalandApp.formatByteSize(meta.compressedBytes)}, ${meta.formatLabel}).`
          : "Foto dari perangkat berhasil disiapkan untuk slide.";
        HavalandUtils.showToast("Foto Dimuat", detail, "success");
      }
    );
  },

  updateLivePreview() {
    const titleVal = document.getElementById("slide-add-title")?.value || "Judul Foto Slide";
    const descVal = document.getElementById("slide-add-desc")?.value || "Keterangan foto akan muncul di sini...";
    const badgeVal = document.getElementById("slide-add-badge")?.value || "Dokumentasi Warga";
    const imgUrl = document.getElementById("slide-selected-image-url")?.value || "";

    const previewTitle = document.getElementById("slide-preview-title");
    const previewDesc = document.getElementById("slide-preview-desc");
    const previewBadge = document.getElementById("slide-preview-badge");
    const previewBg = document.getElementById("slide-preview-img-bg");

    if (previewTitle) previewTitle.textContent = titleVal;
    if (previewDesc) previewDesc.textContent = descVal;
    if (previewBadge) previewBadge.textContent = badgeVal;
    if (previewBg && imgUrl) {
      previewBg.style.backgroundImage = `url('${imgUrl}')`;
    }
  },

  handleFormAddSlide(event) {
    event.preventDefault();
    if (typeof HavalandAuth !== "undefined" && !HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Ditolak", "Hanya Administrator RT yang dapat menambahkan gambar slide.", "warning");
      return;
    }

    const titleVal = document.getElementById("slide-add-title")?.value.trim();
    const descVal = document.getElementById("slide-add-desc")?.value.trim();
    const badgeVal = document.getElementById("slide-add-badge")?.value.trim();
    const imgUrl = document.getElementById("slide-selected-image-url")?.value.trim();
    const sourceVal = document.getElementById("slide-selected-source")?.value.trim() || "Google Maps Resmi";

    if (!titleVal || !descVal || !imgUrl) {
      HavalandUtils.showToast("Data Belum Lengkap", "Pastikan Judul, Keterangan, dan Gambar foto telah dipilih.", "warning");
      return;
    }

    const newSlide = {
      id: "slide-custom-" + Date.now(),
      title: titleVal,
      desc: descVal,
      url: imgUrl,
      fullUrl: imgUrl,
      badge: badgeVal,
      source: sourceVal,
      mapsUrl: "https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6",
      addedBy: HavalandAuth.getCurrentUser()?.nama || "Admin RT",
      createdAt: new Date().toISOString().split("T")[0]
    };

    // Tambahkan slide ke urutan pertama (paling depan) dan tandai agar tidak tertimpa sinkronisasi sebelum tersimpan ke DB
    this.slides.unshift(newSlide);
    this.markSlideUnsynced(newSlide.id, true);
    this.saveSlides();
    this.render();
    this.goTo(0, true);

    HavalandApp.closeModal("modal-tambah-slide");
    HavalandUtils.showToast("Slide Ditambahkan!", `Foto "${newSlide.title}" berhasil dipublikasikan di slide beranda.`, "success");

    if (typeof HavalandApp !== "undefined") {
      HavalandApp.syncCloudMutation("/api/slides", "POST", newSlide).then((res) => {
        if (res && res.ok) {
          if (res.json && res.json.url) {
            newSlide.url = res.json.url;
            newSlide.fullUrl = res.json.url;
            this.saveSlides();
            this.render();
          }
          this.markSlideUnsynced(newSlide.id, false);
        } else if (res && (res.offline || res.unauthorized || res.error || res.networkError)) {
          HavalandUtils.showToast(
            "Menunggu Sinkronisasi",
            `Foto "${newSlide.title}" tetap diamankan di perangkat ini dan akan otomatis diunggah ke database saat sesi Admin aktif & online.`,
            "info"
          );
        }
      });
    }
  },

  // -------------------------------------------------------------
  // ADMIN ACTIONS: KELOLA SLIDES
  // -------------------------------------------------------------
  openManageModal() {
    if (typeof HavalandAuth !== "undefined" && !HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Ditolak", "Hanya Administrator RT yang dapat mengelola slide.", "warning");
      return;
    }

    this.renderManageList();
    HavalandApp.openModal("modal-kelola-slides");
  },

  renderManageList() {
    const list = document.getElementById("manage-slides-list");
    const countLabel = document.getElementById("manage-slide-count");
    if (!list) return;

    if (countLabel) countLabel.textContent = this.slides.length;

    if (this.slides.length === 0) {
      list.innerHTML = `
        <div style="text-align: center; padding: 2rem; color: var(--text-muted);">
          Belum ada foto slide. Silakan klik tombol Tambah Foto Baru di atas.
        </div>
      `;
      return;
    }

    list.innerHTML = this.slides.map((s, idx) => {
      const thumbUrl = this.normalizeSlideUrl(s.url, s.id, s.title);
      return `
      <div class="manage-slide-item">
        <img src="${thumbUrl}" alt="${HavalandUtils.escapeHtml(s.title)}" class="manage-slide-thumb" onerror="this.onerror=null;this.src='assets/maps/gmap-p2.jpg'">
        <div class="manage-slide-info">
          <div style="display: flex; align-items: center; gap: 0.4rem; margin-bottom: 0.2rem;">
            <span class="badge" style="font-size: 0.65rem; background: rgba(16, 185, 129, 0.15); color: var(--primary);">#${idx + 1}</span>
            <span class="badge" style="font-size: 0.65rem; background: var(--surface-hover); color: var(--text-secondary);">${HavalandUtils.escapeHtml(s.badge || 'Foto')}</span>
            <span style="font-size: 0.68rem; color: var(--text-muted);">${HavalandUtils.escapeHtml(s.source || 'Google Maps')}</span>
          </div>
          <div class="manage-slide-title">${HavalandUtils.escapeHtml(s.title)}</div>
          <div class="manage-slide-desc">${HavalandUtils.escapeHtml(s.desc)}</div>
        </div>
        <div class="manage-slide-actions">
          <button type="button" class="manage-btn-icon" title="Geser ke Atas" onclick="HavalandSlider.moveSlide(${idx}, -1)" ${idx === 0 ? 'disabled style="opacity: 0.35; cursor: not-allowed;"' : ''}>
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 15l7-7 7 7"/></svg>
          </button>
          <button type="button" class="manage-btn-icon" title="Geser ke Bawah" onclick="HavalandSlider.moveSlide(${idx}, 1)" ${idx === this.slides.length - 1 ? 'disabled style="opacity: 0.35; cursor: not-allowed;"' : ''}>
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
          </button>
          <button type="button" class="manage-btn-icon btn-del" title="Hapus Slide Ini" onclick="HavalandSlider.deleteSlide('${s.id}')">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
          </button>
        </div>
      </div>
      `;
    }).join("");
  },

  moveSlide(index, direction) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= this.slides.length) return;

    const temp = this.slides[index];
    this.slides[index] = this.slides[targetIndex];
    this.slides[targetIndex] = temp;

    this.saveSlides();
    this.render();
    this.renderManageList();
    if (typeof HavalandApp !== "undefined") {
      HavalandApp.syncCloudMutation("/api/slides", "PUT", { orderedIds: this.slides.map(s => s.id) });
    }
  },

  deleteSlide(slideId) {
    if (typeof HavalandAuth !== "undefined" && !HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Ditolak", "Hanya Administrator RT yang dapat menghapus slide.", "warning");
      return;
    }

    const slide = this.slides.find(s => s.id === slideId);
    const title = slide ? slide.title : "slide ini";

    if (confirm(`Apakah Anda yakin ingin menghapus "${title}" dari slide beranda?`)) {
      this.slides = this.slides.filter(s => s.id !== slideId);
      this.markSlideUnsynced(slideId, false);
      this.saveSlides();
      this.render();
      this.renderManageList();
      HavalandUtils.showToast("Slide Dihapus", `Foto "${title}" telah dihapus dari slide beranda.`, "info");
      if (typeof HavalandApp !== "undefined") {
        HavalandApp.syncCloudMutation("/api/slides", "DELETE", { id: slideId });
      }
    }
  },

  resetToDefault() {
    if (typeof HavalandAuth !== "undefined" && !HavalandAuth.isAdmin()) {
      HavalandUtils.showToast("Akses Ditolak", "Hanya Administrator RT yang dapat mengatur ulang slide.", "warning");
      return;
    }

    if (confirm("Kembalikan slide ke 20 foto koleksi Google Maps resmi Havaland Residence?")) {
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.removeItem("havaland_unsynced_slide_ids");
        }
      } catch (e) { }
      this.slides = JSON.parse(JSON.stringify(HavalandData.defaultSlides));
      this.saveSlides();
      this.render();
      this.renderManageList();
      HavalandUtils.showToast("Slide Direset", "Slide beranda telah dikembalikan ke foto resmi Google Maps.", "success");
      if (typeof HavalandApp !== "undefined") {
        HavalandApp.syncCloudMutation("/api/slides", "PUT", { action: "reset" });
      }
    }
  },

  // -------------------------------------------------------------
  // LIGHTBOX FULLSCREEN VIEW
  // -------------------------------------------------------------
  openLightbox(index) {
    if (index < 0 || index >= this.slides.length) return;
    this.lightboxCurrentIndex = index;
    const slide = this.slides[index];

    const modal = document.getElementById("modal-lightbox-slide");
    const img = document.getElementById("lightbox-image");
    const title = document.getElementById("lightbox-title");
    const desc = document.getElementById("lightbox-desc");
    const badge = document.getElementById("lightbox-badge");
    const mapsLink = document.getElementById("lightbox-gmaps-link");

    if (!modal || !img) return;

    img.onerror = () => {
      img.onerror = null;
      img.src = "assets/maps/gmap-p2.jpg";
    };
    img.src = this.normalizeSlideUrl(slide.fullUrl || slide.full_url || slide.url, slide.id, slide.title);
    if (title) title.textContent = this.stripEmojis(slide.title);
    if (desc) desc.textContent = this.stripEmojis(slide.desc);
    if (badge) badge.textContent = this.stripEmojis(slide.badge || "Google Maps Resmi") || "Google Maps Resmi";
    if (mapsLink) mapsLink.href = slide.mapsUrl || "https://maps.app.goo.gl/Ujdz5idEU8PSaUEq6";

    modal.classList.add("active");
    document.body.style.overflow = "hidden";
    this.stopAutoPlay();
  },

  openLightboxCurrent() {
    this.openLightbox(this.currentIndex);
  },

  closeLightbox() {
    const modal = document.getElementById("modal-lightbox-slide");
    if (modal) modal.classList.remove("active");
    document.body.style.overflow = "";
    if (!this.isPaused) this.startAutoPlay();
  },

  closeLightboxOnBackdrop(event) {
    if (event.target.id === "modal-lightbox-slide") {
      this.closeLightbox();
    }
  },

  lightboxNext() {
    let nextIdx = this.lightboxCurrentIndex + 1;
    if (nextIdx >= this.slides.length) nextIdx = 0;
    this.openLightbox(nextIdx);
  },

  lightboxPrev() {
    let prevIdx = this.lightboxCurrentIndex - 1;
    if (prevIdx < 0) prevIdx = this.slides.length - 1;
    this.openLightbox(prevIdx);
  }
};

// Start application when DOM is ready
document.addEventListener("DOMContentLoaded", () => {
  HavalandApp.init();
});

// Export to window
if (typeof window !== "undefined") {
  window.HavalandApp = HavalandApp;
  window.HavalandAuth = HavalandAuth;
  window.HavalandSettings = HavalandSettings;
  window.HavalandBackup = HavalandBackup;
  window.HavalandProposals = HavalandProposals;
  window.HavalandUserManagement = HavalandUserManagement;
  window.HavalandSlider = HavalandSlider;
}


