#!/usr/bin/env node
/* Pre-Holdout Audit & Volatility-Sizing Test (Discovery 2013-2019 + Validation 2020-2023 ONLY)
 * - Tests BRK50_SMA50 & BRK50_TRAIL40 with NEXT-DAY OPEN exits (zero same-close assumption!)
 * - Tests standard volatility/risk-per-trade sizing (1.0%, 1.5%) matching core.js risk budgeting
 *   to see if MaxDD drops below 25% naturally without curve-fitting.
 * - Counts real Yahoo zero-vol vs locked-limit skips separately.
 */
const fs = require("fs");
const EGXCore = require("../src/core.js");

const raw = JSON.parse(fs.readFileSync("/tmp/egx_max_ohlcv.json", "utf8"));
const INITIAL_CASH = 100000;
const DISCOVERY = ["2013-01-01", "2019-12-31"];
const VALIDATION = ["2020-02-06", "2023-12-31"];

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
  const jump = new Uint8Array(n), quar = new Uint8Array(n); let qr = 0;
  for (let i = 1; i < n; i++) { const r = c[i - 1] > 0 ? Math.abs((c[i] - c[i - 1]) / c[i - 1]) : 0; if (r > 0.22) { jump[i] = 1; qr = 60; } if (qr > 0) { quar[i] = 1; qr--; } }
  const m = new Map();
  for (let i = 210; i < n; i++) {
    if (dates[i] < "2012-12-01") continue;
    const s50 = sma(c, i, 50), s200 = sma(c, i, 200);
    let hi50 = -Infinity; for (let j = i - 50; j <= i - 1; j++) if (h[j] > hi50) hi50 = h[j];
    let val30 = 0, val20 = 0, vol20 = 0;
    for (let j = i - 29; j <= i; j++) val30 += v[j] * rc[j];
    for (let j = i - 19; j <= i; j++) { val20 += v[j] * rc[j]; vol20 += v[j]; }
    val30 /= 30; val20 /= 20; vol20 /= 20;
    const prevC = c[i - 1], chgPct = prevC > 0 ? ((c[i] - prevC) / prevC) * 100 : 0;
    m.set(dates[i], {
      o: o[i], h: h[i], l: l[i], c: c[i], prevC, v: v[i], chgPct,
      avgVal30: val30, avgVal20: val20, avgVol20: vol20,
      sma50: s50, sma200: s200, hi50,
      atr: Number.isNaN(atr[i]) ? c[i] * 0.03 : atr[i],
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

function run(cfg, range) {
  const [dStart, dEnd] = range;
  const slip = cfg.slip ?? 0.0025;
  let cash = INITIAL_CASH, unsettled = [], openPos = [], closed = [], pendingBuys = [];
  let peak = INITIAL_CASH, maxDd = 0, prevEq = INITIAL_CASH, caExits = 0, lockSkips = 0, zvSkips = 0;

  for (let i = 0; i < allDates.length; i++) {
    const d = allDates[i]; if (d < dStart || d > dEnd) continue;
    for (let u = unsettled.length - 1; u >= 0; u--) if (i >= unsettled[u].idx) { cash += unsettled[u].amt; unsettled.splice(u, 1); }

    // Execute queued OPEN sells (for SMA50 exit — ZERO same-close assumption!)
    for (let k = openPos.length - 1; k >= 0; k--) {
      const p = openPos[k]; if (!p.exitNextOpen) continue;
      const bar = maps[p.tk].get(d); if (!bar) continue;
      if (bar.lockDn) { lockSkips++; continue; }
      if (bar.zeroVol) { zvSkips++; continue; }
      const rawPx = bar.jump ? bar.prevC : bar.o;
      const ex = rawPx * (1 - slip), g = p.sh * ex, f = EGXCore.calcThndrFee(g).total;
      unsettled.push({ idx: i + 2, amt: g - f }); p.realized += g - f;
      closed.push({ pnlPct: ((p.realized - p.cost) / p.cost) * 100 });
      if (bar.jump) caExits++;
      openPos.splice(k, 1);
    }

    // Execute pending buys at OPEN
    if (pendingBuys.length) {
      const eqNow = cash + unsettled.reduce((a, u) => a + u.amt, 0) + openPos.reduce((a, p) => a + p.sh * (maps[p.tk].get(d)?.c || p.ep), 0);
      for (const ord of pendingBuys) {
        if (openPos.length >= 5 || openPos.some((p) => p.tk === ord.tk)) continue;
        const bar = maps[ord.tk].get(d); if (!bar || bar.quar) continue;
        if (bar.lockUp) { lockSkips++; continue; }
        if (bar.zeroVol) { zvSkips++; continue; }
        const fp = bar.o * (1 + slip);
        const rps = Math.max(fp * 0.03, cfg.slMult * (ord.atr0 || fp * 0.03));
        const byRisk = cfg.riskPct ? Math.floor((eqNow * (cfg.riskPct / 100)) / rps) : Infinity;
        const maxVal = eqNow * (cfg.maxPosPct / 100);
        const byCap = Math.floor(Math.min(cash * 0.995, maxVal, bar.avgVal20 * 0.05) / fp);
        let sh = Math.min(byRisk, byCap);
        while (sh > 0 && sh * fp + EGXCore.calcThndrFee(sh * fp).total > cash) sh--;
        if (sh <= 0) continue;
        const g = sh * fp, f = EGXCore.calcThndrFee(g).total;
        cash -= (g + f);
        openPos.push({ tk: ord.tk, sh, ep: fp, cost: g + f, sl: Math.max(0.01, fp - rps), highSeen: fp, atr0: ord.atr0, realized: 0, exitNextOpen: false });
      }
      pendingBuys = [];
    }

    // Manage stops & SMA50 exit signals
    for (let k = openPos.length - 1; k >= 0; k--) {
      const p = openPos[k], bar = maps[p.tk].get(d); if (!bar) continue;
      if (bar.lockDn) { lockSkips++; continue; }
      if (bar.zeroVol) { zvSkips++; continue; }
      if (bar.jump) {
        const ex = bar.prevC * (1 - slip), g = p.sh * ex, f = EGXCore.calcThndrFee(g).total;
        unsettled.push({ idx: i + 2, amt: g - f }); p.realized += g - f;
        closed.push({ pnlPct: ((p.realized - p.cost) / p.cost) * 100 }); caExits++;
        openPos.splice(k, 1); continue;
      }
      if (bar.l <= p.sl) {
        const ex = Math.min(bar.o, p.sl) * (1 - slip), g = p.sh * ex, f = EGXCore.calcThndrFee(g).total;
        unsettled.push({ idx: i + 2, amt: g - f }); p.realized += g - f;
        closed.push({ pnlPct: ((p.realized - p.cost) / p.cost) * 100 });
        openPos.splice(k, 1); continue;
      }
      if (bar.h > p.highSeen) p.highSeen = bar.h;
      if (cfg.exit === "SMA50" && bar.c < bar.sma50) p.exitNextOpen = true;
      if (cfg.exit === "TRAIL4") { const ns = p.highSeen - 4.0 * bar.atr; if (ns > p.sl) p.sl = ns; }
      if (cfg.exit === "TRAIL3") { const ns = p.highSeen - 3.0 * bar.atr; if (ns > p.sl) p.sl = ns; }
    }

    const eq = cash + unsettled.reduce((a, u) => a + u.amt, 0) + openPos.reduce((a, p) => a + p.sh * (maps[p.tk].get(d)?.c || p.ep), 0);
    if (eq > peak) peak = eq;
    const dd = ((eq - peak) / peak) * 100; if (dd < maxDd) maxDd = dd;
    prevEq = eq;

    if (openPos.length < 5) {
      const cands = [];
      for (const tk of tickers) {
        if (openPos.some((p) => p.tk === tk)) continue;
        const ind = maps[tk].get(d);
        if (!ind || ind.quar || ind.zeroVol || ind.avgVal30 < 5e6) continue;
        if (ind.c > ind.hi50 && ind.c > ind.sma200 && ind.avgVol20 > 0 && ind.v >= ind.avgVol20 * 1.3) {
          cands.push({ tk, score: ind.perf3M + Math.min((ind.v / ind.avgVol20) * 5, 20), atr0: ind.atr });
        }
      }
      cands.sort((a, b) => b.score - a.score);
      pendingBuys = cands.slice(0, 5 - openPos.length);
    }
  }

  const wins = closed.filter((t) => t.pnlPct > 0), losses = closed.filter((t) => t.pnlPct <= 0);
  const gw = wins.reduce((a, t) => a + t.pnlPct, 0), gl = Math.abs(losses.reduce((a, t) => a + t.pnlPct, 0));
  return {
    id: cfg.id, netRet: +((prevEq / INITIAL_CASH - 1) * 100).toFixed(1),
    maxDd: +maxDd.toFixed(1), pf: +(gl > 0 ? gw / gl : 0).toFixed(2),
    win: +(closed.length ? (wins.length / closed.length) * 100 : 0).toFixed(1),
    n: closed.length, ca: caExits, lock: lockSkips, zv: zvSkips,
  };
}

const cfgs = [
  { id: "BRK50_SMA50_OPEN_20pct", exit: "SMA50", slMult: 2.5, maxPosPct: 20, riskPct: 0 },
  { id: "BRK50_SMA50_OPEN_R1.5", exit: "SMA50", slMult: 2.5, maxPosPct: 20, riskPct: 1.5 },
  { id: "BRK50_SMA50_OPEN_R1.0", exit: "SMA50", slMult: 2.5, maxPosPct: 20, riskPct: 1.0 },
  { id: "BRK50_TRAIL4_R1.5", exit: "TRAIL4", slMult: 2.5, maxPosPct: 20, riskPct: 1.5 },
  { id: "BRK50_TRAIL4_R1.0", exit: "TRAIL4", slMult: 2.5, maxPosPct: 20, riskPct: 1.0 },
  { id: "BRK50_TRAIL3_R1.0", exit: "TRAIL3", slMult: 2.5, maxPosPct: 20, riskPct: 1.0 },
];
console.log("=== DISCOVERY (2013-2019) ===");
cfgs.forEach((c) => console.log(JSON.stringify(run(c, DISCOVERY))));
console.log("=== VALIDATION (2020-2023) ===");
cfgs.forEach((c) => console.log(JSON.stringify(run(c, VALIDATION))));
console.log("=== VALIDATION 2x SLIP (0.50%/leg) ===");
cfgs.forEach((c) => console.log(JSON.stringify(run({ ...c, slip: 0.005 }, VALIDATION))));
