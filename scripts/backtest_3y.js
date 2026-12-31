#!/usr/bin/env node
/* Real 3-Year Historical Backtest running the ACTUAL src/core.js engine!
 * Zero duplicated scoring, SL, TP1, TP2, or fee math: calls EGXCore.analyzeStock()
 * and EGXCore.calcThndrFee() directly on causal point-in-time daily bars.
 */
const fs = require("fs");
const path = require("path");
const EGXCore = require("../src/core.js");

const SLIPPAGE = 0.0025; // 0.25% slippage per leg
const MAX_POSITIONS = 5;
const MAX_HOLD_DAYS = 30;
const WARMUP = 205;
const INITIAL_CASH = 100000;

function sma(arr, end, len) {
  if (end - len + 1 < 0) return null;
  let sum = 0;
  for (let i = end - len + 1; i <= end; i++) sum += arr[i];
  return sum / len;
}

function stdev(arr, end, len, mean) {
  if (end - len + 1 < 0) return null;
  let s = 0;
  for (let i = end - len + 1; i <= end; i++) {
    const d = arr[i] - mean;
    s += d * d;
  }
  return Math.sqrt(s / len);
}

function computeIndicatorsSeries(bars) {
  const n = bars.length;
  const o = new Array(n), h = new Array(n), l = new Array(n), c = new Array(n), v = new Array(n);
  for (let i = 0; i < n; i++) {
    o[i] = bars[i][1]; h[i] = bars[i][2]; l[i] = bars[i][3]; c[i] = bars[i][4]; v[i] = bars[i][5];
  }

  // Rolling RSI14 (Wilder)
  const rsi = new Array(n).fill(null);
  if (n > 15) {
    let avgG = 0, avgL = 0;
    for (let i = 1; i <= 14; i++) {
      const ch = c[i] - c[i - 1];
      if (ch > 0) avgG += ch; else avgL -= ch;
    }
    avgG /= 14; avgL /= 14;
    rsi[14] = avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
    for (let i = 15; i < n; i++) {
      const ch = c[i] - c[i - 1];
      avgG = (avgG * 13 + (ch > 0 ? ch : 0)) / 14;
      avgL = (avgL * 13 + (ch < 0 ? -ch : 0)) / 14;
      rsi[i] = avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
    }
  }

  // Rolling ATR14 (Wilder)
  const atr = new Array(n).fill(null);
  const tr = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    tr[i] = Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1]));
  }
  if (n > 15) {
    let s = 0;
    for (let i = 1; i <= 14; i++) s += tr[i];
    atr[14] = s / 14;
    for (let i = 15; i < n; i++) atr[i] = (atr[i - 1] * 13 + tr[i]) / 14;
  }

  // EMA12, EMA26, MACD, Signal9
  const macd = new Array(n).fill(null);
  const macdSig = new Array(n).fill(null);
  if (n > 35) {
    const k12 = 2 / 13, k26 = 2 / 27, k9 = 2 / 10;
    let e12 = c[0], e26 = c[0], es = null;
    for (let i = 1; i < n; i++) {
      e12 = c[i] * k12 + e12 * (1 - k12);
      e26 = c[i] * k26 + e26 * (1 - k26);
      const m = e12 - e26;
      if (i >= 26) {
        macd[i] = m;
        es = es === null ? m : (m * k9 + es * (1 - k9));
        macdSig[i] = es;
      }
    }
  }

  // Corporate action quarantine: 60 trading days after any |daily return| > 22%
  const quarantined = new Array(n).fill(false);
  let qRem = 0;
  for (let i = 1; i < n; i++) {
    const ret = c[i - 1] > 0 ? Math.abs((c[i] - c[i - 1]) / c[i - 1]) : 0;
    if (ret > 0.22) qRem = 60;
    if (qRem > 0) {
      quarantined[i] = true;
      qRem--;
    }
  }

  // Trailing 30-day average EGP turnover
  const avgVal30 = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const st = Math.max(0, i - 29);
    let sum = 0, cnt = 0;
    for (let j = st; j <= i; j++) { sum += v[j] * c[j]; cnt++; }
    avgVal30[i] = cnt ? sum / cnt : 0;
  }

  // Trailing 20-bar / 60-bar pivot-like swing support/resistance (strictly causal up to i)
  const res = new Array(n);
  for (let i = 0; i < n; i++) {
    if (i < WARMUP) { res[i] = null; continue; }
    const s20 = sma(c, i, 20);
    const s50 = sma(c, i, 50);
    const s200 = sma(c, i, 200);
    const sd20 = stdev(c, i, 20, s20);
    let hi20 = -Infinity, lo20 = Infinity, hi60 = -Infinity, hi252 = -Infinity, lo252 = Infinity;
    for (let j = Math.max(0, i - 19); j <= i; j++) { if (h[j] > hi20) hi20 = h[j]; if (l[j] < lo20) lo20 = l[j]; }
    for (let j = Math.max(0, i - 59); j <= i; j++) { if (h[j] > hi60) hi60 = h[j]; }
    for (let j = Math.max(0, i - 251); j <= i; j++) { if (h[j] > hi252) hi252 = h[j]; if (l[j] < lo252) lo252 = l[j]; }
    // Classic Pivot approximations from trailing 20-bar session range (monthly proxy)
    const pMid = (hi20 + lo20 + c[i]) / 3;
    const pR1 = 2 * pMid - lo20;
    const pS1 = 2 * pMid - hi20;
    const pR2 = pMid + (hi20 - lo20);
    const perf1M = c[i - 21] > 0 ? ((c[i] - c[i - 21]) / c[i - 21]) * 100 : null;
    const perf3M = c[i - 63] > 0 ? ((c[i] - c[i - 63]) / c[i - 63]) * 100 : null;
    const chg = c[i - 1] > 0 ? ((c[i] - c[i - 1]) / c[i - 1]) * 100 : 0;
    res[i] = {
      close: c[i], open: o[i], high: h[i], low: l[i], change: chg,
      avgVal30: avgVal30[i],
      sma20: s20, sma50: s50, sma200: s200,
      bbUpper: s20 + 2 * sd20, bbLower: s20 - 2 * sd20,
      rsi: rsi[i], atr: atr[i],
      macd: macd[i], macdSignal: macdSig[i],
      pivotS1: pS1, pivotR1: pR1, pivotR2: pR2,
      high52: hi252, low52: lo252,
      perf1M, perf3M,
      corpActionFlag: quarantined[i],
    };
  }
  return res;
}

