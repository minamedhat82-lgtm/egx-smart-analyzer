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
});

if (!process.exitCode) {
  console.log(`\nALL ${passed} EGXCore unit tests passed.`);
}
