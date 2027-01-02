#!/usr/bin/env node
/**
 * Honest Historical Backtest: Trend Following vs EGX30 Weighted Proxy vs Base Methodology (core.js)
 *
 * Strict mathematical honesty & zero lookahead:
 * - Clean EGX dataset: /tmp/egx_max_ohlcv.json (bars >= 2012-01-01; excludes corrupted 2005-2011 Yahoo jumps)
 * - Mandatory >= 300 clean warm-up sessions BEFORE any Trend Following signal (ticker & index)
 * - NO SMA200 anywhere in Trend Following (strictly EMA20, EMA50, EMA100, Wilder ATR14, High55, avgVol20Before)
 * - Exact 7 Trend Following entry rules (evaluated on Close[t], executed Next-Day Open[t+1]):
 *     1. Close > EMA20 > EMA50 > EMA100
 *     2. EMA100 > EMA100(20 sessions ago)
 *     3. Close > High55 (max High of prior 55 sessions excluding bar t)
 *     4. Volume >= 1.5x avgVol20Before (mean Volume of prior 20 sessions excluding bar t)
 *     5. avgVal30 >= 10,000,000 EGP (using rawClose * volume)
 *     6. EGX30 Weighted Proxy Close > Index EMA100 (with >= 300 index sessions)
 *     7. No corporate action quarantine (60 trading days after any >22% jump) & non-zero volume
 * - Exact Trend Following exit rule (NO parameter tuning):
 *     Close[s] <= highestCloseSinceEntry - 3 * ATR14[s], executed Next-Day Open[s+1]
 * - Realistic EGX execution engine matching research/quant_lab.js:
 *     Official Thndr fees (buy & sell), base slippage 0.25%/side & 2x slippage 0.50%/side stress test,
 *     T+2 cash settlement, EGX ±20% limit-up/limit-down lock skips, 5% trailing 20d turnover cap,
 *     corporate action cliff exits neutralized at prevClose.
 *
 * Outputs:
 *   data/trend_backtest.json
 */

const fs = require("fs");
const path = require("path");
const EGXCore = require("../src/core.js");

const ROOT = path.dirname(__dirname);
const DATA_PATH = process.argv[2] || "/tmp/egx_max_ohlcv.json";
const OUT_JSON = path.join(ROOT, "data", "trend_backtest.json");

const INITIAL_CASH = 100000;
const MAX_POS = 5;
const PARTICIPATION_CAP = 0.05;
const MIN_BARS_WARMUP = 300;
const TF_MIN_LIQ_EGP = 10_000_000;
const CLEAN_START = "2012-01-01";

const FULL_PERIOD = ["2014-01-01", "2026-12-31"];
const HOLDOUT_PERIOD = ["2024-02-07", "2026-12-31"];

function sma(arr, end, len) {
  if (end - len + 1 < 0) return null;
  let s = 0;
  for (let i = end - len + 1; i <= end; i++) s += arr[i];
  return s / len;
}