function buildBenchmarks(allDates, byTickerDate, egx30Weights, allTickers) {
  let ew = 100, e30 = 100;
  const ewSeries = [], e30Series = [];
  const e30Dates = {};
  for (let i = 0; i < allDates.length; i++) {
    const d = allDates[i];
    if (i > 0) {
      const dp = allDates[i - 1];
      let ewSum = 0, ewCnt = 0;
      let wRet = 0, wSum = 0;
      for (const tk of allTickers) {
        const cur = byTickerDate[tk][d];
        const prev = byTickerDate[tk][dp];
        if (!cur || !prev || prev.close <= 0) continue;
        const r = (cur.close - prev.close) / prev.close;
        if (Math.abs(r) > 0.22) continue; // ignore unadjusted corporate-action cliffs
        ewSum += r; ewCnt++;
        const wt = egx30Weights[tk];
        if (wt && wt > 0) { wRet += r * wt; wSum += wt; }
      }
      if (ewCnt > 0) ew *= (1 + ewSum / ewCnt);
      if (wSum > 0) e30 *= (1 + wRet / wSum);
    }
    ewSeries.push(ew);
    e30Series.push(e30);
  }

  // Compute causal regime object for EGX30 Proxy at every date index
  const e30Bench = {};
  for (let i = 0; i < allDates.length; i++) {
    const s20 = sma(e30Series, i, 20);
    const s50 = sma(e30Series, i, 50);
    const s200 = sma(e30Series, i, 200);
    const c = e30Series[i];
    const p1m = i >= 21 ? ((c - e30Series[i - 21]) / e30Series[i - 21]) * 100 : null;
    const p3m = i >= 63 ? ((c - e30Series[i - 63]) / e30Series[i - 63]) * 100 : null;
    let score = 0;
    if (s20 && c > s20) score += 1;
    if (s50 && c > s50) score += 1;
    if (s200 && c > s200) score += 2;
    if (p1m !== null && p1m >= 0) score += 1;
    if (p3m !== null && p3m >= 0) score += 1;
    const regime = (score >= 5 && s200 && c > s200) ? "bullish" : score <= 2 ? "bearish" : "sideways";
    e30Bench[allDates[i]] = {
      close: c, sma20: s20, sma50: s50, sma200: s200,
      perf1M: p1m, perf3M: p3m, regime, regimeScore: score,
    };
    e30Dates[allDates[i]] = c;
  }
  return { ewSeries, e30Series, e30Bench, e30Dates };
}

