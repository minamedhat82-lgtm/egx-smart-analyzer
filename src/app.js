/* EGX Phoenix Screener — UI Controller (v3)
 * Exact phoenixscreener.com visual experience adapted for EGX30 + EGX70 in Arabic RTL.
 * Keeps 100% of EGXCore scoring, Thndr fees, DCA/T+2 portfolio, TradingView live sync & auto-refresh.
 */
(function () {
  const C = window.EGXCore;
  const LS = {
    state: "egx_v1_state",
    fees: "egx_v1_fees",
    overrides: "egx_v1_overrides",
    journal: "egx_v1_journal",
    customSnap: "egx_v1_custom_snap",
    report: "egx_v1_report",
    track: "egx_v1_track",
    news: "egx_v1_news",
    remote: "egx_v1_remote_base",
    watchlist: "egx_v1_tg_watchlist",
    cashflows: "egx_v1_cashflows",
    alerts: "egx_v1_custom_alerts",
    workerUrl: "egx_v1_worker_url",
    workerToken: "egx_v1_worker_token",
    workerSyncMeta: "egx_v1_worker_sync_meta",
  };
  try {
    if (localStorage.getItem("undefined") !== null) localStorage.removeItem("undefined");
  } catch {}

  const DEFAULT_STATE = {
    lang: "ar",
    tab: "journal",
    journalView: "real",
    showTab: "top5",
    flowPaused: false,
    hmFilter: "ALL",
    hmBySector: true,
    hmSearch: "",
    scrPreset: "ALL",
    chartSym: "EGX30",
    chartTf: "D",
    capital: 100000,
    riskPct: 1.5,
    maxOpenRiskPct: 6,
    maxPosPct: 25,
    horizon: "medium",
    wFund: 50,
    minLiqM: 10,
    tbillRate: C.DEFAULT_TBILL_PCT,
    universe: "ALL",
    sector: "ALL",
    fx: "ALL",
    shariahOnly: false,
    minCov50: true,
    egpOnly: true,
    applyRegime: true,
    pauseInBear: true,
    onePerSector: false,
    showOnlyEligible: true,
    trendFollowingMode: false,
    search: "",
    sortKey: "totalScore",
    sortDir: "desc",
  };

  const I18N = {
    ar: {
      brandName: "فينيكس البورصة", navHome: "نبض السوق", navTop5: "فرز الأسهم", navHeatmap: "الخريطة",
      navScreener: "الفاحص", navCharts: "الشارتات", navReport: "التقرير", navJournal: "صفقاتي ومخاطرتي", navData: "الأدوات",
      btnFees: "رسوم Thndr", btnSync: "تحديث", btnIBought: "اشتريت", pauseMotion: "إيقاف الحركة", resumeMotion: "تشغيل الحركة",
      openHeatmap: "الخريطة الحرارية", openCharts: "افتح الشارتات", openScreener: "افتح الفاحص ←", allReports: "التقرير الكامل ←",
      settingsLink: "الإعدادات والنسخ الاحتياطي ←", quickTools: "أدوات سريعة",
      dataNote: "أسعار مسجّلة من ماسح TradingView لأسهم EGX30 + EGX70 (قد تكون متأخرة — ليست بثاً لحظياً بالثانية). ربحية قواعد الفرز لم تثبت تاريخياً.",
      flowHint: "تقدير السيولة الداخلة/الخارجة بناءً على قيمة التداول × اتجاه الحركة اليومية",
      darkCtaTitle: "إدارة صفقاتك ومخاطرتك. <span>ابدأ بخطة واضحة.</span>",
      darkCtaSub: "سجّل صفقاتك، احسب أقصى خسارة لو كل الوقف اتضرب بالرسوم، وراجع أخطاءك المتكررة.",
      ft0T: "فاحص الأسهم", ft0D: "تقييم أساسي وفني + بحث عربي ذكي وفلاتر جاهزة لكل أسهم المؤشرين.",
      ft1T: "الخريطة الحرارية", ft1D: "السوق المصري كله في شاشة واحدة مع تجميع حسب القطاع وحجم السيولة.",
      ft2T: "فرز الأسهم", ft2D: "عرض الأسهم المستوفية لشروط الفرز فقط — ربحيتها لم تثبت تاريخياً.",
      ft3T: "صفقاتي ومخاطرتي", ft3D: "زر اشتريت، بيع جزئي، مخاطرة مفتوحة بالرسوم، وتحليل أخطاء الأداء.",
      ft4T: "التقرير والأبحاث", ft4D: "تقرير ما بعد الجلسة + نتائج البحث الكمي 2013–2026 بشفافية كاملة.",
      ft5T: "الشارتات", ft5D: "رسوم TradingView لكل سهم مصري بالمتوسطات والمؤشرات.",
      showTitle: "شاهد ما بداخل المنصة", showSub: "معاينة تفاعلية بأرقام آخر جلسة مسجّلة — اختر أي أداة للتجربة.",
      topScreensT: "أشهر فلاتر السوق", latestInsT: "أحدث إشارات التقرير", allToolsT: "كل أدوات البورصة المصرية في مكان واحد",
      top5PageTitle: "فرز الأسهم (EGX30 + EGX70)",
      top5PageSub: "ملاحظة مهمة: ظهور سهم هنا يعني «مستوفي شروط الفرز» فقط — وليس توصية شراء، وربحية القواعد لم تثبت تاريخياً.",
      controlsTitle: "إعدادات رأس المال والمخاطرة والفلترة", resetFilters: "إعادة الافتراضي",
      lblCapital: "رأس المال (ج.م)", lblRisk: "المخاطرة/صفقة", lblMaxPos: "حد أقصى/سهم", lblHorizon: "الأفق الزمني",
      hShort: "قصير", hMed: "متوسط", hLong: "طويل", lblUniverse: "نطاق الأسهم", lblSector: "القطاع",
      lblFx: "التعرض الدولاري", lblLiq: "أدنى سيولة", lblTbill: "عائد الأذون (%)",
      fShariah: "شرعي فقط (EGX33)", fMinCov: "تغطية أساسية ≥ 50%", fEgpOnly: "بالجنيه فقط", fRegime: "تعديل مخاطرة السوق", fPauseBear: "إيقاف الشراء بالسوق الهابط", onePerSec: "سهم/قطاع فقط",
      hmTitle: "الخريطة الحرارية للبورصة المصرية (EGX)", hmSub: "كل أسهم EGX30 + EGX70 ملونة حسب آخر حركة مسجّلة — اضغط على أي سهم لعرض الشارت وخطة المستوى.",
      scrTitle: "فاحص كل الأسهم المصرية", scrSub: "ابحث بالعربي أو الإنجليزي (ايديتا / EFID / المصرية) ورتّب حسب أي عمود أو اختر فلتر جاهز.",
      showOnlyEligible: "المؤهلة فقط", chTitle: "الشارتات", chSub: "شموع TradingView لكل أسهم EGX30 + EGX70 (قد تكون الأسعار متأخرة).",
      scatterT: "مصفوفة الأساسي مقابل الفني", sectorBarT: "متوسط التقييم حسب القطاع",
      repTitle: "التقرير اليومي ونتائج الاختبار التاريخي", repSub: "ملخص التغييرات بعد كل جلسة وتقييم الأداء مع كامل قيود البيانات.",
      jTitle: "صفقاتي ومخاطرتي", jSub: "تسجيل صفقاتك الفعلية والورقية، حساب المخاطرة المفتوحة بالرسوم لو كل الوقف اتضرب، تحليل أدائك، وتسوية T+2 بأيام تداول حقيقية.",
      addTop5: "اشتريت", clearJournal: "مسح الكل",
      dataTitle: "البيانات والنسخ الاحتياطي وتليجرام", dataSub: "إدارة مصدر الأسعار المسجّلة، النسخ الاحتياطي المحلي لمحفظتك، استيراد CSV/JSON، وإعداد تقرير تليجرام اليومي.",
    },
    en: {
      brandName: "EGX Phoenix", navHome: "Pulse", navTop5: "Screen", navHeatmap: "Heatmap",
      navScreener: "Screener", navCharts: "Charts", navReport: "Report", navJournal: "My Trades & Risk", navData: "Tools",
      btnFees: "Thndr Fees", btnSync: "Refresh", btnIBought: "I Bought", pauseMotion: "Pause motion", resumeMotion: "Resume motion",
      openHeatmap: "Heatmap", openCharts: "Open charts", openScreener: "Open screener →", allReports: "Full report →",
      settingsLink: "Settings & backup →", quickTools: "Quick Tools",
      dataNote: "Recorded quotes from TradingView Scanner (may be delayed, not tick-by-tick real-time). Screen-gate profitability is unproven.",
      flowHint: "Estimated session inflow/outflow derived from turnover value × daily price direction",
      darkCtaTitle: "Manage trades & risk. <span>Trade with a clear plan.</span>",
      darkCtaSub: "Log trades, track total open stop-loss risk incl. fees, and review recurring mistakes.",
      ft0T: "Stock Screener", ft0D: "Fundamental & technical scoring with smart Arabic/English search & presets.",
      ft1T: "Market Heatmap", ft1D: "Entire EGX market in one glance, grouped by sector.",
      ft2T: "Screen Gates", ft2D: "Stocks passing screen gates only — profitability unproven.",
      ft3T: "My Trades & Risk", ft3D: "I Bought button, partial exits, fee-aware open risk & performance analytics.",
      ft4T: "Report & Research", ft4D: "Post-session brief and 2013–2026 quant research audit.",
      ft5T: "Charts", ft5D: "TradingView charts with moving averages & indicators.",
      showTitle: "See what is inside", showSub: "Interactive preview using the last recorded session — click any tab.",
      topScreensT: "Top EGX screens", latestInsT: "Latest report signals", allToolsT: "All EGX tools in one place",
      top5PageTitle: "EGX Stock Screen",
      top5PageSub: "Important: passing screen gates is NOT a buy recommendation; profitability is unproven historically.",
      controlsTitle: "Capital, Risk & Filter Settings", resetFilters: "Reset defaults",
      lblCapital: "Capital (EGP)", lblRisk: "Risk / trade", lblMaxPos: "Max / stock", lblHorizon: "Horizon",
      hShort: "Short", hMed: "Medium", hLong: "Long", lblUniverse: "Universe", lblSector: "Sector",
      lblFx: "FX Exposure", lblLiq: "Min Liquidity", lblTbill: "T-Bill Yield (%)",
      fShariah: "Shariah Only (EGX33)", fMinCov: "Fund Cov ≥ 50%", fEgpOnly: "EGP Only", fRegime: "Regime Risk Scaling", fPauseBear: "Pause Buys in Bear Market", onePerSec: "1 / Sector Only",
      hmTitle: "EGX Market Heatmap", hmSub: "All EGX30 + EGX70 stocks colored by last recorded move — click any tile for chart & levels.",
      scrTitle: "Full EGX Stock Screener", scrSub: "Search in Arabic or English and sort any column or apply quick preset screens.",
      showOnlyEligible: "Eligible only", chTitle: "EGX Charts", chSub: "Interactive TradingView candles (may be delayed).",
      scatterT: "Fundamental vs Technical Matrix", sectorBarT: "Average Score by Sector",
      repTitle: "Daily Report & Quant Research", repSub: "Post-session diff and honest historical backtest findings.",
      jTitle: "My Trades & Risk", jSub: "Real & paper trades, fee-aware open stop risk, performance analytics & T+2 settlement.",
      addTop5: "I Bought", clearJournal: "Clear all",
      dataTitle: "Data, Backup & Telegram", dataSub: "Recorded price source, local JSON backup/restore, CSV/JSON import & Telegram profile.",
    },
  };

  const AV_PALETTE = [
    ["#e8f1fe", "#1d62c6"], ["#fff1e6", "#c2410c"], ["#f2edfe", "#6d3bd6"],
    ["#e5f8f0", "#047857"], ["#fdecf4", "#be185d"], ["#e3f7fb", "#0e7490"],
  ];

  // Safe JSON helpers
  const safeParse = (t) => C.sanitize(JSON.parse(t));
  const load = (k, fb) => {
    try { const r = localStorage.getItem(k); return r ? { ...fb, ...safeParse(r) } : fb; } catch { return fb; }
  };
  const loadRaw = (k, fb) => {
    try { const r = localStorage.getItem(k); return r ? safeParse(r) : fb; } catch { return fb; }
  };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  const snapTimeMs = (obj) => {
    if (!obj) return 0;
    const iso = Date.parse(obj.generatedAtIso || "");
    if (Number.isFinite(iso)) return iso;
    const m = String(obj.generatedAt || "").match(/(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
    if (m) {
      const p = Date.parse(`${m[1]}T${m[2]}:00+02:00`);
      if (Number.isFinite(p)) return p;
    }
    return 0;
  };

  function readEmbedded(id, fb) {
    try {
      const el = document.getElementById(id);
      return el && el.textContent.trim() ? safeParse(el.textContent) : fb;
    } catch { return fb; }
  }

  let state = load(LS.state, DEFAULT_STATE);
  if (!["home","top5","heatmap","screener","charts","report","journal","data"].includes(state.tab)) state.tab = "home";
  if (!["real","paper","all"].includes(state.journalView)) state.journalView = "real";
  let fees = load(LS.fees, C.DEFAULT_FEES);
  let overrides = loadRaw(LS.overrides, {});
  let journal = loadRaw(LS.journal, []);
  if (!Array.isArray(journal)) journal = [];
  let cashflows = loadRaw(LS.cashflows, []);
  if (!Array.isArray(cashflows)) cashflows = [];
  let customAlerts = loadRaw(LS.alerts, []);
  if (!Array.isArray(customAlerts)) customAlerts = [];
  let benchDaily = null;
  let benchLoadTried = false;
  let ohlcRecent = null;
  let ohlcLoadTried = false;
  let ohlcLoadingPromise = null;

  function fetchJsonRel(relPath) {
    const remote = (localStorage.getItem(LS.remote) || window.EGX_DEFAULT_REMOTE_BASE || "").trim().replace(/\/+$/, "");
    const primary = `./${relPath}?t=${Date.now()}`;
    return fetch(primary, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("local miss"))))
      .catch(() => (remote ? fetch(`${remote}/${relPath}?t=${Date.now()}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null));
  }

  function ensureBenchData(rerender = true) {
    if (benchDaily || benchLoadTried) return;
    benchLoadTried = true;
    fetchJsonRel("data/egx30_daily.json").then((d) => {
      if (d && Array.isArray(d.points) && d.points.length) {
        benchDaily = d;
        if (rerender && state.tab === "journal") renderPortfolio();
      }
    });
  }

  function ensureOhlcData(onDone) {
    if (ohlcRecent && ohlcRecent.series) { onDone?.(ohlcRecent); return; }
    if (ohlcLoadingPromise) { ohlcLoadingPromise.then((d) => onDone?.(d)); return; }
    if (ohlcLoadTried) { onDone?.(null); return; }
    ohlcLoadTried = true;
    ohlcLoadingPromise = fetchJsonRel("data/ohlc_recent.json").then((d) => {
      if (d && d.series) ohlcRecent = d;
      ohlcLoadingPromise = null;
      onDone?.(ohlcRecent);
      return ohlcRecent;
    });
  }

  let snapshot = readEmbedded("egx-snapshot-data", { stocks: [], benchmark: null });
  try {
    const custom = loadRaw(LS.customSnap, null);
    if (custom && Array.isArray(custom.stocks) && custom.stocks.length > 0 && snapTimeMs(custom) >= snapTimeMs(snapshot)) {
      snapshot = custom;
    }
  } catch {}
  let dailyReport = readEmbedded("egx-report-data", {});
  const savedRep = loadRaw(LS.report, null);
  if (savedRep && savedRep.top5 && snapTimeMs(savedRep) >= snapTimeMs(dailyReport)) dailyReport = savedRep;

  let trackRecord = readEmbedded("egx-track-data", { sessionsRecorded: 0, cohorts: [], summary: {} });
  const savedTrk = loadRaw(LS.track, null);
  if (savedTrk && (savedTrk.sessionsRecorded || 0) >= (trackRecord.sessionsRecorded || 0)) trackRecord = savedTrk;

  let newsData = readEmbedded("egx-news-data", { items: [] });
  const savedNews = loadRaw(LS.news, null);
  if (savedNews && Array.isArray(savedNews.items) && savedNews.items.length > 0 && String(savedNews.generatedAt || "") >= String(newsData.generatedAt || "")) newsData = savedNews;
  let backtestData = readEmbedded("egx-backtest-data", { profiles: [], highCorrPairs: {} });
  const embeddedHolidays = readEmbedded("egx-holidays-data", null);
  if (embeddedHolidays && embeddedHolidays.holidays) C.setHolidayCalendar(embeddedHolidays);
  fetchJsonRel("data/egx_holidays.json").then((cal) => {
    if (cal && cal.holidays && C.setHolidayCalendar(cal) && state.tab === "journal") renderPortfolio();
  });
  let trendData = readEmbedded("egx-trend-data", null);
  if (!trendData || !trendData.stocks || typeof trendData.stocks !== "object") trendData = null;

  // Auto-sync state for Private Cloudflare Worker (Option A — Fix #1)
  let workerSyncMeta = loadRaw(LS.workerSyncMeta, { lastSyncedAt: null, lastSyncedHash: null, lastError: null, pendingSince: null });
  let workerSyncInFlight = false;
  let workerResyncQueued = false;
  let workerDebounceTimer = null;
  let workerRetryTimer = null;
  let workerRetryAttempt = 0;

  function getWorkerConfig() {
    const url = (localStorage.getItem(LS.workerUrl) || "").trim().replace(/\/+$/, "");
    const token = (localStorage.getItem(LS.workerToken) || "").trim();
    return { url, token, configured: Boolean(url && token) };
  }

  function buildWorkerPayload() {
    const tIso = todayIso();
    const map = (lastResult && lastResult.allMap) || {};
    const openPos = journal
      .filter((it) => (it.mode || "real") === "real")
      .map((it) => ({ it, c: C.computePortfolioItem(it, map[it.ticker]?.close ?? null, fees, tIso) }))
      .filter((x) => x.c.status === "open")
      .map(({ it, c }) => ({
        id: it.id,
        ticker: it.ticker,
        mode: it.mode,
        date: it.date || tIso,
        openedAt: it.openedAt || it.date || tIso,
        levelsUpdatedAt: it.levelsUpdatedAt || it.openedAt || it.date || tIso,
        avgEntry: Number(c.avgEntry.toFixed(3)),
        remainShares: c.remainShares,
        sl: it.sl || null,
        tp1: it.tp1 || null,
        tp2: it.tp2 || null,
      }));
    return {
      alerts: customAlerts.map((a) => ({
        id: a.id,
        ticker: a.ticker,
        type: a.type,
        threshold: Number(a.threshold),
        createdAt: a.createdAt || tIso,
      })),
      positions: openPos,
      maxOpenRiskPct: Number(state.maxOpenRiskPct ?? 6),
      capital: Number(state.capital ?? 100000),
    };
  }

  function hashWorkerPayload(payload) {
    return JSON.stringify(payload);
  }

  function fmtCairoShort(iso) {
    if (!iso) return isAr() ? "غير متاح" : "N/A";
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Africa/Cairo",
        year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hour12: false,
      }).format(new Date(iso)).replace(",", "");
    } catch { return String(iso).slice(0, 16); }
  }

  function renderSyncBanner() {
    const tIso = todayIso();
    const calSt = C.getHolidayCalendarStatus(tIso);
    const bar = document.getElementById("journal-sync-bar");
    const wStEl = document.getElementById("worker-sync-status");
    const cfg = getWorkerConfig();
    const parts = [];

    if (calSt.expired) {
      parts.push(`<div class="alert-item dn">🚨 <strong>${isAr() ? "انتهت قائمة إجازات البورصة!" : "EGX holiday calendar expired!"}</strong> ${isAr() ? `آخر تاريخ: ${calSt.validThrough} — حدّث data/egx_holidays.json حتى لا تُرسل تنبيهات في أيام الإجازات.` : `Ended ${calSt.validThrough}. Update data/egx_holidays.json.`}</div>`);
    } else if (calSt.expiringSoon) {
      parts.push(`<div class="alert-item warn">📅 <strong>${isAr() ? `قائمة إجازات البورصة تنتهي خلال ${calSt.daysRemaining} يوماً (${calSt.validThrough})` : `EGX holiday calendar expires in ${calSt.daysRemaining}d (${calSt.validThrough})`}</strong> — ${isAr() ? "حدّث ملف data/egx_holidays.json قريباً." : "Please update data/egx_holidays.json."}</div>`);
    }

    if (cfg.configured) {
      const payload = buildWorkerPayload();
      const curHash = hashWorkerPayload(payload);
      const dirty = curHash !== workerSyncMeta.lastSyncedHash;
      const lastTxt = workerSyncMeta.lastSyncedAt ? `<span class="font-mono ltr">${fmtCairoShort(workerSyncMeta.lastSyncedAt)}</span>` : (isAr() ? "لم تتم بعد" : "Never");

      if (workerSyncInFlight) {
        parts.push(`<div class="alert-item" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px"><span>🔄 ${isAr() ? "جاري مزامنة التغييرات تلقائياً مع Worker..." : "Auto-syncing changes to Worker..."}</span><span class="muted" style="font-size:11px">${isAr() ? "آخر مزامنة:" : "Last sync:"} ${lastTxt}</span></div>`);
        if (wStEl) wStEl.textContent = isAr() ? "🔄 جاري المزامنة التلقائية..." : "🔄 Auto-syncing...";
      } else if (dirty || workerSyncMeta.lastError) {
        const errHint = workerSyncMeta.lastError ? ` (${workerSyncMeta.lastError})` : "";
        parts.push(`<div class="alert-item dn" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px"><span>⚠️ <strong>${isAr() ? "توجد تغييرات لم تتزامن مع Worker!" : "Unsynced changes pending for Worker!"}</strong>${errHint} • ${isAr() ? "آخر مزامنة:" : "Last sync:"} ${lastTxt}</span><button type="button" id="btn-retry-sync-inline" class="btn-blue btn-sm">${isAr() ? "إعادة المزامنة الآن" : "Retry Sync"}</button></div>`);
        if (wStEl) wStEl.textContent = isAr() ? `⚠️ توجد تغييرات لم تتزامن${errHint} — آخر مزامنة: ${workerSyncMeta.lastSyncedAt ? fmtCairoShort(workerSyncMeta.lastSyncedAt) : "لم تتم بعد"}` : `⚠️ Unsynced changes${errHint}`;
      } else {
        parts.push(`<div class="alert-item up" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px"><span>☁️ ${isAr() ? "التنبيهات والصفقات متزامنة تلقائياً مع Worker" : "Auto-synced with Worker"} • ${isAr() ? "آخر مزامنة:" : "Last sync:"} <strong>${lastTxt}</strong></span><span class="muted font-mono" style="font-size:11px">${payload.positions.length} ${isAr() ? "صفقة" : "pos"} • ${payload.alerts.length} ${isAr() ? "تنبيه" : "alerts"}</span></div>`);
        if (wStEl && !wStEl.dataset.customMsg) wStEl.textContent = isAr() ? `✅ متزامن تلقائياً (${payload.alerts.length} تنبيه + ${payload.positions.length} صفقة • آخر مزامنة: ${workerSyncMeta.lastSyncedAt ? fmtCairoShort(workerSyncMeta.lastSyncedAt) : "لم تتم بعد"})` : `✅ Synced`;
      }
    }

    if (bar) {
      bar.innerHTML = parts.join("");
      const retryBtn = document.getElementById("btn-retry-sync-inline");
      if (retryBtn) retryBtn.onclick = () => syncWorkerNow({ manual: true });
    }
  }

  async function syncWorkerNow(opts = {}) {
    const cfg = getWorkerConfig();
    if (!cfg.configured) {
      if (opts.manual) {
        const wStEl = document.getElementById("worker-sync-status");
        if (wStEl) wStEl.textContent = isAr() ? "أدخل رابط Worker والمفتاح السري أولاً." : "Enter Worker URL and token first.";
      }
      return { ok: false, reason: "not_configured" };
    }
    if (workerSyncInFlight) {
      workerResyncQueued = true;
      return { ok: false, reason: "queued" };
    }
    clearTimeout(workerRetryTimer);
    workerRetryTimer = null;

    const corePayload = buildWorkerPayload();
    const sentHash = hashWorkerPayload(corePayload);
    const bodyObj = { ...corePayload, updatedAt: new Date().toISOString() };

    workerSyncInFlight = true;
    renderSyncBanner();
    try {
      const res = await fetch(`${cfg.url}/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.token}` },
        body: JSON.stringify(bodyObj),
      });
      const respJson = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`HTTP ${res.status}${respJson.error ? ` (${respJson.error})` : ""}`);

      workerSyncMeta = {
        lastSyncedAt: respJson.updatedAt || bodyObj.updatedAt,
        lastSyncedHash: sentHash,
        lastError: null,
        pendingSince: null,
      };
      workerRetryAttempt = 0;
      save(LS.workerSyncMeta, workerSyncMeta);
      workerSyncInFlight = false;
      renderSyncBanner();
      if (opts.manual) showToast(isAr() ? "✅ تمت مزامنة التغييرات مع Worker" : "✅ Synced with Worker");
      if (workerResyncQueued || hashWorkerPayload(buildWorkerPayload()) !== sentHash) {
        workerResyncQueued = false;
        setTimeout(() => syncWorkerNow({ manual: false }), 150);
      }
      return { ok: true, updatedAt: workerSyncMeta.lastSyncedAt };
    } catch (err) {
      workerSyncMeta = {
        ...workerSyncMeta,
        lastError: String(err?.message || "فشل الاتصال"),
        pendingSince: workerSyncMeta.pendingSince || new Date().toISOString(),
      };
      save(LS.workerSyncMeta, workerSyncMeta);
      workerSyncInFlight = false;
      renderSyncBanner();

      const delays = Array.isArray(window.__EGX_SYNC_RETRY_MS) ? window.__EGX_SYNC_RETRY_MS : [3000, 8000, 20000];
      if (workerRetryAttempt < delays.length) {
        const waitMs = delays[workerRetryAttempt++];
        workerRetryTimer = setTimeout(() => syncWorkerNow({ manual: false }), waitMs);
      }
      return { ok: false, error: workerSyncMeta.lastError };
    }
  }

  function scheduleAutoSync() {
    const cfg = getWorkerConfig();
    if (!cfg.configured) return;
    workerRetryAttempt = 0;
    workerSyncMeta = {
      ...workerSyncMeta,
      pendingSince: workerSyncMeta.pendingSince || new Date().toISOString(),
    };
    save(LS.workerSyncMeta, workerSyncMeta);
    renderSyncBanner();
    clearTimeout(workerDebounceTimer);
    const debounceMs = typeof window.__EGX_SYNC_DEBOUNCE_MS === "number" ? window.__EGX_SYNC_DEBOUNCE_MS : 400;
    workerDebounceTimer = setTimeout(() => syncWorkerNow({ manual: false }), debounceMs);
  }

  window.addEventListener("online", () => {
    const cfg = getWorkerConfig();
    if (cfg.configured && hashWorkerPayload(buildWorkerPayload()) !== workerSyncMeta.lastSyncedHash) {
      workerRetryAttempt = 0;
      syncWorkerNow({ manual: false });
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      const cfg = getWorkerConfig();
      if (cfg.configured && hashWorkerPayload(buildWorkerPayload()) !== workerSyncMeta.lastSyncedHash) {
        workerRetryAttempt = 0;
        syncWorkerNow({ manual: false });
      }
    }
  });

  let newsCat = "ALL";

  let lastResult = { all: [], eligible: [], top5: [], allMap: {} };
  let lastSession = null;
  let toastTimer = null;
  let editingTicker = null;
  let managingId = null;
  const journalDetailsOpen = { morning: null, analytics: false, benchmark: false, alerts: false };

  // Helpers
  const isAr = () => state.lang === "ar";
  const fmt = (n, d = 2) => (n === null || n === undefined || Number.isNaN(Number(n))) ? "—" : Number(n).toFixed(d);
  const fmtPx = (n) => (n === null || n === undefined || Number.isNaN(Number(n))) ? "—" : (Math.abs(Number(n)) < 3 ? fmt(n, 3) : fmt(n, 2));
  const fmtInt = (n) => (n === null || n === undefined || Number.isNaN(Number(n))) ? "—" : ((Math.round(Number(n)) || 0)).toLocaleString("en-US");
  const fmtM = (v) => (v === null || v === undefined || !Number.isFinite(Number(v))) ? "—" : `${(Number(v) / 1e6).toFixed(1)}M`;
  const fmtSignedPct = (v, d = 2) => { if (v === null || v === undefined || Number.isNaN(Number(v))) return "—"; const x = Math.abs(Number(v)) < (0.5 * Math.pow(10, -d)) ? 0 : Number(v); return `${x > 0 ? "+" : ""}${x.toFixed(d)}%`; };
  const fmtSignedM = (v) => (v === null || v === undefined || !Number.isFinite(Number(v))) ? "—" : `${Number(v) >= 0 ? "+" : ""}${Number(v).toFixed(0)}M`;
  const stockName = (s) => isAr() ? (s.nameAr || s.nameEn || s.ticker) : (s.nameEn || s.nameAr || s.ticker);
  const sectorLabel = (k) => (C.SECTOR_LABELS[k] || { ar: k, en: k })[state.lang];
  const fxLabel = (k) => (C.FX_LABELS[k] || { ar: k, en: k })[state.lang];
  const todayIso = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
  const avColors = (tk) => AV_PALETTE[(String(tk || "A").charCodeAt(0) + (String(tk || "A").charCodeAt(1) || 0)) % AV_PALETTE.length];

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 3400);
  }

  function formatCairoNow() {
    try {
      return new Date().toLocaleString("en-CA", {
        timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hour12: false,
      }).replace(",", "") + " القاهرة";
    } catch {
      return new Date().toISOString().slice(0, 16).replace("T", " ");
    }
  }

  function getRemoteBase() {
    const raw = (localStorage.getItem(LS.remote) || window.EGX_DEFAULT_REMOTE_BASE || "").trim();
    if (raw) return raw.endsWith("/") ? raw : raw + "/";
    if (location.protocol === "http:" || location.protocol === "https:") {
      return location.origin + location.pathname.replace(/[^/]*$/, "");
    }
    return "";
  }

  function ringSvg(score, size = 48) {
    const r = size / 2 - 5;
    const c = 2 * Math.PI * r;
    const p = C.clamp(score, 0, 100) / 100;
    const col = score >= 70 ? "#16a34a" : score >= 55 ? "#1e6fd9" : "#d97706";
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="flex-shrink:0">
      <circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="#eef1f7" stroke-width="5"/>
      <circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="${col}" stroke-width="5" stroke-dasharray="${(c*p).toFixed(1)} ${c.toFixed(1)}" stroke-linecap="round" transform="rotate(-90 ${size/2} ${size/2})"/>
      <text x="${size/2}" y="${size/2 + 4}" text-anchor="middle" fill="#0a1f44" font-size="13" font-weight="800" font-family="IBM Plex Mono, monospace">${Math.round(score)}</text>
    </svg>`;
  }

  function miniSparkSvg(chg, width = 56, height = 22) {
    const up = Number(chg || 0) >= 0;
    const col = up ? "#15803d" : "#c81e1e";
    const amp = Math.min(1, Math.abs(Number(chg || 0)) / 5);
    const pts = up
      ? [16, 15, 17 - amp*2, 13, 14, 11 - amp*3, 10, 7 - amp*3, 5]
      : [6, 7, 5 + amp*2, 9, 8, 12 + amp*2, 13, 16 + amp*2, 18];
    const step = width / (pts.length - 1);
    const d = pts.map((y, i) => `${i === 0 ? "M" : "L"}${(i*step).toFixed(1)},${C.clamp(y, 2, height-2).toFixed(1)}`).join(" ");
    return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="flex-shrink:0"><path d="${d}" fill="none" stroke="${col}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function applyI18n() {
    document.documentElement.lang = state.lang;
    document.documentElement.dir = isAr() ? "rtl" : "ltr";
    document.getElementById("btn-lang").textContent = isAr() ? "EN" : "عربي";
    const dict = I18N[state.lang];
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const k = el.getAttribute("data-i18n");
      if (dict[k] !== undefined) el.innerHTML = dict[k];
    });
  }

  function populateSectorDropdown() {
    const sel = document.getElementById("sel-sector");
    const cur = state.sector;
    const keys = Object.keys(C.SECTOR_LABELS);
    sel.innerHTML = `<option value="ALL">${isAr() ? "كل القطاعات" : "All sectors"}</option>` +
      keys.map((k) => `<option value="${k}">${sectorLabel(k)}</option>`).join("");
    sel.value = keys.includes(cur) ? cur : "ALL";
  }

  function computeAll() {
    const ctx = {
      capital: state.capital, riskPct: state.riskPct, maxPosPct: state.maxPosPct,
      horizon: state.horizon, wFund: state.wFund, tbillRate: state.tbillRate,
      benchmark: snapshot.benchmark, fees, applyRegime: state.applyRegime,
      pauseInBear: state.pauseInBear,
    };
    const all = (snapshot.stocks || []).map((raw) => {
      const ov = overrides[raw.ticker];
      const merged = ov ? { ...raw, ...ov, _hasOverride: true } : raw;
      return C.analyzeStock(merged, ctx);
    }).sort((a, b) => b.totalScore - a.totalScore);

    const eligible = all.filter((s) => {
      if (state.egpOnly && s.currency !== "EGP") return false;
      if (state.universe !== "ALL" && !(s.indices || []).includes(state.universe)) return false;
      if (state.sector !== "ALL" && s.sectorKey !== state.sector) return false;
      if (state.fx !== "ALL" && s.fxExposure !== state.fx) return false;
      if (state.shariahOnly && !s.shariah) return false;
      if (state.minCov50 && s.fundCoverage < 0.5) return false;
      if (state.minLiqM > 0 && ((s.avgVal30 || 0) / 1e6) < state.minLiqM) return false;
      if (s.corpActionFlag || (s.change != null && Math.abs(s.change) > 20.5)) return false;
      return true;
    });

    const maxPerSec = state.onePerSector ? 1 : 0;
    const top5 = C.selectTop5(eligible, maxPerSec, { actionableOnly: true });
    const watchlist = C.selectTop5(eligible, maxPerSec, { actionableOnly: false });
    const allMap = Object.fromEntries(all.map((s) => [s.ticker, s]));
    lastResult = { all, eligible, top5, watchlist, allMap };
    lastSession = C.computeSessionStats(all, snapshot.benchmark);
  }

  function syncControlsUI() {
    const panels = ["home","top5","heatmap","screener","charts","report","journal","data"];
    panels.forEach((p) => document.getElementById(`panel-${p}`).classList.toggle("hidden", state.tab !== p));
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === state.tab));
    document.querySelectorAll(".btab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === state.tab));

    document.getElementById("inp-capital").value = state.capital;
    document.getElementById("inp-risk").value = state.riskPct;
    document.getElementById("inp-maxpos").value = state.maxPosPct;
    document.getElementById("inp-w-fund").value = state.wFund;
    document.getElementById("inp-liq").value = state.minLiqM;
    document.getElementById("inp-tbill").value = state.tbillRate;
    document.getElementById("sel-universe").value = state.universe;
    document.getElementById("sel-fx").value = state.fx;
    document.getElementById("lbl-risk").textContent = `${Number(state.riskPct).toFixed(2)}%`;
    document.getElementById("lbl-maxpos").textContent = `${state.maxPosPct}%`;
    document.getElementById("lbl-w-fund").textContent = `${isAr() ? "أساسي" : "Fund"} ${state.wFund}%`;
    document.getElementById("lbl-w-tech").textContent = `${isAr() ? "فني" : "Tech"} ${100 - state.wFund}%`;
    document.getElementById("lbl-liq").textContent = `${state.minLiqM}M`;

    document.querySelectorAll("[data-horizon]").forEach((b) => b.classList.toggle("active", b.dataset.horizon === state.horizon));
    document.getElementById("tog-shariah").classList.toggle("active", state.shariahOnly);
    document.getElementById("tog-mincov").classList.toggle("active", state.minCov50);
    document.getElementById("tog-egponly").classList.toggle("active", state.egpOnly);
    document.getElementById("tog-regime").classList.toggle("active", state.applyRegime);
    document.getElementById("tog-pause-bear").classList.toggle("active", state.pauseInBear);
    document.getElementById("tog-one-per-sec").classList.toggle("active", state.onePerSector);

    const hShort = state.horizon === "short" ? "Short" : state.horizon === "long" ? "Long" : "Med";
    document.getElementById("mobile-ctrl-summary").textContent = `${Math.round(state.capital/1000)}k • ${state.riskPct}% • ${hShort} ${state.wFund}/${100-state.wFund}`;
    document.getElementById("data-timestamp").textContent = snapshot.generatedAt ? `${isAr() ? "تحديث:" : "Updated:"} ${snapshot.generatedAt}` : "—";
    document.getElementById("journal-count-badge").textContent = journal.length;
    document.getElementById("override-badge").textContent = `${Object.keys(overrides).length} ${isAr() ? "تعديل يدوي" : "overrides"}`;

    const reg = C.getRegimeInfo(snapshot.benchmark);
    const effPct = state.riskPct * (state.applyRegime ? reg.riskMult : 1);
    document.getElementById("filter-stats").textContent = `${isAr() ? "المؤهل:" : "Eligible:"} ${lastResult.eligible.length}/${lastResult.all.length}`;
    document.getElementById("effective-risk-note").textContent = `${isAr() ? "المخاطرة الفعلية:" : "Eff Risk:"} ${effPct.toFixed(2)}% (${fmtInt(state.capital * effPct / 100)} ${isAr() ? "ج.م" : "EGP"})`;
    syncTrendToggleUI();
  }

  function syncTrendToggleUI() {
    const btn = document.getElementById("btn-trend-toggle");
    if (!btn) return;
    const on = Boolean(state.trendFollowingMode);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.classList.toggle("btn-blue", on);
    btn.classList.toggle("btn-soft", !on);
    btn.textContent = on
      ? (isAr() ? "📈 تريند فولوينج: مفعّل" : "📈 Trend Following: ON")
      : (isAr() ? "📈 تريند فولوينج: متوقف" : "📈 Trend Following: OFF");
  }

  // ================= 1. HOME / PHOENIX EDITORIAL PULSE =================
  function buildHeroSparkSvg(b) {
    const up = (b?.change || 0) >= 0;
    const stroke = up ? "#15803d" : "#c81e1e";
    const fill = up ? "rgba(21,128,61,0.12)" : "rgba(200,30,30,0.10)";
    const series = (trackRecord && Array.isArray(trackRecord.egx30Series) && trackRecord.egx30Series.length >= 3)
      ? trackRecord.egx30Series.map((x) => Number(x.close)).filter((n) => n > 0)
      : [b?.sma200, b?.sma50, b?.sma20, b?.close].filter((n) => n && n > 0);
    const isRealSeries = (trackRecord?.egx30Series?.length || 0) >= 3;
    const vals = series.length >= 2 ? series : [50000, 50200, b?.close || 50500];
    const min = Math.min(...vals), max = Math.max(...vals), span = Math.max(1, max - min);
    const W = 520, H = 148, padX = 16, padY = 18;
    const xOf = (i) => padX + (i / (vals.length - 1)) * (W - padX * 2);
    const yOf = (v) => H - padY - ((v - min) / span) * (H - padY * 2);
    const linePts = vals.map((v, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(" ");
    const areaPts = `${linePts} L${xOf(vals.length - 1).toFixed(1)},${H - padY + 10} L${xOf(0).toFixed(1)},${H - padY + 10} Z`;
    const lx = xOf(vals.length - 1).toFixed(1), ly = yOf(vals[vals.length - 1]).toFixed(1);
    const labels = isRealSeries ? `${trackRecord.egx30Series.length} ${isAr() ? "جلسات مسجلة" : "recorded sessions"}` : (isAr() ? "المسار النسبي: SMA200 ← SMA50 ← SMA20 ← الإغلاق" : "Relative path: SMA200 → SMA50 → SMA20 → Close");
    return {
      svg: `<svg class="hero-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <path d="${areaPts}" fill="${fill}"/>
        <path d="${linePts}" fill="none" stroke="${stroke}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="${lx}" cy="${ly}" r="5.5" fill="${stroke}" stroke="#fff" stroke-width="2"/>
      </svg>`,
      caption: labels,
    };
  }

  function renderHome() {
    const b = snapshot.benchmark || {};
    const fx = ((snapshot.macro || {}).usdEgp) || {};
    const s = lastSession;
    const reg = C.getRegimeInfo(b);
    const mood = s.mood;
    const up = (b.change || 0) >= 0;
    const sp = buildHeroSparkSvg(b);
    const moodWord = isAr() ? mood.ar : mood.en;
    const dateStr = snapshot.dateCairo || todayIso();

    const headline = isAr()
      ? (mood.score >= 58
          ? `المزاج يميل إلى <span class="indigo">${moodWord}</span>. ${s.up} سهم صاعد وسيولة تتحرك للقياديات.`
          : mood.score < 45
            ? `المزاج يعكس <span class="indigo">${moodWord}</span>. ${s.down} سهم متراجع وانتقائية مطلوبة.`
            : `المزاج <span class="indigo">${moodWord}</span>. تباين بين القطاعات و${s.up} سهم باللون الأخضر.`)
      : `Mood shows <span class="indigo">${moodWord}</span>. ${s.up} up vs ${s.down} down across EGX.`;

    document.getElementById("home-hero").innerHTML = `
      <div class="glc hero-card">
        <div>
          <div class="hero-top-row">
            <span class="eyebrow ltr">${isAr() ? "MARKET PULSE" : "MARKET PULSE"} · ${dateStr}</span>
            <span class="pill pill-amber">● ${isAr() ? "آخر جلسة" : "Last session"}</span>
          </div>
          <div style="margin-top:10px"><span class="pill pill-indigo">${isAr() ? "فاحص البورصة المصرية · EGX30 + EGX70" : "EGX STOCK SCREENER · EGX30 + EGX70"}</span></div>
          <h1 class="hero-title">${headline}</h1>
        </div>
        <div class="hero-sub-strip">
          <div class="gst-item">
            <div class="gst-lbl">${isAr() ? "مزاج السوق" : "MOOD"}</div>
            <div class="gst-val ltr">${mood.score}<small>/100</small></div>
            <div class="gst-foot" style="color:${mood.color}">${moodWord}</div>
          </div>
          <div class="gst-item">
            <div class="gst-lbl">USD/EGP</div>
            <div class="gst-val ltr">${fx.rate ? fmt(fx.rate, 2) : "—"}</div>
            <div class="gst-foot ltr ${Number(fx.perf1M || 0) >= 0 ? "dn-txt" : "up-txt"}">${fx.perf1M != null ? fmtSignedPct(fx.perf1M, 1) + " 1M" : (isAr() ? "سعر الصرف" : "FX Rate")}</div>
          </div>
          <div class="gst-item">
            <div class="gst-lbl">${isAr() ? "أذون 12 شهر" : "T-BILL 12M"}</div>
            <div class="gst-val ltr">${fmt(state.tbillRate, 1)}%</div>
            <div class="gst-foot muted">${isAr() ? "الحد المرجعي" : "Hurdle"}</div>
          </div>
        </div>
        <div>
          <div class="hero-ctas">
            <button class="btn-blue" data-tab="top5">🏆 ${isAr() ? "افتح أفضل 5 أسهم" : "Open Top 5 Picks"}</button>
            <button class="btn-ghost" data-tab="heatmap">🔥 ${isAr() ? "الخريطة الحرارية" : "Market Heatmap"}</button>
          </div>
          <div class="hero-check" style="margin-top:10px">
            <span style="color:var(--up)">✓</span> ${isAr() ? "مجاني بالكامل · تحديث تلقائي + عمولات Thndr الرسمية" : "Free · Auto live sync + official Thndr fees"}
          </div>
        </div>
      </div>

      <div class="glc hero-card">
        <div>
          <div class="hero-top-row">
            <span class="eyebrow ltr" style="font-size:13px;color:var(--navy)">EGX30</span>
            <span class="pill pill-amber">● ${isAr() ? "إغلاق" : "Close"}</span>
          </div>
          <div class="egx-num ltr" style="margin-top:6px">${b.close ? Number(b.close).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "—"}</div>
          <div class="egx-chg ${up ? "up-txt" : "dn-txt"}"><span class="ltr">${fmtSignedPct(b.change, 2)}</span> ${isAr() ? "على اليوم" : "on the day"}</div>
        </div>
        ${sp.svg}
        <div class="hero-idx-foot">
          <span><strong>${isAr() ? "الاتجاه:" : "Regime:"}</strong> <span style="color:${reg.color};font-weight:700">${reg.score}/6 ${reg.regime === "bullish" ? (isAr() ? "صاعد" : "Bullish") : reg.regime === "bearish" ? (isAr() ? "هابط" : "Bearish") : reg.regime === "below_sma200" ? (isAr() ? "عرضي تحت SMA200 (دفاعي)" : "Sideways < SMA200 (Defensive)") : (isAr() ? "عرضي حذر" : "Sideways")}</span> • RSI <span class="font-mono ltr">${fmt(b.rsi, 1)}</span></span>
          <span class="font-mono">${sp.caption}</span>
        </div>
      </div>
    `;

    // 7-Card Session Carousel
    const bestSec = s.bestSector, worstSec = s.worstSector;
    const topG = s.gainers[0], topL = s.losers[0], topV = s.topValue;
    const upPct = s.total ? (s.up / s.total) * 100 : 50;
    const hlPct = (mood.nearHigh + mood.nearLow) ? (mood.nearHigh / (mood.nearHigh + mood.nearLow)) * 100 : 50;
    const cards7 = [
      { n: "01 · " + (isAr() ? "القطاع المتصدر" : "SECTOR LEADER"), v: bestSec ? sectorLabel(bestSec.key) : "—", c: (bestSec?.avgChg || 0) >= 0 ? "#15803d" : "#c81e1e", bar: null, d: bestSec ? (isAr() ? `متوسط <span class="ltr">${fmtSignedPct(bestSec.avgChg, 2)}</span>، بينما الأضعف ${worstSec ? sectorLabel(worstSec.key) + ` (<span class="ltr">${fmtSignedPct(worstSec.avgChg, 2)}</span>)` : "—"}.` : `Led at ${fmtSignedPct(bestSec.avgChg, 2)}.`) : "—" },
      { n: "02 · " + (isAr() ? "اتساع السوق" : "BREADTH"), v: `${s.up} : ${s.down}`, c: "#0b0b10", bar: [upPct, "#16a34a", "#dc2626"], d: isAr() ? `صعد ${s.up} سهماً مقابل هبوط ${s.down} وثبات ${s.flat}.` : `${s.up} stocks rose and ${s.down} fell.` },
      { n: "03 · " + (isAr() ? "أعلى سيولة" : "TOP TURNOVER"), v: topV ? topV.ticker : "—", c: "#1e6fd9", bar: null, d: topV ? `${stockName(topV)} • <span class="ltr">${fmtM(topV.valueTraded || topV.avgVal30)}</span> ${isAr() ? "ج.م" : "EGP"}` : "—" },
      { n: "04 · " + (isAr() ? "أكبر صاعد" : "TOP GAINER"), v: topG ? fmtSignedPct(topG.change, 2) : "—", c: "#15803d", bar: null, d: topG ? `${topG.ticker} (${stockName(topG)}) • ${isAr() ? "الأكبر هبوطاً" : "Lag"}: ${topL ? topL.ticker + ` <span class="ltr">${fmtSignedPct(topL.change, 2)}</span>` : "—"}` : "—" },
      { n: "05 · " + (isAr() ? "قمم وقيعان 52 أسبوع" : "52-WEEK HI/LO"), v: `${mood.nearHigh} : ${mood.nearLow}`, c: "#0b0b10", bar: [hlPct, "#16a34a", "#dc2626"], d: isAr() ? `${mood.nearHigh} سهم قرب أعلى قمة سنوية و${mood.nearLow} قرب القاع.` : `${mood.nearHigh} near 52W highs vs ${mood.nearLow} near lows.` },
      { n: "06 · " + (isAr() ? "أسهم متحركة ±3%" : "MOVES ≥ 3%"), v: `${s.bigMoves} ${isAr() ? "سهم" : ""}`, c: "#4f46e5", bar: null, d: isAr() ? `متوسط حجم الحركة اليومية <span class="ltr">${fmt(s.avgMove, 2)}%</span> عبر ${s.total} سهم.` : `Average absolute move ${fmt(s.avgMove, 2)}%.` },
      { n: "07 · " + (isAr() ? "مؤشر القوة EGX30" : "EGX30 MOMENTUM"), v: `RSI ${fmt(b.rsi, 1)}`, c: (b.rsi || 50) >= 50 ? "#15803d" : "#b45309", bar: [C.clamp(b.rsi || 50, 0, 100), "#1e6fd9", "#eef1f7"], d: isAr() ? `كاش مقترح حسب النظام الحالي: <span class="ltr">${reg.cashRange}</span>.` : `Suggested cash buffer: ${reg.cashRange}.` },
    ];
    document.getElementById("home-c7").innerHTML = cards7.map((c) => `
      <div class="c7-card">
        <div class="c7-num">${c.n}</div>
        <div class="c7-val ltr" style="color:${c.c}">${c.v}</div>
        ${c.bar ? `<div class="c7-bar"><span style="width:${c.bar[0].toFixed(1)}%;background:${c.bar[1]}"></span><span style="flex:1;background:${c.bar[2]}"></span></div>` : ""}
        <div class="c7-desc">${c.d}</div>
      </div>
    `).join("");

    // Money Flow Sankey SVG
    renderMoneyFlow(s.flow);

    // Market Tree SVG
    renderMarketTree(s.flow);

    // Proof Bar
    const exFee = C.calcThndrFee(5000).total.toFixed(2);
    document.getElementById("home-proof").innerHTML = [
      [snapshot.stocks?.length || 100, isAr() ? "سهم EGX30 + EGX70" : "EGX Stocks Tracked"],
      [s.shariahCount, isAr() ? "سهم متوافق شرعياً" : "Shariah Stocks"],
      [s.flow.sectors.length, isAr() ? "قطاع مصحح رسمياً" : "Official Sectors"],
      [`${exFee} ج.م`, isAr() ? "عمولة Thndr لـ5,000" : "Thndr fee on 5k"],
      [isAr() ? "0 ج.م" : "Free", isAr() ? "مجاني بدون اشتراك" : "Zero subscription"],
    ].map(([v, l]) => `<div class="pf-item"><div class="pf-val ltr">${v}</div><div class="pf-lbl">${l}</div></div>`).join("");

    // Showcase tab
    renderShowcase(state.showTab);

    // 3-Column Overview Cards
    renderThreeOverview(s, fx);

    // Top Screens & Latest Insights
    renderTopScreensAndInsights();

    // All Tools Directory
    renderToolsDirectory();
  }

  function renderMoneyFlow(flow) {
    document.getElementById("home-flow-pill").textContent = `${isAr() ? "جلسة" : "Session"} ${snapshot.dateCairo || todayIso()}`;
    const secs = flow.sectors.slice(0, 10);
    const ins = flow.inflows.slice(0, 6);
    const outs = flow.outflows.slice(0, 6);
    const maxSec = Math.max(1, ...secs.map((x) => Math.max(x.inflowM, x.outflowM)));
    const W = 1060, H = 404;
    const midX = 528, barX = 180;
    const rowH = 31;
    const inY0 = 46, inGap = 27;
    const outY0 = 236, outGap = 26;

    const secPaths = [];
    const secNodes = secs.map((sec, idx) => {
      const y = 40 + idx * rowH;
      const inW = Math.max(3, (sec.inflowM / maxSec) * 62);
      const outW = Math.max(3, (sec.outflowM / maxSec) * 62);
      if (sec.inflowM > 0.5) {
        const ty = inY0 + (idx % Math.max(1, ins.length)) * inGap + 6;
        const d = `M${barX + 108},${y} C${barX + 215},${y} ${midX - 105},${ty} ${midX},${ty}`;
        secPaths.push(`<path d="${d}" fill="none" stroke="rgba(22,163,74,0.22)" stroke-width="${C.clamp(sec.inflowM/maxSec*6+1.2, 1.2, 6)}"/><path class="flow-anim" d="${d}" fill="none" stroke="#16a34a" stroke-width="2"/>`);
      }
      if (sec.outflowM > 0.5) {
        const ty = outY0 + (idx % Math.max(1, outs.length)) * outGap + 6;
        const d = `M${barX + 108},${y+10} C${barX + 225},${y+10} ${midX - 115},${ty} ${midX},${ty}`;
        secPaths.push(`<path d="${d}" fill="none" stroke="rgba(220,38,38,0.18)" stroke-width="${C.clamp(sec.outflowM/maxSec*5+1, 1, 5)}"/><path class="flow-anim" d="${d}" fill="none" stroke="#dc2626" stroke-width="1.8"/>`);
      }
      return `<g style="cursor:pointer" data-jump-sector="${sec.key}">
        <text x="166" y="${y+3}" text-anchor="end" font-size="11.5" font-weight="700" fill="#0a1f44" font-family="Cairo,sans-serif">${sectorLabel(sec.key).slice(0,18)}</text>
        <text x="166" y="${y+15}" text-anchor="end" font-size="10" font-weight="700" fill="${sec.avgChg >= 0 ? "#15803d" : "#c81e1e"}" font-family="IBM Plex Mono,monospace">${fmtSignedPct(sec.avgChg, 1)}</text>
        <rect x="${barX}" y="${y-4}" width="${inW.toFixed(1)}" height="5.5" rx="3" fill="#16a34a"/>
        <rect x="${barX}" y="${y+4}" width="${outW.toFixed(1)}" height="5.5" rx="3" fill="#dc2626" opacity="0.85"/>
        <text x="${barX+68}" y="${y+2}" text-anchor="start" font-size="9.5" fill="#15803d" font-family="IBM Plex Mono,monospace">${sec.inflowM.toFixed(0)}M</text>
        <text x="${barX+68}" y="${y+12}" text-anchor="start" font-size="9.5" fill="#c81e1e" font-family="IBM Plex Mono,monospace">${sec.outflowM.toFixed(0)}M</text>
      </g>`;
    }).join("");

    const inNodes = ins.map((st, i) => {
      const y = inY0 + i * inGap;
      const d = `M${midX+12},${y+6} C${midX+46},${y+6} ${midX+46},${y+6} ${midX+72},${y+6}`;
      return `<path d="${d}" fill="none" stroke="rgba(22,163,74,0.35)" stroke-width="1.5"/>
        <g style="cursor:pointer" data-act="detail" data-ticker="${st.ticker}">
          <circle cx="${midX+76}" cy="${y+6}" r="3.5" fill="#16a34a"/>
          <text x="${midX+88}" y="${y+10}" text-anchor="start" font-size="11.5" font-weight="800" fill="#0a1f44" font-family="IBM Plex Mono,monospace">${st.ticker}</text>
          <text x="${midX+150}" y="${y+10}" text-anchor="start" font-size="11" fill="#5b6478" font-family="Cairo,sans-serif">${stockName(st).slice(0,22)}</text>
          <text x="1044" y="${y+10}" text-anchor="end" font-size="11" font-weight="700" fill="#15803d" font-family="IBM Plex Mono,monospace">${st.flowM.toFixed(0)}M (${fmtSignedPct(st.change,1)})</text>
        </g>`;
    }).join("");

    const outNodes = outs.map((st, i) => {
      const y = outY0 + i * outGap;
      const d = `M${midX+12},${y+6} C${midX+46},${y+6} ${midX+46},${y+6} ${midX+72},${y+6}`;
      return `<path d="${d}" fill="none" stroke="rgba(220,38,38,0.32)" stroke-width="1.5"/>
        <g style="cursor:pointer" data-act="detail" data-ticker="${st.ticker}">
          <circle cx="${midX+76}" cy="${y+6}" r="3.5" fill="#dc2626"/>
          <text x="${midX+88}" y="${y+10}" text-anchor="start" font-size="11.5" font-weight="800" fill="#0a1f44" font-family="IBM Plex Mono,monospace">${st.ticker}</text>
          <text x="${midX+150}" y="${y+10}" text-anchor="start" font-size="11" fill="#5b6478" font-family="Cairo,sans-serif">${stockName(st).slice(0,22)}</text>
          <text x="1044" y="${y+10}" text-anchor="end" font-size="11" font-weight="700" fill="#c81e1e" font-family="IBM Plex Mono,monospace">${st.flowM.toFixed(0)}M (${fmtSignedPct(st.change,1)})</text>
        </g>`;
    }).join("");

    const pauseBtn = document.getElementById("btn-flow-toggle");
    pauseBtn.innerHTML = `${state.flowPaused ? "▶️" : "⏸️"} <span>${state.flowPaused ? I18N[state.lang].resumeMotion : I18N[state.lang].pauseMotion}</span>`;

    document.getElementById("home-flow").className = `flow-card ${state.flowPaused ? "flow-paused" : ""}`;
    document.getElementById("home-flow").innerHTML = `
      <div class="sankey-wrap">
        <svg class="sankey-svg" viewBox="0 0 ${W} ${H}" style="direction:ltr;unicode-bidi:isolate">
          <text x="166" y="18" text-anchor="end" font-size="10.5" font-weight="700" fill="#7a8299" font-family="IBM Plex Mono,monospace">EGX SECTORS</text>
          <text x="${midX+88}" y="28" text-anchor="start" font-size="11" font-weight="800" fill="#15803d" font-family="IBM Plex Mono,monospace">● INFLOW est. ${flow.totalInM.toFixed(0)}M EGP</text>
          <text x="${midX+88}" y="218" text-anchor="start" font-size="11" font-weight="800" fill="#c81e1e" font-family="IBM Plex Mono,monospace">● OUTFLOW est. ${flow.totalOutM.toFixed(0)}M EGP</text>
          ${secPaths.join("")}
          <rect x="${midX}" y="38" width="12" height="148" rx="6" fill="#16a34a"/>
          <rect x="${midX}" y="228" width="12" height="148" rx="6" fill="#dc2626"/>
          ${secNodes}
          ${inNodes}
          ${outNodes}
        </svg>
      </div>
      <div class="flow-kpis">
        <div class="fkpi"><div class="fkpi-l">${isAr() ? "سيولة داخلة تقديرية" : "Inflow est."}</div><div class="fkpi-v ltr up-txt">${fmtInt(flow.totalInM)}M</div></div>
        <div class="fkpi"><div class="fkpi-l">${isAr() ? "سيولة خارجة تقديرية" : "Outflow est."}</div><div class="fkpi-v ltr dn-txt">${fmtInt(flow.totalOutM)}M</div></div>
        <div class="fkpi"><div class="fkpi-l">${isAr() ? "صافي التدفق" : "Net Flow"}</div><div class="fkpi-v ltr ${flow.netM >= 0 ? "up-txt" : "dn-txt"}">${fmtSignedM(flow.netM)}</div></div>
        <div class="fkpi"><div class="fkpi-l">${isAr() ? "اتساع الجلسة" : "Breadth"}</div><div class="fkpi-v ltr">${flow.upCount} <span style="color:#9aa0b4;font-size:13px">/ ${flow.downCount}</span></div></div>
      </div>
    `;
  }

  function renderMarketTree(flow) {
    const top4 = flow.sectors.slice(0, 4);
    const W = 1000, H = 304;
    const cx = 135, cy = 152;
    const rows = top4.map((sec, i) => {
      const y = 44 + i * 68;
      const st = sec.topStock;
      const pos = sec.netM >= 0;
      const scol = pos ? "#16a34a" : "#dc2626";
      const pctBar = C.clamp(Math.abs(st?.valM || 0) / Math.max(1, top4[0]?.topStock?.valM || 1) * 100, 14, 100);
      return `
        <path d="M${cx+76},${cy} C${cx+160},${cy} 255,${y+24} 315,${y+24}" fill="none" stroke="${pos ? "rgba(22,163,74,0.28)" : "rgba(220,38,38,0.25)"}" stroke-width="5" stroke-linecap="round"/>
        <path class="flow-anim" d="M${cx+76},${cy} C${cx+160},${cy} 255,${y+24} 315,${y+24}" fill="none" stroke="${scol}" stroke-width="2"/>
        <path d="M585,${y+24} L640,${y+24}" fill="none" stroke="${pos ? "rgba(22,163,74,0.35)" : "rgba(220,38,38,0.3)"}" stroke-width="3" stroke-dasharray="3 6"/>
        <g style="cursor:pointer" data-jump-sector="${sec.key}">
          <rect x="315" y="${y}" width="270" height="48" rx="12" fill="#fff" stroke="#e2e0ef" stroke-width="1.2"/>
          <text x="331" y="${y+20}" text-anchor="start" font-size="12.5" font-weight="800" fill="#0a1f44" font-family="Cairo,sans-serif">${sectorLabel(sec.key)}</text>
          <text x="331" y="${y+37}" text-anchor="start" font-size="10.5" fill="#5b6478" font-family="IBM Plex Mono,monospace">${sec.count} stocks • ${fmtSignedM(sec.netM)}</text>
          <text x="570" y="${y+20}" text-anchor="end" font-size="11.5" font-weight="700" fill="${sec.avgChg>=0?"#15803d":"#c81e1e"}" font-family="IBM Plex Mono,monospace">${fmtSignedPct(sec.avgChg, 2)}</text>
        </g>
        ${st ? `<g style="cursor:pointer" data-act="detail" data-ticker="${st.ticker}">
          <rect x="640" y="${y}" width="335" height="48" rx="12" fill="#fff" stroke="#e2e0ef" stroke-width="1.2"/>
          <text x="656" y="${y+20}" text-anchor="start" font-size="12.5" font-weight="800" fill="#0a1f44" font-family="IBM Plex Mono,monospace">${st.ticker}</text>
          <text x="716" y="${y+20}" text-anchor="start" font-size="11" fill="#5b6478" font-family="Cairo,sans-serif">${stockName(st).slice(0,22)}</text>
          <text x="960" y="${y+20}" text-anchor="end" font-size="11.5" font-weight="700" fill="${(st.change||0)>=0?"#15803d":"#c81e1e"}" font-family="IBM Plex Mono,monospace">${fmtSignedPct(st.change, 2)}</text>
          <rect x="656" y="${y+32}" width="304" height="5" rx="3" fill="#eef1f7"/>
          <rect x="656" y="${y+32}" width="${(pctBar*3.04).toFixed(1)}" height="5" rx="3" fill="${(st.change||0)>=0?"#16a34a":"#dc2626"}"/>
        </g>` : ""}
      `;
    }).join("");

    document.getElementById("home-tree").innerHTML = `
      <svg class="tree-svg" viewBox="0 0 ${W} ${H}" style="direction:ltr;unicode-bidi:isolate">
        <circle cx="${cx}" cy="${cy}" r="82" fill="rgba(79,70,229,0.06)" stroke="rgba(79,70,229,0.28)" stroke-width="1.5"/>
        <circle cx="${cx}" cy="${cy}" r="68" fill="#ffffff" stroke="#c7d2fe" stroke-width="2"/>
        <text x="${cx}" y="${cy-8}" text-anchor="middle" font-size="24" font-weight="800" fill="#0a1f44" font-family="IBM Plex Mono,monospace">EGX</text>
        <text x="${cx}" y="${cy+11}" text-anchor="middle" font-size="10" font-weight="700" fill="#4f46e5" font-family="IBM Plex Mono,monospace">MARKET</text>
        <text x="${cx}" y="${cy+28}" text-anchor="middle" font-size="11" fill="#5b6478" font-family="IBM Plex Mono,monospace">${flow.totalStocks} EGP stocks</text>
        <text x="${cx}" y="${cy+106}" text-anchor="middle" font-size="11" font-weight="700" fill="#15803d" font-family="IBM Plex Mono,monospace">▲ ${flow.upCount} buy pressure</text>
        <text x="${cx}" y="${cy+124}" text-anchor="middle" font-size="11" font-weight="700" fill="#c81e1e" font-family="IBM Plex Mono,monospace">▼ ${flow.downCount} sell pressure</text>
        ${rows}
      </svg>
    `;
  }

  function renderShowcase(tab) {
    state.showTab = tab;
    document.querySelectorAll("#show-tabs .show-tab").forEach((b) => {
      const active = b.dataset.show === tab;
      b.classList.toggle("active", active);
      b.style.background = active ? b.dataset.col : "#ffffff";
      b.style.color = active ? "#ffffff" : "var(--navy)";
    });
    const body = document.getElementById("show-body");
    const s = lastSession;
    if (tab === "top5") {
      body.innerHTML = `<div class="show-copy">
        <h3>${isAr() ? "أفضل 5 أسهم محسوبة آلياً" : "Automated Top 5 Picks"}</h3>
        <p>${isAr() ? "كل سهم يظهر بتقييم أساسي وفني مع منطقة الدخول ووقف الخسارة والهدف الأول والكمية المناسبة لرأس مالك بعد خصم عمولات Thndr." : "Every pick comes with fundamental/technical scores, entry zone, stop loss, targets, and Thndr-adjusted share sizing."}</p>
        <button class="btn-blue" data-tab="top5">${isAr() ? "افتح القائمة الكاملة ←" : "Open Top 5 →"}</button>
      </div>
      <div class="show-preview">
        ${lastResult.top5.slice(0, 5).map((x, i) => `<div style="display:flex;align-items:center;justify-content:space-between;padding:8px 6px;border-bottom:1px solid #f1f4f9;cursor:pointer" data-act="detail" data-ticker="${x.ticker}">
          <div style="display:flex;align-items:center;gap:8px"><span class="rank-badge" style="width:26px;height:26px;font-size:12px">#${i+1}</span><div><div class="font-mono" style="font-weight:800;font-size:13px">${x.ticker}</div><div style="font-size:11px;color:#5b6478">${stockName(x)}</div></div></div>
          <div class="font-mono ltr" style="font-size:12px;font-weight:700">${fmt(x.close)} • <span style="color:#15803d">${Math.round(x.totalScore)}</span></div>
        </div>`).join("")}
      </div>`;
    } else if (tab === "heatmap") {
      const sample = lastResult.all.filter((x) => x.currency === "EGP").sort((a,b) => (b.avgVal30||0)-(a.avgVal30||0)).slice(0, 20);
      body.innerHTML = `<div class="show-copy">
        <h3>${isAr() ? "خريطة البورصة المصرية في نظرة واحدة" : "EGX Market Heatmap"}</h3>
        <p>${isAr() ? "لون كل سهم يعكس حركته اليومية فوراً. اجمع الأسهم حسب القطاع، ابحث بسرعة، أو اضغط لفتح الشارت." : "Every EGX stock colored by daily move, grouped by sector, clickable for live chart."}</p>
        <button class="btn-blue" style="background:#be185d" data-tab="heatmap">${isAr() ? "افتح الخريطة الحرارية ←" : "Open Heatmap →"}</button>
      </div>
      <div class="show-preview"><div style="display:grid;grid-template-columns:repeat(5,1fr);gap:5px">
        ${sample.map((x) => `<button data-act="detail" data-ticker="${x.ticker}" style="border-radius:8px;padding:8px 4px;background:${heatBg(x.change)};color:${Math.abs(x.change||0)<0.4?"#0a1f44":"#fff"};text-align:center"><div class="font-mono" style="font-weight:800;font-size:11px">${x.ticker}</div><div class="font-mono ltr" style="font-size:10px">${fmtSignedPct(x.change,1)}</div></button>`).join("")}
      </div></div>`;
    } else if (tab === "screener") {
      const rows = lastResult.eligible.slice(0, 6);
      body.innerHTML = `<div class="show-copy">
        <h3>${isAr() ? "فاحص متقدم لكل أسهم EGX" : "Advanced EGX Screener"}</h3>
        <p>${isAr() ? "رتّب حسب P/E أو ROE أو التوزيعات أو RSI أو القوة النسبية ضد EGX30 مع بحث عربي يتفهم اختلاف الهمزات." : "Sort by P/E, ROE, dividend yield, RSI, or RS vs EGX30 with forgiving Arabic search."}</p>
        <button class="btn-blue" style="background:#c2410c" data-tab="screener">${isAr() ? "افتح الفاحص ←" : "Open Screener →"}</button>
      </div>
      <div class="show-preview"><table class="egx-tbl"><thead><tr><th>السهم</th><th class="num">السعر</th><th class="num">التغير</th><th class="num">التقييم</th></tr></thead><tbody>
        ${rows.map((x) => `<tr style="cursor:pointer" data-act="detail" data-ticker="${x.ticker}"><td class="font-mono" style="font-weight:800">${x.ticker}</td><td class="num font-mono ltr">${fmt(x.close)}</td><td class="num font-mono ltr ${(x.change||0)>=0?"up-txt":"dn-txt"}">${fmtSignedPct(x.change,2)}</td><td class="num font-mono" style="font-weight:800">${x.totalScore.toFixed(1)}</td></tr>`).join("")}
      </tbody></table></div>`;
    } else if (tab === "report") {
      const trk = trackRecord.summary || {};
      body.innerHTML = `<div class="show-copy">
        <h3>${isAr() ? "تقرير يومي وسجل أداء حقيقي" : "Daily Report & Track Record"}</h3>
        <p>${isAr() ? "توثيق حقيقي لكل جلسة بدون أي بيانات وهمية — شاهد الأسهم الداخلة والخارجة والعائد بعد عمولات Thndr مقارنة بـ EGX30." : "Real archived daily snapshots comparing equal-weight Top 5 vs EGX30 net of Thndr fees."}</p>
        <button class="btn-blue" style="background:#6d3bd6" data-tab="report">${isAr() ? "افتح التقرير والأداء ←" : "Open Report →"}</button>
      </div>
      <div class="show-preview" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div class="fkpi"><div class="fkpi-l">${isAr() ? "الجلسات المسجلة" : "Sessions"}</div><div class="fkpi-v ltr">${trackRecord.sessionsRecorded || 0}</div></div>
        <div class="fkpi"><div class="fkpi-l">${isAr() ? "متوسط Alpha ضد EGX30" : "Avg Alpha"}</div><div class="fkpi-v ltr">${trk.avgAlphaPct != null ? fmtSignedPct(trk.avgAlphaPct, 2) : "—"}</div></div>
        <div class="fkpi"><div class="fkpi-l">${isAr() ? "دخل القائمة" : "Entered"}</div><div class="fkpi-v ltr up-txt" style="font-size:14px">${(dailyReport.entered || []).join(", ") || "—"}</div></div>
        <div class="fkpi"><div class="fkpi-l">${isAr() ? "خرج من القائمة" : "Exited"}</div><div class="fkpi-v ltr dn-txt" style="font-size:14px">${(dailyReport.exited || []).join(", ") || "—"}</div></div>
      </div>`;
    } else if (tab === "portfolio") {
      body.innerHTML = `<div class="show-copy">
        <h3>${isAr() ? "إدارة المحفظة بنظام Thndr و T+2" : "Portfolio Manager & T+2"}</h3>
        <p>${isAr() ? "سجّل صفقاتك الفعلية أو الورقية، اعمل تعزيز شراء DCA، بيع جزئي، توزيعات أرباح، وتابع السيولة تحت التسوية." : "Track real/paper trades, DCA lots, partial exits, dividends & T+2 unsettled proceeds."}</p>
        <button class="btn-blue" style="background:#047857" data-tab="journal">${isAr() ? "افتح محفظتي ←" : "Open Portfolio →"}</button>
      </div>
      <div class="show-preview" style="text-align:center;padding:24px">
        <div class="font-mono" style="font-size:32px;font-weight:800;color:#047857">${journal.length}</div>
        <div style="font-size:13px;color:#5b6478;font-weight:700">${isAr() ? "صفقات محفوظة محلياً في محفظتك" : "trades saved locally"}</div>
        <button class="btn-soft" style="margin-top:12px" data-tab="journal">+ ${isAr() ? "إدارة الصفقات والنسخ الاحتياطي" : "Manage trades"}</button>
      </div>`;
    } else {
      body.innerHTML = `<div class="show-copy">
        <h3>${isAr() ? "شارتات TradingView لكل سهم" : "Full TradingView Charts"}</h3>
        <p>${isAr() ? "بدّل بين EGX30 وأي سهم مصري بضغطة واحدة مع الأطر الزمنية اليومي والأسبوعي والشهري والساعة." : "Switch between EGX30 and all 101 stocks across D/W/M/1H timeframes."}</p>
        <button class="btn-blue" style="background:#0e7490" data-tab="charts">${isAr() ? "افتح شاشة الشارتات ←" : "Open Charts →"}</button>
      </div>
      <div class="show-preview" style="padding:18px;background:#f8fafd">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><strong class="font-mono">EGX:EGX30 • 1D</strong><span class="pill pill-up">Live TradingView</span></div>
        ${buildHeroSparkSvg(snapshot.benchmark).svg}
      </div>`;
    }
  }

  function renderThreeOverview(s, fx) {
    const flow = s.flow;
    const mood = s.mood;
    const maxTot = Math.max(1, flow.totalInM + flow.totalOutM);
    const inShare = (flow.totalInM / maxTot) * 100;
    const outShare = (flow.totalOutM / maxTot) * 100;

    // Semicircle gauge math (180 deg)
    const ang = -90 + (mood.score / 100) * 180;
    const rad = ((180 - (mood.score / 100) * 180) * Math.PI) / 180;
    const nx = 110 + 62 * Math.cos(rad);
    const ny = 110 - 62 * Math.sin(rad);

    document.getElementById("home-three").innerHTML = `
      <div class="ov-card">
        <div class="ov-head ov-head-blue"><h3>${isAr() ? "ملخص السيولة والماكرو" : "Flow & Macro"}</h3><button data-tab="heatmap">${isAr() ? "عرض الكل ←" : "View full →"}</button></div>
        <div class="ov-body">
          <div class="flow-mini-pair">
            <div class="fmp-box">
              <div class="fmp-lbl">${isAr() ? "دخول سيولة" : "Inflow est."}</div>
              <div class="fmp-val ltr up-txt">${fmtInt(flow.totalInM)}M</div>
              <div class="prog-bar"><div class="prog-fill" style="width:${inShare.toFixed(1)}%;background:#16a34a"></div></div>
            </div>
            <div class="fmp-box">
              <div class="fmp-lbl">${isAr() ? "خروج سيولة" : "Outflow est."}</div>
              <div class="fmp-val ltr dn-txt">${fmtInt(flow.totalOutM)}M</div>
              <div class="prog-bar"><div class="prog-fill" style="width:${outShare.toFixed(1)}%;background:#dc2626"></div></div>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;font-size:12.5px">
            <div style="display:flex;justify-content:space-between"><strong>USD/EGP</strong><span class="font-mono ltr">${fx.rate ? fmt(fx.rate, 2) : "—"} ${fx.perfYTD != null ? `(${fmtSignedPct(fx.perfYTD, 1)} YTD)` : ""}</span></div>
            <div class="prog-bar"><div class="prog-fill" style="width:${C.clamp((fx.rate || 50)/70*100, 10, 100)}%;background:#1e6fd9"></div></div>
            <div style="display:flex;justify-content:space-between;margin-top:4px"><strong>${isAr() ? "أذون الخزانة 12M" : "12M T-Bill"}</strong><span class="font-mono ltr">${fmt(state.tbillRate, 2)}%</span></div>
            <div class="prog-bar"><div class="prog-fill" style="width:${C.clamp(state.tbillRate/40*100, 10, 100)}%;background:#4f46e5"></div></div>
          </div>
        </div>
        <div class="ov-foot">${isAr() ? "إجمالي تقديري مبني على قيمة تداول EGX30 + EGX70" : "Turnover-weighted flow estimate, EGX snapshot"}</div>
      </div>

      <div class="ov-card">
        <div class="ov-head ov-head-teal"><h3>${isAr() ? "أكبر الصاعدين والهابطين" : "Top Gainers & Losers"}</h3><button data-tab="screener">${isAr() ? "الكل ←" : "View all →"}</button></div>
        <div class="ov-body">
          <div class="gl-split">
            <div>
              <div class="gl-col-h up-txt">${isAr() ? "الصاعدون" : "Gainers"}</div>
              ${s.gainers.map((g) => `<button class="gl-row" data-act="detail" data-ticker="${g.ticker}">
                <div style="min-width:0"><div class="gl-tk">${g.ticker}</div><div class="gl-nm">${stockName(g)}</div></div>
                <div style="display:flex;flex-direction:column;align-items:flex-end;gap:2px"><span class="pill pill-up font-mono ltr" style="padding:2px 6px;font-size:10.5px">${fmtSignedPct(g.change, 2)}</span>${miniSparkSvg(g.change, 46, 16)}</div>
              </button>`).join("")}
            </div>
            <div>
              <div class="gl-col-h dn-txt">${isAr() ? "الهابطون" : "Losers"}</div>
              ${s.losers.map((l) => `<button class="gl-row" data-act="detail" data-ticker="${l.ticker}">
                <div style="min-width:0"><div class="gl-tk">${l.ticker}</div><div class="gl-nm">${stockName(l)}</div></div>
                <div style="display:flex;flex-direction:column;align-items:flex-end;gap:2px"><span class="pill pill-dn font-mono ltr" style="padding:2px 6px;font-size:10.5px">${fmtSignedPct(l.change, 2)}</span>${miniSparkSvg(l.change, 46, 16)}</div>
              </button>`).join("")}
            </div>
          </div>
        </div>
        <div class="ov-foot">${isAr() ? "أسهم ذات سيولة ≥ 5M ج.م يومياً" : "Liquid stocks ≥ 5M EGP daily turnover"}</div>
      </div>

      <div class="ov-card">
        <div class="ov-head ov-head-warm"><h3>${isAr() ? "مؤشر المزاج (خوف وجشع)" : "Fear & Greed"}</h3><button data-tab="top5">${isAr() ? "الفرص ←" : "Top 5 →"}</button></div>
        <div class="ov-body">
          <div class="gauge-wrap">
            <svg width="220" height="122" viewBox="0 0 220 122">
              <path d="M22,110 A88,88 0 0,1 55,41" fill="none" stroke="#dc2626" stroke-width="14" stroke-linecap="round"/>
              <path d="M62,36 A88,88 0 0,1 106,22" fill="none" stroke="#f97316" stroke-width="14"/>
              <path d="M114,22 A88,88 0 0,1 158,36" fill="none" stroke="#eab308" stroke-width="14"/>
              <path d="M165,41 A88,88 0 0,1 198,110" fill="none" stroke="#16a34a" stroke-width="14" stroke-linecap="round"/>
              <line x1="110" y1="110" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="#0a1f44" stroke-width="3.5" stroke-linecap="round"/>
              <circle cx="110" cy="110" r="6" fill="#0a1f44"/>
            </svg>
            <div style="display:flex;align-items:baseline;gap:8px">
              <span class="gauge-score ltr">${mood.score}</span>
              <span style="font-size:14px;font-weight:800;color:${mood.color}">${isAr() ? mood.ar : mood.en}</span>
            </div>
          </div>
          <div class="gauge-sub">
            ${mood.sub.map((x) => `<div class="gsub-row">
              <span style="color:var(--muted);font-weight:700">${isAr() ? x.ar : x.en}</span>
              <div class="prog-bar"><div class="prog-fill" style="width:${x.val}%;background:${x.val>=55?"#16a34a":x.val>=40?"#eab308":"#dc2626"}"></div></div>
              <span class="font-mono ltr">${x.val}</span>
            </div>`).join("")}
          </div>
        </div>
        <div class="ov-foot">${isAr() ? "مقياس محسوب من EGX30 وRSI واتساع السوق وقمم/قيعان 52 أسبوع" : "Composite of EGX30 SMAs, RSI, breadth & 52W highs/lows"}</div>
      </div>
    `;
  }

  function renderTopScreensAndInsights() {
    const all = lastResult.all;
    const screens = [
      { k: "STAGE2", c: "c0", ico: "📈", t: isAr() ? "اتجاه صاعد (Stage 2)" : "Stage 2 Uptrend", d: isAr() ? "أعلى SMA50 و SMA200 مع زخم." : "Above SMA50 & SMA200.", cnt: all.filter((x) => x.sma50 && x.sma200 && x.close > x.sma50 && x.close > x.sma200).length },
      { k: "VALUE", c: "c1", ico: "💎", t: isAr() ? "تقييم جذاب (P/E ≤ 10)" : "Value P/E ≤ 10", d: isAr() ? "أسهم ربحية بمضاعف منخفض." : "Profitable low-P/E stocks.", cnt: all.filter((x) => x.pe && x.pe > 0 && x.pe <= 10).length },
      { k: "SHARIAH", c: "c3", ico: "☪", t: isAr() ? "متوافق شرعياً (EGX33)" : "EGX33 Shariah", d: isAr() ? "أسهم مؤشر الشريعة الرسمي." : "Official Shariah index.", cnt: all.filter((x) => x.shariah).length },
      { k: "DIV", c: "c2", ico: "💰", t: isAr() ? "توزيعات نقدية ≥ 4%" : "Dividend Yield ≥ 4%", d: isAr() ? "عائد توزيعات نقدي جذاب." : "Sustainable yield leaders.", cnt: all.filter((x) => x.divYield && x.divYield >= 4 && x.divYield <= 15).length },
      { k: "USD", c: "c5", ico: "💵", t: isAr() ? "تحوط دولاري وتصدير" : "USD / Export Hedge", d: isAr() ? "إيرادات دولارية أو سلع عالمية." : "Exporters & FX hedges.", cnt: all.filter((x) => x.fxExposure === "usd_exporter" || x.fxExposure === "commodity").length },
      { k: "ALL", c: "c4", ico: "🔥", t: isAr() ? "الكل — أفضل التقييمات" : "All Scored Stocks", d: isAr() ? "مرتبة بالدرجة الكلية." : "Ranked by total score.", cnt: all.length },
    ];
    document.getElementById("home-screens").innerHTML = screens.map((sc) => `
      <button class="scr-card ${sc.c}" data-jump-preset="${sc.k}">
        <div class="scr-top"><span class="scr-ico" style="background:var(--${sc.c}-g)">${sc.ico}</span><span class="scr-cnt ltr">${sc.cnt}</span></div>
        <h4>${sc.t}</h4>
        <p>${sc.d}</p>
      </button>
    `).join("");

    const ins = [];
    if (dailyReport.generatedAt) {
      ins.push({ t: `${isAr() ? "تقرير الجلسة:" : "Daily Brief:"} EGX30 ${dailyReport.benchmark?.close || ""} (${fmtSignedPct(dailyReport.benchmark?.change, 2)})`, d: dailyReport.generatedAt, pill: "pill-blue", pl: isAr() ? "تقرير" : "Report" });
    }
    if ((dailyReport.entered || []).length) {
      ins.push({ t: `${isAr() ? "دخول جديد للتوب 5:" : "New Top 5 entry:"} ${dailyReport.entered.join(", ")}`, d: dailyReport.dateCairo || todayIso(), pill: "pill-up", pl: isAr() ? "دخول" : "In" });
    }
    if ((dailyReport.exited || []).length) {
      ins.push({ t: `${isAr() ? "خروج من التوب 5:" : "Exited Top 5:"} ${dailyReport.exited.join(", ")}`, d: dailyReport.dateCairo || todayIso(), pill: "pill-dn", pl: isAr() ? "خروج" : "Out" });
    }
    (dailyReport.alerts || []).slice(0, 2).forEach((a) => {
      ins.push({ t: `${a.ticker}: ${a.msgAr}`, d: dailyReport.dateCairo || todayIso(), pill: a.type === "sl_hit" ? "pill-dn" : "pill-amber", pl: isAr() ? "تنبيه" : "Alert" });
    });
    if (!ins.length) ins.push({ t: isAr() ? "اضغط تحديث لسحب آخر تقرير يومي." : "Refresh to load latest daily report.", d: todayIso(), pill: "pill-slate", pl: "EGX" });
    document.getElementById("home-insights").innerHTML = ins.slice(0, 5).map((x) => `
      <button class="ins-item" data-tab="report">
        <div style="min-width:0"><div class="ins-title">${x.t}</div><div class="ins-date">${x.d}</div></div>
        <span class="pill ${x.pill}">${x.pl}</span>
      </button>
    `).join("");
  }

  function renderToolsDirectory() {
    const groups = [
      { c: "c0", ico: "📊", t: isAr() ? "الأسواق والسيولة" : "Markets & Flow", items: [[isAr()?"نبض السوق":"Market Pulse","home"],[isAr()?"الخريطة الحرارية":"Heatmap","heatmap"],[isAr()?"الصاعدون والهابطون":"Gainers & Losers","screener"],[isAr()?"الشارتات":"Charts","charts"]] },
      { c: "c2", ico: "🏆", t: isAr() ? "أفضل الفرص والفاحص" : "Picks & Screener", items: [[isAr()?"أفضل 5 أسهم":"Top 5 Picks","top5"],[isAr()?"فاحص كل الأسهم":"All Stocks Screener","screener"],[isAr()?"سهم/قطاع فقط":"Sector Diversified","top5"],[isAr()?"فلتر الشريعة EGX33":"Shariah EGX33","screener"]] },
      { c: "c3", ico: "💼", t: isAr() ? "المحفظة والعمولات" : "Portfolio & Fees", items: [[isAr()?"محفظتي وصفقاتي":"My Portfolio","journal"],[isAr()?"تتبع T+2 و DCA":"T+2 & DCA","journal"],[isAr()?"تقرير ما بعد الجلسة":"Daily Report","report"],[isAr()?"سجل الأداء الحقيقي":"Track Record","report"]] },
    ];
    document.getElementById("home-tools-dir").innerHTML = groups.map((g) => `
      <div class="td-card">
        <div class="td-head ${g.c}"><span class="ct-t">${g.ico} ${g.t}</span></div>
        <div class="td-links">${g.items.map(([lbl, tab]) => `<button class="td-link" data-tab="${tab}">← ${lbl}</button>`).join("")}</div>
      </div>
    `).join("");
  }

  // ================= 2. TOP 5 PICKS =================
  function renderTop5() {
    const top5 = lastResult.top5;
    const totalAlloc = top5.reduce((s, x) => s + x.orderVal + x.buyFee, 0);
    const totalFees = top5.reduce((s, x) => s + x.roundTripFeeEst, 0);
    const totalRisk = top5.reduce((s, x) => s + x.netLossSL, 0);
    const remCash = Math.max(0, state.capital - totalAlloc);

    document.getElementById("top5-portfolio-kpi").innerHTML = `
      <div class="kpi-box"><div class="k-l">${isAr() ? "المخصص (5 أسهم)" : "Allocated (5)"}</div><div class="k-v ltr">${fmtInt(totalAlloc)}</div><div class="k-s ltr">${((totalAlloc/state.capital)*100).toFixed(0)}%</div></div>
      <div class="kpi-box"><div class="k-l">${isAr() ? "الكاش المتبقي" : "Cash Remaining"}</div><div class="k-v ltr up-txt">${fmtInt(remCash)}</div><div class="k-s ltr">${((remCash/state.capital)*100).toFixed(0)}%</div></div>
      <div class="kpi-box"><div class="k-l">${isAr() ? "أقصى خسارة (SL)" : "Max SL Loss"}</div><div class="k-v ltr dn-txt">-${fmtInt(totalRisk)}</div><div class="k-s ltr">${((totalRisk/state.capital)*100).toFixed(2)}%</div></div>
      <div class="kpi-box"><div class="k-l">${isAr() ? "عمولات Thndr" : "Thndr Fees"}</div><div class="k-v ltr" style="color:var(--blue)">${fmtInt(totalFees)}</div><div class="k-s">${isAr() ? "بيع وشراء" : "Round-trip"}</div></div>
    `;

    const secCnt = {};
    top5.forEach((s) => { secCnt[sectorLabel(s.sectorKey)] = (secCnt[sectorLabel(s.sectorKey)] || 0) + 1; });
    const warns = Object.entries(secCnt).filter(([, c]) => c >= 2).map(([k, c]) => `${k} (${c})`);
    const diffHtml = ((dailyReport.entered || []).length || (dailyReport.exited || []).length)
      ? `<div class="alert-item" style="margin-bottom:10px">🔄 <strong>${isAr() ? "إيه اللي اتغير من إمبارح؟" : "Changed since yesterday:"}</strong> ${(dailyReport.entered||[]).length?`<span class="up-txt">🟢 ${isAr()?"دخل:":"In:"} ${dailyReport.entered.join(", ")}</span> `:""}${(dailyReport.exited||[]).length?`<span class="dn-txt">• 🔴 ${isAr()?"خرج:":"Out:"} ${dailyReport.exited.join(", ")}</span>`:""}</div>`
      : "";
    const corpCount = lastResult.all.filter((x) => x.corpActionFlag).length;
    const corpBanner = corpCount ? `<div class="alert-item dn" style="margin-bottom:10px">🛑 <strong>${isAr() ? "تنبيه إجراء رأسمالي:" : "Corp action alert:"}</strong> ${corpCount} ${isAr() ? "سهم تجاوز الحد السعري (±20%) وتم استبعاده من الترشيحات لحين تعديل بياناته الفنية." : "stock(s) exceeded ±20% limit and were excluded."}</div>` : "";
    document.getElementById("top5-warnings").innerHTML = diffHtml + corpBanner + (warns.length
      ? `<div class="alert-item warn" style="margin-bottom:12px">⚠️ <strong>${isAr() ? "تنبيه تركّز قطاعي:" : "Sector concentration:"}</strong> ${warns.join(" • ")} — ${isAr() ? "يمكنك تفعيل زر «سهم/قطاع فقط» أعلاه." : "Enable '1 / Sector Only' above."}</div>`
      : "");

    document.getElementById("top5-cards").innerHTML = top5.map((s, idx) => {
      const [abg, afg] = avColors(s.ticker);
      const ts = s.tradeStatus || C.getTradeStatus(s);
      const tsPill = ts.code === "buy_now" ? "pill-up" : ts.code === "invalidated" ? "pill-dn" : ts.code === "near_tp" ? "pill-blue" : "pill-amber";
      const tsIco = ts.code === "buy_now" ? "✅" : ts.code === "invalidated" ? "🛑" : ts.code === "near_tp" ? "🎯" : "⏳";
      return `<article class="t5-card fade-in">
        <div class="t5-top">
          <div class="t5-ident">
            <span class="rank-badge">#${idx+1}</span>
            <span class="av" style="background:${abg};color:${afg}">${s.ticker.slice(0,2)}</span>
            <div style="min-width:0">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span class="font-mono" style="font-size:16px;font-weight:800;color:var(--navy)">${s.ticker}</span>
                <strong style="font-size:14.5px">${stockName(s)}</strong>
                <span class="pill ${tsPill}">${tsIco} ${isAr()?ts.ar:ts.en}</span>
                ${s.shariah ? `<span class="pill pill-up">☪ ${isAr()?"شرعي":"Shariah"}</span>` : ""}
                ${s.anomalies?.length ? `<span class="pill pill-warn" title="${s.anomalies.map(a=>a[state.lang]).join(' | ')}">⚠️ ${isAr()?"تحقق":"Check"}</span>` : ""}
              </div>
              <div class="chip-row" style="margin-top:5px">
                <span class="pill pill-slate">${sectorLabel(s.sectorKey)}</span>
                <span class="pill pill-slate">${fxLabel(s.fxExposure)}</span>
                ${s.rs1M != null ? `<span class="pill ${s.rs1M>=0?"pill-up":"pill-warn"} font-mono ltr">RS1M ${fmtSignedPct(s.rs1M,1)}</span>` : ""}
                ${s.earningsNextDate ? `<span class="pill pill-indigo font-mono">📅 ${isAr()?"نتائج:":"Earn:"} ${s.earningsNextDate}</span>` : ""}
              </div>
            </div>
          </div>
          <div class="t5-price-grp">
            <div style="text-align:end">
              <div class="font-mono ltr" style="font-size:19px;font-weight:800;color:var(--navy)">${fmt(s.close)} <span style="font-size:11px;color:var(--muted)">${s.currency}</span></div>
              <div class="font-mono ltr ${(s.change||0)>=0?"up-txt":"dn-txt"}" style="font-size:12px;font-weight:700">${fmtSignedPct(s.change,2)} • ${fmtM(s.avgVal30)}/d</div>
            </div>
            ${ringSvg(s.totalScore)}
          </div>
        </div>

        <div class="t5-mid">
          <div style="display:flex;flex-direction:column;gap:8px;font-size:12px">
            <div style="display:flex;justify-content:space-between"><span class="muted">${isAr()?"أساسي":"Fund"} (${s.fAvailCount}/8)</span><span class="font-mono" style="font-weight:800">${s.fundScore.toFixed(1)}</span></div>
            <div class="prog-bar"><div class="prog-fill" style="width:${C.clamp(s.fundScore,0,100)}%;background:#1e6fd9"></div></div>
            <div style="display:flex;justify-content:space-between"><span class="muted">${isAr()?"فني + RS":"Tech + RS"}</span><span class="font-mono" style="font-weight:800">${s.techScore.toFixed(1)}</span></div>
            <div class="prog-bar"><div class="prog-fill" style="width:${C.clamp(s.techScore,0,100)}%;background:#16a34a"></div></div>
            <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:4px;text-align:center">
              <div style="background:var(--surface-soft);border:1px solid var(--line2);border-radius:9px;padding:5px"><div style="font-size:10px" class="muted">P/E ${s.peSource?`<small>(${s.peSource})</small>`:""}</div><div class="font-mono ltr" style="font-weight:800">${s.pe!=null?fmt(s.pe,1):"—"}</div></div>
              <div style="background:var(--surface-soft);border:1px solid var(--line2);border-radius:9px;padding:5px"><div style="font-size:10px" class="muted">ROE ${s.roeSource?`<small>(${s.roeSource})</small>`:""}</div><div class="font-mono ltr ${s.roeExcess>=0?"up-txt":""}" style="font-weight:800">${s.roe!=null?fmt(s.roe,0)+"%":"—"}</div></div>
              <div style="background:var(--surface-soft);border:1px solid var(--line2);border-radius:9px;padding:5px"><div style="font-size:10px" class="muted">Div</div><div class="font-mono ltr" style="font-weight:800">${s.divYield!=null?fmt(s.divYield,1)+"%":"—"}</div></div>
              <div style="background:var(--surface-soft);border:1px solid var(--line2);border-radius:9px;padding:5px"><div style="font-size:10px" class="muted">RSI</div><div class="font-mono ltr" style="font-weight:800">${s.rsi!=null?fmt(s.rsi,0):"—"}</div></div>
            </div>
          </div>

          <div class="t5-levels">
            <div class="t5-lrow">
              <div><div class="muted">${isAr()?"منطقة الدخول":"Entry"}</div><div class="font-mono ltr" style="font-weight:800">${fmt(s.entryLow)}–${fmt(s.entryHigh)}</div></div>
              <div><div class="muted">SL</div><div class="font-mono ltr dn-txt" style="font-weight:800">${fmt(s.stopLoss)} (-${s.stopPct.toFixed(1)}%)</div></div>
              <div><div class="muted">TP1 (${s.tp1Source==="resistance"?(isAr()?"مقاومة":"Res"):"ATR"}) / TP2</div><div class="font-mono ltr up-txt" style="font-weight:800">${fmt(s.tp1)} / ${fmt(s.tp2)}</div></div>
              <div><div class="muted">R:R</div><div class="font-mono ltr ${s.rr1<1.3?"dn-txt":""}" style="font-weight:800">1:${s.rr1.toFixed(1)}</div></div>
            </div>
            <div class="t5-lrow t5-lrow-b">
              <div><div class="muted">${isAr()?"الكمية":"Qty"}</div><div class="font-mono" style="font-weight:800;color:var(--blue)">${fmtInt(s.shares)} ${isAr()?"سهم":"sh"}</div></div>
              <div><div class="muted">${isAr()?"القيمة":"Value"}</div><div class="font-mono ltr" style="font-weight:700">${fmtInt(s.orderVal)} (${s.allocPct.toFixed(0)}%)</div></div>
              <div><div class="muted">${isAr()?"عمولة / خسارة":"Fee / Loss"}</div><div class="font-mono ltr">${fmt(s.buyFee,0)} / <span class="dn-txt">-${fmtInt(s.netLossSL)}</span></div></div>
              <div><div class="muted">${isAr()?"صافي TP1":"Net TP1"}</div><div class="font-mono ltr up-txt" style="font-weight:800">+${fmtInt(s.netProfitTP1)}</div></div>
            </div>
          </div>
        </div>

        <div class="t5-why">
          <div><strong class="up-txt">✅ ${isAr()?"لماذا؟":"Why Selected"}</strong><ul>${s.reasons[state.lang].map(r=>`<li>${r}</li>`).join("")}</ul></div>
          <div><strong style="color:var(--amber)">⚠️ ${isAr()?"المخاطر والإلغاء":"Risks & Invalidation"}</strong><ul>${s.risks[state.lang].map(r=>`<li>${r}</li>`).join("")}</ul></div>
        </div>

        <div class="t5-acts">
          <button class="btn-blue btn-sm" data-act="detail" data-ticker="${s.ticker}">📊 ${isAr()?"الشارت والتفاصيل":"Chart & Details"}</button>
          <button class="btn-soft btn-sm" data-act="paper" data-ticker="${s.ticker}">+ ${isAr()?"أضف لمحفظتي":"Add to Portfolio"}</button>
          <button class="btn-ghost btn-sm" data-act="edit" data-ticker="${s.ticker}">✏️ ${isAr()?"تعديل البيانات":"Edit"}</button>
        </div>
      </article>`;
    }).join("") || `<div class="card" style="padding:28px;text-align:center">
      <div style="font-size:28px;margin-bottom:6px">⏸</div>
      <h3 style="margin:0 0 6px;font-size:18px;color:var(--navy)">${isAr() ? "مفيش فرصة النهارده" : "No actionable opportunity today"}</h3>
      <p style="margin:0;color:var(--muted);font-size:13px">${isAr() ? "لا يوجد سهم يحقق جميع شروط الدخول الآن معاً (تقييم ≥ 65، تغطية أساسية ≥ 75%، سيولة ≥ 10M، عائد/مخاطرة ≥ 1:1.5، وداخل منطقة الدخول). خليك في الكاش وراقب القائمة بالأسفل." : "No stock currently passes all buy gates together (score ≥ 65, coverage ≥ 75%, liquidity ≥ 10M, R:R ≥ 1.5, inside entry zone). Stay in cash and monitor the watchlist below."}</p>
    </div>`;

    const wlEl = document.getElementById("top5-watchlist");
    if (wlEl) {
      const topSet = new Set(top5.map((x) => x.ticker));
      const wlOnly = (lastResult.watchlist || []).filter((x) => !topSet.has(x.ticker));
      wlEl.innerHTML = wlOnly.length ? `<div class="card" style="padding:18px">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px">
          <strong style="font-size:16px">👀 ${isAr() ? "قائمة المراقبة (أعلى تقييم — ليست للشراء الآن)" : "Watchlist (Top Scored — Not Buy Now)"}</strong>
          <span class="pill pill-amber">${isAr() ? "انتظر تحقق الشروط" : "Wait for gates"}</span>
        </div>
        <div class="tbl-wrap"><table class="egx-tbl"><thead><tr>
          <th>${isAr()?"السهم":"Stock"}</th><th class="num">${isAr()?"التقييم":"Score"}</th><th class="num">${isAr()?"التغطية":"Cov"}</th>
          <th class="num">${isAr()?"السعر":"Price"}</th><th class="num">${isAr()?"الدخول":"Entry"}</th><th class="num">R:R</th>
          <th>${isAr()?"سبب الانتظار":"Why Waiting"}</th>
        </tr></thead><tbody>${wlOnly.map((s) => {
          const ts = s.tradeStatus || C.getTradeStatus(s);
          return `<tr>
            <td><button class="font-mono" style="font-weight:800;color:var(--blue)" data-act="detail" data-ticker="${s.ticker}">${s.ticker}</button> <span class="muted" style="font-size:11px">${stockName(s)}</span></td>
            <td class="num font-mono ltr"><strong>${s.totalScore.toFixed(1)}</strong></td>
            <td class="num font-mono ltr">${s.fAvailCount}/8</td>
            <td class="num font-mono ltr">${fmt(s.close)}</td>
            <td class="num font-mono ltr">${fmt(s.entryLow)}–${fmt(s.entryHigh)}</td>
            <td class="num font-mono ltr ${s.rr1<1.5?"dn-txt":""}">1:${s.rr1.toFixed(2)}</td>
            <td><span class="pill pill-amber" style="font-size:10.5px">${isAr()?ts.ar:ts.en}</span></td>
          </tr>`;
        }).join("")}</tbody></table></div>
      </div>` : "";
    }
  }

  // ================= 3. INTERACTIVE HEATMAP =================
  function heatBg(chg) {
    const v = Number(chg || 0);
    if (v >= 3.5) return "#15803d";
    if (v >= 2) return "#16a34a";
    if (v >= 0.8) return "#22c55e";
    if (v >= 0.25) return "#4ade80";
    if (v > -0.25) return "#e2e8f0";
    if (v > -0.8) return "#f87171";
    if (v > -2) return "#ef4444";
    if (v > -3.5) return "#dc2626";
    return "#991b1b";
  }

  function renderHeatmap() {
    const q = C.normAr(state.hmSearch);
    const list = lastResult.all.filter((s) => {
      if (state.hmFilter === "EGX30" && !(s.indices || []).includes("EGX30")) return false;
      if (state.hmFilter === "EGX70" && !(s.indices || []).includes("EGX70")) return false;
      if (state.hmFilter === "SHARIAH" && !s.shariah) return false;
      if (state.hmFilter === "UP" && (s.change || 0) <= 0) return false;
      if (state.hmFilter === "DOWN" && (s.change || 0) >= 0) return false;
      if (q && !C.normAr(s.ticker + " " + s.nameAr + " " + s.nameEn).includes(q)) return false;
      return true;
    }).sort((a, b) => (b.change || 0) - (a.change || 0));

    const up = list.filter((x) => (x.change || 0) > 0).length;
    const dn = list.filter((x) => (x.change || 0) < 0).length;
    document.getElementById("hm-stats").textContent = `${list.length} ${isAr()?"سهم":"stocks"} • ▲ ${up} ${isAr()?"صاعد":"up"} • ▼ ${dn} ${isAr()?"هابط":"down"}`;

    const tile = (s) => `<button class="hm-tile ${Math.abs(s.change||0)<0.25?"neutral":""}" style="background:${heatBg(s.change)}" data-act="detail" data-ticker="${s.ticker}">
      <span class="hm-tk">${s.ticker}</span>
      <span class="hm-nm">${stockName(s)}</span>
      <span class="hm-chg ltr">${fmtSignedPct(s.change, 2)}</span>
    </button>`;

    const box = document.getElementById("heatmap-container");
    if (!state.hmBySector) {
      box.innerHTML = `<div class="hm-grid">${list.map(tile).join("")}</div>`;
      return;
    }
    const groups = {};
    list.forEach((s) => { (groups[s.sectorKey] = groups[s.sectorKey] || []).push(s); });
    const sorted = Object.entries(groups).sort((a, b) => b[1].length - a[1].length);
    box.innerHTML = sorted.map(([k, arr]) => {
      const avg = arr.reduce((a, x) => a + (x.change || 0), 0) / arr.length;
      return `<div class="hm-sec-grp">
        <div class="hm-sec-h"><span>${sectorLabel(k)} <span class="muted">(${arr.length})</span></span><span class="font-mono ltr ${avg>=0?"up-txt":"dn-txt"}">${fmtSignedPct(avg, 2)}</span></div>
        <div class="hm-grid">${arr.map(tile).join("")}</div>
      </div>`;
    }).join("");
  }

  // ================= 4. SCREENER TABLE =================
  function escHtml(v) {
    return String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[ch]));
  }

  function renderScreener() {
    syncTrendToggleUI();
    const bannerEl = document.getElementById("screener-trend-banner");
    const unavailEl = document.getElementById("screener-trend-unavail");
    const q = C.normAr(state.search);

    if (state.trendFollowingMode) {
      const rows = lastResult.all.filter((s) => {
        if (state.egpOnly && s.currency !== "EGP") return false;
        if (state.universe !== "ALL" && !(s.indices || []).includes(state.universe)) return false;
        if (state.sector !== "ALL" && s.sectorKey !== state.sector) return false;
        if (state.fx !== "ALL" && s.fxExposure !== state.fx) return false;
        if (state.shariahOnly && !s.shariah) return false;
        if (state.scrPreset === "SHARIAH" && !s.shariah) return false;
        if (state.scrPreset === "DIV" && !(s.divYield && s.divYield >= 4 && s.divYield <= 15)) return false;
        if (state.scrPreset === "USD" && !(s.fxExposure === "usd_exporter" || s.fxExposure === "commodity")) return false;
        if (state.scrPreset === "VALUE" && !(s.pe && s.pe > 0 && s.pe <= 10)) return false;
        if (q && !C.normAr(`${s.ticker} ${s.nameAr} ${s.nameEn} ${sectorLabel(s.sectorKey)}`).includes(q)) return false;
        return true;
      });
      const hasTfData = Boolean(trendData && trendData.stocks && typeof trendData.stocks === "object" && Object.keys(trendData.stocks).length > 0);
      const tfStocks = hasTfData ? trendData.stocks : {};
      const minBars = Number(trendData?.minBarsRequired) || 300;
      const idx = trendData?.index || null;
      const allTfEntries = Object.entries(tfStocks);
      const availCount = trendData?.summary?.availableCount ?? allTfEntries.filter(([, v]) => v && v.available).length;
      const unavailCount = trendData?.summary?.unavailableCount ?? allTfEntries.filter(([, v]) => !v || !v.available).length;
      const totalPassedAll = trendData?.summary?.passedCount ?? allTfEntries.filter(([, v]) => v && v.available && v.passed).length;

      const idxPill = idx && idx.available && idx.close != null && idx.ema100 != null
        ? (idx.aboveEma100
          ? `<span class="pill pill-up">${isAr() ? "المؤشر" : "Index"}: <span class="font-mono ltr">${fmt(idx.close, 2)} &gt; EMA100 (${fmt(idx.ema100, 2)})</span> ✅</span>`
          : `<span class="pill pill-dn">${isAr() ? "المؤشر" : "Index"}: <span class="font-mono ltr">${fmt(idx.close, 2)} &lt; EMA100 (${fmt(idx.ema100, 2)})</span> ❌ ${isAr() ? "تحت EMA100" : "Below EMA100"}</span>`)
        : `<span class="pill pill-slate">${isAr() ? "المؤشر: غير متاح" : "Index: Unavailable"}</span>`;

      const covNote = hasTfData
        ? (isAr()
          ? `متاح ≥ ${minBars} جلسة: ${availCount} سهم • غير متاح (< ${minBars} جلسة): ${unavailCount} سهم${trendData.lastDate ? ` • آخر جلسة: ${escHtml(trendData.lastDate)}` : ""}`
          : `Available ≥ ${minBars} bars: ${availCount} • Unavailable (< ${minBars} bars): ${unavailCount}${trendData.lastDate ? ` • Last date: ${escHtml(trendData.lastDate)}` : ""}`)
        : (isAr()
          ? `بيانات تريند فولوينج غير متاحة حالياً (تتطلب ≥ ${minBars} جلسة معدّلة).`
          : `Trend Following data currently unavailable (requires ≥ ${minBars} adjusted sessions).`);

      const rules = isAr()
        ? [
          "1) Close > EMA20 > EMA50 > EMA100",
          "2) صعود EMA100 عن 20 جلسة",
          "3) اختراق أعلى High لـ 55 جلسة سابقة",
          "4) حجم التداول ≥ 1.5× متوسط 20 جلسة قبلها",
          "5) السيولة ≥ 10M ج.م",
          "6) المؤشر فوق EMA100",
          "7) بدون إجراء رأسمالي",
        ]
        : [
          "1) Close > EMA20 > EMA50 > EMA100",
          "2) EMA100 rising vs 20 bars ago",
          "3) Breakout above prior 55-bar High",
          "4) Volume ≥ 1.5× prior 20-bar avg",
          "5) Liquidity ≥ 10M EGP",
          "6) Index above EMA100",
          "7) No corporate action",
        ];

      if (bannerEl) {
        bannerEl.classList.remove("hidden");
        bannerEl.innerHTML = `<div class="tf-banner">
          <div class="tf-disclaimer">
            <span>⚠️ ${isAr() ? "فرز فقط، ربحيته لم تثبت — لا توجد إشارة شراء" : "Screen only, profitability unproven — NO buy signal"}</span>
            <span class="pill pill-slate" style="font-size:11px">${isAr() ? "متوسطات EMA فقط • ≥ 300 جلسة" : "EMA only • ≥ 300 bars"}</span>
          </div>
          <div class="tf-status-row">
            ${idxPill}
            <span class="pill pill-blue font-mono">${escHtml(covNote)}</span>
          </div>
          ${idx && idx.labelAr ? `<div class="tf-source-note">${escHtml(idx.labelAr)}${idx.lastDate ? ` (${escHtml(idx.lastDate)})` : ""}</div>` : ""}
          <ul class="tf-rules-list">${rules.map((r) => `<li class="tf-rule-chip">${escHtml(r)}</li>`).join("")}</ul>
        </div>`;
      }

      let scopeUnavail = 0;
      let scopeFailed = 0;
      const passedRows = [];
      rows.forEach((s) => {
        const tf = tfStocks[s.ticker];
        if (!tf || !tf.available) scopeUnavail++;
        else if (tf.passed) passedRows.push({ s, tf });
        else scopeFailed++;
      });

      const tfSortKeys = ["ticker", "tfClose", "tfVolRatio", "tfDistHigh55", "tfTrailingStop"];
      const sk = tfSortKeys.includes(state.sortKey) ? state.sortKey : "tfVolRatio";
      const dir = state.sortDir === "asc" ? 1 : -1;
      const tfValOf = (item, k) => {
        if (k === "ticker") return item.s.ticker;
        if (k === "tfClose") return item.tf.close;
        if (k === "tfVolRatio") return item.tf.volRatio;
        if (k === "tfDistHigh55") return item.tf.distHigh55Pct;
        if (k === "tfTrailingStop") return item.tf.trailingStop3Atr;
        return item.tf.volRatio;
      };
      passedRows.sort((a, b) => {
        const va = tfValOf(a, sk), vb = tfValOf(b, sk);
        if (va == null && vb == null) return 0;
        if (va == null) return 1;
        if (vb == null) return -1;
        return (typeof va === "string" ? va.localeCompare(vb) : va - vb) * dir;
      });

      document.getElementById("screener-count").textContent = `${passedRows.length}`;
      const tfCols = [
        ["ticker", isAr() ? "السهم" : "Stock", false],
        ["tfClose", isAr() ? "آخر إغلاق" : "Last Close", true],
        ["tfVolRatio", isAr() ? "نسبة الحجم للمتوسط" : "Vol / 20d Avg", true],
        ["tfDistHigh55", isAr() ? "البعد عن أعلى 55 جلسة" : "Dist vs 55d High", true],
        ["tfTrailingStop", isAr() ? "وقف متحرك مقترح (أعلى إغلاق − 3×ATR)" : "Suggested Trailing Stop (MaxClose − 3×ATR)", true],
        ["", isAr() ? "الحالة" : "Status", false],
      ];
      document.getElementById("screener-thead").innerHTML = `<tr>${tfCols.map(([k, l, num]) => `<th class="${num ? "num" : ""}" ${k ? `style="cursor:pointer" data-sort="${k}"` : ""}>${l}${sk === k ? (state.sortDir === "asc" ? " ↑" : " ↓") : ""}</th>`).join("")}</tr>`;

      if (passedRows.length === 0) {
        let emptyReason = "";
        if (!hasTfData) {
          emptyReason = isAr()
            ? `بيانات تريند فولوينج غير متاحة حالياً (تتطلب ≥ ${minBars} جلسة معدّلة).`
            : `Trend Following data is not available yet (requires ≥ ${minBars} adjusted sessions).`;
        } else if (idx && idx.available && !idx.aboveEma100) {
          emptyReason = isAr()
            ? `المؤشر حالياً تحت EMA100 (${fmt(idx.close, 2)} مقابل ${fmt(idx.ema100, 2)})، لذلك لم يستوفِ أي سهم شرط اتجاه المؤشر.`
            : `Index is currently below EMA100 (${fmt(idx.close, 2)} vs ${fmt(idx.ema100, 2)}), so no stock passes the index filter.`;
        } else if (idx && !idx.available) {
          emptyReason = isAr()
            ? `بيانات المؤشر غير متاحة حالياً (< ${minBars} جلسة).`
            : `Index history is unavailable (< ${minBars} bars).`;
        } else if (totalPassedAll > 0 && rows.length < lastResult.all.length) {
          emptyReason = isAr()
            ? `يوجد ${totalPassedAll} سهم مستوفٍ لشروط تريند فولوينج إجمالاً، لكن الفلاتر النشطة حالياً (البحث / القطاع / الفلتر الجاهز) أخفتها.`
            : `${totalPassedAll} stock(s) pass Trend Following overall, but active screener filters hid them.`;
        } else {
          emptyReason = isAr()
            ? `ضمن النطاق الحالي (${rows.length} سهم): غير مستوفي ${scopeFailed} سهم • غير متاح (< ${minBars} جلسة): ${scopeUnavail} سهم.`
            : `In current scope (${rows.length} stocks): ${scopeFailed} failed rules • ${scopeUnavail} unavailable (< ${minBars} bars).`;
        }
        document.getElementById("screener-tbody").innerHTML = `<tr><td colspan="6" class="tf-empty-cell">
          <div class="tf-empty-title">${isAr() ? "لا توجد أسهم مستوفية" : "No qualifying stocks"}</div>
          <div class="tf-empty-sub">${escHtml(emptyReason)}</div>
        </td></tr>`;
      } else {
        document.getElementById("screener-tbody").innerHTML = passedRows.map(({ s, tf }) => {
          const [abg, afg] = avColors(s.ticker);
          const volTxt = tf.volRatio != null && Number.isFinite(Number(tf.volRatio)) ? `${Number(tf.volRatio).toFixed(2)}x` : "—";
          const distPct = tf.distHigh55Pct;
          const distCls = (distPct || 0) >= 0 ? "up-txt" : "dn-txt";
          const stopTitle = `HighestClose55: ${fmtPx(tf.highestClose55)} | ATR14: ${fmtPx(tf.atr14)}`;
          const highTitle = `High55: ${fmtPx(tf.high55)}`;
          return `<tr>
            <td><button style="display:flex;align-items:center;gap:8px;text-align:start" data-act="detail" data-ticker="${s.ticker}">
              <span class="av" style="background:${abg};color:${afg}">${s.ticker.slice(0, 2)}</span>
              <span><strong class="font-mono">${s.ticker}</strong>${s.shariah ? " ☪" : ""}<div style="font-size:11px;color:var(--muted)">${stockName(s)}</div></span>
            </button></td>
            <td class="num font-mono ltr"><strong>${fmtPx(tf.close)}</strong></td>
            <td class="num font-mono ltr up-txt"><strong>${volTxt}</strong></td>
            <td class="num font-mono ltr ${distCls}" title="${escHtml(highTitle)}"><strong>${fmtSignedPct(distPct, 2)}</strong></td>
            <td class="num font-mono ltr" title="${escHtml(stopTitle)}"><strong>${fmtPx(tf.trailingStop3Atr)}</strong></td>
            <td><span class="pill pill-indigo" style="font-size:10.5px;white-space:nowrap">${isAr() ? "مستوفي الفرز (غير مثبت)" : "Screen Pass (Unproven)"}</span></td>
          </tr>`;
        }).join("");
      }

      if (unavailEl) {
        if (hasTfData) {
          const seenTk = new Set();
          const unavailList = [];
          const pushUnavail = (tk, stockObj, tf) => {
            if (seenTk.has(tk)) return;
            seenTk.add(tk);
            if (q) {
              const hay = stockObj
                ? `${tk} ${stockObj.nameAr} ${stockObj.nameEn} ${sectorLabel(stockObj.sectorKey)}`
                : tk;
              if (!C.normAr(hay).includes(q)) return;
            }
            unavailList.push({
              ticker: tk,
              name: stockObj ? stockName(stockObj) : tk,
              barsCount: tf && tf.barsCount != null ? tf.barsCount : 0,
              reason: (tf && tf.reasonAr) ? tf.reasonAr : (isAr() ? `غير متاح (أقل من ${minBars} جلسة)` : `Unavailable (< ${minBars} bars)`),
            });
          };
          lastResult.all.forEach((s) => {
            const tf = tfStocks[s.ticker];
            if (!tf || !tf.available) pushUnavail(s.ticker, s, tf);
          });
          allTfEntries.forEach(([tk, tf]) => {
            if (!tf || !tf.available) pushUnavail(tk, lastResult.allMap[tk], tf);
          });
          unavailList.sort((a, b) => a.ticker.localeCompare(b.ticker));

          if (unavailList.length > 0) {
            unavailEl.classList.remove("hidden");
            const autoOpen = Boolean(q && passedRows.length === 0);
            unavailEl.innerHTML = `<details class="card journal-sec"${autoOpen ? " open" : ""}>
              <summary>
                <span class="journal-sec-title">⏳ ${isAr() ? `أسهم غير متاح (< ${minBars} جلسة)` : `Unavailable stocks (< ${minBars} bars)`}</span>
                <span class="journal-sec-meta">
                  <span class="pill pill-slate font-mono">${unavailList.length}</span>
                  <span class="journal-sec-chev">▾</span>
                </span>
              </summary>
              <div class="journal-sec-body">
                <p style="margin:0 0 10px;font-size:12px;color:var(--muted)">${isAr() ? `الأسهم التالية لها أقل من ${minBars} جلسة تاريخية معدّلة، لذا تظهر «غير متاح» بدون أي تعويض بمتوسطات أو مؤشرات بديلة.` : `The following stocks have fewer than ${minBars} adjusted daily sessions and show "Unavailable" with no substituted indicators.`}</p>
                <div class="tf-unavail-grid">${unavailList.map((u) => `<div class="tf-unavail-item" title="${escHtml(u.reason)}">
                  <div style="min-width:0">
                    <div><strong class="font-mono">${escHtml(u.ticker)}</strong> <span class="font-mono muted" style="font-size:10.5px">(${u.barsCount}/${minBars})</span></div>
                    <div class="tf-unavail-name">${escHtml(u.name)}</div>
                  </div>
                  <span class="pill pill-slate" style="font-size:10.5px;flex-shrink:0">${isAr() ? "غير متاح" : "Unavailable"}</span>
                </div>`).join("")}</div>
              </div>
            </details>`;
          } else {
            unavailEl.classList.add("hidden");
            unavailEl.innerHTML = "";
          }
        } else {
          unavailEl.classList.add("hidden");
          unavailEl.innerHTML = "";
        }
      }
      return;
    }

    if (bannerEl) { bannerEl.classList.add("hidden"); bannerEl.innerHTML = ""; }
    if (unavailEl) { unavailEl.classList.add("hidden"); unavailEl.innerHTML = ""; }

    let rows = (state.showOnlyEligible ? lastResult.eligible : lastResult.all).filter((s) => {
      if (state.scrPreset === "STAGE2" && !(s.sma50 && s.sma200 && s.close > s.sma50 && s.close > s.sma200)) return false;
      if (state.scrPreset === "SHARIAH" && !s.shariah) return false;
      if (state.scrPreset === "DIV" && !(s.divYield && s.divYield >= 4 && s.divYield <= 15)) return false;
      if (state.scrPreset === "USD" && !(s.fxExposure === "usd_exporter" || s.fxExposure === "commodity")) return false;
      if (state.scrPreset === "VALUE" && !(s.pe && s.pe > 0 && s.pe <= 10)) return false;
      if (q && !C.normAr(`${s.ticker} ${s.nameAr} ${s.nameEn} ${sectorLabel(s.sectorKey)}`).includes(q)) return false;
      return true;
    });

    const sk = String(state.sortKey || "").startsWith("tf") ? "totalScore" : state.sortKey;
    const dir = state.sortDir === "asc" ? 1 : -1;
    rows.sort((a, b) => {
      const va = a[sk], vb = b[sk];
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      return (typeof va === "string" ? va.localeCompare(vb) : va - vb) * dir;
    });

    document.getElementById("screener-count").textContent = `${rows.length}`;
    const cols = [
      ["ticker", isAr()?"السهم":"Stock", false],
      ["close", isAr()?"السعر":"Price", true],
      ["change", isAr()?"التغير":"Chg %", true],
      ["", isAr()?"الحالة":"Status", false],
      ["avgVal30", isAr()?"السيولة":"Turnover", true],
      ["pe", "P/E", true],
      ["roe", "ROE", true],
      ["divYield", "Div %", true],
      ["rsi", "RSI", true],
      ["rs1M", "RS 1M", true],
      ["totalScore", isAr()?"التقييم":"Score", true],
      ["", isAr()?"إجراء":"Act", false],
    ];
    document.getElementById("screener-thead").innerHTML = `<tr>${cols.map(([k, l, num]) => `<th class="${num?"num":""}" ${k?`style="cursor:pointer" data-sort="${k}"`:""}>${l}${sk===k?(state.sortDir==="asc"?" ↑":" ↓"):""}</th>`).join("")}</tr>`;
    document.getElementById("screener-tbody").innerHTML = rows.map((s) => {
      const [abg, afg] = avColors(s.ticker);
      const ts = s.tradeStatus || C.getTradeStatus(s);
      const tsPill = ts.code === "buy_now" ? "pill-blue" : ts.code === "invalidated" ? "pill-dn" : ts.code === "near_tp" ? "pill-slate" : "pill-amber";
      const tsShort = ts.code === "buy_now" ? (isAr()?"مستوفي":"Pass") : ts.code === "invalidated" ? (isAr()?"اتلغت":"Invalid") : ts.code === "near_tp" ? (isAr()?"قرب TP1":"TP1") : (isAr()?"استنى":"Wait");
      return `<tr>
        <td><button style="display:flex;align-items:center;gap:8px;text-align:start" data-act="detail" data-ticker="${s.ticker}">
          <span class="av" style="background:${abg};color:${afg}">${s.ticker.slice(0,2)}</span>
          <span><strong class="font-mono">${s.ticker}</strong>${s.shariah?" ☪":""}<div style="font-size:11px;color:var(--muted)">${stockName(s)}</div></span>
        </button></td>
        <td class="num font-mono ltr"><strong>${fmt(s.close)}</strong></td>
        <td class="num font-mono ltr ${(s.change||0)>=0?"up-txt":"dn-txt"}"><strong>${fmtSignedPct(s.change,2)}</strong></td>
        <td><span class="pill ${tsPill}" style="font-size:10.5px;white-space:nowrap" title="${isAr()?ts.ar:ts.en}">${tsShort}</span></td>
        <td class="num font-mono ltr">${fmtM(s.avgVal30)}</td>
        <td class="num font-mono ltr" ${s.peSource?`title="${s.peSource}"`:""}>${s.pe!=null?fmt(s.pe,1):"—"}</td>
        <td class="num font-mono ltr" ${s.roeSource?`title="${s.roeSource}"`:""}>${s.roe!=null?fmt(s.roe,0)+"%":"—"}</td>
        <td class="num font-mono ltr">${s.divYield!=null?fmt(s.divYield,1)+"%":"—"}</td>
        <td class="num font-mono ltr">${s.rsi!=null?fmt(s.rsi,0):"—"}</td>
        <td class="num font-mono ltr ${(s.rs1M||0)>=0?"up-txt":"dn-txt"}">${fmtSignedPct(s.rs1M,1)}</td>
        <td class="num font-mono ltr"><strong>${s.totalScore.toFixed(1)}</strong><span class="inline-bar"><span class="prog-fill" style="display:block;width:${C.clamp(s.totalScore,0,100)}%;background:${s.totalScore>=65?"#16a34a":s.totalScore>=50?"#1e6fd9":"#d97706"}"></span></span></td>
        <td><div class="chip-row" style="flex-wrap:nowrap"><button class="btn-soft btn-sm" data-act="detail" data-ticker="${s.ticker}">🔍</button><button class="btn-soft btn-sm" data-act="paper" data-ticker="${s.ticker}">＋</button></div></td>
      </tr>`;
    }).join("");
  }

  // ================= 5. FULL-PAGE CHARTS WORKSPACE =================
  function renderChartsWorkspace() {
    const sel = document.getElementById("chart-sym-select");
    const opts = [{ ticker: "EGX30", nameAr: "المؤشر الرئيسي EGX30", nameEn: "EGX30 Index" }, ...lastResult.all];
    if (sel.options.length !== opts.length) {
      sel.innerHTML = opts.map((x) => `<option value="${x.ticker}">${x.ticker} — ${isAr()?x.nameAr:x.nameEn}</option>`).join("");
    }
    sel.value = state.chartSym;
    document.querySelectorAll("#chart-quick-chips [data-csym]").forEach((b) => b.classList.toggle("active", b.dataset.csym === state.chartSym));
    document.querySelectorAll("#chart-tf-btns [data-tf]").forEach((b) => b.classList.toggle("active", b.dataset.tf === state.chartTf));

    const iframe = document.getElementById("main-chart-iframe");
    const wantSrc = `https://s.tradingview.com/widgetembed/?symbol=EGX:${encodeURIComponent(state.chartSym)}&interval=${encodeURIComponent(state.chartTf)}&theme=light&style=1&locale=${isAr()?"ar_AE":"en"}&allow_symbol_change=1&studies=MASimple%40tv-basicstudies&toolbar_bg=f8fafd`;
    if (iframe.getAttribute("src") !== wantSrc) iframe.setAttribute("src", wantSrc);

    const st = state.chartSym === "EGX30" ? snapshot.benchmark : lastResult.allMap[state.chartSym];
    document.getElementById("chart-meta-bar").innerHTML = st ? `
      <div class="chip-row">
        <strong class="font-mono">${state.chartSym}</strong>
        <span class="font-mono ltr" style="font-weight:800">${fmt(st.close)}</span>
        <span class="pill ${(st.change||0)>=0?"pill-up":"pill-dn"} font-mono ltr">${fmtSignedPct(st.change,2)}</span>
        <span class="pill pill-slate font-mono ltr">RSI ${fmt(st.rsi,1)}</span>
        <span class="pill pill-slate font-mono ltr">SMA50 ${fmt(st.sma50,1)}</span>
        <span class="pill pill-slate font-mono ltr">SMA200 ${fmt(st.sma200,1)}</span>
      </div>
      ${state.chartSym !== "EGX30" ? `<button class="btn-blue btn-sm" data-act="detail" data-ticker="${state.chartSym}">${isAr()?"خطة الدخول والتحليل الكامل ←":"Full analysis →"}</button>` : ""}
    ` : "";

    renderScatterAndSectors();
  }

  function renderScatterAndSectors() {
    const elig = lastResult.eligible;
    const topSet = new Set(lastResult.top5.map((x) => x.ticker));
    const W = 500, H = 260, p = 32;
    const xOf = (v) => p + (C.clamp(v, 0, 100) / 100) * (W - p * 2);
    const yOf = (v) => H - p - (C.clamp(v, 0, 100) / 100) * (H - p * 2);
    document.getElementById("scatter-container").innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">
      <rect x="${xOf(50)}" y="${p}" width="${xOf(100)-xOf(50)}" height="${yOf(50)-p}" fill="#e8f7ee" opacity="0.6"/>
      <line x1="${p}" y1="${yOf(50)}" x2="${W-p}" y2="${yOf(50)}" stroke="#cbd5e1" stroke-dasharray="4 4"/>
      <line x1="${xOf(50)}" y1="${p}" x2="${xOf(50)}" y2="${H-p}" stroke="#cbd5e1" stroke-dasharray="4 4"/>
      ${elig.map((s) => `<g style="cursor:pointer" data-act="detail" data-ticker="${s.ticker}"><circle cx="${xOf(s.fundScore).toFixed(1)}" cy="${yOf(s.techScore).toFixed(1)}" r="${topSet.has(s.ticker)?7:4.5}" fill="${topSet.has(s.ticker)?"#15803d":"#1e6fd9"}" opacity="${topSet.has(s.ticker)?0.95:0.6}"><title>${s.ticker} (${s.totalScore.toFixed(1)})</title></circle>${topSet.has(s.ticker)?`<text x="${xOf(s.fundScore).toFixed(1)}" y="${(yOf(s.techScore)-10).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="800" fill="#0a1f44" font-family="IBM Plex Mono,monospace">${s.ticker}</text>`:""}</g>`).join("")}
      <text x="${W/2}" y="${H-8}" text-anchor="middle" font-size="11" fill="#5b6478">${isAr()?"التحليل الأساسي":"Fundamental Score"}</text>
    </svg>`;

    const groups = {};
    elig.forEach((s) => { (groups[s.sectorKey] = groups[s.sectorKey] || []).push(s); });
    const rows = Object.entries(groups).map(([k, arr]) => ({ k, n: arr.length, avg: arr.reduce((a,x)=>a+x.totalScore,0)/arr.length, best: arr.sort((a,b)=>b.totalScore-a.totalScore)[0] })).sort((a,b)=>b.avg-a.avg);
    document.getElementById("sector-chart-container").innerHTML = rows.map((r) => `<div style="font-size:12px">
      <div style="display:flex;justify-content:space-between;margin-bottom:3px"><strong>${sectorLabel(r.k)} <span class="muted">(${r.n})</span></strong><span class="font-mono ltr">${r.avg.toFixed(1)} • <button style="color:var(--blue);font-weight:700" data-act="detail" data-ticker="${r.best.ticker}">${r.best.ticker}</button></span></div>
      <div class="prog-bar"><div class="prog-fill" style="width:${C.clamp(r.avg,0,100)}%;background:${r.avg>=62?"#16a34a":r.avg>=50?"#1e6fd9":"#d97706"}"></div></div>
    </div>`).join("");
  }

  // ================= 6. DAILY REPORT, TRACK RECORD, 3Y BACKTEST & NEWS =================
  function renderReportAndTrack() {
    const r = dailyReport;
    document.getElementById("daily-report-body").innerHTML = !r || !r.top5
      ? `<div class="card" style="padding:28px;text-align:center;color:var(--muted)">${isAr()?"لا يوجد تقرير يومي محفوظ بعد.":"No daily report yet."}</div>`
      : `<div class="card" style="padding:18px;margin-bottom:14px">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px">
            <div><strong style="font-size:16px">${isAr()?"تقرير الجلسة اليومية — إيه اللي اتغير من إمبارح؟":"Daily Session Report — What Changed"}</strong><div style="font-size:12px;color:var(--muted)">${r.generatedAt} ${r.prevGeneratedAt ? `• ${isAr()?"مقارنة بـ":"vs"} ${r.prevGeneratedAt}` : ""}</div></div>
            <div class="chip-row">
              <span class="pill pill-slate font-mono ltr">EGX30 ${r.benchmark?.close} (${fmtSignedPct(r.benchmark?.change,2)})</span>
              ${(r.entered||[]).length?`<span class="pill pill-up">🟢 ${isAr()?"دخل:":"In:"} ${r.entered.join(", ")}</span>`:""}
              ${(r.exited||[]).length?`<span class="pill pill-dn">🔴 ${isAr()?"خرج:":"Out:"} ${r.exited.join(", ")}</span>`:""}
            </div>
          </div>
          <div class="two-col">
            <div>
              ${(r.top5 || []).length ? (r.top5 || []).map((s) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid var(--line2);font-size:12.5px">
                <div><button style="font-weight:800;color:var(--blue)" class="font-mono ltr" data-act="detail" data-ticker="${s.ticker}">#${s.rank} ${s.ticker}</button> <span class="muted">${isAr()?s.nameAr:s.nameEn}</span>
                <div class="font-mono" style="font-size:11.5px;color:var(--muted)"><span class="ltr">${s.entryLow}–${s.entryHigh} • SL ${s.sl} • TP1 ${s.tp1} (1:${s.rr1})${s.rs1M!=null?` • RS1M ${fmtSignedPct(s.rs1M,1)}`:""}</span></div></div>
                <div class="font-mono ltr" style="text-align:end"><strong>${s.totalScore}</strong><div style="font-size:11px">${s.isNew?"🆕":s.rankDelta>0?`⬆️ +${s.rankDelta}`:s.rankDelta<0?`⬇️ ${s.rankDelta}`:"—"}</div></div>
              </div>`).join("") : `<div class="alert-item warn" style="margin-bottom:8px">⏸ <strong>${isAr()?"مفيش فرصة النهارده":"No buyable opportunity today"}</strong> — ${isAr()?"لا يوجد سهم يستوفي كل شروط الشراء الآن.":"No stock meets all buy gates now."}</div>`}
              ${(r.watchlist || []).filter(w => !(r.top5||[]).some(t => t.ticker === w.ticker)).slice(0, 4).length ? `<div style="font-size:12px;color:var(--muted);margin-top:8px"><strong>👀 ${isAr()?"مراقبة:":"Watchlist:"}</strong> ${(r.watchlist || []).filter(w => !(r.top5||[]).some(t => t.ticker === w.ticker)).slice(0, 4).map(w => `<span class="font-mono">${w.ticker}</span> (${w.totalScore})`).join(" • ")}</div>` : ""}
            </div>
            <div>
              <strong style="font-size:13.5px;display:block;margin-bottom:8px">🔔 ${isAr()?"تنبيهات الأهداف والوقف":"Price & SL Alerts"}</strong>
              ${(r.alerts || []).length ? r.alerts.slice(0,8).map((a) => `<div class="alert-item ${a.type==="sl_hit"?"dn":a.type==="tp1"||a.type==="tp2"?"up":"warn"}"><strong>${a.ticker}:</strong> ${a.msgAr}</div>`).join("") : `<div style="font-size:12.5px;color:var(--muted)">${isAr()?"لا توجد اختراقات حالية للوقف أو الأهداف.":"No active SL/TP alerts."}</div>`}
            </div>
          </div>
        </div>`;

    const tr = trackRecord || {};
    const sum = tr.summary || {};
    document.getElementById("track-record-body").innerHTML = `<div class="card" style="padding:18px">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px">
        <strong style="font-size:16px">📈 ${isAr()?"سجل الأداء الأمامي الحقيقي (محاكاة خطة الدخول والوقف والهدف)":"Real Forward Track Record (Entry / SL / TP Replay)"}</strong>
        <span class="pill pill-slate font-mono">${tr.sessionsRecorded || 0} ${isAr()?"جلسات مسجلة":"sessions"}</span>
      </div>
      ${tr.sampleWarning ? `<div class="alert-item warn" style="margin-bottom:12px">⚠️ <strong>${isAr()?"تنبيه إحصائي مهم:":"Sample warning:"}</strong> ${tr.sampleWarning}</div>` : ""}
      <div class="kpi-grid-4">
        <div class="kpi-box"><div class="k-l">${isAr()?"أقدم دفعة (غير متداخلة)":"Oldest Cohort Net"}</div><div class="k-v ltr ${(sum.oldestCohortReturnPct||0)>=0?"up-txt":"dn-txt"}">${sum.oldestCohortReturnPct!=null?fmtSignedPct(sum.oldestCohortReturnPct,2):"—"}</div><div class="k-s">${sum.oldestCohortDays||0} ${isAr()?"جلسة":"days"}</div></div>
        <div class="kpi-box"><div class="k-l">${isAr()?"عائد EGX30 نفس الفترة":"EGX30 Same Window"}</div><div class="k-v ltr">${sum.oldestCohortEgx30Pct!=null?fmtSignedPct(sum.oldestCohortEgx30Pct,2):"—"}</div></div>
        <div class="kpi-box"><div class="k-l">${isAr()?"تفوق فعلي (Alpha)":"Cumulative Alpha"}</div><div class="k-v ltr ${(sum.oldestCohortAlphaPct||0)>=0?"up-txt":"dn-txt"}">${sum.oldestCohortAlphaPct!=null?fmtSignedPct(sum.oldestCohortAlphaPct,2):"—"}</div></div>
        <div class="kpi-box"><div class="k-l">${isAr()?"تفوق على EGX30 (كل الدفعات)":"Beat EGX30 Rate"}</div><div class="k-v ltr">${sum.beatEgx30Pct!=null?fmt(sum.beatEgx30Pct,1)+"%":"—"}</div></div>
      </div>
      <div class="tbl-wrap"><table class="egx-tbl"><thead><tr><th>${isAr()?"التاريخ":"Date"}</th><th>${isAr()?"التوب 5":"Top 5"}</th><th class="num">${isAr()?"صافي الخطة":"Plan Net"}</th><th class="num">EGX30</th><th class="num">Alpha</th><th class="num">${isAr()?"حالة التنفيذ":"Exec"}</th></tr></thead><tbody>
        ${(tr.cohorts || []).map((c) => `<tr><td class="font-mono">${c.date}</td><td class="font-mono">${(c.picks||[]).join(", ")}</td><td class="num font-mono ltr ${c.top5NetPct>=0?"up-txt":"dn-txt"}">${c.status==="pending"?"—":fmtSignedPct(c.top5NetPct,2)}</td><td class="num font-mono ltr">${c.status==="pending"?"—":fmtSignedPct(c.egx30Pct,2)}</td><td class="num font-mono ltr ${c.alphaPct>=0?"up-txt":"dn-txt"}">${c.status==="pending"?`<span class="pill pill-slate">${isAr()?"تتبع":"Live"}</span>`:fmtSignedPct(c.alphaPct,2)}</td><td class="num font-mono" style="font-size:11px">${c.status==="pending"?"—":`TP:${c.tpHits||0} SL:${c.slHits||0} W:${c.waitingCount||0}`}</td></tr>`).join("")}
      </tbody></table></div>
    </div>`;

    renderBacktestAndNews();
  }

  function renderBacktestAndNews() {
    const bt = backtestData || {};
    const profs = bt.profiles || [];
    const eqC = bt.bestEquityCurve || [];
    const noRegC = bt.noRegimeCurve || [];
    const bnC = bt.bestBenchmarkCurve || [];
    let eqSvg = "";
    if (eqC.length >= 2 && bnC.length >= 2) {
      const vals = [...eqC.map(x=>x.value), ...noRegC.map(x=>x.value), ...bnC.map(x=>x.value)];
      const mn = Math.min(...vals), mx = Math.max(...vals), sp = Math.max(1, mx - mn);
      const W = 680, H = 200, px = 16, py = 26;
      const xOf = (i, n) => px + (i / (n - 1)) * (W - px * 2);
      const yOf = (v) => H - py - ((v - mn) / sp) * (H - py * 2);
      const dEq = eqC.map((p,i)=>`${i?"L":"M"}${xOf(i,eqC.length).toFixed(1)},${yOf(p.value).toFixed(1)}`).join(" ");
      const dNo = noRegC.length >= 2 ? noRegC.map((p,i)=>`${i?"L":"M"}${xOf(i,noRegC.length).toFixed(1)},${yOf(p.value).toFixed(1)}`).join(" ") : "";
      const dBn = bnC.map((p,i)=>`${i?"L":"M"}${xOf(i,bnC.length).toFixed(1)},${yOf(p.value).toFixed(1)}`).join(" ");
      eqSvg = `<svg viewBox="0 0 ${W} ${H}" dir="ltr" style="width:100%;height:auto;background:#f8fafd;border:1px solid var(--line2);border-radius:12px;margin-bottom:12px;direction:ltr;unicode-bidi:isolate">
        <path d="${dBn}" fill="none" stroke="#64748b" stroke-width="2" stroke-dasharray="4 4"/>
        ${dNo ? `<path d="${dNo}" fill="none" stroke="#d97706" stroke-width="2" stroke-dasharray="2 3"/>` : ""}
        <path d="${dEq}" fill="none" stroke="#1e6fd9" stroke-width="2.6" stroke-linecap="round"/>
        <text x="16" y="16" text-anchor="start" style="direction:ltr;unicode-bidi:isolate" font-size="10.2" font-weight="700" fill="#1e6fd9" font-family="IBM Plex Mono,monospace">● core.js + Regime</text>
        <text x="160" y="16" text-anchor="start" style="direction:ltr;unicode-bidi:isolate" font-size="10.2" font-weight="700" fill="#d97706" font-family="IBM Plex Mono,monospace">·· No Regime Filter</text>
        <text x="315" y="16" text-anchor="start" style="direction:ltr;unicode-bidi:isolate" font-size="10.2" font-weight="700" fill="#64748b" font-family="IBM Plex Mono,monospace">-- EGX30 Proxy (${bt.egx30ProxyReturnPct!=null?`+${bt.egx30ProxyReturnPct}%`:`${bt.universeCount} stk`})</text>
      </svg>`;
    }

    const rc = bt.regimeComparison || {};
    const rcRows = [rc.withoutFilter, rc.withFilter].filter(Boolean);
    const cal = bt.egx30ProxyCalibration || {};
    const gs = bt.gateSensitivity || [];

    document.getElementById("backtest-body").innerHTML = profs.length ? `<div class="card" style="padding:18px">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px">
        <strong style="font-size:16px">🧪 ${isAr()?"الاختبار التاريخي الحقيقي (يعمل بكود src/core.js الفعلي + TP1/BE/TP2)":"Real Historical Backtest (Actual src/core.js Engine + TP1/BE/TP2)"}</strong>
        <span class="pill pill-indigo font-mono ltr">${bt.startDate} → ${bt.endDate} (${bt.universeCount} EGP)</span>
      </div>
      <div class="alert-item warn" style="margin-bottom:12px">ℹ️ ${bt.limitation || ""}${cal.proxy2025Pct!=null?` • معايرة EGX30 Proxy: 2025=${fmtSignedPct(cal.proxy2025Pct,1)} (${cal.published2025Note}) | 2026=${fmtSignedPct(cal.proxy2026Pct,1)} (${cal.published2026Note}).`:""}</div>
      ${eqSvg}
      ${rcRows.length ? `<div style="font-weight:800;font-size:13.5px;margin:8px 0 6px">🛡️ ${isAr()?"مقارنة فلتر إيقاف الشراء في السوق الهابط (قبل vs بعد — بنفس كود core.js)":"Bear-Market Regime Filter Comparison (Before vs After)"}</div>
      <div class="tbl-wrap" style="margin-bottom:14px"><table class="egx-tbl"><thead><tr>
        <th>${isAr()?"الوضع":"Mode"}</th><th class="num">${isAr()?"العائد":"Return"}</th><th class="num">EGX30 Proxy</th>
        <th class="num">Alpha</th><th class="num">MaxDD</th><th class="num">Win %</th><th class="num">PF</th><th class="num">${isAr()?"صفقات":"Trades"}</th>
      </tr></thead><tbody>
        ${rcRows.map((p) => `<tr style="${p.pauseInBear?"background:var(--blue-soft)":""}">
          <td><strong>${isAr()?p.labelAr:p.key}</strong></td>
          <td class="num font-mono ltr ${p.totalReturnPct>=0?"up-txt":"dn-txt"}"><strong>${fmtSignedPct(p.totalReturnPct,2)}</strong></td>
          <td class="num font-mono ltr">${fmtSignedPct(p.egx30ProxyReturnPct ?? p.benchmarkReturnPct,2)}</td>
          <td class="num font-mono ltr ${p.alphaPct>=0?"up-txt":"dn-txt"}">${fmtSignedPct(p.alphaPct,2)}</td>
          <td class="num font-mono ltr dn-txt">${fmt(p.maxDrawdownPct,2)}%</td>
          <td class="num font-mono ltr">${fmt(p.winRatePct,1)}%</td>
          <td class="num font-mono ltr">${fmt(p.profitFactor,2)}</td>
          <td class="num font-mono ltr">${p.totalTrades}</td>
        </tr>`).join("")}
      </tbody></table></div>` : ""}
      ${gs.length ? `<div style="font-weight:800;font-size:13.5px;margin:8px 0 6px">📐 ${isAr()?"اختبار حساسية عتبات «مستوفي شروط الفرز» (التقييم والعائد للمخاطرة R:R)":"Screen-Gate Sensitivity Test (Score & R:R)"}</div>
      <div class="tbl-wrap"><table class="egx-tbl"><thead><tr>
        <th>${isAr()?"الشرط":"Gate"}</th><th class="num">${isAr()?"العائد":"Return"}</th>
        <th class="num">MaxDD</th><th class="num">Win %</th><th class="num">PF</th><th class="num">${isAr()?"صفقات":"Trades"}</th><th class="num">${isAr()?"كاش %":"Cash %"}</th>
      </tr></thead><tbody>
        ${gs.map((p) => `<tr style="${p.key==="s65_rr15"?"background:#fff7ed":""}">
          <td><strong>${isAr()?p.labelAr:p.key}</strong></td>
          <td class="num font-mono ltr ${p.totalReturnPct>=0?"up-txt":"dn-txt"}"><strong>${fmtSignedPct(p.totalReturnPct,2)}</strong></td>
          <td class="num font-mono ltr dn-txt">${fmt(p.maxDrawdownPct,2)}%</td>
          <td class="num font-mono ltr">${fmt(p.winRatePct,1)}%</td>
          <td class="num font-mono ltr">${fmt(p.profitFactor,2)}</td>
          <td class="num font-mono ltr">${p.totalTrades}</td>
          <td class="num font-mono ltr">${fmt(p.cashDaysPct,1)}%</td>
        </tr>`).join("")}
      </tbody></table></div>` : ""}
    </div>` : "";

    // EGX News, Disclosures & Upcoming Earnings Calendar
    const items = (newsData && newsData.items) || [];
    const filt = newsCat === "ALL" ? items : items.filter((x) => x.category === newsCat);
    const catLbl = { earnings: isAr()?"نتائج أعمال":"Earnings", dividend: isAr()?"توزيعات":"Dividend", capital: isAr()?"رأس مال":"Capital", agm: isAr()?"جمعيات":"AGM", disclosure: isAr()?"إفصاح":"Disclosure" };
    const catPill = { earnings: "pill-up", dividend: "pill-blue", capital: "pill-warn", agm: "pill-indigo", disclosure: "pill-slate" };
    const upcoming = lastResult.all
      .filter((s) => s.earningsNextDate && s.earningsNextDate >= todayIso())
      .sort((a, b) => a.earningsNextDate.localeCompare(b.earningsNextDate))
      .slice(0, 8);

    document.getElementById("news-body").innerHTML = `<div class="two-col">
      <div class="card" style="padding:18px">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px">
          <strong style="font-size:16px">📰 ${isAr()?"أخبار الإفصاحات والتوزيعات وزيادات رأس المال":"EGX Disclosures & Corporate News"}</strong>
          <span class="pill pill-slate font-mono">${items.length}</span>
        </div>
        <div class="chip-row" style="margin-bottom:10px" id="news-cat-chips">
          ${[["ALL",isAr()?"الكل":"All"],["earnings",isAr()?"نتائج":"Earnings"],["dividend",isAr()?"توزيعات":"Dividends"],["capital",isAr()?"رأس مال":"Capital"],["agm",isAr()?"جمعيات":"AGMs"],["disclosure",isAr()?"إفصاح":"Disclosures"]].map(([k,l])=>`<button class="chip-btn ${newsCat===k?"active":""}" data-news-cat="${k}">${l}</button>`).join("")}
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;max-height:420px;overflow-y:auto">
          ${filt.slice(0,20).map((n) => `<a href="${n.link}" target="_blank" rel="noopener" class="ins-item">
            <div style="min-width:0">
              <div class="ins-title">${n.title}</div>
              <div class="ins-date">${n.source} • ${n.publishedAt} ${(n.tickers||[]).length?`• ${n.tickers.join(", ")}`:""}</div>
            </div>
            <span class="pill ${catPill[n.category]||"pill-slate"}">${catLbl[n.category]||"خبر"}</span>
          </a>`).join("") || `<div class="muted" style="padding:14px">${isAr()?"لا توجد أخبار ضمن هذا التصنيف حالياً.":"No items in this category."}</div>`}
        </div>
      </div>

      <div class="card" style="padding:18px">
        <strong style="font-size:16px;display:block;margin-bottom:10px">📅 ${isAr()?"مواعيد نتائج الأعمال القادمة (TradingView)":"Upcoming Earnings Dates"}</strong>
        ${upcoming.length ? upcoming.map((s) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--line2);font-size:12.5px">
          <button style="font-weight:800;color:var(--blue)" class="font-mono" data-act="detail" data-ticker="${s.ticker}">${s.ticker} <span class="muted" style="font-family:var(--font-sans);font-weight:600">${stockName(s)}</span></button>
          <span class="pill pill-indigo font-mono">${s.earningsNextDate}</span>
        </div>`).join("") : `<div class="muted" style="font-size:12.5px">${isAr()?"لا توجد مواعيد نتائج مسجلة بعد اليوم.":"No upcoming earnings dates reported."}</div>`}
      </div>
    </div>`;
  }

  // ================= 7. PORTFOLIO / RISK & ANALYTICS COCKPIT =================
  function renderPortfolio() {
    const tIso = todayIso();
    const na = isAr() ? "غير متاح" : "N/A";
    const ptEl = document.getElementById("journal-price-time");
    if (ptEl) {
      ptEl.textContent = snapshot.generatedAt
        ? (isAr() ? `🕒 آخر سعر مسجّل: ${snapshot.generatedAt} (قد يكون متأخراً — وليس بثاً لحظياً بالثانية)` : `🕒 Last recorded price: ${snapshot.generatedAt} (may be delayed, not real-time)`)
        : (isAr() ? "🕒 وقت آخر سعر: غير متاح" : "🕒 Last price time: N/A");
    }

    const viewMode = ["real", "paper", "all"].includes(state.journalView) ? state.journalView : "real";
    const allEnriched = journal.map((it) => C.computePortfolioItem(it, lastResult.allMap[it.ticker]?.close ?? null, fees, tIso));
    const realEnriched = allEnriched.filter((x) => (x.mode || "real") === "real");
    const paperEnriched = allEnriched.filter((x) => x.mode === "paper");
    const enriched = viewMode === "real" ? realEnriched : viewMode === "paper" ? paperEnriched : allEnriched;
    const isPaperView = viewMode === "paper";
    const paperBadge = isPaperView
      ? ` <span class="pill pill-warn" style="font-size:11px">📝 ${isAr() ? "محاكاة ورقية" : "Paper Simulation"}</span>`
      : (viewMode === "all" && paperEnriched.length > 0
        ? ` <span class="pill pill-slate" style="font-size:11px">${isAr() ? `يشمل ${paperEnriched.length} محاكاة ورقية` : `Incl. ${paperEnriched.length} paper`}</span>`
        : "");

    const renderDetailsSec = (el, key, { titleHtml, metaHtml, bodyHtml, defaultOpen = false }) => {
      if (!el) return;
      const isOpen = journalDetailsOpen[key] !== null ? Boolean(journalDetailsOpen[key]) : Boolean(defaultOpen);
      el.innerHTML = `<details class="card journal-sec" ${isOpen ? "open" : ""}>
        <summary>
          <span class="journal-sec-title">${titleHtml}</span>
          <span class="journal-sec-meta">${metaHtml}<span class="journal-sec-chev" aria-hidden="true">▾</span></span>
        </summary>
        <div class="journal-sec-body">${bodyHtml}</div>
      </details>`;
      const det = el.querySelector("details");
      if (det) det.addEventListener("toggle", () => { journalDetailsOpen[key] = det.open; });
    };

    const vbEl = document.getElementById("journal-view-bar");
    if (vbEl) {
      vbEl.innerHTML = `<div class="card" style="padding:10px 14px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px">
        <div class="chip-row">
          <button type="button" class="chip-btn ${viewMode === "real" ? "active" : ""}" data-jview="real">${isAr() ? "فعلي" : "Real"} (${realEnriched.length})</button>
          <button type="button" class="chip-btn ${viewMode === "paper" ? "active" : ""}" data-jview="paper">${isAr() ? "ورقي" : "Paper"} (${paperEnriched.length})</button>
          <button type="button" class="chip-btn ${viewMode === "all" ? "active" : ""}" data-jview="all">${isAr() ? "الكل" : "All"} (${allEnriched.length})</button>
        </div>
        <div style="font-size:12px;color:var(--muted);display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          ${isPaperView
            ? `<span class="pill pill-warn" style="font-size:11px">📝 ${isAr() ? "محاكاة ورقية" : "Paper Simulation"}</span><span>${isAr() ? "عرض الصفقات الورقية فقط — لا تُرسل لتنبيهات Worker الفعلية" : "Showing paper trades only — never synced to live Worker alerts"}</span>`
            : viewMode === "real"
              ? `<span>${isAr() ? "المخاطرة والأداء والـ Worker تُحسب على الصفقات الفعلية فقط" : "Risk, analytics & Worker sync use Real trades only"}</span>`
              : `<span>${isAr() ? "عرض مدمج (فعلي + ورقي) — تنبيهات Worker تبقى للصفقات الفعلية فقط" : "Combined view — Worker alerts still sync Real trades only"}</span>`}
        </div>
      </div>`;
    }

    // Unified Cash Ledger & T+2 Buying Power Bar (strictly Real trades + Cashflows for Real/All)
    const ledger = typeof C.computeCashLedger === "function"
      ? C.computeCashLedger({ enrichedItems: realEnriched, cashflows, todayIso: tIso })
      : null;
    const cashBarEl = document.getElementById("journal-cash-bar");
    if (cashBarEl) {
      if (isPaperView) {
        cashBarEl.innerHTML = `<div class="card cash-bar-card"><div class="cash-empty">
          <span>💳 ${isAr() ? "دفتر الكاش والقوة الشرائية (T+2) مخصص للصفقات الفعلية فقط." : "Cash Ledger & T+2 Buying Power tracks Real trades & deposits only."}</span>
          <button type="button" class="btn-soft btn-sm" data-jview="real">${isAr() ? "عرض الفعلي" : "Switch to Real"}</button>
        </div></div>`;
      } else if (ledger && ledger.hasCashflows) {
        const sc = Number(ledger.settledCash || 0);
        const unsetIn = Number(ledger.unsettledSellInflow || 0);
        const omv = Number(ledger.openMarketValue || 0);
        const eq = Number(ledger.totalEquity || 0);
        const openAllocPct = eq > 0 ? Math.round((omv / eq) * 100) : null;
        cashBarEl.innerHTML = `<div class="card cash-bar-card">
          <div class="cash-grid">
            <div class="cash-cell">
              <div class="k-l">${isAr() ? "الكاش المتاح للشراء" : "Available Cash (Settled)"}</div>
              <div class="k-v ltr ${sc < 0 ? "dn-txt" : sc > 0 ? "up-txt" : ""}">${fmtInt(sc)}</div>
              <div class="k-s ltr">${isAr() ? "إجمالي الكاش:" : "Total cash:"} ${fmtInt(ledger.totalCash)}</div>
            </div>
            <div class="cash-cell">
              <div class="k-l">${isAr() ? "تحت التسوية (T+2)" : "Pending (T+2)"}</div>
              <div class="k-v ltr" style="color:var(--blue)">${fmtInt(unsetIn)}</div>
              <div class="k-s font-mono">${ledger.nextSettleDate ? `${isAr() ? "يتسوّى:" : "Settles:"} ${ledger.nextSettleDate}` : (isAr() ? "لا مبالغ معلّقة" : "None pending")}</div>
            </div>
            <div class="cash-cell">
              <div class="k-l">${isAr() ? "قيمة المراكز المفتوحة" : "Open Market Value"}</div>
              <div class="k-v ltr">${fmtInt(omv)}</div>
              <div class="k-s ltr">${openAllocPct !== null ? `${openAllocPct}% ${isAr() ? "من المحفظة" : "of equity"}` : na}</div>
            </div>
            <div class="cash-cell">
              <div class="k-l">${isAr() ? "إجمالي المحفظة" : "Total Equity"}</div>
              <div class="k-v ltr">${fmtInt(eq)}</div>
              <div class="k-s ltr">${isAr() ? "صافي الإيداعات:" : "Net dep:"} ${fmtInt(ledger.netContributed)}</div>
            </div>
          </div>
        </div>`;
      } else {
        cashBarEl.innerHTML = `<div class="card cash-bar-card"><div class="cash-empty">
          <span>💳 ${isAr() ? "دفتر الكاش: غير متاح — سجّل أول إيداع في مقارنة الأداء لتتبع القوة الشرائية T+2" : "Cash Ledger: unavailable — log your first deposit in Performance Comparison to track T+2 buying power"}</span>
          <button type="button" id="btn-cash-add-deposit" class="btn-soft btn-sm">+ ${isAr() ? "سجّل أول إيداع" : "Log Deposit"}</button>
        </div></div>`;
        const depBtn = document.getElementById("btn-cash-add-deposit");
        if (depBtn) depBtn.onclick = () => {
          journalDetailsOpen.benchmark = true;
          const bmDet = document.querySelector("#journal-benchmark details");
          if (bmDet) bmDet.open = true;
          const cfAmt = document.getElementById("cf-amount");
          document.getElementById("journal-benchmark")?.scrollIntoView({ behavior: "smooth", block: "center" });
          if (cfAmt) setTimeout(() => cfAmt.focus(), 250);
        };
      }
    }

    const open = enriched.filter((x) => x.status === "open");
    const closed = enriched.filter((x) => x.status === "closed");
    const unreal = open.reduce((a, x) => a + x.unrealizedNet, 0);
    const real = enriched.reduce((a, x) => a + x.realizedNet + x.dividends, 0);
    const unsettled = enriched.reduce((a, x) => a + x.unsettledProceeds, 0);
    const nextSd = enriched.map((x) => x.nextSettleDate).filter(Boolean).sort()[0] || null;

    // Item 2: Open Portfolio Risk (exact fee-aware loss if ALL open stops hit)
    const maxRiskPct = Number(state.maxOpenRiskPct ?? 6);
    const risk = C.computeOpenPortfolioRisk(open, fees, state.capital, maxRiskPct);
    const riskMap = Object.fromEntries(risk.perPosition.map((p) => [p.id || p.ticker, p]));
    const hasUnmeasured = Boolean(risk.hasUnmeasuredRisk || risk.missingSlCount > 0);
    const unprotVal = Number(risk.unprotectedValue || 0);
    const unprotPct = risk.unprotectedPct != null ? risk.unprotectedPct : (state.capital > 0 && unprotVal > 0 ? (unprotVal / state.capital) * 100 : null);

    const riskEl = document.getElementById("journal-open-risk");
    if (riskEl) {
      const pctVal = risk.riskFromCostPct !== null ? risk.riskFromCostPct : 0;
      const barW = Math.min(100, maxRiskPct > 0 ? (pctVal / maxRiskPct) * 100 : 0);
      const barCol = risk.overLimit ? "#dc2626" : pctVal >= maxRiskPct * 0.75 ? "#d97706" : "#16a34a";
      const alertsHtml = [
        risk.overLimit ? `<div class="alert-item dn" style="margin-top:8px">🚨 <strong>${isAr()?"تجاوز الحد الأقصى للمخاطرة المفتوحة!":"Open risk limit exceeded!"}</strong> ${isAr()?`الخسارة المحتملة ${fmtInt(risk.totalRiskFromCost)} ج.م (${pctVal.toFixed(2)}%) أكبر من الحد (${maxRiskPct}% = ${fmtInt(risk.maxRiskEgp)} ج.م). قلّل الحجم أو ارفع الوقف قبل أي شراء جديد.`:`Risk ${fmtInt(risk.totalRiskFromCost)} EGP (${pctVal.toFixed(2)}%) exceeds limit (${maxRiskPct}%).`}</div>` : "",
        hasUnmeasured ? `<div class="alert-item warn" style="margin-top:8px">⚠️ <strong>${isAr()?`مخاطرة غير مقاسة — ${risk.missingSlCount} صفقة مفتوحة بدون وقف خسارة!`:`Unmeasured risk — ${risk.missingSlCount} open trade(s) missing Stop Loss!`}</strong>${unprotVal > 0 ? ` ${isAr() ? `قيمة غير محمية: <span class="font-mono ltr">${fmtInt(unprotVal)} ج.م</span>${unprotPct !== null ? ` (<span class="font-mono ltr">${unprotPct.toFixed(1)}%</span> من رأس المال)` : ""}.` : `Unprotected value: <span class="font-mono ltr">${fmtInt(unprotVal)} EGP</span>${unprotPct !== null ? ` (<span class="font-mono ltr">${unprotPct.toFixed(1)}%</span> of capital)` : ""}.`}` : ""} ${isAr()?"المخاطرة الفعلية غير مقاسة بالكامل — اضغط ⚙️ لتحديد الوقف.":"Actual risk is unmeasured — click ⚙️ to set SL."}</div>` : "",
        risk.breachedSlCount > 0 ? `<div class="alert-item dn" style="margin-top:8px">🛑 <strong>${isAr()?`${risk.breachedSlCount} صفقة وصلت أو كسرت وقف الخسارة وفق آخر سعر مسجّل!`:`${risk.breachedSlCount} trade(s) breached Stop Loss!`}</strong></div>` : "",
      ].join("");

      riskEl.innerHTML = `<div class="card" style="padding:16px">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px">
          <div>
            <strong style="font-size:15.5px">🛡️ ${isAr()?"المخاطرة المفتوحة (لو كل الوقف اتضرب — بالرسوم)":"Open Risk (if all stops hit — incl. fees)"}${paperBadge}</strong>
            <div style="font-size:12px;color:var(--muted)">${isAr()?"محسوبة بالعمولة الرسمية (شراء + بيع Thndr) لكل المراكز المفتوحة":"Includes official Thndr buy + sell fees across open trades"}</div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:12px">
            <label style="display:flex;align-items:center;gap:4px"><span>${isAr()?"رأس المال:":"Cap:"}</span><input id="jr-cap-inp" type="number" min="100" step="1000" value="${state.capital}" class="font-mono ltr" style="width:98px;padding:4px 8px" /></label>
            <label style="display:flex;align-items:center;gap:4px"><span>${isAr()?"حد أقصى %:":"Max %:"}</span><input id="jr-maxrisk-inp" type="number" min="0.5" max="50" step="0.5" value="${maxRiskPct}" class="font-mono ltr" style="width:66px;padding:4px 8px" /></label>
          </div>
        </div>
        <div class="kpi-grid-4" style="margin-bottom:8px">
          <div class="kpi-box"><div class="k-l">${isAr()?"أقصى خسارة من التكلفة":"Loss vs Cost (SL)"}</div><div class="k-v ltr ${risk.totalRiskFromCost>0?"dn-txt":"up-txt"}">${risk.openCount?(risk.totalRiskFromCost>0?`-${fmtInt(risk.totalRiskFromCost)}`:"0"):na}</div><div class="k-s ltr">${risk.riskFromCostPct!==null?`${risk.riskFromCostPct.toFixed(2)}% / ${maxRiskPct}%${hasUnmeasured?(isAr()?" (+ غير مقاس)":" (+ unmeasured)"):""}`:na}</div></div>
          <div class="kpi-box"><div class="k-l">${isAr()?"هبوط من السعر الحالي للوقف":"Drop from Now to SL"}</div><div class="k-v ltr ${risk.totalRiskFromNow>0?"dn-txt":""}">${risk.openCount?`-${fmtInt(risk.totalRiskFromNow)}`:na}</div><div class="k-s ltr">${risk.riskFromNowPct!==null?`${risk.riskFromNowPct.toFixed(2)}%`:na}</div></div>
          <div class="kpi-box"><div class="k-l">${isAr()?"قيمة المراكز المفتوحة":"Open Market Value"}</div><div class="k-v ltr">${fmtInt(risk.totalMarketValue)}</div><div class="k-s ltr">${state.capital>0?`${((risk.totalMarketValue/state.capital)*100).toFixed(0)}%`:na}</div></div>
          <div class="kpi-box"><div class="k-l">${isAr()?"ربح محمي فوق التعادل":"Locked Profit (SL>BE)"}</div><div class="k-v ltr up-txt">${risk.totalLockedProfit>0?`+${fmtInt(risk.totalLockedProfit)}`:"0"}</div><div class="k-s">${hasUnmeasured?(isAr()?`${risk.missingSlCount} بلا وقف (${fmtInt(unprotVal)})`:`${risk.missingSlCount} no SL (${fmtInt(unprotVal)})`):(isAr()?"كل المراكز بوقف":"All have SL")}</div></div>
        </div>
        <div class="prog-bar" style="height:8px"><div class="prog-fill" style="width:${barW.toFixed(1)}%;background:${barCol}"></div></div>
        ${alertsHtml}
      </div>`;
      const capI = document.getElementById("jr-cap-inp");
      const maxI = document.getElementById("jr-maxrisk-inp");
      if (capI) capI.onchange = (e) => { const v = parseFloat(e.target.value); if (v >= 100) { state.capital = v; renderAll(); scheduleAutoSync(); } };
      if (maxI) maxI.onchange = (e) => { const v = parseFloat(e.target.value); if (v >= 0.5 && v <= 50) { state.maxOpenRiskPct = v; renderAll(); scheduleAutoSync(); } };
    }
    renderSyncBanner();

    // Item 4: Personal Performance Analytics (from closed trades ONLY)
    const an = C.computeJournalAnalytics(enriched);
    document.getElementById("journal-kpis").innerHTML = `
      <div class="kpi-box"><div class="k-l">${isAr()?"مراكز مفتوحة":"Open"}</div><div class="k-v ltr">${open.length}</div></div>
      <div class="kpi-box"><div class="k-l">${isAr()?"غير محقق (بالرسوم)":"Unrealized (net)"}</div><div class="k-v ltr ${unreal>=0?"up-txt":"dn-txt"}">${unreal>=0?"+":""}${fmtInt(unreal)}</div></div>
      <div class="kpi-box"><div class="k-l">${isAr()?"محقق + توزيعات":"Realized + Div"}</div><div class="k-v ltr ${real>=0?"up-txt":"dn-txt"}">${real>=0?"+":""}${fmtInt(real)}</div></div>
      <div class="kpi-box"><div class="k-l">${isAr()?"تحت التسوية (T+2 تداول)":"Unsettled (T+2 EGX)"}</div><div class="k-v ltr" style="color:var(--blue)">${fmtInt(unsettled)}</div>${nextSd?`<div class="k-s font-mono">${isAr()?"يتسوّى:":"Settles:"} ${nextSd}</div>`:""}</div>
      <div class="kpi-box"><div class="k-l">${isAr()?"نسبة النجاح (مغلقة)":"Win Rate (closed)"}</div><div class="k-v ltr">${an.winRatePct!==null?Math.round(an.winRatePct)+"%":na}</div><div class="k-s">${an.closedCount} ${isAr()?"مغلقة":"closed"}</div></div>
    `;

    // Sector concentration & real 120-day pairwise correlation warnings
    const secMap = Object.fromEntries(lastResult.all.map((s) => [s.ticker, s.sectorKey]));
    const pWarns = C.analyzePortfolioRisk(open, secMap, (backtestData && backtestData.highCorrPairs) || {});
    document.getElementById("journal-risk-warnings").innerHTML = pWarns.length
      ? pWarns.map((w) => `<div class="alert-item ${w.type==="sector"?"warn":"dn"}" style="margin-bottom:8px">⚠️ ${isAr()?w.ar:w.en}</div>`).join("")
      : "";

    // Open & Closed Trades Table (Above the Fold)
    const wrap = document.getElementById("journal-table-wrap");
    if (!enriched.length) {
      const emptyMsg = viewMode === "real" && paperEnriched.length > 0
        ? (isAr() ? `لا توجد صفقات فعلية بعد (لديك ${paperEnriched.length} صفقة في تبويب «ورقي») — اضغط «+ اشتريت» لتسجيل أول صفقة فعلية.` : `No real trades yet (${paperEnriched.length} in Paper tab) — click '+ I Bought' to log a real trade.`)
        : viewMode === "paper"
          ? (isAr() ? "لا توجد صفقات محاكاة ورقية بعد — يمكنك تسجيل صفقة ورقية من «+ اشتريت» واختيار النوع «ورقي»." : "No paper simulation trades yet.")
          : (isAr() ? "لا توجد صفقات مسجّلة بعد — اضغط «+ اشتريت» لتسجيل أول صفقة أو استعد نسخة احتياطية من «الأدوات»." : "No trades recorded yet — click '+ I Bought' to log your first trade.");
      wrap.innerHTML = `<div style="padding:32px;text-align:center;color:var(--muted)">${emptyMsg}</div>`;
    } else {
      wrap.innerHTML = `<div class="tbl-wrap"><table class="egx-tbl"><thead><tr>
        <th>${isAr()?"السهم":"Stock"}</th><th class="num">${isAr()?"الكمية":"Shares"}</th><th class="num">${isAr()?"المتوسط":"Avg"}</th>
        <th class="num">${isAr()?"آخر سعر":"Last"}</th><th class="num">SL / TP1</th><th class="num">${isAr()?"خسارة الوقف":"SL Risk"}</th>
        <th class="num">${isAr()?"صافي الربح":"Net PnL"}</th><th>${isAr()?"إدارة":"Act"}</th>
      </tr></thead><tbody>${enriched.map((j) => {
        const rp = riskMap[j.id] || riskMap[j.ticker];
        const rawItem = journal.find((x) => x.id === j.id) || {};
        const hasPlan = Boolean((rawItem.reason || "").trim() || (rawItem.exitPlan || "").trim());
        const rev = rawItem.review || null;
        const planDot = rev?.followedPlan === "yes" ? ` <span title="${isAr()?"التزم بالخطة":"Followed plan"}">✅</span>` : rev?.followedPlan === "no" ? ` <span title="${isAr()?"لم يلتزم بالخطة":"Broke plan"}">⚠️</span>` : hasPlan ? ` <span title="${isAr()?"خطة مكتوبة":"Has plan"}">📝</span>` : "";
        const slRiskTxt = j.status === "closed"
          ? `<span class="muted">${isAr()?"مغلقة":"Closed"}</span>`
          : (!rp || !rp.hasSl)
            ? `<span class="pill pill-warn" style="font-size:10px">${isAr()?"بلا وقف":"No SL"}</span>`
            : rp.lockedProfit > 0
              ? `<span class="up-txt">+${fmtInt(rp.lockedProfit)}</span>`
              : `<span class="dn-txt">-${fmtInt(rp.riskFromCost)}</span>`;
        const isPaperRow = j.mode === "paper";
        const rBadge = (j.rMultiple !== null && j.rMultiple !== undefined && Number.isFinite(Number(j.rMultiple)))
          ? `<div style="margin-top:2px"><span class="pill ${Number(j.rMultiple)>=0?"pill-up":"pill-dn"}" style="padding:0 5px;font-size:10px">${Number(j.rMultiple)>=0?"+":""}${fmt(j.rMultiple,1)}R</span></div>`
          : "";
        return `<tr>
          <td><strong class="font-mono">${j.ticker}</strong>${planDot} <span class="pill ${isPaperRow?"pill-warn":"pill-up"}" style="padding:1px 6px;font-size:10px">${isPaperRow?(isAr()?"محاكاة ورقية":"Paper Sim"):(isAr()?"فعلي":"Real")}</span>${j.status==="closed"?` <span class="pill pill-slate" style="padding:1px 6px;font-size:10px">${isAr()?"مغلقة":"Closed"}</span>`:""}</td>
          <td class="num font-mono ltr">${fmtInt(j.remainShares)}</td>
          <td class="num font-mono ltr">${fmtPx(j.avgEntry)}</td>
          <td class="num font-mono ltr">${j.hasLivePrice || j.status==="closed" ? fmtPx(j.curPrice) : `${fmtPx(j.curPrice)}*`}</td>
          <td class="num font-mono ltr" style="font-size:11.5px;white-space:nowrap">${j.sl?`<span class="${rp?.breached?"dn-txt":""}">${fmtPx(j.sl)}</span>`:na} / ${j.tp1?fmtPx(j.tp1):na}</td>
          <td class="num font-mono ltr">${slRiskTxt}</td>
          <td class="num font-mono ltr ${j.totalNet>=0?"up-txt":"dn-txt"}"><strong>${j.totalNet>=0?"+":""}${fmtInt(j.totalNet)} (${fmtSignedPct(j.pnlPct,1)})</strong>${rBadge}</td>
          <td><div class="chip-row" style="flex-wrap:nowrap"><button class="btn-soft btn-sm" title="${isAr()?"شارت السهم بالدخول والوقف والأهداف":"Chart w/ Entry/SL/TP"}" data-jact="chart" data-id="${j.id}">📈</button><button class="btn-soft btn-sm" title="${isAr()?"إدارة / بيع جزئي / خطة ومراجعة":"Manage / plan / review"}" data-jact="manage" data-id="${j.id}">⚙️</button><button class="btn-ghost btn-sm" style="color:var(--dn)" data-jact="del" data-id="${j.id}">✕</button></div></td>
        </tr>`;
      }).join("")}</tbody></table></div>`;
    }

    // Collapsible Card 1: Morning Summary & Upcoming Events (open by default when events or SL breaches exist)
    const morningEl = document.getElementById("journal-morning");
    if (morningEl) {
      const ms = C.getPortfolioEventsAndMorningSummary({
        openItems: open,
        allMap: lastResult.allMap,
        newsItems: (newsData && newsData.items) || [],
        todayIso: tIso,
        daysAhead: 30,
      });
      const breachCnt = ms.closestToSl.filter((p) => p.breached).length;
      const hasUrgent = ms.events.length > 0 || breachCnt > 0;
      const proxHtml = ms.closestToSl.slice(0, 6).map((p) => {
        const badge = p.breached
          ? `<span class="pill pill-dn" style="font-size:10px">${isAr()?"كسر الوقف":"Breached"}</span>`
          : p.distToSlPct === null
            ? `<span class="pill pill-warn" style="font-size:10px">${isAr()?"بلا وقف":"No SL"}</span>`
            : `<span class="pill ${p.distToSlPct <= 3 ? "pill-dn" : p.distToSlPct <= 6 ? "pill-amber" : "pill-up"}" style="font-size:10px">${isAr()?`يبعد ${fmt(p.distToSlPct,1)}%`:`${fmt(p.distToSlPct,1)}% away`}</span>`;
        return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 10px;border-radius:10px;background:var(--surface-soft);font-size:12px">
          <span class="font-mono"><strong>${p.ticker}</strong> <span class="muted">(${fmtPx(p.curPrice)} / SL: ${p.sl?fmtPx(p.sl):na})</span></span>
          ${badge}
        </div>`;
      }).join("");
      const evHtml = ms.events.length
        ? ms.events.map((e) => `<div class="alert-item ${e.severity==="high"?"dn":e.severity==="med"?"warn":""}" style="margin-bottom:5px">${e.severity==="high"?"🚨":e.severity==="med"?"📅":"💰"} ${isAr()?e.ar:e.en}</div>`).join("")
        : `<div class="muted" style="font-size:12px">${isAr()?"لا توجد أحداث/نتائج خلال 30 يوماً قادمة للأسهم التي تتوفر لها مواعيد.":"No upcoming events within 30 days for tracked tickers."}</div>`;
      const newsHtml = ms.relatedNews.length
        ? `<div style="margin-top:8px"><strong style="font-size:12px;display:block;margin-bottom:4px">📰 ${isAr()?"أخبار وإفصاحات مرتبطة بصفقاتك":"News linked to your trades"}</strong>${ms.relatedNews.slice(0, 4).map((n) => `<a href="${n.link||"#"}" target="_blank" rel="noopener" style="display:block;padding:4px 0;font-size:12px;color:var(--blue);border-bottom:1px solid var(--line2)"><strong>[${n.ticker}]</strong> ${n.title} <span class="muted font-mono" style="font-size:10.5px">${n.publishedAt||""}</span></a>`).join("")}</div>`
        : "";
      const metaBadges = [
        breachCnt > 0 ? `<span class="pill pill-dn">🛑 ${breachCnt} ${isAr()?"كسر وقف":"SL hit"}</span>` : "",
        ms.events.length > 0 ? `<span class="pill pill-warn">📅 ${ms.events.length} ${isAr()?"حدث":"events"}</span>` : "",
        ms.relatedNews.length > 0 ? `<span class="pill pill-blue">📰 ${ms.relatedNews.length}</span>` : "",
        (!breachCnt && !ms.events.length) ? `<span class="pill pill-slate">${open.length} ${isAr()?"مفتوحة":"open"}</span>` : "",
      ].join("");
      const bodyHtml = (!open.length && !ms.events.length)
        ? `<div class="muted" style="font-size:12.5px">${isAr()?"لا توجد مراكز مفتوحة أو أحداث حالية — سيظهر هنا قرب كل مركز من الوقف ومواعيد النتائج والأخبار المرتبطة.":"No open trades or upcoming events yet."}</div>`
        : `<div class="muted" style="font-size:11px;margin-bottom:8px">${isAr()?"مبني على آخر سعر مسجّل — قد يكون متأخراً":"Based on last recorded quote (may be delayed)"}</div>
          <div class="two-col" style="gap:10px">
            <div style="display:flex;flex-direction:column;gap:5px"><strong style="font-size:12px">${isAr()?"الأقرب لوقف الخسارة":"Closest to Stop Loss"}</strong>${proxHtml || `<span class="muted" style="font-size:12px">${na}</span>`}</div>
            <div><strong style="font-size:12px;display:block;margin-bottom:5px">${isAr()?"أحداث قادمة (30 يوماً)":"Upcoming Events (30d)"}</strong>${evHtml}${ms.missingEarningsDateTickers.length?`<div class="muted" style="font-size:11px;margin-top:4px">${isAr()?`موعد نتائج غير متاح لـ: ${ms.missingEarningsDateTickers.join(", ")}`:`Earnings date N/A: ${ms.missingEarningsDateTickers.join(", ")}`}</div>`:""}</div>
          </div>
          ${newsHtml}`;
      renderDetailsSec(morningEl, "morning", {
        titleHtml: `🌅 ${isAr()?"الملخص الصباحي وتحذيرات الأحداث":"Morning Summary & Event Warnings"}${paperBadge}`,
        metaHtml: metaBadges,
        bodyHtml,
        defaultOpen: hasUrgent,
      });
    }

    // Collapsible Card 2: Personal Performance Analytics (with avgR alongside Win Rate & Profit Factor)
    const anEl = document.getElementById("journal-analytics");
    if (anEl) {
      const pfTxt = an.profitFactorNoLosses ? "∞" : (an.profitFactor !== null ? fmt(an.profitFactor, 2) : na);
      const pfSub = an.profitFactorNoLosses ? `<div class="k-s">${isAr()?"0 خسائر":"0 losses"}</div>` : "";
      const hasAvgR = an.avgR !== null && an.avgR !== undefined && Number.isFinite(Number(an.avgR));
      const avgRTxt = hasAvgR ? `${Number(an.avgR) >= 0 ? "+" : ""}${fmt(an.avgR, 2)}R` : na;
      const rTracked = Number(an.rTrackedCount || 0);
      const reviewedClosed = closed.map((c) => journal.find((x) => x.id === c.id)).filter((x) => x?.review?.followedPlan);
      const adheredCount = reviewedClosed.filter((x) => x.review.followedPlan === "yes").length;
      const adherenceTxt = reviewedClosed.length ? `${Math.round((adheredCount / reviewedClosed.length) * 100)}% (${adheredCount}/${reviewedClosed.length})` : na;
      const anMeta = an.closedCount === 0
        ? `<span class="pill pill-slate font-mono">0 ${isAr()?"مغلقة":"closed"}</span>`
        : `<span class="pill pill-slate font-mono">${an.closedCount} ${isAr()?"مغلقة":"closed"} (${an.winsCount}W/${an.lossesCount}L)</span>
           <span class="pill ${an.winRatePct>=50?"pill-up":"pill-amber"} font-mono">${Math.round(an.winRatePct)}%</span>
           ${hasAvgR?`<span class="pill ${Number(an.avgR)>=0?"pill-up":"pill-dn"} font-mono ltr">${avgRTxt}</span>`:""}`;
      const anBody = an.closedCount === 0
        ? `<div class="muted" style="font-size:13px">${isAr()?"غير متاح بعد — أغلق صفقة واحدة على الأقل (عبر زر ⚙️ ثم تسجيل البيع) لحساب نسبة النجاح ومتوسط R وProfit Factor والأخطاء المتكررة.":"Not available yet — close at least one trade to calculate win rate, avg R, profit factor, and recurring mistakes."}</div>`
        : `<div class="kpi-grid-3">
            <div class="kpi-box"><div class="k-l">${isAr()?"نسبة النجاح":"Win Rate"}</div><div class="k-v ltr">${fmt(an.winRatePct,1)}%</div><div class="k-s">${isAr()?"الخطة:":"Plan:"} ${adherenceTxt}</div></div>
            <div class="kpi-box"><div class="k-l">Profit Factor</div><div class="k-v ltr ${(an.profitFactor||0)>=1.3||an.profitFactorNoLosses?"up-txt":an.profitFactor!==null&&an.profitFactor<1?"dn-txt":""}">${pfTxt}</div>${pfSub}</div>
            <div class="kpi-box"><div class="k-l">${isAr()?"متوسط R":"Avg R"}</div><div class="k-v ltr ${hasAvgR?(Number(an.avgR)>=0?"up-txt":"dn-txt"):""}">${avgRTxt}</div><div class="k-s">${rTracked>0?(isAr()?`من ${rTracked} صفقة بوقف أولي`:`${rTracked} SL-tracked`):(isAr()?"حدّد وقف أولي عند الشراء":"Set initial SL at buy")}</div></div>
            <div class="kpi-box"><div class="k-l">${isAr()?"متوسط الربح":"Avg Win"}</div><div class="k-v ltr up-txt">${an.avgWinEgp!==null?`+${fmtInt(an.avgWinEgp)}`:na}</div><div class="k-s ltr">${an.avgWinPct!==null?fmtSignedPct(an.avgWinPct,1):na}</div></div>
            <div class="kpi-box"><div class="k-l">${isAr()?"متوسط الخسارة":"Avg Loss"}</div><div class="k-v ltr dn-txt">${an.avgLossEgp!==null?fmtInt(an.avgLossEgp):na}</div><div class="k-s ltr">${an.avgLossPct!==null?fmtSignedPct(an.avgLossPct,1):na}</div></div>
            <div class="kpi-box"><div class="k-l">${isAr()?"إجمالي العمولات المدفوعة":"Total Fees Paid"}</div><div class="k-v ltr" style="color:var(--blue)">${fmtInt(an.totalFeesPaid)}</div><div class="k-s">${isAr()?"توقّع/صفقة:":"Exp/trade:"} ${an.expectancyEgp!==null?`${an.expectancyEgp>=0?"+":""}${fmtInt(an.expectancyEgp)}`:na}</div></div>
          </div>
          <div>
            <strong style="font-size:13px;display:block;margin-bottom:6px">🔁 ${isAr()?"الأخطاء المتكررة المرصودة في صفقاتك":"Recurring Mistakes Detected"}</strong>
            ${an.recurringMistakes.length ? an.recurringMistakes.map((m) => `<div class="alert-item warn" style="margin-bottom:6px">⚠️ ${isAr()?m.ar:m.en}</div>`).join("") : `<div class="muted" style="font-size:12.5px">${isAr()?"لا توجد أخطاء متكررة مرصودة حتى الآن (التزام جيد بالوقف والأهداف).":"No recurring mistakes detected yet."}</div>`}
          </div>`;
      renderDetailsSec(anEl, "analytics", {
        titleHtml: `📊 ${isAr()?"تحليل أدائي (من الصفقات المغلقة)":"My Performance Analytics (Closed Trades)"}${paperBadge}`,
        metaHtml: anMeta,
        bodyHtml: anBody,
        defaultOpen: false,
      });
    }

    // Collapsible Card 3: Benchmark Comparison vs EGX30 Proxy & T-Bills w/ Deposits/Withdrawals
    ensureBenchData(true);
    const bmEl = document.getElementById("journal-benchmark");
    if (bmEl) {
      const totalNetContributed = cashflows.reduce((a, c) => a + (c.type === "deposit" ? Number(c.amount || 0) : -Number(c.amount || 0)), 0);
      const autoEquity = (ledger && ledger.hasCashflows && viewMode === "real") ? ledger.totalEquity : (totalNetContributed + real + unreal);
      const hasOverride = state.actualEquityOverride !== null && state.actualEquityOverride !== undefined && state.actualEquityOverride !== "" && Number.isFinite(Number(state.actualEquityOverride));
      const curEquity = hasOverride ? Number(state.actualEquityOverride) : autoEquity;
      const tbillGross = state.tbillRate ?? C.DEFAULT_TBILL_PCT;
      const cmp = C.computeBenchmarkComparison({
        currentPortfolioValue: curEquity,
        cashflows,
        benchPoints: benchDaily?.points || [],
        tbillAnnualPct: tbillGross,
        todayIso: tIso,
      });
      const tbillNet = cmp.tbillNetAnnualPct ?? (tbillGross * 0.8);
      const cfRows = [...cashflows].sort((a, b) => b.date.localeCompare(a.date)).map((c) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 8px;border-bottom:1px solid var(--line2);font-size:12px">
        <span class="font-mono ltr">${c.date}</span>
        <span class="pill ${c.type==="deposit"?"pill-up":"pill-dn"}" style="font-size:10px">${c.type==="deposit"?(isAr()?"إيداع":"Deposit"):(isAr()?"سحب":"Withdraw")}</span>
        <strong class="font-mono ltr">${fmtInt(c.amount)}</strong>
        <button class="btn-ghost btn-sm" style="color:var(--dn);padding:2px 6px" data-cfdel="${c.id}">✕</button>
      </div>`).join("");
      const bmMeta = cmp.hasData
        ? `<span class="pill ${(cmp.myReturnPct||0)>=0?"pill-up":"pill-dn"} font-mono ltr">${cmp.myReturnPct!==null?fmtSignedPct(cmp.myReturnPct,1):na}</span><span class="pill pill-slate font-mono">${cashflows.length} ${isAr()?"حركة":"CF"}</span>`
        : `<span class="pill pill-slate">${isAr()?"سجّل أول إيداع":"Add 1st deposit"}</span>`;
      const bmBody = `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px">
          <div class="muted" style="font-size:12px">${isAr()?"تحاكي وضع نفس إيداعاتك وسحوباتك بنفس التواريخ في مؤشر تقريبي لـ EGX30 وأذون الخزانة (طريقة Modified Dietz).":"Simulates identical cashflows & dates in EGX30 proxy and T-Bills (Modified Dietz)."}</div>
          <label style="display:flex;align-items:center;gap:4px;font-size:12px"><span>${isAr()?"إجمالي المحفظة الآن (اختياري):":"Actual Total Equity:"}</span><input id="bm-eq-override" type="number" step="100" placeholder="${Math.round(autoEquity)}" value="${hasOverride?state.actualEquityOverride:""}" class="font-mono ltr" style="width:110px;padding:4px 8px" /></label>
        </div>
        ${!cmp.hasData ? `<div class="muted" style="font-size:13px;padding:6px 0">${isAr()?"غير متاح بعد — سجّل أول إيداع بالأسفل لحساب العائد الحقيقي ومقارنته بنفس التواريخ وتتبع القوة الشرائية T+2.":"Not available yet — add your first deposit below to compare fairly & track T+2 cash."}</div>` : `
        <div class="kpi-grid-4" style="margin-bottom:10px">
          <div class="kpi-box"><div class="k-l">${isAr()?"عائدي الصافي (بعد الرسوم)":"My Net Return"}</div><div class="k-v ltr ${cmp.myNetGainEgp>=0?"up-txt":"dn-txt"}">${cmp.myReturnPct!==null?fmtSignedPct(cmp.myReturnPct,1):na}</div><div class="k-s ltr">${cmp.myNetGainEgp>=0?"+":""}${fmtInt(cmp.myNetGainEgp)} EGP</div></div>
          <div class="kpi-box"><div class="k-l">${isAr()?"مؤشر تقريبي لـ EGX30":"EGX30 Proxy"}</div><div class="k-v ltr">${cmp.egx30Available&&cmp.egx30ReturnPct!==null?fmtSignedPct(cmp.egx30ReturnPct,1):na}</div><div class="k-s ltr">${cmp.egx30Available?`${fmtInt(cmp.egx30EquivValue)} EGP`:(isAr()?"التاريخ أقدم من 2024":"Date N/A")}</div></div>
          <div class="kpi-box"><div class="k-l">${isAr()?`أذون الخزانة (صافي ${fmt(tbillNet,1)}% بعد 20% ضريبة)`:`T-Bills (${fmt(tbillNet,1)}% net after 20% tax)`}</div><div class="k-v ltr">${cmp.tbillReturnPct!==null?fmtSignedPct(cmp.tbillReturnPct,1):na}</div><div class="k-s ltr">${fmtInt(cmp.tbillEquivValue)} EGP</div></div>
          <div class="kpi-box"><div class="k-l">${isAr()?"الفرق (ألفا)":"Alpha"}</div><div class="k-v ltr ${(cmp.alphaVsEgx30Pct||0)>=0?"up-txt":"dn-txt"}">${cmp.alphaVsEgx30Pct!==null?fmtSignedPct(cmp.alphaVsEgx30Pct,1):na}</div><div class="k-s ltr">${isAr()?"vs أذون:":"vs T-Bill:"} ${cmp.alphaVsTbillPct!==null?fmtSignedPct(cmp.alphaVsTbillPct,1):na}</div></div>
        </div>
        <div class="muted" style="font-size:11.5px;margin-bottom:8px">${isAr()?`الفترة: ${cmp.startDate} → ${cmp.endDate} (${cmp.daysSpan} يوم) • صافي الإيداعات: ${fmtInt(cmp.netContributed)} ج.م • التقييم المستخدم: ${fmtInt(cmp.currentValue)} ج.م (${hasOverride?"مُدخل يدوياً":"محسوب من الصفقات + صافي الإيداعات"}).`:`Period: ${cmp.startDate} → ${cmp.endDate} • Net Contributed: ${fmtInt(cmp.netContributed)} EGP`}</div>`}
        <form id="cf-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;align-items:end;margin-top:8px">
          <label class="ctrl-lbl" style="min-width:0"><span>${isAr()?"التاريخ":"Date"}</span><input id="cf-date" type="date" value="${tIso}" required class="font-mono ltr" style="width:100%;box-sizing:border-box" /></label>
          <label class="ctrl-lbl" style="min-width:0"><span>${isAr()?"النوع":"Type"}</span><select id="cf-type" style="width:100%;box-sizing:border-box"><option value="deposit">${isAr()?"إيداع":"Deposit"}</option><option value="withdrawal">${isAr()?"سحب":"Withdraw"}</option></select></label>
          <label class="ctrl-lbl" style="min-width:0"><span>${isAr()?"المبلغ (ج.م)":"Amount (EGP)"}</span><input id="cf-amount" type="number" min="1" step="any" placeholder="50000" required class="font-mono ltr" style="width:100%;box-sizing:border-box" /></label>
          <button type="submit" class="btn-blue btn-sm" style="height:36px">+ ${isAr()?"تسجيل":"Add"}</button>
        </form>
        ${cfRows ? `<div style="margin-top:10px;max-height:160px;overflow-y:auto;border:1px solid var(--line2);border-radius:10px">${cfRows}</div>` : ""}`;
      renderDetailsSec(bmEl, "benchmark", {
        titleHtml: `⚖️ ${isAr()?"مقارنة عائدي مع EGX30 وأذون الخزانة والإيداعات":"My Net Return vs EGX30, T-Bills & Deposits"}${paperBadge}`,
        metaHtml: bmMeta,
        bodyHtml: bmBody,
        defaultOpen: false,
      });
      const eqO = document.getElementById("bm-eq-override");
      if (eqO) eqO.onchange = (e) => { state.actualEquityOverride = e.target.value === "" ? null : parseFloat(e.target.value); save(LS.state, state); renderPortfolio(); };
      const cfForm = document.getElementById("cf-form");
      if (cfForm) cfForm.onsubmit = (e) => {
        e.preventDefault();
        const dt = document.getElementById("cf-date").value;
        const tp = document.getElementById("cf-type").value;
        const amt = parseFloat(document.getElementById("cf-amount").value);
        if (!dt || !(amt > 0)) return;
        cashflows.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, date: dt, type: tp, amount: amt });
        save(LS.cashflows, cashflows);
        journalDetailsOpen.benchmark = true;
        renderPortfolio();
        showToast(isAr() ? "تم تسجيل الحركة النقدية" : "Cashflow recorded");
      };
      bmEl.querySelectorAll("[data-cfdel]").forEach((b) => {
        b.onclick = () => { cashflows = cashflows.filter((x) => x.id !== b.dataset.cfdel); save(LS.cashflows, cashflows); journalDetailsOpen.benchmark = true; renderPortfolio(); };
      });
    }

    // Collapsible Card 4: User-Defined Custom Alerts (price / breakout / unusual volume)
    const alEl = document.getElementById("journal-alerts");
    if (alEl) {
      if (customAlerts.some((a) => a.type === "breakout") && !ohlcRecent && !ohlcLoadTried) {
        ensureOhlcData(() => { if (state.tab === "journal") renderPortfolio(); });
      }
      const refDate = snapshot.dateCairo || tIso;
      let triggeredCnt = 0;
      const rowsHtml = customAlerts.map((a) => {
        const s = lastResult.allMap[a.ticker] || null;
        const bars = ohlcRecent?.series?.[a.ticker] || null;
        const ev = C.evaluateCustomAlert(a, s, bars, refDate);
        if (ev.triggered) triggeredCnt++;
        const typeLbl = a.type === "price_above" ? (isAr()?"سعر ≥":"Price ≥") : a.type === "price_below" ? (isAr()?"سعر ≤":"Price ≤") : a.type === "breakout" ? (isAr()?"اختراق قمة (يوم)":"Breakout (days)") : (isAr()?"حجم نسبي ≥ x":"RelVol ≥ x");
        return `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:${ev.triggered?"#fef2f2":"var(--surface-soft)"};border:1px solid ${ev.triggered?"#fecaca":"var(--line2)"};font-size:12.5px">
          <div style="min-width:0;overflow-wrap:anywhere"><strong class="font-mono">${a.ticker}</strong> • <span class="ltr">${typeLbl} <strong class="font-mono">${a.threshold}</strong></span> <span class="muted" style="font-size:11.5px">— <span class="ltr">${isAr()?ev.detailAr:ev.detailEn}</span></span></div>
          <div class="chip-row">${ev.triggered?`<span class="pill pill-dn" style="font-size:10.5px">🔔 ${isAr()?"متحقق":"Triggered"}</span>`:`<span class="pill pill-slate" style="font-size:10.5px">${ev.available?(isAr()?"بانتظار":"Watching"):na}</span>`}<button class="btn-ghost btn-sm" style="color:var(--dn);padding:2px 6px" data-aldel="${a.id}">✕</button></div>
        </div>`;
      }).join("");
      const alMeta = [
        triggeredCnt > 0 ? `<span class="pill pill-dn">🔔 ${triggeredCnt} ${isAr()?"متحقق":"triggered"}</span>` : "",
        `<span class="pill pill-slate font-mono">${customAlerts.length} ${isAr()?"تنبيه":"alerts"}</span>`,
      ].join("");
      const alBody = `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
          <div class="muted" style="font-size:12px">${isAr()?"تُفحص محلياً فوراً عند فتح التطبيق — وللتنبيه أثناء الجلسة عبر تيليجرام، اربط Worker الخاص بك من تبويب «الأدوات».":"Checked in-app on open. Sync to your private Cloudflare Worker in Tools for background Telegram alerts."}</div>
          <button type="button" class="btn-soft btn-sm" data-tab="data">⚡ ${isAr()?"إعداد Worker":"Worker Setup"}</button>
        </div>
        <form id="al-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;align-items:end;margin-bottom:10px">
          <label class="ctrl-lbl" style="min-width:0"><span>${isAr()?"الرمز":"Ticker"}</span><input id="al-ticker" list="egx-tickers-dl" placeholder="COMI" required class="font-mono ltr" style="width:100%;box-sizing:border-box" /></label>
          <label class="ctrl-lbl" style="min-width:0"><span>${isAr()?"نوع التنبيه":"Type"}</span><select id="al-type" style="width:100%;box-sizing:border-box"><option value="price_above">${isAr()?"سعر ≥ (اختراق صاعد)":"Price ≥"}</option><option value="price_below">${isAr()?"سعر ≤ (دعم/وقف)":"Price ≤"}</option><option value="breakout">${isAr()?"اختراق قمة (عدد أيام)":"Breakout N-day high"}</option><option value="volume_spike">${isAr()?"حجم نسبي ≥ (مضاعف)":"Volume Spike ≥ x"}</option></select></label>
          <label class="ctrl-lbl" style="min-width:0"><span>${isAr()?"القيمة":"Value"}</span><input id="al-thr" type="number" step="any" min="0.001" placeholder="135" required class="font-mono ltr" style="width:100%;box-sizing:border-box" /></label>
          <button type="submit" class="btn-blue btn-sm" style="height:36px">+ ${isAr()?"إضافة تنبيه":"Add Alert"}</button>
        </form>
        <div style="display:flex;flex-direction:column;gap:6px">${rowsHtml || `<div class="muted" style="font-size:12.5px">${isAr()?"لا توجد تنبيهات مخصصة بعد.":"No custom alerts yet."}</div>`}</div>`;
      renderDetailsSec(alEl, "alerts", {
        titleHtml: `🔔 ${isAr()?"تنبيهاتي المخصصة":"My Custom Alerts"}`,
        metaHtml: alMeta,
        bodyHtml: alBody,
        defaultOpen: false,
      });
      const alForm = document.getElementById("al-form");
      if (alForm) alForm.onsubmit = (e) => {
        e.preventDefault();
        const tk = String(document.getElementById("al-ticker").value || "").trim().toUpperCase();
        const tp = document.getElementById("al-type").value;
        const thr = parseFloat(document.getElementById("al-thr").value);
        if (!tk || !(thr > 0)) return;
        customAlerts.unshift({ id: `${Date.now()}-${tk}`, ticker: tk, type: tp, threshold: thr, createdAt: new Date().toISOString() });
        save(LS.alerts, customAlerts);
        journalDetailsOpen.alerts = true;
        renderPortfolio();
        scheduleAutoSync();
        showToast(isAr() ? `تمت إضافة تنبيه ${tk}` : `Added alert for ${tk}`);
      };
      alEl.querySelectorAll("[data-aldel]").forEach((b) => {
        b.onclick = () => { customAlerts = customAlerts.filter((x) => x.id !== b.dataset.aldel); save(LS.alerts, customAlerts); journalDetailsOpen.alerts = true; renderPortfolio(); scheduleAutoSync(); };
      });
    }
  }

  // ================= MODALS (Deep Dive, Trade Manager, Edit, Fees) =================
  function buildLadderSvg(s) {
    const rawM = [
      { key: "SMA200", lbl: "SMA200", val: s.sma200, col: "#6d3bd6" },
      { key: "S1", lbl: "S1", val: s.pivotS1, col: "#64748b" },
      { key: "SL", lbl: "SL", val: s.stopLoss, col: "#dc2626" },
      { key: "SMA50", lbl: "SMA50", val: s.sma50, col: "#d97706" },
      { key: "NOW", lbl: isAr()?"السعر":"Now", val: s.close, col: "#1e6fd9", pinned: true },
      { key: "TP1", lbl: "TP1", val: s.tp1, col: "#15803d" },
      { key: "TP2", lbl: "TP2", val: s.tp2, col: "#047857" },
    ].filter((m) => m.val && m.val > 0);
    const vals = rawM.map((m) => m.val);
    const min = Math.min(...vals) * 0.985, max = Math.max(...vals) * 1.015;
    const W = 600, H = 132, lineY = 74;
    const placed = C.layoutLadderMarkers(rawM, min, max, W, 42, 92);
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" dir="ltr">
      <line x1="28" y1="${lineY}" x2="${W-28}" y2="${lineY}" stroke="#cbd5e1" stroke-width="3" stroke-linecap="round"/>
      ${placed.map((m) => `
        <line x1="${m.x.toFixed(1)}" y1="${lineY}" x2="${m.x.toFixed(1)}" y2="${m.labelY + (m.labelY < lineY ? 5 : -10)}" stroke="${m.col}" stroke-width="${m.pinned?2.2:1.4}" stroke-dasharray="${m.pinned?"":"2 2"}"/>
        <circle cx="${m.x.toFixed(1)}" cy="${lineY}" r="${m.pinned?6:4.2}" fill="${m.col}" stroke="#fff" stroke-width="1.5"/>
        <text x="${m.x.toFixed(1)}" y="${m.labelY}" text-anchor="middle" font-size="11" font-weight="800" fill="${m.col}" font-family="IBM Plex Mono,monospace">${m.lbl} ${fmt(m.val, 1)}</text>
      `).join("")}
    </svg>`;
  }

  const kv = (k, v) => `<div class="kv-row"><span class="kv-k">${k}</span><span class="kv-v ltr">${v}</span></div>`;

  // Item 7: Native SVG candlestick chart with dashed Entry / SL / TP1 / TP2 overlay lines
  function buildTradeOverlaySvg(ticker, bars, overlay) {
    if (!Array.isArray(bars) || bars.length < 5) {
      return `<div class="muted" style="font-size:12.5px;padding:18px;text-align:center">${isAr()?"البيانات التاريخية اليومية غير متاحة لهذا السهم بعد.":"Daily candle history unavailable for this ticker."}</div>`;
    }
    const vis = bars.slice(-90);
    const W = 680, H = 250, pL = 12, pR = 68, pT = 18, pB = 26;
    const cW = W - pL - pR, cH = H - pT - pB;
    const levels = [
      overlay?.entry > 0 ? { lbl: overlay.isMyTrade ? "دخول" : "سعر", val: Number(overlay.entry), col: "#2563eb", dash: "5 3" } : null,
      overlay?.sl > 0 ? { lbl: "SL", val: Number(overlay.sl), col: "#dc2626", dash: "6 3" } : null,
      overlay?.tp1 > 0 ? { lbl: "TP1", val: Number(overlay.tp1), col: "#16a34a", dash: "5 3" } : null,
      overlay?.tp2 > 0 ? { lbl: "TP2", val: Number(overlay.tp2), col: "#047857", dash: "3 3" } : null,
    ].filter(Boolean);

    let lo = Math.min(...vis.map((b) => Number(b[3])));
    let hi = Math.max(...vis.map((b) => Number(b[2])));
    levels.forEach((lv) => { if (lv.val > 0) { lo = Math.min(lo, lv.val); hi = Math.max(hi, lv.val); } });
    const pad = Math.max((hi - lo) * 0.08, hi * 0.015);
    lo -= pad; hi += pad;
    const rng = Math.max(hi - lo, 0.001);
    const yOf = (v) => pT + ((hi - v) / rng) * cH;
    const step = cW / vis.length;
    const bw = Math.max(1.8, Math.min(6, step * 0.62));

    const gridYs = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const v = hi - f * rng;
      const y = yOf(v);
      return `<line x1="${pL}" y1="${y.toFixed(1)}" x2="${W - pR}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="0.8"/>
        <text x="${W - pR + 4}" y="${(y + 3.5).toFixed(1)}" text-anchor="start" font-size="9.5" fill="#64748b" font-family="IBM Plex Mono,monospace">${fmt(v, v < 5 ? 3 : 2)}</text>`;
    }).join("");

    const candles = vis.map((b, i) => {
      const o = Number(b[1]), h = Number(b[2]), l = Number(b[3]), c = Number(b[4]);
      const x = pL + i * step + step / 2;
      const col = c >= o ? "#16a34a" : "#dc2626";
      const yTop = yOf(Math.max(o, c)), yBot = yOf(Math.min(o, c));
      return `<line x1="${x.toFixed(1)}" y1="${yOf(h).toFixed(1)}" x2="${x.toFixed(1)}" y2="${yOf(l).toFixed(1)}" stroke="${col}" stroke-width="1"/>
        <rect x="${(x - bw / 2).toFixed(1)}" y="${yTop.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1.2, yBot - yTop).toFixed(1)}" fill="${col}" rx="0.5"/>`;
    }).join("");

    const lvLines = levels.map((lv) => {
      const y = yOf(lv.val);
      const txt = `${lv.lbl === "دخول" ? "Entry" : lv.lbl === "سعر" ? "Now" : lv.lbl} ${fmt(lv.val, lv.val < 5 ? 3 : 2)}`;
      const pillW = Math.max(76, txt.length * 6.5 + 12);
      return `<line x1="${pL}" y1="${y.toFixed(1)}" x2="${W - pR}" y2="${y.toFixed(1)}" stroke="${lv.col}" stroke-width="1.6" stroke-dasharray="${lv.dash}"/>
        <rect x="${pL + 2}" y="${(y - 9).toFixed(1)}" width="${pillW.toFixed(0)}" height="16" rx="4" fill="${lv.col}" opacity="0.94"/>
        <text x="${(pL + 2 + pillW / 2).toFixed(1)}" y="${(y + 2.5).toFixed(1)}" text-anchor="middle" direction="ltr" font-size="9.5" font-weight="700" fill="#fff" font-family="IBM Plex Mono,monospace">${txt}</text>`;
    }).join("");

    const dFirst = vis[0][0], dMid = vis[Math.floor(vis.length / 2)][0], dLast = vis[vis.length - 1][0];
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;background:#fff;direction:ltr" dir="ltr">
      ${gridYs}
      ${candles}
      ${lvLines}
      <text x="${pL}" y="${H - 7}" text-anchor="start" font-size="9.5" fill="#64748b" font-family="IBM Plex Mono,monospace">${dFirst}</text>
      <text x="${pL + cW / 2}" y="${H - 7}" text-anchor="middle" font-size="9.5" fill="#64748b" font-family="IBM Plex Mono,monospace">${dMid}</text>
      <text x="${W - pR}" y="${H - 7}" text-anchor="end" font-size="9.5" fill="#64748b" font-family="IBM Plex Mono,monospace">${dLast}</text>
    </svg>`;
  }

  function openDetailModal(s, tradeOverlay) {
    if (!s) return;
    const myTrade = tradeOverlay || (() => {
      const jt = journal.find((x) => {
        if (x.ticker !== s.ticker) return false;
        const m = x.mode || "real";
        if (state.journalView === "real" && m !== "real") return false;
        if (state.journalView === "paper" && m !== "paper") return false;
        return C.computePortfolioItem(x, s.close, fees, todayIso()).remainShares > 0;
      });
      if (!jt) return null;
      const cc = C.computePortfolioItem(jt, s.close, fees, todayIso());
      return { isMyTrade: true, entry: cc.avgEntry, sl: jt.sl, tp1: jt.tp1, tp2: jt.tp2 };
    })();
    const ov = myTrade || { isMyTrade: false, entry: s.close, sl: s.stopLoss, tp1: s.tp1, tp2: s.tp2 };
    const ovTitle = ov.isMyTrade
      ? (isAr() ? `📈 شارت صفقتي على ${s.ticker} (الدخول والوقف والأهداف)` : `📈 My Trade Chart — ${s.ticker}`)
      : (isAr() ? `📈 شارت ${s.ticker} اليومي (مع مستويات الفرز المقترحة — غير مثبتة الربحية)` : `📈 ${s.ticker} Daily Chart (suggested levels)`);

    const tvUrl = `https://s.tradingview.com/widgetembed/?symbol=EGX:${encodeURIComponent(s.ticker)}&interval=D&theme=light&style=1&locale=${isAr()?"ar_AE":"en"}&hide_side_toolbar=1&allow_symbol_change=0&studies=MASimple%40tv-basicstudies&toolbar_bg=rgba(0,0,0,0)`;
    document.getElementById("detail-header").innerHTML = `
      <span class="font-mono" style="font-size:17px;font-weight:800;color:var(--navy)">${s.ticker}</span>
      <strong>${stockName(s)}</strong>
      <span class="pill pill-slate">${sectorLabel(s.sectorKey)}</span>
      ${s.shariah?`<span class="pill pill-up">☪ EGX33</span>`:""}
      <a href="https://www.tradingview.com/symbols/EGX-${s.ticker}/" target="_blank" rel="noopener" class="sec-link" style="font-size:12px">TV ↗</a>
      <a href="https://www.mubasher.info/markets/EGX/stocks/${s.ticker}" target="_blank" rel="noopener" class="sec-link" style="font-size:12px">${isAr()?"مباشر ↗":"Mubasher ↗"}</a>
    `;
    document.getElementById("detail-body").innerHTML = `
      <div style="border:1px solid var(--line-std);border-radius:14px;overflow:hidden;background:#fff">
        <div style="padding:8px 12px;background:var(--surface-soft);border-bottom:1px solid var(--line2);display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;font-size:12px">
          <strong>${ovTitle}</strong>
          <span class="muted">${isAr()?"بيانات يومية مسجّلة (90 جلسة)":"Recorded daily bars (90d)"}</span>
        </div>
        <div id="detail-overlay-chart">${ohlcRecent?.series?.[s.ticker] ? buildTradeOverlaySvg(s.ticker, ohlcRecent.series[s.ticker], ov) : `<div class="muted" style="padding:18px;text-align:center;font-size:12.5px">${isAr()?"جاري تحميل الشموع اليومية...":"Loading daily candles..."}</div>`}</div>
      </div>
      <div style="border:1px solid var(--line-std);border-radius:14px;padding:12px;background:var(--surface-soft)">
        <div style="font-size:12px;font-weight:800;margin-bottom:4px">🪜 ${isAr()?"خريطة المستويات السعرية (بدون تداخل)":"Price Ladder (anti-collision)"}</div>
        ${buildLadderSvg(s)}
      </div>
      <details style="border:1px solid var(--line-std);border-radius:14px;overflow:hidden;background:#fff">
        <summary style="padding:10px 12px;cursor:pointer;font-size:12.5px;font-weight:700;background:var(--surface-soft)">${isAr()?"عرض شارت TradingView التفاعلي (يتطلب إنترنت)":"Show TradingView interactive widget"}</summary>
        <iframe src="${tvUrl}" style="width:100%;height:300px;border:0;display:block" loading="lazy" title="Chart ${s.ticker}"></iframe>
      </details>
      <div class="two-col">
        <div class="card" style="padding:12px 14px">
          <strong style="font-size:12.5px;color:var(--blue)">${isAr()?"أساسي":"Fundamentals"} (${s.fAvailCount}/8)</strong>
          ${kv("P/E", s.pe!=null?fmt(s.pe,2)+"x":"—")}
          ${kv("P/B", s.pb!=null?fmt(s.pb,2)+"x":"—")}
          ${kv("ROE vs T-Bill", s.roe!=null?`${fmt(s.roe,1)}% (${s.roeExcess>=0?"+":""}${fmt(s.roeExcess,1)}%)`:"—")}
          ${kv("D/E", s.de!=null?fmt(s.de,2):"—")}
          ${kv(isAr()?"هامش صافي":"Net Margin", s.netMargin!=null?fmt(s.netMargin,1)+"%":"—")}
          ${kv(isAr()?"توزيعات":"Div Yield", s.divYield!=null?fmt(s.divYield,2)+"%":"—")}
        </div>
        <div class="card" style="padding:12px 14px">
          <strong style="font-size:12.5px;color:var(--up)">${isAr()?"فني وقوة نسبية":"Technical & RS"}</strong>
          ${kv("RSI (14)", fmt(s.rsi,1))}
          ${kv("MACD / Signal", `${fmt(s.macd,2)} / ${fmt(s.macdSignal,2)}`)}
          ${kv("RS 1M / 3M vs EGX30", `${fmtSignedPct(s.rs1M,1)} / ${fmtSignedPct(s.rs3M,1)}`)}
          ${kv("SMA20 / 50 / 200", `${fmt(s.sma20,1)} / ${fmt(s.sma50,1)} / ${fmt(s.sma200,1)}`)}
          ${kv("ATR / ADX", `${fmt(s.atr,2)} / ${fmt(s.adx,1)}`)}
          ${kv(isAr()?"التقييم الكلي":"Total Score", `${s.totalScore.toFixed(1)} / 100`)}
        </div>
      </div>
      <div class="chip-row">
        <button class="btn-blue btn-sm" data-act="paper" data-ticker="${s.ticker}">+ ${isAr()?"اشتريت / أضف لمحفظتي":"I Bought"}</button>
        <button class="btn-soft btn-sm" data-act="edit" data-ticker="${s.ticker}">✏️ ${isAr()?"تعديل البيانات الأساسية":"Edit fundamentals"}</button>
        <button class="btn-ghost btn-sm" data-open-chart="${s.ticker}">📈 ${isAr()?"فتح في شاشة الشارتات":"Open in Charts"}</button>
      </div>
    `;
    document.getElementById("modal-detail").classList.remove("hidden");
    if (!ohlcRecent?.series?.[s.ticker]) {
      ensureOhlcData((d) => {
        const host = document.getElementById("detail-overlay-chart");
        if (host) host.innerHTML = buildTradeOverlaySvg(s.ticker, d?.series?.[s.ticker] || null, ov);
      });
    }
  }

  function openTradeModal(id) {
    const idx = journal.findIndex((x) => x.id === id);
    if (idx < 0) return;
    managingId = id;
    const item = journal[idx];
    const tIso = todayIso();
    const calc = C.computePortfolioItem(item, lastResult.allMap[item.ticker]?.close ?? null, fees, tIso);
    const lotsList = Array.isArray(calc.lotDetails)
      ? calc.lotDetails
      : (Array.isArray(item.lots) && item.lots.length ? item.lots : [{ shares: item.shares, price: item.entryPrice, date: item.date }]).map((l, i) => ({
          idx: i,
          date: String(l.date || item.date || "").slice(0, 10),
          shares: Number(l.shares || 0),
          price: Number(l.price || 0),
          fee: Number.isFinite(Number(l.fee)) ? Number(l.fee) : C.calcThndrFee(Number(l.shares || 0) * Number(l.price || 0), fees).total,
          isT0: typeof l.isT0 === "boolean" ? l.isT0 : Boolean(fees.isT0),
        }));
    const sellsList = Array.isArray(calc.sellDetails)
      ? calc.sellDetails
      : (Array.isArray(item.sells) ? item.sells : []).map((x, i) => ({
          idx: i,
          date: String(x.date || tIso).slice(0, 10),
          shares: Number(x.shares || 0),
          price: Number(x.price || 0),
          fee: Number.isFinite(Number(x.fee)) ? Number(x.fee) : C.calcThndrFee(Number(x.shares || 0) * Number(x.price || 0), fees).total,
          isT0: typeof x.isT0 === "boolean" ? x.isT0 : Boolean(fees.isT0),
          settled: true,
          settleDate: null,
        }));

    const execRowsHtml = [
      ...lotsList.map((l) => `<tr>
        <td><span class="pill pill-blue" style="padding:1px 5px;font-size:10px">${isAr()?"شراء":"Buy"}</span> <span class="font-mono ltr">${l.date || "—"}</span>${l.isT0 ? ` <span class="pill pill-slate" style="padding:0 4px;font-size:9.5px">T0</span>` : ""}</td>
        <td class="num font-mono ltr">${fmtInt(l.shares)}</td>
        <td class="num font-mono ltr">${fmtPx(l.price)}</td>
        <td class="num font-mono ltr">${fmt(l.fee, 2)}</td>
        <td class="num"><button type="button" class="btn-ghost btn-sm" style="color:var(--dn);padding:2px 6px" data-del-lot="${l.idx}" title="${isAr()?"حذف الدفعة":"Delete lot"}">✕</button></td>
      </tr>`),
      ...sellsList.map((s) => `<tr>
        <td><span class="pill pill-up" style="padding:1px 5px;font-size:10px">${isAr()?"بيع":"Sell"}</span> <span class="font-mono ltr">${s.date || "—"}</span>${s.isT0 ? ` <span class="pill pill-slate" style="padding:0 4px;font-size:9.5px">T0</span>` : (!s.settled && s.settleDate ? ` <span class="pill pill-amber" style="padding:0 4px;font-size:9.5px">T+2</span>` : "")}</td>
        <td class="num font-mono ltr">${fmtInt(s.shares)}</td>
        <td class="num font-mono ltr">${fmtPx(s.price)}</td>
        <td class="num font-mono ltr">${fmt(s.fee, 2)}</td>
        <td class="num"><button type="button" class="btn-ghost btn-sm" style="color:var(--dn);padding:2px 6px" data-del-sell="${s.idx}" title="${isAr()?"حذف البيع":"Delete sell"}">✕</button></td>
      </tr>`),
    ].join("");

    const rBadge = (calc.rMultiple !== null && calc.rMultiple !== undefined && Number.isFinite(Number(calc.rMultiple)))
      ? ` | R: <strong class="${Number(calc.rMultiple) >= 0 ? "up-txt" : "dn-txt"}">${Number(calc.rMultiple) >= 0 ? "+" : ""}${fmt(calc.rMultiple, 2)}R</strong>`
      : "";
    const curPxStr = Number.isFinite(Number(calc.curPrice)) ? fmtPx(calc.curPrice) : "";

    document.getElementById("trade-modal-title").textContent = `${isAr()?"إدارة الصفقة:":"Manage:"} ${item.ticker} (${fmtInt(calc.remainShares)} ${isAr()?"سهم":"sh"})`;
    document.getElementById("trade-modal-body").innerHTML = `
      <div class="chip-row" style="justify-content:space-between">
        <button type="button" id="tm-mode" class="btn-soft btn-sm">${isAr()?`النوع: ${item.mode==="real"?"فعلي ✅":"ورقي 📝"} (اضغط للتبديل)`:`Mode: ${item.mode}`}</button>
        <span class="font-mono ltr" style="font-size:12px">Avg: <strong>${fmtPx(calc.avgEntry)}</strong> | Div: <strong>${fmtInt(calc.dividends)}</strong>${rBadge}</span>
      </div>
      <div class="card" style="padding:12px;background:var(--surface-soft)">
        <strong style="font-size:12.5px;color:var(--blue)">+ ${isAr()?"تعزيز شراء (DCA)":"Add DCA Lot"}</strong>
        <div class="tm-grid-3">
          <label class="ctrl-lbl" style="min-width:0"><span>${isAr()?"الكمية (أسهم)":"Quantity"}</span><input id="tm-buy-qty" type="number" step="1" min="1" placeholder="100" class="font-mono ltr" /></label>
          <label class="ctrl-lbl" style="min-width:0"><span>${isAr()?"سعر الشراء":"Buy Price"}</span><input id="tm-buy-px" type="number" step="any" min="0.001" value="${curPxStr}" class="font-mono ltr" /></label>
          <label class="ctrl-lbl" style="min-width:0"><span>${isAr()?"تاريخ الشراء":"Buy Date"}</span><input id="tm-buy-date" type="date" value="${tIso}" class="font-mono ltr" /></label>
        </div>
        <button type="button" id="tm-add-lot" class="btn-blue btn-sm" style="width:100%;margin-top:8px">${isAr()?"إضافة وحساب المتوسط":"Add & recalculate avg"}</button>
      </div>
      <div class="card" style="padding:12px;background:var(--surface-soft)">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px">
          <strong style="font-size:12.5px;color:var(--up)">− ${isAr()?"بيع جزئي / إغلاق (T+2)":"Partial / Full Exit (T+2)"}</strong>
          <div class="chip-row">
            <button type="button" class="chip-btn" style="padding:3px 8px;font-size:11px" data-sellpct="25">25%</button>
            <button type="button" class="chip-btn" style="padding:3px 8px;font-size:11px" data-sellpct="50">50%</button>
            <button type="button" class="chip-btn" style="padding:3px 8px;font-size:11px" data-sellpct="100">100%</button>
          </div>
        </div>
        <div class="tm-grid-3">
          <label class="ctrl-lbl" style="min-width:0"><span>${isAr()?"الكمية (أسهم)":"Sell Qty"}</span><input id="tm-sell-qty" type="number" step="1" min="1" max="${calc.remainShares}" value="${calc.remainShares}" class="font-mono ltr" /></label>
          <label class="ctrl-lbl" style="min-width:0"><span>${isAr()?"سعر البيع":"Sell Price"}</span><input id="tm-sell-px" type="number" step="any" min="0.001" value="${curPxStr}" class="font-mono ltr" /></label>
          <label class="ctrl-lbl" style="min-width:0"><span>${isAr()?"تاريخ البيع":"Sell Date"}</span><input id="tm-sell-date" type="date" value="${tIso}" class="font-mono ltr" /></label>
        </div>
        <label style="display:flex;align-items:center;gap:6px;font-size:12px;margin-top:8px;cursor:pointer"><input id="tm-sell-t0" type="checkbox" ${fees.isT0 ? "checked" : ""} style="width:auto" /> ${isAr()?"تداول نفس الجلسة (T0 — تسوية فورية ودمغة T0)":"Same-day trade (T0 — instant settlement)"}</label>
        <label style="display:flex;align-items:center;gap:6px;font-size:12px;margin-top:6px;cursor:pointer"><input id="tm-be" type="checkbox" checked style="width:auto" /> ${isAr()?"رفع وقف الخسارة لنقطة التعادل بعد البيع":"Move SL to breakeven"}</label>
        <button type="button" id="tm-add-sell" class="btn-soft btn-sm" style="width:100%;margin-top:8px;background:var(--up);color:#fff;border-color:var(--up)">${isAr()?"تسجيل البيع":"Record Sell"}</button>
      </div>
      <div class="card" style="padding:12px;background:var(--surface-soft)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
          <strong style="font-size:12.5px;color:var(--navy)">📜 ${isAr()?"سجل التنفيذات (شراء وبيع)":"Execution History"}</strong>
          <span class="muted font-mono" style="font-size:11px">${lotsList.length} ${isAr()?"شراء":"buy"} • ${sellsList.length} ${isAr()?"بيع":"sell"}</span>
        </div>
        <div class="tbl-wrap" style="max-height:220px;background:#fff;border:1px solid var(--line2);border-radius:10px">
          <table class="exec-hist-tbl">
            <thead><tr>
              <th>${isAr()?"التاريخ":"Date"}</th>
              <th class="num">${isAr()?"الكمية":"Qty"}</th>
              <th class="num">${isAr()?"السعر":"Price"}</th>
              <th class="num">${isAr()?"العمولة":"Fee"}</th>
              <th class="num">${isAr()?"حذف":"Del"}</th>
            </tr></thead>
            <tbody>${execRowsHtml}</tbody>
          </table>
        </div>
      </div>
      <div class="card" style="padding:12px;background:var(--surface-soft)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
          <strong style="font-size:12.5px;color:var(--navy)">🎯 ${isAr()?"تعديل الوقف والأهداف (SL / TP1 / TP2)":"Edit SL / TP1 / TP2"}</strong>
          ${item.initialSl ? `<span class="muted font-mono" style="font-size:11px">${isAr()?"الوقف الأولي:":"Initial SL:"} ${fmtPx(item.initialSl)}</span>` : ""}
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:8px">
          <label class="ctrl-lbl" style="min-width:0"><span>SL</span><input id="tm-sl" type="number" step="any" min="0" value="${item.sl??""}" class="font-mono ltr" /></label>
          <label class="ctrl-lbl" style="min-width:0"><span>TP1</span><input id="tm-tp1" type="number" step="any" min="0" value="${item.tp1??""}" class="font-mono ltr" /></label>
          <label class="ctrl-lbl" style="min-width:0"><span>TP2</span><input id="tm-tp2" type="number" step="any" min="0" value="${item.tp2??""}" class="font-mono ltr" /></label>
        </div>
        <button type="button" id="tm-save-levels" class="btn-soft btn-sm" style="width:100%;margin-top:8px">${isAr()?"حفظ المستويات":"Save levels"}</button>
      </div>
      <div class="card" style="padding:12px;background:var(--surface-soft)">
        <strong style="font-size:12.5px;color:var(--indigo)">📝 ${isAr()?"سبب الصفقة وخطة الخروج (قبل الشراء)":"Pre-Trade Reason & Exit Plan"}</strong>
        <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">
          <label class="ctrl-lbl"><span>${isAr()?"سبب الدخول":"Entry Reason"}</span><input id="tm-reason" type="text" value="${String(item.reason||"").replace(/"/g,"&quot;")}" placeholder="${isAr()?"لماذا اشتريت هذا السهم؟":"Why did you enter?"}" /></label>
          <label class="ctrl-lbl"><span>${isAr()?"خطة الخروج":"Exit Plan"}</span><input id="tm-exit-plan" type="text" value="${String(item.exitPlan||"").replace(/"/g,"&quot;")}" placeholder="${isAr()?"متى تبيع أو تقلل؟":"When will you exit?"}" /></label>
          <button type="button" id="tm-save-plan" class="btn-soft btn-sm">${isAr()?"حفظ الخطة":"Save Plan"}</button>
        </div>
      </div>
      <div class="card" style="padding:12px;background:var(--surface-soft)">
        <strong style="font-size:12.5px;color:${calc.status==="closed"?"var(--blue)":"var(--muted)"}">🔎 ${isAr()?"مراجعة ما بعد البيع":"Post-Trade Review"}</strong>
        <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">
          <label class="ctrl-lbl"><span>${isAr()?"هل التزمت بالخطة؟":"Followed Plan?"}</span>
            <select id="tm-followed">
              <option value="" ${!item.review?.followedPlan?"selected":""}>${isAr()?"— لم تُراجع بعد —":"— Not reviewed —"}</option>
              <option value="yes" ${item.review?.followedPlan==="yes"?"selected":""}>${isAr()?"نعم — التزام كامل بالخطة":"Yes — fully followed"}</option>
              <option value="partial" ${item.review?.followedPlan==="partial"?"selected":""}>${isAr()?"جزئياً — عدّلت أثناء الصفقة":"Partially"}</option>
              <option value="no" ${item.review?.followedPlan==="no"?"selected":""}>${isAr()?"لا — خالفت الوقف/الخطة":"No — broke plan"}</option>
            </select>
          </label>
          <label class="ctrl-lbl"><span>${isAr()?"الدرس المستفاد":"Lesson Learned"}</span><input id="tm-lesson" type="text" value="${String(item.review?.lesson||"").replace(/"/g,"&quot;")}" placeholder="${isAr()?"إيه اللي اتعلمته من الصفقة دي؟":"Key takeaway"}" /></label>
          <button type="button" id="tm-save-review" class="btn-blue btn-sm">${isAr()?"حفظ المراجعة":"Save Review"}</button>
        </div>
      </div>
      <div class="card" style="padding:12px;background:var(--surface-soft)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
          <strong style="font-size:12.5px;color:var(--amber)">💰 ${isAr()?"التوزيعات النقدية (ج.م)":"Cash Dividends (EGP)"}</strong>
          <span class="font-mono ltr" style="font-size:11.5px;font-weight:700">${isAr()?"الحالي:":"Current:"} ${fmtInt(calc.dividends)}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin-top:8px">
          <label class="ctrl-lbl" style="flex:1;min-width:110px"><span>${isAr()?"المبلغ (ج.م)":"Amount (EGP)"}</span><input id="tm-div" type="number" step="any" min="0" placeholder="500" class="font-mono ltr" /></label>
          <button type="button" id="tm-add-div" class="btn-soft btn-sm" style="height:36px">+ ${isAr()?"أضف":"Add"}</button>
          <button type="button" id="tm-set-div" class="btn-ghost btn-sm" style="height:36px">${isAr()?"تعيين":"Set"}</button>
          <button type="button" id="tm-reset-div" class="btn-ghost btn-sm" style="height:36px;color:var(--dn)">${isAr()?"تصفير":"Reset"}</button>
        </div>
      </div>
    `;
    const tmBody = document.getElementById("trade-modal-body");
    document.getElementById("modal-trade").classList.remove("hidden");

    tmBody.querySelectorAll("[data-sellpct]").forEach((btn) => {
      btn.onclick = () => {
        const pct = Number(btn.dataset.sellpct);
        const sq = document.getElementById("tm-sell-qty");
        if (!sq || !(calc.remainShares > 0)) return;
        sq.value = pct >= 100
          ? calc.remainShares
          : Math.max(1, Math.min(calc.remainShares, Math.round((calc.remainShares * pct) / 100)));
      };
    });

    tmBody.querySelectorAll("[data-del-lot]").forEach((btn) => {
      btn.onclick = () => {
        const lotIdx = parseInt(btn.dataset.delLot, 10);
        const curLots = Array.isArray(item.lots) && item.lots.length > 0
          ? item.lots
          : [{ shares: item.shares, price: item.entryPrice, date: item.date, fee: item.fee, isT0: item.isT0 }];
        const hasSells = Array.isArray(item.sells) && item.sells.length > 0;
        if (curLots.length <= 1) {
          return showToast(hasSells
            ? (isAr() ? "لا يمكن حذف آخر دفعة شراء مع وجود عمليات بيع مسجّلة — احذف عمليات البيع أولاً." : "Cannot delete the last buy lot while sells exist — delete sells first.")
            : (isAr() ? "لا يمكن حذف آخر دفعة شراء — احذف الصفقة بالكامل من الجدول." : "Cannot delete the only buy lot — delete the trade from the table."));
        }
        const target = curLots[lotIdx];
        if (!target) return;
        const msg = isAr()
          ? `هل أنت متأكد من حذف دفعة شراء ${target.shares} سهم بسعر ${fmtPx(target.price)}؟`
          : `Delete buy lot of ${target.shares} shares @ ${fmtPx(target.price)}?`;
        if (!window.confirm(msg)) return;
        item.lots = [...curLots];
        item.lots.splice(lotIdx, 1);
        item.shares = item.lots.reduce((a, l) => a + Number(l.shares || 0), 0);
        if (item.lots[0]) item.entryPrice = Number(item.lots[0].price || item.entryPrice);
        save(LS.journal, journal); renderAll(); scheduleAutoSync(); openTradeModal(id);
        showToast(isAr() ? "تم حذف دفعة الشراء" : "Buy lot deleted");
      };
    });

    tmBody.querySelectorAll("[data-del-sell]").forEach((btn) => {
      btn.onclick = () => {
        const sellIdx = parseInt(btn.dataset.delSell, 10);
        const curSells = Array.isArray(item.sells) ? item.sells : [];
        const target = curSells[sellIdx];
        if (!target) return;
        const msg = isAr()
          ? `هل أنت متأكد من حذف عملية بيع ${target.shares} سهم بسعر ${fmtPx(target.price)}؟`
          : `Delete sell of ${target.shares} shares @ ${fmtPx(target.price)}?`;
        if (!window.confirm(msg)) return;
        item.sells.splice(sellIdx, 1);
        save(LS.journal, journal); renderAll(); scheduleAutoSync(); openTradeModal(id);
        showToast(isAr() ? "تم حذف عملية البيع" : "Sell deleted");
      };
    });

    document.getElementById("tm-mode").onclick = () => { item.mode = item.mode === "real" ? "paper" : "real"; save(LS.journal, journal); renderAll(); scheduleAutoSync(); openTradeModal(id); };
    document.getElementById("tm-add-lot").onclick = () => {
      const q = parseInt(document.getElementById("tm-buy-qty").value, 10), p = parseFloat(document.getElementById("tm-buy-px").value);
      const dt = document.getElementById("tm-buy-date")?.value || todayIso();
      if (!(q > 0 && p > 0)) return showToast(isAr()?"أدخل كمية وسعر صحيح":"Enter positive values");
      const pxClean = Number(p.toFixed(3));
      const frozenFee = Number(C.calcThndrFee(q * pxClean, fees).total.toFixed(2));
      item.lots = Array.isArray(item.lots) && item.lots.length ? item.lots : [{ shares: item.shares, price: item.entryPrice, date: item.date }];
      item.lots.push({ shares: q, price: pxClean, date: dt, fee: frozenFee, isT0: Boolean(fees.isT0) });
      save(LS.journal, journal); renderAll(); scheduleAutoSync(); openTradeModal(id); showToast(isAr()?"تم تسجيل التعزيز":"Added DCA lot");
    };
    document.getElementById("tm-add-sell").onclick = () => {
      const q = Math.min(calc.remainShares, parseInt(document.getElementById("tm-sell-qty").value, 10)), p = parseFloat(document.getElementById("tm-sell-px").value);
      const dt = document.getElementById("tm-sell-date")?.value || todayIso();
      const sellIsT0 = Boolean(document.getElementById("tm-sell-t0")?.checked);
      if (!(q > 0 && p > 0)) return showToast(isAr()?"أدخل كمية وسعر صحيح":"Enter positive values");
      const pxClean = Number(p.toFixed(3));
      const sellFeeCfg = { ...fees, isT0: sellIsT0 };
      const frozenFee = Number(C.calcThndrFee(q * pxClean, sellFeeCfg).total.toFixed(2));
      item.sells = item.sells || [];
      item.sells.push({ shares: q, price: pxClean, date: dt, fee: frozenFee, isT0: sellIsT0 });
      if (document.getElementById("tm-be").checked && pxClean > calc.avgEntry * 1.004) {
        item.sl = Number((calc.avgEntry * 1.004).toFixed(3));
        item.levelsUpdatedAt = new Date().toISOString();
      }
      save(LS.journal, journal); renderAll(); scheduleAutoSync(); openTradeModal(id); showToast(isAr()?"تم تسجيل البيع":"Recorded sell");
    };
    document.getElementById("tm-save-levels").onclick = () => {
      const slV = parseFloat(document.getElementById("tm-sl").value);
      const t1V = parseFloat(document.getElementById("tm-tp1").value);
      const t2V = parseFloat(document.getElementById("tm-tp2").value);
      item.sl = Number.isFinite(slV) && slV > 0 ? Number(slV.toFixed(3)) : null;
      item.tp1 = Number.isFinite(t1V) && t1V > 0 ? Number(t1V.toFixed(3)) : null;
      item.tp2 = Number.isFinite(t2V) && t2V > 0 ? Number(t2V.toFixed(3)) : null;
      item.levelsUpdatedAt = new Date().toISOString();
      save(LS.journal, journal); renderAll(); scheduleAutoSync(); openTradeModal(id); showToast(isAr()?"تم تحديث الوقف والأهداف":"Levels saved");
    };
    document.getElementById("tm-save-plan").onclick = () => {
      item.reason = document.getElementById("tm-reason").value.trim();
      item.exitPlan = document.getElementById("tm-exit-plan").value.trim();
      save(LS.journal, journal); renderAll(); openTradeModal(id); showToast(isAr()?"تم حفظ سبب الصفقة والخطة":"Plan saved");
    };
    document.getElementById("tm-save-review").onclick = () => {
      const fp = document.getElementById("tm-followed").value;
      const ls = document.getElementById("tm-lesson").value.trim();
      item.review = (fp || ls) ? { followedPlan: fp || null, lesson: ls, reviewedAt: todayIso() } : null;
      save(LS.journal, journal); renderAll(); openTradeModal(id); showToast(isAr()?"تم حفظ مراجعة الصفقة":"Review saved");
    };
    document.getElementById("tm-add-div").onclick = () => {
      const d = parseFloat(document.getElementById("tm-div").value);
      if (!(d > 0)) return;
      item.dividends = Number(item.dividends || 0) + d;
      save(LS.journal, journal); renderAll(); scheduleAutoSync(); openTradeModal(id); showToast(isAr()?"تمت إضافة التوزيعات":"Dividend added");
    };
    document.getElementById("tm-set-div").onclick = () => {
      const d = parseFloat(document.getElementById("tm-div").value);
      if (!Number.isFinite(d) || d < 0) return showToast(isAr()?"أدخل قيمة صالحة (0 أو أكثر)":"Enter a valid value (>= 0)");
      item.dividends = d;
      save(LS.journal, journal); renderAll(); scheduleAutoSync(); openTradeModal(id); showToast(isAr()?"تم تحديث إجمالي التوزيعات":"Dividends updated");
    };
    document.getElementById("tm-reset-div").onclick = () => {
      if (!(Number(item.dividends || 0) > 0)) return;
      if (!window.confirm(isAr() ? "تصفير إجمالي التوزيعات المسجّلة لهذه الصفقة إلى 0؟" : "Reset recorded dividends for this trade to 0?")) return;
      item.dividends = 0;
      save(LS.journal, journal); renderAll(); scheduleAutoSync(); openTradeModal(id); showToast(isAr()?"تم تصفير التوزيعات":"Dividends reset");
    };
  }

  function getBuyModalContext(ticker) {
    const tIso = todayIso();
    const realEnriched = journal
      .filter((it) => (it.mode || "real") === "real")
      .map((it) => C.computePortfolioItem(it, lastResult.allMap[it.ticker]?.close ?? null, fees, tIso));
    const realOpen = realEnriched.filter((x) => x.status === "open");
    const maxRiskPct = Number(state.maxOpenRiskPct ?? 6);
    const realRisk = C.computeOpenPortfolioRisk(realOpen, fees, state.capital, maxRiskPct);
    const remainingRiskEgp = Math.max(0, Number(realRisk.maxRiskEgp || 0) - Number(realRisk.totalRiskFromCost || 0));
    const ledger = typeof C.computeCashLedger === "function"
      ? C.computeCashLedger({ enrichedItems: realEnriched, cashflows, todayIso: tIso })
      : null;
    const availableCash = ledger && ledger.hasCashflows ? ledger.settledCash : null;
    const tkUp = String(ticker || "").trim().toUpperCase();
    const stock = tkUp ? (lastResult.allMap[tkUp] || null) : null;
    const avgVal30 = stock?.avgVal30 || null;
    return { realRisk, remainingRiskEgp, ledger, availableCash, stock, avgVal30, maxRiskPct };
  }

  function handleBuyPaste() {
    const inp = document.getElementById("buy-paste-inp");
    const raw = (inp?.value || "").trim();
    if (!raw) return showToast(isAr() ? "الصق نص الأمر أولاً (مثال: شراء 500 COMI بسعر 128.50)" : "Paste order text first");
    if (typeof C.parseThndrOrderText !== "function") return showToast(isAr() ? "ميزة الاستخراج غير متاحة" : "Parser unavailable");
    const knownTickers = (lastResult.all || []).map((x) => x.ticker);
    const parsed = C.parseThndrOrderText(raw, knownTickers);
    if (!parsed || !parsed.ok) {
      return showToast(isAr() ? "تعذر استخراج الأمر — تأكد من وجود الرمز والكمية والسعر" : "Could not parse order text");
    }
    if (parsed.ticker) {
      document.getElementById("buy-ticker").value = parsed.ticker;
      const s = lastResult.allMap[parsed.ticker];
      if (s) {
        document.getElementById("buy-price").placeholder = fmtPx(s.close);
        if (s.stopLoss) document.getElementById("buy-sl").placeholder = fmtPx(s.stopLoss);
      }
    }
    if (parsed.shares > 0) document.getElementById("buy-qty").value = parsed.shares;
    if (parsed.price > 0) document.getElementById("buy-price").value = fmtPx(parsed.price);
    updateBuyPreview();
    const sideHint = parsed.side === "sell" ? (isAr() ? " (ملحوظة: النص يبدو أمر بيع)" : " (Note: looks like a sell)") : "";
    showToast(isAr()
      ? `✅ تم الاستخراج: ${parsed.ticker || "—"} • ${parsed.shares || "—"} سهم بسعر ${parsed.price ? fmtPx(parsed.price) : "—"}${sideHint}`
      : `✅ Parsed: ${parsed.ticker || "—"} • ${parsed.shares || "—"} @ ${parsed.price ? fmtPx(parsed.price) : "—"}${sideHint}`);
  }

  function handleCalcBuyQty() {
    const ticker = document.getElementById("buy-ticker")?.value || "";
    const price = parseFloat(document.getElementById("buy-price")?.value) || 0;
    const sl = parseFloat(document.getElementById("buy-sl")?.value) || 0;
    const riskPct = parseFloat(document.getElementById("buy-risk-pct")?.value) || Number(state.riskPct || 1.5);
    if (!(price > 0)) return showToast(isAr() ? "أدخل سعر الشراء أولاً" : "Enter buy price first");
    if (!(sl > 0)) return showToast(isAr() ? "أدخل وقف الخسارة (SL) لحساب الكمية" : "Enter Stop Loss (SL) to size");
    if (sl >= price) {
      updateBuyPreview();
      return showToast(isAr() ? "وقف الخسارة أعلى من سعر الدخول!" : "Stop loss must be below entry price!");
    }
    const ctx = getBuyModalContext(ticker);
    if (typeof C.calcPositionSize === "function") {
      const sz = C.calcPositionSize({
        capital: state.capital,
        riskPct,
        maxPosPct: state.maxPosPct,
        entryPrice: price,
        stopLoss: sl,
        fees,
        remainingRiskEgp: ctx.remainingRiskEgp,
        availableCash: ctx.availableCash,
        avgVal30: ctx.avgVal30,
      });
      if (!sz || !sz.valid) {
        updateBuyPreview();
        return showToast(isAr() ? (sz?.reasonAr || "تعذر حساب الكمية") : (sz?.reasonEn || "Could not calculate quantity"));
      }
      if (sz.shares > 0) {
        document.getElementById("buy-qty").value = sz.shares;
        updateBuyPreview();
        const capNote = sz.cappedBy === "remainingRisk"
          ? (isAr() ? " (حسب ميزانية المخاطرة المتبقية)" : " (capped by remaining risk)")
          : sz.cappedBy === "cash"
            ? (isAr() ? " (حسب الكاش المتاح للشراء)" : " (capped by available cash)")
            : sz.cappedBy === "maxPos"
              ? (isAr() ? ` (بحد أقصى ${state.maxPosPct}% للسهم)` : ` (capped at ${state.maxPosPct}% max pos)`)
              : "";
        showToast(isAr() ? `⚡ الكمية المحسوبة: ${fmtInt(sz.shares)} سهم${capNote}` : `⚡ Calculated: ${fmtInt(sz.shares)} shares${capNote}`);
      } else {
        updateBuyPreview();
        const why = sz.cappedBy === "cash"
          ? (isAr() ? "الكمية 0 — الكاش المتاح للشراء غير كافٍ" : "0 shares — insufficient settled cash")
          : sz.cappedBy === "remainingRisk"
            ? (isAr() ? "الكمية 0 — ميزانية المخاطرة المفتوحة مستنفدة" : "0 shares — open risk budget exhausted")
            : (isAr() ? "الكمية المحسوبة 0 سهم" : "Calculated 0 shares");
        showToast(why);
      }
    } else {
      const budget = Math.min(state.capital * (riskPct / 100), ctx.remainingRiskEgp);
      const maxPos = state.capital * ((state.maxPosPct || 25) / 100);
      const est = Math.max(0, Math.floor(Math.min(budget / (price - sl), maxPos / price)));
      if (est > 0) document.getElementById("buy-qty").value = est;
      updateBuyPreview();
    }
  }

  function updateBuyPreview() {
    const box = document.getElementById("buy-preview-box");
    if (!box) return;
    const ticker = document.getElementById("buy-ticker")?.value || "";
    const p = parseFloat(document.getElementById("buy-price")?.value) || 0;
    const q = parseInt(document.getElementById("buy-qty")?.value, 10) || 0;
    const sl = parseFloat(document.getElementById("buy-sl")?.value) || 0;
    const riskPctInp = parseFloat(document.getElementById("buy-risk-pct")?.value) || Number(state.riskPct || 1.5);
    if (!(p > 0)) {
      box.innerHTML = isAr() ? "أدخل سعر الشراء ووقف الخسارة ثم اضغط «⚡ احسب الكمية» أو أدخل الكمية لحساب العمولة والمخاطرة قبل الحفظ." : "Enter buy price & SL then click Calculate Qty or enter shares to preview fees & risk.";
      return;
    }

    const ctx = getBuyModalContext(ticker);
    const sizerRes = (typeof C.calcPositionSize === "function" && sl > 0 && sl < p)
      ? C.calcPositionSize({
          capital: state.capital,
          riskPct: riskPctInp,
          maxPosPct: state.maxPosPct,
          entryPrice: p,
          stopLoss: sl,
          fees,
          remainingRiskEgp: ctx.remainingRiskEgp,
          availableCash: ctx.availableCash,
          avgVal30: ctx.avgVal30,
        })
      : null;

    const dn10 = sizerRes?.limitDown10 ?? p * 0.90;
    const up10 = sizerRes?.limitUp10 ?? p * 1.10;
    const dn20 = sizerRes?.limitDown20 ?? p * 0.80;
    const up20 = sizerRes?.limitUp20 ?? p * 1.20;
    const limitsHtml = `<div class="muted" style="margin-top:6px;padding-top:6px;border-top:1px solid var(--line2);font-size:11.5px">${isAr()?"حدود السعر EGX:":"EGX Limits:"} <span class="font-mono ltr">±10% (${fmtPx(dn10)} – ${fmtPx(up10)})</span> • <span class="font-mono ltr">±20% (${fmtPx(dn20)} – ${fmtPx(up20)})</span></div>`;

    if (sl > 0 && sl >= p) {
      box.innerHTML = `<div class="dn-txt" style="font-weight:800">🚨 ${isAr()?"وقف الخسارة أعلى من سعر الدخول!":"Stop Loss is at or above entry price!"}</div>
        <div class="muted" style="margin-top:3px;font-size:11.5px">${isAr()?`سعر الدخول ${fmtPx(p)} والوقف ${fmtPx(sl)} — يجب أن يكون الوقف أقل من سعر الدخول.`:`Entry ${fmtPx(p)} vs SL ${fmtPx(sl)} — SL must be below entry.`}</div>${limitsHtml}`;
      return;
    }

    if (!(q > 0)) {
      const remLine = isAr()
        ? `ميزانية المخاطرة المفتوحة المتبقية (الفعلي): <strong class="font-mono ltr">${fmtInt(ctx.remainingRiskEgp)} ج.م</strong>`
        : `Remaining Real open risk budget: <strong class="font-mono ltr">${fmtInt(ctx.remainingRiskEgp)} EGP</strong>`;
      const sizerHint = sizerRes && sizerRes.valid
        ? `<div style="margin-top:3px">${isAr()?`الكمية المقترحة بـ ${riskPctInp}% مخاطرة:`:`Suggested qty at ${riskPctInp}% risk:`} <strong class="font-mono ltr">${fmtInt(sizerRes.shares)}</strong> ${isAr()?"سهم (اضغط «⚡ احسب الكمية»)":"shares (click Calculate Qty)"}</div>`
        : `<div class="muted" style="margin-top:3px">${isAr()?"أدخل وقف الخسارة واضغط «⚡ احسب الكمية» أو أدخل الكمية يدوياً.":"Enter SL and click Calculate Qty, or enter quantity manually."}</div>`;
      box.innerHTML = `<div>${remLine}</div>${sizerHint}${limitsHtml}`;
      return;
    }

    const gross = p * q;
    const buyFee = C.calcThndrFee(gross, fees).total;
    const totalCost = gross + buyFee;
    const parts = [
      isAr()
        ? `التكلفة شاملة العمولة: <strong class="font-mono ltr">${fmtInt(totalCost)} ج.م</strong> <span class="muted">(عمولة شراء ${fmt(buyFee, 2)})</span>`
        : `Total cost incl. fee: <strong class="font-mono ltr">${fmtInt(totalCost)} EGP</strong> <span class="muted">(buy fee ${fmt(buyFee, 2)})</span>`,
    ];

    if (!(sl > 0)) {
      parts.push(`<div class="dn-txt" style="margin-top:4px;font-weight:700">⚠️ ${isAr()?"لم تحدد وقف خسارة — المخاطرة ستظهر غير مقاسة!":"No Stop Loss set — risk will be unmeasured!"}</div>`);
    } else {
      const slFee = C.calcThndrFee(sl * q, fees).total;
      const netAtSl = (sl * q - slFee) - totalCost;
      const lossEgp = netAtSl < 0 ? -netAtSl : 0;
      const pct = state.capital > 0 ? (lossEgp / state.capital) * 100 : 0;
      const warnPct = pct > riskPctInp ? ` <span class="dn-txt">(${isAr()?`أعلى من ${riskPctInp}%`:`> ${riskPctInp}%`})</span>` : "";
      parts.push(`<div style="margin-top:4px">${isAr()?`لو اتضرب الوقف (${fmtPx(sl)}):`:`At SL (${fmtPx(sl)}):`} <strong class="font-mono ltr ${lossEgp>0?"dn-txt":"up-txt"}">${lossEgp>0?`-${fmtInt(lossEgp)} ${isAr()?"ج.م":"EGP"} (${pct.toFixed(2)}%)`:`+${fmtInt(netAtSl)}`}</strong>${warnPct}</div>`);

      const remAfter = ctx.remainingRiskEgp - lossEgp;
      const exceedsRem = remAfter < 0;
      parts.push(`<div style="margin-top:3px;font-size:11.5px" class="${exceedsRem?"dn-txt":"muted"}">${exceedsRem ? "🚨 " : "🛡️ "}${isAr()?"أثر ميزانية المخاطرة المفتوحة:":"Open risk budget impact:"} <span class="font-mono ltr">${fmtInt(ctx.remainingRiskEgp)} → ${exceedsRem ? (isAr()?`تجاوز بـ ${fmtInt(-remAfter)} ج.م`:`Over by ${fmtInt(-remAfter)} EGP`) : `${fmtInt(remAfter)} ${isAr()?"ج.م متبقية":"EGP left"}`}</span></div>`);
    }

    if (ctx.ledger && ctx.ledger.hasCashflows && totalCost > ctx.ledger.settledCash) {
      parts.push(`<div class="dn-txt" style="margin-top:3px;font-size:11.5px;font-weight:700">⚠️ ${isAr()?`التكلفة تتجاوز الكاش المتاح للشراء (${fmtInt(ctx.ledger.settledCash)} ج.م)`:`Cost exceeds available settled cash (${fmtInt(ctx.ledger.settledCash)} EGP)`}</div>`);
    }

    const liqPct = (ctx.avgVal30 && ctx.avgVal30 > 0) ? (gross / ctx.avgVal30) * 100 : null;
    const isLiqWarn = (liqPct !== null && liqPct > 5) || Boolean(sizerRes && sizerRes.exceedsLiq5Pct && q >= sizerRes.shares);
    if (isLiqWarn) {
      parts.push(`<div class="dn-txt" style="margin-top:3px;font-size:11.5px;font-weight:700">⚠️ ${isAr()?`تحذير سيولة (>5%): قيمة الصفقة ${liqPct!==null?liqPct.toFixed(1)+"%":">5%"} من متوسط التداول اليومي — خطر انزلاق سعري`:`Liquidity warning (>5%): order is ${liqPct!==null?liqPct.toFixed(1)+"%":">5%"} of 30d avg turnover`}</div>`);
    }

    parts.push(limitsHtml);
    box.innerHTML = parts.join("");
  }

  function openBuyModal(prefill) {
    const dl = document.getElementById("egx-tickers-dl");
    if (dl && !dl.children.length) {
      dl.innerHTML = lastResult.all.map((x) => `<option value="${x.ticker}">${stockName(x)}</option>`).join("");
    }
    const s = prefill && typeof prefill === "object" ? prefill : null;
    const pxVal = (v) => (v != null && Number.isFinite(Number(v)) && Number(v) > 0) ? fmtPx(v) : "";
    const pasteInp = document.getElementById("buy-paste-inp");
    if (pasteInp) pasteInp.value = "";
    const riskInp = document.getElementById("buy-risk-pct");
    if (riskInp) riskInp.value = state.riskPct;
    document.getElementById("buy-ticker").value = s ? s.ticker : "";
    document.getElementById("buy-mode").value = "real";
    document.getElementById("buy-price").value = s ? pxVal(s.entryMid || s.close) : "";
    document.getElementById("buy-qty").value = s && s.shares > 0 ? s.shares : "";
    document.getElementById("buy-sl").value = s && s.stopLoss ? pxVal(s.stopLoss) : "";
    document.getElementById("buy-tp1").value = s && s.tp1 ? pxVal(s.tp1) : "";
    document.getElementById("buy-tp2").value = s && s.tp2 ? pxVal(s.tp2) : "";
    document.getElementById("buy-date").value = todayIso();
    const br = document.getElementById("buy-reason");
    const bep = document.getElementById("buy-exit-plan");
    if (br) br.value = "";
    if (bep) bep.value = "";
    updateBuyPreview();
    document.getElementById("modal-buy").classList.remove("hidden");
  }

  function openEditModal(s) {
    editingTicker = s.ticker;
    const ov = overrides[s.ticker] || {};
    document.getElementById("edit-title").textContent = `${isAr()?"تعديل بيانات":"Edit"} ${s.ticker}`;
    const fields = [["pe","P/E"],["pb","P/B"],["roe","ROE (%)"],["de","D/E"],["netMargin","Net Margin (%)"],["divYield","Div Yield (%)"],["netIncomeGrowth","Profit Growth (%)"],["revGrowth","Rev Growth (%)"]];
    document.getElementById("edit-fields").innerHTML = fields.map(([k, l]) => `<label class="ctrl-lbl"><span>${l}</span><input name="${k}" type="number" step="0.01" value="${ov[k] ?? (s[k] ?? "")}" class="font-mono"/></label>`).join("");
    document.getElementById("modal-edit").classList.remove("hidden");
  }

  function updateFeePreview() {
    const tmp = {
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
    };
    const ex = C.calcThndrFee(5000, tmp);
    document.getElementById("fee-preview-box").innerHTML = isAr()
      ? `مثال شراء <strong>5,000 ج.م</strong>: الرسوم = <strong class="font-mono ltr">${ex.total.toFixed(2)} ج.م</strong>`
      : `5,000 EGP buy example: fees = <strong class="font-mono ltr">${ex.total.toFixed(2)} EGP</strong>`;
  }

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

  function updateTelegramProfilePreview() {
    const wl = (localStorage.getItem(LS.watchlist) || "").split(",").map(x => x.trim().toUpperCase()).filter(Boolean);
    document.getElementById("tg-profile-preview").textContent = JSON.stringify({
      horizon: state.horizon, wFund: state.wFund, universe: state.universe,
      shariahOnly: state.shariahOnly, minLiqM: state.minLiqM, maxPerSector: state.onePerSector ? 1 : 0,
      tbillRate: state.tbillRate, watchlist: wl,
    }, null, 2);
  }

  // ================= LIVE TRADINGVIEW SYNC + AUTO-REFRESH =================
  const TV_COLS = [
    "close","open","high","low","change","volume","Value.Traded","average_volume_30d_calc","average_volume_10d_calc",
    "price_earnings_ttm","price_book_fq","return_on_equity_fq","debt_to_equity_fq","net_margin_ttm","dividends_yield_current",
    "net_income_yoy_growth_ttm","total_revenue_yoy_growth_ttm","price_52_week_high","price_52_week_low",
    "Perf.W","Perf.1M","Perf.3M","Perf.YTD","RSI","MACD.macd","MACD.signal","SMA20","SMA50","SMA200",
    "BB.lower","BB.upper","ATR","ADX","Pivot.M.Classic.Middle","Pivot.M.Classic.S1","Pivot.M.Classic.S2","Pivot.M.Classic.R1","Pivot.M.Classic.R2",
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
        body: JSON.stringify({ symbols: { tickers: ["FX_IDC:USDEGP"], query: { types: [] } }, columns: ["close","change","Perf.1M","Perf.YTD"] }),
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
        macro = { ...macro, usdEgp: { pair: "USD/EGP", rate: rNum(fd[0],2), change: rNum(fd[1],2), perf1M: rNum(fd[2],2), perfYTD: rNum(fd[3],2) } };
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
        const sma20 = rNum(d.SMA20,2), sma50 = rNum(d.SMA50,2), sma200 = rNum(d.SMA200,2);
        const rsi = rNum(d.RSI,2), macd = rNum(d["MACD.macd"],2), macdSignal = rNum(d["MACD.signal"],2);
        const reg = C.getRegimeInfo({ close, sma20, sma50, sma200, rsi, macd, macdSignal });
        benchmark = { symbol: "EGX30", close, change: rNum(d.change,2), volume: rNum(d.volume,0), sma20, sma50, sma200, rsi, macd, macdSignal, atr: rNum(d.ATR,2), adx: rNum(d.ADX,2), perf1M: rNum(d["Perf.1M"],2), perf3M: rNum(d["Perf.3M"],2), perfYTD: rNum(d["Perf.YTD"],2), recommendAll: rNum(d["Recommend.All"],3), regime: reg.regime, regimeScore: reg.score };
        continue;
      }
      const base = byTk[sym] || { ticker: sym, indices: [], shariah: false, fxExposure: "domestic" };
      const avgVol30 = d.average_volume_30d_calc || d.average_volume_10d_calc || base.avgVol30 || 0;
      const tvPe = rNum(d.price_earnings_ttm, 2);
      const tvPb = rNum(d.price_book_fq, 2);
      const tvRoe = rNum(d.return_on_equity_fq, 2);
      const tvDe = rNum(d.debt_to_equity_fq, 2);
      const tvNm = rNum(d.net_margin_ttm, 2);
      const tvDiv = rNum(d.dividends_yield_current, 2);
      const tvNig = rNum(d.net_income_yoy_growth_ttm, 2);
      const tvRevg = rNum(d.total_revenue_yoy_growth_ttm, 2);
      stocks.push({
        ...base, ticker: sym, close,
        open: rNum(d.open,3), high: rNum(d.high,3), low: rNum(d.low,3), change: rNum(d.change,2),
        volume: rNum(d.volume,0), valueTraded: rNum(d["Value.Traded"],0),
        avgVol30: rNum(avgVol30,0), avgVal30: avgVol30 ? Math.round(avgVol30 * close) : base.avgVal30,
        pe: tvPe !== null ? tvPe : (base.pe ?? null),
        peSource: tvPe !== null ? "TTM" : (base.peSource ?? null),
        pb: tvPb !== null ? tvPb : (base.pb ?? null),
        roe: tvRoe !== null ? tvRoe : (base.roe ?? null),
        roeSource: tvRoe !== null ? "FQ" : (base.roeSource ?? null),
        de: tvDe !== null ? tvDe : (base.de ?? null),
        netMargin: tvNm !== null ? tvNm : (base.netMargin ?? null),
        nmSource: tvNm !== null ? "TTM" : (base.nmSource ?? null),
        divYield: tvDiv !== null ? tvDiv : (base.divYield ?? null),
        netIncomeGrowth: tvNig !== null ? tvNig : (base.netIncomeGrowth ?? null),
        revGrowth: tvRevg !== null ? tvRevg : (base.revGrowth ?? null),
        high52: rNum(d.price_52_week_high,3), low52: rNum(d.price_52_week_low,3),
        perfW: rNum(d["Perf.W"],2), perf1M: rNum(d["Perf.1M"],2), perf3M: rNum(d["Perf.3M"],2), perfYTD: rNum(d["Perf.YTD"],2),
        rsi: rNum(d.RSI,2), macd: rNum(d["MACD.macd"],4), macdSignal: rNum(d["MACD.signal"],4),
        sma20: rNum(d.SMA20,3), sma50: rNum(d.SMA50,3), sma200: rNum(d.SMA200,3),
        bbLower: rNum(d["BB.lower"],3), bbUpper: rNum(d["BB.upper"],3), atr: rNum(d.ATR,3), adx: rNum(d.ADX,2),
        pivotP: rNum(d["Pivot.M.Classic.Middle"],3), pivotS1: rNum(d["Pivot.M.Classic.S1"],3), pivotS2: rNum(d["Pivot.M.Classic.S2"],3),
        pivotR1: rNum(d["Pivot.M.Classic.R1"],3), pivotR2: rNum(d["Pivot.M.Classic.R2"],3),
        tvRecAll: rNum(d["Recommend.All"],3), volatilityD: rNum(d["Volatility.D"],2),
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
      const dow = cairoDate.getDay(), hr = cairoDate.getHours();
      if (dow <= 4 && hr >= 10 && snap.dateCairo !== todayIso()) return true;
      if (dow <= 4 && hr >= 10 && hr <= 15) return true;
      if (dow <= 4 && ageMin > 60 * 24) return true;
    } catch { return ageMin > 60 * 12; }
    return false;
  }

  function checkPortfolioPriceAlerts() {
    if (!journal.length) return [];
    const hits = [];
    journal.forEach((it) => {
      if ((it.mode || "real") !== "real") return;
      const s = lastResult.allMap[it.ticker];
      if (!s) return;
      const p = C.computePortfolioItem(it, s.close, fees, todayIso());
      if (p.status !== "open") return;
      if (it.sl && s.close <= it.sl) hits.push(isAr() ? `🛑 ${it.ticker} كسر الوقف (${fmtPx(s.close)})` : `🛑 ${it.ticker} hit SL (${fmtPx(s.close)})`);
      else if (it.tp1 && s.close >= it.tp1) hits.push(isAr() ? `🎯 ${it.ticker} وصل TP1 (${fmtPx(s.close)})` : `🎯 ${it.ticker} hit TP1 (${fmtPx(s.close)})`);
      else if (s.close >= s.entryLow && s.close <= s.entryHigh) hits.push(isAr() ? `🟢 ${it.ticker} داخل منطقة الدخول` : `🟢 ${it.ticker} in entry zone`);
    });
    return hits;
  }

  async function syncLiveData(manual = false) {
    const btn = document.getElementById("btn-sync-now");
    const icon = document.getElementById("sync-icon");
    const lbl = document.getElementById("sync-lbl");
    const statusEl = document.getElementById("remote-sync-status");
    if (manual && btn) { btn.disabled = true; icon.textContent = "⏳"; lbl.textContent = isAr()?"جاري...":"..."; }
    const restore = () => { if (btn) btn.disabled = false; icon.textContent = "🔄"; lbl.textContent = I18N[state.lang].btnSync; };

    const base = getRemoteBase(), bust = `?t=${Date.now()}`;
    const repP = base ? fetch(`${base}data/latest_report.json${bust}`, { cache: "no-store" }).then(r => r.ok ? r.json().then(C.sanitize) : null).catch(() => null) : Promise.resolve(null);
    const trkP = base ? fetch(`${base}data/track_record.json${bust}`, { cache: "no-store" }).then(r => r.ok ? r.json().then(C.sanitize) : null).catch(() => null) : Promise.resolve(null);
    const nwsP = base ? fetch(`${base}data/news.json${bust}`, { cache: "no-store" }).then(r => r.ok ? r.json().then(C.sanitize) : null).catch(() => null) : Promise.resolve(null);
    const tfP = fetchJsonRel("data/trend_following.json").then(d => (d && d.stocks ? C.sanitize(d) : null)).catch(() => null);

    let done = false;
    if (manual) {
      try {
        const [live, rep, trk, nws, tf] = await Promise.all([fetchLiveMarket(), repP, trkP, nwsP, tfP]);
        snapshot = live; save(LS.customSnap, snapshot);
        if (rep && rep.top5) { dailyReport = rep; save(LS.report, rep); }
        if (trk && trk.sessionsRecorded) { trackRecord = trk; save(LS.track, trk); }
        if (nws && Array.isArray(nws.items) && nws.items.length) { newsData = nws; save(LS.news, nws); }
        if (tf && tf.stocks) trendData = tf;
        renderAll();
        const egx = snapshot.benchmark ? `EGX30: ${fmt(snapshot.benchmark.close, 1)}` : "";
        if (statusEl) statusEl.textContent = `✅ ${snapshot.generatedAt} • ${egx}`;
        const pAlerts = checkPortfolioPriceAlerts();
        showToast(pAlerts.length
          ? `${pAlerts[0]}${pAlerts.length > 1 ? ` (+${pAlerts.length - 1})` : ""}`
          : (isAr() ? `✅ تم تحديث آخر أسعار مسجّلة (${snapshot.count} سهم) • ${egx}` : `✅ Updated recorded prices (${snapshot.count}) • ${egx}`));
        done = true;
      } catch {
        showToast(isAr() ? "تعذر الاتصال بـ TradingView — جاري تحميل آخر لقطة" : "TradingView unavailable — loading saved snapshot");
      }
    }
    if (!done && base) {
      try {
        const [sr, rep, trk, nws, tf] = await Promise.all([fetch(`${base}data/latest.json${bust}`, { cache: "no-store" }), repP, trkP, nwsP, tfP]);
        if (sr && sr.ok) {
          const fresh = C.sanitize(await sr.json());
          if (fresh && Array.isArray(fresh.stocks) && fresh.stocks.length > 0 && (manual || snapTimeMs(fresh) > snapTimeMs(snapshot))) {
            snapshot = fresh; save(LS.customSnap, snapshot);
          }
        }
        if (rep && rep.top5) { dailyReport = rep; save(LS.report, rep); }
        if (trk && trk.sessionsRecorded) { trackRecord = trk; save(LS.track, trk); }
        if (nws && Array.isArray(nws.items) && nws.items.length) { newsData = nws; save(LS.news, nws); }
        if (tf && tf.stocks) trendData = tf;
        renderAll();
        if (statusEl) statusEl.textContent = `✅ ${snapshot.generatedAt}`;
        const pAlerts = checkPortfolioPriceAlerts();
        if (pAlerts.length) showToast(`${pAlerts[0]}${pAlerts.length > 1 ? ` (+${pAlerts.length - 1})` : ""}`);
      } catch {
        if (statusEl) statusEl.textContent = isAr() ? "وضع عدم الاتصال (النسخة المحفوظة)" : "Offline mode";
      }
    } else if (!done) {
      const tf = await tfP;
      if (tf && tf.stocks) {
        trendData = tf;
        if (state.tab === "screener") renderScreener();
      }
    }
    if (!manual && !done && shouldAutoFetchLive(snapshot)) {
      try {
        if (icon) icon.textContent = "⏳";
        const live = await fetchLiveMarket();
        snapshot = live; save(LS.customSnap, snapshot);
        renderAll();
        const egx = snapshot.benchmark ? `EGX30: ${fmt(snapshot.benchmark.close, 1)}` : "";
        if (statusEl) statusEl.textContent = `✅ ${isAr()?"تحديث تلقائي مباشر":"Auto-live"} • ${snapshot.generatedAt} • ${egx}`;
        const pAlerts = checkPortfolioPriceAlerts();
        showToast(pAlerts.length
          ? `${pAlerts[0]}${pAlerts.length > 1 ? ` (+${pAlerts.length - 1})` : ""}`
          : (isAr() ? `🔄 تم تحديث أسعار اليوم تلقائياً • ${egx}` : `🔄 Auto-synced live prices • ${egx}`));
      } catch {}
    }
    restore();
  }

  // Backup / Export / CSV Import
  function exportBackup() {
    const bundle = { version: 4, exportedAt: new Date().toISOString(), state, fees, overrides, journal, cashflows, customAlerts, tgWatchlist: localStorage.getItem(LS.watchlist) || "" };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" }));
    a.download = `egx_phoenix_backup_${todayIso()}.json`;
    a.click(); URL.revokeObjectURL(a.href);
    showToast(isAr() ? "تم تحميل النسخة الاحتياطية بنجاح" : "Backup downloaded");
  }

  function importCSV(text) {
    const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(l => l.trim());
    if (lines.length < 2) throw new Error("CSV فارغ");
    const hdr = lines[0].split(",").map(h => h.trim().replace(/^"|"$/g, ""));
    const tIdx = hdr.indexOf("ticker");
    if (tIdx < 0) throw new Error("Missing ticker column");
    const allowed = ["pe","pb","roe","de","netMargin","divYield","netIncomeGrowth","revGrowth","close"];
    let updated = 0;
    lines.slice(1).forEach((ln) => {
      const cols = ln.split(",").map(c => c.trim().replace(/^"|"$/g, ""));
      const tk = (cols[tIdx] || "").toUpperCase();
      if (!tk) return;
      const obj = { ...(overrides[tk] || {}) };
      let any = false;
      allowed.forEach((k) => {
        const i = hdr.indexOf(k);
        if (i >= 0 && cols[i] !== "" && !Number.isNaN(Number(cols[i]))) { obj[k] = Number(cols[i]); any = true; }
      });
      if (any) { overrides[tk] = obj; updated++; }
    });
    save(LS.overrides, overrides); renderAll();
    document.getElementById("import-status").textContent = `✅ ${isAr()?"تم تحديث":"Updated"} ${updated} ${isAr()?"سهم":"stocks"}`;
  }

  function exportCSV(rows) {
    const hdr = ["ticker","nameAr","nameEn","sector","shariah","fxExposure","close","change","avgVal30","pe","pb","roe","de","netMargin","divYield","rsi","rs1M","fundScore","techScore","totalScore","entryLow","entryHigh","stopLoss","tp1","tp2","shares","orderVal","buyFee"];
    const out = [hdr.join(",")];
    rows.forEach((r) => out.push(hdr.map((k) => `"${String(r[k] ?? "").replace(/"/g, '""')}"`).join(",")));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF" + out.join("\n")], { type: "text/csv;charset=utf-8;" }));
    a.download = `egx_phoenix_${todayIso()}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }

  function renderAll() {
    applyI18n();
    populateSectorDropdown();
    computeAll();
    const dl = document.getElementById("egx-tickers-dl");
    if (dl && !dl.children.length && lastResult.all.length) {
      dl.innerHTML = lastResult.all.map((x) => `<option value="${x.ticker}">${stockName(x)}</option>`).join("");
    }
    syncControlsUI();
    renderHome();
    if (state.tab === "top5") renderTop5();
    if (state.tab === "heatmap") renderHeatmap();
    if (state.tab === "screener") renderScreener();
    if (state.tab === "charts") renderChartsWorkspace();
    if (state.tab === "report") renderReportAndTrack();
    if (state.tab === "journal") renderPortfolio();
    if (state.tab === "data") updateTelegramProfilePreview();
    save(LS.state, state);
  }

  // ================= EVENT WIRING =================
  function switchTab(t) {
    state.tab = t;
    renderAll();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  document.addEventListener("click", (e) => {
    const tabBtn = e.target.closest("[data-tab]");
    if (tabBtn && !tabBtn.closest("#modal-detail")) { switchTab(tabBtn.dataset.tab); return; }

    const jv = e.target.closest("[data-jview]");
    if (jv && ["real", "paper", "all"].includes(jv.dataset.jview)) {
      state.journalView = jv.dataset.jview;
      save(LS.state, state);
      renderPortfolio();
      return;
    }

    const jp = e.target.closest("[data-jump-preset]");
    if (jp) { state.scrPreset = jp.dataset.jumpPreset; state.showOnlyEligible = false; document.getElementById("chk-show-filtered").checked = false; document.querySelectorAll("#scr-presets .chip-btn").forEach(b=>b.classList.toggle("active",b.dataset.preset===state.scrPreset)); switchTab("screener"); return; }

    const js = e.target.closest("[data-jump-sector]");
    if (js) { state.sector = js.dataset.jumpSector; state.showOnlyEligible = false; document.getElementById("chk-show-filtered").checked = false; switchTab("screener"); return; }

    const showB = e.target.closest("#show-tabs .show-tab");
    if (showB) { renderShowcase(showB.dataset.show); return; }

    const nc = e.target.closest("[data-news-cat]");
    if (nc) { newsCat = nc.dataset.newsCat; renderBacktestAndNews(); return; }

    const oc = e.target.closest("[data-open-chart]");
    if (oc) { document.getElementById("modal-detail").classList.add("hidden"); state.chartSym = oc.dataset.openChart; switchTab("charts"); return; }

    const act = e.target.closest("[data-act]");
    if (act) {
      const s = lastResult.allMap[act.dataset.ticker];
      if (!s) return;
      if (act.dataset.act === "detail") openDetailModal(s);
      else if (act.dataset.act === "edit") { document.getElementById("modal-detail").classList.add("hidden"); openEditModal(s); }
      else if (act.dataset.act === "paper") {
        document.getElementById("modal-detail").classList.add("hidden");
        openBuyModal(s);
      }
      return;
    }

    const ja = e.target.closest("[data-jact]");
    if (ja) {
      if (ja.dataset.jact === "chart") {
        const jt = journal.find((x) => x.id === ja.dataset.id);
        const s = jt ? lastResult.allMap[jt.ticker] : null;
        if (jt && s) {
          const cc = C.computePortfolioItem(jt, s.close, fees, todayIso());
          openDetailModal(s, { isMyTrade: true, entry: cc.avgEntry, sl: jt.sl, tp1: jt.tp1, tp2: jt.tp2 });
        } else {
          showToast(isAr() ? "بيانات السهم غير متاحة للرسم" : "Stock data unavailable for chart");
        }
      } else if (ja.dataset.jact === "manage") openTradeModal(ja.dataset.id);
      else if (ja.dataset.jact === "del") {
        const target = journal.find((x) => x.id === ja.dataset.id);
        if (!target) return;
        const msg = isAr()
          ? `هل أنت متأكد من حذف صفقة ${target.ticker} نهائياً؟`
          : `Are you sure you want to delete trade ${target.ticker}?`;
        if (!window.confirm(msg)) return;
        journal = journal.filter((x) => x.id !== ja.dataset.id);
        save(LS.journal, journal);
        renderAll();
        scheduleAutoSync();
      }
      return;
    }

    const sh = e.target.closest("th[data-sort]");
    if (sh) {
      const k = sh.dataset.sort;
      if (state.sortKey === k) state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
      else { state.sortKey = k; state.sortDir = k === "ticker" ? "asc" : "desc"; }
      renderScreener();
    }
  });

  // Top & Home controls
  document.getElementById("btn-lang").onclick = () => { state.lang = isAr() ? "en" : "ar"; renderAll(); };
  document.getElementById("btn-sync-now").onclick = () => syncLiveData(true);
  document.getElementById("btn-open-fees").onclick = openFeesModal;
  document.getElementById("btn-mob-fees").onclick = openFeesModal;
  const dataFeesBtn = document.getElementById("btn-data-fees");
  if (dataFeesBtn) dataFeesBtn.onclick = openFeesModal;
  document.getElementById("btn-flow-toggle").onclick = () => { state.flowPaused = !state.flowPaused; renderMoneyFlow(lastSession.flow); };
  document.getElementById("c7-prev").onclick = () => document.getElementById("home-c7").scrollBy({ left: isAr()?260:-260, behavior: "smooth" });
  document.getElementById("c7-next").onclick = () => document.getElementById("home-c7").scrollBy({ left: isAr()?-260:260, behavior: "smooth" });

  // Top 5 controls
  document.getElementById("btn-toggle-ctrl").onclick = () => document.getElementById("controls-panel").classList.toggle("ctrl-panel-mob-hidden");
  document.getElementById("btn-reset-filters").onclick = () => { state = { ...DEFAULT_STATE, lang: state.lang, tab: state.tab, journalView: state.journalView }; renderAll(); };
  document.getElementById("btn-export-csv").onclick = () => exportCSV(lastResult.eligible);
  document.getElementById("btn-print").onclick = () => window.print();
  document.getElementById("inp-capital").oninput = (e) => { const v = parseFloat(e.target.value); if (v >= 100) { state.capital = v; renderAll(); } };
  document.getElementById("inp-risk").oninput = (e) => { state.riskPct = parseFloat(e.target.value); renderAll(); };
  document.getElementById("inp-maxpos").oninput = (e) => { state.maxPosPct = parseInt(e.target.value, 10); renderAll(); };
  document.getElementById("inp-w-fund").oninput = (e) => { state.wFund = parseInt(e.target.value, 10); renderAll(); };
  document.getElementById("inp-liq").oninput = (e) => { state.minLiqM = parseInt(e.target.value, 10); renderAll(); };
  document.getElementById("inp-tbill").oninput = (e) => { const v = parseFloat(e.target.value); if (!Number.isNaN(v)) { state.tbillRate = v; renderAll(); } };
  document.getElementById("sel-universe").onchange = (e) => { state.universe = e.target.value; renderAll(); };
  document.getElementById("sel-sector").onchange = (e) => { state.sector = e.target.value; renderAll(); };
  document.getElementById("sel-fx").onchange = (e) => { state.fx = e.target.value; renderAll(); };
  document.querySelectorAll("[data-horizon]").forEach((b) => { b.onclick = () => { state.horizon = b.dataset.horizon; state.wFund = state.horizon==="short"?30:state.horizon==="long"?75:50; renderAll(); }; });
  [["tog-shariah","shariahOnly"],["tog-mincov","minCov50"],["tog-egponly","egpOnly"],["tog-regime","applyRegime"],["tog-pause-bear","pauseInBear"],["tog-one-per-sec","onePerSector"]].forEach(([id, k]) => {
    document.getElementById(id).onclick = () => { state[k] = !state[k]; renderAll(); };
  });

  // Heatmap controls
  document.querySelectorAll("#hm-filters [data-hm]").forEach((b) => { b.onclick = () => { state.hmFilter = b.dataset.hm; document.querySelectorAll("#hm-filters [data-hm]").forEach(x=>x.classList.toggle("active",x===b)); renderHeatmap(); }; });
  document.getElementById("hm-tog-sector").onclick = (e) => { state.hmBySector = !state.hmBySector; e.currentTarget.classList.toggle("active", state.hmBySector); renderHeatmap(); };
  document.getElementById("hm-search").oninput = (e) => { state.hmSearch = e.target.value; renderHeatmap(); };

  // Screener controls
  document.getElementById("inp-search").oninput = (e) => { state.search = e.target.value; renderScreener(); };
  document.getElementById("chk-show-filtered").onchange = (e) => { state.showOnlyEligible = e.target.checked; renderScreener(); };
  document.querySelectorAll("#scr-presets [data-preset]").forEach((b) => { b.onclick = () => { state.scrPreset = b.dataset.preset; document.querySelectorAll("#scr-presets [data-preset]").forEach(x=>x.classList.toggle("active",x===b)); renderScreener(); }; });
  const btnTrendToggle = document.getElementById("btn-trend-toggle");
  if (btnTrendToggle) {
    btnTrendToggle.onclick = () => {
      state.trendFollowingMode = !state.trendFollowingMode;
      save(LS.state, state);
      syncTrendToggleUI();
      renderScreener();
    };
  }

  // Chart workspace controls
  document.getElementById("chart-sym-select").onchange = (e) => { state.chartSym = e.target.value; renderChartsWorkspace(); };
  document.querySelectorAll("#chart-quick-chips [data-csym]").forEach((b) => { b.onclick = () => { state.chartSym = b.dataset.csym; renderChartsWorkspace(); }; });
  document.querySelectorAll("#chart-tf-btns [data-tf]").forEach((b) => { b.onclick = () => { state.chartTf = b.dataset.tf; renderChartsWorkspace(); }; });

  // Modals close & submit
  document.getElementById("btn-close-detail").onclick = () => document.getElementById("modal-detail").classList.add("hidden");
  document.getElementById("btn-close-trade").onclick = () => document.getElementById("modal-trade").classList.add("hidden");
  document.getElementById("btn-close-edit").onclick = () => document.getElementById("modal-edit").classList.add("hidden");
  document.getElementById("btn-cancel-edit").onclick = () => document.getElementById("modal-edit").classList.add("hidden");
  document.getElementById("btn-close-fees").onclick = () => document.getElementById("modal-fees").classList.add("hidden");
  ["modal-detail","modal-buy","modal-trade","modal-edit","modal-fees"].forEach((id) => {
    document.getElementById(id).addEventListener("click", (e) => { if (e.target.id === id) e.target.classList.add("hidden"); });
  });
  document.getElementById("btn-close-buy").onclick = () => document.getElementById("modal-buy").classList.add("hidden");
  document.getElementById("btn-cancel-buy").onclick = () => document.getElementById("modal-buy").classList.add("hidden");
  const btnBuyParse = document.getElementById("btn-buy-parse");
  if (btnBuyParse) btnBuyParse.onclick = handleBuyPaste;
  const buyPasteInp = document.getElementById("buy-paste-inp");
  if (buyPasteInp) buyPasteInp.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); handleBuyPaste(); }
  });
  const btnCalcBuyQty = document.getElementById("btn-calc-buy-qty");
  if (btnCalcBuyQty) btnCalcBuyQty.onclick = handleCalcBuyQty;
  ["buy-price","buy-qty","buy-sl","buy-risk-pct","buy-ticker"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("input", updateBuyPreview);
  });
  document.getElementById("buy-ticker").addEventListener("change", (e) => {
    const s = lastResult.allMap[String(e.target.value || "").trim().toUpperCase()];
    if (s) {
      document.getElementById("buy-price").placeholder = fmtPx(s.close);
      if (s.stopLoss) document.getElementById("buy-sl").placeholder = fmtPx(s.stopLoss);
    }
    updateBuyPreview();
  });
  document.getElementById("buy-form").onsubmit = (e) => {
    e.preventDefault();
    const ticker = String(document.getElementById("buy-ticker").value || "").trim().toUpperCase();
    const mode = document.getElementById("buy-mode").value === "paper" ? "paper" : "real";
    const price = parseFloat(document.getElementById("buy-price").value);
    const qty = parseInt(document.getElementById("buy-qty").value, 10);
    const slV = parseFloat(document.getElementById("buy-sl").value);
    const tp1V = parseFloat(document.getElementById("buy-tp1").value);
    const tp2V = parseFloat(document.getElementById("buy-tp2").value);
    const dt = document.getElementById("buy-date").value || todayIso();
    const reason = (document.getElementById("buy-reason")?.value || "").trim();
    const exitPlan = (document.getElementById("buy-exit-plan")?.value || "").trim();
    if (!ticker || !(price > 0) || !(qty > 0)) return showToast(isAr()?"أدخل رمز وسعر وكمية صحيحة":"Enter valid ticker, price & qty");
    const entryPx = Number(price.toFixed(3));
    const slClean = Number.isFinite(slV) && slV > 0 ? Number(slV.toFixed(3)) : null;
    const frozenBuyFee = Number(C.calcThndrFee(qty * entryPx, fees).total.toFixed(2));
    const nowIso = new Date().toISOString();
    const openedAt = dt === todayIso() ? nowIso : dt;
    journal.unshift({
      id: Date.now() + "-" + ticker + Math.random().toString(36).slice(2, 5),
      ticker,
      date: dt,
      openedAt,
      levelsUpdatedAt: openedAt,
      mode,
      shares: qty,
      entryPrice: entryPx,
      lots: [{ shares: qty, price: entryPx, date: dt, fee: frozenBuyFee, isT0: Boolean(fees.isT0) }],
      sells: [],
      dividends: 0,
      sl: slClean,
      initialSl: slClean,
      tp1: Number.isFinite(tp1V) && tp1V > 0 ? Number(tp1V.toFixed(3)) : null,
      tp2: Number.isFinite(tp2V) && tp2V > 0 ? Number(tp2V.toFixed(3)) : null,
      reason,
      exitPlan,
      review: null,
    });
    if (document.getElementById("buy-paste-inp")) document.getElementById("buy-paste-inp").value = "";
    if (document.getElementById("buy-reason")) document.getElementById("buy-reason").value = "";
    if (document.getElementById("buy-exit-plan")) document.getElementById("buy-exit-plan").value = "";
    save(LS.journal, journal);
    document.getElementById("modal-buy").classList.add("hidden");
    state.tab = "journal";
    if (state.journalView !== "all" && state.journalView !== mode) state.journalView = mode;
    renderAll();
    scheduleAutoSync();
    showToast(isAr()?`✅ تم تسجيل شراء ${qty} سهم ${ticker}`:`✅ Logged ${qty} ${ticker}`);
  };

  document.getElementById("edit-form").onsubmit = (e) => {
    e.preventDefault(); if (!editingTicker) return;
    const obj = {};
    new FormData(e.target).forEach((v, k) => { if (v !== "" && !Number.isNaN(Number(v))) obj[k] = Number(v); });
    if (Object.keys(obj).length) overrides[editingTicker] = obj; else delete overrides[editingTicker];
    save(LS.overrides, overrides); document.getElementById("modal-edit").classList.add("hidden"); renderAll();
  };
  document.getElementById("btn-clear-stock-override").onclick = () => { if (editingTicker) { delete overrides[editingTicker]; save(LS.overrides, overrides); } document.getElementById("modal-edit").classList.add("hidden"); renderAll(); };

  ["fee-trader","fee-t0","fee-fixed","fee-var","fee-egx","fee-mcdr","fee-fra","fee-risk","fee-stamp-t1","fee-stamp-t0"].forEach((id) => {
    document.getElementById(id).addEventListener("input", updateFeePreview);
    document.getElementById(id).addEventListener("change", updateFeePreview);
  });
  document.getElementById("btn-reset-fees").onclick = () => { fees = { ...C.DEFAULT_FEES }; save(LS.fees, fees); openFeesModal(); renderAll(); };
  document.getElementById("btn-save-fees").onclick = () => {
    fees = {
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
    };
    save(LS.fees, fees); document.getElementById("modal-fees").classList.add("hidden"); renderAll();
  };

  // Portfolio actions
  document.getElementById("btn-open-buy").onclick = () => openBuyModal(null);
  document.getElementById("btn-export-backup-j").onclick = exportBackup;
  document.getElementById("btn-clear-journal").onclick = () => {
    if (!journal.length) return;
    const msg = isAr()
      ? `هل أنت متأكد من مسح كل الصفقات المسجّلة (${journal.length} صفقة)؟ لا يمكن التراجع بدون نسخة احتياطية.`
      : `Are you sure you want to delete ALL ${journal.length} logged trade(s)? This cannot be undone without a backup.`;
    if (!window.confirm(msg)) return;
    journal = [];
    save(LS.journal, journal);
    renderAll();
    scheduleAutoSync();
  };

  // Data & Telegram
  document.getElementById("btn-export-backup").onclick = exportBackup;
  document.getElementById("inp-restore-backup").onchange = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const b = safeParse(String(r.result));
        if (b.state) { state = { ...DEFAULT_STATE, ...b.state }; save(LS.state, state); }
        if (b.fees) { fees = { ...C.DEFAULT_FEES, ...b.fees }; save(LS.fees, fees); }
        if (b.overrides) { overrides = b.overrides; save(LS.overrides, overrides); }
        if (Array.isArray(b.journal)) { journal = b.journal; save(LS.journal, journal); }
        if (Array.isArray(b.cashflows)) { cashflows = b.cashflows; save(LS.cashflows, cashflows); }
        if (Array.isArray(b.customAlerts)) { customAlerts = b.customAlerts; save(LS.alerts, customAlerts); }
        if (b.tgWatchlist) { localStorage.setItem(LS.watchlist, b.tgWatchlist); document.getElementById("inp-tg-watchlist").value = b.tgWatchlist; }
        renderAll(); scheduleAutoSync(); showToast(isAr() ? "✅ تمت استعادة النسخة الاحتياطية" : "✅ Restored");
      } catch { showToast(isAr() ? "❌ ملف غير صالح" : "❌ Invalid file"); }
    };
    r.readAsText(f, "utf-8");
  };
  document.getElementById("btn-download-template").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["ticker,pe,pb,roe,de,netMargin,divYield,netIncomeGrowth,revGrowth\nABUK,8.5,2.4,35,0.2,32,8.5,20,18\n"], { type: "text/csv" }));
    a.download = "egx_template.csv"; a.click(); URL.revokeObjectURL(a.href);
  };
  document.getElementById("btn-reset-overrides").onclick = () => { overrides = {}; save(LS.overrides, overrides); renderAll(); };
  document.getElementById("inp-import-file").onchange = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const t = String(r.result);
        if (!t.trim().startsWith("{")) return importCSV(t);
        const p = safeParse(t);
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
    showToast(isAr() ? "تم نسخ JSON بنجاح" : "Copied JSON");
  };

  // Option A: Private Cloudflare Worker + KV sync (kept strictly in browser localStorage, never GitHub)
  const wUrlEl = document.getElementById("inp-worker-url");
  const wTokEl = document.getElementById("inp-worker-token");
  const wStEl = document.getElementById("worker-sync-status");
  if (wUrlEl) wUrlEl.value = localStorage.getItem(LS.workerUrl) || "";
  if (wTokEl) wTokEl.value = localStorage.getItem(LS.workerToken) || "";
  const saveWorkerCfg = () => {
    const u = (wUrlEl?.value || "").trim().replace(/\/+$/, "");
    const t = (wTokEl?.value || "").trim();
    localStorage.setItem(LS.workerUrl, u);
    localStorage.setItem(LS.workerToken, t);
    return { u, t };
  };
  if (document.getElementById("btn-save-worker")) {
    document.getElementById("btn-save-worker").onclick = () => {
      const { u, t } = saveWorkerCfg();
      renderSyncBanner();
      if (u && t) syncWorkerNow({ manual: true });
      else if (wStEl) wStEl.textContent = isAr() ? "تم حفظ الإعدادات (أدخل الرابط والمفتاح لتفعيل المزامنة التلقائية)." : "Saved.";
    };
  }
  if (document.getElementById("btn-clear-worker")) {
    document.getElementById("btn-clear-worker").onclick = () => {
      localStorage.removeItem(LS.workerUrl);
      localStorage.removeItem(LS.workerToken);
      localStorage.removeItem(LS.workerSyncMeta);
      workerSyncMeta = { lastSyncedAt: null, lastSyncedHash: null, lastError: null, pendingSince: null };
      clearTimeout(workerDebounceTimer);
      clearTimeout(workerRetryTimer);
      if (wUrlEl) wUrlEl.value = "";
      if (wTokEl) wTokEl.value = "";
      if (wStEl) wStEl.textContent = isAr() ? "تم مسح رابط ومفتاح Worker من هذا المتصفح." : "Cleared Worker credentials.";
      renderSyncBanner();
    };
  }
  if (document.getElementById("btn-test-worker")) {
    document.getElementById("btn-test-worker").onclick = async () => {
      const { u, t } = saveWorkerCfg();
      if (!u || !t) { if (wStEl) wStEl.textContent = isAr() ? "أدخل رابط Worker والمفتاح السري أولاً." : "Enter Worker URL and token first."; return; }
      if (wStEl) { wStEl.dataset.customMsg = "1"; wStEl.textContent = isAr() ? "جاري اختبار الاتصال..." : "Testing..."; }
      try {
        const res = await fetch(`${u}/status`, { headers: { Authorization: `Bearer ${t}` } });
        const body = await res.json().catch(() => ({}));
        const hTxt = body.sourceHealth?.status === "degraded" ? ` • ⚠️ المصدر: ${body.sourceHealth.lastReason || "متوقف"}` : "";
        if (wStEl) wStEl.textContent = res.ok ? (isAr() ? `✅ متصل بنجاح (${body.alertsCount ?? 0} تنبيه • ${body.positionsCount ?? 0} مركز مفتوح • آخر مزامنة: ${body.updatedAt ? fmtCairoShort(body.updatedAt) : "غير متاح"}${hTxt})` : `✅ Connected`) : `❌ HTTP ${res.status}`;
      } catch (err) {
        if (wStEl) wStEl.textContent = `❌ ${isAr() ? "تعذر الاتصال بالـ Worker:" : "Connection failed:"} ${err.message}`;
      } finally {
        setTimeout(() => { if (wStEl) delete wStEl.dataset.customMsg; }, 4000);
      }
    };
  }
  if (document.getElementById("btn-sync-worker")) {
    document.getElementById("btn-sync-worker").onclick = async () => {
      saveWorkerCfg();
      await syncWorkerNow({ manual: true });
    };
  }

  let deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredPrompt = e; });
  document.getElementById("btn-install-app").onclick = () => {
    if (deferredPrompt) { deferredPrompt.prompt(); deferredPrompt = null; }
    else showToast(isAr() ? "من القائمة اضغط Add to Home Screen" : "Use Add to Home Screen");
  };

  if ("serviceWorker" in navigator && (location.protocol === "http:" || location.protocol === "https:")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  renderAll();
  syncLiveData(false);
})();
