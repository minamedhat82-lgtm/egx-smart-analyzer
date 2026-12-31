#!/usr/bin/env node
/* Skeptical Quantitative Research Lab for EGX (2013–2026)
 * Strict causality, T+2 cash settlement, EGX ±20% limit locks, rawClose turnover,
 * 5% liquidity participation cap, official Thndr fees, slippage & 2x slippage stress,
 * corporate action quarantine, conservative SL-first fills, and ONE-SHOT holdout discipline.
 *
 * Modes:
 *   node research/quant_lab.js explore   -> runs DISCOVERY (2013-2019) & VALIDATION (2020-2023) ONLY
 *   node research/quant_lab.js holdout   -> runs FINAL HOLDOUT (2024-02-07 -> 2026-12-31) ONCE
 */
const fs = require("fs");
const path = require("path");
const EGXCore = require("../src/core.js");

const DATA_PATH = "/tmp/egx_max_ohlcv.json";
const OUT_DIR = path.join(__dirname);
const INITIAL_CASH = 100000;
const MAX_POS = 5;
const PARTICIPATION_CAP = 0.05; // max 5% of trailing 20d EGP value traded
const DISCOVERY = ["2013-01-01", "2019-12-31"];
const VALIDATION = ["2020-02-06", "2023-12-31"]; // 25-day purge gap after 2019-12-31
const HOLDOUT = ["2024-02-07", "2026-12-31"];    // 25-day purge gap after 2023-12-31

function sma(a, end, len) {
  if (end - len + 1 < 0) return null;
  let s = 0;
  for (let i = end - len + 1; i <= end; i++) s += a[i];
  return s / len;
}

function buildTickerSeries(bars) {
  const n = bars.length;
  const o = new Float64Array(n), h = new Float64Array(n), l = new Float64Array(n), c = new Float64Array(n), v = new Float64Array(n), rc = new Float64Array(n);
  const dates = new Array(n);
  for (let i = 0; i < n; i++) {
    dates[i] = bars[i][0];
    o[i] = bars[i][1]; h[i] = bars[i][2]; l[i] = bars[i][3]; c[i] = bars[i][4]; v[i] = bars[i][5]; rc[i] = bars[i][6] || bars[i][4];
  }

  // Rolling RSI14 (Wilder)
  const rsi = new Float64Array(n).fill(NaN);
  if (n > 15) {
    let g = 0, ls = 0;
    for (let i = 1; i <= 14; i++) {
      const ch = c[i] - c[i - 1];
      if (ch > 0) g += ch; else ls -= ch;
    }
    g /= 14; ls /= 14;
    rsi[14] = ls === 0 ? 100 : 100 - 100 / (1 + g / ls);
    for (let i = 15; i < n; i++) {
      const ch = c[i] - c[i - 1];
      g = (g * 13 + (ch > 0 ? ch : 0)) / 14;
      ls = (ls * 13 + (ch < 0 ? -ch : 0)) / 14;
      rsi[i] = ls === 0 ? 100 : 100 - 100 / (1 + g / ls);
    }
  }

  // Rolling ATR14 (Wilder)
  const atr = new Float64Array(n).fill(NaN);
  const tr = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    tr[i] = Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1]));
  }
  if (n > 15) {
    let s = 0;
    for (let i = 1; i <= 14; i++) s += tr[i];
    atr[14] = s / 14;
    for (let i = 15; i < n; i++) atr[i] = (atr[i - 1] * 13 + tr[i]) / 14;
  }

  // EMA12/26 MACD
  const macd = new Float64Array(n).fill(NaN), macdSig = new Float64Array(n).fill(NaN);
  if (n > 35) {
    const k12 = 2 / 13, k26 = 2 / 27, k9 = 2 / 10;
    let e12 = c[0], e26 = c[0], es = NaN;
    for (let i = 1; i < n; i++) {
      e12 = c[i] * k12 + e12 * (1 - k12);
      e26 = c[i] * k26 + e26 * (1 - k26);
      const m = e12 - e26;
      if (i >= 26) { macd[i] = m; es = Number.isNaN(es) ? m : m * k9 + es * (1 - k9); macdSig[i] = es; }
    }
  }

  // Corporate action cliff & 60-trading-day quarantine
  const jump = new Uint8Array(n);
  const quar = new Uint8Array(n);
  let qr = 0;
  for (let i = 1; i < n; i++) {
    const ret = c[i - 1] > 0 ? Math.abs((c[i] - c[i - 1]) / c[i - 1]) : 0;
    if (ret > 0.22) { jump[i] = 1; qr = 60; }
    if (qr > 0) { quar[i] = 1; qr--; }
  }

  // Map date -> causal indicator snapshot (using rawClose * volume for turnover!)
  const map = new Map();
  for (let i = 210; i < n; i++) {
    if (dates[i] < "2012-12-01") continue; // keep Dec 2012 for prevClose lookups
    const s20 = sma(c, i, 20), s50 = sma(c, i, 50), s200 = sma(c, i, 200);
    const s20Prev = sma(c, i - 1, 20);
    let hi20 = -Infinity, lo20 = Infinity, hi50 = -Infinity, hi252 = -Infinity, lo252 = Infinity;
    for (let j = i - 20; j <= i - 1; j++) { if (h[j] > hi20) hi20 = h[j]; if (l[j] < lo20) lo20 = l[j]; }
    for (let j = i - 50; j <= i - 1; j++) { if (h[j] > hi50) hi50 = h[j]; }
    for (let j = Math.max(0, i - 251); j <= i; j++) { if (h[j] > hi252) hi252 = h[j]; if (l[j] < lo252) lo252 = l[j]; }
    let val30 = 0, val20 = 0, vol20 = 0;
    for (let j = i - 29; j <= i; j++) val30 += v[j] * rc[j];
    for (let j = i - 19; j <= i; j++) { val20 += v[j] * rc[j]; vol20 += v[j]; }
    val30 /= 30; val20 /= 20; vol20 /= 20;
    let sd20 = 0;
    for (let j = i - 19; j <= i; j++) { const d = c[j] - s20; sd20 += d * d; }
    sd20 = Math.sqrt(sd20 / 20);
    const pMid = (hi20 + lo20 + c[i]) / 3;
    const prevC = c[i - 1];
    const chgPct = prevC > 0 ? ((c[i] - prevC) / prevC) * 100 : 0;
    const perf1M = c[i - 21] > 0 ? ((c[i] - c[i - 21]) / c[i - 21]) * 100 : 0;
    const perf3M = c[i - 63] > 0 ? ((c[i] - c[i - 63]) / c[i - 63]) * 100 : 0;
    const perf3MSkip1W = (c[i - 63] > 0 && i >= 5) ? ((c[i - 5] - c[i - 63]) / c[i - 63]) * 100 : 0;
    const perf6M = c[i - 126] > 0 ? ((c[i] - c[i - 126]) / c[i - 126]) * 100 : 0;
    const lockUp = chgPct >= 19.5 && o[i] >= h[i] * 0.999 && h[i] <= l[i] * 1.001;
    const lockDn = chgPct <= -19.5 && o[i] <= l[i] * 1.001 && h[i] <= l[i] * 1.001;
    map.set(dates[i], {
      o: o[i], h: h[i], l: l[i], c: c[i], prevC, v: v[i], chgPct,
      avgVal30: val30, avgVal20: val20, avgVol20: vol20,
      sma20: s20, sma50: s50, sma200: s200, sma20Slope: s20Prev ? (s20 - s20Prev) / s20Prev : 0,
      bbUpper: s20 + 2 * sd20, bbLower: s20 - 2 * sd20,
      hi20, hi50, lo20, high52: hi252, low52: lo252,
      pivotS1: 2 * pMid - hi20, pivotR1: 2 * pMid - lo20, pivotR2: pMid + (hi20 - lo20),
      rsi: Number.isNaN(rsi[i]) ? null : rsi[i],
      atr: Number.isNaN(atr[i]) ? c[i] * 0.025 : atr[i],
      macd: Number.isNaN(macd[i]) ? null : macd[i],
      macdSignal: Number.isNaN(macdSig[i]) ? null : macdSig[i],
      perf1M, perf3M, perf3MSkip1W, perf6M,
      jump: !!jump[i], quar: !!quar[i],
      lockUp, lockDn,
      zeroVol: v[i] <= 0,
    });
  }
  return map;
}

