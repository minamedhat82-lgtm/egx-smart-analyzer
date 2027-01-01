import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import workerDefault, {
  getCairoClock,
  cairoLocalToUtcMs,
  isMorningWindow,
  isSessionWindow,
  evaluateHolidayCalendar,
  computeCompletedBreakoutHigh,
  computeEffectiveRange,
  runMorningSummary,
  runAlertsCheck,
} from "../worker/worker.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(__dirname);
const SHARED_HOLIDAYS = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "egx_holidays.json"), "utf8"));
const WRANGLER_TOML = fs.readFileSync(path.join(ROOT, "worker", "wrangler.toml"), "utf8");

function makeMockKV(initial = {}) {
  const store = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  return {
    _store: store,
    async get(key, opts) {
      if (!store.has(key)) return null;
      const raw = store.get(key);
      return opts && opts.type === "json" ? JSON.parse(raw) : raw;
    },
    async put(key, val) {
      store.set(key, typeof val === "string" ? val : JSON.stringify(val));
    },
  };
}

function makeEnv(kv) {
  return {
    EGX_KV: kv,
    AUTH_TOKEN: "test-secret-token",
    TELEGRAM_BOT_TOKEN: "123:ABC",
    TELEGRAM_CHAT_ID: "999999",
    DATA_BASE_URL: "https://example.test",
    ALLOWED_ORIGIN: "https://example.test",
  };
}

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
}

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}\n  ${err.message}`);
    process.exitCode = 1;
  }
}

// 1. Summer & Winter DST scheduling + wrangler.toml coverage
await test("DST Summer (UTC+3) & Winter (UTC+2) windows match Africa/Cairo & wrangler.toml crons", async () => {
  // Winter: 2027-01-12 (Tuesday, UTC+2)
  const wMorning = getCairoClock(new Date("2027-01-12T07:30:00Z")); // 09:30 Cairo
  const wOpen = getCairoClock(new Date("2027-01-12T08:00:00Z"));    // 10:00 Cairo
  const wClose = getCairoClock(new Date("2027-01-12T12:45:00Z"));   // 14:45 Cairo
  const wTooEarly = getCairoClock(new Date("2027-01-12T06:30:00Z")); // 08:30 Cairo
  assert.strictEqual(wMorning.time, "09:30");
  assert.strictEqual(isMorningWindow(wMorning), true);
  assert.strictEqual(isMorningWindow(wTooEarly), false);
  assert.strictEqual(isSessionWindow(wOpen), true);
  assert.strictEqual(isSessionWindow(wClose), true);

  // Summer: 2027-07-13 (Tuesday, UTC+3)
  const sMorning = getCairoClock(new Date("2027-07-13T06:30:00Z")); // 09:30 Cairo
  const sOpen = getCairoClock(new Date("2027-07-13T07:00:00Z"));    // 10:00 Cairo
  const sClose = getCairoClock(new Date("2027-07-13T11:45:00Z"));   // 14:45 Cairo
  const sAfter = getCairoClock(new Date("2027-07-13T12:00:00Z"));   // 15:00 Cairo
  assert.strictEqual(sMorning.time, "09:30");
  assert.strictEqual(isMorningWindow(sMorning), true);
  assert.strictEqual(isSessionWindow(sOpen), true);
  assert.strictEqual(isSessionWindow(sClose), true);
  assert.strictEqual(isSessionWindow(sAfter), false);

  // Verify wrangler.toml crons cover BOTH 06:30 & 07:30 UTC morning and 07-12 UTC at 5-min interval
  assert.ok(WRANGLER_TOML.includes('"30 6,7 * * 0-4"'), "wrangler.toml must trigger morning at 06:30 & 07:30 UTC");
  assert.ok(WRANGLER_TOML.includes('"*/5 7-12 * * 0-4"'), "wrangler.toml must poll every 5m across 07:00-12:55 UTC");

  // Verify cairoLocalToUtcMs handles both offsets accurately
  assert.strictEqual(new Date(cairoLocalToUtcMs("2027-01-12", 10, 0)).toISOString(), "2027-01-12T08:00:00.000Z");
  assert.strictEqual(new Date(cairoLocalToUtcMs("2027-07-13", 10, 0)).toISOString(), "2027-07-13T07:00:00.000Z");
});

// 2. Shared EGX holiday blocks sending + expiry warning throttled weekly
await test("Shared EGX holiday calendar blocks alerts on holidays & warns once/week near expiry", async () => {
  const tgSent = [];
  const kv = makeMockKV({
    user_rules: {
      updatedAt: "2027-01-06T12:00:00Z",
      positions: [{ id: "p1", ticker: "COMI", remainShares: 100, avgEntry: 125, sl: 120, tp1: 140, openedAt: "2027-01-05" }],
      alerts: [],
    },
  });
  const env = makeEnv(kv);
  const mockFetch = async (url, init) => {
    if (String(url).includes("egx_holidays.json")) return jsonResponse(SHARED_HOLIDAYS);
    if (String(url).includes("api.telegram.org")) {
      tgSent.push(JSON.parse(init.body).text);
      return jsonResponse({ ok: true });
    }
    throw new Error(`Unexpected fetch on holiday: ${url}`);
  };

  // 2027-01-07 is Thursday Coptic Christmas in data/egx_holidays.json
  const mRes = await runMorningSummary(env, false, { now: new Date("2027-01-07T07:30:00Z"), fetchFn: mockFetch });
  const aRes = await runAlertsCheck(env, false, { now: new Date("2027-01-07T09:00:00Z"), fetchFn: mockFetch });
  assert.strictEqual(mRes.reason, "holiday");
  assert.strictEqual(aRes.reason, "holiday");
  assert.strictEqual(tgSent.length, 0, "Zero Telegram alerts should fire on EGX holiday");

  // Expiry warning: 2027-12-01 (30 days before validThrough 2027-12-31 <= 45 warnDays)
  const expStatus = evaluateHolidayCalendar(SHARED_HOLIDAYS, "2027-12-01");
  assert.strictEqual(expStatus.expiringSoon, true);
  assert.strictEqual(expStatus.daysRemaining, 30);

  const kv2 = makeMockKV({
    user_rules: { positions: [{ id: "p1", ticker: "COMI", remainShares: 100, avgEntry: 125, sl: 110, openedAt: "2027-11-01" }], alerts: [] },
  });
  const env2 = makeEnv(kv2);
  const expMsgs = [];
  const mockExpFetch = async (url, init) => {
    if (String(url).includes("egx_holidays.json")) return jsonResponse(SHARED_HOLIDAYS);
    if (String(url).includes("scanner.tradingview.com")) return jsonResponse({ data: [{ s: "EGX:COMI", d: [130, 129, 131, 128, 130, 129.5, 130.5, 129, 500000, 400000, 1.2, "delayed_streaming_900"] }] });
    if (String(url).includes("api.telegram.org")) { expMsgs.push(JSON.parse(init.body).text); return jsonResponse({ ok: true }); }
    return jsonResponse({});
  };
  await runAlertsCheck(env2, false, { now: new Date("2027-12-01T09:00:00Z"), fetchFn: mockExpFetch });
  assert.strictEqual(expMsgs.length, 1, "Should send 1 expiry warning");
  assert.ok(expMsgs[0].includes("قائمة إجازات البورصة تنتهي"));
  // Next day -> weekly throttle prevents duplicate spam
  await runAlertsCheck(env2, false, { now: new Date("2027-12-02T09:00:00Z"), fetchFn: mockExpFetch });
  assert.strictEqual(expMsgs.length, 1, "Should throttle expiry warning to once per week");
});

// 3. Intraday SL touch & bounce back (held pre-open) + no false trigger from pre-buy low (same-day entry)
await test("Intraday SL touch & bounce triggers for pre-open trade, and ignores pre-buy daily low for same-day entry", async () => {
  const tgSent = [];
  const kv = makeMockKV({
    user_rules: {
      positions: [
        // Held from yesterday: SL=120. Today dipped to 119.5 and bounced back to 124!
        { id: "held1", ticker: "COMI", remainShares: 200, avgEntry: 125, sl: 120, tp1: 140, openedAt: "2027-01-11", levelsUpdatedAt: "2027-01-11" },
        // Bought TODAY at 11:00 Cairo (09:00Z) with SL=100. Earlier at 10:15 stock dipped to daily low 98, now close=105, low5=104.5!
        { id: "new1", ticker: "ETEL", remainShares: 100, avgEntry: 104, sl: 100, tp1: 120, openedAt: "2027-01-12T09:00:00Z", levelsUpdatedAt: "2027-01-12T09:00:00Z" },
      ],
      alerts: [],
    },
  });
  const env = makeEnv(kv);
  const mockFetch = async (url, init) => {
    if (String(url).includes("egx_holidays.json")) return jsonResponse(SHARED_HOLIDAYS);
    if (String(url).includes("scanner.tradingview.com")) {
      return jsonResponse({
        data: [
          { s: "EGX:COMI", d: [124, 123, 126, 119.5, 124.2, 123.8, 124.5, 123.5, 900000, 800000, 1.1, "delayed_streaming_900"] },
          { s: "EGX:ETEL", d: [105, 101, 106, 98.0, 105.5, 104.5, 105.5, 104.0, 600000, 500000, 1.2, "delayed_streaming_900"] },
        ],
      });
    }
    if (String(url).includes("api.telegram.org")) { tgSent.push(JSON.parse(init.body).text); return jsonResponse({ ok: true }); }
    return jsonResponse({});
  };

  // Check at 11:10 Cairo (09:10Z — 10 min after ETEL buy)
  const r1 = await runAlertsCheck(env, false, { now: new Date("2027-01-12T09:10:00Z"), fetchFn: mockFetch });
  assert.strictEqual(r1.sent, 1, "Only COMI should trigger; ETEL pre-buy daily low 98 MUST NOT trigger");
  assert.ok(tgSent[0].includes("COMI") && tgSent[0].includes("119.50") && tgSent[0].includes("124.00"), `Unexpected msg: ${tgSent[0]}`);
  assert.ok(!tgSent[0].includes("ETEL"), "ETEL must not trigger from pre-buy daily low");

  // Check computeEffectiveRange 25 min after ETEL buy (09:25Z) when low5 touches 99.5 & bounces to 102
  const ck2 = getCairoClock(new Date("2027-01-12T09:25:00Z"));
  const rng = computeEffectiveRange({ close: 102, low: 98, high: 106, low5: 99.5, high5: 102.5, low15: 98.5, high15: 105 }, "2027-01-12T09:00:00Z", ck2);
  assert.strictEqual(rng.mode, "bar5_hl");
  assert.strictEqual(rng.low, 99.5, "Should use post-buy 5m low (99.5), NOT pre-buy daily low (98)");
});

// 4. TradingView source failure + anti-spam throttle + recovery alert
await test("TradingView failure alerts after 2 consecutive failures, throttles 60m, and sends 1 recovery message", async () => {
  const tgSent = [];
  const kv = makeMockKV({
    user_rules: { positions: [{ id: "p1", ticker: "COMI", remainShares: 100, avgEntry: 125, sl: 110, openedAt: "2027-01-10" }], alerts: [] },
  });
  const env = makeEnv(kv);
  let tvFail = true;
  const mockFetch = async (url, init) => {
    if (String(url).includes("egx_holidays.json")) return jsonResponse(SHARED_HOLIDAYS);
    if (String(url).includes("scanner.tradingview.com")) {
      if (tvFail) return new Response("Bad Gateway", { status: 502 });
      return jsonResponse({ data: [{ s: "EGX:COMI", d: [128, 127, 129, 126, 128.5, 127.8, 128.5, 127.5, 700000, 600000, 1.1, "delayed_streaming_900"] }] });
    }
    if (String(url).includes("api.telegram.org")) { tgSent.push(JSON.parse(init.body).text); return jsonResponse({ ok: true }); }
    return jsonResponse({});
  };

  // Failure #1 (10:15 Cairo) -> no spam yet
  const f1 = await runAlertsCheck(env, false, { now: new Date("2027-01-12T08:15:00Z"), fetchFn: mockFetch });
  assert.strictEqual(f1.reason, "source_failed");
  assert.strictEqual(tgSent.length, 0);

  // Failure #2 (10:20 Cairo) -> sends 1 degradation warning
  await runAlertsCheck(env, false, { now: new Date("2027-01-12T08:20:00Z"), fetchFn: mockFetch });
  assert.strictEqual(tgSent.length, 1);
  assert.ok(tgSent[0].includes("تحذير فحص الأسعار") && tgSent[0].includes("502"));

  // Failure #3 (10:25 Cairo) -> throttled (no spam!)
  await runAlertsCheck(env, false, { now: new Date("2027-01-12T08:25:00Z"), fetchFn: mockFetch });
  assert.strictEqual(tgSent.length, 1, "Repeat failure within 60m must be throttled");

  // Recovery (10:30 Cairo) -> sends 1 recovery alert
  tvFail = false;
  const okRes = await runAlertsCheck(env, false, { now: new Date("2027-01-12T08:30:00Z"), fetchFn: mockFetch });
  assert.strictEqual(okRes.health.recoveredMsg, true);
  assert.strictEqual(tgSent.length, 2);
  assert.ok(tgSent[1].includes("عاد مصدر أسعار TradingView"));

  // Next healthy check (10:35 Cairo) -> silent (no duplicate recovery!)
  await runAlertsCheck(env, false, { now: new Date("2027-01-12T08:35:00Z"), fetchFn: mockFetch });
  assert.strictEqual(tgSent.length, 2);
});

// 5. Breakout includes last completed session (yesterday's bar!)
await test("Breakout alert includes yesterday's completed session high (does not drop last bar)", async () => {
  // 20 completed bars ending 2027-01-11: prior 19 days max=125, YESTERDAY (2027-01-11) high=135!
  const bars = [];
  for (let i = 1; i <= 20; i++) {
    const dt = `2026-12-${String(i).padStart(2, "0")}`;
    bars.push([i === 20 ? "2027-01-11" : dt, 120, i === 20 ? 135 : 125, 118, 124, 500000]);
  }
  const brk = computeCompletedBreakoutHigh(bars, 20, "2027-01-12");
  assert.strictEqual(brk.available, true);
  assert.strictEqual(brk.sessionsUsed, 20);
  assert.strictEqual(brk.lastCompletedDate, "2027-01-11");
  assert.strictEqual(brk.high, 135, "Yesterday's completed session high (135) MUST be included!");

  // If today's bar (2027-01-12) is ALREADY present in bars, it must be excluded while keeping 2027-01-11
  const barsWithToday = [...bars, ["2027-01-12", 130, 140, 129, 138, 600000]];
  const brk2 = computeCompletedBreakoutHigh(barsWithToday, 20, "2027-01-12");
  assert.strictEqual(brk2.high, 135);
  assert.strictEqual(brk2.lastCompletedDate, "2027-01-11");
});

// 6. Partial sell + SL update synced via /sync updates shares & monitors new SL level
await test("Partial sell sync updates remainShares & SL key so new breakeven SL triggers accurately", async () => {
  const kv = makeMockKV();
  const env = makeEnv(kv);
  const tgSent = [];

  // Initial sync: 500 shares, SL=118
  const sync1 = await workerDefault.fetch(new Request("https://w.test/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer test-secret-token" },
    body: JSON.stringify({
      updatedAt: "2027-01-11T10:00:00Z",
      alerts: [],
      positions: [{ id: "t1", ticker: "COMI", remainShares: 500, avgEntry: 125, sl: 118, tp1: 140, openedAt: "2027-01-10", levelsUpdatedAt: "2027-01-10" }],
    }),
  }), env);
  assert.strictEqual(sync1.status, 200);

  // Partial sell synced: 250 shares left, SL moved to breakeven 125.5 on 2027-01-11 (prior day)
  const sync2 = await workerDefault.fetch(new Request("https://w.test/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer test-secret-token" },
    body: JSON.stringify({
      updatedAt: "2027-01-11T12:00:00Z",
      alerts: [],
      positions: [{ id: "t1", ticker: "COMI", remainShares: 250, avgEntry: 125, sl: 125.5, tp1: 140, openedAt: "2027-01-10", levelsUpdatedAt: "2027-01-11T12:00:00Z" }],
    }),
  }), env);
  assert.strictEqual(sync2.status, 200);

  const mockFetch = async (url, init) => {
    if (String(url).includes("egx_holidays.json")) return jsonResponse(SHARED_HOLIDAYS);
    if (String(url).includes("scanner.tradingview.com")) return jsonResponse({ data: [{ s: "EGX:COMI", d: [125.2, 127, 127.5, 125.0, 125.5, 125.0, 126, 125.0, 800000, 600000, 1.3, "delayed_streaming_900"] }] });
    if (String(url).includes("api.telegram.org")) { tgSent.push(JSON.parse(init.body).text); return jsonResponse({ ok: true }); }
    return jsonResponse({});
  };

  const res = await runAlertsCheck(env, false, { now: new Date("2027-01-12T09:00:00Z"), fetchFn: mockFetch });
  assert.strictEqual(res.sent, 1);
  assert.ok(tgSent[0].includes("250 سهم") && tgSent[0].includes("125.50"), `Expected updated partial shares & BE SL in msg: ${tgSent[0]}`);
});

// 7. Stale quotes (>45 min unchanged during active session) trigger degradation warning + recovery
await test("Stale TradingView quotes unchanged >45m mid-session warn once & recover when volume moves", async () => {
  const tgSent = [];
  const kv = makeMockKV({
    user_rules: { positions: [{ id: "p1", ticker: "COMI", remainShares: 100, avgEntry: 125, sl: 110, openedAt: "2027-01-10" }], alerts: [] },
  });
  const env = makeEnv(kv);
  let vol = 500000;
  const mockFetch = async (url, init) => {
    if (String(url).includes("egx_holidays.json")) return jsonResponse(SHARED_HOLIDAYS);
    if (String(url).includes("scanner.tradingview.com")) {
      return jsonResponse({ data: [{ s: "EGX:COMI", d: [128, 127, 129, 126, 128, 127.8, 128.5, 127.5, vol, 600000, 1.0, "delayed_streaming_900"] }] });
    }
    if (String(url).includes("api.telegram.org")) { tgSent.push(JSON.parse(init.body).text); return jsonResponse({ ok: true }); }
    return jsonResponse({});
  };

  // Baseline sig at 11:00 Cairo (09:00Z)
  await runAlertsCheck(env, false, { now: new Date("2027-01-12T09:00:00Z"), fetchFn: mockFetch });
  assert.strictEqual(tgSent.length, 0);
  // 50 min later (11:50 Cairo): 1st stale detection (consecutive=1 -> no spam yet)
  await runAlertsCheck(env, false, { now: new Date("2027-01-12T09:50:00Z"), fetchFn: mockFetch });
  assert.strictEqual(tgSent.length, 0);
  // 55 min later (11:55 Cairo): 2nd consecutive stale detection -> sends warning!
  await runAlertsCheck(env, false, { now: new Date("2027-01-12T09:55:00Z"), fetchFn: mockFetch });
  assert.strictEqual(tgSent.length, 1);
  assert.ok(tgSent[0].includes("45 دقيقة"));
  // Volume updates at 12:00 Cairo -> sends recovery!
  vol = 620000;
  await runAlertsCheck(env, false, { now: new Date("2027-01-12T10:00:00Z"), fetchFn: mockFetch });
  assert.strictEqual(tgSent.length, 2);
  assert.ok(tgSent[1].includes("عاد مصدر أسعار TradingView"));
});

if (!process.exitCode) {
  console.log(`\nALL ${passed} Worker alert tests passed.`);
}
