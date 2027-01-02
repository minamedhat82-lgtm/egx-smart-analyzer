#!/usr/bin/env python3
"""Unit tests for EGX Python scripts (run via `python3 -m unittest tests/test_python.py`)."""

import json
import os
import sys
import tempfile
import unittest
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))

import egx_metadata as meta
import daily_report as dr
import track_record as tr


class TestEgxMetadata(unittest.TestCase):
    def test_all_latest_stocks_have_arabic_names(self):
        snap = json.load(open(os.path.join(ROOT, "data", "latest.json"), encoding="utf-8"))
        missing = [s["ticker"] for s in snap["stocks"] if not s.get("nameAr") or s["nameAr"] == s["ticker"]]
        self.assertEqual(missing, [], f"Missing Arabic names for: {missing}")
        self.assertGreaterEqual(len(meta.ARABIC_NAMES), 100)

    def test_sector_overrides_fix_misclassifications(self):
        self.assertEqual(meta.SECTOR_OVERRIDES["ATLC"], "nbfs")
        self.assertEqual(meta.SECTOR_OVERRIDES["EGTS"], "tourism")
        self.assertEqual(meta.SECTOR_OVERRIDES["AIDC"], "nbfs")
        self.assertEqual(meta.SECTOR_OVERRIDES["ISPH"], "distribution")

    def test_cairo_timezone_and_holidays(self):
        self.assertEqual(dr.CAIRO_TZ, ZoneInfo("Africa/Cairo"))
        self.assertIn("2027-01-07", meta.EGX_HOLIDAYS)
        self.assertIn("2027-10-06", meta.EGX_HOLIDAYS)
        self.assertGreater(meta.DEFAULT_TBILL_YIELD_PCT, 0)


