(() => {
  const C = window.EGXCore;
  if (!C) throw new Error("EGXCore not loaded");

  // Dynamic standalone CSS variable fallback (only if host viewer didn't inject tokens)
  if (!getComputedStyle(document.documentElement).getPropertyValue("--background").trim()) {
    const st = document.createElement("style");
    const dark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    st.textContent = dark
      ? `:root{--background:#0b1220;--content:#111c30;--card:#16233a;--border:#293b5c;--card-border:#293b5c;--foreground:#f1f5f9;--muted-foreground:#94a3b8;--primary:#38bdf8;--primary-foreground:#062033;--accent:#0ea5e9;--link:#7dd3fc;--success:#22c55e;--warning:#f59e0b;--error:#ef4444;--chart-1:#38bdf8;--chart-2:#22c55e;--chart-3:#f59e0b;--chart-4:#f43f5e;--chart-5:#a855f7;--chart-6:#14b8a6;}`
      : `:root{--background:#f4f6f9;--content:#f8fafc;--card:#ffffff;--border:#e2e8f0;--card-border:#e2e8f0;--foreground:#0f172a;--muted-foreground:#64748b;--primary:#0f4c81;--primary-foreground:#ffffff;--accent:#0284c7;--link:#0369a1;--success:#15803d;--warning:#b45309;--error:#b91c1c;--chart-1:#0f4c81;--chart-2:#16a34a;--chart-3:#d97706;--chart-4:#dc2626;--chart-5:#7c3aed;--chart-6:#0d9488;}`;
    document.head.appendChild(st);
  }

  // Storage keys
  const LS = {
    state: "egx_v2_state",
    fees: "egx_analyzer_fees_v1",
    overrides: "egx_analyzer_overrides_v1",
    journal: "egx_analyzer_journal_v1",
    customSnap: "egx_analyzer_custom_snapshot_v1",
    report: "egx_analyzer_latest_report_v1",
    track: "egx_v2_track_record",
    remote: "egx_analyzer_remote_base_v1",
    watchlist: "egx_v2_tg_watchlist",
  };

  const DEFAULT_STATE = {
    lang: "ar",
    tab: "top5",
    capital: 100000,
    riskPct: 1.5,
    maxPosPct: 25,
    horizon: "medium",
    wFund: 50,
    universe: "ALL",
    sector: "ALL",
    fx: "ALL",
    minLiqM: 10,
    tbillRate: C.DEFAULT_TBILL_PCT,
    onePerSector: false,
    shariahOnly: false,
    minCov50: true,
    egpOnly: true,
    applyRegime: true,
    showFiltered: false,
    search: "",
    sortCol: "totalScore",
    sortDir: "desc",
  };

  const safeParse = (t) => C.sanitize(JSON.parse(t));
  const snapTimeMs = (obj) => {
    if (!obj) return 0;
    const iso = Date.parse(obj.generatedAtIso || "");
    if (Number.isFinite(iso)) return iso;
    const raw = String(obj.generatedAt || "").replace(/\s*(القاهرة|Cairo).*$/i, "").trim();
    const m = raw.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
    if (m) {
      const parsed = Date.parse(`${m[1]}T${m[2]}:00+02:00`);
      if (Number.isFinite(parsed)) return parsed;
    }
    return 0;
  };
  const loadObj = (k, fb) => { try { const r = localStorage.getItem(k); return r ? { ...fb, ...safeParse(r) } : { ...fb }; } catch { return { ...fb }; } };
  const loadArr = (k) => { try { return safeParse(localStorage.getItem(k) || "[]"); } catch { return []; } };
  const readEmbedded = (id, fb) => { try { return safeParse(document.getElementById(id).textContent || "null") || fb; } catch { return fb; } };

  let state = loadObj(LS.state, DEFAULT_STATE);
  let fees = loadObj(LS.fees, C.DEFAULT_FEES);
  let overrides = (() => { try { return safeParse(localStorage.getItem(LS.overrides) || "{}"); } catch { return {}; } })();
  let journal = loadArr(LS.journal);
  let snapshot = (() => {
    const emb = readEmbedded("egx-snapshot-data", { stocks: [], benchmark: null });
    try {
      const custom = safeParse(localStorage.getItem(LS.customSnap) || "null");
      if (custom && Array.isArray(custom.stocks) && custom.stocks.length > 0) {
        if (snapTimeMs(custom) >= snapTimeMs(emb)) return custom;
      }
    } catch {}
    return emb;
  })();
  let dailyReport = (() => {
    const emb = readEmbedded("egx-report-data", null);
    try {
      const saved = safeParse(localStorage.getItem(LS.report) || "null");
      if (saved && saved.top5 && (!emb || (saved.cairoTime || "") >= (emb.cairoTime || ""))) return saved;
    } catch {}
    return emb && emb.top5 ? emb : null;
  })();
  let trackRecord = (() => {
    const emb = readEmbedded("egx-track-data", null);
    try {
      const saved = safeParse(localStorage.getItem(LS.track) || "null");
      if (saved && saved.sessionsRecorded >= ((emb && emb.sessionsRecorded) || 0)) return saved;
    } catch {}
    return emb;
  })();

  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  // Helpers
  const isAr = () => state.lang === "ar";
  const fmt = (n, d = 2) => (n === null || n === undefined || Number.isNaN(Number(n))) ? "—" : Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const fmtInt = (n) => (n === null || n === undefined || Number.isNaN(Number(n))) ? "—" : Math.round(Number(n)).toLocaleString("en-US");
  const fmtM = (n) => (!n && n !== 0) ? "—" : (n / 1e6 >= 1000 ? `${(n / 1e9).toFixed(2)}B` : `${(n / 1e6).toFixed(1)}M`);
  const fmtSignedPct = (n, d = 1) => (n === null || n === undefined || Number.isNaN(Number(n))) ? "—" : `${Number(n) > 0 ? "+" : ""}${Number(n).toFixed(d)}%`;
  const stockName = (s) => isAr() ? (s.nameAr || s.nameEn || s.ticker) : (s.nameEn || s.nameAr || s.ticker);
  const sectorLabel = (k) => (C.SECTOR_LABELS[k] || { ar: k, en: k })[state.lang];
  const fxLabel = (k) => (C.FX_LABELS[k] || { ar: k, en: k })[state.lang];
  const todayIso = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(window.__toastTimer);
    window.__toastTimer = setTimeout(() => el.classList.add("hidden"), 2800);
  }

  function formatCairoNow() {
    try {
      return new Date().toLocaleString("en-CA", {
        timeZone: "Africa/Cairo", hour12: false,
        year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
      }).replace(",", "") + " القاهرة";
    } catch {
      return new Date(Date.now() + 2 * 3600000).toISOString().slice(0, 16).replace("T", " ") + " Cairo";
    }
  }

  function getRemoteBase() {
    const s = (localStorage.getItem(LS.remote) || "").trim();
    if (s) return s.replace(/\/$/, "") + "/";
    if (window.EGX_DEFAULT_REMOTE_BASE) return String(window.EGX_DEFAULT_REMOTE_BASE).replace(/\/$/, "") + "/";
    if (location.protocol === "http:" || location.protocol === "https:") return "./";
    return "";
  }

  function isDarkTheme() {
    const bg = getComputedStyle(document.documentElement).getPropertyValue("--background").trim();
    if (!bg) return true;
    const m = bg.match(/^#([0-9a-f]{6})$/i);
    if (m) {
      const n = parseInt(m[1], 16);
      const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
      return lum < 0.5;
    }
    return !document.documentElement.classList.contains("light");
  }

  // Pipeline
  function computeAll() {
    const ctx = {
      horizon: state.horizon,
      wFund: state.wFund,
      tbillRate: state.tbillRate,
      benchmark: snapshot.benchmark,
      fees,
      capital: state.capital,
      riskPct: state.riskPct,
      maxPosPct: state.maxPosPct,
      applyRegime: state.applyRegime,
    };
    const all = (snapshot.stocks || []).map((raw) => {
      const ov = overrides[raw.ticker] || {};
      return { ...C.analyzeStock({ ...raw, ...ov }, ctx), _hasOverride: Object.keys(ov).length > 0 };
    });
    const eligible = all.filter((s) => {
      if (state.universe !== "ALL" && !(s.indices || []).includes(state.universe)) return false;
      if (state.sector !== "ALL" && s.sectorKey !== state.sector) return false;
      if (state.fx !== "ALL" && s.fxExposure !== state.fx) return false;
      if (state.shariahOnly && !s.shariah) return false;
      if (state.egpOnly && s.currency !== "EGP") return false;
      if (state.minCov50 && s.fundCoverage < 0.5) return false;
      if (s.currency === "EGP" && (s.avgVal30 || 0) / 1e6 < state.minLiqM) return false;
      return true;
    }).sort((a, b) => b.totalScore - a.totalScore);

    const top5 = C.selectTop5(eligible, state.onePerSector ? 1 : 0);
    return { all, eligible, top5 };
  }

  // UI Sync
  function applyLang() {
    document.documentElement.lang = state.lang;
    document.documentElement.dir = isAr() ? "rtl" : "ltr";
    document.getElementById("btn-lang").textContent = isAr() ? "EN" : "عربي";
    document.getElementById("inp-search").placeholder = isAr()
      ? "ابحث (مثلاً: ايديتا أو المصرية أو ETEL)..."
      : "Search ticker, Arabic/English name, or sector...";
  }

  function syncControls(all) {
    const selSec = document.getElementById("sel-sector");
    const keys = [...new Set(all.map((s) => s.sectorKey))].sort();
    selSec.innerHTML = `<option value="ALL">${isAr() ? "كل القطاعات" : "All Sectors"}</option>` +
      keys.map((k) => `<option value="${k}">${sectorLabel(k)}</option>`).join("");
    if (!keys.includes(state.sector)) state.sector = "ALL";
    selSec.value = state.sector;

    document.getElementById("inp-capital").value = state.capital;
    document.getElementById("inp-risk").value = state.riskPct;
    document.getElementById("lbl-risk").textContent = `${Number(state.riskPct).toFixed(2).replace(/\.00$/, "")}%`;
    document.getElementById("inp-maxpos").value = state.maxPosPct;
    document.getElementById("lbl-maxpos").textContent = `${state.maxPosPct}%`;
    document.getElementById("inp-w-fund").value = state.wFund;
    document.getElementById("lbl-w-fund").textContent = `${isAr() ? "أساسي" : "Fund"} ${state.wFund}%`;
    document.getElementById("lbl-w-tech").textContent = `${isAr() ? "فني" : "Tech"} ${100 - state.wFund}%`;
    document.getElementById("sel-universe").value = state.universe;
    document.getElementById("sel-fx").value = state.fx;
    document.getElementById("inp-liq").value = state.minLiqM;
    document.getElementById("lbl-liq").textContent = state.minLiqM === 0 ? (isAr() ? "الكل" : "Any") : `${state.minLiqM}M`;
    document.getElementById("inp-tbill").value = state.tbillRate;
    document.getElementById("chk-show-filtered").checked = state.showFiltered;
    document.getElementById("inp-search").value = state.search;

    document.getElementById("mobile-ctrl-summary").textContent =
      `${fmtInt(state.capital / 1000)}k • ${state.riskPct}% • ${state.horizon === "short" ? "Swing" : state.horizon === "long" ? "Long" : "Med"} ${state.wFund}/${100 - state.wFund}${state.shariahOnly ? " • ☪" : ""}${state.onePerSector ? " • 1/sec" : ""}`;

    document.querySelectorAll(".horizon-btn").forEach((b) => {
      const a = b.dataset.horizon === state.horizon;
      b.className = `horizon-btn py-1.5 px-1 rounded-md text-xs font-medium transition truncate ${a ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : "text-[var(--muted-foreground)]"}`;
    });
    const setChip = (id, active) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.toggle("chip-active", active);
      el.classList.toggle("chip-inactive", !active);
    };
    setChip("tog-shariah", state.shariahOnly);
    setChip("tog-mincov", state.minCov50);
    setChip("tog-egponly", state.egpOnly);
    setChip("tog-regime", state.applyRegime);
    setChip("tog-one-per-sec", state.onePerSector);

    document.querySelectorAll(".tab-btn").forEach((b) => {
      const a = b.dataset.tab === state.tab;
      b.className = `tab-btn px-3.5 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition flex items-center gap-1.5 ${a ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : "bg-[var(--card)] border border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`;
    });
    document.querySelectorAll(".btab-btn").forEach((b) => {
      const a = b.dataset.tab === state.tab;
      b.className = `btab-btn py-2 flex flex-col items-center gap-0.5 text-xs ${a ? "text-[var(--primary)] font-bold" : "text-[var(--muted-foreground)]"}`;
    });
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("hidden", p.id !== `panel-${state.tab}`));
    document.getElementById("journal-count-badge").textContent = journal.length;

    updateTelegramProfilePreview();
  }

  function renderHeaderMeta() {
    document.getElementById("data-timestamp").textContent = `${isAr() ? "تحديث:" : "Updated:"} ${snapshot.generatedAt || "—"}`;
    document.getElementById("data-source-badge").textContent = `• ${snapshot.source || "EGX"} (${(snapshot.stocks || []).length})`;
    const ovCnt = Object.keys(overrides).length;
    const ovEl = document.getElementById("override-badge");
    if (ovCnt > 0) { ovEl.textContent = `• ${ovCnt} ${isAr() ? "تعديل يدوي" : "edits"}`; ovEl.classList.remove("hidden"); }
    else ovEl.classList.add("hidden");
  }

  function renderRegimeAndMacro() {
    const b = snapshot.benchmark;
    const r = C.getRegimeInfo(b);
    const fx = ((snapshot.macro || {}).usdEgp) || {};
    const el = document.getElementById("regime-banner");
    if (!b) { el.innerHTML = `<div class="text-xs text-[var(--muted-foreground)]">—</div>`; return; }
    const label = r.regime === "bullish" ? (isAr() ? "صاعد" : "Bullish") : r.regime === "bearish" ? (isAr() ? "هابط" : "Bearish") : (isAr() ? "عرضي حذر" : "Sideways");
    const chgCol = (b.change || 0) >= 0 ? "var(--success)" : "var(--error)";
    el.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span class="font-bold text-sm">EGX30</span>
          <span class="font-mono font-bold text-sm sm:text-base tabular-nums" dir="ltr">${fmt(b.close, 1)}</span>
          <span class="font-mono font-semibold tabular-nums" dir="ltr" style="color:${chgCol}">${fmtSignedPct(b.change, 2)}</span>
          <span class="px-2 py-0.5 rounded-full font-semibold border" style="color:${r.color}; border-color:${r.color}; background:color-mix(in srgb, ${r.color} 12%, transparent);">${label} ${r.score}/6</span>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          ${fx.rate ? `<span class="px-2 py-0.5 rounded-lg bg-[var(--content)] border border-[var(--border)] font-mono">💵 USD/EGP <strong>${fmt(fx.rate, 2)}</strong></span>` : ""}
          <span class="px-2 py-0.5 rounded-lg bg-[var(--content)] border border-[var(--border)] font-mono">🏦 ${isAr() ? "أذون" : "T-Bill"} <strong>${fmt(state.tbillRate, 1)}%</strong></span>
          <span class="hidden sm:inline px-2 py-0.5 rounded-lg bg-[var(--content)] border border-[var(--border)]">${isAr() ? "كاش مقترح:" : "Cash:"} <strong>${r.cashRange}</strong></span>
          <span class="hidden sm:inline px-2 py-0.5 rounded-lg bg-[var(--content)] border border-[var(--border)]">${isAr() ? "المخاطرة:" : "Risk:"} <strong>${state.applyRegime ? r.riskMult + "x" : "1.0x"}</strong></span>
        </div>
      </div>
      <div class="hidden sm:grid grid-cols-6 gap-2 mt-2.5 pt-2 border-t border-[var(--border)] text-xs">
        ${pill("SMA20", fmt(b.sma20, 0), b.close > b.sma20)}
        ${pill("SMA50", fmt(b.sma50, 0), b.close > b.sma50)}
        ${pill("SMA200", fmt(b.sma200, 0), b.close > b.sma200)}
        ${pill("RSI", fmt(b.rsi, 1), b.rsi >= 50)}
        ${pill("MACD", b.macd > b.macdSignal ? (isAr() ? "إيجابي" : "Bull") : (isAr() ? "سلبي" : "Bear"), b.macd > b.macdSignal)}
        ${pill("ADX", fmt(b.adx, 1), b.adx >= 20)}
      </div>
    `;
  }
  const pill = (k, v, ok) => `<div class="px-2 py-1 rounded-lg bg-[var(--content)] border border-[var(--border)] flex justify-between"><span class="text-[var(--muted-foreground)]">${k}</span><span class="font-mono font-semibold" style="color:${ok ? "var(--success)" : "var(--warning)"}">${v}</span></div>`;

  function ringSvg(score) {
    const r = 22, c = 2 * Math.PI * r, off = c * (1 - C.clamp(score, 0, 100) / 100);
    const col = score >= 72 ? "var(--success)" : score >= 56 ? "var(--primary)" : score >= 42 ? "var(--warning)" : "var(--error)";
    return `<svg width="52" height="52" viewBox="0 0 52 52" class="shrink-0">
      <circle cx="26" cy="26" r="${r}" fill="none" stroke="var(--border)" stroke-width="4.5"/>
      <circle cx="26" cy="26" r="${r}" fill="none" stroke="${col}" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 26 26)"/>
      <text x="26" y="30" text-anchor="middle" fill="var(--foreground)" font-size="13" font-weight="700">${Math.round(score)}</text>
    </svg>`;
  }

  function renderTop5(all, eligible, top5) {
    const reg = C.getRegimeInfo(snapshot.benchmark);
    const effRisk = state.riskPct * (state.applyRegime ? reg.riskMult : 1);
    document.getElementById("filter-stats").textContent = isAr()
      ? `المؤهل: ${eligible.length} من ${all.length} سهم ${state.onePerSector ? "• (سهم واحد/قطاع)" : ""}`
      : `Eligible: ${eligible.length}/${all.length} stocks ${state.onePerSector ? "• (max 1/sector)" : ""}`;
    document.getElementById("effective-risk-note").textContent = isAr()
      ? `المخاطرة الفعلية: ${effRisk.toFixed(2)}% (${fmtInt(state.capital * effRisk / 100)} ج.م)`
      : `Effective risk: ${effRisk.toFixed(2)}% (EGP ${fmtInt(state.capital * effRisk / 100)})`;

    const warnEl = document.getElementById("top5-warnings");
    const kpiEl = document.getElementById("top5-portfolio-kpi");
    const cardsEl = document.getElementById("top5-cards");
    const visEl = document.getElementById("top5-visuals");

    if (top5.length === 0) {
      warnEl.innerHTML = ""; kpiEl.innerHTML = ""; visEl.innerHTML = "";
      cardsEl.innerHTML = `<div class="bg-[var(--card)] border border-[var(--border)] rounded-xl p-8 text-center text-xs text-[var(--muted-foreground)]">${isAr() ? "لا توجد أسهم تطابق الفلاتر الحالية." : "No stocks match current filters."}</div>`;
      return;
    }

    const warnings = [];
    const sc = {};
    top5.forEach((s) => { sc[s.sectorKey] = (sc[s.sectorKey] || 0) + 1; });
    Object.entries(sc).forEach(([k, n]) => {
      if (n >= 2) {
        warnings.push({ level: n >= 3 ? "error" : "warning", msg: isAr()
          ? `⚠️ ${n} أسهم في قطاع «${sectorLabel(k)}» — فعّل زر «سهم/قطاع فقط» لتنويع تلقائي.`
          : `⚠️ ${n} picks in "${sectorLabel(k)}" — toggle "Max 1/Sector" for auto diversification.` });
      }
    });
    const deployed = top5.reduce((a, s) => a + s.orderVal + s.buyFee, 0);
    const maxLoss = top5.reduce((a, s) => a + s.netLossSL, 0);
    const roundFees = top5.reduce((a, s) => a + s.roundTripFeeEst, 0);
    const remCash = state.capital - deployed;
    if (deployed > state.capital) {
      warnings.push({ level: "error", msg: isAr() ? `⚠️ الإجمالي (${fmtInt(deployed)} ج.م) يتجاوز رأس مالك!` : `⚠️ Total deployed (${fmtInt(deployed)} EGP) exceeds capital!` });
    }
    warnEl.innerHTML = warnings.map((w) => {
      const col = w.level === "error" ? "var(--error)" : "var(--warning)";
      return `<div class="px-3 py-2 rounded-xl border text-xs font-medium" style="border-color:${col}; color:${col}; background:color-mix(in srgb, ${col} 10%, transparent);">${w.msg}</div>`;
    }).join("");

    const kCard = (l, v, s, c = "var(--foreground)") => `<div class="bg-[var(--card)] border border-[var(--border)] rounded-xl p-2.5 sm:p-3"><div class="text-xs text-[var(--muted-foreground)]">${l}</div><div class="text-sm sm:text-base font-bold font-mono tabular-nums mt-0.5" style="color:${c}">${v}</div><div class="text-xs text-[var(--muted-foreground)]">${s}</div></div>`;
    kpiEl.innerHTML =
      kCard(isAr() ? "المخصص (5 أسهم)" : "Allocated", `${fmtInt(deployed)}`, `${((deployed / Math.max(1, state.capital)) * 100).toFixed(0)}%`) +
      kCard(isAr() ? "الكاش المتبقي" : "Cash Left", `${fmtInt(remCash)}`, `${((remCash / Math.max(1, state.capital)) * 100).toFixed(0)}%`, remCash < 0 ? "var(--error)" : "var(--success)") +
      kCard(isAr() ? "أقصى خسارة (SL)" : "Worst-Case SL", `-${fmtInt(maxLoss)}`, `${((maxLoss / Math.max(1, state.capital)) * 100).toFixed(2)}%`, "var(--error)") +
      kCard(isAr() ? "عمولات Thndr" : "Thndr Fees", `${fmtInt(roundFees)}`, isAr() ? "بيع وشراء" : "Round-trip", "var(--primary)");

    cardsEl.innerHTML = top5.map((s, idx) => {
      const chgCol = (s.change || 0) >= 0 ? "var(--success)" : "var(--error)";
      const hasAnom = s.anomalies && s.anomalies.length > 0;
      return `
      <article class="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-3.5 sm:p-4 space-y-3 print-card hover:border-[var(--primary)] transition">
        <div class="flex flex-wrap items-start justify-between gap-2.5">
          <div class="flex items-start gap-2.5 min-w-0">
            <div class="w-7 h-7 rounded-lg bg-[var(--content)] border border-[var(--border)] flex items-center justify-center font-bold text-xs shrink-0">#${idx + 1}</div>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="font-bold text-base font-mono">${s.ticker}</span>
                <span class="text-sm font-semibold truncate max-w-[200px] sm:max-w-none">${stockName(s)}</span>
                ${hasAnom ? `<span title="${s.anomalies.map(a => a[state.lang]).join(' | ')}" class="px-1.5 py-0.5 rounded text-xs font-medium" style="color:var(--warning); background:color-mix(in srgb, var(--warning) 14%, transparent);">⚠️ ${isAr() ? "تحقق" : "Check"}</span>` : ""}
                ${s._hasOverride ? `<span class="px-1.5 py-0.5 rounded text-xs border border-[var(--warning)] text-[var(--warning)]">✎</span>` : ""}
              </div>
              <div class="flex flex-wrap items-center gap-1 mt-1 text-xs">
                <span class="px-2 py-0.5 rounded-full bg-[var(--content)] border border-[var(--border)]">${sectorLabel(s.sectorKey)}</span>
                ${s.shariah ? `<span class="px-2 py-0.5 rounded-full" style="color:var(--success); background:color-mix(in srgb, var(--success) 12%, transparent);">☪ ${isAr() ? "شرعي" : "Shariah"}</span>` : ""}
                <span class="px-2 py-0.5 rounded-full bg-[var(--content)] border border-[var(--border)] text-[var(--muted-foreground)]">${fxLabel(s.fxExposure)}</span>
                ${s.rs1M !== null ? `<span class="px-2 py-0.5 rounded-full font-mono" style="color:${s.rs1M >= 0 ? "var(--success)" : "var(--warning)"}; background:var(--content);">RS1M ${fmtSignedPct(s.rs1M, 1)}</span>` : ""}
              </div>
            </div>
          </div>
          <div class="flex items-center gap-2.5 shrink-0">
            <div class="text-end">
              <div class="font-mono font-bold text-base sm:text-lg tabular-nums">${fmt(s.close)} <span class="text-xs font-normal text-[var(--muted-foreground)]">${s.currency}</span></div>
              <div class="text-xs font-mono tabular-nums" dir="ltr" style="color:${chgCol}">${fmtSignedPct(s.change, 2)} • ${fmtM(s.avgVal30)}/d</div>
            </div>
            ${ringSvg(s.totalScore)}
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-[var(--border)]">
          <div class="md:col-span-5 space-y-2 text-xs">
            <div class="flex justify-between"><span class="text-[var(--muted-foreground)]">${isAr() ? "أساسي" : "Fund"} (${s.fAvailCount}/8)</span><span class="font-mono font-semibold">${s.fundScore.toFixed(1)}</span></div>
            <div class="h-1.5 rounded-full bg-[var(--content)] overflow-hidden"><div class="h-full" style="width:${C.clamp(s.fundScore, 0, 100)}%; background:var(--chart-1)"></div></div>
            <div class="flex justify-between"><span class="text-[var(--muted-foreground)]">${isAr() ? "فني + RS" : "Tech + RS"}</span><span class="font-mono font-semibold">${s.techScore.toFixed(1)}</span></div>
            <div class="h-1.5 rounded-full bg-[var(--content)] overflow-hidden"><div class="h-full" style="width:${C.clamp(s.techScore, 0, 100)}%; background:var(--chart-2)"></div></div>
            <div class="grid grid-cols-4 gap-1 font-mono text-center pt-1">
              <div class="p-1 rounded bg-[var(--content)] border border-[var(--border)]"><div class="text-[var(--muted-foreground)]">P/E</div><div class="font-semibold">${s.pe !== null ? fmt(s.pe, 1) : "—"}</div></div>
              <div class="p-1 rounded bg-[var(--content)] border border-[var(--border)]"><div class="text-[var(--muted-foreground)]">ROE</div><div class="font-semibold" style="color:${s.roeExcess !== null && s.roeExcess >= 0 ? "var(--success)" : "var(--foreground)"}">${s.roe !== null ? `${fmt(s.roe, 0)}%` : "—"}</div></div>
              <div class="p-1 rounded bg-[var(--content)] border border-[var(--border)]"><div class="text-[var(--muted-foreground)]">Div</div><div class="font-semibold">${s.divYield !== null ? `${fmt(s.divYield, 1)}%` : "—"}</div></div>
              <div class="p-1 rounded bg-[var(--content)] border border-[var(--border)]"><div class="text-[var(--muted-foreground)]">RSI</div><div class="font-semibold">${s.rsi !== null ? fmt(s.rsi, 0) : "—"}</div></div>
            </div>
          </div>

          <div class="md:col-span-7 bg-[var(--content)] border border-[var(--border)] rounded-xl p-3 space-y-2 text-xs">
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
              <div><div class="text-[var(--muted-foreground)]">${isAr() ? "منطقة الدخول" : "Entry"}</div><div class="font-mono font-bold" dir="ltr">${fmt(s.entryLow)}–${fmt(s.entryHigh)}</div></div>
              <div><div class="text-[var(--muted-foreground)]">SL</div><div class="font-mono font-bold" dir="ltr" style="color:var(--error)">${fmt(s.stopLoss)} (-${s.stopPct.toFixed(1)}%)</div></div>
              <div><div class="text-[var(--muted-foreground)]">TP1 / TP2</div><div class="font-mono font-bold" dir="ltr" style="color:var(--success)">${fmt(s.tp1)} / ${fmt(s.tp2)}</div></div>
              <div><div class="text-[var(--muted-foreground)]">R:R</div><div class="font-mono font-bold" dir="ltr">1:${s.rr1.toFixed(1)}</div></div>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-[var(--border)] tabular-nums">
              <div><div class="text-[var(--muted-foreground)]">${isAr() ? "الكمية" : "Qty"}</div><div class="font-mono font-bold text-[var(--primary)]">${fmtInt(s.shares)} ${isAr() ? "سهم" : "sh"}</div></div>
              <div><div class="text-[var(--muted-foreground)]">${isAr() ? "القيمة" : "Value"}</div><div class="font-mono font-semibold" dir="ltr">${fmtInt(s.orderVal)} (${s.allocPct.toFixed(0)}%)</div></div>
              <div><div class="text-[var(--muted-foreground)]">${isAr() ? "شراء/خسارة" : "Fee/Loss"}</div><div class="font-mono" dir="ltr">${fmt(s.buyFee, 0)} / <span style="color:var(--error)">-${fmtInt(s.netLossSL)}</span></div></div>
              <div><div class="text-[var(--muted-foreground)]">${isAr() ? "صافي TP1" : "Net TP1"}</div><div class="font-mono font-semibold" dir="ltr" style="color:var(--success)">+${fmtInt(s.netProfitTP1)}</div></div>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
          <div>
            <div class="font-semibold mb-1" style="color:var(--success)">✅ ${isAr() ? "لماذا؟" : "Why Selected"}</div>
            <ul class="space-y-0.5 text-[var(--muted-foreground)] list-disc list-inside">${s.reasons[state.lang].map((r) => `<li>${r}</li>`).join("")}</ul>
          </div>
          <div>
            <div class="font-semibold mb-1" style="color:var(--warning)">⚠️ ${isAr() ? "المخاطر والإلغاء" : "Risks & Invalidation"}</div>
            <ul class="space-y-0.5 text-[var(--muted-foreground)] list-disc list-inside">${s.risks[state.lang].map((r) => `<li>${r}</li>`).join("")}</ul>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border)] no-print text-xs">
          <button data-act="detail" data-ticker="${s.ticker}" class="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold">📊 ${isAr() ? "الشارت والتفاصيل" : "Chart & Details"}</button>
          <button data-act="paper" data-ticker="${s.ticker}" class="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--content)]">+ ${isAr() ? "أضف لمحفظتي" : "Add to Portfolio"}</button>
          <button data-act="edit" data-ticker="${s.ticker}" class="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--content)]">✏️</button>
          <a href="https://www.tradingview.com/chart/?symbol=EGX:${s.ticker}" target="_blank" rel="noopener" class="px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-[var(--link)] hover:underline">TradingView ↗</a>
        </div>
      </article>`;
    }).join("");

    // Visual summary bars
    const wf = state.wFund / 100;
    const scoreBars = top5.map((s) => `<div class="space-y-1 text-xs">
      <div class="flex justify-between"><span class="font-semibold">${s.ticker} <span class="text-[var(--muted-foreground)] font-normal">${stockName(s).slice(0, 20)}</span></span><span class="font-mono font-bold">${s.totalScore.toFixed(1)}</span></div>
      <div class="h-3.5 rounded-lg bg-[var(--content)] overflow-hidden flex border border-[var(--border)]">
        <div style="width:${C.clamp(s.fundScore * wf, 0, 100)}%; background:var(--chart-1)"></div>
        <div style="width:${C.clamp(s.techScore * (1 - wf), 0, 100)}%; background:var(--chart-2)"></div>
      </div></div>`).join("");

    const secMap = {};
    top5.forEach((s) => { secMap[s.sectorKey] = (secMap[s.sectorKey] || 0) + s.orderVal + s.buyFee; });
    if (remCash > 0) secMap.__cash__ = remCash;
    const cols = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--chart-6)"];
    const den = Math.max(state.capital, deployed);
    const allocBars = Object.entries(secMap).sort((a, b) => b[1] - a[1]).map(([k, v], i) => {
      const pct = (v / den) * 100;
      const lbl = k === "__cash__" ? (isAr() ? "كاش احتياطي" : "Cash") : sectorLabel(k);
      const col = k === "__cash__" ? "var(--muted-foreground)" : cols[i % cols.length];
      return `<div class="space-y-1 text-xs"><div class="flex justify-between"><span>${lbl}</span><span class="font-mono">${fmtInt(v)} (${pct.toFixed(0)}%)</span></div><div class="h-2.5 rounded-full bg-[var(--content)] overflow-hidden"><div class="h-full" style="width:${C.clamp(pct, 0, 100)}%; background:${col}"></div></div></div>`;
    }).join("");

    visEl.innerHTML = `
      <div class="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-2.5 print-card"><h3 class="font-bold text-sm">${isAr() ? "مساهمة الأساسي والفني" : "Score Breakdown"}</h3>${scoreBars}</div>
      <div class="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-2.5 print-card"><h3 class="font-bold text-sm">${isAr() ? "توزيع القطاعات والكاش" : "Sector Allocation"}</h3>${allocBars}</div>
    `;
  }

  function renderReportAndTrack() {
    const el = document.getElementById("daily-report-body");
    if (!dailyReport) {
      el.innerHTML = `<div class="bg-[var(--card)] border border-[var(--border)] rounded-xl p-6 text-center text-xs text-[var(--muted-foreground)]">${isAr() ? "لا يوجد تقرير محمّل بعد — اضغط زر التحديث." : "No report yet."}</div>`;
    } else {
      const r = dailyReport, b = r.benchmark || {};
      const chgCol = (b.change || 0) >= 0 ? "var(--success)" : "var(--error)";
      const icons = { entry: "🎯", tp1: "💰", tp2: "🚀", sl_near: "⚠️", sl_hit: "🛑" };
      el.innerHTML = `
        <div class="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div><h2 class="font-bold text-base">${isAr() ? "تقرير التحديثات اليومية" : "Daily Post-Session Report"}</h2>
              <div class="text-xs text-[var(--muted-foreground)]">${r.generatedAt || "—"} ${r.prevGeneratedAt ? `• ${isAr() ? "مقارنة بـ" : "vs"} ${r.prevGeneratedAt}` : ""}</div></div>
            <span class="px-2.5 py-1 rounded-full text-xs font-mono border border-[var(--border)] bg-[var(--content)]">EGX30 ${fmt(b.close, 1)} <span style="color:${chgCol}">${fmtSignedPct(b.change, 2)}</span></span>
          </div>
          ${b.regimeChanged ? `<div class="p-2 rounded-lg border text-xs font-semibold" style="border-color:var(--warning); color:var(--warning);">🚨 ${isAr() ? `تحول اتجاه EGX30: ${b.prevRegimeAr} ← ${b.regimeAr}` : `Regime shift: ${b.prevRegime} → ${b.regime}`}</div>` : ""}
          <div class="flex flex-wrap gap-2 text-xs">
            ${(r.entered || []).length ? `<span class="px-2 py-0.5 rounded-lg" style="color:var(--success); background:color-mix(in srgb, var(--success) 12%, transparent);">🟢 ${isAr() ? "دخل:" : "Entered:"} ${r.entered.join(", ")}</span>` : ""}
            ${(r.exited || []).length ? `<span class="px-2 py-0.5 rounded-lg" style="color:var(--error); background:color-mix(in srgb, var(--error) 12%, transparent);">🔴 ${isAr() ? "خرج:" : "Exited:"} ${r.exited.join(", ")}</span>` : ""}
          </div>
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-2 text-xs">
            <h3 class="font-bold text-sm">🏆 ${isAr() ? "ترتيب أفضل 5 أسهم" : "Top 5 Diff"}</h3>
            ${(r.top5 || []).map((s) => `<div class="py-2 border-b border-[var(--border)] last:border-0 flex justify-between gap-2">
              <div><button data-act="detail" data-ticker="${s.ticker}" class="font-mono font-bold text-[var(--link)]" dir="ltr">#${s.rank} ${s.ticker}</button> <span class="text-[var(--muted-foreground)]">${isAr() ? s.nameAr : s.nameEn}</span>
              <div class="font-mono text-[var(--muted-foreground)] mt-0.5"><span dir="ltr" style="unicode-bidi:isolate">${s.entryLow}–${s.entryHigh} • SL ${s.sl} • TP1 ${s.tp1}${s.rs1M != null ? ` • RS1M ${fmtSignedPct(s.rs1M, 1)}` : ""}</span></div></div>
              <div class="text-end font-mono shrink-0" dir="ltr"><div class="font-bold">${s.totalScore}</div><div>${s.isNew ? "🆕" : s.rankDelta > 0 ? `⬆️ +${s.rankDelta}` : s.rankDelta < 0 ? `⬇️ ${s.rankDelta}` : "—"}</div></div>
            </div>`).join("")}
          </div>
          <div class="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-2 text-xs">
            <h3 class="font-bold text-sm">🎯 ${isAr() ? "التنبيهات وأكبر التحركات" : "Alerts & Movers"}</h3>
            ${(r.alerts || []).map((a) => `<div>${icons[a.type] || "•"} <strong class="font-mono">${a.ticker}:</strong> ${a.msgAr}</div>`).join("")}
            <div class="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--border)]">
              <div><div class="font-semibold" style="color:var(--success)">${isAr() ? "صعوداً" : "Gainers"}</div>${(r.gainers || []).map(g => `<div class="flex justify-between font-mono"><span>${g.ticker}</span><span style="color:var(--success)">+${g.change}%</span></div>`).join("")}</div>
              <div><div class="font-semibold" style="color:var(--error)">${isAr() ? "هبوطاً" : "Losers"}</div>${(r.losers || []).map(l => `<div class="flex justify-between font-mono"><span>${l.ticker}</span><span style="color:var(--error)">${l.change}%</span></div>`).join("")}</div>
            </div>
          </div>
        </div>
      `;
    }

    // Forward Track Record (REAL accumulated sessions only!)
    const trEl = document.getElementById("track-record-body");
    const tr = trackRecord;
    if (!tr || !tr.sessionsRecorded) {
      trEl.innerHTML = "";
      return;
    }
    const sm = tr.summary || {};
    trEl.innerHTML = `
      <div class="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-3 text-xs">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="font-bold text-sm">📐 ${isAr() ? "الأداء الفعلي لترشيحات التطبيق (Track Record)" : "Forward Track Record (vs EGX30)"}</h3>
            <div class="text-[var(--muted-foreground)]">${isAr() ? `يُحسب تلقائياً من الجلسات الحقيقية المحفوظة (${tr.sessionsRecorded} جلسة منذ ${tr.startDate}) بعد خصم عمولات Thndr — بدون أي أرقام مُلفّقة.` : `Measured strictly from archived live sessions (${tr.sessionsRecorded} since ${tr.startDate}) net of Thndr fees.`}</div>
          </div>
          <div class="flex gap-2 font-mono">
            <span class="px-2 py-1 rounded bg-[var(--content)] border border-[var(--border)]">${isAr() ? "نجاح:" : "Win:"} <strong>${sm.winRatePct != null ? sm.winRatePct + "%" : "—"}</strong></span>
            <span class="px-2 py-1 rounded bg-[var(--content)] border border-[var(--border)]">${isAr() ? "تغلب على EGX30:" : "Beat EGX30:"} <strong>${sm.beatEgx30Pct != null ? sm.beatEgx30Pct + "%" : "—"}</strong></span>
            <span class="px-2 py-1 rounded bg-[var(--content)] border border-[var(--border)]">Alpha: <strong style="color:${(sm.avgAlphaPct || 0) >= 0 ? "var(--success)" : "var(--error)"}">${sm.avgAlphaPct != null ? fmtSignedPct(sm.avgAlphaPct, 2) : "—"}</strong></span>
          </div>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-xs border-collapse">
            <thead class="border-b border-[var(--border)] text-[var(--muted-foreground)]">
              <tr>
                <th class="py-1.5 px-2 text-start">${isAr() ? "تاريخ الترشيح" : "Date"}</th>
                <th class="py-1.5 px-2 text-start">${isAr() ? "الأسهم" : "Picks"}</th>
                <th class="py-1.5 px-2 text-end">${isAr() ? "جلسات" : "Days"}</th>
                <th class="py-1.5 px-2 text-end">${isAr() ? "صافي التوب 5" : "Top 5 Net"}</th>
                <th class="py-1.5 px-2 text-end">EGX30</th>
                <th class="py-1.5 px-2 text-end">Alpha</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border)] font-mono">
              ${(tr.cohorts || []).slice(0, 12).map((c) => `<tr>
                <td class="py-1.5 px-2">${c.date}</td>
                <td class="py-1.5 px-2">${(c.picks || []).join(", ")}</td>
                <td class="py-1.5 px-2 text-end">${c.daysHeld}</td>
                <td class="py-1.5 px-2 text-end" style="color:${c.status === "pending" ? "var(--muted-foreground)" : c.top5NetPct >= 0 ? "var(--success)" : "var(--error)"}">${c.status === "pending" ? (isAr() ? "جاري" : "Pending") : fmtSignedPct(c.top5NetPct, 2)}</td>
                <td class="py-1.5 px-2 text-end">${c.status === "pending" ? "—" : fmtSignedPct(c.egx30Pct, 2)}</td>
                <td class="py-1.5 px-2 text-end font-bold" style="color:${c.status === "pending" ? "var(--muted-foreground)" : c.alphaPct >= 0 ? "var(--success)" : "var(--error)"}">${c.status === "pending" ? "—" : fmtSignedPct(c.alphaPct, 2)}</td>
              </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderScreener(all, eligible) {
    const passSet = new Set(eligible.map((s) => s.ticker));
    let rows = state.showFiltered ? [...all] : [...eligible];
    const qNorm = C.normAr(state.search || "");
    if (qNorm) {
      rows = rows.filter((s) =>
        C.normAr(s.ticker).includes(qNorm) ||
        C.normAr(s.nameAr).includes(qNorm) ||
        C.normAr(s.nameEn).includes(qNorm) ||
        C.normAr(sectorLabel(s.sectorKey)).includes(qNorm)
      );
    }
    const col = state.sortCol, dir = state.sortDir === "asc" ? 1 : -1;
    rows.sort((a, b) => {
      const av = a[col], bv = b[col];
      if (av == null) return 1;
      if (bv == null) return -1;
      return typeof av === "string" ? av.localeCompare(bv) * dir : (av - bv) * dir;
    });
    document.getElementById("screener-count").textContent = `${rows.length} / ${all.length}`;

    const cols = [
      ["ticker", isAr() ? "الكود" : "Ticker"],
      ["nameAr", isAr() ? "الشركة" : "Company"],
      ["sectorKey", isAr() ? "القطاع" : "Sector"],
      ["close", isAr() ? "السعر" : "Price"],
      ["change", "1D%"],
      ["avgVal30", isAr() ? "سيولة" : "Liq"],
      ["pe", "P/E"], ["pb", "P/B"], ["roe", "ROE%"], ["divYield", "Div%"], ["rsi", "RSI"], ["rs1M", "RS1M%"],
      ["fundScore", isAr() ? "أساسي" : "Fund"], ["techScore", isAr() ? "فني" : "Tech"], ["totalScore", isAr() ? "إجمالي" : "Total"],
    ];
    document.getElementById("screener-thead").innerHTML = `<tr>${cols.map(([k, l]) => `<th data-sort="${k}" class="px-2 py-2.5 text-start font-semibold whitespace-nowrap cursor-pointer select-none">${l}${state.sortCol === k ? (state.sortDir === "asc" ? " ▲" : " ▼") : ""}</th>`).join("")}<th class="px-2 py-2.5 text-center">${isAr() ? "إجراء" : "Act"}</th></tr>`;
    document.getElementById("screener-tbody").innerHTML = rows.map((s) => `<tr class="hover:bg-[var(--content)] ${passSet.has(s.ticker) ? "" : "opacity-55"}">
      <td class="px-2 py-2 font-mono font-bold whitespace-nowrap">${s.ticker}${s.shariah ? `<span style="color:var(--success)"> ☪</span>` : ""}${s.anomalies?.length ? `<span title="${s.anomalies.map(a => a[state.lang]).join(' | ')}"> ⚠️</span>` : ""}</td>
      <td class="px-2 py-2 max-w-[165px] truncate">${stockName(s)}</td>
      <td class="px-2 py-2 whitespace-nowrap text-[var(--muted-foreground)]">${sectorLabel(s.sectorKey)}</td>
      <td class="px-2 py-2 font-mono tabular-nums">${fmt(s.close)}</td>
      <td class="px-2 py-2 font-mono tabular-nums" style="color:${(s.change || 0) >= 0 ? "var(--success)" : "var(--error)"}">${fmtSignedPct(s.change, 2)}</td>
      <td class="px-2 py-2 font-mono tabular-nums">${fmtM(s.avgVal30)}</td>
      <td class="px-2 py-2 font-mono">${s.pe != null ? fmt(s.pe, 1) : "—"}</td>
      <td class="px-2 py-2 font-mono">${s.pb != null ? fmt(s.pb, 2) : "—"}</td>
      <td class="px-2 py-2 font-mono">${s.roe != null ? fmt(s.roe, 0) + "%" : "—"}</td>
      <td class="px-2 py-2 font-mono">${s.divYield != null ? fmt(s.divYield, 1) + "%" : "—"}</td>
      <td class="px-2 py-2 font-mono">${s.rsi != null ? fmt(s.rsi, 0) : "—"}</td>
      <td class="px-2 py-2 font-mono" style="color:${(s.rs1M || 0) >= 0 ? "var(--success)" : "var(--warning)"}">${s.rs1M != null ? fmtSignedPct(s.rs1M, 1) : "—"}</td>
      <td class="px-2 py-2 font-mono">${s.fundScore.toFixed(0)}</td>
      <td class="px-2 py-2 font-mono">${s.techScore.toFixed(0)}</td>
      <td class="px-2 py-2 font-mono font-bold">${s.totalScore.toFixed(1)}</td>
      <td class="px-2 py-2 whitespace-nowrap text-center">
        <button data-act="detail" data-ticker="${s.ticker}" class="px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--content)]">🔍</button>
        <button data-act="edit" data-ticker="${s.ticker}" class="px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--content)]">✏️</button>
        <button data-act="paper" data-ticker="${s.ticker}" class="px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--content)]">＋</button>
      </td></tr>`).join("");
  }

  function renderCharts(eligible, top5) {
    const topSet = new Set(top5.map((s) => s.ticker));
    const w = 640, h = 380, pad = 46, pw = w - pad * 2, ph = h - pad * 2;
    const xM = (v) => pad + (C.clamp(v, 0, 100) / 100) * pw;
    const yM = (v) => pad + (1 - C.clamp(v, 0, 100) / 100) * ph;
    const maxL = Math.max(10e6, ...eligible.map((s) => s.avgVal30 || 0));
    const grid = [20, 40, 60, 80].map((v) => `<line x1="${xM(v)}" y1="${pad}" x2="${xM(v)}" y2="${h - pad}" stroke="var(--border)" stroke-dasharray="3 3"/><line x1="${pad}" y1="${yM(v)}" x2="${w - pad}" y2="${yM(v)}" stroke="var(--border)" stroke-dasharray="3 3"/><text x="${xM(v)}" y="${h - pad + 18}" text-anchor="middle" fill="var(--muted-foreground)" font-size="12">${v}</text><text x="${pad - 10}" y="${yM(v) + 4}" text-anchor="end" fill="var(--muted-foreground)" font-size="12">${v}</text>`).join("");
    const dots = eligible.map((s) => {
      const cx = xM(s.fundScore), cy = yM(s.techScore), r = 5 + Math.sqrt((s.avgVal30 || 0) / maxL) * 11;
      const isTop = topSet.has(s.ticker);
      const fill = isTop ? "var(--primary)" : s.shariah ? "var(--success)" : "var(--muted-foreground)";
      return `<g class="cursor-pointer" data-act="detail" data-ticker="${s.ticker}"><circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" fill-opacity="${isTop ? 0.92 : 0.62}" stroke="var(--card)" stroke-width="1.5"><title>${s.ticker} ${stockName(s)} | ${s.totalScore.toFixed(1)}</title></circle>${isTop ? `<text x="${cx}" y="${cy - r - 4}" text-anchor="middle" fill="var(--foreground)" font-size="12" font-weight="700">${s.ticker}</text>` : ""}</g>`;
    }).join("");
    document.getElementById("scatter-container").innerHTML = `<svg viewBox="0 0 ${w} ${h}" class="w-full h-auto min-w-[340px]"><rect x="${xM(50)}" y="${pad}" width="${pw / 2}" height="${ph / 2}" fill="var(--success)" fill-opacity="0.06"/>${grid}<text x="${w / 2}" y="${h - 6}" text-anchor="middle" fill="var(--foreground)" font-size="12" font-weight="600">${isAr() ? "أساسي" : "Fundamental"} →</text><text x="14" y="${h / 2}" text-anchor="middle" fill="var(--foreground)" font-size="12" font-weight="600" transform="rotate(-90 14 ${h / 2})">${isAr() ? "فني" : "Technical"} →</text>${dots}</svg>`;

    const bySec = {};
    eligible.forEach((s) => { (bySec[s.sectorKey] = bySec[s.sectorKey] || []).push(s); });
    const rows = Object.entries(bySec).map(([k, list]) => ({ k, n: list.length, avg: list.reduce((a, b) => a + b.totalScore, 0) / list.length, best: list.sort((a, b) => b.totalScore - a.totalScore)[0] })).sort((a, b) => b.avg - a.avg);
    document.getElementById("sector-chart-container").innerHTML = rows.map((r) => `<div class="space-y-1 text-xs"><div class="flex justify-between"><span><strong>${sectorLabel(r.k)}</strong> <span class="text-[var(--muted-foreground)]">(${r.n})</span></span><span class="font-mono">${r.avg.toFixed(1)} • <button data-act="detail" data-ticker="${r.best.ticker}" class="text-[var(--link)]">${r.best.ticker}</button></span></div><div class="h-2.5 rounded-full bg-[var(--content)] overflow-hidden"><div class="h-full" style="width:${C.clamp(r.avg, 0, 100)}%; background:${r.avg >= 62 ? "var(--success)" : r.avg >= 50 ? "var(--primary)" : "var(--warning)"}"></div></div></div>`).join("");
  }

  function renderPortfolio(allMap) {
    const tIso = todayIso();
    const enriched = journal.map((it) => {
      const live = allMap[it.ticker];
      return C.computePortfolioItem(it, live ? live.close : null, fees, tIso);
    });
    const openCnt = enriched.filter((x) => x.status === "open").length;
    const closed = enriched.filter((x) => x.status === "closed");
    const wins = closed.filter((x) => x.totalNet > 0).length;
    const totalUnreal = enriched.reduce((a, x) => a + x.unrealizedNet, 0);
    const totalReal = enriched.reduce((a, x) => a + x.realizedNet, 0);
    const totalDiv = enriched.reduce((a, x) => a + x.dividends, 0);
    const unsettled = enriched.reduce((a, x) => a + x.unsettledProceeds, 0);

    const k = (l, v, c = "var(--foreground)") => `<div class="bg-[var(--card)] border border-[var(--border)] rounded-xl p-2.5"><div class="text-xs text-[var(--muted-foreground)]">${l}</div><div class="font-mono font-bold text-sm sm:text-base mt-0.5" style="color:${c}">${v}</div></div>`;
    document.getElementById("journal-kpis").innerHTML =
      k(isAr() ? "مراكز مفتوحة" : "Open", openCnt) +
      k(isAr() ? "غير محقق" : "Unrealized", `${totalUnreal >= 0 ? "+" : ""}${fmtInt(totalUnreal)}`, totalUnreal >= 0 ? "var(--success)" : "var(--error)") +
      k(isAr() ? "محقق + توزيعات" : "Realized+Div", `${totalReal + totalDiv >= 0 ? "+" : ""}${fmtInt(totalReal + totalDiv)}`, totalReal + totalDiv >= 0 ? "var(--success)" : "var(--error)") +
      k(isAr() ? "تحت التسوية (T+2)" : "Unsettled T+2", fmtInt(unsettled), unsettled > 0 ? "var(--warning)" : "var(--muted-foreground)") +
      k(isAr() ? "نسبة النجاح" : "Win Rate", closed.length ? `${Math.round((wins / closed.length) * 100)}%` : "—", "var(--primary)");

    const wrap = document.getElementById("journal-table-wrap");
    if (enriched.length === 0) {
      wrap.innerHTML = `<div class="py-8 text-center text-xs text-[var(--muted-foreground)]">${isAr() ? "محفظتك فارغة — أضف أي سهم من التوب 5 أو الفاحص لتتابع المتوسط، البيع الجزئي، التوزيعات، والتسوية T+2." : "Empty portfolio — add any stock to track DCA, partial exits, dividends & T+2 settlement."}</div>`;
      return;
    }
    wrap.innerHTML = `<table class="w-full text-xs border-collapse">
      <thead class="border-b border-[var(--border)] text-[var(--muted-foreground)]"><tr>
        <th class="px-2 py-2 text-start">${isAr() ? "السهم" : "Stock"}</th>
        <th class="px-2 py-2 text-end">${isAr() ? "المتبقي" : "Qty"}</th>
        <th class="px-2 py-2 text-end">${isAr() ? "المتوسط" : "Avg"}</th>
        <th class="px-2 py-2 text-end">${isAr() ? "الحالي" : "Now"}</th>
        <th class="px-2 py-2 text-end">SL / TP1</th>
        <th class="px-2 py-2 text-end">${isAr() ? "الصافي الكلي" : "Net P&L"}</th>
        <th class="px-2 py-2 text-center">${isAr() ? "إدارة" : "Manage"}</th>
      </tr></thead>
      <tbody class="divide-y divide-[var(--border)]">
        ${enriched.map((j) => `<tr class="hover:bg-[var(--content)]">
          <td class="px-2 py-2 font-mono font-bold whitespace-nowrap">${j.ticker} <span class="text-xs font-normal px-1 rounded bg-[var(--content)] border border-[var(--border)]">${j.mode === "real" ? (isAr() ? "فعلي" : "Real") : (isAr() ? "ورقي" : "Paper")}</span></td>
          <td class="px-2 py-2 text-end font-mono">${fmtInt(j.remainShares)}</td>
          <td class="px-2 py-2 text-end font-mono">${fmt(j.avgEntry)}</td>
          <td class="px-2 py-2 text-end font-mono">${fmt(j.curPrice)}</td>
          <td class="px-2 py-2 text-end font-mono whitespace-nowrap">${fmt(j.sl)} / ${fmt(j.tp1)}</td>
          <td class="px-2 py-2 text-end font-mono font-bold whitespace-nowrap" style="color:${j.totalNet >= 0 ? "var(--success)" : "var(--error)"}">${j.totalNet >= 0 ? "+" : ""}${fmtInt(j.totalNet)} (${fmtSignedPct(j.pnlPct, 1)})</td>
          <td class="px-2 py-2 text-center whitespace-nowrap">
            <button data-jact="manage" data-id="${j.id}" class="px-2 py-1 rounded border border-[var(--border)] bg-[var(--content)] hover:border-[var(--primary)]">⚙️</button>
            <button data-jact="del" data-id="${j.id}" class="px-2 py-1 rounded border border-[var(--border)] text-[var(--error)]">✕</button>
          </td></tr>`).join("")}
      </tbody></table>`;
  }

  // Deep Dive Modal with REAL interactive TradingView Chart + Anti-collision Price Ladder
  function openDetailModal(s) {
    document.getElementById("detail-header").innerHTML = `<div class="flex flex-wrap items-center gap-2">
      <span class="font-bold text-lg font-mono">${s.ticker}</span>
      <span class="font-semibold text-sm">${stockName(s)}</span>
      ${s.shariah ? `<span class="px-2 py-0.5 rounded-full text-xs" style="color:var(--success); background:color-mix(in srgb, var(--success) 12%, transparent);">☪ EGX33</span>` : ""}
      <span class="px-2 py-0.5 rounded-full text-xs bg-[var(--content)] border border-[var(--border)]">${sectorLabel(s.sectorKey)}</span>
      <a href="https://www.tradingview.com/chart/?symbol=EGX:${s.ticker}" target="_blank" rel="noopener" class="text-xs text-[var(--link)] hover:underline">TV ↗</a>
      <a href="https://www.mubasher.info/markets/EGX/stocks/${s.ticker}" target="_blank" rel="noopener" class="text-xs text-[var(--link)] hover:underline">${isAr() ? "مباشر ↗" : "Mubasher ↗"}</a>
    </div>`;

    // Anti-collision SVG ladder
    const vals = [s.stopLoss, s.pivotS1, s.close, s.sma50, s.sma200, s.tp1, s.tp2].filter((v) => v && v > 0);
    const minL = Math.min(...vals) * 0.96, maxL = Math.max(...vals) * 1.04;
    const lw = 640, lh = 136;
    const rawMarkers = [
      { lbl: "SL", val: s.stopLoss, col: "var(--error)" },
      { lbl: "S1", val: s.pivotS1, col: "var(--muted-foreground)" },
      { lbl: "SMA50", val: s.sma50, col: "var(--chart-3)" },
      { lbl: "SMA200", val: s.sma200, col: "var(--chart-5)" },
      { lbl: isAr() ? "السعر" : "Price", val: s.close, col: "var(--primary)", pinned: true },
      { lbl: "TP1", val: s.tp1, col: "var(--success)" },
      { lbl: "TP2", val: s.tp2, col: "var(--success)" },
    ];
    const laid = C.layoutLadderMarkers(rawMarkers, minL, maxL, lw, 48, 92);

    const tvTheme = isDarkTheme() ? "dark" : "light";
    const tvSrc = `https://s.tradingview.com/widgetembed/?symbol=EGX:${s.ticker}&interval=D&theme=${tvTheme}&style=1&locale=${isAr() ? "ar_AE" : "en"}&hide_side_toolbar=1&allow_symbol_change=0&studies=MASimple%40tv-basicstudies&toolbar_bg=rgba(0,0,0,0)`;

    const feeB = s.buyFeeObj;
    document.getElementById("detail-body").innerHTML = `
      ${(s.anomalies || []).length ? `<div class="p-2.5 rounded-xl border text-xs" style="border-color:var(--warning); color:var(--warning); background:color-mix(in srgb, var(--warning) 10%, transparent);">⚠️ ${s.anomalies.map(a => a[state.lang]).join(" • ")}</div>` : ""}

      <div class="rounded-xl overflow-hidden border border-[var(--border)] bg-[var(--content)]">
        <iframe src="${tvSrc}" title="TradingView ${s.ticker}" class="w-full h-[300px] sm:h-[360px] border-0" loading="lazy" allowfullscreen></iframe>
      </div>

      <div class="p-3 rounded-xl bg-[var(--content)] border border-[var(--border)] space-y-1">
        <div class="text-xs font-semibold">${isAr() ? "خريطة المستويات السعرية (بدون تداخل)" : "Key Price Levels"}</div>
        <svg viewBox="0 0 ${lw} ${lh}" class="w-full h-auto">
          <line x1="48" y1="70" x2="${lw - 48}" y2="70" stroke="var(--border)" stroke-width="4" stroke-linecap="round"/>
          ${laid.map((m) => `
            <line x1="${m.x}" y1="${m.isCenter ? 60 : (m.labelY < 70 ? m.labelY + 4 : 70)}" x2="${m.x}" y2="${m.isCenter ? 80 : (m.labelY < 70 ? 70 : m.labelY - 12)}" stroke="${m.col}" stroke-width="${m.isCenter ? 2.5 : 1.5}" stroke-dasharray="${m.isCenter ? "" : "2 2"}"/>
            <circle cx="${m.x}" cy="70" r="${m.isCenter ? 5.5 : 3.5}" fill="${m.col}"/>
            <text x="${m.x}" y="${m.labelY}" text-anchor="middle" fill="${m.col}" font-size="12" font-weight="${m.isCenter ? 700 : 600}">${m.lbl} ${fmt(m.val, 1)}</text>
          `).join("")}
        </svg>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div class="border border-[var(--border)] rounded-xl p-3 space-y-1">
          <div class="font-bold text-[var(--chart-1)]">${isAr() ? "أساسي" : "Fundamental"} (${s.fAvailCount}/8)</div>
          ${kv("P/E", s.pe != null ? `${fmt(s.pe, 2)}x` : "—")}
          ${kv("P/B", s.pb != null ? `${fmt(s.pb, 2)}x` : "—")}
          ${kv("ROE vs T-Bill", s.roe != null ? `${fmt(s.roe, 1)}% (${s.roeExcess >= 0 ? "+" : ""}${fmt(s.roeExcess, 1)}%)` : "—")}
          ${kv("D/E", s.de != null ? fmt(s.de, 2) : "—")}
          ${kv(isAr() ? "هامش صافي" : "Net Margin", s.netMargin != null ? `${fmt(s.netMargin, 1)}%` : "—")}
          ${kv(isAr() ? "التوزيعات" : "Div Yield", s.divYield != null ? `${fmt(s.divYield, 2)}%` : "—")}
          ${kv(isAr() ? "نمو الأرباح" : "NI Growth", s.netIncomeGrowth != null ? fmtSignedPct(s.netIncomeGrowth, 1) : "—")}
        </div>
        <div class="border border-[var(--border)] rounded-xl p-3 space-y-1">
          <div class="font-bold text-[var(--chart-2)]">${isAr() ? "فني وقوة نسبية" : "Technical & RS"}</div>
          ${kv("RSI (14)", s.rsi != null ? fmt(s.rsi, 1) : "—")}
          ${kv("MACD / Signal", s.macd != null ? `${fmt(s.macd, 2)} / ${fmt(s.macdSignal, 2)}` : "—")}
          ${kv("RS 1M / 3M vs EGX30", `${fmtSignedPct(s.rs1M, 1)} / ${fmtSignedPct(s.rs3M, 1)}`)}
          ${kv("SMA20 / 50 / 200", `${fmt(s.sma20, 1)} / ${fmt(s.sma50, 1)} / ${fmt(s.sma200, 1)}`)}
          ${kv("ATR / ADX", `${fmt(s.atr, 2)} / ${fmt(s.adx, 1)}`)}
          ${kv("Pivot S1 / R1", `${fmt(s.pivotS1, 1)} / ${fmt(s.pivotR1, 1)}`)}
          ${kv("52W Range", `${fmt(s.low52, 1)} – ${fmt(s.high52, 1)}`)}
        </div>
      </div>

      <div class="border border-[var(--border)] rounded-xl p-3 text-xs grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono">
        <div><span class="text-[var(--muted-foreground)]">Thndr Fixed:</span> ${fmt(feeB.brokerFixed, 2)}</div>
        <div><span class="text-[var(--muted-foreground)]">Var:</span> ${fmt(feeB.brokerVar, 2)}</div>
        <div><span class="text-[var(--muted-foreground)]">EGX+MCDR:</span> ${fmt(feeB.egx + feeB.mcdr, 2)}</div>
        <div><span class="text-[var(--muted-foreground)]">FRA+Risk+Stamp:</span> ${fmt(feeB.fra + feeB.riskIns + feeB.stamp, 2)}</div>
      </div>
    `;
    document.getElementById("modal-detail").classList.remove("hidden");
  }
  const kv = (k, v) => `<div class="flex justify-between py-0.5 border-b border-[var(--border)] last:border-0"><span class="text-[var(--muted-foreground)]">${k}</span><span class="font-mono font-semibold" dir="ltr" style="unicode-bidi:isolate">${v}</span></div>`;

  // Portfolio Manage Modal (DCA / Partial Exit / Dividends / Mode toggle)
  let managingId = null;
  function openTradeModal(id) {
    const idx = journal.findIndex((x) => x.id === id);
    if (idx === -1) return;
    managingId = id;
    const item = journal[idx];
    const live = lastResult.all.find((x) => x.ticker === item.ticker);
    const calc = C.computePortfolioItem(item, live ? live.close : null, fees, todayIso());
    document.getElementById("trade-modal-title").textContent = `${isAr() ? "إدارة الصفقة:" : "Manage:"} ${item.ticker} (${fmtInt(calc.remainShares)} ${isAr() ? "سهم" : "sh"})`;
    document.getElementById("trade-modal-body").innerHTML = `
      <div class="p-2.5 rounded-lg bg-[var(--content)] border border-[var(--border)] grid grid-cols-2 gap-2 font-mono">
        <div>${isAr() ? "المتوسط:" : "Avg:"} <strong>${fmt(calc.avgEntry)}</strong></div>
        <div>${isAr() ? "الحالي:" : "Now:"} <strong>${fmt(calc.curPrice)}</strong></div>
        <div>${isAr() ? "الصافي:" : "Net:"} <strong style="color:${calc.totalNet >= 0 ? "var(--success)" : "var(--error)"}">${fmtInt(calc.totalNet)}</strong></div>
        <div>${isAr() ? "توزيعات:" : "Div:"} <strong>${fmtInt(calc.dividends)}</strong></div>
      </div>
      <div class="flex gap-2">
        <button id="tm-mode" class="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--content)]">${isAr() ? `النوع: ${item.mode === "real" ? "فعلي ✅" : "ورقي 📝"} (اضغط للتبديل)` : `Mode: ${item.mode || "paper"}`}</button>
      </div>
      <div class="border border-[var(--border)] rounded-xl p-2.5 space-y-2">
        <div class="font-semibold">${isAr() ? "➕ تعزيز شراء (DCA)" : "➕ Add Lot (DCA)"}</div>
        <div class="grid grid-cols-2 gap-2"><input id="tm-buy-qty" type="number" placeholder="${isAr() ? "الكمية" : "Qty"}" class="px-2 py-1 rounded border font-mono"/><input id="tm-buy-px" type="number" step="0.01" value="${Number(calc.curPrice || 0).toFixed(2)}" class="px-2 py-1 rounded border font-mono"/></div>
        <button id="tm-add-lot" class="w-full py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold">${isAr() ? "إضافة وحساب المتوسط" : "Add & Update Avg"}</button>
      </div>
      <div class="border border-[var(--border)] rounded-xl p-2.5 space-y-2">
        <div class="font-semibold">${isAr() ? "➖ بيع جزئي / إغلاق (T+2)" : "➖ Partial Exit / Close (T+2)"}</div>
        <div class="grid grid-cols-2 gap-2"><input id="tm-sell-qty" type="number" value="${Math.max(1, Math.floor(calc.remainShares / 2))}" class="px-2 py-1 rounded border font-mono"/><input id="tm-sell-px" type="number" step="0.01" value="${Number(calc.curPrice || 0).toFixed(2)}" class="px-2 py-1 rounded border font-mono"/></div>
        <label class="flex items-center gap-2"><input id="tm-be" type="checkbox" class="accent-[var(--primary)]"/><span>${isAr() ? "انقل الوقف لنقطة التعادل (Breakeven)" : "Move SL to Breakeven"}</span></label>
        <button id="tm-add-sell" class="w-full py-1.5 rounded-lg border border-[var(--success)] text-[var(--success)] font-semibold">${isAr() ? "تسجيل البيع" : "Record Sale"}</button>
      </div>
      <div class="border border-[var(--border)] rounded-xl p-2.5 space-y-2">
        <div class="font-semibold">${isAr() ? "💰 تسجيل توزيعات نقدية (ج.م)" : "💰 Add Dividend Cash (EGP)"}</div>
        <div class="flex gap-2"><input id="tm-div" type="number" step="1" placeholder="500" class="flex-1 px-2 py-1 rounded border font-mono"/><button id="tm-add-div" class="px-3 py-1 rounded-lg bg-[var(--content)] border border-[var(--border)] font-semibold">${isAr() ? "أضف" : "Add"}</button></div>
      </div>
    `;
    document.getElementById("modal-trade").classList.remove("hidden");

    document.getElementById("tm-mode").onclick = () => {
      item.mode = item.mode === "real" ? "paper" : "real";
      save(LS.journal, journal); openTradeModal(id); renderAll();
    };
    document.getElementById("tm-add-lot").onclick = () => {
      const q = parseInt(document.getElementById("tm-buy-qty").value, 10);
      const p = parseFloat(document.getElementById("tm-buy-px").value);
      if (!(q > 0) || !(p > 0)) return showToast(isAr() ? "❌ أدخل كمية وسعر أكبر من صفر" : "❌ Enter positive values");
      item.lots = item.lots || [{ shares: item.shares, price: item.entryPrice, date: item.date }];
      item.lots.push({ shares: q, price: p, date: todayIso(), ts: Date.now() });
      save(LS.journal, journal); renderAll(); openTradeModal(id);
      showToast(isAr() ? "تم تسجيل التعزيز وتحديث المتوسط" : "Added DCA lot");
    };
    document.getElementById("tm-add-sell").onclick = () => {
      const q = Math.min(calc.remainShares, parseInt(document.getElementById("tm-sell-qty").value, 10) || 0);
      const p = parseFloat(document.getElementById("tm-sell-px").value);
      if (!(q > 0) || !(p > 0)) return showToast(isAr() ? "❌ أدخل كمية وسعر أكبر من صفر" : "❌ Enter positive values");
      item.sells = item.sells || [];
      item.sells.push({ shares: q, price: p, date: todayIso(), ts: Date.now() });
      if (document.getElementById("tm-be").checked && p > calc.avgEntry * 1.004) item.sl = Number((calc.avgEntry * 1.004).toFixed(2));
      save(LS.journal, journal); renderAll(); openTradeModal(id);
      showToast(isAr() ? `تم تسجيل بيع ${q} سهم (T+2)` : `Sold ${q} shares`);
    };
    document.getElementById("tm-add-div").onclick = () => {
      const amt = parseFloat(document.getElementById("tm-div").value);
      if (!(amt > 0)) return showToast(isAr() ? "❌ أدخل مبلغ أكبر من صفر" : "❌ Enter a positive amount");
      item.dividends = Number(item.dividends || 0) + amt;
      save(LS.journal, journal); renderAll(); openTradeModal(id);
      showToast(isAr() ? "تم تسجيل التوزيعات النقدية" : "Dividend recorded");
    };
  }

  // Edit Fundamentals Modal
  let editingTicker = null;
  function openEditModal(s) {
    editingTicker = s.ticker;
    document.getElementById("edit-title").textContent = `${isAr() ? "تعديل الأساسي:" : "Edit:"} ${s.ticker}`;
    const labels = { pe: "P/E (x)", pb: "P/B (x)", roe: "ROE (%)", de: "D/E", netMargin: isAr() ? "هامش صافي %" : "Net Margin %", divYield: isAr() ? "توزيعات %" : "Div Yield %", netIncomeGrowth: isAr() ? "نمو الأرباح %" : "NI Growth %", revGrowth: isAr() ? "نمو الإيراد %" : "Rev Growth %" };
    document.getElementById("edit-fields").innerHTML = C.FUND_KEYS.map((k) => `<label class="flex flex-col gap-1"><span class="text-[var(--muted-foreground)]">${labels[k]}</span><input name="${k}" type="number" step="0.01" value="${s[k] ?? ""}" class="px-2 py-1.5 rounded-lg border font-mono"/></label>`).join("");
    document.getElementById("modal-edit").classList.remove("hidden");
  }

  // Fees Modal
  function openFeesModal() {
    document.getElementById("fee-trader").checked = !!fees.thndrTrader;
    document.getElementById("fee-t0").checked = !!fees.isT0;
    document.getElementById("fee-fixed").value = fees.fixedFee;
    document.getElementById("fee-var").value = fees.varFeePct;
    document.getElementById("fee-egx").value = fees.egxPct;
    document.getElementById("fee-mcdr").value = fees.mcdrPct;
    document.getElementById("fee-fra").value = fees.fraPct;
    document.getElementById("fee-risk").value = fees.riskInsPct;
    document.getElementById("fee-stamp-t1").value = fees.stampT1Pct;
    document.getElementById("fee-stamp-t0").value = fees.stampT0Pct;
    updateFeePreview();
    document.getElementById("modal-fees").classList.remove("hidden");
  }
  const readFees = () => ({
    thndrTrader: document.getElementById("fee-trader").checked,
    isT0: document.getElementById("fee-t0").checked,
    fixedFee: parseFloat(document.getElementById("fee-fixed").value) || 0,
    varFeePct: parseFloat(document.getElementById("fee-var").value) || 0,
    egxPct: parseFloat(document.getElementById("fee-egx").value) || 0,
    mcdrPct: parseFloat(document.getElementById("fee-mcdr").value) || 0,
    fraPct: parseFloat(document.getElementById("fee-fra").value) || 0,
    riskInsPct: parseFloat(document.getElementById("fee-risk").value) || 0,
    stampT1Pct: parseFloat(document.getElementById("fee-stamp-t1").value) || 0,
    stampT0Pct: parseFloat(document.getElementById("fee-stamp-t0").value) || 0,
  });
  function updateFeePreview() {
    const ex = C.calcThndrFee(5000, readFees());
    document.getElementById("fee-preview-box").innerHTML = isAr()
      ? `مثال شراء <strong>5,000 ج.م</strong>: الرسوم = <strong class="font-mono text-[var(--primary)]">${ex.total.toFixed(2)} ج.م</strong>`
      : `Example <strong>5,000 EGP</strong> buy: total fees = <strong class="font-mono text-[var(--primary)]">${ex.total.toFixed(2)} EGP</strong>`;
  }

  // Telegram Profile Builder
  function updateTelegramProfilePreview() {
    const el = document.getElementById("tg-profile-preview");
    const wlInp = document.getElementById("inp-tg-watchlist");
    if (!el) return;
    const wl = ((wlInp && wlInp.value) || localStorage.getItem(LS.watchlist) || "").split(",").map((x) => x.trim().toUpperCase()).filter(Boolean);
    const prof = {
      horizon: state.horizon,
      wFund: state.wFund,
      universe: state.universe,
      shariahOnly: state.shariahOnly,
      minLiqM: state.minLiqM,
      maxPerSector: state.onePerSector ? 1 : 0,
      tbillRate: state.tbillRate,
      watchlist: wl,
    };
    el.textContent = JSON.stringify(prof, null, 2);
  }

  // Direct Live Refresh (TradingView EGX + Live USD/EGP) + GitHub Pages fallback
  const TV_COLS = [
    "name","description","currency","close","open","high","low","change","volume","Value.Traded",
    "average_volume_10d_calc","average_volume_30d_calc","market_cap_basic","sector","industry",
    "price_earnings_ttm","price_book_fq","return_on_equity_fq","return_on_assets_fq",
    "debt_to_equity_fq","current_ratio_fq","net_margin_ttm","gross_margin_ttm",
    "dividends_yield_current","earnings_per_share_basic_ttm","net_income_yoy_growth_ttm",
    "total_revenue_yoy_growth_ttm","price_52_week_high","price_52_week_low",
    "Perf.W","Perf.1M","Perf.3M","Perf.YTD","RSI","MACD.macd","MACD.signal",
    "SMA20","SMA50","SMA200","BB.lower","BB.upper","ATR","ADX",
    "Pivot.M.Classic.Middle","Pivot.M.Classic.S1","Pivot.M.Classic.S2","Pivot.M.Classic.R1","Pivot.M.Classic.R2",
    "Recommend.All","Volatility.D"
  ];
  const rNum = (v, d = 4) => (v === null || v === undefined || typeof v === "boolean" || !Number.isFinite(Number(v))) ? null : Number(Number(v).toFixed(d));

  async function fetchLiveMarket() {
    const byTk = {};
    (snapshot.stocks || []).forEach((s) => { byTk[s.ticker] = s; });
    const tickers = ["EGX30", ...Object.keys(byTk)];
    const [eqRes, fxRes] = await Promise.all([
      fetch("https://scanner.tradingview.com/egypt/scan", {
        method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: JSON.stringify({ symbols: { tickers: tickers.map((t) => `EGX:${t}`), query: { types: [] } }, columns: TV_COLS }),
      }),
      fetch("https://scanner.tradingview.com/forex/scan", {
        method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: JSON.stringify({ symbols: { tickers: ["FX_IDC:USDEGP"], query: { types: [] } }, columns: ["close", "change", "Perf.1M", "Perf.YTD"] }),
      }).catch(() => null),
    ]);
    if (!eqRes.ok) throw new Error(`HTTP ${eqRes.status}`);
    const payload = C.sanitize(await eqRes.json());
    if (!payload.data || payload.data.length < 10) throw new Error("Incomplete response");

    let macro = snapshot.macro || { usdEgp: {}, tbill12mPct: C.DEFAULT_TBILL_PCT };
    if (fxRes && fxRes.ok) {
      const fxj = C.sanitize(await fxRes.json());
      if (fxj.data && fxj.data[0]) {
        const fd = fxj.data[0].d;
        macro = { ...macro, usdEgp: { pair: "USD/EGP", rate: rNum(fd[0], 2), change: rNum(fd[1], 2), perf1M: rNum(fd[2], 2), perfYTD: rNum(fd[3], 2) } };
      }
    }

    let benchmark = snapshot.benchmark;
    const stocks = [];
    for (const row of payload.data) {
      const sym = String(row.s || "").split(":").pop();
      const d = {}; TV_COLS.forEach((c, i) => { d[c] = row.d[i]; });
      const close = rNum(d.close, 3);
      if (!close || close <= 0) continue;
      if (sym === "EGX30") {
        const sma20 = rNum(d.SMA20, 2), sma50 = rNum(d.SMA50, 2), sma200 = rNum(d.SMA200, 2);
        const rsi = rNum(d.RSI, 2), macd = rNum(d["MACD.macd"], 2), macdSignal = rNum(d["MACD.signal"], 2);
        const reg = C.getRegimeInfo({ close, sma20, sma50, sma200, rsi, macd, macdSignal });
        benchmark = { symbol: "EGX30", close, change: rNum(d.change, 2), volume: rNum(d.volume, 0), sma20, sma50, sma200, rsi, macd, macdSignal, atr: rNum(d.ATR, 2), adx: rNum(d.ADX, 2), perf1M: rNum(d["Perf.1M"], 2), perf3M: rNum(d["Perf.3M"], 2), perfYTD: rNum(d["Perf.YTD"], 2), recommendAll: rNum(d["Recommend.All"], 3), regime: reg.regime, regimeScore: reg.score };
        continue;
      }
      const base = byTk[sym] || { ticker: sym, indices: [], shariah: false, fxExposure: "domestic" };
      const avgVol30 = d.average_volume_30d_calc || d.average_volume_10d_calc || base.avgVol30 || 0;
      stocks.push({
        ...base, ticker: sym, close,
        open: rNum(d.open, 3), high: rNum(d.high, 3), low: rNum(d.low, 3), change: rNum(d.change, 2),
        volume: rNum(d.volume, 0), valueTraded: rNum(d["Value.Traded"], 0),
        avgVol30: rNum(avgVol30, 0), avgVal30: avgVol30 ? Math.round(avgVol30 * close) : base.avgVal30,
        pe: rNum(d.price_earnings_ttm, 2), pb: rNum(d.price_book_fq, 2), roe: rNum(d.return_on_equity_fq, 2),
        de: rNum(d.debt_to_equity_fq, 2), netMargin: rNum(d.net_margin_ttm, 2), divYield: rNum(d.dividends_yield_current, 2),
        netIncomeGrowth: rNum(d.net_income_yoy_growth_ttm, 2), revGrowth: rNum(d.total_revenue_yoy_growth_ttm, 2),
        high52: rNum(d.price_52_week_high, 3), low52: rNum(d.price_52_week_low, 3),
        perfW: rNum(d["Perf.W"], 2), perf1M: rNum(d["Perf.1M"], 2), perf3M: rNum(d["Perf.3M"], 2), perfYTD: rNum(d["Perf.YTD"], 2),
        rsi: rNum(d.RSI, 2), macd: rNum(d["MACD.macd"], 4), macdSignal: rNum(d["MACD.signal"], 4),
        sma20: rNum(d.SMA20, 3), sma50: rNum(d.SMA50, 3), sma200: rNum(d.SMA200, 3),
        bbLower: rNum(d["BB.lower"], 3), bbUpper: rNum(d["BB.upper"], 3), atr: rNum(d.ATR, 3), adx: rNum(d.ADX, 2),
        pivotP: rNum(d["Pivot.M.Classic.Middle"], 3), pivotS1: rNum(d["Pivot.M.Classic.S1"], 3), pivotS2: rNum(d["Pivot.M.Classic.S2"], 3),
        pivotR1: rNum(d["Pivot.M.Classic.R1"], 3), pivotR2: rNum(d["Pivot.M.Classic.R2"], 3),
        tvRecAll: rNum(d["Recommend.All"], 3), volatilityD: rNum(d["Volatility.D"], 2),
      });
    }
    const b1m = benchmark?.perf1M, b3m = benchmark?.perf3M;
    stocks.forEach((s) => {
      s.rs1M = (s.perf1M != null && b1m != null) ? Number((s.perf1M - b1m).toFixed(2)) : null;
      s.rs3M = (s.perf3M != null && b3m != null) ? Number((s.perf3M - b3m).toFixed(2)) : null;
    });
    return { ...snapshot, generatedAt: formatCairoNow(), generatedAtIso: new Date().toISOString(), dateCairo: todayIso(), source: "TradingView Live (Direct)", count: stocks.length, macro, benchmark, stocks };
  }

  function shouldAutoFetchLive(snap) {
    if (!snap || !Array.isArray(snap.stocks) || snap.stocks.length < 10) return true;
    const tMs = snapTimeMs(snap);
    if (!tMs) return true;
    const ageMin = (Date.now() - tMs) / 60000;
    if (ageMin <= 60) return false;
    try {
      const cairoDate = new Date(new Date().toLocaleString("en-US", { timeZone: "Africa/Cairo" }));
      const dow = cairoDate.getDay(); // 0=Sun..4=Thu, 5=Fri, 6=Sat
      const hr = cairoDate.getHours();
      if (dow <= 4 && hr >= 10 && snap.dateCairo !== todayIso()) return true;
      if (dow <= 4 && hr >= 10 && hr <= 15) return true;
      if (dow <= 4 && ageMin > 60 * 24) return true;
    } catch {
      return ageMin > 60 * 12;
    }
    return false;
  }

  async function syncLiveData(manual = false) {
    const btn = document.getElementById("btn-sync-now");
    const icon = document.getElementById("sync-icon");
    const lbl = document.getElementById("sync-lbl");
    const statusEl = document.getElementById("remote-sync-status");
    if (manual && btn) {
      btn.disabled = true; btn.classList.add("opacity-70");
      icon.textContent = "⏳"; lbl.textContent = isAr() ? "جاري..." : "...";
    }
    const restore = () => {
      if (btn) { btn.disabled = false; btn.classList.remove("opacity-70"); }
      icon.textContent = "🔄"; lbl.textContent = isAr() ? "تحديث" : "Refresh";
    };

    const base = getRemoteBase();
    const bust = `?t=${Date.now()}`;
    const repP = base ? fetch(`${base}data/latest_report.json${bust}`, { cache: "no-store" }).then(r => r.ok ? r.json().then(C.sanitize) : null).catch(() => null) : Promise.resolve(null);
    const trkP = base ? fetch(`${base}data/track_record.json${bust}`, { cache: "no-store" }).then(r => r.ok ? r.json().then(C.sanitize) : null).catch(() => null) : Promise.resolve(null);

    let done = false;
    if (manual) {
      try {
        const [live, rep, trk] = await Promise.all([fetchLiveMarket(), repP, trkP]);
        snapshot = live; save(LS.customSnap, snapshot);
        if (rep && rep.top5) { dailyReport = rep; save(LS.report, rep); }
        if (trk && trk.sessionsRecorded) { trackRecord = trk; save(LS.track, trk); }
        renderAll();
        const egx = snapshot.benchmark ? `EGX30: ${fmt(snapshot.benchmark.close, 1)}` : "";
        if (statusEl) statusEl.textContent = `✅ ${snapshot.generatedAt} • ${egx}`;
        showToast(isAr() ? `✅ تحديث مباشر (${snapshot.count} سهم) • ${egx}` : `✅ Live (${snapshot.count}) • ${egx}`);
        done = true;
      } catch (e) {
        showToast(isAr() ? "تعذر الاتصال بـ TradingView — جاري تحميل آخر لقطة محفوظة" : "TradingView unavailable — loading saved snapshot");
      }
    }

    if (!done && base) {
      try {
        const [sr, rep, trk] = await Promise.all([fetch(`${base}data/latest.json${bust}`, { cache: "no-store" }), repP, trkP]);
        if (sr && sr.ok) {
          const fresh = C.sanitize(await sr.json());
          if (fresh && Array.isArray(fresh.stocks) && fresh.stocks.length > 0 && (manual || snapTimeMs(fresh) > snapTimeMs(snapshot))) {
            snapshot = fresh; save(LS.customSnap, snapshot);
          }
        }
        if (rep && rep.top5) { dailyReport = rep; save(LS.report, rep); }
        if (trk && trk.sessionsRecorded) { trackRecord = trk; save(LS.track, trk); }
        renderAll();
        if (statusEl) statusEl.textContent = `✅ ${snapshot.generatedAt}`;
      } catch {
        if (statusEl) statusEl.textContent = isAr() ? "وضع عدم الاتصال (النسخة المحفوظة)" : "Offline mode";
      }
    }

    // Auto-refresh directly from TradingView when GitHub Pages snapshot is stale on a trading day
    if (!manual && !done && shouldAutoFetchLive(snapshot)) {
      try {
        if (icon) icon.textContent = "⏳";
        const live = await fetchLiveMarket();
        snapshot = live; save(LS.customSnap, snapshot);
        renderAll();
        const egx = snapshot.benchmark ? `EGX30: ${fmt(snapshot.benchmark.close, 1)}` : "";
        if (statusEl) statusEl.textContent = `✅ ${isAr() ? "تحديث تلقائي مباشر" : "Auto-live"} • ${snapshot.generatedAt} • ${egx}`;
        showToast(isAr() ? `🔄 تم تحديث أسعار اليوم تلقائياً • ${egx}` : `🔄 Auto-synced live prices • ${egx}`);
      } catch {
        // Keep cached snapshot quietly if offline
      }
    }
    restore();
  }

  // Backup / Restore & CSV
  function exportBackup() {
    const bundle = { version: 2, exportedAt: new Date().toISOString(), state, fees, overrides, journal, tgWatchlist: localStorage.getItem(LS.watchlist) || "" };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `egx_analyzer_backup_${todayIso()}.json`;
    a.click(); URL.revokeObjectURL(a.href);
    showToast(isAr() ? "تم تحميل النسخة الاحتياطية بنجاح" : "Backup downloaded");
  }

  // CSV import: updates matching tickers only, never replaces the whole market list
  function importCSV(text) {
    const cells = (line) => [...line.matchAll(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g)].map((m) => C.sanitize(m[1].replace(/^"|"$/g, "").replace(/""/g, '"').trim()));
    const [head, ...lines] = text.split(/\r?\n/).filter((l) => l.trim()).map(cells);
    const tkIdx = head ? head.indexOf("ticker") : -1;
    if (tkIdx === -1) {
      document.getElementById("import-status").textContent = "❌ missing 'ticker' column";
      return;
    }
    const byTk = new Map((snapshot.stocks || []).map((s) => [s.ticker, s]));
    let n = 0;
    lines.forEach((row) => {
      const s = byTk.get(row[tkIdx]);
      if (!s) return;
      ["close", "pe", "pb", "roe", "de", "netMargin", "divYield", "rsi"].forEach((k) => {
        const idx = head.indexOf(k);
        if (idx === -1) return;
        const v = row[idx];
        if (v !== undefined && v !== "" && Number.isFinite(Number(v)) && (k !== "close" || Number(v) > 0)) s[k] = Number(v);
      });
      n++;
    });
    if (n) { save(LS.customSnap, snapshot); renderAll(); }
    document.getElementById("import-status").textContent = n ? `✅ ${n} stocks updated` : "❌ no matching tickers";
  }

  function exportCSV(rows) {
    const hdr = ["ticker","nameAr","nameEn","sector","shariah","fxExposure","close","change","avgVal30","pe","pb","roe","de","netMargin","divYield","rsi","rs1M","fundScore","techScore","totalScore","entryLow","entryHigh","stopLoss","tp1","tp2","shares","orderVal","buyFee"];
    const out = [hdr.join(",")];
    rows.forEach((s) => out.push(hdr.map((k) => {
      const v = k === "sector" ? sectorLabel(s.sectorKey) : s[k];
      if (v == null) return "";
      const str = typeof v === "number" ? (Number.isInteger(v) ? String(v) : v.toFixed(3)) : String(v).replace(/"/g, '""');
      return str.includes(",") || str.includes('"') ? `"${str}"` : str;
    }).join(",")));
    const blob = new Blob(["\uFEFF" + out.join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = `egx_analysis_${todayIso()}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }

  // Master Render
  let lastResult = { all: [], eligible: [], top5: [] };
  function renderAll() {
    applyLang();
    lastResult = computeAll();
    syncControls(lastResult.all);
    renderHeaderMeta();
    renderRegimeAndMacro();
    renderTop5(lastResult.all, lastResult.eligible, lastResult.top5);
    renderReportAndTrack();
    renderScreener(lastResult.all, lastResult.eligible);
    renderCharts(lastResult.eligible, lastResult.top5);
    const map = {}; lastResult.all.forEach((s) => { map[s.ticker] = s; });
    renderPortfolio(map);
    save(LS.state, state);
  }

  // Events
  document.getElementById("btn-lang").onclick = () => { state.lang = isAr() ? "en" : "ar"; renderAll(); };
  document.getElementById("btn-toggle-ctrl").onclick = () => {
    const p = document.getElementById("controls-panel");
    p.classList.toggle("hidden");
  };
  document.getElementById("btn-mob-fees").onclick = openFeesModal;
  document.getElementById("btn-open-fees").onclick = openFeesModal;
  document.getElementById("btn-export-csv").onclick = () => exportCSV(lastResult.eligible);
  document.getElementById("btn-print").onclick = () => window.print();
  document.getElementById("btn-sync-now").onclick = () => syncLiveData(true);
  document.getElementById("btn-reset-filters").onclick = () => { state = { ...DEFAULT_STATE, lang: state.lang, tab: state.tab }; renderAll(); };

  document.getElementById("inp-capital").oninput = (e) => { const v = parseFloat(e.target.value); if (v >= 100) { state.capital = v; renderAll(); } };
  document.getElementById("inp-risk").oninput = (e) => { state.riskPct = parseFloat(e.target.value); renderAll(); };
  document.getElementById("inp-maxpos").oninput = (e) => { state.maxPosPct = parseInt(e.target.value, 10); renderAll(); };
  document.getElementById("inp-w-fund").oninput = (e) => { state.wFund = parseInt(e.target.value, 10); renderAll(); };
  document.getElementById("inp-liq").oninput = (e) => { state.minLiqM = parseInt(e.target.value, 10); renderAll(); };
  document.getElementById("inp-tbill").oninput = (e) => { const v = parseFloat(e.target.value); if (!Number.isNaN(v)) { state.tbillRate = v; renderAll(); } };
  document.getElementById("sel-universe").onchange = (e) => { state.universe = e.target.value; renderAll(); };
  document.getElementById("sel-sector").onchange = (e) => { state.sector = e.target.value; renderAll(); };
  document.getElementById("sel-fx").onchange = (e) => { state.fx = e.target.value; renderAll(); };
  document.getElementById("chk-show-filtered").onchange = (e) => { state.showFiltered = e.target.checked; renderScreener(lastResult.all, lastResult.eligible); };
  document.getElementById("inp-search").oninput = (e) => { state.search = e.target.value; renderScreener(lastResult.all, lastResult.eligible); };

  document.querySelectorAll(".horizon-btn").forEach((b) => {
    b.onclick = () => { state.horizon = b.dataset.horizon; state.wFund = state.horizon === "short" ? 30 : state.horizon === "long" ? 75 : 50; renderAll(); };
  });
  ["tog-shariah:shariahOnly", "tog-mincov:minCov50", "tog-egponly:egpOnly", "tog-regime:applyRegime", "tog-one-per-sec:onePerSector"].forEach((pair) => {
    const [id, key] = pair.split(":");
    document.getElementById(id).onclick = () => { state[key] = !state[key]; renderAll(); };
  });
  document.querySelectorAll(".tab-btn, .btab-btn").forEach((b) => {
    b.onclick = () => { state.tab = b.dataset.tab; renderAll(); window.scrollTo({ top: 0, behavior: "smooth" }); };
  });

  document.body.addEventListener("click", (e) => {
    const th = e.target.closest("th[data-sort]");
    if (th) {
      const col = th.dataset.sort;
      state.sortDir = state.sortCol === col ? (state.sortDir === "asc" ? "desc" : "asc") : (col === "ticker" || col === "nameAr" ? "asc" : "desc");
      state.sortCol = col; renderScreener(lastResult.all, lastResult.eligible); save(LS.state, state); return;
    }
    const act = e.target.closest("[data-act]");
    if (act) {
      const s = lastResult.all.find((x) => x.ticker === act.dataset.ticker);
      if (!s) return;
      if (act.dataset.act === "detail") openDetailModal(s);
      else if (act.dataset.act === "edit") { document.getElementById("modal-detail").classList.add("hidden"); openEditModal(s); }
      else if (act.dataset.act === "paper") {
        if (s.shares <= 0) { showToast(isAr() ? "الكمية صفر — عدّل رأس المال" : "Qty is 0"); return; }
        journal.unshift({ id: Date.now() + "-" + s.ticker, ticker: s.ticker, date: todayIso(), mode: "paper", shares: s.shares, entryPrice: Number(s.entryMid.toFixed(2)), lots: [{ shares: s.shares, price: Number(s.entryMid.toFixed(2)), date: todayIso() }], sells: [], dividends: 0, sl: Number(s.stopLoss.toFixed(2)), tp1: Number(s.tp1.toFixed(2)), tp2: Number(s.tp2.toFixed(2)) });
        save(LS.journal, journal); renderAll();
        showToast(isAr() ? `أُضيف ${s.ticker} لمحفظتك` : `Added ${s.ticker}`);
      }
      return;
    }
    const ja = e.target.closest("[data-jact]");
    if (ja) {
      if (ja.dataset.jact === "manage") openTradeModal(ja.dataset.id);
      else if (ja.dataset.jact === "del" && confirm(isAr() ? "حذف الصفقة نهائياً؟" : "Delete this trade?")) { journal = journal.filter((x) => x.id !== ja.dataset.id); save(LS.journal, journal); renderAll(); }
    }
  });

  // Modals close
  ["detail", "trade", "edit", "fees"].forEach((name) => {
    const close = () => document.getElementById(`modal-${name}`).classList.add("hidden");
    const btn = document.getElementById(`btn-close-${name}`);
    if (btn) btn.onclick = close;
    document.getElementById(`modal-${name}`).onclick = (e) => { if (e.target.id === `modal-${name}`) close(); };
  });
  document.getElementById("btn-cancel-edit").onclick = () => document.getElementById("modal-edit").classList.add("hidden");

  document.getElementById("edit-form").onsubmit = (e) => {
    e.preventDefault();
    if (!editingTicker) return;
    const fd = new FormData(e.target), ov = {};
    C.FUND_KEYS.forEach((k) => { const v = fd.get(k); if (v !== null && String(v).trim() !== "") { const n = parseFloat(v); if (!Number.isNaN(n)) ov[k] = n; } });
    if (Object.keys(ov).length) overrides[editingTicker] = ov; else delete overrides[editingTicker];
    save(LS.overrides, overrides);
    document.getElementById("modal-edit").classList.add("hidden"); renderAll();
  };
  document.getElementById("btn-clear-stock-override").onclick = () => { if (editingTicker) { delete overrides[editingTicker]; save(LS.overrides, overrides); document.getElementById("modal-edit").classList.add("hidden"); renderAll(); } };

  ["fee-trader","fee-t0","fee-fixed","fee-var","fee-egx","fee-mcdr","fee-fra","fee-risk","fee-stamp-t1","fee-stamp-t0"].forEach((id) => { document.getElementById(id).oninput = updateFeePreview; });
  document.getElementById("btn-reset-fees").onclick = () => { fees = { ...C.DEFAULT_FEES }; save(LS.fees, fees); openFeesModal(); renderAll(); };
  document.getElementById("btn-save-fees").onclick = () => { fees = readFees(); save(LS.fees, fees); document.getElementById("modal-fees").classList.add("hidden"); renderAll(); };

  document.getElementById("btn-add-top5-journal").onclick = () => {
    lastResult.top5.forEach((s) => {
      if (s.shares > 0 && !journal.some((j) => j.ticker === s.ticker && (!j.sells || j.sells.reduce((a, x) => a + x.shares, 0) < (j.lots ? j.lots.reduce((a, x) => a + x.shares, 0) : j.shares)))) {
        journal.unshift({ id: Date.now() + "-" + s.ticker + Math.random().toString(36).slice(2, 5), ticker: s.ticker, date: todayIso(), mode: "paper", shares: s.shares, entryPrice: Number(s.entryMid.toFixed(2)), lots: [{ shares: s.shares, price: Number(s.entryMid.toFixed(2)), date: todayIso() }], sells: [], dividends: 0, sl: Number(s.stopLoss.toFixed(2)), tp1: Number(s.tp1.toFixed(2)), tp2: Number(s.tp2.toFixed(2)) });
      }
    });
    save(LS.journal, journal); renderAll();
  };
  document.getElementById("btn-clear-journal").onclick = () => { if (!confirm(isAr() ? "مسح كل الصفقات؟ لا يمكن التراجع." : "Clear all trades?")) return; journal = []; save(LS.journal, journal); renderAll(); };

  // Backup / Restore / Template / Telegram Profile
  document.getElementById("btn-export-backup").onclick = exportBackup;
  document.getElementById("inp-restore-backup").onchange = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const b = safeParse(String(r.result || ""));
        if (b.state) { state = { ...DEFAULT_STATE, ...b.state }; save(LS.state, state); }
        if (b.fees) { fees = { ...C.DEFAULT_FEES, ...b.fees }; save(LS.fees, fees); }
        if (b.overrides) { overrides = b.overrides; save(LS.overrides, overrides); }
        if (Array.isArray(b.journal)) { journal = b.journal; save(LS.journal, journal); }
        if (typeof b.tgWatchlist === "string") localStorage.setItem(LS.watchlist, b.tgWatchlist);
        renderAll(); showToast(isAr() ? "✅ تم استرجاع النسخة الاحتياطية بالكامل" : "✅ Backup restored");
      } catch (err) { showToast(`❌ ${err.message}`); }
    };
    r.readAsText(f, "utf-8");
  };
  document.getElementById("btn-reset-overrides").onclick = () => { overrides = {}; save(LS.overrides, overrides); renderAll(); };
  document.getElementById("btn-download-template").onclick = () => exportCSV(lastResult.all.slice(0, 5));
  document.getElementById("inp-import-file").onchange = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const text = String(r.result || "").replace(/^\uFEFF/, "");
        if (!text.trim().startsWith("{")) return importCSV(text);
        const p = safeParse(text);
        if (p && Array.isArray(p.stocks)) { snapshot = p; save(LS.customSnap, p); renderAll(); document.getElementById("import-status").textContent = `✅ ${p.stocks.length} stocks`; }
      } catch (err) { document.getElementById("import-status").textContent = `❌ ${err.message}`; }
    };
    r.readAsText(f, "utf-8");
  };

  document.getElementById("inp-remote-base").value = localStorage.getItem(LS.remote) || window.EGX_DEFAULT_REMOTE_BASE || "";
  document.getElementById("btn-save-remote").onclick = () => { localStorage.setItem(LS.remote, document.getElementById("inp-remote-base").value.trim()); syncLiveData(true); };

  const wlInp = document.getElementById("inp-tg-watchlist");
  wlInp.value = localStorage.getItem(LS.watchlist) || "";
  wlInp.oninput = () => { localStorage.setItem(LS.watchlist, wlInp.value); updateTelegramProfilePreview(); };
  document.getElementById("btn-copy-tg-profile").onclick = () => {
    navigator.clipboard?.writeText(document.getElementById("tg-profile-preview").textContent);
    showToast(isAr() ? "تم نسخ JSON — ضعه في config/telegram_profile.json على GitHub" : "Copied telegram_profile.json");
  };

  // PWA Install & Service Worker
  let deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredPrompt = e; document.getElementById("btn-install-app").classList.remove("hidden"); });
  document.getElementById("btn-install-app").onclick = async () => {
    if (deferredPrompt) { deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; }
    else showToast(isAr() ? "من القائمة اضغط Add to Home Screen" : "Use Add to Home Screen");
  };
  if ("serviceWorker" in navigator && (location.protocol === "http:" || location.protocol === "https:")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
  window.addEventListener("themechange", renderAll);

  renderAll();
  syncLiveData(false);
})();
