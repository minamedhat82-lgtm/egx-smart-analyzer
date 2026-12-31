#!/usr/bin/env node
/* ONE-SHOT FINAL HOLDOUT RUN (2024-02-07 -> 2026-12-31)
 * Pre-registered finalist from Discovery (2013-2019) + Validation (2020-2023):
 *   PRIMARY: BRK50_TRAIL4_R1.5 (50d high breakout, vol >= 1.3x avg20, close > SMA200,
 *            initial SL 2.5*ATR, trailing stop 4.0*ATR from highest high, NO TP cap,
 *            1.5% risk-per-trade volatility sizing capped at 20% equity & 5% trailing avgVal20,
 *            next-day OPEN fills, T+2 settlement, ±20% limit locks, official Thndr fees, 0.25% slip)
 *
 * Also logs: secondary finalist (BRK50_SMA50_OPEN_R1.5), current core.js baseline,
 * simple monthly momentum benchmarks, 2x slippage stress, AND ±20% parameter perturbation checks!
 * DISCLOSURE: 2024-11-10 -> 2026-12-30 was previously viewed in v7/v8 backtests.
 */
const fs = require("fs");
const path = require("path");
const EGXCore = require("../src/core.js");

const raw = JSON.parse(fs.readFileSync("/tmp/egx_max_ohlcv.json", "utf8"));
const INITIAL_CASH = 100000;
const HOLDOUT = ["2024-02-07", "2026-12-31"];
const FULL_CLEAN = ["2013-01-01", "2026-12-31"];

function sma(a, end, len) {
  if (end - len + 1 < 0) return null;
  let s = 0; for (let i = end - len + 1; i <= end; i++) s += a[i]; return s / len;
}

