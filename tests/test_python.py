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
        self.assertEqual(len(report["top5"]), 5)
        for s in report["top5"]:
            self.assertTrue(s["shariah"], f"{s['ticker']} is not Shariah compliant")
        sectors = [s["sectorKey"] for s in report["top5"]]
        self.assertEqual(len(set(sectors)), 5, f"Expected 5 distinct sectors, got {sectors}")
        self.assertIn("القاهرة", report["generatedAt"])
        self.assertEqual(report["profile"]["maxPerSector"], 1)

    def test_telegram_html_escaping_and_truncation(self):
        report = dr.build_report(self.latest, None)
        report["top5"][0]["nameAr"] = "شركة <A & B>"
        msg = dr.format_telegram_html(report)
        self.assertIn("&lt;A &amp; B&gt;", msg)
        self.assertNotIn("<A & B>", msg)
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


if __name__ == "__main__":
    unittest.main()
