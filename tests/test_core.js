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
  approx(r.tbillNetAnnualPct, 19.2, 0.001, "24% gross T-bill must net 19.2% after 20% tax");
  const expectedNetTbill = 100000 * Math.pow(1.192, 365 / 365) + 50000 * Math.pow(1.192, 184 / 365);
  approx(r.tbillEquivValue, expectedNetTbill, 10, `T-bill equiv unexpected: ${r.tbillEquivValue}`);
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

test("computeOpenPortfolioRisk tracks id, breached SL actual loss, and unprotected value/pct", () => {
  const f = EGXCore.DEFAULT_FEES;
  // Breached SL: bought 100 @ 100, SL @ 90, crashed to 60 (actual loss ~4,031.6 EGP = 20.16% of 20k capital)
  const crashed = EGXCore.computePortfolioItem(
    { id: "t-crash", ticker: "COMI", date: "2026-12-20", shares: 100, entryPrice: 100, sl: 90, lots: [{ shares: 100, price: 100, date: "2026-12-20" }], sells: [] },
    60, f, "2026-12-31"
  );
  // Same ticker COMI, separate trade id, missing SL -> must NOT collide on ticker and must count in unprotectedValue
  const noSl = EGXCore.computePortfolioItem(
    { id: "t-nosl", ticker: "COMI", date: "2026-12-22", shares: 50, entryPrice: 60, lots: [{ shares: 50, price: 60, date: "2026-12-22" }], sells: [] },
    60, f, "2026-12-31"
  );
  // Breached raised SL: bought 100 @ 50, SL @ 55, gapped down to 45 -> 0 locked profit, real loss vs cost!
  const gapBelowRaised = EGXCore.computePortfolioItem(
    { ticker: "ETEL", date: "2026-12-20", shares: 100, entryPrice: 50, sl: 55, lots: [{ shares: 100, price: 50, date: "2026-12-20" }], sells: [] },
    45, f, "2026-12-31"
  );

  const risk1 = EGXCore.computeOpenPortfolioRisk([crashed, noSl], f, 20000, 6);
  const expectedActualLoss = (10000 + EGXCore.calcThndrFee(10000, f).total) - (6000 - EGXCore.calcThndrFee(6000, f).total);
  approx(risk1.totalRiskFromCost, expectedActualLoss, 0.05, "Breached SL must use actual curPx loss, not understated SL");
  assert.strictEqual(risk1.breachedSlCount, 1);
  assert.strictEqual(risk1.overLimit, true, "20%+ actual loss must trigger overLimit");
  assert.strictEqual(risk1.missingSlCount, 1);
  assert.strictEqual(risk1.hasUnmeasuredRisk, true);
  approx(risk1.unprotectedValue, 3000, 0.01);
  approx(risk1.unprotectedPct, 15, 0.01);
  assert.deepStrictEqual(risk1.perPosition.map((p) => p.id), ["t-crash", "t-nosl"]);

  const risk2 = EGXCore.computeOpenPortfolioRisk([gapBelowRaised], f, 20000, 6);
  assert.strictEqual(risk2.perPosition[0].id, null);
  assert.strictEqual(risk2.perPosition[0].breached, true);
  assert.strictEqual(risk2.totalLockedProfit, 0, "Gapped below raised SL must have 0 locked profit");
  assert.ok(risk2.totalRiskFromCost > 500, "Gapped below entry must register real loss risk");
  assert.strictEqual(risk2.hasUnmeasuredRisk, false);
  assert.strictEqual(risk2.unprotectedValue, 0);
  assert.strictEqual(risk2.unprotectedPct, 0);
});

test("analyzePortfolioRisk flags 100% single-sector concentration with 2+ stocks but not single-stock portfolio", () => {
  const secMap = { COMI: "banks", HDBK: "banks", CIEB: "banks" };
  const threeBanks = [
    { ticker: "COMI", remainShares: 100, curPrice: 100 },
    { ticker: "HDBK", remainShares: 100, curPrice: 80 },
    { ticker: "CIEB", remainShares: 100, curPrice: 20 },
  ];
  const warns = EGXCore.analyzePortfolioRisk(threeBanks, secMap, {});
  const secWarn = warns.find((w) => w.type === "sector");
  assert.ok(secWarn, "3 stocks all in 1 sector (100% banks) must trigger sector concentration warning");
  assert.strictEqual(secWarn.pct, 100);
  assert.strictEqual(secWarn.sectorKey, "banks");

  const oneStock = [{ ticker: "COMI", remainShares: 100, curPrice: 100 }];
  const oneWarns = EGXCore.analyzePortfolioRisk(oneStock, secMap, {});
  assert.strictEqual(oneWarns.filter((w) => w.type === "sector").length, 0, "Single open position should not warn on sector concentration");
});

