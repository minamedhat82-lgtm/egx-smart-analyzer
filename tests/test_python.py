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


if __name__ == "__main__":
    unittest.main()