function buildMarketContext(allDates, maps, tickers, egx30Weights) {
  let e30 = 100, ew = 100;
  const e30Arr = new Float64Array(allDates.length);
  const ewArr = new Float64Array(allDates.length);
  const breadth = new Float64Array(allDates.length);

  for (let i = 0; i < allDates.length; i++) {
    const d = allDates[i];
    if (i > 0) {
      let wRet = 0, wSum = 0, eRet = 0, eCnt = 0;
      for (const tk of tickers) {
        const cur = maps[tk].get(d);
        if (!cur || cur.jump || cur.prevC <= 0) continue;
        const r = (cur.c - cur.prevC) / cur.prevC;
        if (Math.abs(r) > 0.22) continue;
        eRet += r; eCnt++;
        const wt = egx30Weights[tk];
        if (wt && wt > 0) { wRet += r * wt; wSum += wt; }
      }
      if (wSum > 0) e30 *= (1 + wRet / wSum);
      if (eCnt > 0) ew *= (1 + eRet / eCnt);
    }
    e30Arr[i] = e30;
    ewArr[i] = ew;

    let abv = 0, tot = 0;
    for (const tk of tickers) {
      const cur = maps[tk].get(d);
      if (!cur || cur.quar || cur.avgVal30 < 2e6) continue;
      tot++;
      if (cur.c > cur.sma50) abv++;
    }
    breadth[i] = tot > 0 ? abv / tot : 0.5;
  }

  const mkt = new Map();
  for (let i = 0; i < allDates.length; i++) {
    const s50 = sma(e30Arr, i, 50), s100 = sma(e30Arr, i, 100), s200 = sma(e30Arr, i, 200);
    const s50Prev = i >= 10 ? sma(e30Arr, i - 10, 50) : null;
    const p1m = i >= 21 ? ((e30Arr[i] - e30Arr[i - 21]) / e30Arr[i - 21]) * 100 : 0;
    const p3m = i >= 63 ? ((e30Arr[i] - e30Arr[i - 63]) / e30Arr[i - 63]) * 100 : 0;
    let sc = 0;
    if (i >= 20 && e30Arr[i] > sma(e30Arr, i, 20)) sc += 1;
    if (s50 && e30Arr[i] > s50) sc += 1;
    if (s200 && e30Arr[i] > s200) sc += 2;
    if (p1m >= 0) sc += 1;
    if (p3m >= 0) sc += 1;
    mkt.set(allDates[i], {
      close: e30Arr[i], ew: ewArr[i],
      sma50: s50, sma100: s100, sma200: s200,
      sma50Rising: s50 && s50Prev ? s50 > s50Prev : true,
      perf1M: p1m, perf3M: p3m, breadth: breadth[i],
      regime: (sc >= 5 && s200 && e30Arr[i] > s200) ? "bullish" : sc <= 2 ? "bearish" : "sideways",
      regimeScore: sc,
    });
  }
  return { mkt, e30Arr, ewArr };
}