test("computeBenchmarkComparison clamps profit withdrawals >= 0, uses cumulative return on clamp, and ignores future cashflows", () => {
  const bench = [
    { date: "2025-01-02", value: 100 },
    { date: "2025-07-02", value: 100 },
    { date: "2026-01-02", value: 150 },
  ];
  // Profit withdrawal exceeding hypothetical benchmark balance: deposit 100k, double to 200k, withdraw 150k while EGX30 is flat, then EGX30 rises +50%
  const r = EGXCore.computeBenchmarkComparison({
    currentPortfolioValue: 60000,
    cashflows: [
      { date: "2025-01-02", type: "deposit", amount: 100000 },
      { date: "2025-07-02", type: "withdrawal", amount: 150000 },
      { date: "2026-06-01", type: "deposit", amount: 999999 }, // future-dated -> must be ignored!
    ],
    benchPoints: bench,
    tbillAnnualPct: 24,
    todayIso: "2026-01-02",
  });
  assert.strictEqual(r.hasData, true);
  assert.strictEqual(r.totalDeposited, 100000, "Future deposit after todayIso must be filtered out");
  assert.strictEqual(r.totalWithdrawn, 150000);
  assert.strictEqual(r.egx30EquivValue, 0, "EGX30 hypothetical balance must clamp at 0, never negative");
  assert.strictEqual(r.tbillEquivValue, 0, "T-bill hypothetical balance must clamp at 0, never negative");
  approx(r.egx30ReturnPct, 50, 0.01, "Rising index (+50%) must show +50% cumulative return when clamped");
  approx(r.tbillReturnPct, 19.2, 0.05, "After-tax 1Y T-bill return must equal +19.2%");
  approx(r.tbillNetAnnualPct, 19.2, 0.001);

  // All cashflows in the future -> hasData: false
  const futureOnly = EGXCore.computeBenchmarkComparison({
    currentPortfolioValue: 50000,
    cashflows: [{ date: "2027-05-01", type: "deposit", amount: 50000 }],
    benchPoints: bench,
    tbillAnnualPct: 24,
    todayIso: "2026-01-02",
  });
  assert.strictEqual(futureOnly.hasData, false);

  // Non-clamped partial withdrawal on rising index: deposit 100k @100, withdraw 50k @120 (bal 120k->70k), end @150 (bal 87.5k)
  const benchUp = [
    { date: "2025-01-02", value: 100 },
    { date: "2025-07-02", value: 120 },
    { date: "2026-01-02", value: 150 },
  ];
  const rPart = EGXCore.computeBenchmarkComparison({
    currentPortfolioValue: 90000,
    cashflows: [
      { date: "2025-01-02", type: "deposit", amount: 100000 },
      { date: "2025-07-02", type: "withdrawal", amount: 50000 },
    ],
    benchPoints: benchUp,
    tbillAnnualPct: 24,
    todayIso: "2026-01-02",
  });
  approx(rPart.egx30EquivValue, 87500, 1);
  assert.ok(rPart.egx30ReturnPct > 45 && rPart.egx30ReturnPct < 55, `Expected ~50% return, got ${rPart.egx30ReturnPct}`);
});

test("computePortfolioItem clamps out-of-order/excess sells and computeJournalAnalytics uses maxSellPrice & avgSellPrice", () => {
  const f = EGXCore.DEFAULT_FEES;
  // Out-of-order sell dated BEFORE buy: must not leave phantom -5,000 EGP unrealized loss!
  const outOfOrder = EGXCore.computePortfolioItem({
    ticker: "COMI",
    lots: [{ shares: 100, price: 100, date: "2026-12-20" }],
    sells: [{ shares: 50, price: 100, date: "2026-12-10" }],
  }, 100, f, "2026-12-31");
  assert.strictEqual(outOfOrder.totalSoldShares, 0);
  assert.strictEqual(outOfOrder.remainShares, 100);
  assert.strictEqual(outOfOrder.avgSellPrice, null);
  assert.ok(outOfOrder.unrealizedNet > -100 && outOfOrder.unrealizedNet < 0, `Flat trade should only reflect fees, got ${outOfOrder.unrealizedNet}`);

  // Excess sell (sell 150 on 100 bought): clamped to 100 shares cleanly
  const excessSell = EGXCore.computePortfolioItem({
    ticker: "ETEL",
    lots: [{ shares: 100, price: 100, date: "2026-12-10" }],
    sells: [{ shares: 150, price: 110, date: "2026-12-15" }],
  }, 110, f, "2026-12-31");
  assert.strictEqual(excessSell.totalSoldShares, 100);
  assert.strictEqual(excessSell.remainShares, 0);
  assert.strictEqual(excessSell.remainCost, 0);
  assert.strictEqual(excessSell.status, "closed");
  approx(excessSell.avgSellPrice, 110, 0.001);
  approx(excessSell.maxSellPrice, 110, 0.001);
  approx(excessSell.minSellPrice, 110, 0.001);

  // TP1 + BE partial exit: sell 50% @ TP1 (120), move SL to BE and exit remaining 50% @ 100.5 -> MUST NOT flag early_exit!
  const tp1Be = EGXCore.computePortfolioItem({
    ticker: "TMGH",
    sl: 95,
    tp1: 120,
    lots: [{ shares: 100, price: 100, date: "2026-12-10" }],
    sells: [
      { shares: 50, price: 120, date: "2026-12-15" },
      { shares: 50, price: 100.5, date: "2026-12-18" },
    ],
  }, 100.5, f, "2026-12-31");
  approx(tp1Be.avgSellPrice, 110.25, 0.001);
  approx(tp1Be.maxSellPrice, 120, 0.001);
  approx(tp1Be.minSellPrice, 100.5, 0.001);
  const anTp1Be = EGXCore.computeJournalAnalytics([tp1Be]);
  assert.ok(!anTp1Be.recurringMistakes.some((m) => m.code === "early_exit"), "TP1+BE partial exit must not trigger early_exit false positive");

  // Hidden SL slippage: 90% dumped at 90 (below SL 95), 10% sold at 96 -> lastSellPrice=96 but avgSellPrice=90.6 < 95*0.985 -> MUST flag sl_slip!
  const hiddenSlip = EGXCore.computePortfolioItem({
    ticker: "AMOC",
    sl: 95,
    tp1: 120,
    lots: [{ shares: 100, price: 100, date: "2026-12-10" }],
    sells: [
      { shares: 90, price: 90, date: "2026-12-14" },
      { shares: 10, price: 96, date: "2026-12-16" },
    ],
  }, 96, f, "2026-12-31");
  approx(hiddenSlip.avgSellPrice, 90.6, 0.001);
  const anSlip = EGXCore.computeJournalAnalytics([hiddenSlip]);
  assert.ok(anSlip.recurringMistakes.some((m) => m.code === "sl_slip"), "Heavy SL slippage masked by tiny final fill must still trigger sl_slip");
});