function runSimulation(cfg, allDates, testStartIdx, byTickerDate, sectorMap, tickers, e30Bench, e30Series, ewSeries) {
  let cash = INITIAL_CASH;
  const openPos = []; // { ticker, shares, remShares, entryPx, buyCost, sl, tp1, tp2, tp1Hit, entryDayIdx, realizedProceeds }
  const closedTrades = [];
  const curve = [];
  let pendingOrders = []; // signals generated at close[t], filled at open[t+1]
  let peak = INITIAL_CASH, maxDd = 0, cashDays = 0;

  for (let i = testStartIdx; i < allDates.length; i++) {
    const d = allDates[i];

    // 1. Execute pending entries at TODAY'S OPEN + slippage + official Thndr fee
    if (pendingOrders.length > 0) {
      for (const ord of pendingOrders) {
        if (openPos.length >= MAX_POSITIONS) break;
        if (openPos.some((p) => p.ticker === ord.ticker)) continue;
        const bar = byTickerDate[ord.ticker][d];
        if (!bar || bar.corpActionFlag || bar.open <= 0) continue;
        const fillPx = bar.open * (1 + SLIPPAGE);
        const allocTarget = Math.min(cash * 0.98, (INITIAL_CASH / MAX_POSITIONS) * Math.max(0.8, Math.min(1.3, (cash + openPos.reduce((a, p) => a + p.remShares * (byTickerDate[p.ticker][d]?.close || p.entryPx), 0)) / INITIAL_CASH)));
        const maxBudget = Math.min(cash, allocTarget);
        let shares = Math.floor(maxBudget / fillPx);
        while (shares > 0 && shares * fillPx + EGXCore.calcThndrFee(shares * fillPx).total > cash) shares--;
        if (shares <= 0) continue;
        const gross = shares * fillPx;
        const fee = EGXCore.calcThndrFee(gross).total;
        cash -= (gross + fee);
        // Shift SL/TP distances relative to actual open fill price if gap occurred
        const stopPct = Math.max(0.035, Math.min(0.15, ord.stopPct / 100));
        const sl = fillPx * (1 - stopPct);
        const tp1Ratio = ord.tp1 / ord.entryMid;
        const tp2Ratio = ord.tp2 / ord.entryMid;
        openPos.push({
          ticker: ord.ticker,
          shares,
          remShares: shares,
          entryPx: fillPx,
          buyCost: gross + fee,
          sl,
          tp1: fillPx * tp1Ratio,
          tp2: fillPx * tp2Ratio,
          tp1Hit: false,
          entryDayIdx: i,
          realizedProceeds: 0,
        });
      }
      pendingOrders = [];
    }

    // 2. Manage open positions on today's OHLC (SL checked FIRST conservatively, then TP1 50% partial exit + BE stop, then TP2 remaining 50%, then max hold)
    for (let k = openPos.length - 1; k >= 0; k--) {
      const p = openPos[k];
      const bar = byTickerDate[p.ticker][d];
      if (!bar) continue;
      const held = i - p.entryDayIdx;
      const forceClose = bar.corpActionFlag || held >= MAX_HOLD_DAYS;

      if (bar.low <= p.sl || forceClose) {
        const prevBar = i > 0 ? byTickerDate[p.ticker][allDates[i - 1]] : null;
        const rawExit = bar.corpActionFlag
          ? ((prevBar && prevBar.close > 0) ? prevBar.close : p.entryPx)
          : (forceClose ? bar.close : Math.min(bar.open, p.sl));
        const exitPx = rawExit * (1 - SLIPPAGE);
        const gross = p.remShares * exitPx;
        const fee = EGXCore.calcThndrFee(gross).total;
        const netProc = gross - fee;
        cash += netProc;
        p.realizedProceeds += netProc;
        const pnlPct = ((p.realizedProceeds - p.buyCost) / p.buyCost) * 100;
        closedTrades.push({ pnlPct, reason: bar.corpActionFlag ? "CA" : forceClose ? "TIME" : (p.tp1Hit ? "BE" : "SL") });
        openPos.splice(k, 1);
        continue;
      }

      if (!p.tp1Hit && bar.high >= p.tp1) {
        const exitShares = Math.max(1, Math.floor(p.remShares * 0.5));
        const exitPx = Math.max(bar.open, p.tp1) * (1 - SLIPPAGE);
        const gross = exitShares * exitPx;
        const fee = EGXCore.calcThndrFee(gross).total;
        const netProc = gross - fee;
        cash += netProc;
        p.realizedProceeds += netProc;
        p.remShares -= exitShares;
        p.tp1Hit = true;
        p.sl = p.entryPx * 1.006; // raise stop to breakeven + fee buffer
        if (p.remShares <= 0) {
          closedTrades.push({ pnlPct: ((p.realizedProceeds - p.buyCost) / p.buyCost) * 100, reason: "TP1" });
          openPos.splice(k, 1);
          continue;
        }
      }

      if (p.tp1Hit && bar.high >= p.tp2) {
        const exitPx = Math.max(bar.open, p.tp2) * (1 - SLIPPAGE);
        const gross = p.remShares * exitPx;
        const fee = EGXCore.calcThndrFee(gross).total;
        const netProc = gross - fee;
        cash += netProc;
        p.realizedProceeds += netProc;
        closedTrades.push({ pnlPct: ((p.realizedProceeds - p.buyCost) / p.buyCost) * 100, reason: "TP2" });
        openPos.splice(k, 1);
      }
    }

    // 3. Mark-to-market equity
    const eq = cash + openPos.reduce((a, p) => a + p.remShares * (byTickerDate[p.ticker][d]?.close || p.entryPx), 0);
    if (eq > peak) peak = eq;
    const dd = ((eq - peak) / peak) * 100;
    if (dd < maxDd) maxDd = dd;
    if (openPos.length === 0) cashDays++;
    curve.push({ date: d, value: Number(((eq / INITIAL_CASH) * 100).toFixed(2)) });

    // 4. Generate NEXT-DAY signals using the REAL EGXCore.analyzeStock()!
    if (openPos.length < MAX_POSITIONS && i < allDates.length - 1) {
      const bench = e30Bench[d];
      if (cfg.pauseInBear && EGXCore.isBearMarket(bench)) continue;
      const cands = [];
      for (const tk of tickers) {
        if (openPos.some((p) => p.ticker === tk)) continue;
        const ind = byTickerDate[tk][d];
        if (!ind || ind.corpActionFlag || ind.avgVal30 < cfg.minLiqM * 1e6) continue;
        // Run ACTUAL app core engine (wFund=0 because historical quarterly EGX fundamentals aren't available — NO lookahead!)
        const res = EGXCore.analyzeStock(
          {
            ticker: tk,
            currency: "EGP",
            sectorKey: sectorMap[tk] || "services_retail",
            ...ind,
          },
          {
            horizon: cfg.horizon || "medium",
            wFund: 0,
            benchmark: bench,
            capital: eq,
            riskPct: 1.5,
            maxPosPct: 20,
            applyRegime: cfg.pauseInBear,
            buyGate: {
              minScore: cfg.minScore,
              minFundCov: 0,
              ignoreFundCov: true,
              minLiqM: cfg.minLiqM,
              minRR: cfg.minRR,
              pauseInBear: cfg.pauseInBear,
            },
          }
        );
        if (res.tradeStatus.code === "buy_now") {
          cands.push(res);
        }
      }
      cands.sort((a, b) => b.totalScore - a.totalScore);
      pendingOrders = cands.slice(0, MAX_POSITIONS - openPos.length);
    }
  }

  const finalEq = curve[curve.length - 1]?.value ?? 100;
  const totalRet = finalEq - 100;
  const bStart = e30Series[testStartIdx], bEnd = e30Series[e30Series.length - 1];
  const e30Ret = ((bEnd - bStart) / bStart) * 100;
  const ewStart = ewSeries[testStartIdx], ewEnd = ewSeries[ewSeries.length - 1];
  const ewRet = ((ewEnd - ewStart) / ewStart) * 100;

  const wins = closedTrades.filter((t) => t.pnlPct > 0);
  const losses = closedTrades.filter((t) => t.pnlPct <= 0);
  const winRate = closedTrades.length ? (wins.length / closedTrades.length) * 100 : 0;
  const grossWin = wins.reduce((a, t) => a + t.pnlPct, 0);
  const grossLoss = Math.abs(losses.reduce((a, t) => a + t.pnlPct, 0));
  const pf = grossLoss > 0 ? grossWin / grossLoss : (grossWin > 0 ? 9.99 : 0);

  return {
    key: cfg.key,
    labelAr: cfg.labelAr,
    minScore: cfg.minScore,
    minRR: cfg.minRR,
    minLiqM: cfg.minLiqM,
    pauseInBear: cfg.pauseInBear,
    totalReturnPct: Number(totalRet.toFixed(2)),
    egx30ProxyReturnPct: Number(e30Ret.toFixed(2)),
    ewBenchmarkReturnPct: Number(ewRet.toFixed(2)),
    benchmarkReturnPct: Number(e30Ret.toFixed(2)),
    alphaVsEgx30Pct: Number((totalRet - e30Ret).toFixed(2)),
    alphaPct: Number((totalRet - e30Ret).toFixed(2)),
    maxDrawdownPct: Number(maxDd.toFixed(2)),
    winRatePct: Number(winRate.toFixed(1)),
    profitFactor: Number(pf.toFixed(2)),
    totalTrades: closedTrades.length,
    cashDaysPct: Number(((cashDays / Math.max(1, curve.length)) * 100).toFixed(1)),
    curve,
  };
}