function passFilter(filterKey, m) {
  if (!filterKey || filterKey === "F_NONE") return true;
  if (filterKey === "F_SMA200") return !m.sma200 || m.close > m.sma200;
  if (filterKey === "F_SMA100") return !m.sma100 || m.close > m.sma100;
  if (filterKey === "F_SMA50_SLOPE") return (!m.sma50 || m.close > m.sma50) && m.sma50Rising;
  if (filterKey === "F_BREADTH40") return m.breadth >= 0.40;
  if (filterKey === "F_SMA200_AND_BREADTH") return (!m.sma200 || m.close > m.sma200) && m.breadth >= 0.40;
  return true;
}

function checkEntry(entryKey, ind, m, tk, sectorMap) {
  if (ind.quar || ind.zeroVol) return null;
  if (entryKey === "E_PULLBACK") {
    // Uptrend pullback: above SMA200, SMA50 > SMA200, price near/below SMA20, RSI 38-60
    if (!(ind.c > ind.sma200 && ind.sma50 > ind.sma200 && ind.c <= ind.sma20 * 1.02 && ind.c >= ind.sma50 * 0.96)) return null;
    if (ind.rsi === null || ind.rsi < 38 || ind.rsi > 60) return null;
    const score = (60 - Math.abs(ind.rsi - 48)) + (ind.perf3M - m.perf3M) * 0.5;
    return { score, atrMultSL: 2.2 };
  }
  if (entryKey === "E_BREAKOUT_VOL20") {
    // 20-day high breakout with volume >= 1.5x 20-day average in uptrend
    if (!(ind.c > ind.hi20 && ind.c > ind.sma200 && ind.avgVol20 > 0 && ind.v >= ind.avgVol20 * 1.5)) return null;
    const volRatio = ind.v / ind.avgVol20;
    return { score: (ind.perf3M - m.perf3M) + Math.min(volRatio * 5, 20), atrMultSL: 2.5 };
  }
  if (entryKey === "E_BREAKOUT_VOL50") {
    // 50-day high breakout with volume >= 1.3x 20-day average
    if (!(ind.c > ind.hi50 && ind.c > ind.sma200 && ind.avgVol20 > 0 && ind.v >= ind.avgVol20 * 1.3)) return null;
    return { score: (ind.perf3M - m.perf3M) + Math.min((ind.v / ind.avgVol20) * 5, 20), atrMultSL: 2.5 };
  }
  if (entryKey === "E_RS_LEADER") {
    // Relative strength leader vs EGX30 Proxy in Stage 2 uptrend
    const rs3 = ind.perf3M - m.perf3M;
    if (!(rs3 > 5 && ind.c > ind.sma50 && ind.sma50 > ind.sma200 && ind.rsi !== null && ind.rsi >= 50 && ind.rsi <= 74)) return null;
    return { score: rs3 + (ind.perf1M - m.perf1M) * 0.5, atrMultSL: 2.5 };
  }
  if (entryKey === "E_CORE_SCORE") {
    const res = EGXCore.analyzeStock(
      {
        ticker: tk, currency: "EGP", sectorKey: sectorMap[tk] || "services_retail",
        close: ind.c, change: ind.chgPct, avgVal30: ind.avgVal30,
        sma20: ind.sma20, sma50: ind.sma50, sma200: ind.sma200,
        bbUpper: ind.bbUpper, bbLower: ind.bbLower,
        rsi: ind.rsi, atr: ind.atr, macd: ind.macd, macdSignal: ind.macdSignal,
        pivotS1: ind.pivotS1, pivotR1: ind.pivotR1, pivotR2: ind.pivotR2,
        high52: ind.high52, low52: ind.low52, perf1M: ind.perf1M, perf3M: ind.perf3M,
      },
      {
        horizon: "medium", wFund: 0, benchmark: m, capital: INITIAL_CASH, riskPct: 1.5, maxPosPct: 20, applyRegime: false,
        buyGate: { minScore: 65, minFundCov: 0, ignoreFundCov: true, minLiqM: 0, minRR: 1.5, pauseInBear: false },
      }
    );
    if (res.tradeStatus.code !== "buy_now") return null;
    return { score: res.totalScore, slPx: res.stopLoss, tp1Px: res.tp1, tp2Px: res.tp2, entryMid: res.entryMid, atrMultSL: 2.2 };
  }
  if (entryKey === "E_MOM_1M") {
    return { score: ind.perf1M, atrMultSL: 0 };
  }
  if (entryKey === "E_MOM_3M_SKIP1W") {
    if (ind.c < ind.sma200 && false) return null; // pure momentum baseline
    return { score: ind.perf3MSkip1W, atrMultSL: 0 };
  }
  return null;
}