test("getPortfolioEventsAndMorningSummary avoids noisy first-word Arabic matches and matches via tickers/regex/full normAr", () => {
  const openItems = [
    { ticker: "EGAL", mode: "real", remainShares: 100, curPrice: 100, sl: 90, totalNet: 0, pnlPct: 0 },
    { ticker: "COMI", mode: "real", remainShares: 100, curPrice: 80, sl: 75, totalNet: 0, pnlPct: 0 },
    { ticker: "CAIR", mode: "real", remainShares: 100, curPrice: 10, sl: 9, totalNet: 0, pnlPct: 0 },
  ];
  const allMap = {
    EGAL: { ticker: "EGAL", close: 100, nameAr: "مصر للألومنيوم" },
    COMI: { ticker: "COMI", close: 80, nameAr: "البنك التجاري الدولي" },
    CAIR: { ticker: "CAIR", close: 10, nameAr: "القاهرة" },
  };
  const newsItems = [
    { title: "مصر توقع اتفاقية استثمار جديدة", tickers: [], link: "https://ex/1" }, // generic "مصر" -> must NOT match EGAL
    { title: "البنك المركزي يثبت أسعار الفائدة", tickers: [], link: "https://ex/2" }, // generic "البنك" -> must NOT match COMI
    { title: "القاهرة تستضيف قمة اقتصادية", tickers: [], link: "https://ex/3" }, // generic "القاهرة" -> must NOT match CAIR
    { title: "ECONOMIC growth forecast revised", tickers: [], link: "https://ex/4" }, // substring COMI inside ECONOMIC -> must NOT match COMI
    { title: "أرباح مصر للالومنيوم تقفز 40% هذا الربع", tickers: [], link: "https://ex/5" }, // full normAr name -> MUST match EGAL
    { title: "COMI announces quarterly dividend", tickers: [], link: "https://ex/6" }, // \bCOMI\b -> MUST match COMI
  ];
  const ms = EGXCore.getPortfolioEventsAndMorningSummary({ openItems, allMap, newsItems, todayIso: "2026-12-31" });
  const egal = ms.closestToSl.find((x) => x.ticker === "EGAL");
  const comi = ms.closestToSl.find((x) => x.ticker === "COMI");
  const cair = ms.closestToSl.find((x) => x.ticker === "CAIR");
  assert.deepStrictEqual(egal.news.map((n) => n.link), ["https://ex/5"]);
  assert.deepStrictEqual(comi.news.map((n) => n.link), ["https://ex/6"]);
  assert.strictEqual(cair.news.length, 0);
});

test("rebound entry mode never inverts entryLow > close or stopLoss >= close when close < pivotS1", () => {
  // Synthetic stock below SMA20 (-6.6%) AND below monthly pivotS1 (like ARCC/LCSW)
  const s = {
    ticker: "REBT",
    close: 55.45,
    currency: "EGP",
    avgVal30: 25e6,
    atr: 1.65,
    sma20: 59.38,
    sma50: 62.0,
    sma200: 65.0,
    pivotS1: 60.73,
    pivotR1: 68.0,
    pivotR2: 74.0,
  };
  const a = EGXCore.analyzeStock(s, { capital: 100000 });
  assert.strictEqual(a.entryMode, "rebound");
  assert.ok(a.entryLow <= s.close, `rebound entryLow (${a.entryLow}) must be <= close (${s.close})`);
  assert.ok(a.stopLoss < s.close, `rebound stopLoss (${a.stopLoss}) must be < close (${s.close})`);
  assert.notStrictEqual(a.tradeStatus.code, "invalidated", "Stock below pivotS1 must not be falsely invalidated");

  // Extreme ATR in short horizon still guarantees stopLoss < close
  const extreme = EGXCore.analyzeStock({ ...s, atr: 18 }, { capital: 100000, horizon: "short" });
  assert.strictEqual(extreme.entryMode, "rebound");
  assert.ok(extreme.entryLow <= s.close);
  assert.ok(extreme.stopLoss < s.close, `Extreme-ATR rebound stopLoss (${extreme.stopLoss}) must stay < close (${s.close})`);

  // Real latest.json regression check on ARCC, LCSW, SCEM
  const snap = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "latest.json"), "utf8"));
  for (const tk of ["ARCC", "LCSW", "SCEM"]) {
    const raw = snap.stocks.find((x) => x.ticker === tk);
    if (!raw) continue;
    const res = EGXCore.analyzeStock(raw, { capital: 100000, benchmark: snap.benchmark });
    assert.ok(res.entryLow <= raw.close, `${tk} entryLow (${res.entryLow}) > close (${raw.close})`);
    assert.ok(res.stopLoss < raw.close, `${tk} stopLoss (${res.stopLoss}) >= close (${raw.close})`);
    assert.notStrictEqual(res.tradeStatus.code, "invalidated", `${tk} must not be falsely invalidated`);
  }
});

