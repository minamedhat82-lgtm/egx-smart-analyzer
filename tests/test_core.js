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

test("computePortfolioItem handles DCA weighted avg, partial exit, T+2 settlement, and dividends", () => {
  const item = {
    ticker: "COMI",
    lots: [
      { shares: 100, price: 80, date: "2026-12-20" },
      { shares: 100, price: 100, date: "2026-12-22" },
    ],
    sells: [
      { shares: 50, price: 110, date: "2026-12-26" }, // 1 day before 2026-12-27 -> unsettled under T+2
      { shares: 50, price: 120, date: "2026-12-24" }, // 3 days before 2026-12-27 -> settled under T+2
    ],
    dividends: 250,
  };
  const res = EGXCore.computePortfolioItem(item, 130, EGXCore.DEFAULT_FEES, "2026-12-27");
  assert.strictEqual(res.totalBoughtShares, 200);
  assert.strictEqual(res.totalSoldShares, 100);
  assert.strictEqual(res.remainShares, 100);
  approx(res.avgEntry, 90, 0.001);
  assert.strictEqual(res.status, "open");
  assert.ok(res.unsettledProceeds > 0, "Recent sell should be unsettled under T+2");
  assert.ok(res.settledProceeds > 0, "Older sell should be settled under T+2");
  approx(res.unsettledProceeds, 5500 - EGXCore.calcThndrFee(5500).total, 0.01);
  approx(res.settledProceeds, 6000 - EGXCore.calcThndrFee(6000).total, 0.01);
  assert.ok(res.realizedNet > 0);
  assert.ok(res.unrealizedNet > 0);
  approx(res.totalNet, res.realizedNet + res.unrealizedNet + 250, 0.01);

  // Under T0 mode, all proceeds are settled immediately
  const resT0 = EGXCore.computePortfolioItem(item, 130, { ...EGXCore.DEFAULT_FEES, isT0: true }, "2026-12-27");
  assert.strictEqual(resT0.unsettledProceeds, 0);
  assert.ok(resT0.settledProceeds > res.settledProceeds);
});

if (!process.exitCode) {
  console.log(`\nALL ${passed} EGXCore unit tests passed.`);
}