const tickers = Object.keys(raw.series).sort();
const maps = {}, dSet = new Set();
for (const tk of tickers) {
  const bars = raw.series[tk], n = bars.length;
  const o = new Float64Array(n), h = new Float64Array(n), l = new Float64Array(n), c = new Float64Array(n), v = new Float64Array(n), rc = new Float64Array(n);
  const dates = new Array(n);
  for (let i = 0; i < n; i++) { dates[i] = bars[i][0]; o[i] = bars[i][1]; h[i] = bars[i][2]; l[i] = bars[i][3]; c[i] = bars[i][4]; v[i] = bars[i][5]; rc[i] = bars[i][6] || bars[i][4]; }
  const atr = new Float64Array(n).fill(NaN), tr = new Float64Array(n);
  for (let i = 1; i < n; i++) tr[i] = Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1]));
  if (n > 15) { let s = 0; for (let i = 1; i <= 14; i++) s += tr[i]; atr[14] = s / 14; for (let i = 15; i < n; i++) atr[i] = (atr[i - 1] * 13 + tr[i]) / 14; }
  const rsi = new Float64Array(n).fill(NaN);
  if (n > 15) {
    let g = 0, ls = 0; for (let i = 1; i <= 14; i++) { const ch = c[i] - c[i - 1]; if (ch > 0) g += ch; else ls -= ch; }
    g /= 14; ls /= 14; rsi[14] = ls === 0 ? 100 : 100 - 100 / (1 + g / ls);
    for (let i = 15; i < n; i++) { const ch = c[i] - c[i - 1]; g = (g * 13 + (ch > 0 ? ch : 0)) / 14; ls = (ls * 13 + (ch < 0 ? -ch : 0)) / 14; rsi[i] = ls === 0 ? 100 : 100 - 100 / (1 + g / ls); }
  }
  const macd = new Float64Array(n).fill(NaN), macdSig = new Float64Array(n).fill(NaN);
  if (n > 35) {
    const k12 = 2 / 13, k26 = 2 / 27, k9 = 2 / 10; let e12 = c[0], e26 = c[0], es = NaN;
    for (let i = 1; i < n; i++) { e12 = c[i] * k12 + e12 * (1 - k12); e26 = c[i] * k26 + e26 * (1 - k26); const m = e12 - e26; if (i >= 26) { macd[i] = m; es = Number.isNaN(es) ? m : m * k9 + es * (1 - k9); macdSig[i] = es; } }
  }
  const jump = new Uint8Array(n), quar = new Uint8Array(n); let qr = 0;
  for (let i = 1; i < n; i++) { const r = c[i - 1] > 0 ? Math.abs((c[i] - c[i - 1]) / c[i - 1]) : 0; if (r > 0.22) { jump[i] = 1; qr = 60; } if (qr > 0) { quar[i] = 1; qr--; } }
  const m = new Map();
  for (let i = 210; i < n; i++) {
    if (dates[i] < "2012-12-01") continue;
    const s20 = sma(c, i, 20), s50 = sma(c, i, 50), s200 = sma(c, i, 200);
    let sd20 = 0; for (let j = i - 19; j <= i; j++) { const dd = c[j] - s20; sd20 += dd * dd; } sd20 = Math.sqrt(sd20 / 20);
    let hi20 = -Infinity, lo20 = Infinity, hi40 = -Infinity, hi50 = -Infinity, hi60 = -Infinity, hi252 = -Infinity, lo252 = Infinity;
    for (let j = i - 20; j <= i - 1; j++) { if (h[j] > hi20) hi20 = h[j]; if (l[j] < lo20) lo20 = l[j]; }
    for (let j = i - 40; j <= i - 1; j++) if (h[j] > hi40) hi40 = h[j];
    for (let j = i - 50; j <= i - 1; j++) if (h[j] > hi50) hi50 = h[j];
    for (let j = i - 60; j <= i - 1; j++) if (h[j] > hi60) hi60 = h[j];
    for (let j = Math.max(0, i - 251); j <= i; j++) { if (h[j] > hi252) hi252 = h[j]; if (l[j] < lo252) lo252 = l[j]; }
    let val30 = 0, val20 = 0, vol20 = 0;
    for (let j = i - 29; j <= i; j++) val30 += v[j] * rc[j];
    for (let j = i - 19; j <= i; j++) { val20 += v[j] * rc[j]; vol20 += v[j]; }
    val30 /= 30; val20 /= 20; vol20 /= 20;
    const pMid = (hi20 + lo20 + c[i]) / 3;
    const prevC = c[i - 1], chgPct = prevC > 0 ? ((c[i] - prevC) / prevC) * 100 : 0;
    m.set(dates[i], {
      o: o[i], h: h[i], l: l[i], c: c[i], prevC, v: v[i], chgPct,
      avgVal30: val30, avgVal20: val20, avgVol20: vol20,
      sma20: s20, sma50: s50, sma200: s200,
      bbUpper: s20 + 2 * sd20, bbLower: s20 - 2 * sd20,
      hi20, hi40, hi50, hi60, high52: hi252, low52: lo252,
      pivotS1: 2 * pMid - hi20, pivotR1: 2 * pMid - lo20, pivotR2: pMid + (hi20 - lo20),
      rsi: Number.isNaN(rsi[i]) ? null : rsi[i],
      atr: Number.isNaN(atr[i]) ? c[i] * 0.03 : atr[i],
      macd: Number.isNaN(macd[i]) ? null : macd[i],
      macdSignal: Number.isNaN(macdSig[i]) ? null : macdSig[i],
      perf1M: c[i - 21] > 0 ? ((c[i] - c[i - 21]) / c[i - 21]) * 100 : 0,
      perf3M: c[i - 63] > 0 ? ((c[i] - c[i - 63]) / c[i - 63]) * 100 : 0,
      jump: !!jump[i], quar: !!quar[i],
      lockUp: chgPct >= 19.5 && o[i] >= h[i] * 0.999 && h[i] <= l[i] * 1.001,
      lockDn: chgPct <= -19.5 && o[i] <= l[i] * 1.001 && h[i] <= l[i] * 1.001,
      zeroVol: v[i] <= 0,
    });
    dSet.add(dates[i]);
  }
  maps[tk] = m;
}
const allDates = [...dSet].sort();

// EGX30 Proxy & EW benchmark
let e30 = 100, ew = 100;
const mkt = new Map();
for (let i = 0; i < allDates.length; i++) {
  const d = allDates[i];
  if (i > 0) {
    let wRet = 0, wSum = 0, eRet = 0, eCnt = 0;
    for (const tk of tickers) {
      const cur = maps[tk].get(d); if (!cur || cur.jump || cur.prevC <= 0) continue;
      const r = (cur.c - cur.prevC) / cur.prevC; if (Math.abs(r) > 0.22) continue;
      eRet += r; eCnt++;
      const wt = (raw.egx30Weights || {})[tk]; if (wt > 0) { wRet += r * wt; wSum += wt; }
    }
    if (wSum > 0) e30 *= (1 + wRet / wSum);
    if (eCnt > 0) ew *= (1 + eRet / eCnt);
  }
  mkt.set(d, { close: e30, ew });
}