test("calcPositionSize enforces fee-aware risk, maxPos, remainingRisk, availableCash, liquidity 5%, limits, and SL>=entry rejection", () => {
  const f = EGXCore.DEFAULT_FEES;

  // Reject stopLoss >= entryPrice with exact messages
  const eqSl = EGXCore.calcPositionSize({ capital: 100000, entryPrice: 100, stopLoss: 100 });
  assert.strictEqual(eqSl.valid, false);
  assert.strictEqual(eqSl.shares, 0);
  assert.strictEqual(eqSl.reasonAr, "وقف الخسارة يجب أن يكون أقل من سعر الدخول");
  assert.strictEqual(eqSl.reasonEn, "Stop loss must be below entry price");

  const gtSl = EGXCore.calcPositionSize({ capital: 100000, entryPrice: 100, stopLoss: 105 });
  assert.strictEqual(gtSl.valid, false);
  assert.strictEqual(gtSl.shares, 0);

  const badCap = EGXCore.calcPositionSize({ capital: 0, entryPrice: 100, stopLoss: 90 });
  assert.strictEqual(badCap.valid, false);

  // Fee-aware risk sizing: capital 100k, risk 1.5% = 1500 EGP, entry 100, SL 90 (risk/sh = 10)
  // Without fees, 150 shares = 1500; with Thndr buy+sell fees, max exact integer must be < 150!
  const rRisk = EGXCore.calcPositionSize({ capital: 100000, riskPct: 1.5, maxPosPct: 25, entryPrice: 100, stopLoss: 90, fees: f });
  assert.strictEqual(rRisk.valid, true);
  assert.strictEqual(rRisk.cappedBy, "risk");
  assert.ok(rRisk.shares > 0 && rRisk.shares < 150, `Fee-aware shares (${rRisk.shares}) must be < 150`);
  assert.ok(rRisk.totalRiskEgp <= 1500, `Total risk (${rRisk.totalRiskEgp}) must be <= 1500`);
  const nextLoss = (rRisk.shares + 1) * 10 + EGXCore.calcThndrFee((rRisk.shares + 1) * 100, f).total + EGXCore.calcThndrFee((rRisk.shares + 1) * 90, f).total;
  assert.ok(nextLoss > 1500, `shares+1 loss (${nextLoss}) must exceed 1500 budget (proves exact maximum)`);
  approx(rRisk.totalCost, rRisk.grossCost + rRisk.buyFee, 0.001);
  approx(rRisk.limitUp10, 110, 0.001);
  approx(rRisk.limitDown10, 90, 0.001);
  approx(rRisk.limitUp20, 120, 0.001);
  approx(rRisk.limitDown20, 80, 0.001);

  // Max position % cap: tight stop (entry 100, SL 99) -> capped by 25% maxPos = 25,000 EGP
  const rPos = EGXCore.calcPositionSize({ capital: 100000, riskPct: 2, maxPosPct: 25, entryPrice: 100, stopLoss: 99, fees: f });
  assert.strictEqual(rPos.cappedBy, "maxPos");
  assert.ok(rPos.totalCost <= 25000);
  const nextCost = (rPos.shares + 1) * 100 + EGXCore.calcThndrFee((rPos.shares + 1) * 100, f).total;
  assert.ok(nextCost > 25000);

  // Remaining open-risk cap: riskBudget 1500 > remainingRiskEgp 600
  const rRem = EGXCore.calcPositionSize({ capital: 100000, riskPct: 1.5, maxPosPct: 25, entryPrice: 100, stopLoss: 90, fees: f, remainingRiskEgp: 600 });
  assert.strictEqual(rRem.exceedsRemainingRisk, true);
  assert.strictEqual(rRem.cappedBy, "remainingRisk");
  assert.ok(rRem.totalRiskEgp <= 600 && rRem.shares < rRisk.shares);

  // Exhausted/negative remaining risk -> 0 shares
  const rZeroRem = EGXCore.calcPositionSize({ capital: 100000, riskPct: 1.5, entryPrice: 100, stopLoss: 90, fees: f, remainingRiskEgp: -100 });
  assert.strictEqual(rZeroRem.shares, 0);
  assert.strictEqual(rZeroRem.exceedsRemainingRisk, true);

  // Available cash cap: only 5,000 EGP cash available
  const rCash = EGXCore.calcPositionSize({ capital: 100000, riskPct: 1.5, maxPosPct: 25, entryPrice: 100, stopLoss: 90, fees: f, availableCash: 5000 });
  assert.strictEqual(rCash.exceedsCash, true);
  assert.strictEqual(rCash.cappedBy, "cash");
  assert.ok(rCash.totalCost <= 5000 && rCash.shares === 49);

  // Liquidity >5% check
  const rLiq = EGXCore.calcPositionSize({ capital: 100000, riskPct: 1.5, maxPosPct: 25, entryPrice: 100, stopLoss: 90, fees: f, avgVal30: 100000 });
  assert.strictEqual(rLiq.exceedsLiq5Pct, true, "grossCost ~14k > 5% of 100k avgVal30 must flag exceedsLiq5Pct");
  const rLiqOk = EGXCore.calcPositionSize({ capital: 100000, riskPct: 1.5, maxPosPct: 25, entryPrice: 100, stopLoss: 90, fees: f, avgVal30: 10000000 });
  assert.strictEqual(rLiqOk.exceedsLiq5Pct, false);
});

