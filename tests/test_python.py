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
            # +5% gross minus ~0.36% round-trip Thndr fees = ~4.62% net
            self.assertGreater(active["top5NetPct"], 4.4)
            self.assertLess(active["top5NetPct"], 4.8)
            self.assertGreater(active["alphaPct"], 3.4)


if __name__ == "__main__":
    unittest.main()