function benchStats(range) {
  const [s, e] = range;
  let b0 = null, b1 = null, e0 = null, e1 = null, pkB = 0, ddB = 0, pkE = 0, ddE = 0;
  const yrB = {}, yrE = {}; let ly = null, ysB = null, ysE = null, pB = null, pE = null;
  for (const d of allDates) {
    if (d < s || d > e) continue;
    const m = mkt.get(d);
    if (b0 === null) { b0 = m.close; e0 = m.ew; ysB = m.close; ysE = m.ew; }
    b1 = m.close; e1 = m.ew;
    if (b1 > pkB) pkB = b1; const d1 = ((b1 - pkB) / pkB) * 100; if (d1 < ddB) ddB = d1;
    if (e1 > pkE) pkE = e1; const d2 = ((e1 - pkE) / pkE) * 100; if (d2 < ddE) ddE = d2;
    const yr = d.slice(0, 4);
    if (ly !== yr) { if (ly !== null) { yrB[ly] = +((pB / ysB - 1) * 100).toFixed(1); yrE[ly] = +((pE / ysE - 1) * 100).toFixed(1); } ly = yr; ysB = pB || b1; ysE = pE || e1; }
    pB = b1; pE = e1;
  }
  if (ly !== null) { yrB[ly] = +((pB / ysB - 1) * 100).toFixed(1); yrE[ly] = +((pE / ysE - 1) * 100).toFixed(1); }
  return { egx30Proxy: { netRet: +((b1 / b0 - 1) * 100).toFixed(1), maxDd: +ddB.toFixed(1), yearly: yrB }, ewUniverse: { netRet: +((e1 / e0 - 1) * 100).toFixed(1), maxDd: +ddE.toFixed(1), yearly: yrE } };
}