test("computeCashLedger handles empty cashflows honestly and tracks T+2 settled vs unsettled cash & equity", () => {
  const f = EGXCore.DEFAULT_FEES;
  const item = EGXCore.computePortfolioItem({
    ticker: "COMI",
    lots: [{ shares: 100, price: 100, date: "2026-12-20" }],
    sells: [
      { shares: 40, price: 120, date: "2026-12-22" }, // Tue -> settled on Sat 2026-12-26
      { shares: 20, price: 125, date: "2026-12-24" }, // Thu -> unsettled on Sat 2026-12-26 (settles Mon 2026-12-28)
    ],
    dividends: 300,
  }, 130, f, "2026-12-26");

  // Zero valid cashflows -> never invent cash!
  const noCf = EGXCore.computeCashLedger({ enrichedItems: [item], cashflows: [], todayIso: "2026-12-26" });
  assert.strictEqual(noCf.hasCashflows, false);
  assert.strictEqual(noCf.settledCash, null);
  assert.strictEqual(noCf.totalCash, null);
  assert.strictEqual(noCf.totalEquity, null);
  approx(noCf.openMarketValue, 40 * 130, 0.01);

  // Future-dated cashflows only -> still hasCashflows: false
  const futOnly = EGXCore.computeCashLedger({
    enrichedItems: [item],
    cashflows: [{ date: "2027-01-10", type: "deposit", amount: 50000 }],
    todayIso: "2026-12-26",
  });
  assert.strictEqual(futOnly.hasCashflows, false);
  assert.strictEqual(futOnly.settledCash, null);

  // Real cashflows on Saturday 2026-12-26 (Thu sell still unsettled)
  const cfs = [
    { date: "2026-12-01", type: "deposit", amount: 50000 },
    { date: "2026-12-10", type: "withdrawal", amount: 10000 },
    { date: "2027-01-10", type: "deposit", amount: 99999 }, // future -> ignored
  ];
  const satLedger = EGXCore.computeCashLedger({ enrichedItems: [item], cashflows: cfs, todayIso: "2026-12-26" });
  assert.strictEqual(satLedger.hasCashflows, true);
  assert.strictEqual(satLedger.totalDeposited, 50000);
  assert.strictEqual(satLedger.totalWithdrawn, 10000);
  assert.strictEqual(satLedger.netContributed, 40000);
  const expBuyOut = 10000 + EGXCore.calcThndrFee(10000, f).total;
  const expSettledSell = 4800 - EGXCore.calcThndrFee(4800, f).total;
  const expUnsettledSell = 2500 - EGXCore.calcThndrFee(2500, f).total;
  approx(satLedger.totalBuyOutflow, expBuyOut, 0.01);
  approx(satLedger.settledSellInflow, expSettledSell, 0.01);
  approx(satLedger.unsettledSellInflow, expUnsettledSell, 0.01);
  assert.strictEqual(satLedger.nextSettleDate, "2026-12-28");
  assert.strictEqual(satLedger.totalDividends, 300);
  approx(satLedger.settledCash, 40000 - expBuyOut + expSettledSell + 300, 0.01);
  approx(satLedger.totalCash, satLedger.settledCash + expUnsettledSell, 0.01);
  approx(satLedger.openMarketValue, 5200, 0.01);
  approx(satLedger.totalEquity, satLedger.totalCash + 5200, 0.01);

  // On Monday 2026-12-28, Thu sell settles -> unsettledSellInflow = 0, settledCash === totalCash
  const monItem = EGXCore.computePortfolioItem({
    ticker: "COMI",
    lots: [{ shares: 100, price: 100, date: "2026-12-20" }],
    sells: [
      { shares: 40, price: 120, date: "2026-12-22" },
      { shares: 20, price: 125, date: "2026-12-24" },
    ],
    dividends: 300,
  }, 130, f, "2026-12-28");
  const monLedger = EGXCore.computeCashLedger({ enrichedItems: [monItem], cashflows: cfs, todayIso: "2026-12-28" });
  assert.strictEqual(monLedger.unsettledSellInflow, 0);
  assert.strictEqual(monLedger.nextSettleDate, null);
  approx(monLedger.settledCash, satLedger.totalCash, 0.01);
  approx(monLedger.totalEquity, satLedger.totalEquity, 0.01);
});

test("computePortfolioItem honors frozen fees, per-sell isT0, lotDetails/sellDetails, R-multiple, and computeJournalAnalytics avgR", () => {
  const stdFees = EGXCore.DEFAULT_FEES;
  const traderFees = { ...EGXCore.DEFAULT_FEES, thndrTrader: true };

  // Frozen fees must NOT change when user toggles Thndr Trader setting!
  const frozenTrade = {
    ticker: "COMI",
    initialSl: 90,
    sl: 95,
    lots: [
      { shares: 100, price: 100, date: "2026-12-10", fee: 25.5, isT0: false },
    ],
    sells: [
      { shares: 50, price: 120, date: "2026-12-24", fee: 14.25, isT0: true }, // per-sell T0 -> settled immediately!
      { shares: 50, price: 120, date: "2026-12-24", fee: 0, isT0: false },    // frozen 0 fee, T+2 -> unsettled on Sat!
    ],
  };

  const resStd = EGXCore.computePortfolioItem(frozenTrade, 120, stdFees, "2026-12-26");
  const resTrader = EGXCore.computePortfolioItem(frozenTrade, 120, traderFees, "2026-12-26");
  approx(resStd.totalBuyFees, 25.5, 0.001);
  approx(resTrader.totalBuyFees, 25.5, 0.001, "Frozen buy fee must not shift with fee settings");
  approx(resStd.totalSellFees, 14.25, 0.001, "Frozen sell fee including 0 must be respected");
  approx(resTrader.totalSellFees, 14.25, 0.001);
  approx(resStd.totalBuyOutflow, 10025.5, 0.001);
  assert.strictEqual(resStd.lotDetails.length, 1);
  assert.strictEqual(resStd.lotDetails[0].fee, 25.5);
  assert.strictEqual(resStd.sellDetails.length, 2);
  assert.strictEqual(resStd.sellDetails[0].isT0, true);
  assert.strictEqual(resStd.sellDetails[0].settled, true);
  assert.strictEqual(resStd.sellDetails[1].isT0, false);
  assert.strictEqual(resStd.sellDetails[1].settled, false);
  assert.strictEqual(resStd.sellDetails[1].settleDate, "2026-12-28");
  approx(resStd.settledSellInflow, 6000 - 14.25, 0.001);
  approx(resStd.unsettledProceeds, 6000, 0.001);

  // R-multiple check on closed trade
  const expInitRisk = 100 * (100 - 90) + 25.5 + EGXCore.calcThndrFee(100 * 90, stdFees).total;
  approx(resStd.initialRiskEgp, expInitRisk, 0.01);
  approx(resStd.rMultiple, resStd.totalNet / expInitRisk, 0.001);
  assert.ok(resStd.rMultiple > 1.8 && resStd.rMultiple < 2.0);

  // Second closed trade with losing -1R
  const loser = EGXCore.computePortfolioItem({
    ticker: "ETEL",
    initialSl: 90,
    sl: 90,
    lots: [{ shares: 100, price: 100, date: "2026-12-10" }],
    sells: [{ shares: 100, price: 90, date: "2026-12-15" }],
  }, 90, stdFees, "2026-12-26");
  approx(loser.rMultiple, -1.0, 0.001, "Exact SL exit should yield -1.0R");

  // Legacy closed trade with NO initialSl -> rMultiple must be null and not dilute avgR
  const legacy = EGXCore.computePortfolioItem({
    ticker: "EFID",
    lots: [{ shares: 100, price: 20, date: "2026-12-10" }],
    sells: [{ shares: 100, price: 25, date: "2026-12-15" }],
  }, 25, stdFees, "2026-12-26");
  assert.strictEqual(legacy.initialSl, null);
  assert.strictEqual(legacy.rMultiple, null);

  // Open trade with initialSl -> rMultiple must be null until closed
  const openWithSl = EGXCore.computePortfolioItem({
    ticker: "TMGH",
    initialSl: 60,
    lots: [{ shares: 100, price: 70, date: "2026-12-10" }],
    sells: [],
  }, 75, stdFees, "2026-12-26");
  assert.ok(openWithSl.initialRiskEgp > 1000);
  assert.strictEqual(openWithSl.rMultiple, null);

  // Analytics avgR and rTrackedCount
  const an = EGXCore.computeJournalAnalytics([resStd, loser, legacy, openWithSl]);
  assert.strictEqual(an.rTrackedCount, 2);
  approx(an.avgR, (resStd.rMultiple + loser.rMultiple) / 2, 0.001);

  const anNoR = EGXCore.computeJournalAnalytics([legacy]);
  assert.strictEqual(anNoR.rTrackedCount, 0);
  assert.strictEqual(anNoR.avgR, null);

  const anEmpty = EGXCore.computeJournalAnalytics([]);
  assert.strictEqual(anEmpty.rTrackedCount, 0);
  assert.strictEqual(anEmpty.avgR, null);
});