function runExp(cfg, allDates, windowRange, maps, tickers, mkt, sectorMap) {
  const [dStart, dEnd] = windowRange;
  const slip = cfg.slippage ?? 0.0025;
  const minLiq = (cfg.minLiqM ?? 5) * 1e6;
  const exitMode = cfg.exitMode || "X_TRAIL_3ATR";
  const maxHold = cfg.maxHold ?? 9999;
  const rebalEvery = cfg.rebalEvery ?? 0; // >0 for monthly rotation

  let cash = INITIAL_CASH;
  const unsettled = []; // { unlockIdx, amount }
  const openPos = [];
  const closed = [];
  let pendingBuys = [];
  let pendingSells = new Set();
  let caExits = 0, limitSkips = 0;
  let peak = INITIAL_CASH, maxDd = 0, cashDays = 0;
  const yearly = {};
  let prevEq = INITIAL_CASH, lastYear = null, yearStartEq = INITIAL_CASH;
  let days = 0, idxInWin = 0;

  for (let i = 0; i < allDates.length; i++) {
    const d = allDates[i];
    if (d < dStart || d > dEnd) continue;
    days++; idxInWin++;

    // 0. Settle T+2 cash proceeds
    for (let u = unsettled.length - 1; u >= 0; u--) {
      if (i >= unsettled[u].unlockIdx) {
        cash += unsettled[u].amount;
        unsettled.splice(u, 1);
      }
    }

    // 1. Execute scheduled monthly rotation sells at OPEN
    if (pendingSells.size > 0) {
      for (let k = openPos.length - 1; k >= 0; k--) {
        const p = openPos[k];
        if (!pendingSells.has(p.ticker)) continue;
        const bar = maps[p.ticker].get(d);
        if (!bar || bar.lockDn || bar.zeroVol) { limitSkips++; continue; }
        const rawExit = bar.jump ? bar.prevC : bar.o;
        const exitPx = rawExit * (1 - slip);
        const gross = p.rem * exitPx;
        const fee = EGXCore.calcThndrFee(gross).total;
        unsettled.push({ unlockIdx: i + 2, amount: gross - fee });
        p.realized += (gross - fee);
        closed.push({ pnlPct: ((p.realized - p.cost) / p.cost) * 100, reason: bar.jump ? "CA" : "REBAL" });
        if (bar.jump) caExits++;
        openPos.splice(k, 1);
        pendingSells.delete(p.ticker);
      }
      pendingSells.clear();
    }

    // 2. Execute pending buys at OPEN + slippage + liquidity participation cap (5%) + T+2 cash availability
    if (pendingBuys.length > 0) {
      const totalEqNow = cash + unsettled.reduce((a, u) => a + u.amount, 0) + openPos.reduce((a, p) => a + p.rem * (maps[p.ticker].get(d)?.c || p.entryPx), 0);
      for (const ord of pendingBuys) {
        if (openPos.length >= MAX_POS) break;
        if (openPos.some((p) => p.ticker === ord.ticker)) continue;
        const bar = maps[ord.ticker].get(d);
        if (!bar || bar.quar || bar.zeroVol || bar.lockUp) { limitSkips++; continue; }
        const fillPx = bar.o * (1 + slip);
        const targetVal = totalEqNow / MAX_POS;
        const capByLiq = bar.avgVal20 * PARTICIPATION_CAP;
        const budget = Math.min(cash * 0.995, targetVal, capByLiq > 0 ? capByLiq : targetVal);
        let sh = Math.floor(budget / fillPx);
        while (sh > 0 && sh * fillPx + EGXCore.calcThndrFee(sh * fillPx).total > cash) sh--;
        if (sh <= 0) continue;
        const gross = sh * fillPx;
        const fee = EGXCore.calcThndrFee(gross).total;
        cash -= (gross + fee);
        const atr0 = ord.atr0 || fillPx * 0.03;
        const slInit = ord.slPx ? fillPx * (ord.slPx / ord.entryMid) : (fillPx - (ord.atrMultSL || 2.5) * atr0);
        const tp1Init = ord.tp1Px ? fillPx * (ord.tp1Px / ord.entryMid) : (fillPx + 2.0 * (fillPx - slInit));
        const tp2Init = ord.tp2Px ? fillPx * (ord.tp2Px / ord.entryMid) : (fillPx + 3.5 * (fillPx - slInit));
        openPos.push({
          ticker: ord.ticker, rem: sh, entryPx: fillPx, cost: gross + fee,
          sl: Math.max(0.01, slInit), tp1: tp1Init, tp2: tp2Init, tp1Hit: false,
          highSeen: fillPx, atr0, entryIdx: i, realized: 0,
        });
      }
      pendingBuys = [];
    }

    // 3. Manage open positions (skip stops for pure monthly rebalance strategies)
    if (!rebalEvery) {
      for (let k = openPos.length - 1; k >= 0; k--) {
        const p = openPos[k];
        const bar = maps[p.ticker].get(d);
        if (!bar) continue;
        if (bar.lockDn || bar.zeroVol) { limitSkips++; continue; }
        const held = i - p.entryIdx;
        if (bar.h > p.highSeen) p.highSeen = bar.h;

        // Corporate action cliff exit neutralized at prevC (counted transparently)
        if (bar.jump) {
          const exitPx = bar.prevC * (1 - slip);
          const gross = p.rem * exitPx;
          const fee = EGXCore.calcThndrFee(gross).total;
          unsettled.push({ unlockIdx: i + 2, amount: gross - fee });
          p.realized += (gross - fee);
          closed.push({ pnlPct: ((p.realized - p.cost) / p.cost) * 100, reason: "CA" });
          caExits++;
          openPos.splice(k, 1);
          continue;
        }

        // Dynamic trailing stop update (uses yesterday's highSeen or intrabar conservatively AFTER SL check!)
        let exitReason = null, rawExit = null;
        if (bar.l <= p.sl) {
          exitReason = p.tp1Hit ? "BE_TRAIL" : "SL";
          rawExit = Math.min(bar.o, p.sl);
        } else if (exitMode === "X_SMA50" && bar.c < bar.sma50) {
          exitReason = "SMA50";
          rawExit = bar.c;
        } else if (held >= maxHold) {
          exitReason = "TIME";
          rawExit = bar.c;
        }

        if (exitReason) {
          const exitPx = rawExit * (1 - slip);
          const gross = p.rem * exitPx;
          const fee = EGXCore.calcThndrFee(gross).total;
          unsettled.push({ unlockIdx: i + 2, amount: gross - fee });
          p.realized += (gross - fee);
          closed.push({ pnlPct: ((p.realized - p.cost) / p.cost) * 100, reason: exitReason });
          openPos.splice(k, 1);
          continue;
        }

        if (exitMode === "X_ATR_PARTIAL") {
          if (!p.tp1Hit && bar.h >= p.tp1) {
            const qty = Math.max(1, Math.floor(p.rem * 0.5));
            const exitPx = Math.max(bar.o, p.tp1) * (1 - slip);
            const gross = qty * exitPx;
            const fee = EGXCore.calcThndrFee(gross).total;
            unsettled.push({ unlockIdx: i + 2, amount: gross - fee });
            p.realized += (gross - fee);
            p.rem -= qty; p.tp1Hit = true; p.sl = Math.max(p.sl, p.entryPx * 1.006);
            if (p.rem <= 0) { closed.push({ pnlPct: ((p.realized - p.cost) / p.cost) * 100, reason: "TP1" }); openPos.splice(k, 1); continue; }
          }
          if (p.tp1Hit && bar.h >= p.tp2) {
            const exitPx = Math.max(bar.o, p.tp2) * (1 - slip);
            const gross = p.rem * exitPx;
            const fee = EGXCore.calcThndrFee(gross).total;
            unsettled.push({ unlockIdx: i + 2, amount: gross - fee });
            p.realized += (gross - fee);
            closed.push({ pnlPct: ((p.realized - p.cost) / p.cost) * 100, reason: "TP2" });
            openPos.splice(k, 1);
          }
        } else if (exitMode === "X_ATR_SINGLE_TP") {
          if (bar.h >= p.tp1) {
            const exitPx = Math.max(bar.o, p.tp1) * (1 - slip);
            const gross = p.rem * exitPx;
            const fee = EGXCore.calcThndrFee(gross).total;
            unsettled.push({ unlockIdx: i + 2, amount: gross - fee });
            p.realized += (gross - fee);
            closed.push({ pnlPct: ((p.realized - p.cost) / p.cost) * 100, reason: "TP1" });
            openPos.splice(k, 1);
          }
        } else if (exitMode === "X_TRAIL_25ATR" || exitMode === "X_TRAIL_3ATR" || exitMode === "X_TRAIL_4ATR") {
          const mult = exitMode === "X_TRAIL_25ATR" ? 2.5 : exitMode === "X_TRAIL_4ATR" ? 4.0 : 3.0;
          const newSl = p.highSeen - mult * (bar.atr || p.atr0);
          if (newSl > p.sl) p.sl = newSl;
        }
      }
    }

    // 4. Mark-to-market equity + yearly tracking
    const eq = cash + unsettled.reduce((a, u) => a + u.amount, 0) + openPos.reduce((a, p) => a + p.rem * (maps[p.ticker].get(d)?.c || p.entryPx), 0);
    if (eq > peak) peak = eq;
    const dd = ((eq - peak) / peak) * 100;
    if (dd < maxDd) maxDd = dd;
    if (openPos.length === 0) cashDays++;

    const yr = d.slice(0, 4);
    if (lastYear !== yr) {
      if (lastYear !== null) yearly[lastYear] = Number((((prevEq / yearStartEq) - 1) * 100).toFixed(1));
      lastYear = yr;
      yearStartEq = prevEq;
    }
    prevEq = eq;

    // 5. Generate NEXT-DAY signals on close[i]
    const m = mkt.get(d);
    if (rebalEvery && (idxInWin === 1 || idxInWin % rebalEvery === 0)) {
      if (!passFilter(cfg.filterKey, m)) {
        openPos.forEach((p) => pendingSells.add(p.ticker));
      } else {
        const cands = [];
        for (const tk of tickers) {
          const ind = maps[tk].get(d);
          if (!ind || ind.avgVal30 < minLiq) continue;
          const sig = checkEntry(cfg.entryKey, ind, m, tk, sectorMap);
          if (sig) cands.push({ ticker: tk, ...sig, atr0: ind.atr });
        }
        cands.sort((a, b) => b.score - a.score);
        const want = cands.slice(0, MAX_POS);
        const wantSet = new Set(want.map((x) => x.ticker));
        openPos.forEach((p) => { if (!wantSet.has(p.ticker)) pendingSells.add(p.ticker); });
        pendingBuys = want.filter((w) => !openPos.some((p) => p.ticker === w.ticker));
      }
    } else if (!rebalEvery && openPos.length < MAX_POS && passFilter(cfg.filterKey, m)) {
      const cands = [];
      for (const tk of tickers) {
        if (openPos.some((p) => p.ticker === tk)) continue;
        const ind = maps[tk].get(d);
        if (!ind || ind.avgVal30 < minLiq) continue;
        const sig = checkEntry(cfg.entryKey, ind, m, tk, sectorMap);
        if (sig) cands.push({ ticker: tk, ...sig, atr0: ind.atr });
      }
      cands.sort((a, b) => b.score - a.score);
      pendingBuys = cands.slice(0, MAX_POS - openPos.length);
    }
  }
  if (lastYear !== null) yearly[lastYear] = Number((((prevEq / yearStartEq) - 1) * 100).toFixed(1));

  // Final metrics (including mark-to-market return)
  const netRet = ((prevEq / INITIAL_CASH) - 1) * 100;
  const yrs = Math.max(0.1, days / 245);
  const cagr = ((Math.pow(Math.max(0.01, prevEq / INITIAL_CASH), 1 / yrs) - 1) * 100);
  const wins = closed.filter((t) => t.pnlPct > 0);
  const losses = closed.filter((t) => t.pnlPct <= 0);
  const gw = wins.reduce((a, t) => a + t.pnlPct, 0);
  const gl = Math.abs(losses.reduce((a, t) => a + t.pnlPct, 0));
  const pf = gl > 0 ? gw / gl : (gw > 0 ? 9.99 : 0);
  const winRate = closed.length ? (wins.length / closed.length) * 100 : 0;
  const avgWin = wins.length ? gw / wins.length : 0;
  const avgLoss = losses.length ? -gl / losses.length : 0;

  return {
    id: cfg.id,
    label: cfg.label,
    entry: cfg.entryKey,
    exit: rebalEvery ? `REBAL_${rebalEvery}D` : `${exitMode}${maxHold < 999 ? `_T${maxHold}` : ""}`,
    filter: cfg.filterKey || "F_NONE",
    minLiqM: cfg.minLiqM ?? 5,
    slipPct: slip * 100,
    netRet: Number(netRet.toFixed(2)),
    cagr: Number(cagr.toFixed(2)),
    maxDd: Number(maxDd.toFixed(2)),
    pf: Number(pf.toFixed(2)),
    winRate: Number(winRate.toFixed(1)),
    avgWin: Number(avgWin.toFixed(2)),
    avgLoss: Number(avgLoss.toFixed(2)),
    trades: closed.length,
    caExits,
    limitSkips,
    cashPct: Number(((cashDays / Math.max(1, days)) * 100).toFixed(1)),
    yearly,
  };
}

