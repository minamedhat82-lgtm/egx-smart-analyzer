/* Unit tests for EGXCore (zero external dependencies — run via `node tests/test_core.js`) */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const EGXCore = require("../src/core.js");

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}\n  ${err.message}`);
    process.exitCode = 1;
  }
}

const approx = (a, b, tol = 0.01, msg = "") => {
  assert.ok(Math.abs(a - b) <= tol, `${msg} Expected ${a} ≈ ${b} (±${tol})`);
};

test("calcThndrFee matches official 5,000 EGP example (11.75 EGP)", () => {
  const f = EGXCore.calcThndrFee(5000);
  approx(f.brokerFixed, 2.0, 0.001);
  approx(f.brokerVar, 5.0, 0.001);
  approx(f.egx, 0.5, 0.001);
  approx(f.mcdr, 0.5, 0.001);
  approx(f.fra, 1.0, 0.001); // minimum 1 EGP FRA
  approx(f.riskIns, 0.25, 0.001);
  approx(f.stamp, 2.5, 0.001);
  approx(f.total, 11.75, 0.001);
});

test("calcThndrFee applies Thndr Trader waiver & T0 stamp duty", () => {
  const traderFee = EGXCore.calcThndrFee(5000, { ...EGXCore.DEFAULT_FEES, thndrTrader: true });
  approx(traderFee.brokerFixed, 0, 0.001);
  approx(traderFee.brokerVar, 0, 0.001);
  approx(traderFee.total, 4.75, 0.001);

  const t0Fee = EGXCore.calcThndrFee(5000, { ...EGXCore.DEFAULT_FEES, isT0: true });
  approx(t0Fee.stamp, 1.25, 0.001); // 0.025%
  approx(t0Fee.total, 10.50, 0.001);

  // FRA cap at 250 EGP for very large orders (e.g., 10,000,000 EGP)
  const hugeFee = EGXCore.calcThndrFee(10_000_000);
  approx(hugeFee.fra, 250, 0.001);
});

test("normAr normalizes hamza, ta-marbuta, alif-maqsura, tashkeel, tatweel", () => {
  assert.strictEqual(EGXCore.normAr("ايديتا"), EGXCore.normAr("إيديتا"));
  assert.strictEqual(EGXCore.normAr("المصريه"), EGXCore.normAr("المصرية"));
  assert.strictEqual(EGXCore.normAr("فوري"), EGXCore.normAr("فورى"));
  assert.strictEqual(EGXCore.normAr("السُوَيْدِي"), EGXCore.normAr("السويدي"));
  assert.strictEqual(EGXCore.normAr("أبوـــقير"), EGXCore.normAr("ابوقير"));
});

test("SECTOR_OVERRIDES fixes known TradingView misclassifications", () => {
  assert.strictEqual(EGXCore.getNormalizedSectorKey({ ticker: "ATLC", industry: "Real Estate" }), "nbfs");
  assert.strictEqual(EGXCore.getNormalizedSectorKey({ ticker: "EGTS", industry: "Electric Utilities" }), "tourism");
  assert.strictEqual(EGXCore.getNormalizedSectorKey({ ticker: "AIDC", industry: "Regional Banks" }), "nbfs");
  assert.strictEqual(EGXCore.getNormalizedSectorKey({ ticker: "ISPH", sector: "Distribution Services" }), "distribution");
});

test("detectAnomalies flags ACTF high_div and skips D/E warning for banks/nbfs/distribution/real_estate", () => {
  const actfFlags = EGXCore.detectAnomalies({ ticker: "ACTF", divYield: 18.5, de: 4.2 });
  assert.ok(actfFlags.some((f) => f.code === "high_div"), "ACTF should trigger high_div");
  assert.ok(!actfFlags.some((f) => f.code === "high_de"), "nbfs should not trigger industrial high_de");

  const indFlags = EGXCore.detectAnomalies({ ticker: "XXXX", sectorKey: "industrials", pe: -5, de: 4.5, netIncomeGrowth: 250 });
  assert.ok(indFlags.some((f) => f.code === "neg_pe"));
  assert.ok(indFlags.some((f) => f.code === "high_de"));
  assert.ok(indFlags.some((f) => f.code === "jump_ni"));
});

test("sector-aware D/E & margin scoring treats distribution and banks fairly", () => {
  const base = { close: 10, currency: "EGP", roe: 30, pe: 8, pb: 1.5, de: 4.0, netMargin: 3.5, avgVal30: 20e6 };
  const dist = EGXCore.analyzeStock({ ...base, ticker: "ISPH" }, { capital: 100000 });
  const ind = EGXCore.analyzeStock({ ...base, ticker: "ZZZZ", sectorKey: "industrials" }, { capital: 100000 });
  assert.ok(dist.fScores.de > ind.fScores.de, `ISPH D/E score (${dist.fScores.de}) should exceed industrial (${ind.fScores.de})`);
  assert.ok(dist.fScores.netMargin > ind.fScores.netMargin, `ISPH margin score (${dist.fScores.netMargin}) should exceed industrial (${ind.fScores.netMargin})`);
});

test("ROE vs T-bill hurdle adjusts fundScore when T-bill rate changes", () => {
  const s = { ticker: "EFID", close: 20, currency: "EGP", roe: 30, pe: 9, pb: 2, avgVal30: 20e6 };
  const lowTbill = EGXCore.analyzeStock(s, { tbillRate: 15 });
  const highTbill = EGXCore.analyzeStock(s, { tbillRate: 35 });
  assert.ok(lowTbill.fScores.roe > highTbill.fScores.roe);
  assert.ok(lowTbill.roeExcess > 0 && highTbill.roeExcess < 0);
});

test("selectTop5 with maxPerSector=1 guarantees 5 distinct sectors", () => {
  const snap = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "latest.json"), "utf8"));
  const ctx = { capital: 100000, benchmark: snap.benchmark, tbillRate: EGXCore.DEFAULT_TBILL_PCT };
  const analyzed = snap.stocks
    .filter((s) => s.currency === "EGP" && (s.avgVal30 || 0) >= 10e6)
    .map((s) => EGXCore.analyzeStock(s, ctx))
    .sort((a, b) => b.totalScore - a.totalScore);
  const top5 = EGXCore.selectTop5(analyzed, 1);
  assert.strictEqual(top5.length, 5);
  const uniqueSectors = new Set(top5.map((x) => x.sectorKey));
  assert.strictEqual(uniqueSectors.size, 5, `Expected 5 distinct sectors, got: ${top5.map((x) => x.sectorKey).join(",")}`);
});

test("layoutLadderMarkers prevents horizontal overlap among close labels", () => {
  const markers = [
    { key: "SL", val: 95 },
    { key: "EL", val: 99 },
    { key: "NOW", val: 100, pinned: true },
    { key: "EH", val: 101 },
    { key: "TP1", val: 103 },
    { key: "TP2", val: 112 },
  ];
  const placed = EGXCore.layoutLadderMarkers(markers, 90, 115, 560, 34, 86);
  const nonPinned = placed.filter((m) => !m.isCenter);
  for (let i = 0; i < nonPinned.length; i++) {
    for (let j = i + 1; j < nonPinned.length; j++) {
      if (nonPinned[i].labelY === nonPinned[j].labelY) {
        assert.ok(
          Math.abs(nonPinned[i].x - nonPinned[j].x) >= 86,
          `Overlap detected between ${nonPinned[i].key} and ${nonPinned[j].key} on y=${nonPinned[i].labelY}`
        );
      }
    }
  }
});

test("computePortfolioItem handles DCA weighted avg, partial exit, REAL EGX T+2 settlement, and dividends", () => {
  const item = {
    ticker: "COMI",
    lots: [
      { shares: 100, price: 80, date: "2026-12-20" },
      { shares: 100, price: 100, date: "2026-12-22" },
    ],
    sells: [
      { shares: 50, price: 110, date: "2026-12-24" }, // Thu sell -> Sat=0, Sun=1 (NOT settled), Mon 2026-12-28=2 (SETTLED)
      { shares: 50, price: 120, date: "2026-12-22" }, // Tue sell -> Wed=1, Thu=2 (SETTLED by Thu/Sun)
    ],
    dividends: 250,
  };
  // On Saturday 2026-12-26, Thursday 2026-12-24 sell MUST STILL BE UNSETTLED (0 trading days elapsed!)
  const satRes = EGXCore.computePortfolioItem(item, 130, EGXCore.DEFAULT_FEES, "2026-12-26");
  assert.strictEqual(satRes.totalBoughtShares, 200);
  assert.strictEqual(satRes.totalSoldShares, 100);
  assert.strictEqual(satRes.remainShares, 100);
  approx(satRes.avgEntry, 90, 0.001);
  assert.strictEqual(satRes.status, "open");
  approx(satRes.unsettledProceeds, 5500 - EGXCore.calcThndrFee(5500).total, 0.01, "Thu sell unsettled on Sat");
  approx(satRes.settledProceeds, 6000 - EGXCore.calcThndrFee(6000).total, 0.01, "Tue sell settled on Sat");
  assert.strictEqual(satRes.nextSettleDate, "2026-12-28");

  // On Sunday 2026-12-27, Thursday sell has only 1 trading day elapsed -> still unsettled
  const sunRes = EGXCore.computePortfolioItem(item, 130, EGXCore.DEFAULT_FEES, "2026-12-27");
  approx(sunRes.unsettledProceeds, 5500 - EGXCore.calcThndrFee(5500).total, 0.01, "Thu sell unsettled on Sun");

  // On Monday 2026-12-28, Thursday sell hits T+2 trading days -> SETTLED
  const monRes = EGXCore.computePortfolioItem(item, 130, EGXCore.DEFAULT_FEES, "2026-12-28");
  assert.strictEqual(monRes.unsettledProceeds, 0, "Thu sell must settle on Monday");
  assert.ok(monRes.realizedNet > 0);
  assert.ok(monRes.unrealizedNet > 0);
  approx(monRes.totalNet, monRes.realizedNet + monRes.unrealizedNet + 250, 0.01);

  // Under T0 mode, all proceeds are settled immediately
  const resT0 = EGXCore.computePortfolioItem(item, 130, { ...EGXCore.DEFAULT_FEES, isT0: true }, "2026-12-26");
  assert.strictEqual(resT0.unsettledProceeds, 0);
  assert.ok(resT0.settledProceeds > satRes.settledProceeds);
});

test("EGX trading-day calendar skips weekends AND official holidays", () => {
  // 2027-01-06 is Wednesday; 2027-01-07 (Thu) is Coptic Christmas holiday; Fri/Sat weekend; Sun=1, Mon=2
  assert.strictEqual(EGXCore.addTradingDays("2027-01-06", 2), "2027-01-11");
  assert.strictEqual(EGXCore.countTradingDaysBetween("2026-12-24", "2026-12-26"), 0);
  assert.strictEqual(EGXCore.countTradingDaysBetween("2026-12-24", "2026-12-27"), 1);
  assert.strictEqual(EGXCore.countTradingDaysBetween("2026-12-24", "2026-12-28"), 2);
});

test("corpActionFlag (e.g. ELEC -33.33%) triggers warning, invalidated status, and 0 shares", () => {
  const s = {
    ticker: "ELEC",
    close: 1.04,
    change: -33.33,
    currency: "EGP",
    avgVal30: 25e6,
    atr: 0.08,
    sma20: 1.4,
    sma50: 1.35,
    corpActionFlag: true,
  };
  const a = EGXCore.analyzeStock(s, { capital: 100000 });
  assert.ok(a.anomalies.some((x) => x.code === "corp_action"), "Must flag corp_action");
  assert.strictEqual(a.tradeStatus.code, "invalidated", "Trade status must be invalidated");
  assert.strictEqual(a.shares, 0, "Position sizing must be 0 during unadjusted corp action");
});

test("TP1 uses real overhead chart resistance instead of synthetic 1.8x risk", () => {
  const s = {
    ticker: "TESTR",
    close: 100,
    currency: "EGP",
    avgVal30: 30e6,
    atr: 3.0,
    pivotS1: 96,
    pivotR1: 107,
    pivotR2: 118,
    sma50: 98,
    sma200: 90,
  };
  const a = EGXCore.analyzeStock(s, { capital: 100000 });
  assert.strictEqual(a.tp1Source, "resistance", "TP1 should come from real resistance");
  assert.strictEqual(a.tp1, 107, "TP1 should pick real R1 resistance (107)");
  assert.notStrictEqual(Number(a.rr1.toFixed(2)), 1.8, "R:R should reflect real chart resistance, not fixed 1.8");
});

test("analyzePortfolioRisk flags sector concentration >= 40% and high pairwise correlation", () => {
  const open = [
    { ticker: "COMI", remainShares: 500, curPrice: 120 }, // 60k banking
    { ticker: "HDBK", remainShares: 200, curPrice: 100 }, // 20k banking (80% total)
    { ticker: "EFID", remainShares: 1000, curPrice: 20 }, // 20k food
  ];
  const secMap = { COMI: "banking", HDBK: "banking", EFID: "food_bev" };
  const corrPairs = { "COMI:HDBK": 0.74 };
  const warns = EGXCore.analyzePortfolioRisk(open, secMap, corrPairs);
  assert.ok(warns.some((w) => w.type === "sector" && w.pct >= 40), "Should warn on 80% banking concentration");
  assert.ok(warns.some((w) => w.type === "corr" && w.r >= 0.74), "Should warn on COMI:HDBK r=0.74 correlation");
});

test("strict buy_now gate blocks low-score, thin-data, illiquid, low-R:R, and bear-market stocks", () => {
  const bullBench = { close: 52000, sma200: 50000, regime: "bullish" };
  const bearBench = { close: 49000, sma200: 51000, regime: "sideways" }; // below SMA200 = bear!

  // Good stock passing every single gate
  const good = {
    ticker: "GOOD", close: 100, currency: "EGP", avgVal30: 30e6,
    pe: 7, pb: 1.3, roe: 42, de: 0.2, netMargin: 28, divYield: 6, netIncomeGrowth: 40, revGrowth: 30,
    sma20: 99, sma50: 95, sma200: 85, rsi: 56, macd: 1.5, macdSignal: 1.0, adx: 30, atr: 3.0,
    pivotS1: 95, pivotR1: 112, pivotR2: 122, perf1M: 8, perf3M: 20,
  };
  const aGood = EGXCore.analyzeStock(good, { benchmark: bullBench, pauseInBear: true });
  assert.strictEqual(aGood.tradeStatus.code, "buy_now", `GOOD should be buy_now, got ${JSON.stringify(aGood.tradeStatus)}`);

  // Same stock during bear market (below SMA200) -> blocked!
  const aBear = EGXCore.analyzeStock(good, { benchmark: bearBench, pauseInBear: true });
  assert.strictEqual(aBear.tradeStatus.code, "wait", "Bear market must pause buy_now");

  // Thin fundamental coverage (1/8) even if in zone & high R:R -> blocked!
  const thin = { ...good, ticker: "THIN", pb: null, roe: null, de: null, netMargin: null, divYield: null, netIncomeGrowth: null, revGrowth: null };
  const aThin = EGXCore.analyzeStock(thin, { benchmark: bullBench, pauseInBear: true });
  assert.notStrictEqual(aThin.tradeStatus.code, "buy_now", "1/8 fundamental coverage must never be buy_now");

  // Low R:R (< 1.5) -> blocked!
  const lowRR = { ...good, ticker: "LOWR", pivotR1: 104 };
  const aLowRR = EGXCore.analyzeStock(lowRR, { benchmark: bullBench, pauseInBear: true });
  assert.notStrictEqual(aLowRR.tradeStatus.code, "buy_now", "R:R < 1.5 must never be buy_now");

  // Illiquid (< 10M EGP) -> blocked!
  const illiq = { ...good, ticker: "ILLQ", avgVal30: 3e6 };
  const aIlliq = EGXCore.analyzeStock(illiq, { benchmark: bullBench, pauseInBear: true });
  assert.notStrictEqual(aIlliq.tradeStatus.code, "buy_now", "avgVal30 < 10M must never be buy_now");

  // actionableOnly selectTop5 returns [] when zero buy_now stocks exist (never pads!)
  const onlyActionable = EGXCore.selectTop5([aThin, aLowRR, aIlliq], 0, { actionableOnly: true });
  assert.strictEqual(onlyActionable.length, 0, "actionableOnly must return empty array when no buy_now");
  const mixedActionable = EGXCore.selectTop5([aGood, aThin, aLowRR], 0, { actionableOnly: true });
  assert.deepStrictEqual(mixedActionable.map((x) => x.ticker), ["GOOD"]);
  assert.ok(aGood.tradeStatus.ar.includes("مستوفي شروط الفرز"), "buy_now must display honest screen-gate wording");
  assert.ok(aGood.tradeStatus.ar.includes("لم تثبت"), "buy_now must state unproven profitability");
});

test("computeOpenPortfolioRisk computes exact fee-aware loss if all stops hit, flags limit & missing SL", () => {
  const f = EGXCore.DEFAULT_FEES;
  // Open 1: 100 sh bought @ 100 (cost 10,000 + buyFee), SL @ 90 (proceeds 9,000 - sellFee)
  const p1 = EGXCore.computePortfolioItem({ ticker: "COMI", date: "2026-12-20", shares: 100, entryPrice: 100, sl: 90, lots: [{ shares: 100, price: 100, date: "2026-12-20" }], sells: [] }, 98, f, "2026-12-31");
  // Open 2: 200 sh bought @ 50, SL raised above BE @ 55 -> locked profit, 0 loss risk!
  const p2 = EGXCore.computePortfolioItem({ ticker: "ETEL", date: "2026-12-20", shares: 200, entryPrice: 50, sl: 55, lots: [{ shares: 200, price: 50, date: "2026-12-20" }], sells: [] }, 58, f, "2026-12-31");
  // Open 3: missing SL -> must NOT count as 0 silently; must increment missingSlCount!
  const p3 = EGXCore.computePortfolioItem({ ticker: "EFID", date: "2026-12-20", shares: 100, entryPrice: 20, lots: [{ shares: 100, price: 20, date: "2026-12-20" }], sells: [] }, 21, f, "2026-12-31");

  const expectedP1Loss = (10000 + EGXCore.calcThndrFee(10000, f).total) - (9000 - EGXCore.calcThndrFee(9000, f).total);
  const risk = EGXCore.computeOpenPortfolioRisk([p1, p2, p3], f, 15000, 6); // 6% of 15,000 = 900 EGP
  approx(risk.totalRiskFromCost, expectedP1Loss, 0.05, "Open risk must include buy+sell Thndr fees");
  assert.ok(risk.totalLockedProfit > 900, "SL > BE should register locked profit");
  assert.strictEqual(risk.missingSlCount, 1, "Must flag trade missing SL");
  assert.strictEqual(risk.overLimit, true, "1,040 / 15,000 (6.9%) > 6% limit must trigger overLimit");
});

test("computeJournalAnalytics handles empty closed trades as null/N/A and computes real PF, winRate, avgW/L, and recurring mistakes", () => {
  const emptyAn = EGXCore.computeJournalAnalytics([]);
  assert.strictEqual(emptyAn.closedCount, 0);
  assert.strictEqual(emptyAn.winRatePct, null);
  assert.strictEqual(emptyAn.profitFactor, null);

  const f = EGXCore.DEFAULT_FEES;
  // Win: buy 100 @ 100, sell 100 @ 104 (TP1 was 120 -> early exit!)
  const w1 = EGXCore.computePortfolioItem({ ticker: "COMI", date: "2026-12-10", shares: 100, entryPrice: 100, sl: 95, tp1: 120, lots: [{ shares: 100, price: 100, date: "2026-12-10" }], sells: [{ shares: 100, price: 104, date: "2026-12-15" }] }, 104, f, "2026-12-31");
  // Loss 1: buy 100 @ 100, no SL, sell @ 90
  const l1 = EGXCore.computePortfolioItem({ ticker: "AMOC", date: "2026-12-10", shares: 100, entryPrice: 100, lots: [{ shares: 100, price: 100, date: "2026-12-10" }], sells: [{ shares: 100, price: 90, date: "2026-12-15" }] }, 90, f, "2026-12-31");
  // Loss 2: repeat loser AMOC with SL 95 exited @ 92 (slipped >1.5% past SL!)
  const l2 = EGXCore.computePortfolioItem({ ticker: "AMOC", date: "2026-12-18", shares: 100, entryPrice: 100, sl: 95, lots: [{ shares: 100, price: 100, date: "2026-12-18" }], sells: [{ shares: 100, price: 92, date: "2026-12-22" }] }, 92, f, "2026-12-31");

  const an = EGXCore.computeJournalAnalytics([w1, l1, l2]);
  assert.strictEqual(an.closedCount, 3);
  approx(an.winRatePct, 33.33, 0.1);
  assert.ok(an.profitFactor > 0 && an.profitFactor < 0.3, "PF should be low (<0.3)");
  assert.ok(an.totalFeesPaid > 0);
  const codes = an.recurringMistakes.map((m) => m.code);
  assert.ok(codes.includes("no_sl"), "Should detect no_sl mistake");
  assert.ok(codes.includes("sl_slip"), "Should detect slipped past SL mistake");
  assert.ok(codes.includes("early_exit"), "Should detect early TP1 exit");
  assert.ok(codes.includes("repeat_loser"), "Should detect repeat loser AMOC");
});

test("computeBenchmarkComparison handles deposits/withdrawals via Modified Dietz & honest date bounds", () => {
  const empty = EGXCore.computeBenchmarkComparison({ currentPortfolioValue: 0, cashflows: [], benchPoints: [], todayIso: "2026-12-31" });
  assert.strictEqual(empty.hasData, false);

  const bench = [
    { date: "2025-01-02", value: 100 },
    { date: "2025-07-02", value: 120 },
    { date: "2026-01-02", value: 150 },
  ];
  // Deposit 100k on 2025-01-02 (+50% EGX30 -> 150k), deposit 50k on 2025-07-02 (+25% EGX30 -> 62.5k), total equiv = 212.5k
  const r = EGXCore.computeBenchmarkComparison({
    currentPortfolioValue: 195000,
    cashflows: [
      { date: "2025-01-02", type: "deposit", amount: 100000 },
      { date: "2025-07-02", type: "deposit", amount: 50000 },
    ],
    benchPoints: bench,
    tbillAnnualPct: 24,
    todayIso: "2026-01-02",
  });
  assert.strictEqual(r.hasData, true);
  assert.strictEqual(r.egx30Available, true);
  approx(r.egx30EquivValue, 212500, 100);
  approx(r.myNetGainEgp, 45000, 1);
  assert.ok(r.tbillEquivValue > 175000 && r.tbillEquivValue < 185000, `T-bill equiv unexpected: ${r.tbillEquivValue}`);
  assert.ok(r.alphaVsEgx30Pct < 0, "195k vs 212.5k EGX30 proxy must be negative alpha");

  // Date before benchmark start -> honestly mark egx30Available = false (never extrapolate!)
  const old = EGXCore.computeBenchmarkComparison({
    currentPortfolioValue: 120000,
    cashflows: [{ date: "2023-06-01", type: "deposit", amount: 100000 }],
    benchPoints: bench,
    tbillAnnualPct: 24,
    todayIso: "2026-01-02",
  });
  assert.strictEqual(old.egx30Available, false);
  assert.strictEqual(old.egx30EquivValue, null);
});

test("evaluateCustomAlert handles price, N-day breakout, and volume_spike cleanly without faking missing data", () => {
  const s = { ticker: "COMI", close: 130, relVol: 2.5, pivotR1: 128 };
  assert.strictEqual(EGXCore.evaluateCustomAlert({ type: "price_above", threshold: 128 }, s, null).triggered, true);
  assert.strictEqual(EGXCore.evaluateCustomAlert({ type: "price_above", threshold: 135 }, s, null).triggered, false);
  assert.strictEqual(EGXCore.evaluateCustomAlert({ type: "price_below", threshold: 130 }, s, null).triggered, true);
  assert.strictEqual(EGXCore.evaluateCustomAlert({ type: "volume_spike", threshold: 2.0 }, s, null).triggered, true);
  const missVol = EGXCore.evaluateCustomAlert({ type: "volume_spike", threshold: 2.0 }, { ticker: "X", close: 10, relVol: null }, null);
  assert.strictEqual(missVol.available, false);
  // Real 20 completed bars ending 2026-12-30 where the LAST completed session (2026-12-30) has high 135 (prior 19 days = 125)
  const bars = Array.from({ length: 20 }, (_, i) => [
    `2026-12-${String(i + 1).padStart(2, "0")}`,
    120,
    i === 19 ? 135 : 125,
    118,
    122,
    1e6,
  ]);
  // Price 130 must NOT trigger breakout above 135 (verifies last completed bar is NOT dropped!)
  const notBrk = EGXCore.evaluateCustomAlert({ type: "breakout", threshold: 20 }, { ticker: "COMI", close: 130 }, bars, "2026-12-31");
  assert.strictEqual(notBrk.available, true);
  assert.strictEqual(notBrk.targetValue, 135);
  assert.strictEqual(notBrk.triggered, false);
  // Price 136 DOES trigger breakout above 135
  const yesBrk = EGXCore.evaluateCustomAlert({ type: "breakout", threshold: 20 }, { ticker: "COMI", close: 136 }, bars, "2026-12-31");
  assert.strictEqual(yesBrk.triggered, true);

  // Holiday calendar expiry check
  const expSoon = EGXCore.getHolidayCalendarStatus("2027-12-01");
  assert.strictEqual(expSoon.expiringSoon, true);
  assert.strictEqual(expSoon.expired, false);
  const expired = EGXCore.getHolidayCalendarStatus("2028-01-02");
  assert.strictEqual(expired.expired, true);
});

test("getPortfolioEventsAndMorningSummary sorts closest to SL, flags earnings/corp actions, and matches news", () => {
  const openItems = [
    { ticker: "SAFE", mode: "real", remainShares: 100, curPrice: 100, sl: 85, tp1: 120, totalNet: 0, pnlPct: 0 },
    { ticker: "CLOSE", mode: "real", remainShares: 100, curPrice: 50, sl: 49, tp1: 60, totalNet: 0, pnlPct: 0 },
    { ticker: "HIT", mode: "real", remainShares: 100, curPrice: 20, sl: 21, tp1: 28, totalNet: -100, pnlPct: -5 },
  ];
  const allMap = {
    SAFE: { ticker: "SAFE", close: 100, earningsNextDate: "2027-01-10", divYield: 8.5 },
    CLOSE: { ticker: "CLOSE", close: 50, corpActionFlag: true, earningsNextDate: null },
    HIT: { ticker: "HIT", close: 20, earningsNextDate: "2027-05-01" },
  };
  const newsItems = [
    { title: "إفصاح مهم حول نتائج CLOSE السنوية", tickers: ["CLOSE"], publishedAt: "2026-12-31 10:00", link: "https://example.com/1" },
  ];
  const ms = EGXCore.getPortfolioEventsAndMorningSummary({ openItems, allMap, newsItems, todayIso: "2026-12-31", daysAhead: 30 });
  assert.strictEqual(ms.closestToSl[0].ticker, "HIT", "Breached SL must be first");
  assert.strictEqual(ms.closestToSl[1].ticker, "CLOSE", "Closest non-breached SL (2%) must be second");
  assert.ok(ms.events.some((e) => e.kind === "corp_action" && e.ticker === "CLOSE"));
  assert.ok(ms.events.some((e) => e.kind === "earnings" && e.ticker === "SAFE"));
  assert.ok(ms.events.some((e) => e.kind === "dividend" && e.ticker === "SAFE"));
  assert.ok(ms.missingEarningsDateTickers.includes("CLOSE"));
  assert.strictEqual(ms.relatedNews.length, 1);
});

if (!process.exitCode) {
  console.log(`\nALL ${passed} EGXCore unit tests passed.`);
}