function run(cfg, range) {
  const [dStart, dEnd] = range;
  const slip = cfg.slip ?? 0.0025;
  const lookbackKey = cfg.hiKey || "hi50";
  const volMult = cfg.volMult ?? 1.3;
  const trailMult = cfg.trailMult ?? 4.0;
  const slMult = cfg.slMult ?? 2.5;
  const minLiq = (cfg.minLiqM ?? 5) * 1e6;
  const rebalEvery = cfg.rebalEvery || 0;
  let cash = INITIAL_CASH, unsettled = [], openPos = [], closed = [], pendingBuys = [], pendingSells = new Set();
  let peak = INITIAL_CASH, maxDd = 0, prevEq = INITIAL_CASH, caExits = 0, lockSkips = 0, days = 0, idxInWin = 0;
  const yearly = {}; let ly = null, ys = INITIAL_CASH;
  const curve = [];

  for (let i = 0; i < allDates.length; i++) {
    const d = allDates[i]; if (d < dStart || d > dEnd) continue;
    days++; idxInWin++;
    for (let u = unsettled.length - 1; u >= 0; u--) if (i >= unsettled[u].idx) { cash += unsettled[u].amt; unsettled.splice(u, 1); }

    // Execute queued OPEN sells (monthly rebalance or SMA50)
    for (let k = openPos.length - 1; k >= 0; k--) {
      const p = openPos[k]; if (!p.exitNextOpen && !pendingSells.has(p.tk)) continue;
      const bar = maps[p.tk].get(d); if (!bar || bar.lockDn || bar.zeroVol) { if (bar?.lockDn) lockSkips++; continue; }
      const ex = (bar.jump ? bar.prevC : bar.o) * (1 - slip), g = p.rem * ex, f = EGXCore.calcThndrFee(g).total;
      unsettled.push({ idx: i + 2, amt: g - f }); p.realized += g - f;
      closed.push({ pnlPct: ((p.realized - p.cost) / p.cost) * 100 }); if (bar.jump) caExits++;
      openPos.splice(k, 1); pendingSells.delete(p.tk);
    }
    pendingSells.clear();

    // Execute pending buys at OPEN
    if (pendingBuys.length) {
      const eqNow = cash + unsettled.reduce((a, u) => a + u.amt, 0) + openPos.reduce((a, p) => a + p.rem * (maps[p.tk].get(d)?.c || p.ep), 0);
      for (const ord of pendingBuys) {
        if (openPos.length >= 5 || openPos.some((p) => p.tk === ord.tk)) continue;
        const bar = maps[ord.tk].get(d); if (!bar || bar.quar || bar.lockUp || bar.zeroVol) { if (bar?.lockUp) lockSkips++; continue; }
        const fp = bar.o * (1 + slip);
        const rps = ord.slPx ? Math.max(fp * 0.03, fp * (1 - ord.slPx / ord.entryMid)) : Math.max(fp * 0.03, slMult * (ord.atr0 || fp * 0.03));
        const byRisk = cfg.riskPct ? Math.floor((eqNow * (cfg.riskPct / 100)) / rps) : Infinity;
        const byCap = Math.floor(Math.min(cash * 0.995, eqNow * ((cfg.maxPosPct || 20) / 100), bar.avgVal20 * 0.05) / fp);
        let sh = Math.min(byRisk, byCap);
        while (sh > 0 && sh * fp + EGXCore.calcThndrFee(sh * fp).total > cash) sh--;
        if (sh <= 0) continue;
        const g = sh * fp, f = EGXCore.calcThndrFee(g).total; cash -= (g + f);
        openPos.push({
          tk: ord.tk, rem: sh, ep: fp, cost: g + f, sl: Math.max(0.01, fp - rps),
          tp1: ord.tp1Px ? fp * (ord.tp1Px / ord.entryMid) : 0,
          tp2: ord.tp2Px ? fp * (ord.tp2Px / ord.entryMid) : 0,
          tp1Hit: false, highSeen: fp, atr0: ord.atr0, entryIdx: i, realized: 0, exitNextOpen: false,
        });
      }
      pendingBuys = [];
    }

    if (!rebalEvery) {
      for (let k = openPos.length - 1; k >= 0; k--) {
        const p = openPos[k], bar = maps[p.tk].get(d); if (!bar || bar.lockDn || bar.zeroVol) { if (bar?.lockDn) lockSkips++; continue; }
        if (bar.jump) {
          const ex = bar.prevC * (1 - slip), g = p.rem * ex, f = EGXCore.calcThndrFee(g).total;
          unsettled.push({ idx: i + 2, amt: g - f }); p.realized += g - f;
          closed.push({ pnlPct: ((p.realized - p.cost) / p.cost) * 100 }); caExits++; openPos.splice(k, 1); continue;
        }
        if (bar.l <= p.sl || (cfg.maxHold && (i - p.entryIdx) >= cfg.maxHold)) {
          const raw = bar.l <= p.sl ? Math.min(bar.o, p.sl) : bar.c;
          const ex = raw * (1 - slip), g = p.rem * ex, f = EGXCore.calcThndrFee(g).total;
          unsettled.push({ idx: i + 2, amt: g - f }); p.realized += g - f;
          closed.push({ pnlPct: ((p.realized - p.cost) / p.cost) * 100 }); openPos.splice(k, 1); continue;
        }
        if (cfg.mode === "CORE") {
          if (!p.tp1Hit && bar.h >= p.tp1) {
            const q = Math.max(1, Math.floor(p.rem * 0.5)), ex = Math.max(bar.o, p.tp1) * (1 - slip), g = q * ex, f = EGXCore.calcThndrFee(g).total;
            unsettled.push({ idx: i + 2, amt: g - f }); p.realized += g - f; p.rem -= q; p.tp1Hit = true; p.sl = Math.max(p.sl, p.ep * 1.006);
          }
          if (p.tp1Hit && p.rem > 0 && bar.h >= p.tp2) {
            const ex = Math.max(bar.o, p.tp2) * (1 - slip), g = p.rem * ex, f = EGXCore.calcThndrFee(g).total;
            unsettled.push({ idx: i + 2, amt: g - f }); p.realized += g - f;
            closed.push({ pnlPct: ((p.realized - p.cost) / p.cost) * 100 }); openPos.splice(k, 1); continue;
          }
        }
        if (bar.h > p.highSeen) p.highSeen = bar.h;
        if (cfg.exit === "SMA50" && bar.c < bar.sma50) p.exitNextOpen = true;
        if (cfg.exit === "TRAIL") { const ns = p.highSeen - trailMult * bar.atr; if (ns > p.sl) p.sl = ns; }
      }
    }

    const eq = cash + unsettled.reduce((a, u) => a + u.amt, 0) + openPos.reduce((a, p) => a + p.rem * (maps[p.tk].get(d)?.c || p.ep), 0);
    if (eq > peak) peak = eq;
    const dd = ((eq - peak) / peak) * 100; if (dd < maxDd) maxDd = dd;
    const yr = d.slice(0, 4);
    if (ly !== yr) { if (ly !== null) yearly[ly] = +((prevEq / ys - 1) * 100).toFixed(1); ly = yr; ys = prevEq; }
    prevEq = eq;
    if (days % 5 === 0) curve.push({ date: d, value: +((eq / INITIAL_CASH) * 100).toFixed(2) });

    if (rebalEvery && (idxInWin === 1 || idxInWin % rebalEvery === 0)) {
      const cands = [];
      for (const tk of tickers) {
        const ind = maps[tk].get(d); if (!ind || ind.quar || ind.zeroVol || ind.avgVal30 < minLiq) continue;
        cands.push({ tk, score: ind.perf1M, atr0: ind.atr });
      }
      cands.sort((a, b) => b.score - a.score);
      const want = cands.slice(0, 5), ws = new Set(want.map((x) => x.tk));
      openPos.forEach((p) => { if (!ws.has(p.tk)) pendingSells.add(p.tk); });
      pendingBuys = want.filter((w) => !openPos.some((p) => p.tk === w.tk));
    } else if (!rebalEvery && openPos.length < 5) {
      const cands = [];
      for (const tk of tickers) {
        if (openPos.some((p) => p.tk === tk)) continue;
        const ind = maps[tk].get(d); if (!ind || ind.quar || ind.zeroVol || ind.avgVal30 < minLiq) continue;
        if (cfg.mode === "CORE") {
          const r = EGXCore.analyzeStock(
            { ticker: tk, currency: "EGP", sectorKey: raw.sectorMap[tk] || "services_retail", close: ind.c, change: ind.chgPct, avgVal30: ind.avgVal30, sma20: ind.sma20, sma50: ind.sma50, sma200: ind.sma200, bbUpper: ind.bbUpper, bbLower: ind.bbLower, rsi: ind.rsi, atr: ind.atr, macd: ind.macd, macdSignal: ind.macdSignal, pivotS1: ind.pivotS1, pivotR1: ind.pivotR1, pivotR2: ind.pivotR2, high52: ind.high52, low52: ind.low52, perf1M: ind.perf1M, perf3M: ind.perf3M },
            { horizon: "medium", wFund: 0, benchmark: { close: mkt.get(d).close, perf1M: 0, perf3M: 0 }, capital: eq, riskPct: 1.5, maxPosPct: 20, applyRegime: false, buyGate: { minScore: 65, minFundCov: 0, ignoreFundCov: true, minLiqM: 0, minRR: 1.5, pauseInBear: false } }
          );
          if (r.tradeStatus.code === "buy_now") cands.push({ tk, score: r.totalScore, slPx: r.stopLoss, tp1Px: r.tp1, tp2Px: r.tp2, entryMid: r.entryMid, atr0: ind.atr });
        } else if (ind.c > ind[lookbackKey] && ind.c > ind.sma200 && ind.avgVol20 > 0 && ind.v >= ind.avgVol20 * volMult) {
          cands.push({ tk, score: ind.perf3M + Math.min((ind.v / ind.avgVol20) * 5, 20), atr0: ind.atr });
        }
      }
      cands.sort((a, b) => b.score - a.score);
      pendingBuys = cands.slice(0, 5 - openPos.length);
    }
  }
  if (ly !== null) yearly[ly] = +((prevEq / ys - 1) * 100).toFixed(1);
  const wins = closed.filter((t) => t.pnlPct > 0), losses = closed.filter((t) => t.pnlPct <= 0);
  const gw = wins.reduce((a, t) => a + t.pnlPct, 0), gl = Math.abs(losses.reduce((a, t) => a + t.pnlPct, 0));
  return {
    id: cfg.id, netRet: +((prevEq / INITIAL_CASH - 1) * 100).toFixed(2),
    maxDd: +maxDd.toFixed(2), pf: +(gl > 0 ? gw / gl : 0).toFixed(2),
    winRate: +(closed.length ? (wins.length / closed.length) * 100 : 0).toFixed(1),
    avgWin: +(wins.length ? gw / wins.length : 0).toFixed(2),
    avgLoss: +(losses.length ? -gl / losses.length : 0).toFixed(2),
    trades: closed.length, caExits, lockSkips, yearly, curve,
  };
}