function benchReturn(allDates, windowRange, mkt) {
  const [dStart, dEnd] = windowRange;
  let b0 = null, b1 = null, e0 = null, e1 = null, peak = 0, dd = 0, ewPeak = 0, ewDd = 0;
  const yrE30 = {}, yrEW = {};
  let ly = null, ysB = null, ysE = null, pB = null, pE = null;
  for (const d of allDates) {
    if (d < dStart || d > dEnd) continue;
    const m = mkt.get(d);
    if (b0 === null) { b0 = m.close; e0 = m.ew; ysB = m.close; ysE = m.ew; }
    b1 = m.close; e1 = m.ew;
    if (b1 > peak) peak = b1;
    const d1 = ((b1 - peak) / peak) * 100; if (d1 < dd) dd = d1;
    if (e1 > ewPeak) ewPeak = e1;
    const d2 = ((e1 - ewPeak) / ewPeak) * 100; if (d2 < ewDd) ewDd = d2;
    const yr = d.slice(0, 4);
    if (ly !== yr) {
      if (ly !== null) { yrE30[ly] = Number(((pB / ysB - 1) * 100).toFixed(1)); yrEW[ly] = Number(((pE / ysE - 1) * 100).toFixed(1)); }
      ly = yr; ysB = pB || b1; ysE = pE || e1;
    }
    pB = b1; pE = e1;
  }
  if (ly !== null) { yrE30[ly] = Number(((pB / ysB - 1) * 100).toFixed(1)); yrEW[ly] = Number(((pE / ysE - 1) * 100).toFixed(1)); }
  return {
    egx30Proxy: { netRet: Number(((b1 / b0 - 1) * 100).toFixed(2)), maxDd: Number(dd.toFixed(2)), yearly: yrE30 },
    ewUniverse: { netRet: Number(((e1 / e0 - 1) * 100).toFixed(2)), maxDd: Number(ewDd.toFixed(2)), yearly: yrEW },
  };
}