function calcEmaSeries(values, period) {
  const n = values.length;
  const out = new Float64Array(n).fill(NaN);
  if (n < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let prev = sum / period;
  out[period - 1] = prev;
  const k = 2.0 / (period + 1.0);
  for (let i = period; i < n; i++) {
    prev = values[i] * k + prev * (1.0 - k);
    out[i] = prev;
  }
  return out;
}

function buildTickerSeries(rawBars) {
  // Filter to clean >= 2012-01-01 bars (matching REPORT_AR.md exclusion of 2005-2011 Yahoo corruptions)
  const bars = rawBars.filter(
    (b) => b && b.length >= 6 && b[0] >= CLEAN_START && b[1] > 0 && b[2] > 0 && b[3] > 0 && b[4] > 0
  );
  const n = bars.length;
  const dates = new Array(n);
  const o = new Float64Array(n);
  const h = new Float64Array(n);
  const l = new Float64Array(n);
  const c = new Float64Array(n);
  const v = new Float64Array(n);
  const rc = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    dates[i] = bars[i][0];
    o[i] = bars[i][1];
    h[i] = Math.max(bars[i][2], bars[i][3]);
    l[i] = Math.min(bars[i][2], bars[i][3]);
    c[i] = bars[i][4];
    v[i] = Math.max(0, bars[i][5] || 0);
    rc[i] = bars[i][6] && bars[i][6] > 0 ? bars[i][6] : bars[i][4];
  }

  // EMAs (SMA-seeded, identical to scripts/update_trend_data.py)
  const ema20 = calcEmaSeries(c, 20);
  const ema50 = calcEmaSeries(c, 50);
  const ema100 = calcEmaSeries(c, 100);

  // Wilder ATR14 (identical to research/quant_lab.js & scripts/update_trend_data.py)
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

  // Wilder RSI14 & MACD (only needed for BASELINE_CORE_JS comparison)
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
  const macd = new Float64Array(n).fill(NaN);
  const macdSig = new Float64Array(n).fill(NaN);
  if (n > 35) {
    const k12 = 2 / 13, k26 = 2 / 27, k9 = 2 / 10;
    let e12 = c[0], e26 = c[0], es = NaN;
    for (let i = 1; i < n; i++) {
      e12 = c[i] * k12 + e12 * (1 - k12);
      e26 = c[i] * k26 + e26 * (1 - k26);
      const m = e12 - e26;
      if (i >= 26) {
        macd[i] = m;
        es = Number.isNaN(es) ? m : m * k9 + es * (1 - k9);
        macdSig[i] = es;
      }
    }
  }

  // Corporate action cliff (>22%) & 60-trading-day quarantine
  const jump = new Uint8Array(n);
  const quar = new Uint8Array(n);
  let qr = 0;
  for (let i = 1; i < n; i++) {
    const ret = c[i - 1] > 0 ? Math.abs((c[i] - c[i - 1]) / c[i - 1]) : 0;
    if (ret > 0.22) { jump[i] = 1; qr = 60; }
    if (qr > 0) { quar[i] = 1; qr--; }
  }

  const map = new Map();
  for (let i = 1; i < n; i++) {
    const prevC = c[i - 1];
    const chgPct = prevC > 0 ? ((c[i] - prevC) / prevC) * 100 : 0;
    const lockUp = chgPct >= 19.5 && o[i] >= h[i] * 0.999 && h[i] <= l[i] * 1.001;
    const lockDn = chgPct <= -19.5 && o[i] <= l[i] * 1.001 && h[i] <= l[i] * 1.001;

    // Prior 55-bar High strictly excluding bar i
    let high55 = null;
    if (i >= 55) {
      let mx = -Infinity;
      for (let j = i - 55; j <= i - 1; j++) if (h[j] > mx) mx = h[j];
      high55 = mx;
    }

    // Prior 20-bar avg volume strictly excluding bar i
    let avgVol20Before = null;
    if (i >= 20) {
      let vs = 0;
      for (let j = i - 20; j <= i - 1; j++) vs += v[j];
      avgVol20Before = vs / 20.0;
    }

    // Trailing 20d & 30d rawClose * volume EGP turnover
    let avgVal20 = 0, avgVal30 = 0;
    if (i >= 19) {
      let s20 = 0;
      for (let j = i - 19; j <= i; j++) s20 += v[j] * rc[j];
      avgVal20 = s20 / 20.0;
    }
    if (i >= 29) {
      let s30 = 0;
      for (let j = i - 29; j <= i; j++) s30 += v[j] * rc[j];
      avgVal30 = s30 / 30.0;
    }

    // Core.js indicators (only populated when i >= 210 for BASELINE_CORE_JS parity)
    let coreInd = null;
    if (i >= 210) {
      const s20 = sma(c, i, 20), s50 = sma(c, i, 50), s200 = sma(c, i, 200);
      let sd20 = 0;
      for (let j = i - 19; j <= i; j++) { const d = c[j] - s20; sd20 += d * d; }
      sd20 = Math.sqrt(sd20 / 20);
      let hi20 = -Infinity, lo20 = Infinity, hi252 = -Infinity, lo252 = Infinity;
      for (let j = i - 20; j <= i - 1; j++) { if (h[j] > hi20) hi20 = h[j]; if (l[j] < lo20) lo20 = l[j]; }
      for (let j = Math.max(0, i - 251); j <= i; j++) { if (h[j] > hi252) hi252 = h[j]; if (l[j] < lo252) lo252 = l[j]; }
      const pMid = (hi20 + lo20 + c[i]) / 3;
      coreInd = {
        sma20: s20, sma50: s50, sma200: s200,
        bbUpper: s20 + 2 * sd20, bbLower: s20 - 2 * sd20,
        pivotS1: 2 * pMid - hi20, pivotR1: 2 * pMid - lo20, pivotR2: pMid + (hi20 - lo20),
        high52: hi252, low52: lo252,
        rsi: Number.isNaN(rsi[i]) ? null : rsi[i],
        macd: Number.isNaN(macd[i]) ? null : macd[i],
        macdSignal: Number.isNaN(macdSig[i]) ? null : macdSig[i],
        perf1M: c[i - 21] > 0 ? ((c[i] - c[i - 21]) / c[i - 21]) * 100 : 0,
        perf3M: c[i - 63] > 0 ? ((c[i] - c[i - 63]) / c[i - 63]) * 100 : 0,
      };
    }

    map.set(dates[i], {
      barsCount: i + 1,
      o: o[i], h: h[i], l: l[i], c: c[i], prevC, v: v[i], chgPct,
      ema20: Number.isNaN(ema20[i]) ? null : ema20[i],
      ema50: Number.isNaN(ema50[i]) ? null : ema50[i],
      ema100: Number.isNaN(ema100[i]) ? null : ema100[i],
      ema100Prev20: i >= 20 && !Number.isNaN(ema100[i - 20]) ? ema100[i - 20] : null,
      atr14: Number.isNaN(atr[i]) ? null : atr[i],
      high55,
      avgVol20Before,
      avgVal20,
      avgVal30,
      jump: !!jump[i],
      quar: !!quar[i],
      lockUp,
      lockDn,
      zeroVol: v[i] <= 0,
      coreInd,
    });
  }
  return map;
}