test("parseThndrOrderText parses Arabic, English, minimal, Arabic-Indic digits, and rejects invalid inputs", () => {
  const known = ["COMI", "ETEL", "EFID", "ARAB", "TMGH", "VLMRA"];

  const p1 = EGXCore.parseThndrOrderText("شراء 500 سهم COMI بسعر 128.50", known);
  assert.deepStrictEqual(p1, { ok: true, ticker: "COMI", shares: 500, price: 128.5, side: "buy" });

  const p2 = EGXCore.parseThndrOrderText("بيع 200 ETEL @ 145", known);
  assert.deepStrictEqual(p2, { ok: true, ticker: "ETEL", shares: 200, price: 145, side: "sell" });

  const p3 = EGXCore.parseThndrOrderText("Bought 300 EFID at 22.15");
  assert.deepStrictEqual(p3, { ok: true, ticker: "EFID", shares: 300, price: 22.15, side: "buy" });

  const p4 = EGXCore.parseThndrOrderText("ARAB 10000 0.276");
  assert.deepStrictEqual(p4, { ok: true, ticker: "ARAB", shares: 10000, price: 0.276, side: "buy" });

  // Case-insensitive match via knownTickers + commas + Arabic-Indic digits
  const p5 = EGXCore.parseThndrOrderText("شراء 1,500 سهم comi بسعر 128.50 ج.م", known);
  assert.deepStrictEqual(p5, { ok: true, ticker: "COMI", shares: 1500, price: 128.5, side: "buy" });

  const p6 = EGXCore.parseThndrOrderText("شراء ٥٠٠ سهم COMI بسعر ١٢٨٫٥٠", known);
  assert.deepStrictEqual(p6, { ok: true, ticker: "COMI", shares: 500, price: 128.5, side: "buy" });

  // Price before quantity with explicit labels + uppercase BUY stopword skipped
  const p7 = EGXCore.parseThndrOrderText("BUY TMGH @ 68.40 qty 1,250");
  assert.deepStrictEqual(p7, { ok: true, ticker: "TMGH", shares: 1250, price: 68.4, side: "buy" });

  const p8 = EGXCore.parseThndrOrderText("شراء COMI بسعر 128.50 عدد 500 سهم", known);
  assert.deepStrictEqual(p8, { ok: true, ticker: "COMI", shares: 500, price: 128.5, side: "buy" });

  // Invalid inputs
  assert.strictEqual(EGXCore.parseThndrOrderText("").ok, false);
  assert.strictEqual(EGXCore.parseThndrOrderText("COMI 500").ok, false);
  assert.strictEqual(EGXCore.parseThndrOrderText("Buy 100 EGP @ 50").ok, false);
  assert.strictEqual(EGXCore.parseThndrOrderText("شراء 50.5 سهم COMI بسعر 100", known).ok, false);
});

test("calcEMAArray & calcATR14Array compute exact EMA20/50/100 and Wilder ATR14", () => {
  // Constant series -> EMA equals constant from period-1 onward
  const const120 = Array.from({ length: 120 }, () => 50);
  for (const p of [20, 50, 100]) {
    const ema = EGXCore.calcEMAArray(const120, p);
    assert.strictEqual(ema.length, 120);
    for (let i = 0; i < p - 1; i++) assert.strictEqual(ema[i], null, `EMA${p}[${i}] must be null`);
    approx(ema[p - 1], 50, 1e-9, `EMA${p} seed`);
    approx(ema[119], 50, 1e-9, `EMA${p} tail`);
  }

  // Exact recursive EMA20, EMA50, EMA100 against manual reference calculation
  const seq = Array.from({ length: 140 }, (_, i) => 10 + i * 0.75 + (i % 5) * 0.4);
  const manualEma = (vals, p) => {
    const out = new Array(vals.length).fill(null);
    let sum = 0;
    for (let i = 0; i < p; i++) sum += vals[i];
    out[p - 1] = sum / p;
    const k = 2 / (p + 1);
    for (let i = p; i < vals.length; i++) out[i] = vals[i] * k + out[i - 1] * (1 - k);
    return out;
  };
  for (const p of [20, 50, 100]) {
    const got = EGXCore.calcEMAArray(seq, p);
    const exp = manualEma(seq, p);
    for (let i = 0; i < seq.length; i++) {
      if (exp[i] === null) assert.strictEqual(got[i], null);
      else approx(got[i], exp[i], 1e-9, `EMA${p}[${i}]`);
    }
  }
  // Too short -> all null
  assert.deepStrictEqual(EGXCore.calcEMAArray([1, 2, 3], 20), [null, null, null]);

  // Exact Wilder ATR14 with gaps (tests H-L, |H-prevC|, and |L-prevC|)
  const atrBars = [];
  for (let i = 0; i < 20; i++) {
    const d = `2026-01-${String(i + 1).padStart(2, "0")}`;
    // First 14 bars: constant H-L = 4, close = 100 (no gap) -> TR = 4, ATR[13] = 4
    if (i < 14) {
      atrBars.push([d, 100, 102, 98, 100, 100000]);
    } else if (i === 14) {
      // Gap UP: prevC=100, H=110, L=106, C=108 -> max(4, 10, 6) = 10 -> ATR[14] = (4*13 + 10)/14
      atrBars.push([d, 107, 110, 106, 108, 100000]);
    } else if (i === 15) {
      // Gap DOWN: prevC=108, H=101, L=96, C=98 -> max(5, 7, 12) = 12 -> ATR[15] = (ATR[14]*13 + 12)/14
      atrBars.push([d, 100, 101, 96, 98, 100000]);
    } else {
      atrBars.push([d, 98, 100, 96, 98, 100000]);
    }
  }
  const atr = EGXCore.calcATR14Array(atrBars);
  assert.strictEqual(atr.length, 20);
  for (let i = 0; i < 13; i++) assert.strictEqual(atr[i], null, `ATR[${i}] must be null`);
  approx(atr[13], 4, 1e-9, "ATR[13] SMA seed");
  const exp14 = (4 * 13 + 10) / 14;
  approx(atr[14], exp14, 1e-9, "ATR[14] gap-up Wilder smoothing");
  const exp15 = (exp14 * 13 + 12) / 14;
  approx(atr[15], exp15, 1e-9, "ATR[15] gap-down Wilder smoothing");
});