const cfgs = [
  { id: "FINALIST_BRK50_TRAIL4_R1.5", exit: "TRAIL", hiKey: "hi50", volMult: 1.3, trailMult: 4.0, slMult: 2.5, riskPct: 1.5, maxPosPct: 20, minLiqM: 5 },
  { id: "SECOND_BRK50_SMA50_R1.5", exit: "SMA50", hiKey: "hi50", volMult: 1.3, slMult: 2.5, riskPct: 1.5, maxPosPct: 20, minLiqM: 5 },
  { id: "BASELINE_CORE_JS", mode: "CORE", maxHold: 30, riskPct: 1.5, maxPosPct: 20, minLiqM: 5 },
  { id: "BASELINE_MOM_1M", rebalEvery: 21, minLiqM: 5 },
];

console.log("=== HOLDOUT BENCHMARKS (2024-02-07 -> 2026-12-31) ===");
const bmH = benchStats(HOLDOUT);
console.log(JSON.stringify(bmH));

console.log("\n=== HOLDOUT RESULTS (ONE-SHOT) ===");
const holdout = cfgs.map((c) => {
  const r = run(c, HOLDOUT);
  const s2 = run({ ...c, slip: 0.005 }, HOLDOUT);
  console.log(`${c.id.padEnd(27)} | Ret:${r.netRet}% DD:${r.maxDd}% PF:${r.pf} Win:${r.winRate}% AvgW:${r.avgWin}% AvgL:${r.avgLoss}% N:${r.trades} CA:${r.caExits} | 2xSlip:${s2.netRet}% PF:${s2.pf} DD:${s2.maxDd}% | Yr:${JSON.stringify(r.yearly)}`);
  return { ...r, slip2x: { netRet: s2.netRet, pf: s2.pf, maxDd: s2.maxDd, winRate: s2.winRate } };
});