function buildMarketContext(allDates, maps, tickers, egx30Weights) {
  let e30 = 100;
  const e30Arr = new Float64Array(allDates.length);
  for (let i = 0; i < allDates.length; i++) {
    const d = allDates[i];
    if (i > 0) {
      let wRet = 0, wSum = 0;
      for (const tk of tickers) {
        const cur = maps[tk].get(d);
        if (!cur || cur.jump || cur.prevC <= 0) continue;
        const r = (cur.c - cur.prevC) / cur.prevC;
        if (Math.abs(r) > 0.22) continue;
        const wt = egx30Weights[tk];
        if (wt && wt > 0) {
          wRet += r * wt;
          wSum += wt;
        }
      }
      if (wSum > 0) e30 *= 1 + wRet / wSum;
    }
    e30Arr[i] = e30;
  }

  const ema100 = calcEmaSeries(e30Arr, 100);
  const mkt = new Map();
  for (let i = 0; i < allDates.length; i++) {
    mkt.set(allDates[i], {
      barsCount: i + 1,
      close: e30Arr[i],
      ema100: Number.isNaN(ema100[i]) ? null : ema100[i],
      aboveEma100: i + 1 >= MIN_BARS_WARMUP && !Number.isNaN(ema100[i]) && e30Arr[i] > ema100[i],
    });
  }
  return mkt;
}

function summarizeTrades(trades) {
  const wins = trades.filter((t) => t.pnlPct > 0);
  const losses = trades.filter((t) => t.pnlPct <= 0);
  const gw = wins.reduce((a, t) => a + t.pnlPct, 0);
  const gl = Math.abs(losses.reduce((a, t) => a + t.pnlPct, 0));
  const pf = gl > 0 ? gw / gl : (gw > 0 ? 9.99 : 0);
  const winRatePct = trades.length ? (wins.length / trades.length) * 100 : 0;
  const avgWinPct = wins.length ? gw / wins.length : 0;
  const avgLossPct = losses.length ? -gl / losses.length : 0;
  return {
    trades: trades.length,
    winRatePct: Number(winRatePct.toFixed(1)),
    profitFactor: Number(pf.toFixed(2)),
    avgWinPct: Number(avgWinPct.toFixed(2)),
    avgLossPct: Number(avgLossPct.toFixed(2)),
  };
}