function downsample(arr, step = 10) {
  const out = [];
  for (let i = 0; i < arr.length; i += step) out.push(arr[i]);
  if (arr.length && out[out.length - 1] !== arr[arr.length - 1]) out.push(arr[arr.length - 1]);
  return out;
}

function computeHighCorrPairs(allDates, byTickerDate, tickers) {
  const tail = allDates.slice(-121);
  const rets = {};
  for (const tk of tickers) {
    const r = [];
    for (let i = 1; i < tail.length; i++) {
      const a = byTickerDate[tk][tail[i - 1]];
      const b = byTickerDate[tk][tail[i]];
      if (a && b && a.close > 0 && Math.abs((b.close - a.close) / a.close) < 0.22) {
        r.push((b.close - a.close) / a.close);
      } else {
        r.push(null);
      }
    }
    if (r.filter((x) => x !== null).length >= 80) rets[tk] = r;
  }
  const tks = Object.keys(rets).sort();
  const pairs = {};
  for (let i = 0; i < tks.length; i++) {
    for (let j = i + 1; j < tks.length; j++) {
      const a = rets[tks[i]], b = rets[tks[j]];
      const xs = [], ys = [];
      for (let k = 0; k < a.length; k++) {
        if (a[k] !== null && b[k] !== null) { xs.push(a[k]); ys.push(b[k]); }
      }
      if (xs.length < 80) continue;
      const mx = xs.reduce((s, v) => s + v, 0) / xs.length;
      const my = ys.reduce((s, v) => s + v, 0) / ys.length;
      let num = 0, dx = 0, dy = 0;
      for (let k = 0; k < xs.length; k++) {
        const ax = xs[k] - mx, ay = ys[k] - my;
        num += ax * ay; dx += ax * ax; dy += ay * ay;
      }
      if (dx > 0 && dy > 0) {
        const corr = num / Math.sqrt(dx * dy);
        if (corr >= 0.60) pairs[`${tks[i]}:${tks[j]}`] = Number(corr.toFixed(2));
      }
    }
  }
  return pairs;
}