class TestDailyReport(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.latest = json.load(open(os.path.join(ROOT, "data", "latest.json"), encoding="utf-8"))

    def test_is_market_stale(self):
        self.assertTrue(dr.is_market_stale(self.latest, self.latest))
        diff = json.loads(json.dumps(self.latest))
        diff["benchmark"]["close"] = self.latest["benchmark"]["close"] + 123.4
        self.assertFalse(dr.is_market_stale(self.latest, diff))
        self.assertFalse(dr.is_market_stale(self.latest, None))

    def test_build_report_respects_shariah_and_max_per_sector_and_watchlist(self):
        profile = {
            "horizon": "medium",
            "wFund": 50,
            "universe": "ALL",
            "shariahOnly": True,
            "minLiqM": 10,
            "maxPerSector": 1,
            "tbillRate": meta.DEFAULT_TBILL_YIELD_PCT,
            "watchlist": ["COMI"],
        }
        report = dr.build_report(self.latest, None, profile=profile)
        self.assertEqual(len(report["watchlist"]), 5)
        self.assertLessEqual(len(report["top5"]), 5)
        for s in report["top5"]:
            self.assertEqual(s["tradeStatus"], "buy_now")
        for s in report["watchlist"]:
            self.assertTrue(s["shariah"], f"{s['ticker']} is not Shariah compliant")
        sectors = [s["sectorKey"] for s in report["watchlist"]]
        self.assertEqual(len(set(sectors)), 5, f"Expected 5 distinct sectors in watchlist, got {sectors}")
        self.assertIn("القاهرة", report["generatedAt"])
        self.assertEqual(report["profile"]["maxPerSector"], 1)

    def test_telegram_html_escaping_and_truncation(self):
        report = dr.build_report(self.latest, None)
        if report["top5"]:
            report["top5"][0]["nameAr"] = "شركة <A & B>"
        else:
            report["top5"] = [{
                "rank": 1, "ticker": "TEST", "nameAr": "شركة <A & B>", "shariah": False,
                "totalScore": 80, "close": 10, "entryLow": 9.8, "entryHigh": 10.1,
                "sl": 9.2, "tp1": 11.5, "rr1": 1.8, "rs1M": 5.0,
            }]
        msg = dr.format_telegram_html(report)
        self.assertIn("&lt;A &amp; B&gt;", msg)
        self.assertNotIn("<A & B>", msg)
        # Empty top5 must explicitly state no opportunity today
        empty_rep = dr.build_report(self.latest, None)
        empty_rep["top5"] = []
        self.assertIn("مفيش سهم مستوفي الشروط النهارده", dr.format_telegram_html(empty_rep))
        truncated = dr._truncate_html_lines(["<b>line1</b>", "<b>" + ("x" * 50) + "</b>"], limit=20)
        self.assertEqual(truncated, "<b>line1</b>")


class TestTrackRecord(unittest.TestCase):
    def test_thndr_fee_matches_official_5000_egp(self):
        self.assertAlmostEqual(tr.thndr_fee(5000.0), 11.75, places=2)

    def test_build_track_record_math(self):
        with tempfile.TemporaryDirectory() as tmp:
            hdir = os.path.join(tmp, "history")
            os.makedirs(hdir)
            d1 = {
                "date": "2026-12-24",
                "egx30": 50000.0,
                "prices": {"COMI": 100.0, "EFID": 20.0},
                "top5": [{"ticker": "COMI", "close": 100.0}, {"ticker": "EFID", "close": 20.0}],
            }
            d2 = {
                "date": "2026-12-27",
                "egx30": 50500.0,  # +1.0%
                "prices": {"COMI": 105.0, "EFID": 21.0},  # +5.0% gross
                "top5": [{"ticker": "COMI", "close": 105.0}, {"ticker": "EFID", "close": 21.0}],
            }
            json.dump(d1, open(os.path.join(hdir, "2026-12-24.json"), "w"))
            json.dump(d2, open(os.path.join(hdir, "2026-12-27.json"), "w"))
            out_path = os.path.join(tmp, "track_record.json")
            res = tr.build_track_record(hdir, out_path)
            self.assertEqual(res["sessionsRecorded"], 2)
            self.assertEqual(res["summary"]["completedCohorts"], 1)
            active = [c for c in res["cohorts"] if c["status"] == "active"][0]
            self.assertAlmostEqual(active["egx30Pct"], 1.0, places=2)
            # +5% gross minus 0.25% entry slippage and ~0.36% round-trip Thndr fees = ~4.36% net
            self.assertGreater(active["top5NetPct"], 4.2)
            self.assertLess(active["top5NetPct"], 4.6)
            self.assertGreater(active["alphaPct"], 3.2)
            self.assertFalse(res["sampleReliable"])
            self.assertTrue(res["sampleWarning"])

    def test_replay_plan_pick_sl_tp_and_wait(self):
        pick = {"ticker": "COMI", "close": 100.0, "entryLow": 98.0, "entryHigh": 100.0, "sl": 94.0, "tp1": 108.0}
        # Never traded inside entry zone -> WAIT
        r_wait = tr.replay_plan_pick(pick, [{"date": "2026-12-28", "ohlc": {"COMI": [103, 105, 102, 104]}, "prices": {"COMI": 104}}])
        self.assertEqual(r_wait["status"], "waiting_entry")
        self.assertEqual(r_wait["exitReason"], "WAIT")
        # Enters at 99 then hits SL on next day
        r_sl = tr.replay_plan_pick(pick, [
            {"date": "2026-12-28", "ohlc": {"COMI": [99, 101, 98.5, 100]}, "prices": {"COMI": 100}},
            {"date": "2026-12-29", "ohlc": {"COMI": [98, 98.5, 93.5, 94]}, "prices": {"COMI": 94}},
        ])
        self.assertEqual(r_sl["status"], "closed")
        self.assertEqual(r_sl["exitReason"], "SL")
        self.assertLess(r_sl["netPct"], -5.0)
        # Enters at 99 then hits TP1 on next day
        r_tp = tr.replay_plan_pick(pick, [
            {"date": "2026-12-28", "ohlc": {"COMI": [99, 101, 98.5, 100]}, "prices": {"COMI": 100}},
            {"date": "2026-12-29", "ohlc": {"COMI": [101, 109, 100, 108.5]}, "prices": {"COMI": 108.5}},
        ])
        self.assertEqual(r_tp["status"], "closed")
        self.assertEqual(r_tp["exitReason"], "TP1")
        self.assertGreater(r_tp["netPct"], 7.5)

    def test_daily_report_excludes_corp_action_stocks(self):
        snap = json.loads(json.dumps(dr.load_json(os.path.join(ROOT, "data", "latest.json")))) if hasattr(dr, "load_json") else json.load(open(os.path.join(ROOT, "data", "latest.json"), encoding="utf-8"))
        # Flag current top candidate's ticker with a synthetic -33% corp action jump
        snap["stocks"].append({
            "ticker": "CAFAKE",
            "nameAr": "سهم إجراء رأسمالي",
            "nameEn": "Corp Action Co",
            "currency": "EGP",
            "indices": ["EGX30"],
            "avgVal30": 90e6,
            "close": 1.04,
            "change": -33.33,
            "pe": 2.0,
            "pb": 0.5,
            "roe": 60.0,
            "de": 0.1,
            "netMargin": 40.0,
            "divYield": 10.0,
            "corpActionFlag": True,
        })
        rep = dr.build_report(snap, None)
        tickers = [x["ticker"] for x in rep["top5"]]
        self.assertNotIn("CAFAKE", tickers)


class TestIntradayAndCorpActions(unittest.TestCase):
    def test_intraday_triggers_and_dedup(self):
        import intraday_alerts as ia
        plans = [
            {"ticker": "GOOD", "totalScore": 80, "fAvailCount": 8, "avgVal30": 30e6, "rr1": 1.9, "entryLow": 98, "entryHigh": 100, "sl": 93, "tp1": 110, "tp2": 120},
            {"ticker": "JUNK", "totalScore": 35, "fAvailCount": 1, "avgVal30": 15e6, "rr1": 1.9, "entryLow": 9, "entryHigh": 10, "sl": 8, "tp1": 12, "tp2": 14},
            {"ticker": "STOP", "totalScore": 75, "fAvailCount": 7, "avgVal30": 20e6, "rr1": 1.7, "entryLow": 50, "entryHigh": 52, "sl": 47, "tp1": 58, "tp2": 64},
            {"ticker": "WIN1", "totalScore": 78, "fAvailCount": 8, "avgVal30": 25e6, "rr1": 1.8, "entryLow": 20, "entryHigh": 21, "sl": 18, "tp1": 24, "tp2": 28},
        ]
        quotes = {
            "GOOD": {"close": 99.5, "change": 0.5, "high": 100, "low": 98.5},
            "JUNK": {"close": 9.5, "change": 0.0, "high": 9.6, "low": 9.4},
            "STOP": {"close": 46.5, "change": -4.0, "high": 49, "low": 46.0},
            "WIN1": {"close": 24.5, "change": 5.0, "high": 25.0, "low": 22.0},
        }
        alerts, sent = ia.evaluate_intraday_triggers(plans, quotes, "2026-12-31", [], "sideways")
        evs = {(a["ticker"], a["event"]) for a in alerts}
        self.assertIn(("GOOD", "entry"), evs)
        self.assertNotIn(("JUNK", "entry"), evs, "Low-score/thin-data stock must not fire buy alert")
        self.assertIn(("STOP", "sl"), evs)
        self.assertIn(("WIN1", "tp1"), evs)
        # Re-running same session with updated sent state emits 0 duplicate alerts
        alerts2, _ = ia.evaluate_intraday_triggers(plans, quotes, "2026-12-31", sent, "sideways")
        self.assertEqual(alerts2, [])

    def test_persistent_corp_action_quarantine_across_sessions(self):
        import update_egx_data as u
        with tempfile.TemporaryDirectory() as tmp:
            hdir = os.path.join(tmp, "history")
            os.makedirs(hdir)
            json.dump({"date": "2026-12-29", "prices": {"ELEC": 1.56}}, open(os.path.join(hdir, "2026-12-29.json"), "w"))
            json.dump({"date": "2026-12-30", "prices": {"ELEC": 1.04}}, open(os.path.join(hdir, "2026-12-30.json"), "w"))
            # Even though Dec 31 daily change is normal (-2.88%), ELEC must stay quarantined!
            snap = {"dateCairo": "2026-12-31", "stocks": [{"ticker": "ELEC", "close": 1.01, "change": -2.88}]}
            active = u.apply_corp_action_quarantine(snap, tmp, quarantine_days=60)
            self.assertIn("ELEC", active)
            self.assertTrue(snap["stocks"][0]["corpActionFlag"])
            self.assertGreater(snap["stocks"][0]["corpActionUntil"], "2027-03-01")


    def test_tentative_vs_confirmed_egx_holidays(self):
        import datetime
        import intraday_alerts as ia
        self.assertIn("2027-05-02", meta.EGX_HOLIDAYS)
        # Confirmed holidays MUST block session open
        self.assertFalse(ia.is_egx_session_open(datetime.datetime(2027, 1, 7, 11, 0, tzinfo=ia.CAIRO_TZ)))
        self.assertFalse(ia.is_egx_session_open(datetime.datetime(2027, 5, 2, 11, 0, tzinfo=ia.CAIRO_TZ)))
        self.assertFalse(ia.is_egx_session_open(datetime.datetime(2027, 5, 3, 11, 0, tzinfo=ia.CAIRO_TZ)))
        # Tentative cabinet-shift dates ("إجازة محتملة") MUST NOT hard-block live session alerts
        self.assertTrue(ia.is_egx_session_open(datetime.datetime(2027, 1, 28, 11, 0, tzinfo=ia.CAIRO_TZ)))
        self.assertTrue(ia.is_egx_session_open(datetime.datetime(2027, 7, 1, 11, 0, tzinfo=ia.CAIRO_TZ)))
        self.assertTrue(ia.is_egx_session_open(datetime.datetime(2027, 10, 7, 11, 0, tzinfo=ia.CAIRO_TZ)))


class TestOhlcSpliceAndNewsMatching(unittest.TestCase):
    def test_oras_splice_scale_reconciliation(self):
        import update_recent_ohlc as uro
        ohlc_obj = {
            "series": {
                "ORAS": [
                    ["2026-12-29", 70.0, 71.5, 69.5, 71.05, 1000],
                    ["2026-12-30", 71.05, 71.05, 71.05, 71.05, 0],
                ],
                "COMI": [
                    ["2026-12-30", 128.0, 128.25, 127.21, 127.21, 761680],
                ],
            }
        }
        bench_obj = {"points": []}
        latest = {
            "dateCairo": "2026-12-31",
            "stocks": [
                {"ticker": "ORAS", "open": 730.0, "high": 734.0, "low": 726.11, "close": 730.0, "volume": 106470},
                {"ticker": "COMI", "open": 127.21, "high": 128.7, "low": 127.21, "close": 128.6, "volume": 1775883},
            ],
        }
        uro.append_latest_snapshot(ohlc_obj, bench_obj, latest)
        self.assertTrue(ohlc_obj.get("reconciled"))
        self.assertIn("ORAS", ohlc_obj.get("reconciledTickers", {}))
        self.assertNotIn("COMI", ohlc_obj.get("reconciledTickers", {}))
        oras_bars = ohlc_obj["series"]["ORAS"]
        prev_c, cur_c = oras_bars[-2][4], oras_bars[-1][4]
        self.assertLess(abs(cur_c / prev_c - 1.0), 0.01, f"Expected reconciled ORAS splice, got {prev_c} -> {cur_c}")
        # Re-running with same snapshot is idempotent (no double rescaling)
        uro.append_latest_snapshot(ohlc_obj, bench_obj, latest)
        self.assertAlmostEqual(ohlc_obj["series"]["ORAS"][-2][4], prev_c, places=3)

        # Verify actual data/ohlc_recent.json has no >25% splice jump for ORAS between 2026-12-30 and 2026-12-31
        with open(os.path.join(ROOT, "data", "ohlc_recent.json"), encoding="utf-8") as f:
            real_ohlc = json.load(f)
        self.assertTrue(real_ohlc.get("reconciled"))
        by_dt = {r[0]: r[4] for r in real_ohlc["series"]["ORAS"]}
        self.assertIn("2026-12-30", by_dt)
        self.assertIn("2026-12-31", by_dt)
        self.assertLess(abs(by_dt["2026-12-31"] / by_dt["2026-12-30"] - 1.0), 0.25)

    def test_curated_arabic_alias_news_matching(self):
        import fetch_news as fn
        self.assertIn("ELEC", fn.match_tickers('أخر حق لمشتري سهم الكابلات الكهربائية في اكتتاب زيادة رأس المال'))
        self.assertIn("CCAP", fn.match_tickers('حق اكتتاب القلعة يكسب 24% في أسبوع نزيف البورصة'))
        self.assertIn("EFIH", fn.match_tickers('الرقابة المالية تعلن عدم ممانعتها لنشر تقرير إفصاح نظام الإثابة بـ"إي فاينانس"'))
        self.assertIn("ABUK", fn.match_tickers('نتائج أعمال أبو قير للأسمدة تفوق التوقعات'))
        self.assertIn("EGAL", fn.match_tickers('صادرات مصر للألومنيوم تقفز في الربع الثالث'))
        self.assertIn("COMI", fn.match_tickers('ارتفاع أرباح التجاري الدولي بنسبة 20%'))
        self.assertIn("FWRY", fn.match_tickers('سهم فوري يقود تعاملات التكنولوجيا المالية'))
        # Avoid false positives on generic words or inflected non-company adjectives
        self.assertEqual(fn.match_tickers('البورصة المصرية تعلن إجراءات فورية لتنظيم التداول'), [])
        self.assertEqual(fn.match_tickers('مع ظهور نتائج الأعمال.. البورصة تستهل بتراجع جماعي للمؤشرات'), [])

        # Verify re-tagged data/news.json significantly exceeds previous 9/40 baseline
        with open(os.path.join(ROOT, "data", "news.json"), encoding="utf-8") as f:
            news = json.load(f)
        matched = sum(1 for it in news.get("items", []) if it.get("tickers"))
        self.assertGreaterEqual(matched, 20, f"Expected >=20 matched news items, got {matched}")


class TestTrendFollowingData(unittest.TestCase):
    def _make_bars(self, n, base_vol=1_000_000):
        import datetime
        start = datetime.date(2024, 1, 1)
        bars = []
        for i in range(n):
            dt = (start + datetime.timedelta(days=i)).isoformat()
            c = round(10.0 + 0.1 * i, 4)
            o = round(c - 0.1, 4)
            h = round(c + 0.5, 4)
            l = round(c - 0.5, 4)
            bars.append([dt, o, h, l, c, base_vol, c])
        return bars

    def test_under_300_bars_marked_unavailable(self):
        import update_trend_data as utd
        bars_299 = self._make_bars(299)
        res = utd.evaluate_ticker_trend(bars_299, index_above_ema100=True, avg_val_egp=25e6, corp_action=False)
        self.assertFalse(res["available"])
        self.assertFalse(res["passed"])
        self.assertEqual(res["barsCount"], 299)
        self.assertIn("غير متاح", res["reasonAr"])
        self.assertNotIn("ema20", res)
        self.assertNotIn("ema100", res)
        self.assertNotIn("high55", res)

        pts_299 = [{"date": b[0], "value": b[4]} for b in bars_299]
        idx = utd.evaluate_index_trend(pts_299, source="test", label_ar="test")
        self.assertFalse(idx["available"])
        self.assertFalse(idx["aboveEma100"])

    def test_exact_ema_high55_volratio_atr_and_gates(self):
        import update_trend_data as utd
        bars = self._make_bars(320, base_vol=1_000_000)
        # Override last bar (index 319) with a clean breakout & 2.0x volume expansion
        bars[-1][1] = 43.0   # open
        bars[-1][2] = 52.0   # high (must NOT contaminate prior-55 high55!)
        bars[-1][3] = 42.5   # low
        bars[-1][4] = 50.0   # close
        bars[-1][5] = 2_000_000  # volume (must NOT contaminate prior-20 avgVol20Before!)
        bars[-1][6] = 50.0

        res = utd.evaluate_ticker_trend(bars, index_above_ema100=True, avg_val_egp=25e6, corp_action=False)
        self.assertTrue(res["available"])
        self.assertTrue(res["passed"])
        self.assertEqual(res["failedRules"], [])
        self.assertEqual(res["barsCount"], 320)

        # Verify High55 strictly excludes last bar: max high of indices 264..318 -> bar 318 close=41.8, high=42.3
        expected_high55 = max(b[2] for b in bars[-56:-1])
        self.assertAlmostEqual(expected_high55, 42.3, places=3)
        self.assertAlmostEqual(res["high55"], expected_high55, places=3)
        expected_dist = ((50.0 - expected_high55) / expected_high55) * 100.0
        self.assertAlmostEqual(res["distHigh55Pct"], round(expected_dist, 2), places=2)

        # Verify avgVol20Before strictly excludes last bar
        self.assertAlmostEqual(res["avgVol20Before"], 1_000_000.0, places=1)
        self.assertAlmostEqual(res["volRatio"], 2.0, places=2)

        # Independently verify SMA-seeded EMA20/50/100 and Wilder ATR14
        closes = [b[4] for b in bars]
        for period, key in [(20, "ema20"), (50, "ema50"), (100, "ema100")]:
            k = 2.0 / (period + 1.0)
            ema = sum(closes[:period]) / period
            for c in closes[period:]:
                ema = c * k + ema * (1.0 - k)
            self.assertAlmostEqual(res[key], round(ema, 3), places=3)

        # Independent Wilder ATR14 check: for i=1..318, TR = max(1.0, |c+0.5-(c-0.1)|=0.6, |c-0.5-(c-0.1)|=0.4) = 1.0
        # On final bar i=319: prevC=41.8, h=52.0, l=42.5 -> TR = max(9.5, 10.2, 0.7) = 10.2
        expected_atr14 = (1.0 * 13.0 + 10.2) / 14.0
        self.assertAlmostEqual(res["atr14"], round(expected_atr14, 3), places=3)
        self.assertAlmostEqual(res["highestClose55"], 50.0, places=3)
        self.assertAlmostEqual(res["trailingStop3Atr"], round(50.0 - 3.0 * expected_atr14, 3), places=3)

        # Verify gates reject corporate action, low liquidity, bearish index, and low volume
        res_ca = utd.evaluate_ticker_trend(bars, index_above_ema100=True, avg_val_egp=25e6, corp_action=True)
        self.assertFalse(res_ca["passed"])
        self.assertIn("noCorpAction", res_ca["failedRules"])

        res_liq = utd.evaluate_ticker_trend(bars, index_above_ema100=True, avg_val_egp=9_500_000, corp_action=False)
        self.assertFalse(res_liq["passed"])
        self.assertIn("liquidity10M", res_liq["failedRules"])

        res_idx = utd.evaluate_ticker_trend(bars, index_above_ema100=False, avg_val_egp=25e6, corp_action=False)
        self.assertFalse(res_idx["passed"])
        self.assertIn("indexAboveEma100", res_idx["failedRules"])

        bars[-1][5] = 1_490_000
        res_vol = utd.evaluate_ticker_trend(bars, index_above_ema100=True, avg_val_egp=25e6, corp_action=False)
        self.assertFalse(res_vol["passed"])
        self.assertIn("volExpansion", res_vol["failedRules"])

    def test_generated_trend_following_json_and_build_injection(self):
        import build_app
        tf_path = os.path.join(ROOT, "data", "trend_following.json")
        self.assertTrue(os.path.exists(tf_path))
        raw_txt = open(tf_path, encoding="utf-8").read()
        self.assertNotIn("sma200", raw_txt.lower(), "Trend Following JSON must NEVER contain SMA200")
        tf = json.loads(raw_txt)
        self.assertEqual(tf["minBarsRequired"], 300)
        self.assertEqual(tf["summary"]["total"], 101)
        self.assertEqual(tf["summary"]["availableCount"] + tf["summary"]["unavailableCount"], 101)
        self.assertTrue(tf["index"]["available"])
        self.assertGreaterEqual(tf["index"]["barsCount"], 300)
        # ELEC corporate action must fail noCorpAction
        self.assertFalse(tf["stocks"]["ELEC"]["conditions"]["noCorpAction"])
        self.assertFalse(tf["stocks"]["ELEC"]["passed"])
        # ACTF (<300 sessions) must be explicitly unavailable
        self.assertFalse(tf["stocks"]["ACTF"]["available"])
        self.assertIn("غير متاح", tf["stocks"]["ACTF"]["reasonAr"])
        # Verify build_app injects egx-trend-data cleanly into a temp file
        with tempfile.TemporaryDirectory() as tmp:
            out_html = os.path.join(tmp, "test_index.html")
            build_app.build(out_html)
            html_txt = open(out_html, encoding="utf-8").read()
            self.assertIn('<script id="egx-trend-data" type="application/json">{"generatedAt":', html_txt)


if __name__ == "__main__":
    unittest.main()