function runTrendFollowing(allDates, windowRange, maps, tickers, mkt, slippage) {
  const [dStart, dEnd] = windowRange;
  let cash = INITIAL_CASH;
  const unsettled = []; // { unlockIdx, amount }
  const openPos = [];
  const closed = [];
  let pendingBuys = [];
  let caExits = 0, limitSkips = 0;
  let peak = INITIAL_CASH, maxDd = 0, cashDays = 0;
  let days = 0;

  // Per-year equity & intra-year drawdown tracking
  const yrEq = {};
  let prevEq = INITIAL_CASH;

  for (let i = 0; i < allDates.length; i++) {
    const d = allDates[i];
    if (d < dStart || d > dEnd) continue;
    days++;

    // 0. Settle T+2 cash proceeds
    for (let u = unsettled.length - 1; u >= 0; u--) {
      if (i >= unsettled[u].unlockIdx) {
        cash += unsettled[u].amount;
        unsettled.splice(u, 1);
      }
    }

    // 1. Execute queued next-day OPEN exits (from previous close trailing stop trigger)
    for (let k = openPos.length - 1; k >= 0; k--) {
      const p = openPos[k];
      if (!p.exitNextOpen) continue;
      const bar = maps[p.ticker].get(d);
      if (!bar || bar.lockDn || bar.zeroVol) {
        if (bar && (bar.lockDn || bar.zeroVol)) limitSkips++;
        continue;
      }
      const rawExit = bar.jump ? bar.prevC : bar.o;
      const exitPx = rawExit * (1 - slippage);
      const gross = p.rem * exitPx;
      const fee = EGXCore.calcThndrFee(gross).total;
      unsettled.push({ unlockIdx: i + 2, amount: gross - fee });
      p.realized += gross - fee;
      closed.push({
        ticker: p.ticker,
        entryDate: p.entryDate,
        exitDate: d,
        pnlPct: ((p.realized - p.cost) / p.cost) * 100,
        reason: bar.jump ? "CA" : "TRAIL_3ATR",
        heldDays: i - p.entryIdx,
      });
      if (bar.jump) caExits++;
      openPos.splice(k, 1);
    }

    // 2. Execute pending buys at OPEN + slippage + 5% turnover cap + T+2 available cash
    if (pendingBuys.length > 0) {
      const totalEqNow =
        cash +
        unsettled.reduce((a, u) => a + u.amount, 0) +
        openPos.reduce((a, p) => a + p.rem * (maps[p.ticker].get(d)?.c || p.entryPx), 0);
      for (const ord of pendingBuys) {
        if (openPos.length >= MAX_POS) break;
        if (openPos.some((p) => p.ticker === ord.ticker)) continue;
        const bar = maps[ord.ticker].get(d);
        if (!bar || bar.quar || bar.zeroVol || bar.lockUp) {
          limitSkips++;
          continue;
        }
        const fillPx = bar.o * (1 + slippage);
        const targetVal = totalEqNow / MAX_POS;
        const capByLiq = bar.avgVal20 * PARTICIPATION_CAP;
        const budget = Math.min(cash * 0.995, targetVal, capByLiq > 0 ? capByLiq : targetVal);
        let sh = Math.floor(budget / fillPx);
        while (sh > 0 && sh * fillPx + EGXCore.calcThndrFee(sh * fillPx).total > cash) sh--;
        if (sh <= 0) continue;
        const gross = sh * fillPx;
        const fee = EGXCore.calcThndrFee(gross).total;
        cash -= gross + fee;
        openPos.push({
          ticker: ord.ticker,
          rem: sh,
          entryPx: fillPx,
          cost: gross + fee,
          highestClose: bar.c, // initialized to close of entry session (checked at EOD below)
          entryIdx: i,
          entryDate: d,
          realized: 0,
          exitNextOpen: false,
        });
      }
      pendingBuys = [];
    }

    // 3. End-of-day position management (CA cliff check + trailing stop check for NEXT-DAY OPEN)
    for (let k = openPos.length - 1; k >= 0; k--) {
      const p = openPos[k];
      const bar = maps[p.ticker].get(d);
      if (!bar) continue;
      if (bar.lockDn || bar.zeroVol) {
        limitSkips++;
        continue;
      }

      // Corporate action cliff exit neutralized at prevC
      if (bar.jump) {
        const exitPx = bar.prevC * (1 - slippage);
        const gross = p.rem * exitPx;
        const fee = EGXCore.calcThndrFee(gross).total;
        unsettled.push({ unlockIdx: i + 2, amount: gross - fee });
        p.realized += gross - fee;
        closed.push({
          ticker: p.ticker,
          entryDate: p.entryDate,
          exitDate: d,
          pnlPct: ((p.realized - p.cost) / p.cost) * 100,
          reason: "CA",
          heldDays: i - p.entryIdx,
        });
        caExits++;
        openPos.splice(k, 1);
        continue;
      }

      // Update highestCloseSinceEntry and test EXACT exit rule:
      // Close <= highestCloseSinceEntry - 3 * ATR14  -> execute NEXT-DAY OPEN
      if (bar.c > p.highestClose) p.highestClose = bar.c;
      if (bar.atr14 !== null && bar.c <= p.highestClose - 3.0 * bar.atr14) {
        p.exitNextOpen = true;
      }
    }

    // 4. Mark-to-market equity & per-year drawdown
    const eq =
      cash +
      unsettled.reduce((a, u) => a + u.amount, 0) +
      openPos.reduce((a, p) => a + p.rem * (maps[p.ticker].get(d)?.c || p.entryPx), 0);
    if (eq > peak) peak = eq;
    const dd = ((eq - peak) / peak) * 100;
    if (dd < maxDd) maxDd = dd;
    if (openPos.length === 0) cashDays++;

    const yr = d.slice(0, 4);
    if (!yrEq[yr]) {
      yrEq[yr] = { startEq: prevEq, peakEq: Math.max(prevEq, eq), maxDd: 0, endEq: eq };
    }
    const yObj = yrEq[yr];
    if (eq > yObj.peakEq) yObj.peakEq = eq;
    const yDd = ((eq - yObj.peakEq) / yObj.peakEq) * 100;
    if (yDd < yObj.maxDd) yObj.maxDd = yDd;
    yObj.endEq = eq;
    prevEq = eq;

    // 5. Generate NEXT-DAY entry signals on Close[i] using EXACT 7 Trend Following rules
    const m = mkt.get(d);
    if (openPos.length < MAX_POS && m && m.aboveEma100) {
      const cands = [];
      for (const tk of tickers) {
        if (openPos.some((p) => p.ticker === tk)) continue;
        const ind = maps[tk].get(d);
        if (!ind) continue;
        // Strict >= 300 warm-up bars
        if (ind.barsCount < MIN_BARS_WARMUP) continue;
        // Rule 7: No corporate action quarantine & non-zero volume
        if (ind.quar || ind.zeroVol) continue;
        // Rule 5: Liquidity >= 10M EGP
        if (ind.avgVal30 < TF_MIN_LIQ_EGP) continue;
        // Rule 1: Close > EMA20 > EMA50 > EMA100
        if (
          ind.ema20 === null || ind.ema50 === null || ind.ema100 === null ||
          !(ind.c > ind.ema20 && ind.ema20 > ind.ema50 && ind.ema50 > ind.ema100)
        ) continue;
        // Rule 2: EMA100 rising vs 20 sessions ago
        if (ind.ema100Prev20 === null || !(ind.ema100 > ind.ema100Prev20)) continue;
        // Rule 3: Close > High55 (prior 55 sessions excluding bar i)
        if (ind.high55 === null || !(ind.c > ind.high55)) continue;
        // Rule 4: Volume >= 1.5x avgVol20Before (prior 20 sessions excluding bar i)
        if (ind.avgVol20Before === null || ind.avgVol20Before <= 0 || !(ind.v >= 1.5 * ind.avgVol20Before)) continue;
        // Require valid ATR14
        if (ind.atr14 === null || ind.atr14 <= 0) continue;

        const volRatio = ind.v / ind.avgVol20Before;
        cands.push({ ticker: tk, volRatio });
      }
      // Deterministic parameter-free ranking by volume expansion ratio
      cands.sort((a, b) => b.volRatio - a.volRatio || a.ticker.localeCompare(b.ticker));
      pendingBuys = cands.slice(0, MAX_POS - openPos.length);
    }
  }

  const netRet = ((prevEq / INITIAL_CASH) - 1) * 100;
  const yrs = Math.max(0.1, days / 245);
  const cagr = (Math.pow(Math.max(0.01, prevEq / INITIAL_CASH), 1 / yrs) - 1) * 100;
  const stats = summarizeTrades(closed);

  // Build detailed year-by-year breakdown
  const yearly = {};
  for (const yr of Object.keys(yrEq).sort()) {
    const yObj = yrEq[yr];
    const yrTrades = closed.filter((t) => t.exitDate.slice(0, 4) === yr);
    const ts = summarizeTrades(yrTrades);
    yearly[yr] = {
      returnPct: Number((((yObj.endEq / yObj.startEq) - 1) * 100).toFixed(2)),
      maxDdPct: Number(yObj.maxDd.toFixed(2)),
      trades: ts.trades,
      winRatePct: ts.winRatePct,
      profitFactor: ts.profitFactor,
      avgWinPct: ts.avgWinPct,
      avgLossPct: ts.avgLossPct,
    };
  }

  return {
    id: slippage <= 0.003 ? "TREND_FOLLOWING_1X" : "TREND_FOLLOWING_2X",
    label: slippage <= 0.003
      ? "Trend Following (EMA20/50/100 + High55 + Vol>=1.5x + Trail 3xATR) — 1x Slippage (0.25%)"
      : "Trend Following (EMA20/50/100 + High55 + Vol>=1.5x + Trail 3xATR) — 2x Slippage (0.50%)",
    slippagePct: Number((slippage * 100).toFixed(2)),
    netRetPct: Number(netRet.toFixed(2)),
    cagrPct: Number(cagr.toFixed(2)),
    maxDdPct: Number(maxDd.toFixed(2)),
    profitFactor: stats.profitFactor,
    winRatePct: stats.winRatePct,
    avgWinPct: stats.avgWinPct,
    avgLossPct: stats.avgLossPct,
    trades: stats.trades,
    openAtEnd: openPos.length,
    caExits,
    limitSkips,
    cashPct: Number(((cashDays / Math.max(1, days)) * 100).toFixed(1)),
    avgHoldDays: closed.length ? Number((closed.reduce((a, t) => a + t.heldDays, 0) / closed.length).toFixed(1)) : 0,
    yearly,
  };
}