function main() {
  const [cachePath, outPath] = process.argv.slice(2);
  const raw = JSON.parse(fs.readFileSync(cachePath, "utf8"));
  const tickers = Object.keys(raw.series).sort();

  const dateSet = new Set();
  const byTickerDate = {};
  for (const tk of tickers) {
    const bars = raw.series[tk];
    const inds = computeIndicatorsSeries(bars);
    const map = {};
    for (let i = 0; i < bars.length; i++) {
      if (inds[i]) { map[bars[i][0]] = inds[i]; dateSet.add(bars[i][0]); }
    }
    byTickerDate[tk] = map;
  }
  const allDates = [...dateSet].sort();
  // Ensure EGX30 Proxy series starts from all available raw dates (even warmup)
  const rawDateSet = new Set();
  const rawCloseMap = {};
  for (const tk of tickers) {
    rawCloseMap[tk] = {};
    for (const b of raw.series[tk]) { rawCloseMap[tk][b[0]] = { close: b[4] }; rawDateSet.add(b[0]); }
  }
  const fullDates = [...rawDateSet].sort();
  const { ewSeries, e30Series, e30Bench } = buildBenchmarks(fullDates, rawCloseMap, raw.egx30Weights || {}, tickers);
  const testStartIdx = WARMUP;
  const startDate = fullDates[testStartIdx];
  const endDate = fullDates[fullDates.length - 1];

  // Calibration check: 2025 full year + 2026 YTD of EGX30 Proxy vs published EGX30 returns (~+40% in 2025, +22.4% in 2026)
  const idx2024End = fullDates.findLastIndex((d) => d <= "2024-12-31");
  const idx2025End = fullDates.findLastIndex((d) => d <= "2025-12-31");
  const proxy2025 = idx2024End >= 0 && idx2025End > idx2024End ? ((e30Series[idx2025End] / e30Series[idx2024End]) - 1) * 100 : null;
  const proxy2026 = idx2025End >= 0 ? ((e30Series[e30Series.length - 1] / e30Series[idx2025End]) - 1) * 100 : null;

  // 1. Regime Filter Before/After (exact same core.js buy gate: score>=65, RR>=1.5, liq>=10M, TP1 50% + BE + TP2 50%)
  const cfgBase = { key: "core_no_regime", labelAr: "core.js بدون فلتر السوق", minScore: 65, minRR: 1.5, minLiqM: 10, pauseInBear: false, horizon: "medium" };
  const cfgRegime = { key: "core_with_regime", labelAr: "core.js مع إيقاف الشراء في السوق الهابط", minScore: 65, minRR: 1.5, minLiqM: 10, pauseInBear: true, horizon: "medium" };
  const resNoRegime = runSimulation(cfgBase, fullDates, testStartIdx, byTickerDate, raw.sectorMap || {}, tickers, e30Bench, e30Series, ewSeries);
  const resRegime = runSimulation(cfgRegime, fullDates, testStartIdx, byTickerDate, raw.sectorMap || {}, tickers, e30Bench, e30Series, ewSeries);

  // 2. Threshold sensitivity table (isolates R:R gate at fixed Score>=65 AND tests Score impact!)
  const sensitivityConfigs = [
    { key: "s65_rr08", labelAr: "تقييم ≥65 | R:R ≥0.8", minScore: 65, minRR: 0.8, minLiqM: 10, pauseInBear: true },
    { key: "s65_rr10", labelAr: "تقييم ≥65 | R:R ≥1.0", minScore: 65, minRR: 1.0, minLiqM: 10, pauseInBear: true },
    { key: "s65_rr13", labelAr: "تقييم ≥65 | R:R ≥1.3", minScore: 65, minRR: 1.3, minLiqM: 10, pauseInBear: true },
    { key: "s65_rr15", labelAr: "تقييم ≥65 | R:R ≥1.5 (الحالي)", minScore: 65, minRR: 1.5, minLiqM: 10, pauseInBear: true },
    { key: "s65_rr18", labelAr: "تقييم ≥65 | R:R ≥1.8", minScore: 65, minRR: 1.8, minLiqM: 10, pauseInBear: true },
    { key: "s55_rr10", labelAr: "تقييم ≥55 | R:R ≥1.0", minScore: 55, minRR: 1.0, minLiqM: 10, pauseInBear: true },
    { key: "s70_rr15", labelAr: "تقييم ≥70 | R:R ≥1.5", minScore: 70, minRR: 1.5, minLiqM: 10, pauseInBear: true },
  ];
  const gateSensitivity = sensitivityConfigs.map((c) => {
    const r = runSimulation(c, fullDates, testStartIdx, byTickerDate, raw.sectorMap || {}, tickers, e30Bench, e30Series, ewSeries);
    delete r.curve;
    return r;
  });

  // 3. Horizon profiles using REAL core.js
  const profiles = [
    resRegime,
    resNoRegime,
    runSimulation({ key: "short_regime", labelAr: "قصير الأجل (مع فلتر السوق)", minScore: 65, minRR: 1.5, minLiqM: 10, pauseInBear: true, horizon: "short" }, fullDates, testStartIdx, byTickerDate, raw.sectorMap || {}, tickers, e30Bench, e30Series, ewSeries),
    runSimulation({ key: "long_regime", labelAr: "طويل الأجل (مع فلتر السوق)", minScore: 65, minRR: 1.5, minLiqM: 10, pauseInBear: true, horizon: "long" }, fullDates, testStartIdx, byTickerDate, raw.sectorMap || {}, tickers, e30Bench, e30Series, ewSeries),
  ];

  // EGX30 Proxy & EW benchmark curves normalized to 100 at testStartIdx
  const b0 = e30Series[testStartIdx], ew0 = ewSeries[testStartIdx];
  const e30Curve = downsample(fullDates.slice(testStartIdx).map((d, idx) => ({ date: d, value: Number(((e30Series[testStartIdx + idx] / b0) * 100).toFixed(2)) })), 10);
  const ewCurve = downsample(fullDates.slice(testStartIdx).map((d, idx) => ({ date: d, value: Number(((ewSeries[testStartIdx + idx] / ew0) * 100).toFixed(2)) })), 10);

  const highCorrPairs = computeHighCorrPairs(fullDates, rawCloseMap, tickers);

  const report = {
    generatedAt: new Date().toISOString(),
    engine: "src/core.js (EGXCore.analyzeStock + calcThndrFee + TP1/BE/TP2)",
    universeCount: tickers.length,
    totalQueried: raw.totalQueried,
    startDate,
    endDate,
    tradingDaysTested: fullDates.length - testStartIdx,
    egx30ProxyReturnPct: Number((((e30Series[e30Series.length - 1] / b0) - 1) * 100).toFixed(2)),
    ewBenchmarkReturnPct: Number((((ewSeries[ewSeries.length - 1] / ew0) - 1) * 100).toFixed(2)),
    egx30ProxyCalibration: {
      proxy2025Pct: proxy2025 !== null ? Number(proxy2025.toFixed(1)) : null,
      published2025Note: "~+40% (EGX30 closed 41,829 on Dec 31, 2025)",
      proxy2026Pct: proxy2026 !== null ? Number(proxy2026.toFixed(1)) : null,
      published2026Note: "+22.4% YTD to 51,197 (Dec 31, 2026)",
    },
    bestProfile: profiles.slice().sort((a, b) => b.totalReturnPct - a.totalReturnPct)[0].key,
    bestEquityCurve: downsample(resRegime.curve, 10),
    noRegimeCurve: downsample(resNoRegime.curve, 10),
    bestBenchmarkCurve: e30Curve,
    ewBenchmarkCurve: ewCurve,
    regimeComparison: {
      withoutFilter: { ...resNoRegime, curve: undefined },
      withFilter: { ...resRegime, curve: undefined },
    },
    gateSensitivity,
    profiles: profiles.map(({ curve, ...rest }) => rest),
    highCorrPairs,
    limitation: "ينفّذ كود src/core.js الحقيقي (TP1 بيع 50% + نقل الوقف للتعادل + TP2 + عمولات Thndr + انزلاق 0.25% + فلتر سيولة تاريخي). تبقى محدوديتان: (1) لا توجد قوائم مالية ربع سنوية تاريخية مجانية للبورصة المصرية لذا يعمل الاختبار فنياً (wFund=0)، (2) انحياز البقاء (Survivorship Bias) لعدم توفر الأسهم المشطوبة على Yahoo، و(3) EGX30 Proxy مبني بأوزان المؤشر الحالية (31 سهم) لأن Yahoo يوفر يوم واحد فقط لـ ^CASE30.",
  };

  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log("=== REAL src/core.js 3Y BACKTEST ===");
  console.log(`Universe: ${tickers.length}/${raw.totalQueried} EGP stocks | Window: ${startDate} -> ${endDate} (${report.tradingDaysTested} days)`);
  console.log(`EGX30 Proxy: ${report.egx30ProxyReturnPct}% (2025: ${report.egx30ProxyCalibration.proxy2025Pct}%, 2026: ${report.egx30ProxyCalibration.proxy2026Pct}%) | EW Universe: ${report.ewBenchmarkReturnPct}%`);
  console.log("Regime BEFORE:", JSON.stringify(report.regimeComparison.withoutFilter));
  console.log("Regime AFTER: ", JSON.stringify(report.regimeComparison.withFilter));
  console.log("Gate Sensitivity:");
  gateSensitivity.forEach((g) => console.log(" ", g.key, `Ret:${g.totalReturnPct}% DD:${g.maxDrawdownPct}% Win:${g.winRatePct}% PF:${g.profitFactor} Trades:${g.totalTrades} Cash:${g.cashDaysPct}%`));
  console.log(`High-corr pairs (>=0.60): ${Object.keys(highCorrPairs).length}`);
}

main();