function buildMatrix() {
  const exps = [
    // Benchmarks (simple monthly momentum)
    { id: "BM_MOM_1M", label: "زخم شهري بسيط (1M Top 5)", entryKey: "E_MOM_1M", rebalEvery: 21, filterKey: "F_NONE", minLiqM: 5 },
    { id: "BM_MOM_3M_S1W", label: "زخم 3 شهور (تخطي أسبوع)", entryKey: "E_MOM_3M_SKIP1W", rebalEvery: 21, filterKey: "F_NONE", minLiqM: 5 },
    { id: "BM_MOM_3M_SMA200", label: "زخم 3 شهور + فلتر SMA200", entryKey: "E_MOM_3M_SKIP1W", rebalEvery: 21, filterKey: "F_SMA200", minLiqM: 5 },

    // Current core.js baseline
    { id: "CORE_NO_F", label: "core.js الحالي (TP1/BE/TP2 بدون فلتر)", entryKey: "E_CORE_SCORE", exitMode: "X_ATR_PARTIAL", maxHold: 30, filterKey: "F_NONE", minLiqM: 5 },
    { id: "CORE_SMA200", label: "core.js الحالي + SMA200", entryKey: "E_CORE_SCORE", exitMode: "X_ATR_PARTIAL", maxHold: 30, filterKey: "F_SMA200", minLiqM: 5 },

    // Entry ablation (holding exit constant = X_TRAIL_3ATR, filter = F_NONE)
    { id: "ENT_PULLBACK_T3", label: "دخول: تهدئة صاعدة | خروج: Trail 3ATR", entryKey: "E_PULLBACK", exitMode: "X_TRAIL_3ATR", filterKey: "F_NONE", minLiqM: 5 },
    { id: "ENT_BRK20_T3", label: "دخول: اختراق 20d بحجم | خروج: Trail 3ATR", entryKey: "E_BREAKOUT_VOL20", exitMode: "X_TRAIL_3ATR", filterKey: "F_NONE", minLiqM: 5 },
    { id: "ENT_BRK50_T3", label: "دخول: اختراق 50d بحجم | خروج: Trail 3ATR", entryKey: "E_BREAKOUT_VOL50", exitMode: "X_TRAIL_3ATR", filterKey: "F_NONE", minLiqM: 5 },
    { id: "ENT_RS_T3", label: "دخول: قوة نسبية | خروج: Trail 3ATR", entryKey: "E_RS_LEADER", exitMode: "X_TRAIL_3ATR", filterKey: "F_NONE", minLiqM: 5 },

    // Exit ablation on E_RS_LEADER & E_BREAKOUT_VOL50
    { id: "RS_PARTIAL", label: "RS | TP1(50%+BE)+TP2", entryKey: "E_RS_LEADER", exitMode: "X_ATR_PARTIAL", filterKey: "F_NONE", minLiqM: 5 },
    { id: "RS_SINGLE_TP", label: "RS | هدف واحد (بدون BE)", entryKey: "E_RS_LEADER", exitMode: "X_ATR_SINGLE_TP", filterKey: "F_NONE", minLiqM: 5 },
    { id: "RS_TRAIL25", label: "RS | Trail 2.5ATR", entryKey: "E_RS_LEADER", exitMode: "X_TRAIL_25ATR", filterKey: "F_NONE", minLiqM: 5 },
    { id: "RS_TRAIL40", label: "RS | Trail 4ATR", entryKey: "E_RS_LEADER", exitMode: "X_TRAIL_4ATR", filterKey: "F_NONE", minLiqM: 5 },
    { id: "RS_SMA50", label: "RS | خروج SMA50", entryKey: "E_RS_LEADER", exitMode: "X_SMA50", filterKey: "F_NONE", minLiqM: 5 },
    { id: "RS_TIME20", label: "RS | زمني 20 يوم", entryKey: "E_RS_LEADER", exitMode: "X_TRAIL_3ATR", maxHold: 20, filterKey: "F_NONE", minLiqM: 5 },
    { id: "RS_TIME60", label: "RS | زمني 60 يوم", entryKey: "E_RS_LEADER", exitMode: "X_TRAIL_3ATR", maxHold: 60, filterKey: "F_NONE", minLiqM: 5 },

    // Exit ablation on E_BREAKOUT_VOL50
    { id: "BRK50_PARTIAL", label: "BRK50 | TP1(50%+BE)+TP2", entryKey: "E_BREAKOUT_VOL50", exitMode: "X_ATR_PARTIAL", filterKey: "F_NONE", minLiqM: 5 },
    { id: "BRK50_TRAIL40", label: "BRK50 | Trail 4ATR", entryKey: "E_BREAKOUT_VOL50", exitMode: "X_TRAIL_4ATR", filterKey: "F_NONE", minLiqM: 5 },
    { id: "BRK50_SMA50", label: "BRK50 | خروج SMA50", entryKey: "E_BREAKOUT_VOL50", exitMode: "X_SMA50", filterKey: "F_NONE", minLiqM: 5 },

    // Market regime & liquidity filter ablation on E_RS_LEADER + Trail 3ATR
    { id: "RS_T3_SMA200", label: "RS+Trail3 | SMA200", entryKey: "E_RS_LEADER", exitMode: "X_TRAIL_3ATR", filterKey: "F_SMA200", minLiqM: 5 },
    { id: "RS_T3_SMA100", label: "RS+Trail3 | SMA100", entryKey: "E_RS_LEADER", exitMode: "X_TRAIL_3ATR", filterKey: "F_SMA100", minLiqM: 5 },
    { id: "RS_T3_SMA50S", label: "RS+Trail3 | SMA50+ميل", entryKey: "E_RS_LEADER", exitMode: "X_TRAIL_3ATR", filterKey: "F_SMA50_SLOPE", minLiqM: 5 },
    { id: "RS_T3_BR40", label: "RS+Trail3 | اتساع ≥40%", entryKey: "E_RS_LEADER", exitMode: "X_TRAIL_3ATR", filterKey: "F_BREADTH40", minLiqM: 5 },
    { id: "RS_T3_LIQ2M", label: "RS+Trail3 | سيولة 2M", entryKey: "E_RS_LEADER", exitMode: "X_TRAIL_3ATR", filterKey: "F_SMA200", minLiqM: 2 },
    { id: "RS_T3_LIQ10M", label: "RS+Trail3 | سيولة 10M", entryKey: "E_RS_LEADER", exitMode: "X_TRAIL_3ATR", filterKey: "F_SMA200", minLiqM: 10 },
    { id: "RS_T3_LIQ25M", label: "RS+Trail3 | سيولة 25M", entryKey: "E_RS_LEADER", exitMode: "X_TRAIL_3ATR", filterKey: "F_SMA200", minLiqM: 25 },

    // Regime filters on Pullback & Breakout50
    { id: "PB_SMA200", label: "Pullback+Trail3 | SMA200", entryKey: "E_PULLBACK", exitMode: "X_TRAIL_3ATR", filterKey: "F_SMA200", minLiqM: 5 },
    { id: "BRK50_SMA200", label: "BRK50+Trail4 | SMA200", entryKey: "E_BREAKOUT_VOL50", exitMode: "X_TRAIL_4ATR", filterKey: "F_SMA200", minLiqM: 5 },
    { id: "BRK50_BR40", label: "BRK50+SMA50 | اتساع ≥40%", entryKey: "E_BREAKOUT_VOL50", exitMode: "X_SMA50", filterKey: "F_BREADTH40", minLiqM: 5 },
  ];
  return exps;
}