function runBaselineCore(allDates, windowRange, maps, tickers, mkt, sectorMap, slippage) {
  // Exact BASELINE_CORE_JS conventions from research/run_holdout_once.js (maxHold=30, riskPct=1.5, maxPosPct=20, minLiqM=5)
  const [dStart, dEnd] = windowRange;
  const minLiq = 5e6;
  const maxHold = 30;
  let cash = INITIAL_CASH;
  const unsettled = [];
  const openPos = [];
  const closed = [];
  let pendingBuys = [];
  let caExits = 0, limitSkips = 0, cashDays = 0;
  let peak = INITIAL_CASH, maxDd = 0, prevEq = INITIAL_CASH, days = 0;
  const yrEq = {};

  for (let i = 0; i < allDates.length; i++) {
    const d = allDates[i];
    if (d < dStart || d > dEnd) continue;
    days++;

    for (let u = unsettled.length - 1; u >= 0; u--) {
      if (i >= unsettled[u].idx) {
        cash += unsettled[u].amt;
        unsettled.splice(u, 1);
      }
    }

    if (pendingBuys.length > 0) {
      const eqNow =
        cash +
        unsettled.reduce((a, u) => a + u.amt, 0) +
        openPos.reduce((a, p) => a + p.rem * (maps[p.tk].get(d)?.c || p.ep), 0);
      for (const ord of pendingBuys) {
        if (openPos.length >= MAX_POS || openPos.some((p) => p.tk === ord.tk)) continue;
        const bar = maps[ord.tk].get(d);
        if (!bar || bar.quar || bar.lockUp || bar.zeroVol) {
          if (bar && bar.lockUp) limitSkips++;
          continue;
        }
        const fp = bar.o * (1 + slippage);
        const rps = Math.max(fp * 0.03, fp * (1 - ord.slPx / ord.entryMid));
        const byRisk = Math.floor((eqNow * 0.015) / rps);
        const byCap = Math.floor(Math.min(cash * 0.995, eqNow * 0.2, bar.avgVal20 * PARTICIPATION_CAP) / fp);
        let sh = Math.min(byRisk, byCap);
        while (sh > 0 && sh * fp + EGXCore.calcThndrFee(sh * fp).total > cash) sh--;
        if (sh <= 0) continue;
        const g = sh * fp;
        const f = EGXCore.calcThndrFee(g).total;
        cash -= g + f;
        openPos.push({
          tk: ord.tk, rem: sh, ep: fp, cost: g + f,
          sl: Math.max(0.01, fp - rps),
          tp1: fp * (ord.tp1Px / ord.entryMid),
          tp2: fp * (ord.tp2Px / ord.entryMid),
          tp1Hit: false, entryIdx: i, realized: 0,
        });
      }
      pendingBuys = [];
    }

    for (let k = openPos.length - 1; k >= 0; k--) {
      const p = openPos[k];
      const bar = maps[p.tk].get(d);
      if (!bar || bar.lockDn || bar.zeroVol) {
        if (bar && bar.lockDn) limitSkips++;
        continue;
      }
      if (bar.jump) {
        const ex = bar.prevC * (1 - slippage), g = p.rem * ex, f = EGXCore.calcThndrFee(g).total;
        unsettled.push({ idx: i + 2, amt: g - f }); p.realized += g - f;
        closed.push({ exitDate: d, pnlPct: ((p.realized - p.cost) / p.cost) * 100 });
        caExits++; openPos.splice(k, 1); continue;
      }
      if (bar.l <= p.sl || i - p.entryIdx >= maxHold) {
        const raw = bar.l <= p.sl ? Math.min(bar.o, p.sl) : bar.c;
        const ex = raw * (1 - slippage), g = p.rem * ex, f = EGXCore.calcThndrFee(g).total;
        unsettled.push({ idx: i + 2, amt: g - f }); p.realized += g - f;
        closed.push({ exitDate: d, pnlPct: ((p.realized - p.cost) / p.cost) * 100 });
        openPos.splice(k, 1); continue;
      }
      if (!p.tp1Hit && bar.h >= p.tp1) {
        const q = Math.max(1, Math.floor(p.rem * 0.5));
        const ex = Math.max(bar.o, p.tp1) * (1 - slippage), g = q * ex, f = EGXCore.calcThndrFee(g).total;
        unsettled.push({ idx: i + 2, amt: g - f }); p.realized += g - f;
        p.rem -= q; p.tp1Hit = true; p.sl = Math.max(p.sl, p.ep * 1.006);
      }
      if (p.tp1Hit && p.rem > 0 && bar.h >= p.tp2) {
        const ex = Math.max(bar.o, p.tp2) * (1 - slippage), g = p.rem * ex, f = EGXCore.calcThndrFee(g).total;
        unsettled.push({ idx: i + 2, amt: g - f }); p.realized += g - f;
        closed.push({ exitDate: d, pnlPct: ((p.realized - p.cost) / p.cost) * 100 });
        openPos.splice(k, 1); continue;
      }
    }

    const eq =
      cash +
      unsettled.reduce((a, u) => a + u.amt, 0) +
      openPos.reduce((a, p) => a + p.rem * (maps[p.tk].get(d)?.c || p.ep), 0);
    if (eq > peak) peak = eq;
    const dd = ((eq - peak) / peak) * 100;
    if (dd < maxDd) maxDd = dd;
    if (openPos.length === 0) cashDays++;

    const yr = d.slice(0, 4);
    if (!yrEq[yr]) yrEq[yr] = { startEq: prevEq, peakEq: Math.max(prevEq, eq), maxDd: 0, endEq: eq };
    const yObj = yrEq[yr];
    if (eq > yObj.peakEq) yObj.peakEq = eq;
    const yDd = ((eq - yObj.peakEq) / yObj.peakEq) * 100;
    if (yDd < yObj.maxDd) yObj.maxDd = yDd;
    yObj.endEq = eq;
    prevEq = eq;

    if (openPos.length < MAX_POS) {
      const cands = [];
      for (const tk of tickers) {
        if (openPos.some((p) => p.tk === tk)) continue;
        const ind = maps[tk].get(d);
        if (!ind || !ind.coreInd || ind.quar || ind.zeroVol || ind.avgVal30 < minLiq) continue;
        const ci = ind.coreInd;
        const r = EGXCore.analyzeStock(
          {
            ticker: tk, currency: "EGP", sectorKey: sectorMap[tk] || "services_retail",
            close: ind.c, change: ind.chgPct, avgVal30: ind.avgVal30,
            sma20: ci.sma20, sma50: ci.sma50, sma200: ci.sma200,
            bbUpper: ci.bbUpper, bbLower: ci.bbLower,
            rsi: ci.rsi, atr: ind.atr14 || ind.c * 0.03,
            macd: ci.macd, macdSignal: ci.macdSignal,
            pivotS1: ci.pivotS1, pivotR1: ci.pivotR1, pivotR2: ci.pivotR2,
            high52: ci.high52, low52: ci.low52, perf1M: ci.perf1M, perf3M: ci.perf3M,
          },
          {
            horizon: "medium", wFund: 0,
            benchmark: { close: mkt.get(d).close, perf1M: 0, perf3M: 0 },
            capital: eq, riskPct: 1.5, maxPosPct: 20, applyRegime: false,
            buyGate: { minScore: 65, minFundCov: 0, ignoreFundCov: true, minLiqM: 0, minRR: 1.5, pauseInBear: false },
          }
        );
        if (r.tradeStatus.code === "buy_now") {
          cands.push({ tk, score: r.totalScore, slPx: r.stopLoss, tp1Px: r.tp1, tp2Px: r.tp2, entryMid: r.entryMid });
        }
      }
      cands.sort((a, b) => b.score - a.score);
      pendingBuys = cands.slice(0, MAX_POS - openPos.length);
    }
  }

  const netRet = ((prevEq / INITIAL_CASH) - 1) * 100;
  const yrs = Math.max(0.1, days / 245);
  const cagr = (Math.pow(Math.max(0.01, prevEq / INITIAL_CASH), 1 / yrs) - 1) * 100;
  const stats = summarizeTrades(closed);
  const yearly = {};
  for (const yr of Object.keys(yrEq).sort()) {
    const yObj = yrEq[yr];
    const yrTrades = closed.filter((t) => t.exitDate.slice(0, 4) === yr);
    const ts = summarizeTrades(yrTrades);
    yearly[yr] = {
      returnPct: Number((((yObj.endEq / yObj.startEq) - 1) * 100).toFixed(2)),
      maxDdPct: Number(yObj.maxDd.toFixed(2)),
      trades: ts.trades,
      winRatePct: ts.winRatePct,
      profitFactor: ts.profitFactor,
      avgWinPct: ts.avgWinPct,
      avgLossPct: ts.avgLossPct,
    };
  }

  return {
    id: slippage <= 0.003 ? "BASELINE_CORE_JS_1X" : "BASELINE_CORE_JS_2X",
    label: slippage <= 0.003
      ? "Base Methodology (BASELINE_CORE_JS) — 1x Slippage (0.25%)"
      : "Base Methodology (BASELINE_CORE_JS) — 2x Slippage (0.50%)",
    slippagePct: Number((slippage * 100).toFixed(2)),
    netRetPct: Number(netRet.toFixed(2)),
    cagrPct: Number(cagr.toFixed(2)),
    maxDdPct: Number(maxDd.toFixed(2)),
    profitFactor: stats.profitFactor,
    winRatePct: stats.winRatePct,
    avgWinPct: stats.avgWinPct,
    avgLossPct: stats.avgLossPct,
    trades: stats.trades,
    caExits,
    limitSkips,
    cashPct: Number(((cashDays / Math.max(1, days)) * 100).toFixed(1)),
    yearly,
  };
}