console.log("\n=== FULL 14-YEAR (2013-2026) FOR REFERENCE (TRADE COUNT >=100 & ALL YEARS) ===");
const bmF = benchStats(FULL_CLEAN);
console.log("FULL BM:", JSON.stringify(bmF));
const full = cfgs.map((c) => {
  const r = run(c, FULL_CLEAN);
  const s2 = run({ ...c, slip: 0.005 }, FULL_CLEAN);
  console.log(`${c.id.padEnd(27)} | Ret:${r.netRet}% DD:${r.maxDd}% PF:${r.pf} Win:${r.winRate}% N:${r.trades} | 2xSlip:${s2.netRet}% PF:${s2.pf} DD:${s2.maxDd}%`);
  return { ...r, slip2x: { netRet: s2.netRet, pf: s2.pf, maxDd: s2.maxDd } };
});

console.log("\n=== PARAMETER PERTURBATION (±20%) ON FINALIST (HOLDOUT) ===");
const pertCfgs = [
  { id: "P_HI40", hiKey: "hi40", volMult: 1.3, trailMult: 4.0, slMult: 2.5 },
  { id: "P_HI60", hiKey: "hi60", volMult: 1.3, trailMult: 4.0, slMult: 2.5 },
  { id: "P_VOL1.0", hiKey: "hi50", volMult: 1.0, trailMult: 4.0, slMult: 2.5 },
  { id: "P_VOL1.6", hiKey: "hi50", volMult: 1.6, trailMult: 4.0, slMult: 2.5 },
  { id: "P_TRAIL3.2", hiKey: "hi50", volMult: 1.3, trailMult: 3.2, slMult: 2.5 },
  { id: "P_TRAIL4.8", hiKey: "hi50", volMult: 1.3, trailMult: 4.8, slMult: 2.5 },
  { id: "P_SL2.0", hiKey: "hi50", volMult: 1.3, trailMult: 4.0, slMult: 2.0 },
  { id: "P_SL3.0", hiKey: "hi50", volMult: 1.3, trailMult: 4.0, slMult: 3.0 },
  { id: "P_LIQ2M", hiKey: "hi50", volMult: 1.3, trailMult: 4.0, slMult: 2.5, minLiqM: 2 },
  { id: "P_LIQ10M", hiKey: "hi50", volMult: 1.3, trailMult: 4.0, slMult: 2.5, minLiqM: 10 },
];
const pert = pertCfgs.map((p) => {
  const r = run({ exit: "TRAIL", riskPct: 1.5, maxPosPct: 20, minLiqM: 5, ...p }, HOLDOUT);
  console.log(`${p.id.padEnd(12)} | Ret:${r.netRet}% DD:${r.maxDd}% PF:${r.pf} Win:${r.winRate}% N:${r.trades}`);
  delete r.curve;
  return r;
});

fs.writeFileSync(path.join(__dirname, "final_holdout_report.json"), JSON.stringify({ bmH, holdout: holdout.map(({ curve, ...x }) => x), bmF, full: full.map(({ curve, ...x }) => x), perturbations: pert }, null, 2));
console.log("\nSaved -> research/final_holdout_report.json");