function fmtRow(r) {
  return `${r.id.padEnd(18)} | Ret:${String(r.netRet + "%").padStart(8)} | DD:${String(r.maxDd + "%").padStart(7)} | PF:${String(r.pf).padStart(4)} | Win:${String(r.winRate + "%").padStart(5)} | AvgW:${String(r.avgWin + "%").padStart(6)} | AvgL:${String(r.avgLoss + "%").padStart(6)} | N:${String(r.trades).padStart(3)} | CA:${r.caExits} | Lim:${r.limitSkips}`;
}

function main() {
  const mode = process.argv[2] || "explore";
  const raw = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
  const tickers = Object.keys(raw.series).sort();
  const maps = {};
  const dSet = new Set();
  for (const tk of tickers) {
    maps[tk] = buildTickerSeries(raw.series[tk]);
    for (const d of maps[tk].keys()) if (d >= "2012-01-01") dSet.add(d);
  }
  const allDates = [...dSet].sort();
  const { mkt } = buildMarketContext(allDates, maps, tickers, raw.egx30Weights || {});
  const matrix = buildMatrix();

  if (mode === "explore") {
    const bmD = benchReturn(allDates, DISCOVERY, mkt);
    const bmV = benchReturn(allDates, VALIDATION, mkt);
    console.log("=== BENCHMARKS ===");
    console.log("DISCOVERY (2013-2019):", JSON.stringify(bmD));
    console.log("VALIDATION (2020-2023):", JSON.stringify(bmV));

    const results = [];
    console.log("\n=== DISCOVERY (2013-2019) ===");
    for (const cfg of matrix) {
      const rD = runExp(cfg, allDates, DISCOVERY, maps, tickers, mkt, raw.sectorMap);
      console.log(fmtRow(rD));
      results.push({ id: cfg.id, cfg, discovery: rD });
    }
    console.log("\n=== VALIDATION (2020-2023, 100% UNTOUCHED) ===");
    for (const row of results) {
      const rV = runExp(row.cfg, allDates, VALIDATION, maps, tickers, mkt, raw.sectorMap);
      row.validation = rV;
      console.log(fmtRow(rV));
    }

    // 2x Slippage stress check on ALL top candidates
    console.log("\n=== 2x SLIPPAGE (0.50%/leg) ON VALIDATION ===");
    for (const row of results) {
      if (row.validation.pf >= 1.15 && row.validation.netRet > 0) {
        const s2 = runExp({ ...row.cfg, slippage: 0.005 }, allDates, VALIDATION, maps, tickers, mkt, raw.sectorMap);
        row.validationSlip2x = s2;
        console.log(fmtRow(s2));
      }
    }

    fs.writeFileSync(path.join(OUT_DIR, "explore_results.json"), JSON.stringify({ bmD, bmV, results }, null, 2));
    console.log("\nSaved -> research/explore_results.json (HOLDOUT 2024-2026 NOT TOUCHED!)");
  } else if (mode === "holdout") {
    const bmH = benchReturn(allDates, HOLDOUT, mkt);
    const explore = JSON.parse(fs.readFileSync(path.join(OUT_DIR, "explore_results.json"), "utf8"));
    console.log("=== FINAL HOLDOUT (2024-02-07 -> 2026-12-31) — ONE-SHOT ===");
    console.log("DISCLOSURE: 2024-11-10 -> 2026-12-30 was previously seen in v7/v8 backtests.");
    console.log("HOLDOUT BENCHMARKS:", JSON.stringify(bmH));

    // Evaluate full matrix for complete audit transparency (zero hidden failures!) + 2x slippage on finalists
    const holdoutOut = [];
    for (const row of explore.results) {
      const rH = runExp(row.cfg, allDates, HOLDOUT, maps, tickers, mkt, raw.sectorMap);
      const rH2 = runExp({ ...row.cfg, slippage: 0.005 }, allDates, HOLDOUT, maps, tickers, mkt, raw.sectorMap);
      console.log(fmtRow(rH) + ` | 2xSlip:${rH2.netRet}% PF:${rH2.pf} DD:${rH2.maxDd}%`);
      holdoutOut.push({ id: row.id, holdout: rH, holdoutSlip2x: rH2 });
    }
    // Parameter perturbation checks on top Validation candidate(s) (fixed before seeing Holdout!)
    const finalists = ["BM_MOM_3M_SMA200", "RS_T3_SMA200", "RS_SMA50", "BRK50_SMA200"];
    const perturbations = [];
    for (const fid of finalists) {
      const base = explore.results.find((x) => x.id === fid)?.cfg;
      if (!base) continue;
      for (const liq of [2, 5, 10]) {
        const pH = runExp({ ...base, minLiqM: liq, id: `${fid}_L${liq}` }, allDates, HOLDOUT, maps, tickers, mkt, raw.sectorMap);
        perturbations.push(pH);
      }
      if (base.rebalEvery) {
        for (const rb of [15, 21, 30]) {
          const pH = runExp({ ...base, rebalEvery: rb, id: `${fid}_R${rb}` }, allDates, HOLDOUT, maps, tickers, mkt, raw.sectorMap);
          perturbations.push(pH);
        }
      }
    }
    fs.writeFileSync(path.join(OUT_DIR, "holdout_results.json"), JSON.stringify({ bmH, holdoutOut, perturbations }, null, 2));
    console.log("\nSaved -> research/holdout_results.json");
  }
}

main();