function runBenchmark(allDates, windowRange, mkt) {
  const [dStart, dEnd] = windowRange;
  let b0 = null, b1 = null, peak = 0, maxDd = 0, days = 0;
  const yrEq = {};
  let prevB = null;
  for (const d of allDates) {
    if (d < dStart || d > dEnd) continue;
    days++;
    const c = mkt.get(d).close;
    if (b0 === null) { b0 = c; prevB = c; }
    b1 = c;
    if (b1 > peak) peak = b1;
    const dd = ((b1 - peak) / peak) * 100;
    if (dd < maxDd) maxDd = dd;

    const yr = d.slice(0, 4);
    if (!yrEq[yr]) yrEq[yr] = { startVal: prevB, peakVal: Math.max(prevB, b1), maxDd: 0, endVal: b1 };
    const yObj = yrEq[yr];
    if (b1 > yObj.peakVal) yObj.peakVal = b1;
    const yDd = ((b1 - yObj.peakVal) / yObj.peakVal) * 100;
    if (yDd < yObj.maxDd) yObj.maxDd = yDd;
    yObj.endVal = b1;
    prevB = b1;
  }
  const netRet = ((b1 / b0) - 1) * 100;
  const yrs = Math.max(0.1, days / 245);
  const cagr = (Math.pow(Math.max(0.01, b1 / b0), 1 / yrs) - 1) * 100;
  const yearly = {};
  for (const yr of Object.keys(yrEq).sort()) {
    const yObj = yrEq[yr];
    yearly[yr] = {
      returnPct: Number((((yObj.endVal / yObj.startVal) - 1) * 100).toFixed(2)),
      maxDdPct: Number(yObj.maxDd.toFixed(2)),
    };
  }
  return {
    id: "EGX30_PROXY_BH",
    label: "EGX30 Weighted Proxy (Buy & Hold)",
    netRetPct: Number(netRet.toFixed(2)),
    cagrPct: Number(cagr.toFixed(2)),
    maxDdPct: Number(maxDd.toFixed(2)),
    days,
    yearly,
  };
}