test("evaluateTrendFollowing enforces >= 300 bars strictly and validates all 7 conditions independently", () => {
  const mkDate = (idx) => {
    const dt = new Date(Date.UTC(2025, 0, 1 + idx));
    return dt.toISOString().slice(0, 10);
  };
  // Build clean uptrend of 310 bars: steady linear rise + final breakout bar with 2x volume
  const buildUptrendBars = (n = 310) => {
    const bars = [];
    for (let i = 0; i < n; i++) {
      const c = 100 + i * 0.2;
      const isLast = i === n - 1;
      const close = isLast ? c + 4 : c;
      const high = isLast ? close + 1 : c + 1;
      const low = c - 1;
      const vol = isLast ? 300000 : 150000; // exact 2.0x prior 20-day avg; 160+ * 150k > 24M EGP
      bars.push([mkDate(i), c, high, low, close, vol]);
    }
    return bars;
  };
  const buildBullIndexPoints = (n = 310) =>
    Array.from({ length: n }, (_, i) => ({ date: mkDate(i), value: 25000 + i * 30 }));
  const buildBullIndexOhlcv = (n = 310) =>
    Array.from({ length: n }, (_, i) => [mkDate(i), 25000 + i * 30, 25100 + i * 30, 24900 + i * 30, 25000 + i * 30, 1e7]);

  const goodBars = buildUptrendBars(310);
  const goodIdxPts = buildBullIndexPoints(310);
  const goodIdxOhlcv = buildBullIndexOhlcv(310);

  // 1. < 300 stock bars -> available: false (never substituted!)
  const shortStock = EGXCore.evaluateTrendFollowing({ bars: goodBars.slice(-299), indexBars: goodIdxPts });
  assert.strictEqual(shortStock.available, false);
  assert.strictEqual(shortStock.passed, false);
  assert.strictEqual(shortStock.reasonCode, "insufficient_stock_history");
  assert.strictEqual(shortStock.reasonAr, "غير متاح (أقل من 300 جلسة)");
  assert.strictEqual(shortStock.reasonEn, "N/A (< 300 sessions)");
  assert.strictEqual(shortStock.barsCount, 299);

  // 2. < 300 index bars -> available: false (never substituted!)
  const shortIdx = EGXCore.evaluateTrendFollowing({ bars: goodBars, indexBars: goodIdxPts.slice(-299) });
  assert.strictEqual(shortIdx.available, false);
  assert.strictEqual(shortIdx.passed, false);
  assert.strictEqual(shortIdx.reasonCode, "insufficient_index_history");
  assert.strictEqual(shortIdx.reasonAr, "بيانات المؤشر غير متاحة (أقل من 300 جلسة)");
  assert.strictEqual(shortIdx.reasonEn, "Index N/A (< 300 sessions)");
  assert.strictEqual(shortIdx.indexBarsCount, 299);

  // 3. All 7 conditions passing (with {date, value} index points AND OHLCV index bars)
  const passRes = EGXCore.evaluateTrendFollowing({ bars: goodBars, indexBars: goodIdxPts });
  assert.strictEqual(passRes.available, true);
  assert.strictEqual(passRes.passed, true);
  assert.deepStrictEqual(passRes.failedRules, []);
  assert.strictEqual(passRes.barsCount, 310);
  assert.strictEqual(passRes.indexBarsCount, 310);
  assert.strictEqual(passRes.lastDate, goodBars[309][0]);
  approx(passRes.volRatio, 2.0, 1e-9, "volRatio must use strictly prior 20 sessions");
  const expectedHigh55 = Math.max(...goodBars.slice(309 - 55, 309).map((b) => b[2]));
  approx(passRes.high55, expectedHigh55, 1e-9, "high55 must exclude breakout session");
  approx(passRes.distHigh55Pct, ((passRes.close - expectedHigh55) / expectedHigh55) * 100, 1e-9);
  const expectedAtr14 = EGXCore.calcATR14Array(goodBars)[309];
  const expectedHighestClose55 = Math.max(...goodBars.slice(309 - 54, 310).map((b) => b[4]));
  approx(passRes.atr14, expectedAtr14, 1e-9);
  approx(passRes.highestClose55, expectedHighestClose55, 1e-9);
  approx(passRes.trailingStop3Atr, expectedHighestClose55 - 3 * expectedAtr14, 1e-9);

  const passOhlcvIdx = EGXCore.evaluateTrendFollowing({ bars: goodBars, indexBars: goodIdxOhlcv });
  assert.strictEqual(passOhlcvIdx.passed, true);
  approx(passOhlcvIdx.indexEma100, passRes.indexEma100, 1e-9);

  // 4. Independent failure of EACH of the 7 conditions:
  // (a) EMA stack broken (ema20 <= ema50) while ema100Rising, breakout55, volExpansion, liquidity10M, indexAboveEma100, noCorpAction all pass
  const brokenStackBars = [];
  for (let i = 0; i < 310; i++) {
    let c;
    if (i < 285) c = 50 + i * 0.5; // strong uptrend 50 -> 192
    else if (i < 309) c = 192 - (i - 284) * 1.1; // short sharp pullback drops EMA20 below EMA50 while EMA100 stays rising vs 20d ago
    else c = 196; // breakout above prior 55-bar high (~193)
    const high = i === 309 ? 197 : c + 1;
    const low = c - 1;
    const vol = i === 309 ? 300000 : 150000;
    brokenStackBars.push([mkDate(i), c, high, low, c, vol]);
  }
  const failStack = EGXCore.evaluateTrendFollowing({ bars: brokenStackBars, indexBars: goodIdxPts });
  assert.strictEqual(failStack.available, true);
  assert.strictEqual(failStack.passed, false);
  assert.strictEqual(failStack.conditions.emaStack, false);
  assert.deepStrictEqual(failStack.failedRules, ["emaStack"]);

  // (b) EMA100 falling vs 20 sessions ago while all other 6 conditions pass
  const fallingEma100Bars = [];
  for (let i = 0; i < 310; i++) {
    let c;
    if (i < 250) c = 98;
    else if (i < 290) c = 110; // lifts EMA50 & EMA100 (~104.6 at i=289)
    else if (i < 302) c = 86;  // 12-bar dip pulls EMA100 down below ema100Prev20
    else if (i < 309) c = 109; // rebound restores close > EMA20 > EMA50 > EMA100 while EMA100 stays < ema100Prev20
    else c = 115;              // breakout > high55 (110.5)
    const high = c + 0.5;
    const low = c - 0.5;
    const vol = i === 309 ? 300000 : 150000;
    fallingEma100Bars.push([mkDate(i), c, high, low, c, vol]);
  }
  const failEma100Rising = EGXCore.evaluateTrendFollowing({ bars: fallingEma100Bars, indexBars: goodIdxPts });
  assert.strictEqual(failEma100Rising.available, true);
  assert.strictEqual(failEma100Rising.passed, false);
  assert.strictEqual(failEma100Rising.conditions.ema100Rising, false);
  assert.deepStrictEqual(failEma100Rising.failedRules, ["ema100Rising"]);

  // (c) Close <= High55 (breakout55 fails independently)
  const noBreakoutBars = buildUptrendBars(310);
  noBreakoutBars[309 - 10][2] = noBreakoutBars[309][4]; // prior bar high equals last close -> close <= high55
  const failBreakout = EGXCore.evaluateTrendFollowing({ bars: noBreakoutBars, indexBars: goodIdxPts });
  assert.strictEqual(failBreakout.passed, false);
  assert.strictEqual(failBreakout.conditions.breakout55, false);
  assert.deepStrictEqual(failBreakout.failedRules, ["breakout55"]);

  // (d) Volume < 1.5x prior 20-day average (volExpansion fails independently)
  const lowVolBars = buildUptrendBars(310);
  lowVolBars[309][5] = 223500; // 223500 / 150000 = 1.49x < 1.5x
  const failVol = EGXCore.evaluateTrendFollowing({ bars: lowVolBars, indexBars: goodIdxPts });
  assert.strictEqual(failVol.passed, false);
  assert.strictEqual(failVol.conditions.volExpansion, false);
  approx(failVol.volRatio, 1.49, 1e-9);
  assert.deepStrictEqual(failVol.failedRules, ["volExpansion"]);

  // (e) Liquidity < 10M EGP (and non-EGP currency) -> liquidity10M fails independently
  const failLiq = EGXCore.evaluateTrendFollowing({ bars: goodBars, indexBars: goodIdxPts, avgVal30: 9.9e6 });
  assert.strictEqual(failLiq.passed, false);
  assert.strictEqual(failLiq.conditions.liquidity10M, false);
  assert.deepStrictEqual(failLiq.failedRules, ["liquidity10M"]);

  const failCurrency = EGXCore.evaluateTrendFollowing({ bars: goodBars, indexBars: goodIdxPts, avgVal30: 25e6, currency: "USD" });
  assert.strictEqual(failCurrency.passed, false);
  assert.strictEqual(failCurrency.conditions.liquidity10M, false);
  assert.deepStrictEqual(failCurrency.failedRules, ["liquidity10M"]);

  // (f) Index <= indexEMA100 -> indexAboveEma100 fails independently
  const bearIdxPts = Array.from({ length: 310 }, (_, i) => ({ date: mkDate(i), value: 35000 - i * 25 }));
  const failIdx = EGXCore.evaluateTrendFollowing({ bars: goodBars, indexBars: bearIdxPts });
  assert.strictEqual(failIdx.passed, false);
  assert.strictEqual(failIdx.conditions.indexAboveEma100, false);
  assert.deepStrictEqual(failIdx.failedRules, ["indexAboveEma100"]);

  // (g) corpActionFlag = true -> noCorpAction fails independently
  const failCorp = EGXCore.evaluateTrendFollowing({ bars: goodBars, indexBars: goodIdxPts, corpActionFlag: true });
  assert.strictEqual(failCorp.passed, false);
  assert.strictEqual(failCorp.conditions.noCorpAction, false);
  assert.deepStrictEqual(failCorp.failedRules, ["noCorpAction"]);
});

if (!process.exitCode) {
  console.log(`\nALL ${passed} EGXCore unit tests passed.`);
}
