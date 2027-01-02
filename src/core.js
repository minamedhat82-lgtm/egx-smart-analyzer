/* EGX Smart Analyzer — Pure Core Logic (zero DOM, shared by browser UI & Node unit tests) */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.EGXCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const DEFAULT_FEES = {
    thndrTrader: false,
    isT0: false,
    fixedFee: 2,
    varFeePct: 0.10,
    egxPct: 0.01,
    mcdrPct: 0.01,
    fraPct: 0.005, // min 1 EGP, max 250 EGP per transaction
    riskInsPct: 0.005,
    stampT1Pct: 0.05,
    stampT0Pct: 0.025,
  };

  const DEFAULT_TBILL_PCT = 26.26;
  const FUND_KEYS = ["pe", "pb", "roe", "de", "netMargin", "divYield", "netIncomeGrowth", "revGrowth"];

  // Strict buyability gate — prevents low-score / thin-data / illiquid / low-R:R stocks from showing "Buy Now"
  const DEFAULT_BUY_GATE = {
    minScore: 65,
    minFundCov: 6, // >= 75% of the 8 fundamental keys
    minLiqM: 10,   // >= 10M EGP avg 30-day turnover
    minRR: 1.5,    // >= 1:1.5 reward-to-risk to real chart resistance TP1
    pauseInBear: true,
  };

  function isBearMarket(benchmark) {
    if (!benchmark) return false;
    if (benchmark.regime === "bearish") return true;
    if (benchmark.sma200 && benchmark.close && benchmark.close < benchmark.sma200) return true;
    return false;
  }

  // Shared Egypt/EGX holidays — populated from data/egx_holidays.json via setHolidayCalendar()
  let holidayMeta = {
    validThrough: "2027-12-31",
    warnDaysBeforeExpiry: 45,
    holidays: {
      "2027-01-01": "رأس السنة / عطلة البنوك",
      "2027-01-07": "عيد الميلاد المجيد",
      "2027-01-25": "عيد الشرطة وثورة 25 يناير",
      "2027-01-28": "إجازة محتملة (ترحيل 25 يناير)",
      "2027-03-09": "عيد الفطر المبارك (تقديري)",
      "2027-03-10": "عيد الفطر المبارك",
      "2027-03-11": "عيد الفطر المبارك",
      "2027-04-25": "عيد تحرير سيناء",
      "2027-05-03": "شم النسيم",
      "2027-05-16": "عيد الأضحى المبارك (تقديري)",
      "2027-05-17": "عيد الأضحى المبارك",
      "2027-05-18": "عيد الأضحى المبارك",
      "2027-05-19": "عيد الأضحى المبارك",
      "2027-06-06": "رأس السنة الهجرية (تقديري)",
      "2027-06-07": "رأس السنة الهجرية (تقديري)",
      "2027-06-30": "ثورة 30 يونيو",
      "2027-07-01": "إجازة محتملة (ترحيل 30 يونيو)",
      "2027-08-15": "المولد النبوي الشريف (تقديري)",
      "2027-10-06": "عيد القوات المسلحة (6 أكتوبر)",
      "2027-10-07": "إجازة محتملة (ترحيل 6 أكتوبر)",
    },
  };
  const EGX_HOLIDAYS = new Set(Object.keys(holidayMeta.holidays));

  function setHolidayCalendar(cal) {
    if (!cal || typeof cal !== "object" || !cal.holidays || typeof cal.holidays !== "object") return false;
    holidayMeta = {
      validThrough: String(cal.validThrough || holidayMeta.validThrough),
      warnDaysBeforeExpiry: Number(cal.warnDaysBeforeExpiry || 45),
      holidays: { ...cal.holidays },
    };
    EGX_HOLIDAYS.clear();
    Object.keys(holidayMeta.holidays).forEach((d) => EGX_HOLIDAYS.add(d));
    return true;
  }

  function getHolidayName(dateIso) {
    return holidayMeta.holidays[dateIso] || null;
  }

  function getHolidayCalendarStatus(todayIso) {
    const dates = Object.keys(holidayMeta.holidays).sort();
    const lastHolidayDate = dates.length ? dates[dates.length - 1] : null;
    const validThrough = holidayMeta.validThrough || lastHolidayDate;
    const warnDays = Number(holidayMeta.warnDaysBeforeExpiry || 45);
    if (!validThrough || !todayIso) {
      return { validThrough, lastHolidayDate, daysRemaining: null, warnDaysBeforeExpiry: warnDays, expiringSoon: false, expired: false };
    }
    const daysRemaining = Math.round((Date.parse(`${validThrough}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / 86400000);
    return {
      validThrough,
      lastHolidayDate,
      daysRemaining,
      warnDaysBeforeExpiry: warnDays,
      expired: daysRemaining < 0,
      expiringSoon: daysRemaining >= 0 && daysRemaining <= warnDays,
    };
  }

  function isEgxTradingDay(dateIso) {
    const dt = new Date(dateIso + "T12:00:00Z");
    if (!Number.isFinite(dt.getTime())) return false;
    const dow = dt.getUTCDay(); // 0=Sun..4=Thu, 5=Fri, 6=Sat
    if (dow === 5 || dow === 6) return false;
    return !EGX_HOLIDAYS.has(dateIso);
  }

  function nextDayIso(dateIso, step = 1) {
    const dt = new Date(dateIso + "T12:00:00Z");
    dt.setUTCDate(dt.getUTCDate() + step);
    return dt.toISOString().slice(0, 10);
  }

  // Real EGX trading days elapsed strictly after startIso up to and including endIso
  function countTradingDaysBetween(startIso, endIso) {
    if (!startIso || !endIso || endIso <= startIso) return 0;
    let cur = startIso;
    let count = 0;
    for (let guard = 0; guard < 120 && cur < endIso; guard++) {
      cur = nextDayIso(cur, 1);
      if (isEgxTradingDay(cur)) count++;
    }
    return count;
  }

  function addTradingDays(startIso, n) {
    let cur = startIso;
    let added = 0;
    for (let guard = 0; guard < 60 && added < n; guard++) {
      cur = nextDayIso(cur, 1);
      if (isEgxTradingDay(cur)) added++;
    }
    return cur;
  }

  // Official EGX sector overrides (matches scripts/egx_metadata.py)
  const SECTOR_OVERRIDES = {
    ATLC: "nbfs", AIDC: "nbfs", AMIA: "nbfs", CNFN: "nbfs", VALU: "nbfs",
    OFH: "nbfs", VLMR: "nbfs", VLMRA: "nbfs", CCAP: "nbfs", HRHO: "nbfs",
    BTFH: "nbfs", ACTF: "nbfs", ASPI: "nbfs",
    EGTS: "tourism", SDTI: "tourism", ORHD: "tourism",
    HELI: "real_estate", IDRE: "real_estate", ELKA: "real_estate", EHDR: "real_estate",
    OBRI: "real_estate", BONY: "real_estate", ZMID: "real_estate", ELSH: "real_estate",
    AMER: "real_estate", ARAB: "real_estate", PRDC: "real_estate", MASR: "real_estate",
    OCDI: "real_estate", PHDC: "real_estate", TMGH: "real_estate", EMFD: "real_estate",
    DAPH: "real_estate", GPIM: "real_estate",
    ISPH: "distribution", MTIE: "distribution", GBCO: "distribution",
    MPRC: "services_retail", MOED: "services_retail", GOUR: "services_retail",
    PRCL: "construction", LCSW: "construction", ORAS: "construction", UEGC: "construction",
    IEEC: "construction", NCCW: "construction", ENGC: "construction", ARCC: "construction",
    MBSC: "construction", MCQE: "construction", SCEM: "construction", SVCE: "construction",
    ASCM: "industrials", ISMQ: "industrials", ATQA: "industrials", EGAL: "industrials",
    ELEC: "industrials", SWDY: "industrials", GDWA: "industrials", MEPA: "industrials",
    UNIP: "industrials",
    POUL: "food_consumer", ISMA: "food_consumer", MPCO: "food_consumer", AIFI: "food_consumer",
    COSG: "food_consumer", ZEOT: "food_consumer", EFID: "food_consumer", JUFO: "food_consumer",
    EAST: "food_consumer",
    PHAR: "pharma_health", MPCI: "pharma_health", NIPH: "pharma_health", RMDA: "pharma_health",
    MCRO: "pharma_health", SIPC: "pharma_health", CLHO: "pharma_health",
  };

  const SECTOR_LABELS = {
    real_estate: { ar: "العقارات", en: "Real Estate" },
    banks: { ar: "البنوك", en: "Banks" },
    nbfs: { ar: "تمويل واستثمار", en: "NBFS & Leasing" },
    tourism: { ar: "السياحة والمنتجعات", en: "Tourism & Resorts" },
    distribution: { ar: "توزيع وتجارة", en: "Distribution" },
    telecom_tech: { ar: "اتصالات وتكنولوجيا", en: "Telecom & Tech" },
    chemicals: { ar: "أسمدة وبتروكيماويات", en: "Chemicals & Fert." },
    construction: { ar: "مقاولات ومواد بناء", en: "Construction & Cement" },
    food_consumer: { ar: "أغذية واستهلاكي", en: "Food & Consumer" },
    pharma_health: { ar: "أدوية ورعاية صحية", en: "Pharma & Health" },
    industrials: { ar: "صناعة ومعادن", en: "Industrials & Metals" },
    energy_util: { ar: "طاقة ومرافق", en: "Energy & Utilities" },
    shipping: { ar: "نقل وملاحة", en: "Shipping & Logistics" },
    textiles_durables: { ar: "منسوجات وسلع معمرة", en: "Textiles & Durables" },
    services_retail: { ar: "خدمات وتجزئة", en: "Services & Retail" },
  };

  const FX_LABELS = {
    usd_exporter: { ar: "تصدير / دولاري", en: "USD / Exporter" },
    commodity: { ar: "سلع دولارية", en: "Commodity" },
    mixed: { ar: "إيراد مختلط", en: "Mixed FX" },
    domestic: { ar: "سوق محلي", en: "Domestic" },
  };

  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  // Normalize Arabic text for forgiving search (ا/أ/إ/آ, ة/ه, ى/ي, diacritics, tatweel)
  function normAr(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .toLowerCase()
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .trim();
  }

  function getNormalizedSectorKey(s) {
    if (s && s.ticker && SECTOR_OVERRIDES[s.ticker]) return SECTOR_OVERRIDES[s.ticker];
    if (s && s.sectorKey) return s.sectorKey;
    const ind = ((s && s.industry) || "").toLowerCase();
    const sec = ((s && s.sector) || "").toLowerCase();
    if (ind.includes("real estate")) return "real_estate";
    if (ind.includes("bank") && !ind.includes("investment bank")) return "banks";
    if (sec === "finance") return "nbfs";
    if (sec === "communications" || sec === "technology services") return "telecom_tech";
    if (sec === "process industries" || ind.includes("chemical") || ind.includes("fertilizer")) return "chemicals";
    if (sec === "non-energy minerals" || ind.includes("cement") || ind.includes("steel") || ind.includes("construction")) return "construction";
    if (sec === "consumer non-durables" || ind.includes("food") || ind.includes("tobacco")) return "food_consumer";
    if (sec === "health services" || sec === "health technology" || ind.includes("pharma")) return "pharma_health";
    if (sec === "producer manufacturing" || sec === "industrial services") return "industrials";
    if (sec === "energy minerals" || sec === "utilities") return "energy_util";
    if (sec === "transportation") return "shipping";
    if (sec === "consumer durables" || ind.includes("textile") || ind.includes("apparel")) return "textiles_durables";
    return "services_retail";
  }

  function calcThndrFee(orderValue, customFees) {
    const f = customFees || DEFAULT_FEES;
    if (!orderValue || orderValue <= 0) {
      return { brokerFixed: 0, brokerVar: 0, egx: 0, mcdr: 0, fra: 0, riskIns: 0, stamp: 0, total: 0 };
    }
    const brokerFixed = f.thndrTrader ? 0 : Number(f.fixedFee || 0);
    const brokerVar = f.thndrTrader ? 0 : orderValue * (Number(f.varFeePct || 0) / 100);
    const egx = Math.min(5000, orderValue * (Number(f.egxPct || 0) / 100));
    const mcdr = Math.min(5000, orderValue * (Number(f.mcdrPct || 0) / 100));
    const fraRaw = orderValue * (Number(f.fraPct || 0) / 100);
    const fra = Number(f.fraPct || 0) > 0 ? Math.min(250, Math.max(1, fraRaw)) : 0;
    const riskIns = Math.min(5000, orderValue * (Number(f.riskInsPct || 0) / 100));
    const stampRate = f.isT0 ? Number(f.stampT0Pct || 0) : Number(f.stampT1Pct || 0);
    const stamp = orderValue * (stampRate / 100);
    return { brokerFixed, brokerVar, egx, mcdr, fra, riskIns, stamp, total: brokerFixed + brokerVar + egx + mcdr + fra + riskIns + stamp };
  }

  function getRegimeInfo(b) {
    if (!b) {
      return { regime: "sideways", score: 3, maxScore: 6, cashRange: "20–35%", cashPct: 25, riskMult: 0.85, color: "var(--warning)" };
    }
    let score = 0;
    if (b.sma20 && b.close > b.sma20) score += 1;
    if (b.sma50 && b.close > b.sma50) score += 1;
    if (b.sma200 && b.close > b.sma200) score += 2;
    if (b.rsi && b.rsi >= 50) score += 1;
    if (b.macd !== null && b.macdSignal !== null && b.macd > b.macdSignal) score += 1;
    if (score >= 5 && b.sma200 && b.close > b.sma200) {
      return { regime: "bullish", score, maxScore: 6, cashRange: "10–20%", cashPct: 15, riskMult: 1.0, color: "var(--success)" };
    }
    if (score <= 2) {
      return { regime: "bearish", score, maxScore: 6, cashRange: "45–65%", cashPct: 55, riskMult: 0.5, color: "var(--error)" };
    }
    if (b.sma200 && b.close < b.sma200) {
      return { regime: "below_sma200", score, maxScore: 6, cashRange: "35–50%", cashPct: 40, riskMult: 0.65, color: "var(--warning)" };
    }
    return { regime: "sideways", score, maxScore: 6, cashRange: "25–40%", cashPct: 30, riskMult: 0.75, color: "var(--warning)" };
  }

  function scoreRange(val, points) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return null;
    const v = Number(val);
    if (v <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      if (v <= points[i][0]) {
        const [x0, y0] = points[i - 1];
        const [x1, y1] = points[i];
        return y0 + ((v - x0) / (x1 - x0)) * (y1 - y0);
      }
    }
    return points[points.length - 1][1];
  }

  function detectAnomalies(s) {
    const flags = [];
    const sec = getNormalizedSectorKey(s);
    if (s.corpActionFlag || (s.change !== null && s.change !== undefined && Math.abs(s.change) > 20.5)) {
      const untilTxt = s.corpActionUntil ? ` (حجر حتى ${s.corpActionUntil})` : "";
      const untilEn = s.corpActionUntil ? ` (quarantined until ${s.corpActionUntil})` : "";
      const chgTxt = s.corpActionChange ?? s.change;
      flags.push({ code: "corp_action", ar: `إجراء رأسمالي/قفزة تتجاوز الحد السعري (${chgTxt}%)${untilTxt} — المؤشرات قد تكون غير معدّلة`, en: `Corporate action / >±20% move (${chgTxt}%)${untilEn} — technicals may be unadjusted` });
    }
    if (s.divYield !== null && s.divYield !== undefined && s.divYield > 12) {
      flags.push({ code: "high_div", ar: `توزيع استثنائي مرتفع (${s.divYield}%) — تحقق من استدامته`, en: `High div yield (${s.divYield}%) — verify if one-off` });
    }
    if (s.pe !== null && s.pe !== undefined && s.pe < 0) {
      flags.push({ code: "neg_pe", ar: "شركة خاسرة (P/E سالب)", en: "Negative earnings (negative P/E)" });
    } else if (s.pe !== null && s.pe !== undefined && s.pe > 50) {
      flags.push({ code: "extreme_pe", ar: `مضاعف ربحية متضخم (${s.pe}x)`, en: `Extreme P/E (${s.pe}x)` });
    }
    if (s.pb !== null && s.pb !== undefined && s.pb > 10) {
      flags.push({ code: "extreme_pb", ar: `مضاعف دفتري مرتفع جداً (${s.pb}x)`, en: `Extreme P/B (${s.pb}x)` });
    }
    if (s.netIncomeGrowth !== null && s.netIncomeGrowth !== undefined && s.netIncomeGrowth > 200) {
      flags.push({ code: "jump_ni", ar: `قفزة أرباح غير اعتيادية (+${s.netIncomeGrowth}%) — قد تكون استثنائية`, en: `Extreme profit jump (+${s.netIncomeGrowth}%) — check one-off` });
    }
    if (!["banks", "nbfs", "distribution", "real_estate"].includes(sec) && s.de !== null && s.de !== undefined && s.de > 3.0) {
      flags.push({ code: "high_de", ar: `مديونية مرتفعة جداً (D/E = ${s.de})`, en: `Very high leverage (D/E = ${s.de})` });
    }
    return flags;
  }

  function fmtNum(n, d = 2) {
    return (n === null || n === undefined || Number.isNaN(Number(n))) ? "—" : Number(n).toFixed(d);
  }

  function analyzeStock(raw, ctx) {
    const s = { ...raw };
    s.sectorKey = getNormalizedSectorKey(s);
    const sec = s.sectorKey;
    const h = ctx.horizon || "medium";
    const tbill = Number(ctx.tbillRate ?? DEFAULT_TBILL_PCT);
    const benchmark = ctx.benchmark || null;
    const fees = ctx.fees || DEFAULT_FEES;
    const capital = Number(ctx.capital || 100000);
    const riskPct = Number(ctx.riskPct || 1.5);
    const maxPosPct = Number(ctx.maxPosPct || 25);
    const applyRegime = ctx.applyRegime !== false;
    const wFund = Number(ctx.wFund ?? 50);

    const fw = h === "long"
      ? { pe: 18, pb: 14, roe: 20, de: 10, netMargin: 10, divYield: 14, netIncomeGrowth: 8, revGrowth: 6 }
      : h === "short"
        ? { pe: 14, pb: 10, roe: 16, de: 8, netMargin: 12, divYield: 4, netIncomeGrowth: 20, revGrowth: 16 }
        : { pe: 16, pb: 12, roe: 18, de: 10, netMargin: 10, divYield: 8, netIncomeGrowth: 14, revGrowth: 12 };

    const fScores = {};
    if (s.pe !== null && s.pe !== undefined) {
      if (sec === "real_estate") {
        fScores.pe = s.pe <= 0 ? 12 : scoreRange(s.pe, [[4, 92], [10, 100], [16, 82], [25, 55], [40, 20]]);
      } else {
        fScores.pe = s.pe <= 0 ? 12 : scoreRange(s.pe, [[3, 92], [7, 100], [11, 88], [16, 65], [24, 38], [40, 12]]);
      }
    }
    if (s.pb !== null && s.pb !== undefined) {
      fScores.pb = s.pb <= 0 ? 10 : scoreRange(s.pb, [[0.5, 92], [1.2, 100], [2.0, 82], [3.2, 58], [5.0, 32], [8.0, 10]]);
    }
    let roeExcess = null;
    if (s.roe !== null && s.roe !== undefined) {
      // Egypt macro-aware ROE vs 12M T-bill hurdle!
      roeExcess = s.roe - tbill;
      fScores.roe = scoreRange(roeExcess, [[-25, 8], [-10, 35], [0, 62], [10, 82], [22, 96], [35, 100]]);
    }
    if (s.de !== null && s.de !== undefined) {
      if (sec === "banks" || sec === "nbfs") {
        fScores.de = scoreRange(s.de, [[0, 92], [2.5, 86], [5.5, 72], [10, 48]]);
      } else if (sec === "real_estate") {
        fScores.de = scoreRange(s.de, [[0, 96], [0.8, 88], [1.6, 74], [2.5, 52], [4.0, 25]]);
      } else if (sec === "distribution") {
        fScores.de = scoreRange(s.de, [[0, 95], [2.0, 82], [5.0, 68], [9.5, 48]]);
      } else {
        fScores.de = scoreRange(s.de, [[0, 100], [0.3, 95], [0.7, 82], [1.2, 62], [2.0, 38], [3.5, 15]]);
      }
    }
    if (s.netMargin !== null && s.netMargin !== undefined) {
      if (sec === "distribution") {
        fScores.netMargin = scoreRange(s.netMargin, [[-2, 10], [1, 45], [3, 72], [6, 92], [12, 100]]);
      } else {
        fScores.netMargin = scoreRange(s.netMargin, [[-10, 5], [0, 20], [8, 48], [16, 72], [28, 92], [45, 100]]);
      }
    }
    if (s.divYield !== null && s.divYield !== undefined) {
      // Guard against extreme one-off payout yields distorting ranking
      fScores.divYield = s.divYield > 15 ? 72 : scoreRange(s.divYield, [[0, 30], [2, 50], [5, 75], [9, 94], [14, 100]]);
    }
    if (s.netIncomeGrowth !== null && s.netIncomeGrowth !== undefined) {
      const nig = Math.min(Number(s.netIncomeGrowth), 180);
      fScores.netIncomeGrowth = scoreRange(nig, [[-30, 5], [0, 35], [15, 62], [35, 84], [65, 96], [120, 100]]);
    }
    if (s.revGrowth !== null && s.revGrowth !== undefined) {
      fScores.revGrowth = scoreRange(s.revGrowth, [[-20, 10], [0, 38], [15, 62], [30, 82], [55, 96], [100, 100]]);
    }

    let fWeightedSum = 0, fWeightAvail = 0, fAvailCount = 0;
    for (const k of FUND_KEYS) {
      if (fScores[k] !== undefined && fScores[k] !== null) {
        fWeightedSum += fScores[k] * fw[k];
        fWeightAvail += fw[k];
        fAvailCount++;
      }
    }
    const fundCoverage = fAvailCount / FUND_KEYS.length;
    const rawFund = fWeightAvail > 0 ? fWeightedSum / fWeightAvail : 50;
    // Shrinkage towards neutral 52 when fundamental metrics are incomplete (avoids selection bias!)
    // Below 6/8 metrics, an above-neutral score is pulled toward 50; missing data never helps
    const confidence = Math.min(1, fundCoverage / 0.75);
    const fundScore = rawFund > 50 ? 50 + (rawFund - 50) * confidence : rawFund;

    // Technical Score + Relative Strength vs EGX30
    const tw = h === "short"
      ? { ma: 20, rsi: 15, macd: 15, tv: 14, adx: 8, range52: 8, mom: 10, rs: 10 }
      : h === "long"
        ? { ma: 28, rsi: 9, macd: 11, tv: 13, adx: 7, range52: 12, mom: 10, rs: 10 }
        : { ma: 24, rsi: 13, macd: 13, tv: 13, adx: 7, range52: 10, mom: 10, rs: 10 };

    const tScores = {};
    let maPts = 0, maDen = 0;
    if (s.sma20) { maDen += 1; if (s.close > s.sma20) maPts += 1; }
    if (s.sma50) { maDen += 1.2; if (s.close > s.sma50) maPts += 1.2; }
    if (s.sma200) { maDen += 1.5; if (s.close > s.sma200) maPts += 1.5; }
    if (s.sma50 && s.sma200) { maDen += 0.8; if (s.sma50 > s.sma200) maPts += 0.8; }
    if (s.sma20 && s.sma50) { maDen += 0.5; if (s.sma20 > s.sma50) maPts += 0.5; }
    if (maDen > 0) tScores.ma = (maPts / maDen) * 100;

    if (s.rsi !== null && s.rsi !== undefined) {
      tScores.rsi = scoreRange(s.rsi, [[20, 22], [32, 46], [46, 82], [58, 100], [67, 88], [74, 58], [82, 28], [90, 10]]);
    }
    if (s.macd !== null && s.macdSignal !== null) {
      tScores.macd = (s.macd > s.macdSignal && s.macd > 0) ? 96 : (s.macd > s.macdSignal) ? 76 : (s.macd > 0) ? 50 : 22;
    }
    if (s.tvRecAll !== null && s.tvRecAll !== undefined) {
      tScores.tv = clamp((s.tvRecAll + 1) * 50, 0, 100);
    }
    if (s.adx !== null && s.adx !== undefined) {
      const rawAdx = scoreRange(s.adx, [[10, 40], [18, 58], [26, 86], [38, 100], [55, 82]]);
      tScores.adx = rawAdx * ((s.sma20 && s.close > s.sma20) ? 1 : 0.65);
    }
    let pos52 = null;
    if (s.high52 && s.low52 && s.high52 > s.low52) {
      pos52 = ((s.close - s.low52) / (s.high52 - s.low52)) * 100;
      tScores.range52 = scoreRange(pos52, [[0, 28], [20, 62], [45, 85], [68, 96], [85, 80], [96, 52], [100, 38]]);
    }
    const m1 = s.perf1M, m3 = s.perf3M;
    if (m1 !== null || m3 !== null) {
      const sc1 = m1 !== null ? scoreRange(m1, [[-20, 12], [-5, 42], [2, 70], [12, 95], [25, 82], [40, 58]]) : 50;
      const sc3 = m3 !== null ? scoreRange(m3, [[-30, 12], [-5, 45], [8, 76], [22, 96], [45, 84], [80, 60]]) : 50;
      tScores.mom = h === "short" ? (sc1 * 0.65 + sc3 * 0.35) : (sc1 * 0.35 + sc3 * 0.65);
    }

    const b1m = benchmark ? benchmark.perf1M : null;
    const b3m = benchmark ? benchmark.perf3M : null;
    const rs1M = (s.rs1M !== null && s.rs1M !== undefined) ? s.rs1M : (m1 !== null && b1m !== null ? Number((m1 - b1m).toFixed(2)) : null);
    const rs3M = (s.rs3M !== null && s.rs3M !== undefined) ? s.rs3M : (m3 !== null && b3m !== null ? Number((m3 - b3m).toFixed(2)) : null);
    if (rs1M !== null || rs3M !== null) {
      const sr1 = rs1M !== null ? scoreRange(rs1M, [[-20, 12], [-5, 38], [0, 55], [8, 82], [20, 98], [35, 100]]) : 50;
      const sr3 = rs3M !== null ? scoreRange(rs3M, [[-25, 10], [-5, 38], [0, 55], [10, 82], [25, 98], [45, 100]]) : 50;
      tScores.rs = sr1 * 0.4 + sr3 * 0.6;
    }

    let tWeightedSum = 0, tWeightAvail = 0;
    for (const k of Object.keys(tw)) {
      if (tScores[k] !== undefined && tScores[k] !== null) {
        tWeightedSum += tScores[k] * tw[k];
        tWeightAvail += tw[k];
      }
    }
    const techScore = tWeightAvail > 0 ? tWeightedSum / tWeightAvail : 50;
    const wf = wFund / 100;
    const totalScore = fundScore * wf + techScore * (1 - wf);

    // Entry / SL / TP
    const atr = (s.atr && s.atr > 0) ? s.atr : s.close * 0.025;
    const nearSma20Pct = s.sma20 ? ((s.close - s.sma20) / s.sma20) * 100 : 0;
    let entryMode = "balanced", entryLow, entryHigh;
    if (nearSma20Pct > 5) {
      entryMode = "pullback";
      const anchor = Math.max(s.sma20 || s.close * 0.96, s.close - 0.8 * atr);
      entryLow = anchor;
      entryHigh = Math.max(anchor + 0.2 * atr, s.close - 0.1 * atr);
    } else if (nearSma20Pct < -3.5) {
      entryMode = "rebound";
      const s1Support = (s.pivotS1 && s.pivotS1 < s.close) ? s.pivotS1 : s.close * 0.97;
      entryLow = Math.min(s.close, Math.max(s1Support, s.close * 0.985));
      entryHigh = s.close + 0.35 * atr;
    } else {
      entryLow = s.close - 0.45 * atr;
      entryHigh = s.close + 0.15 * atr;
    }
    entryLow = Math.max(0.01, entryLow);
    entryHigh = Math.max(entryLow, entryHigh);
    const entryMid = (entryLow + entryHigh) / 2;

    const atrMult = h === "short" ? 1.6 : h === "long" ? 3.0 : 2.2;
    const minStopPct = h === "short" ? 0.035 : h === "long" ? 0.06 : 0.045;
    const maxStopPct = h === "short" ? 0.11 : h === "long" ? 0.22 : 0.15;

    let stopCand = entryMid - atrMult * atr;
    const supports = [s.pivotS1, s.sma50, s.bbLower].filter((v) => v && v < entryMid * 0.975 && v > entryMid * (1 - maxStopPct));
    if (supports.length > 0) stopCand = (stopCand + Math.max(...supports) * 0.99) / 2;
    let stopPct = clamp((entryMid - stopCand) / entryMid, minStopPct, maxStopPct);
    let stopLoss = Math.max(0.01, entryMid * (1 - stopPct));
    if (entryMode === "rebound" && stopLoss >= s.close) {
      stopLoss = Math.max(0.01, s.close * (1 - minStopPct));
      stopPct = entryMid > 0 ? clamp((entryMid - stopLoss) / entryMid, minStopPct, maxStopPct) : stopPct;
    }
    const riskPerShare = Math.max(0.001, entryMid - stopLoss);

    // Real chart-resistance TP1/TP2 (NO synthetic 1.8x R:R inflation!)
    const rawRes = [s.pivotR1, s.pivotR2, s.bbUpper, s.high52, s.sma200, s.sma50]
      .filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v)) && Number(v) > entryMid * 1.02)
      .map(Number)
      .sort((a, b) => a - b);
    // Deduplicate levels within 1.5%
    const resLevels = [];
    for (const v of rawRes) {
      if (!resLevels.length || (v - resLevels[resLevels.length - 1]) / resLevels[resLevels.length - 1] >= 0.015) {
        resLevels.push(v);
      }
    }
    const validTp1 = resLevels.find((v) => v >= entryMid + 0.5 * riskPerShare && v <= entryMid + 4.5 * riskPerShare);
    let tp1, tp1Source;
    if (validTp1) {
      tp1 = validTp1;
      tp1Source = "resistance";
    } else {
      // Blue-sky stock with no overhead resistance within range -> ATR extension labeled explicitly
      tp1 = entryMid + 2.0 * riskPerShare;
      tp1Source = "atr_ext";
    }
    const validTp2 = resLevels.find((v) => v >= tp1 * 1.03 && v <= entryMid + 6.5 * riskPerShare);
    const tp2 = validTp2 || (tp1 + 1.5 * riskPerShare);
    const tp2Source = validTp2 ? "resistance" : "atr_ext";

    // Position sizing with Thndr fees
    const reg = getRegimeInfo(benchmark);
    const riskMult = applyRegime ? reg.riskMult : 1.0;
    const effRiskPct = riskPct * riskMult;
    const riskBudget = capital * (effRiskPct / 100);
    const maxPosValue = capital * (maxPosPct / 100);

    let shares = 0;
    let buyFeeObj = calcThndrFee(0, fees);
    if (s.currency === "EGP" && entryMid > 0 && riskPerShare > 0 && !s.corpActionFlag) {
      const byRisk = Math.floor(riskBudget / riskPerShare);
      const byCap = Math.floor(maxPosValue / entryMid);
      shares = Math.max(0, Math.min(byRisk, byCap));
      while (shares > 0 && (shares * entryMid + calcThndrFee(shares * entryMid, fees).total) > maxPosValue) shares--;
      // The risk budget includes buy and sell fees
      const lossAt = (n) => n * riskPerShare + calcThndrFee(n * entryMid, fees).total + calcThndrFee(n * stopLoss, fees).total;
      while (shares > 0 && lossAt(shares) > riskBudget) shares--;
      buyFeeObj = calcThndrFee(shares * entryMid, fees);
    }

    const orderVal = shares * entryMid;
    const sellFeeSL = calcThndrFee(shares * stopLoss, fees);
    const sellFeeTP1 = calcThndrFee(shares * tp1, fees);
    const sellFeeTP2 = calcThndrFee(shares * tp2, fees);
    const netLossSL = (entryMid - stopLoss) * shares + buyFeeObj.total + sellFeeSL.total;
    const netProfitTP1 = (tp1 - entryMid) * shares - buyFeeObj.total - sellFeeTP1.total;
    const netProfitTP2 = (tp2 - entryMid) * shares - buyFeeObj.total - sellFeeTP2.total;
    const rr1 = (tp1 - entryMid) / riskPerShare;
    const rr2 = (tp2 - entryMid) / riskPerShare;
    const allocPct = capital > 0 ? ((orderVal + buyFeeObj.total) / capital) * 100 : 0;

    const anomalies = detectAnomalies(s);
    const buyGate = { ...DEFAULT_BUY_GATE, ...(ctx.buyGate || {}) };
    if (ctx.pauseInBear !== undefined) buyGate.pauseInBear = !!ctx.pauseInBear;
    const tradeStatus = getTradeStatus({
      ...s,
      entryLow, entryHigh, stopLoss, tp1, rr1,
      totalScore, fAvailCount,
    }, buyGate, benchmark);
    const reasons = buildReasons(s, roeExcess, rs1M, rs3M, tbill);
    const risks = buildRisks(s, fundCoverage, nearSma20Pct, pos52, stopLoss, anomalies, roeExcess, rr1);

    return {
      ...s,
      fundScore, techScore, totalScore,
      fundCoverage, fAvailCount, fTotalCount: FUND_KEYS.length,
      fScores, tScores, pos52, roeExcess, rs1M, rs3M, anomalies,
      entryMode, entryLow, entryHigh, entryMid,
      stopLoss, stopPct: stopPct * 100, riskPerShare,
      tp1, tp2, tp1Source, tp2Source, rr1, rr2, tradeStatus,
      shares, orderVal, buyFee: buyFeeObj.total, buyFeeObj,
      roundTripFeeEst: buyFeeObj.total + sellFeeTP1.total,
      netLossSL, netProfitTP1, netProfitTP2, allocPct,
      reasons, risks,
    };
  }

  function getTradeStatus(s, customGate, benchmark) {
    const g = { ...DEFAULT_BUY_GATE, ...(customGate || {}) };
    if (s.corpActionFlag || (s.change !== null && s.change !== undefined && Math.abs(s.change) > 20.5)) {
      const untilTxt = s.corpActionUntil ? ` حتى ${s.corpActionUntil}` : "";
      return { code: "invalidated", ar: `اتلغت (إجراء رأسمالي${untilTxt})`, en: `Invalidated (Corp Action${s.corpActionUntil ? " until " + s.corpActionUntil : ""})`, color: "#c81e1e", failReasons: ["corp_action"] };
    }
    if (s.close <= s.stopLoss) {
      return { code: "invalidated", ar: "اتلغت (كسر الوقف)", en: "Invalidated (Below SL)", color: "#c81e1e", failReasons: ["below_sl"] };
    }
    if (s.close >= s.tp1 * 0.97) {
      return { code: "near_tp", ar: "قرب الهدف TP1", en: "Near TP1", color: "#0e7490", failReasons: ["near_tp"] };
    }

    const failAr = [];
    const failEn = [];
    const score = Number(s.totalScore ?? 0);
    const fCov = Number(s.fAvailCount ?? 0);
    const liqM = Number(s.avgVal30 ?? 0) / 1e6;
    const rr = Number(s.rr1 ?? 0);

    if (g.pauseInBear && isBearMarket(benchmark)) {
      const explicitBear = benchmark && benchmark.regime === "bearish";
      failAr.push(explicitBear ? "السوق هابط" : "دفاعي: تحت SMA200");
      failEn.push(explicitBear ? "bear market" : "below SMA200");
    }
    if (s.currency && s.currency !== "EGP") {
      failAr.push(`عملة ${s.currency}`);
      failEn.push(`currency ${s.currency}`);
    }
    if (score < g.minScore) {
      failAr.push(`تقييم ${score.toFixed(0)} < ${g.minScore}`);
      failEn.push(`score ${score.toFixed(0)} < ${g.minScore}`);
    }
    if (!g.ignoreFundCov && fCov < g.minFundCov) {
      failAr.push(`بيانات ${fCov}/8 < ${g.minFundCov}/8`);
      failEn.push(`data ${fCov}/8 < ${g.minFundCov}/8`);
    }
    if (liqM < g.minLiqM) {
      failAr.push(`سيولة ${liqM.toFixed(1)}M < ${g.minLiqM}M`);
      failEn.push(`liq ${liqM.toFixed(1)}M < ${g.minLiqM}M`);
    }
    if (rr < g.minRR) {
      failAr.push(`R:R 1:${rr.toFixed(2)} < ${g.minRR}`);
      failEn.push(`R:R 1:${rr.toFixed(2)} < ${g.minRR}`);
    }

    const inZone = s.close >= s.entryLow && s.close <= s.entryHigh * 1.005;
    if (inZone && failAr.length === 0) {
      return {
        code: "buy_now",
        ar: "مستوفي شروط الفرز (ربحيتها لم تثبت)",
        en: "Passes Screen Gates (Unproven Profit)",
        color: "#0e7490",
        failReasons: [],
        failAr: [],
        failEn: [],
      };
    }
    if (inZone && failAr.length > 0) {
      return {
        code: "wait",
        ar: `استنى (${failAr[0]})`,
        en: `Wait (${failEn[0]})`,
        color: "#b45309",
        failReasons: failEn,
        failAr,
        failEn,
      };
    }
    if (s.close > s.entryHigh * 1.005) {
      return { code: "wait", ar: "استنى تهدئة للمنطقة", en: "Wait for Pullback", color: "#b45309", failReasons: ["above_entry", ...failEn], failAr: ["فوق منطقة الدخول", ...failAr], failEn: ["above entry zone", ...failEn] };
    }
    return { code: "wait", ar: "استنى تأكيد ارتداد", en: "Wait for Bounce", color: "#b45309", failReasons: ["below_entry", ...failEn], failAr: ["أسفل منطقة الدخول", ...failAr], failEn: ["below entry zone", ...failEn] };
  }

  function buildReasons(s, roeExcess, rs1M, rs3M, tbill) {
    const ar = [], en = [];
    if (s.pe !== null && s.pe > 0 && s.pe <= 11) {
      ar.push(`تقييم جذاب بمضاعف ربحية P/E = ${s.pe.toFixed(1)}x`);
      en.push(`Attractive valuation at P/E = ${s.pe.toFixed(1)}x`);
    }
    if (roeExcess !== null && roeExcess > 0) {
      ar.push(`ROE يتفوق على أذون الخزانة (${s.roe.toFixed(1)}% مقابل ${tbill.toFixed(1)}%)`);
      en.push(`ROE beats Egypt T-bills (${s.roe.toFixed(1)}% vs ${tbill.toFixed(1)}%)`);
    } else if (s.roe !== null && s.roe >= 20) {
      ar.push(`عائد جيد على حقوق الملكية ROE = ${s.roe.toFixed(1)}%`);
      en.push(`Solid return on equity ROE = ${s.roe.toFixed(1)}%`);
    }
    if (rs1M !== null && rs1M > 2) {
      ar.push(`قوة نسبية إيجابية ضد EGX30 (${rs1M > 0 ? "+" : ""}${rs1M.toFixed(1)}% آخر شهر)`);
      en.push(`Outperforming EGX30 (+${rs1M.toFixed(1)}% 1M RS)`);
    }
    if (s.netIncomeGrowth !== null && s.netIncomeGrowth >= 15) {
      ar.push(`نمو أرباح سنوي قوي (${s.netIncomeGrowth > 0 ? "+" : ""}${s.netIncomeGrowth.toFixed(0)}%)`);
      en.push(`Strong YoY profit growth (${s.netIncomeGrowth > 0 ? "+" : ""}${s.netIncomeGrowth.toFixed(0)}%)`);
    }
    if (s.divYield !== null && s.divYield >= 4.5 && s.divYield <= 12) {
      ar.push(`توزيعات نقدية مستدامة (${s.divYield.toFixed(1)}%)`);
      en.push(`Sustainable dividend yield (${s.divYield.toFixed(1)}%)`);
    }
    if (s.sma20 && s.sma50 && s.close > s.sma20 && s.close > s.sma50) {
      ar.push(`اتجاه صاعد أعلى SMA20 و SMA50 (${fmtNum(s.sma20)} / ${fmtNum(s.sma50)})`);
      en.push(`Uptrend above SMA20 & SMA50 (${fmtNum(s.sma20)} / ${fmtNum(s.sma50)})`);
    }
    if (s.sma200 && s.close > s.sma200) {
      ar.push(`فوق المتوسط طويل الأجل SMA200 (${fmtNum(s.sma200)})`);
      en.push(`Trading above SMA200 (${fmtNum(s.sma200)})`);
    }
    if (s.fxExposure === "usd_exporter") {
      ar.push(`تحوط طبيعي من سعر الصرف والتضخم (شركة تصدير/دولارية)`);
      en.push(`Natural FX/inflation hedge (USD/exporter)`);
    }
    if (ar.length === 0) {
      ar.push(`توازن مقبول بين التقييم والأداء الفني مقارنة بالسوق`);
      en.push(`Balanced fundamental & technical profile vs peers`);
    }
    return { ar: ar.slice(0, 5), en: en.slice(0, 5) };
  }

  function buildRisks(s, cov, nearSma20Pct, pos52, stopLoss, anomalies, roeExcess, rr1) {
    const ar = [], en = [];
    if (anomalies && anomalies.length > 0) {
      anomalies.slice(0, 2).forEach((a) => { ar.push(`بيان يحتاج تحقق: ${a.ar}`); en.push(`Check anomaly: ${a.en}`); });
    }
    if (rr1 !== undefined && rr1 !== null && rr1 < 1.3) {
      ar.push(`العائد للمخاطرة ضعيف نسبياً (1:${rr1.toFixed(1)}) مقارنة بالمقاومة الحقيقية التالية`);
      en.push(`Relatively weak R:R (1:${rr1.toFixed(1)}) to next real resistance`);
    }
    if (cov < 0.75) {
      ar.push(`بيانات أساسية غير مكتملة (${Math.round(cov * 100)}%) — تم تعديل الدرجة بحذر`);
      en.push(`Partial fundamentals (${Math.round(cov * 100)}%) — confidence-adjusted score`);
    }
    if (roeExcess !== null && roeExcess < -5) {
      ar.push(`ROE (${s.roe.toFixed(1)}%) أقل من عائد أذون الخزانة — العائد يعتمد على نمو السعر`);
      en.push(`ROE (${s.roe.toFixed(1)}%) trails T-bills — relies on capital appreciation`);
    }
    if (s.sma200 && s.close < s.sma200) {
      ar.push(`أسفل SMA200 (${fmtNum(s.sma200)}) مما يمثل مقاومة مهمة`);
      en.push(`Below SMA200 (${fmtNum(s.sma200)}) acting as resistance`);
    }
    if (s.rsi !== null && s.rsi >= 70) {
      ar.push(`تشبع شرائي نسبي (RSI = ${s.rsi.toFixed(1)}) — انتظر تهدئة`);
      en.push(`Overbought RSI (${s.rsi.toFixed(1)}) — wait for pullback`);
    }
    if (nearSma20Pct > 6) {
      ar.push(`مبتعد عن SMA20 بنسبة ${nearSma20Pct.toFixed(1)}% — مخاطرة جني أرباح`);
      en.push(`Extended ${nearSma20Pct.toFixed(1)}% above SMA20 — pullback risk`);
    }
    ar.push(`شرط الإلغاء: إغلاق يومي واضح أسفل وقف الخسارة (${fmtNum(stopLoss)} ج.م).`);
    en.push(`Invalidation: Daily close below SL (${fmtNum(stopLoss)} EGP).`);
    return { ar, en };
  }

  function selectTop5(sortedEligible, maxPerSector, opts) {
    const actionableOnly = Boolean(opts && opts.actionableOnly);
    const pool = actionableOnly
      ? sortedEligible.filter((s) => (s.tradeStatus && s.tradeStatus.code === "buy_now"))
      : sortedEligible;
    if (!maxPerSector || maxPerSector <= 0) return pool.slice(0, 5);
    const out = [];
    const counts = {};
    for (const s of pool) {
      const k = s.sectorKey;
      if ((counts[k] || 0) < maxPerSector) {
        out.push(s);
        counts[k] = (counts[k] || 0) + 1;
      }
      if (out.length === 5) break;
    }
    return out;
  }

  // Anti-collision horizontal label layout across 3 staggered tracks (top1, top2, bot1)
  function layoutLadderMarkers(markers, minVal, maxVal, width, pad = 34, minGap = 86) {
    const span = Math.max(0.01, maxVal - minVal);
    const xOf = (v) => pad + ((v - minVal) / span) * (width - pad * 2);
    const sorted = markers.filter((m) => m.val && m.val > 0).map((m) => ({ ...m, x: xOf(m.val) })).sort((a, b) => a.x - b.x);
    const tracks = [
      { y: 20, lastX: -999 },
      { y: 98, lastX: -999 },
      { y: 38, lastX: -999 },
      { y: 116, lastX: -999 },
    ];
    return sorted.map((m) => {
      if (m.pinned) {
        return { ...m, labelY: 56, isCenter: true };
      }
      let chosen = tracks.find((t) => m.x - t.lastX >= minGap);
      if (!chosen) chosen = tracks.reduce((a, b) => (a.lastX < b.lastX ? a : b));
      chosen.lastX = m.x;
      return { ...m, labelY: chosen.y, isCenter: false };
    });
  }

  function _hasFrozenFee(rawFee) {
    if (rawFee === null || rawFee === undefined || rawFee === "" || typeof rawFee === "boolean") return false;
    const n = Number(rawFee);
    return Number.isFinite(n) && n >= 0;
  }

  // Portfolio metrics supporting Real/Paper, DCA, Partial Exits, Dividends, frozen fees, R-multiple, and T+2 settlement
  function computePortfolioItem(item, livePrice, fees, todayIso) {
    const f = fees || DEFAULT_FEES;
    const lots = Array.isArray(item.lots) && item.lots.length > 0
      ? item.lots
      : [{ shares: item.shares, price: item.entryPrice, date: item.date, fee: item.fee, isT0: item.isT0 }];
    const sells = Array.isArray(item.sells) ? item.sells : [];

    const lotDetails = lots.map((l, idx) => {
      const q = Math.max(0, Number(l.shares || 0));
      const px = Number(l.price || 0);
      const gross = q * px;
      const isT0 = typeof l.isT0 === "boolean" ? l.isT0 : Boolean(f.isT0);
      const feeCfg = typeof l.isT0 === "boolean" ? { ...f, isT0 } : f;
      const fee = _hasFrozenFee(l.fee) ? Number(l.fee) : calcThndrFee(gross, feeCfg).total;
      const date = String(l.date || item.date || "").slice(0, 10);
      return { idx, date, shares: q, price: px, gross, fee, isT0 };
    });

    const totalBoughtShares = lotDetails.reduce((s, l) => s + l.shares, 0);
    const totalBuyGross = lotDetails.reduce((s, l) => s + l.gross, 0);
    const totalBuyFees = lotDetails.reduce((s, l) => s + l.fee, 0);
    const totalBuyOutflow = totalBuyGross + totalBuyFees;

    let realizedNet = 0;
    let settledProceeds = 0;
    let unsettledProceeds = 0;
    let nextSettleDate = null;
    let totalSellFees = 0;
    let effectiveSoldShares = 0;
    let soldGross = 0;
    let lastSellPrice = null;
    let maxSellPrice = null;
    let minSellPrice = null;
    const sellDetails = [];

    // Moving average cost in chronological order: a later buy never changes an earlier sale's profit,
    // and out-of-order or excess sells are clamped to currently held shares so heldGross/remainShares stay consistent.
    const events = [
      ...lots.map((l, idx) => ({ ...l, buy: true, _idx: idx, _lot: lotDetails[idx], _sortDate: String(l.date || item.date || "").slice(0, 10) })),
      ...sells.map((x, idx) => ({ ...x, buy: false, _idx: idx, _sortDate: String(x.date || todayIso || "9999-12-31").slice(0, 10) })),
    ].sort((a, b) => a._sortDate.localeCompare(b._sortDate) || (a.ts || 0) - (b.ts || 0) || Number(b.buy) - Number(a.buy) || a._idx - b._idx);

    let held = 0, heldGross = 0, heldFee = 0, lastAvg = Number(item.entryPrice || 0);
    events.forEach((ev) => {
      if (ev.buy) {
        held += ev._lot.shares;
        heldGross += ev._lot.gross;
        heldFee += ev._lot.fee;
        if (held > 0) lastAvg = heldGross / held;
        return;
      }
      const q = Math.max(0, Number(ev.shares || 0));
      const px = Number(ev.price || 0);
      const sold = Math.min(q, held);
      const sDate = String(ev.date || todayIso || "").slice(0, 10);
      const isT0 = typeof ev.isT0 === "boolean" ? ev.isT0 : Boolean(f.isT0);
      const sellFeeCfg = typeof ev.isT0 === "boolean" ? { ...f, isT0 } : f;
      if (sold <= 0) {
        sellDetails.push({
          idx: ev._idx,
          date: sDate,
          shares: 0,
          price: px,
          gross: 0,
          fee: 0,
          netProceeds: 0,
          isT0,
          settled: true,
          settleDate: sDate || null,
        });
        return;
      }
      const frac = sold / held;
      const sellGross = sold * px;
      let sFee;
      if (_hasFrozenFee(ev.fee)) {
        const rawFrozen = Number(ev.fee);
        sFee = q > 0 && sold < q ? rawFrozen * (sold / q) : rawFrozen;
      } else {
        sFee = calcThndrFee(sellGross, sellFeeCfg).total;
      }
      totalSellFees += sFee;
      effectiveSoldShares += sold;
      soldGross += sellGross;
      lastSellPrice = px;
      if (maxSellPrice === null || px > maxSellPrice) maxSellPrice = px;
      if (minSellPrice === null || px < minSellPrice) minSellPrice = px;
      const netProceeds = sellGross - sFee;
      realizedNet += netProceeds - (heldGross + heldFee) * frac;
      held -= sold;
      if (held <= 1e-9) {
        held = 0;
        heldGross = 0;
        heldFee = 0;
      } else {
        heldGross *= (1 - frac);
        heldFee *= (1 - frac);
      }
      const tDays = countTradingDaysBetween(sDate, String(todayIso || "").slice(0, 10));
      const settled = isT0 || tDays >= 2;
      const settleDate = isT0 ? (sDate || null) : (sDate ? addTradingDays(sDate, 2) : null);
      if (settled) {
        settledProceeds += netProceeds;
      } else {
        unsettledProceeds += netProceeds;
        if (settleDate && (!nextSettleDate || settleDate < nextSettleDate)) nextSettleDate = settleDate;
      }
      sellDetails.push({
        idx: ev._idx,
        date: sDate,
        shares: sold,
        price: px,
        gross: sellGross,
        fee: sFee,
        netProceeds,
        isT0,
        settled,
        settleDate,
      });
    });
    sellDetails.sort((a, b) => a.idx - b.idx);

    const totalSoldShares = effectiveSoldShares;
    const remainShares = Math.max(0, held);
    const avgEntry = held > 0 ? heldGross / held : lastAvg;
    const avgSellPrice = effectiveSoldShares > 0 ? soldGross / effectiveSoldShares : null;

    const dividends = Number(item.dividends || 0);
    const hasLivePrice = livePrice !== null && livePrice !== undefined && Number.isFinite(Number(livePrice)) && Number(livePrice) > 0;
    const curPrice = remainShares === 0 && effectiveSoldShares > 0
      ? Number(lastSellPrice)
      : (hasLivePrice ? Number(livePrice) : (item.exitPrice || avgEntry));

    const remainCost = remainShares > 0 ? heldGross + heldFee : 0;
    const remainBuyFee = remainShares > 0 ? heldFee : 0;
    const remainSellFee = remainShares > 0 ? calcThndrFee(remainShares * curPrice, f).total : 0;
    const unrealizedNet = remainShares > 0 ? (remainShares * curPrice - remainSellFee - remainCost) : 0;
    const totalNet = unrealizedNet + realizedNet + dividends;
    const totalInvested = totalBuyOutflow;
    const pnlPct = totalInvested > 0 ? (totalNet / totalInvested) * 100 : 0;
    const status = remainShares === 0 ? "closed" : "open";

    const initialSl = Number(item.initialSl || 0) > 0 ? Number(item.initialSl) : null;
    const initialRiskEgp = (initialSl !== null && initialSl < avgEntry && totalBoughtShares > 0)
      ? (totalBoughtShares * (avgEntry - initialSl) + totalBuyFees + calcThndrFee(totalBoughtShares * initialSl, f).total)
      : null;
    const rMultiple = (status === "closed" && initialRiskEgp !== null && initialRiskEgp > 0)
      ? (totalNet / initialRiskEgp)
      : null;

    return {
      ...item,
      totalBoughtShares,
      totalSoldShares,
      remainShares,
      avgEntry,
      curPrice,
      hasLivePrice,
      totalBuyFees,
      totalSellFees,
      totalFeesPaid: totalBuyFees + totalSellFees,
      remainCost,
      remainBuyFee,
      remainSellFee,
      lastSellPrice,
      avgSellPrice,
      maxSellPrice,
      minSellPrice,
      realizedNet,
      unrealizedNet,
      dividends,
      totalNet,
      totalInvested,
      totalBuyOutflow,
      pnlPct,
      settledProceeds,
      settledSellInflow: settledProceeds,
      unsettledProceeds,
      nextSettleDate,
      lotDetails,
      sellDetails,
      initialSl,
      initialRiskEgp,
      rMultiple,
      status,
    };
  }

  // Strip markup characters from any untrusted data (backups, imports, remote JSON)
  function sanitize(v) {
    if (typeof v === "string") return v.replace(/[<>"`]/g, "");
    if (Array.isArray(v)) return v.map(sanitize);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [sanitize(k), sanitize(x)]));
    return v;
  }

  // Market Mood (Fear & Greed 0-100) computed strictly from real EGX metrics
  function computeMarketMood(stocks, benchmark) {
    const valid = (stocks || []).filter((s) => s && s.close > 0 && s.currency === "EGP");
    const up = valid.filter((s) => (s.change || 0) > 0).length;
    const down = valid.filter((s) => (s.change || 0) < 0).length;
    const breadthPct = (up + down) > 0 ? (up / (up + down)) * 100 : 50;

    let momScore = 50;
    if (benchmark && benchmark.close) {
      let pts = 0, den = 0;
      if (benchmark.sma20) { den += 1; if (benchmark.close > benchmark.sma20) pts += 1; }
      if (benchmark.sma50) { den += 1.2; if (benchmark.close > benchmark.sma50) pts += 1.2; }
      if (benchmark.sma200) { den += 1.5; if (benchmark.close > benchmark.sma200) pts += 1.5; }
      if (benchmark.macd !== null && benchmark.macdSignal !== null) {
        den += 0.8;
        if (benchmark.macd > benchmark.macdSignal) pts += 0.8;
      }
      if (den > 0) momScore = Math.round((pts / den) * 100);
    }

    const rsiVal = (benchmark && benchmark.rsi !== null && benchmark.rsi !== undefined) ? Number(benchmark.rsi) : 50;
    const rsiScore = Math.round(clamp(scoreRange(rsiVal, [[25, 10], [40, 32], [50, 52], [62, 76], [72, 92], [82, 80]]) ?? 50, 0, 100));

    let nearHigh = 0, nearLow = 0;
    valid.forEach((s) => {
      if (s.high52 && s.low52 && s.high52 > s.low52) {
        const pctHigh = (s.high52 - s.close) / s.high52;
        const pctLow = (s.close - s.low52) / s.low52;
        if (pctHigh <= 0.05) nearHigh++;
        if (pctLow <= 0.08) nearLow++;
      }
    });
    const hlScore = (nearHigh + nearLow) > 0 ? Math.round((nearHigh / (nearHigh + nearLow)) * 100) : 50;
    const breadthScore = Math.round(clamp(breadthPct, 0, 100));

    const score = Math.round(clamp(momScore * 0.30 + rsiScore * 0.25 + breadthScore * 0.25 + hlScore * 0.20, 0, 100));
    let key = "neutral", ar = "محايد", en = "Neutral", color = "#D97706";
    if (score < 25) { key = "extreme_fear"; ar = "خوف شديد"; en = "Extreme Fear"; color = "#C81E1E"; }
    else if (score < 45) { key = "fear"; ar = "خوف"; en = "Fear"; color = "#EA580C"; }
    else if (score < 58) { key = "neutral"; ar = "محايد"; en = "Neutral"; color = "#D97706"; }
    else if (score < 76) { key = "greed"; ar = "تفاؤل"; en = "Greed"; color = "#16A34A"; }
    else { key = "extreme_greed"; ar = "جشع شديد"; en = "Extreme Greed"; color = "#15803D"; }

    return {
      score, key, ar, en, color,
      nearHigh, nearLow, up, down, total: valid.length,
      sub: [
        { key: "momentum", ar: "الزخم (EGX30)", en: "Momentum", val: momScore },
        { key: "rsi", ar: "القوة النسبية (RSI)", en: "RSI Strength", val: rsiScore },
        { key: "breadth", ar: "اتساع السوق", en: "Breadth", val: breadthScore },
        { key: "hl", ar: "قمم / قيعان 52 أسبوع", en: "Highs / Lows", val: hlScore },
      ],
    };
  }

  // Real session turnover-based Money Flow estimation (in M EGP)
  function computeMoneyFlow(stocks) {
    const egp = (stocks || []).filter((s) => s && s.close > 0 && s.currency === "EGP");
    const sectorMap = {};
    const inflows = [];
    const outflows = [];
    let totalIn = 0, totalOut = 0, upCount = 0, downCount = 0;

    for (const s of egp) {
      const chg = Number(s.change || 0);
      const valM = Number(s.valueTraded && s.valueTraded > 0 ? s.valueTraded : (s.avgVal30 || 0)) / 1e6;
      const sk = getNormalizedSectorKey(s);
      if (!sectorMap[sk]) {
        sectorMap[sk] = { key: sk, inflowM: 0, outflowM: 0, netM: 0, chgSum: 0, count: 0, topStock: null };
      }
      const sec = sectorMap[sk];
      sec.count++;
      sec.chgSum += chg;
      if (chg >= 0) {
        upCount += chg > 0 ? 1 : 0;
        const f = valM * (chg > 0 ? 1 : 0.2);
        sec.inflowM += f;
        totalIn += f;
        if (chg > 0) inflows.push({ ...s, sectorKey: sk, flowM: f });
      } else {
        downCount++;
        sec.outflowM += valM;
        totalOut += valM;
        outflows.push({ ...s, sectorKey: sk, flowM: valM });
      }
      if (!sec.topStock || valM > sec.topStock.valM) {
        sec.topStock = { ...s, sectorKey: sk, valM, netM: chg >= 0 ? valM : -valM };
      }
    }

    const sectors = Object.values(sectorMap)
      .map((x) => ({
        ...x,
        avgChg: x.count > 0 ? x.chgSum / x.count : 0,
        netM: x.inflowM - x.outflowM,
        totalM: x.inflowM + x.outflowM,
      }))
      .sort((a, b) => b.totalM - a.totalM);

    inflows.sort((a, b) => b.flowM - a.flowM);
    outflows.sort((a, b) => b.flowM - a.flowM);

    return {
      sectors,
      inflows: inflows.slice(0, 8),
      outflows: outflows.slice(0, 8),
      totalInM: totalIn,
      totalOutM: totalOut,
      netM: totalIn - totalOut,
      upCount,
      downCount,
      totalStocks: egp.length,
    };
  }

  function computeSessionStats(stocks, benchmark) {
    const egp = (stocks || []).filter((s) => s && s.close > 0 && s.currency === "EGP");
    const liquid = egp.filter((s) => (s.avgVal30 || 0) >= 5e6);
    const pool = liquid.length >= 10 ? liquid : egp;
    const up = egp.filter((s) => (s.change || 0) > 0).length;
    const down = egp.filter((s) => (s.change || 0) < 0).length;
    const flat = egp.length - up - down;
    const bigMoves = egp.filter((s) => Math.abs(s.change || 0) >= 3).length;
    const avgMove = egp.length ? egp.reduce((a, s) => a + Math.abs(s.change || 0), 0) / egp.length : 0;
    const gainers = [...pool].sort((a, b) => (b.change || 0) - (a.change || 0)).slice(0, 5);
    const losers = [...pool].sort((a, b) => (a.change || 0) - (b.change || 0)).slice(0, 5);
    const topValue = [...egp].sort((a, b) => (b.valueTraded || b.avgVal30 || 0) - (a.valueTraded || a.avgVal30 || 0))[0] || null;
    const flow = computeMoneyFlow(egp);
    const sectorsByChg = [...flow.sectors].filter((x) => x.count >= 2).sort((a, b) => b.avgChg - a.avgChg);
    const mood = computeMarketMood(egp, benchmark);
    return {
      total: egp.length, up, down, flat, bigMoves, avgMove,
      gainers, losers, topValue,
      bestSector: sectorsByChg[0] || null,
      worstSector: sectorsByChg[sectorsByChg.length - 1] || null,
      shariahCount: egp.filter((s) => s.shariah).length,
      flow, mood,
    };
  }

  // Portfolio sector concentration & real 120-day pairwise correlation warnings
  function analyzePortfolioRisk(openItems, sectorKeyByTicker, highCorrPairs) {
    const warnings = [];
    const activeItems = (openItems || []).filter((x) => Math.max(0, (x.remainShares || 0) * (x.curPrice || 0)) > 0);
    const totalVal = activeItems.reduce((s, x) => s + Math.max(0, (x.remainShares || 0) * (x.curPrice || 0)), 0);
    if (totalVal <= 0) return warnings;

    const secVals = {};
    activeItems.forEach((x) => {
      const sk = (sectorKeyByTicker && sectorKeyByTicker[x.ticker]) || "services_retail";
      secVals[sk] = (secVals[sk] || 0) + Math.max(0, (x.remainShares || 0) * (x.curPrice || 0));
    });
    Object.entries(secVals).forEach(([sk, v]) => {
      const pct = (v / totalVal) * 100;
      if (pct >= 40 && activeItems.length > 1) {
        const lbl = (SECTOR_LABELS[sk] || { ar: sk, en: sk });
        warnings.push({ type: "sector", pct: Math.round(pct), sectorKey: sk, ar: `تركّز قطاعي مرتفع: ${lbl.ar} يمثل ${Math.round(pct)}% من المحفظة المفتوحة`, en: `High sector concentration: ${lbl.en} is ${Math.round(pct)}% of open portfolio` });
      }
    });

    if (highCorrPairs && typeof highCorrPairs === "object") {
      const tks = [...new Set(activeItems.map((x) => x.ticker))];
      for (let i = 0; i < tks.length; i++) {
        for (let j = i + 1; j < tks.length; j++) {
          const r = highCorrPairs[`${tks[i]}:${tks[j]}`] ?? highCorrPairs[`${tks[j]}:${tks[i]}`];
          if (r && r >= 0.60) {
            warnings.push({ type: "corr", pair: [tks[i], tks[j]], r, ar: `ارتباط سعري مرتفع: ${tks[i]} و ${tks[j]} يتحركان معاً (معامل ${r.toFixed(2)}) — تنويع أضعف`, en: `High correlation: ${tks[i]} & ${tks[j]} move together (r=${r.toFixed(2)})` });
          }
        }
      }
    }
    return warnings;
  }

  // Open Portfolio Risk: exact net loss (including buy + sell Thndr fees) if EVERY open Stop Loss hits
  function computeOpenPortfolioRisk(openItems, fees, capital, maxOpenRiskPct = 6) {
    const cap = Number(capital || 0);
    const maxPct = Number(maxOpenRiskPct ?? 6);
    const f = fees || DEFAULT_FEES;
    let totalRiskFromCost = 0;
    let totalRiskFromNow = 0;
    let totalLockedProfit = 0;
    let missingSlCount = 0;
    let breachedSlCount = 0;
    let totalMarketValue = 0;
    let unprotectedValue = 0;
    const perPosition = [];

    (openItems || []).forEach((it) => {
      const qty = Math.max(0, Number(it.remainShares || 0));
      if (qty <= 0) return;
      const curPx = Number(it.curPrice || it.avgEntry || 0);
      const curFee = calcThndrFee(qty * curPx, f).total;
      const mktVal = qty * curPx;
      totalMarketValue += mktVal;

      const sl = Number(it.sl || 0);
      if (!(sl > 0)) {
        missingSlCount++;
        unprotectedValue += mktVal;
        perPosition.push({
          id: it.id || null,
          ticker: it.ticker, remainShares: qty, sl: null, hasSl: false,
          riskFromCost: null, riskFromNow: null, lockedProfit: 0, breached: false,
          pctOfCapital: null,
        });
        return;
      }

      const slSellFee = calcThndrFee(qty * sl, f).total;
      const slNetProceeds = qty * sl - slSellFee;
      const costBasis = Number(it.remainCost ?? (qty * Number(it.avgEntry || 0) + calcThndrFee(qty * Number(it.avgEntry || 0), f).total));
      const curNetProceeds = mktVal - curFee;

      const breached = curPx > 0 && curPx <= sl;
      // When SL is already breached (curPx < sl), evaluate loss at Math.min(curPx, sl) so real losses are never understated
      const effExitPx = (curPx > 0 && curPx < sl) ? Math.min(curPx, sl) : sl;
      const effExitProceeds = effExitPx === sl ? slNetProceeds : (qty * effExitPx - calcThndrFee(qty * effExitPx, f).total);

      const netAtExitFromCost = effExitProceeds - costBasis; // <0 means net loss vs entry cost+fees
      const riskFromCost = netAtExitFromCost < 0 ? -netAtExitFromCost : 0;
      const lockedProfit = netAtExitFromCost > 0 ? netAtExitFromCost : 0;
      const riskFromNow = Math.max(0, curNetProceeds - slNetProceeds);

      totalRiskFromCost += riskFromCost;
      totalRiskFromNow += riskFromNow;
      totalLockedProfit += lockedProfit;
      if (breached) breachedSlCount++;

      perPosition.push({
        id: it.id || null,
        ticker: it.ticker, remainShares: qty, sl, hasSl: true,
        riskFromCost, riskFromNow, lockedProfit, breached,
        pctOfCapital: cap > 0 ? (riskFromCost / cap) * 100 : null,
      });
    });

    const riskFromCostPct = cap > 0 ? (totalRiskFromCost / cap) * 100 : null;
    const riskFromNowPct = cap > 0 ? (totalRiskFromNow / cap) * 100 : null;
    const unprotectedPct = cap > 0 ? (unprotectedValue / cap) * 100 : null;
    const hasUnmeasuredRisk = missingSlCount > 0;
    const maxRiskEgp = cap > 0 ? cap * (maxPct / 100) : 0;
    const overLimit = riskFromCostPct !== null && riskFromCostPct > maxPct;

    return {
      openCount: perPosition.length,
      totalMarketValue,
      totalRiskFromCost,
      totalRiskFromNow,
      totalLockedProfit,
      riskFromCostPct,
      riskFromNowPct,
      unprotectedValue,
      unprotectedPct,
      hasUnmeasuredRisk,
      maxOpenRiskPct: maxPct,
      maxRiskEgp,
      overLimit,
      missingSlCount,
      breachedSlCount,
      perPosition,
    };
  }

  // Personal Performance Analytics strictly from closed trades (returns null when unavailable — never fabricates!)
  function computeJournalAnalytics(enrichedItems) {
    const all = enrichedItems || [];
    const closed = all.filter((x) => x.status === "closed");
    const totalFeesPaid = all.reduce((a, x) => a + Number(x.totalFeesPaid || 0), 0);

    if (!closed.length) {
      return {
        closedCount: 0,
        winsCount: 0,
        lossesCount: 0,
        breakevenCount: 0,
        winRatePct: null,
        avgWinEgp: null,
        avgWinPct: null,
        avgLossEgp: null,
        avgLossPct: null,
        grossProfitEgp: 0,
        grossLossEgp: 0,
        profitFactor: null,
        profitFactorNoLosses: false,
        expectancyEgp: null,
        totalClosedNetEgp: 0,
        totalFeesPaid,
        avgR: null,
        rTrackedCount: 0,
        recurringMistakes: [],
      };
    }

    const wins = closed.filter((x) => Number(x.totalNet || 0) > 0);
    const losses = closed.filter((x) => Number(x.totalNet || 0) < 0);
    const breakeven = closed.length - wins.length - losses.length;
    const grossProfitEgp = wins.reduce((a, x) => a + Number(x.totalNet || 0), 0);
    const grossLossEgp = Math.abs(losses.reduce((a, x) => a + Number(x.totalNet || 0), 0));
    const totalClosedNetEgp = closed.reduce((a, x) => a + Number(x.totalNet || 0), 0);

    const avgWinEgp = wins.length ? grossProfitEgp / wins.length : null;
    const avgWinPct = wins.length ? wins.reduce((a, x) => a + Number(x.pnlPct || 0), 0) / wins.length : null;
    const avgLossEgp = losses.length ? -grossLossEgp / losses.length : null;
    const avgLossPct = losses.length ? losses.reduce((a, x) => a + Number(x.pnlPct || 0), 0) / losses.length : null;
    const profitFactor = grossLossEgp > 0 ? grossProfitEgp / grossLossEgp : null;
    const profitFactorNoLosses = grossLossEgp === 0 && grossProfitEgp > 0;

    const rVals = closed
      .filter((x) => x.rMultiple !== null && x.rMultiple !== undefined && Number.isFinite(Number(x.rMultiple)))
      .map((x) => Number(x.rMultiple));
    const rTrackedCount = rVals.length;
    const avgR = rTrackedCount > 0 ? rVals.reduce((a, b) => a + b, 0) / rTrackedCount : null;

    // Evidence-based recurring mistakes (derived strictly from recorded closed trades)
    const mistakes = [];
    const noSlTrades = closed.filter((x) => !(Number(x.sl || 0) > 0));
    if (noSlTrades.length) {
      mistakes.push({
        code: "no_sl", count: noSlTrades.length,
        ar: `إغلاق ${noSlTrades.length} صفقة بدون تحديد وقف خسارة مسبقاً (${noSlTrades.map((x) => x.ticker).slice(0, 4).join(", ")})`,
        en: `${noSlTrades.length} closed trade(s) had no stop loss defined`,
      });
    }
    const slippedPastSl = closed.filter((x) => {
      if (!(Number(x.sl || 0) > 0)) return false;
      const exitPx = x.avgSellPrice !== null && x.avgSellPrice !== undefined
        ? Number(x.avgSellPrice)
        : (x.lastSellPrice !== null && x.lastSellPrice !== undefined ? Number(x.lastSellPrice) : null);
      return exitPx !== null && exitPx < Number(x.sl) * 0.985;
    });
    if (slippedPastSl.length) {
      mistakes.push({
        code: "sl_slip", count: slippedPastSl.length,
        ar: `خروج أقل من الوقف المخطط بـ >1.5% في ${slippedPastSl.length} صفقة (${slippedPastSl.map((x) => x.ticker).slice(0, 4).join(", ")})`,
        en: `${slippedPastSl.length} trade(s) exited >1.5% below planned stop loss`,
      });
    }
    const earlyCut = wins.filter((x) => {
      if (!(Number(x.tp1 || 0) > Number(x.avgEntry || 0))) return false;
      const peakExit = x.maxSellPrice !== null && x.maxSellPrice !== undefined
        ? Number(x.maxSellPrice)
        : (x.lastSellPrice !== null && x.lastSellPrice !== undefined ? Number(x.lastSellPrice) : null);
      return peakExit !== null && peakExit < Number(x.avgEntry) + 0.5 * (Number(x.tp1) - Number(x.avgEntry));
    });
    if (earlyCut.length) {
      mistakes.push({
        code: "early_exit", count: earlyCut.length,
        ar: `جني ربح مبكر قبل نصف المسافة إلى TP1 في ${earlyCut.length} صفقة (${earlyCut.map((x) => x.ticker).slice(0, 4).join(", ")})`,
        en: `${earlyCut.length} winning trade(s) exited below 50% of distance to TP1`,
      });
    }
    if (avgLossPct !== null && avgWinPct !== null && Math.abs(avgLossPct) > avgWinPct) {
      mistakes.push({
        code: "bad_rr", count: losses.length,
        ar: `متوسط الخسارة (${avgLossPct.toFixed(1)}%) أكبر من متوسط الربح (+${avgWinPct.toFixed(1)}%)`,
        en: `Avg loss (${avgLossPct.toFixed(1)}%) exceeds avg win (+${avgWinPct.toFixed(1)}%)`,
      });
    }
    const lossByTk = {};
    losses.forEach((x) => { lossByTk[x.ticker] = (lossByTk[x.ticker] || 0) + 1; });
    Object.entries(lossByTk).filter(([, c]) => c >= 2).forEach(([tk, c]) => {
      mistakes.push({
        code: "repeat_loser", count: c,
        ar: `تكرار الخسارة على نفس السهم: ${tk} (${c} مرات)`,
        en: `Repeated losses on ${tk} (${c} times)`,
      });
    });

    return {
      closedCount: closed.length,
      winsCount: wins.length,
      lossesCount: losses.length,
      breakevenCount: breakeven,
      winRatePct: (wins.length / closed.length) * 100,
      avgWinEgp,
      avgWinPct,
      avgLossEgp,
      avgLossPct,
      grossProfitEgp,
      grossLossEgp,
      profitFactor,
      profitFactorNoLosses,
      expectancyEgp: totalClosedNetEgp / closed.length,
      totalClosedNetEgp,
      totalFeesPaid,
      avgR,
      rTrackedCount,
      recurringMistakes: mistakes,
    };
  }

  // Item 5: Fair cashflow-matched comparison vs EGX30 Proxy & T-Bills (Modified Dietz + Equivalent Balance)
  function _lookupBenchVal(points, targetIso) {
    if (!Array.isArray(points) || !points.length || !targetIso) return null;
    if (targetIso < points[0].date) return null; // Never extrapolate before real history!
    let best = points[0];
    for (let i = 0; i < points.length; i++) {
      if (points[i].date <= targetIso) best = points[i];
      else break;
    }
    return best ? Number(best.value) : null;
  }

  function computeBenchmarkComparison({ currentPortfolioValue, cashflows, benchPoints, tbillAnnualPct = DEFAULT_TBILL_PCT, todayIso }) {
    const tbillGrossPct = Math.max(0, Number(tbillAnnualPct || 0));
    const tbillNetAnnualPct = Number((tbillGrossPct * 0.80).toFixed(4));
    const netTbillRate = tbillGrossPct * 0.80 / 100;

    const rawCfs = (Array.isArray(cashflows) ? cashflows : [])
      .filter((c) => c && c.date && Number(c.amount) > 0 && (c.type === "deposit" || c.type === "withdrawal"))
      .map((c) => ({
        ...c,
        date: String(c.date).slice(0, 10),
        amount: Number(c.amount),
        signed: c.type === "deposit" ? Number(c.amount) : -Number(c.amount),
      }))
      .sort((a, b) => a.date.localeCompare(b.date) || (a.type === b.type ? 0 : (a.type === "deposit" ? -1 : 1)));

    const endDate = todayIso ? String(todayIso).slice(0, 10) : (rawCfs.length ? rawCfs[rawCfs.length - 1].date : null);
    // Filter out future-dated cashflows strictly after endDate
    const cfs = endDate ? rawCfs.filter((c) => c.date <= endDate) : rawCfs;

    if (!cfs.length || currentPortfolioValue === null || currentPortfolioValue === undefined || !Number.isFinite(Number(currentPortfolioValue))) {
      return {
        hasData: false,
        startDate: null,
        endDate: endDate || null,
        daysSpan: 0,
        totalDeposited: 0,
        totalWithdrawn: 0,
        netContributed: 0,
        currentValue: Number(currentPortfolioValue || 0),
        myNetGainEgp: null,
        myReturnPct: null,
        egx30EquivValue: null,
        egx30ReturnPct: null,
        egx30Available: false,
        egx30UnavailableReason: null,
        tbillNetAnnualPct,
        tbillEquivValue: null,
        tbillReturnPct: null,
        alphaVsEgx30Pct: null,
        alphaVsTbillPct: null,
      };
    }

    const startDate = cfs[0].date;
    const t0 = Date.parse(`${startDate}T00:00:00Z`);
    const tEnd = Math.max(t0, Date.parse(`${endDate}T00:00:00Z`));
    const elapsedDays = Math.max(0, (tEnd - t0) / 86400000);
    const daysSpan = Math.max(1, Math.round(elapsedDays));

    let totalDeposited = 0;
    let totalWithdrawn = 0;
    let weightedCapital = 0;
    let tbillEquiv = 0;
    let tbillClamped = false;
    let prevTbTime = t0;

    const benchEnd = _lookupBenchVal(benchPoints, endDate);
    let egx30Available = benchEnd !== null && benchEnd > 0;
    let egx30UnavailableReason = egx30Available ? null : "no_bench_data";
    let egx30Equiv = 0;
    let egx30Clamped = false;
    let prevBenchVal = null;
    let benchStart = null;

    for (const cf of cfs) {
      if (cf.type === "deposit") totalDeposited += cf.amount;
      else totalWithdrawn += cf.amount;

      const ti = Math.min(tEnd, Math.max(t0, Date.parse(`${cf.date}T00:00:00Z`)));
      const dRem = Math.max(0, (tEnd - ti) / 86400000);
      const weight = cf.date === startDate ? 1 : (dRem / daysSpan);
      weightedCapital += cf.signed * weight;

      // Chronological after-tax T-bill simulation (Egypt 20% withholding tax), clamping withdrawals at >= 0
      const dtDays = Math.max(0, (ti - prevTbTime) / 86400000);
      if (tbillEquiv > 0 && dtDays > 0) {
        tbillEquiv *= Math.pow(1 + netTbillRate, dtDays / 365);
      }
      if (cf.type === "deposit") {
        tbillEquiv += cf.amount;
      } else if (cf.amount > tbillEquiv) {
        tbillClamped = true;
        tbillEquiv = 0;
      } else {
        tbillEquiv -= cf.amount;
      }
      prevTbTime = ti;

      if (egx30Available) {
        const bv = _lookupBenchVal(benchPoints, cf.date);
        if (bv === null || !(bv > 0)) {
          egx30Available = false;
          egx30UnavailableReason = "date_before_history";
        } else {
          if (benchStart === null) benchStart = bv;
          if (prevBenchVal !== null && egx30Equiv > 0) {
            egx30Equiv *= (bv / prevBenchVal);
          }
          if (cf.type === "deposit") {
            egx30Equiv += cf.amount;
          } else if (cf.amount > egx30Equiv) {
            egx30Clamped = true;
            egx30Equiv = 0;
          } else {
            egx30Equiv -= cf.amount;
          }
          prevBenchVal = bv;
        }
      }
    }

    // Compound remaining balances from the last cashflow date to endDate
    const tailDays = Math.max(0, (tEnd - prevTbTime) / 86400000);
    if (tbillEquiv > 0 && tailDays > 0) {
      tbillEquiv *= Math.pow(1 + netTbillRate, tailDays / 365);
    }
    if (egx30Available && prevBenchVal !== null && egx30Equiv > 0) {
      egx30Equiv *= (benchEnd / prevBenchVal);
    }
    tbillEquiv = Math.max(0, tbillEquiv);
    egx30Equiv = Math.max(0, egx30Equiv);

    const netContributed = totalDeposited - totalWithdrawn;
    const curVal = Number(currentPortfolioValue);
    const myNetGainEgp = curVal - netContributed;
    const denom = weightedCapital > 0 ? weightedCapital : (totalDeposited > 0 ? totalDeposited : 0);

    const myReturnPct = denom > 0 ? (myNetGainEgp / denom) * 100 : null;
    const tbillReturnPct = (!tbillClamped && weightedCapital > 0)
      ? ((tbillEquiv - netContributed) / weightedCapital) * 100
      : (Math.pow(1 + netTbillRate, elapsedDays / 365) - 1) * 100;
    const egx30ReturnPct = egx30Available
      ? ((!egx30Clamped && weightedCapital > 0)
          ? ((egx30Equiv - netContributed) / weightedCapital) * 100
          : (benchStart > 0 ? ((benchEnd / benchStart) - 1) * 100 : null))
      : null;

    return {
      hasData: true,
      startDate,
      endDate,
      daysSpan,
      totalDeposited,
      totalWithdrawn,
      netContributed,
      currentValue: curVal,
      myNetGainEgp,
      myReturnPct,
      egx30EquivValue: egx30Available ? egx30Equiv : null,
      egx30ReturnPct,
      egx30Available,
      egx30UnavailableReason,
      tbillNetAnnualPct,
      tbillEquivValue: tbillEquiv,
      tbillReturnPct,
      alphaVsEgx30Pct: (myReturnPct !== null && egx30ReturnPct !== null) ? (myReturnPct - egx30ReturnPct) : null,
      alphaVsTbillPct: (myReturnPct !== null && tbillReturnPct !== null) ? (myReturnPct - tbillReturnPct) : null,
    };
  }

  // Item 6: Custom user-defined alert evaluator (price, N-day breakout, unusual volume)
  // Fix #5: Include ALL N completed sessions strictly prior to refDateIso (never drop yesterday's completed bar!)
  function computeCompletedBreakoutHigh(bars, lookback, refDateIso) {
    const n = Math.max(5, Math.min(120, Math.round(Number(lookback) || 20)));
    const clean = (Array.isArray(bars) ? bars : [])
      .filter((b) => Array.isArray(b) && typeof b[0] === "string" && Number(b[2]) > 0)
      .sort((a, b) => a[0].localeCompare(b[0]));
    const completed = refDateIso ? clean.filter((b) => b[0] < refDateIso) : clean;
    if (completed.length < n) {
      return { available: false, high: null, sessionsUsed: completed.length, required: n, lastCompletedDate: completed.length ? completed[completed.length - 1][0] : null };
    }
    const win = completed.slice(-n);
    const high = Math.max(...win.map((b) => Number(b[2])));
    return { available: true, high, sessionsUsed: win.length, required: n, lastCompletedDate: win[win.length - 1][0] };
  }

  function evaluateCustomAlert(alert, stock, bars, refDateIso) {
    if (!alert || !stock || !(stock.close > 0)) {
      return { triggered: false, available: false, currentValue: null, targetValue: null, detailAr: "بيانات السهم غير متاحة", detailEn: "Stock data unavailable" };
    }
    const px = Number(stock.close);
    const thr = Number(alert.threshold);
    if (alert.type === "price_above") {
      const ok = Number.isFinite(thr) && thr > 0;
      const trig = ok && px >= thr;
      return { triggered: trig, available: ok, currentValue: px, targetValue: ok ? thr : null, detailAr: ok ? `السعر ${px.toFixed(2)} ${trig ? "≥" : "<"} ${thr.toFixed(2)}` : "حد غير صالح", detailEn: ok ? `Price ${px.toFixed(2)} ${trig ? ">=" : "<"} ${thr.toFixed(2)}` : "Invalid target" };
    }
    if (alert.type === "price_below") {
      const ok = Number.isFinite(thr) && thr > 0;
      const trig = ok && px <= thr;
      return { triggered: trig, available: ok, currentValue: px, targetValue: ok ? thr : null, detailAr: ok ? `السعر ${px.toFixed(2)} ${trig ? "≤" : ">"} ${thr.toFixed(2)}` : "حد غير صالح", detailEn: ok ? `Price ${px.toFixed(2)} ${trig ? "<=" : ">"} ${thr.toFixed(2)}` : "Invalid target" };
    }
    if (alert.type === "breakout") {
      const brk = computeCompletedBreakoutHigh(bars, thr || 20, refDateIso || null);
      if (brk.available) {
        const trig = px >= brk.high;
        return {
          triggered: trig,
          available: true,
          currentValue: px,
          targetValue: brk.high,
          lastCompletedDate: brk.lastCompletedDate,
          detailAr: `السعر ${px.toFixed(2)} مقابل قمة ${brk.sessionsUsed} جلسة مكتملة (${brk.high.toFixed(2)} حتى ${brk.lastCompletedDate})`,
          detailEn: `Price ${px.toFixed(2)} vs ${brk.sessionsUsed} completed sessions high (${brk.high.toFixed(2)} thru ${brk.lastCompletedDate})`,
        };
      }
      return {
        triggered: false,
        available: false,
        currentValue: px,
        targetValue: null,
        detailAr: `تاريخ غير كافٍ (${brk.sessionsUsed}/${brk.required} جلسة مكتملة)`,
        detailEn: `Insufficient history (${brk.sessionsUsed}/${brk.required} completed sessions)`,
      };
    }
    if (alert.type === "volume_spike") {
      const mult = Number.isFinite(thr) && thr > 0 ? thr : 2.0;
      const rv = stock.relVol !== null && stock.relVol !== undefined && Number.isFinite(Number(stock.relVol)) ? Number(stock.relVol) : null;
      if (rv === null) {
        return { triggered: false, available: false, currentValue: null, targetValue: mult, detailAr: "الحجم النسبي غير متاح", detailEn: "RelVol unavailable" };
      }
      const trig = rv >= mult;
      return { triggered: trig, available: true, currentValue: rv, targetValue: mult, detailAr: `حجم نسبي ${rv.toFixed(2)}x ${trig ? "≥" : "<"} ${mult.toFixed(1)}x`, detailEn: `RelVol ${rv.toFixed(2)}x ${trig ? ">=" : "<"} ${mult.toFixed(1)}x` };
    }
    return { triggered: false, available: false, currentValue: null, targetValue: null, detailAr: "نوع تنبيه غير معروف", detailEn: "Unknown alert type" };
  }

  // Items 8 & 9: Upcoming events (earnings/corp actions/dividends) & Morning Summary for MY open trades
  function getPortfolioEventsAndMorningSummary({ openItems, allMap, newsItems, todayIso, daysAhead = 30 }) {
    const items = Array.isArray(openItems) ? openItems : [];
    const map = allMap || {};
    const news = Array.isArray(newsItems) ? newsItems : [];
    const tMs = todayIso ? Date.parse(`${todayIso}T00:00:00Z`) : Date.now();
    const events = [];
    const missingDates = [];

    const proximity = items.map((j) => {
      const s = map[j.ticker] || null;
      const cur = Number(j.curPrice || s?.close || 0);
      const sl = Number(j.sl || 0) > 0 ? Number(j.sl) : null;
      const distToSlPct = (sl && cur > 0) ? ((cur - sl) / cur) * 100 : null;
      const breached = sl !== null && cur > 0 && cur <= sl;

      if (s) {
        if (s.corpActionFlag) {
          events.push({
            ticker: j.ticker, kind: "corp_action", severity: "high", date: todayIso,
            ar: `إجراء رأسمالي/قفزة سعرية مرصودة على ${j.ticker} (مراجعة يدوية قبل أي قرار)`,
            en: `Corporate action / price cliff flagged on ${j.ticker}`,
          });
        }
        if (s.earningsNextDate && /^\d{4}-\d{2}-\d{2}$/.test(s.earningsNextDate)) {
          const eMs = Date.parse(`${s.earningsNextDate}T00:00:00Z`);
          const diffDays = Math.round((eMs - tMs) / 86400000);
          if (diffDays >= -1 && diffDays <= daysAhead) {
            events.push({
              ticker: j.ticker, kind: "earnings", severity: diffDays <= 7 ? "high" : "med", date: s.earningsNextDate, daysUntil: diffDays,
              ar: `موعد نتائج أعمال تقديري لـ ${j.ticker}: ${s.earningsNextDate} (${diffDays <= 0 ? "اليوم/قريباً" : `بعد ${diffDays} يوم`})`,
              en: `Estimated earnings for ${j.ticker}: ${s.earningsNextDate} (${diffDays}d)`,
            });
          }
        } else {
          missingDates.push(j.ticker);
        }
        if (s.divYield && Number(s.divYield) >= 5) {
          events.push({
            ticker: j.ticker, kind: "dividend", severity: "low", date: null,
            ar: `${j.ticker} عائد توزيعاته ${Number(s.divYield).toFixed(1)}% (تاريخ الاستحقاق الدقيق غير متاح في المصدر — راجع مباشر/البورصة)`,
            en: `${j.ticker} div yield ${Number(s.divYield).toFixed(1)}% (exact ex-date unavailable in feed)`,
          });
        }
      } else {
        missingDates.push(j.ticker);
      }

      const tickerUp = String(j.ticker || "").toUpperCase();
      const escapedTicker = tickerUp.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const tickerRe = escapedTicker ? new RegExp(`\\b${escapedTicker}\\b`, "i") : null;
      const GENERIC_AR_NAMES = new Set(["مصر", "بنك", "البنك", "القاهره", "المصريه", "مجموعه", "شركه", "الشركه", "العربيه", "الدوليه"]);
      const fullNameArNorm = s?.nameAr ? normAr(s.nameAr) : "";
      const canMatchFullNameAr = fullNameArNorm.length >= 6 && !GENERIC_AR_NAMES.has(fullNameArNorm);

      const matchedNews = news.filter((n) => {
        const tks = Array.isArray(n.tickers) ? n.tickers.map((x) => String(x).toUpperCase()) : [];
        if (tickerUp && tks.includes(tickerUp)) return true;
        const title = String(n.title || "");
        if (tickerRe && tickerRe.test(title)) return true;
        if (canMatchFullNameAr && normAr(title).includes(fullNameArNorm)) return true;
        return false;
      }).slice(0, 3);

      return {
        ticker: j.ticker,
        mode: j.mode,
        remainShares: j.remainShares,
        curPrice: cur,
        sl,
        tp1: Number(j.tp1 || 0) > 0 ? Number(j.tp1) : null,
        distToSlPct,
        breached,
        totalNet: j.totalNet,
        pnlPct: j.pnlPct,
        newsCount: matchedNews.length,
        news: matchedNews,
      };
    });

    proximity.sort((a, b) => {
      if (a.breached !== b.breached) return a.breached ? -1 : 1;
      if (a.distToSlPct === null && b.distToSlPct === null) return 0;
      if (a.distToSlPct === null) return 1;
      if (b.distToSlPct === null) return -1;
      return a.distToSlPct - b.distToSlPct;
    });

    events.sort((a, b) => {
      const ord = { high: 0, med: 1, low: 2 };
      return (ord[a.severity] ?? 3) - (ord[b.severity] ?? 3);
    });

    const relatedNews = [];
    const seen = new Set();
    proximity.forEach((p) => {
      p.news.forEach((n) => {
        const key = n.link || n.title;
        if (!seen.has(key)) {
          seen.add(key);
          relatedNews.push({ ticker: p.ticker, ...n });
        }
      });
    });

    return {
      openCount: items.length,
      closestToSl: proximity,
      events,
      missingEarningsDateTickers: [...new Set(missingDates)],
      relatedNews: relatedNews.slice(0, 8),
    };
  }

  function _maxIntShares(hiBound, limit, fn) {
    if (!Number.isFinite(limit) || limit <= 0 || !Number.isFinite(hiBound) || hiBound <= 0) return 0;
    let lo = 0;
    let hi = Math.floor(hiBound);
    while (lo < hi) {
      const mid = lo + Math.floor((hi - lo + 1) / 2);
      if (fn(mid) <= limit) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  // Phase B: Fee-aware position sizing with remaining open-risk cap, available cash cap, liquidity check, and EGX ±10%/±20% limits
  function calcPositionSize({
    capital,
    riskPct = 1.5,
    maxPosPct = 25,
    entryPrice,
    stopLoss,
    fees = DEFAULT_FEES,
    remainingRiskEgp = null,
    availableCash = null,
    avgVal30 = null,
  } = {}) {
    const cap = Number(capital);
    const rPct = Number(riskPct);
    const mPosPct = (maxPosPct === null || maxPosPct === undefined) ? 25 : Number(maxPosPct);
    const entry = Number(entryPrice);
    const sl = Number(stopLoss);

    if (!Number.isFinite(entry) || entry <= 0 || !Number.isFinite(sl) || sl <= 0) {
      return {
        valid: false,
        reasonAr: "سعر الدخول ووقف الخسارة يجب أن يكونا أكبر من صفر",
        reasonEn: "Entry price and stop loss must be greater than zero",
        shares: 0,
      };
    }
    if (sl >= entry) {
      return {
        valid: false,
        reasonAr: "وقف الخسارة يجب أن يكون أقل من سعر الدخول",
        reasonEn: "Stop loss must be below entry price",
        shares: 0,
      };
    }
    if (!Number.isFinite(cap) || cap <= 0 || !Number.isFinite(rPct) || rPct <= 0) {
      return {
        valid: false,
        reasonAr: "رأس المال ونسبة المخاطرة يجب أن يكونا أكبر من صفر",
        reasonEn: "Capital and risk % must be greater than zero",
        shares: 0,
      };
    }

    const f = fees || DEFAULT_FEES;
    const riskPerShare = entry - sl;
    const riskBudget = cap * (rPct / 100);
    const hasRemRisk = remainingRiskEgp !== null && remainingRiskEgp !== undefined && remainingRiskEgp !== "" && Number.isFinite(Number(remainingRiskEgp));
    const remRiskClamped = hasRemRisk ? Math.max(0, Number(remainingRiskEgp)) : null;
    const exceedsRemainingRisk = hasRemRisk && riskBudget > remRiskClamped;
    const effectiveRiskBudget = hasRemRisk ? Math.min(riskBudget, remRiskClamped) : riskBudget;

    const maxPosValue = Number.isFinite(mPosPct) && mPosPct > 0 ? cap * (mPosPct / 100) : 0;
    const hasCash = availableCash !== null && availableCash !== undefined && availableCash !== "" && Number.isFinite(Number(availableCash));
    const cashLimit = hasCash ? Math.max(0, Number(availableCash)) : null;

    const costAt = (n) => (n <= 0 ? 0 : n * entry + calcThndrFee(n * entry, f).total);
    const lossAt = (n) => (n <= 0 ? 0 : n * riskPerShare + calcThndrFee(n * entry, f).total + calcThndrFee(n * sl, f).total);

    const qByBaseRisk = _maxIntShares(Math.floor(riskBudget / riskPerShare), riskBudget, lossAt);
    const qByRemRisk = hasRemRisk ? _maxIntShares(Math.floor(remRiskClamped / riskPerShare), remRiskClamped, lossAt) : Infinity;
    const qByRisk = _maxIntShares(Math.floor(effectiveRiskBudget / riskPerShare), effectiveRiskBudget, lossAt);
    const qByMaxPos = _maxIntShares(Math.floor(maxPosValue / entry), maxPosValue, costAt);
    const qByCash = hasCash ? _maxIntShares(Math.floor(cashLimit / entry), cashLimit, costAt) : Infinity;

    const qBeforeCash = Math.min(qByRisk, qByMaxPos);
    const shares = Math.max(0, Math.min(qBeforeCash, qByCash));
    const exceedsCash = hasCash && qByCash < qBeforeCash;

    let cappedBy = "risk";
    if (hasCash && qByCash < qBeforeCash) {
      cappedBy = "cash";
    } else if (hasRemRisk && qByRemRisk < qByBaseRisk && qByRemRisk <= qByMaxPos) {
      cappedBy = "remainingRisk";
    } else if (qByMaxPos < qByRisk) {
      cappedBy = "maxPos";
    } else if (hasCash && qByCash === 0 && shares === 0 && cashLimit === 0 && !exceedsRemainingRisk) {
      cappedBy = "cash";
    }

    const grossCost = shares * entry;
    const buyFee = shares > 0 ? calcThndrFee(grossCost, f).total : 0;
    const totalCost = grossCost + buyFee;
    const sellFeeAtSl = shares > 0 ? calcThndrFee(shares * sl, f).total : 0;
    const totalRiskEgp = shares > 0 ? (shares * riskPerShare + buyFee + sellFeeAtSl) : 0;
    const riskOfCapitalPct = (totalRiskEgp / cap) * 100;
    const posOfCapitalPct = (totalCost / cap) * 100;
    const liq = Number(avgVal30 || 0);
    const exceedsLiq5Pct = Number.isFinite(liq) && liq > 0 && grossCost > liq * 0.05;

    return {
      valid: true,
      shares,
      grossCost,
      buyFee,
      totalCost,
      sellFeeAtSl,
      riskPerShare,
      totalRiskEgp,
      riskOfCapitalPct,
      posOfCapitalPct,
      cappedBy,
      exceedsRemainingRisk,
      exceedsCash,
      exceedsLiq5Pct,
      limitUp10: entry * 1.10,
      limitDown10: entry * 0.90,
      limitUp20: entry * 1.20,
      limitDown20: entry * 0.80,
    };
  }

  // Phase B: Unified Cash Ledger & T+2 Buying Power (never invents cash when zero deposits are logged!)
  function computeCashLedger({ enrichedItems, cashflows, todayIso } = {}) {
    const items = Array.isArray(enrichedItems) ? enrichedItems : [];
    const refDate = todayIso ? String(todayIso).slice(0, 10) : null;
    const openMarketValue = items.reduce(
      (sum, x) => sum + Math.max(0, Number(x && x.remainShares || 0)) * Math.max(0, Number(x && x.curPrice || 0)),
      0
    );

    const validCfs = (Array.isArray(cashflows) ? cashflows : [])
      .filter((cf) => {
        if (!cf || !cf.date) return false;
        const amt = Number(cf.amount);
        if (!Number.isFinite(amt) || amt <= 0) return false;
        if (cf.type !== "deposit" && cf.type !== "withdrawal") return false;
        const d = String(cf.date).slice(0, 10);
        if (refDate && d > refDate) return false;
        return true;
      })
      .map((cf) => ({ ...cf, date: String(cf.date).slice(0, 10), amount: Number(cf.amount) }));

    if (!validCfs.length) {
      return {
        hasCashflows: false,
        totalDeposited: 0,
        totalWithdrawn: 0,
        netContributed: 0,
        totalBuyOutflow: 0,
        settledSellInflow: 0,
        unsettledSellInflow: 0,
        nextSettleDate: null,
        totalDividends: 0,
        settledCash: null,
        totalCash: null,
        openMarketValue,
        totalEquity: null,
      };
    }

    let totalDeposited = 0;
    let totalWithdrawn = 0;
    validCfs.forEach((cf) => {
      if (cf.type === "deposit") totalDeposited += cf.amount;
      else totalWithdrawn += cf.amount;
    });
    const netContributed = totalDeposited - totalWithdrawn;

    let totalBuyOutflow = 0;
    let settledSellInflow = 0;
    let unsettledSellInflow = 0;
    let nextSettleDate = null;
    let totalDividends = 0;

    items.forEach((x) => {
      if (!x) return;
      if (Array.isArray(x.lotDetails)) {
        x.lotDetails.forEach((l) => {
          totalBuyOutflow += Number(l.gross || 0) + Number(l.fee || 0);
        });
      } else {
        totalBuyOutflow += Number(x.totalBuyOutflow ?? x.totalInvested ?? 0);
      }

      if (Array.isArray(x.sellDetails)) {
        x.sellDetails.forEach((sd) => {
          const np = Number(sd.netProceeds || 0);
          if (sd.settled === true) {
            settledSellInflow += np;
          } else {
            unsettledSellInflow += np;
            if (sd.settleDate && (!nextSettleDate || sd.settleDate < nextSettleDate)) {
              nextSettleDate = sd.settleDate;
            }
          }
        });
      } else {
        settledSellInflow += Number(x.settledSellInflow ?? x.settledProceeds ?? 0);
        const uns = Number(x.unsettledProceeds || 0);
        unsettledSellInflow += uns;
        if (uns > 0 && x.nextSettleDate && (!nextSettleDate || x.nextSettleDate < nextSettleDate)) {
          nextSettleDate = x.nextSettleDate;
        }
      }

      totalDividends += Number(x.dividends || 0);
    });

    const settledCash = netContributed - totalBuyOutflow + settledSellInflow + totalDividends;
    const totalCash = settledCash + unsettledSellInflow;
    const totalEquity = totalCash + openMarketValue;

    return {
      hasCashflows: true,
      totalDeposited,
      totalWithdrawn,
      netContributed,
      totalBuyOutflow,
      settledSellInflow,
      unsettledSellInflow,
      nextSettleDate,
      totalDividends,
      settledCash,
      totalCash,
      openMarketValue,
      totalEquity,
    };
  }

  function _normalizeDigits(str) {
    return String(str)
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
      .replace(/٬/g, ",")
      .replace(/٫/g, ".");
  }

  const ORDER_PARSE_STOPWORDS = new Set([
    "BUY", "SELL", "SOLD", "BOUGHT", "EGP", "USD", "EGX", "QTY", "AVG", "SHS",
    "PER", "FOR", "THE", "AND", "FEE", "FEES", "ORDER", "LIMIT", "PRICE",
    "SHARE", "SHARES", "TOTAL", "FILL", "FILLED", "EXEC", "DONE", "THNDR",
    "MARKET", "FROM", "WITH", "AT",
  ]);

  // Phase B: Arabic/English Thndr-style order fill parser
  function parseThndrOrderText(rawText, knownTickers = []) {
    if (typeof rawText !== "string" || !rawText.trim()) return { ok: false };
    const text = _normalizeDigits(rawText.trim());

    // Side detection (Arabic & English)
    const sellMatch = /(?:بيع|بعت|مبيعات|مبيع|تخارج)|\b(?:sell|sold|short|exit)\b/i.exec(text);
    const buyMatch = /(?:شراء|اشتريت|شرا|مشتريات)|\b(?:buy|bought|long)\b/i.exec(text);
    let side = "buy";
    if (sellMatch && !buyMatch) side = "sell";
    else if (sellMatch && buyMatch) side = sellMatch.index < buyMatch.index ? "sell" : "buy";

    // Ticker matching: knownTickers (case-insensitive) first, then valid 3-5 uppercase letters
    const knownSet = new Set(
      (Array.isArray(knownTickers) ? knownTickers : [])
        .filter((t) => typeof t === "string" && t.trim())
        .map((t) => t.trim().toUpperCase())
    );

    const latinTokens = [];
    const tokRe = /(?<![A-Za-z0-9])[A-Za-z][A-Za-z0-9]{1,7}(?![A-Za-z0-9])/g;
    let tm;
    while ((tm = tokRe.exec(text)) !== null) {
      latinTokens.push({ raw: tm[0], up: tm[0].toUpperCase(), index: tm.index, end: tm.index + tm[0].length });
    }

    let matchedTok = null;
    if (knownSet.size > 0) {
      matchedTok = latinTokens.find((t) => knownSet.has(t.up)) || null;
    }
    if (!matchedTok) {
      matchedTok = latinTokens.find((t) => /^[A-Z]{3,5}$/.test(t.raw) && !ORDER_PARSE_STOPWORDS.has(t.raw)) || null;
    }
    if (!matchedTok) return { ok: false };
    const ticker = matchedTok.up;

    // Blank out the matched ticker span and any date/time tokens before extracting numbers
    let numText = text.slice(0, matchedTok.index) + " ".repeat(matchedTok.raw.length) + text.slice(matchedTok.end);
    numText = numText
      .replace(/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b/g, (s) => " ".repeat(s.length))
      .replace(/\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b/g, (s) => " ".repeat(s.length))
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, (s) => " ".repeat(s.length));

    const nums = [];
    const numRe = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g;
    let nm;
    while ((nm = numRe.exec(numText)) !== null) {
      const val = Number(nm[0].replace(/,/g, ""));
      if (Number.isFinite(val) && val > 0) {
        nums.push({ raw: nm[0], val, index: nm.index, end: nm.index + nm[0].length });
      }
    }
    if (nums.length < 2) return { ok: false };

    const pricePrefixRe = /(?:@|(?:^|[\s:;,()\-])(?:بسعر|سعر|على|علي|at|price|px|avg))\s*[:=]?\s*$/i;
    const sharesPrefixRe = /(?:^|[\s:;,()\-])(?:عدد|كمية|كميه|qty|quantity|shares?)\s*[:=]?\s*$/i;
    const sharesSuffixRe = /^\s*(?:سهم|أسهم|اسهم|سهما|shares?|shs?)(?=$|[\s:;,()\-])/i;

    let priceIdx = null;
    let sharesIdx = null;
    nums.forEach((n, idx) => {
      const before = numText.slice(0, n.index);
      const after = numText.slice(n.end);
      if (priceIdx === null && pricePrefixRe.test(before)) {
        priceIdx = idx;
      }
      if (sharesIdx === null && (sharesPrefixRe.test(before) || sharesSuffixRe.test(after))) {
        if (idx !== priceIdx) sharesIdx = idx;
      }
    });

    if (priceIdx !== null && sharesIdx === null) {
      const intCand = nums.findIndex((n, i) => i !== priceIdx && Number.isInteger(n.val));
      sharesIdx = intCand >= 0 ? intCand : nums.findIndex((_, i) => i !== priceIdx);
    } else if (sharesIdx !== null && priceIdx === null) {
      priceIdx = nums.findIndex((_, i) => i !== sharesIdx);
    } else if (sharesIdx === null && priceIdx === null) {
      if (!Number.isInteger(nums[0].val) && Number.isInteger(nums[1].val)) {
        sharesIdx = 1;
        priceIdx = 0;
      } else {
        sharesIdx = 0;
        priceIdx = 1;
      }
    }

    if (sharesIdx === null || sharesIdx < 0 || priceIdx === null || priceIdx < 0 || sharesIdx === priceIdx) {
      return { ok: false };
    }

    const shares = nums[sharesIdx].val;
    const price = nums[priceIdx].val;
    if (!Number.isFinite(shares) || shares <= 0 || !Number.isInteger(shares)) return { ok: false };
    if (!Number.isFinite(price) || price <= 0) return { ok: false };

    return { ok: true, ticker, shares, price, side };
  }

  // Trend Following Engine: pure EMA, Wilder ATR(14), and strict 7-rule breakout filter (>= 300 daily bars)
  function calcEMAArray(values, period) {
    if (!Array.isArray(values) || values.length === 0) return [];
    const p = Math.floor(Number(period));
    const out = new Array(values.length).fill(null);
    if (!Number.isFinite(p) || p <= 0 || values.length < p) return out;

    let sum = 0;
    for (let i = 0; i < p; i++) {
      const v = Number(values[i]);
      if (!Number.isFinite(v)) return out;
      sum += v;
    }
    let prev = sum / p;
    out[p - 1] = prev;
    const k = 2 / (p + 1);
    for (let i = p; i < values.length; i++) {
      const v = Number(values[i]);
      if (!Number.isFinite(v)) {
        out[i] = null;
        continue;
      }
      prev = v * k + prev * (1 - k);
      out[i] = prev;
    }
    return out;
  }

  function calcATR14Array(bars) {
    if (!Array.isArray(bars) || bars.length === 0) return [];
    const out = new Array(bars.length).fill(null);
    const trs = new Array(bars.length).fill(null);

    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      if (!Array.isArray(b) || b.length < 5) continue;
      const h = Number(b[2]);
      const l = Number(b[3]);
      const c = Number(b[4]);
      if (!Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) continue;
      if (i === 0) {
        trs[i] = h - l;
      } else {
        const prevBar = bars[i - 1];
        const prevC = Array.isArray(prevBar) ? Number(prevBar[4]) : NaN;
        trs[i] = Number.isFinite(prevC)
          ? Math.max(h - l, Math.abs(h - prevC), Math.abs(l - prevC))
          : (h - l);
      }
    }

    if (bars.length < 14) return out;
    let sum = 0;
    for (let i = 0; i < 14; i++) {
      if (trs[i] === null || !Number.isFinite(trs[i])) return out;
      sum += trs[i];
    }
    let prev = sum / 14;
    out[13] = prev;
    for (let i = 14; i < bars.length; i++) {
      const tr = trs[i];
      if (tr === null || !Number.isFinite(tr)) {
        out[i] = null;
        continue;
      }
      prev = (prev * 13 + tr) / 14;
      out[i] = prev;
    }
    return out;
  }

  function evaluateTrendFollowing({ bars, indexBars, avgVal30 = null, currency = "EGP", corpActionFlag = false } = {}) {
    const validBars = (Array.isArray(bars) ? bars : []).filter((b) => {
      if (!Array.isArray(b) || b.length < 5) return false;
      const h = Number(b[2]);
      const l = Number(b[3]);
      const c = Number(b[4]);
      return Number.isFinite(h) && Number.isFinite(l) && Number.isFinite(c) && h > 0 && l > 0 && c > 0;
    });

    const validIdxCloses = (Array.isArray(indexBars) ? indexBars : [])
      .map((b) => {
        if (b === null || b === undefined) return NaN;
        if (Array.isArray(b)) return Number(b[4]);
        if (typeof b === "object") return Number(b.value ?? b.close);
        return Number(b);
      })
      .filter((v) => Number.isFinite(v) && v > 0);

    if (validBars.length < 300) {
      return {
        available: false,
        passed: false,
        reasonCode: "insufficient_stock_history",
        reasonAr: "غير متاح (أقل من 300 جلسة)",
        reasonEn: "N/A (< 300 sessions)",
        barsCount: validBars.length,
        indexBarsCount: validIdxCloses.length,
      };
    }

    if (validIdxCloses.length < 300) {
      return {
        available: false,
        passed: false,
        reasonCode: "insufficient_index_history",
        reasonAr: "بيانات المؤشر غير متاحة (أقل من 300 جلسة)",
        reasonEn: "Index N/A (< 300 sessions)",
        barsCount: validBars.length,
        indexBarsCount: validIdxCloses.length,
      };
    }

    const last = validBars.length - 1;
    const closes = validBars.map((b) => Number(b[4]));
    const highs = validBars.map((b) => Number(b[2]));
    const vols = validBars.map((b) => {
      const v = Number(b[5] || 0);
      return Number.isFinite(v) && v >= 0 ? v : 0;
    });

    const close = closes[last];
    const ema20 = calcEMAArray(closes, 20)[last];
    const ema50 = calcEMAArray(closes, 50)[last];
    const ema100Arr = calcEMAArray(closes, 100);
    const ema100 = ema100Arr[last];
    const ema100Prev20 = ema100Arr[last - 20];

    const high55 = Math.max(...highs.slice(last - 55, last));
    const priorVols20 = vols.slice(last - 20, last);
    const avgVol20Before = priorVols20.reduce((sum, v) => sum + v, 0) / priorVols20.length;
    const lastVol = vols[last];
    const volRatio = avgVol20Before > 0 ? lastVol / avgVol20Before : null;
    const distHigh55Pct = high55 > 0 ? ((close - high55) / high55) * 100 : null;

    const atr14 = calcATR14Array(validBars)[last];
    const highestClose55 = Math.max(...closes.slice(last - 54, last + 1));
    const trailingStop3Atr = (atr14 !== null && atr14 > 0 && highestClose55 > 0)
      ? (highestClose55 - 3 * atr14)
      : null;

    const providedAvgVal = (avgVal30 !== null && avgVal30 !== undefined && avgVal30 !== "")
      ? Number(avgVal30)
      : NaN;
    let avgValEgp;
    if (Number.isFinite(providedAvgVal) && providedAvgVal > 0) {
      avgValEgp = providedAvgVal;
    } else {
      const slice30 = validBars.slice(last - 29, last + 1);
      avgValEgp = slice30.reduce((sum, b) => {
        const c = Number(b[4]);
        const v = Number(b[5] || 0);
        return sum + (Number.isFinite(c) && Number.isFinite(v) && v >= 0 ? c * v : 0);
      }, 0) / slice30.length;
    }

    const idxLast = validIdxCloses.length - 1;
    const indexClose = validIdxCloses[idxLast];
    const indexEma100 = calcEMAArray(validIdxCloses, 100)[idxLast];
    const indexAboveEma100 = indexEma100 !== null && indexClose > indexEma100;

    const emaStack = ema20 !== null && ema50 !== null && ema100 !== null && close > ema20 && ema20 > ema50 && ema50 > ema100;
    const ema100Rising = ema100 !== null && ema100Prev20 !== null && ema100 > ema100Prev20;
    const breakout55 = close > high55;
    const volExpansion = volRatio !== null && volRatio >= 1.5;
    const liquidity10M = currency === "EGP" && avgValEgp >= 10e6;
    const noCorpAction = !corpActionFlag;

    const conditions = {
      emaStack,
      ema100Rising,
      breakout55,
      volExpansion,
      liquidity10M,
      indexAboveEma100,
      noCorpAction,
    };
    const failedRules = Object.keys(conditions).filter((k) => !conditions[k]);
    const passed = failedRules.length === 0;

    return {
      available: true,
      passed,
      conditions,
      failedRules,
      close,
      ema20,
      ema50,
      ema100,
      ema100Prev20,
      high55,
      distHigh55Pct,
      lastVol,
      avgVol20Before,
      volRatio,
      avgValEgp,
      atr14,
      highestClose55,
      trailingStop3Atr,
      indexClose,
      indexEma100,
      indexAboveEma100,
      barsCount: validBars.length,
      indexBarsCount: validIdxCloses.length,
      lastDate: validBars[last][0],
    };
  }

  return {
    sanitize, DEFAULT_FEES, DEFAULT_TBILL_PCT, DEFAULT_BUY_GATE, FUND_KEYS, SECTOR_OVERRIDES, SECTOR_LABELS, FX_LABELS, EGX_HOLIDAYS,
    setHolidayCalendar, getHolidayName, getHolidayCalendarStatus,
    clamp, normAr, getNormalizedSectorKey, calcThndrFee, getRegimeInfo, isBearMarket, scoreRange,
    isEgxTradingDay, countTradingDaysBetween, addTradingDays, getTradeStatus,
    detectAnomalies, analyzeStock, selectTop5, layoutLadderMarkers, computePortfolioItem,
    analyzePortfolioRisk, computeOpenPortfolioRisk, computeJournalAnalytics,
    computeBenchmarkComparison, computeCompletedBreakoutHigh, evaluateCustomAlert, getPortfolioEventsAndMorningSummary,
    computeMarketMood, computeMoneyFlow, computeSessionStats,
    calcPositionSize, computeCashLedger, parseThndrOrderText,
    calcEMAArray, calcATR14Array, evaluateTrendFollowing,
  };
});