function evaluateVerdict(tf1x, tf2x, bm) {
  const beatEgx30 = tf1x.netRetPct > bm.netRetPct;
  const passPf = tf1x.profitFactor >= 1.3;
  const passPf2x = tf2x.profitFactor >= 1.3;
  const passDd = Math.abs(tf1x.maxDdPct) < 25.0;
  const passTrades = tf1x.trades >= 100;
  const passedAllStrict = beatEgx30 && passPf && passPf2x && passDd && passTrades;
  return {
    beatEgx30,
    passPf130: passPf,
    passPf130At2xSlip: passPf2x,
    passMaxDdUnder25: passDd,
    passTradesGe100: passTrades,
    passedAllStrict,
  };
}

function main() {
  const raw = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
  const tickers = Object.keys(raw.series).sort();
  const maps = {};
  const dSet = new Set();
  for (const tk of tickers) {
    maps[tk] = buildTickerSeries(raw.series[tk]);
    for (const d of maps[tk].keys()) dSet.add(d);
  }
  const allDates = [...dSet].sort();
  const mkt = buildMarketContext(allDates, maps, tickers, raw.egx30Weights || {});

  const periods = [
    { key: "full", label: "Full Period (2014-01-01 -> 2026-12-31, post-300-bar warmup)", range: FULL_PERIOD },
    { key: "holdout", label: "Final Holdout (2024-02-07 -> 2026-12-31, matching REPORT_AR.md)", range: HOLDOUT_PERIOD },
  ];

  const out = {
    generatedAt: new Date().toISOString(),
    dataset: {
      source: "Yahoo Finance .CA adjusted daily OHLCV (/tmp/egx_max_ohlcv.json)",
      cleanStart: CLEAN_START,
      minBarsWarmup: MIN_BARS_WARMUP,
      tickersInDataset: tickers.length,
      universeTotal: 101,
      missingTickersCount: 101 - tickers.length,
      survivorshipDisclosure:
        "Dataset covers 90 currently listed EGX30/EGX70 EGP tickers with >=300 sessions on Yahoo .CA (delisted historical stocks are unavailable on free Yahoo feeds; 11 newer/unlisted tickers lack >=300 sessions).",
      dataExposureDisclosure:
        "2024-11-10 -> 2026-12-30 was previously inspected during earlier v7/v8 backtests (same disclosure as research/REPORT_AR.md).",
    },
    rules: {
      entry: [
        "barsCount >= 300 (strict warmup, NO SMA200)",
        "Close > EMA20 > EMA50 > EMA100",
        "EMA100 > EMA100(20 sessions ago)",
        "Close > High55 (prior 55 sessions excluding signal bar)",
        "Volume >= 1.5x avgVol20Before (prior 20 sessions excluding signal bar)",
        "avgVal30 >= 10,000,000 EGP (rawClose * volume)",
        "EGX30 Weighted Proxy Close > Index EMA100 (>= 300 index sessions)",
        "No corporate action quarantine (60 trading days after >22% jump)",
      ],
      exit: "Close <= highestCloseSinceEntry - 3 * ATR14 (Wilder), executed next-day open",
      execution: {
        initialCashEgp: INITIAL_CASH,
        maxPositions: MAX_POS,
        participationCapPct: PARTICIPATION_CAP * 100,
        settlement: "T+2",
        limitLocks: "EGX +/-20% lock-up/lock-down skipped",
        fees: "Official Thndr buy & sell fees (EGXCore.calcThndrFee)",
        slippageBasePct: 0.25,
        slippageStress2xPct: 0.50,
        caExit: "Neutralized at prevClose",
      },
    },
    periods: {},
  };

  for (const p of periods) {
    const bm = runBenchmark(allDates, p.range, mkt);
    const tf1x = runTrendFollowing(allDates, p.range, maps, tickers, mkt, 0.0025);
    const tf2x = runTrendFollowing(allDates, p.range, maps, tickers, mkt, 0.005);
    const core1x = runBaselineCore(allDates, p.range, maps, tickers, mkt, raw.sectorMap || {}, 0.0025);
    const core2x = runBaselineCore(allDates, p.range, maps, tickers, mkt, raw.sectorMap || {}, 0.005);
    const verdict = evaluateVerdict(tf1x, tf2x, bm);

    out.periods[p.key] = {
      label: p.label,
      startDate: p.range[0],
      endDate: p.range[1],
      egx30Proxy: bm,
      trendFollowing1x: tf1x,
      trendFollowing2x: tf2x,
      baselineCore1x: core1x,
      baselineCore2x: core2x,
      verdict,
    };

    console.log(`\n=== ${p.label} ===`);
    console.log(
      `EGX30_PROXY_BH      | Ret: ${bm.netRetPct}% | CAGR: ${bm.cagrPct}% | MaxDD: ${bm.maxDdPct}%`
    );
    console.log(
      `TREND_FOLLOWING_1X  | Ret: ${tf1x.netRetPct}% | CAGR: ${tf1x.cagrPct}% | MaxDD: ${tf1x.maxDdPct}% | PF: ${tf1x.profitFactor} | Win: ${tf1x.winRatePct}% | AvgW: ${tf1x.avgWinPct}% | AvgL: ${tf1x.avgLossPct}% | N: ${tf1x.trades} | CA: ${tf1x.caExits} | Lim: ${tf1x.limitSkips} | Cash: ${tf1x.cashPct}%`
    );
    console.log(
      `TREND_FOLLOWING_2X  | Ret: ${tf2x.netRetPct}% | CAGR: ${tf2x.cagrPct}% | MaxDD: ${tf2x.maxDdPct}% | PF: ${tf2x.profitFactor} | Win: ${tf2x.winRatePct}% | AvgW: ${tf2x.avgWinPct}% | AvgL: ${tf2x.avgLossPct}% | N: ${tf2x.trades}`
    );
    console.log(
      `BASELINE_CORE_JS_1X | Ret: ${core1x.netRetPct}% | CAGR: ${core1x.cagrPct}% | MaxDD: ${core1x.maxDdPct}% | PF: ${core1x.profitFactor} | Win: ${core1x.winRatePct}% | AvgW: ${core1x.avgWinPct}% | AvgL: ${core1x.avgLossPct}% | N: ${core1x.trades} | 2xSlip: ${core2x.netRetPct}% (PF ${core2x.profitFactor})`
    );
    console.log("VERDICT:", JSON.stringify(verdict));
  }

  fs.writeFileSync(OUT_JSON, JSON.stringify(out, null, 2));
  console.log(`\nSaved -> ${OUT_JSON}`);
}

main();
