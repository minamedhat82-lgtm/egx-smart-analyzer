#!/usr/bin/env python3
"""
Fetches real 3-year daily OHLCV from Yahoo Finance (.CA) for ALL EGP tickers in EGX30+EGX70,
saves /tmp/egx_bt_ohlcv.json, then runs scripts/backtest_3y.js which executes the ACTUAL
src/core.js engine (EGXCore.analyzeStock + getTradeStatus + calcThndrFee).
"""

import concurrent.futures
import datetime
import json
import os
import subprocess
import sys
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from egx_metadata import EGX30_WEIGHTS, EGX70_TICKERS


def fetch_one(tk):
    sym = f"{tk}.CA"
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range=3y&interval=1d"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        res = (data.get("chart") or {}).get("result") or []
        if not res:
            return tk, None
        r = res[0]
        ts = r.get("timestamp") or []
        q = ((r.get("indicators") or {}).get("quote") or [{}])[0]
        adj = ((r.get("indicators") or {}).get("adjclose") or [{}])[0].get("adjclose") or []
        opens, highs, lows, closes, vols = q.get("open") or [], q.get("high") or [], q.get("low") or [], q.get("close") or [], q.get("volume") or []
        bars = []
        for i, t in enumerate(ts):
            c = closes[i] if i < len(closes) else None
            o = opens[i] if i < len(opens) else None
            h = highs[i] if i < len(highs) else None
            l = lows[i] if i < len(lows) else None
            v = vols[i] if i < len(vols) else 0
            if c is None or c <= 0 or h is None or l is None or o is None:
                continue
            # Apply split/dividend ratio from adjclose when available and sane
            ac = adj[i] if i < len(adj) else None
            factor = (ac / c) if (ac and ac > 0 and c > 0 and 0.05 < ac / c < 20) else 1.0
            d_str = datetime.datetime.fromtimestamp(t, datetime.UTC).strftime("%Y-%m-%d")
            bars.append([d_str, round(o * factor, 4), round(h * factor, 4), round(l * factor, 4), round(c * factor, 4), int(v or 0)])
        if len(bars) < 260:
            return tk, None
        # Deduplicate by date
        by_date = {}
        for b in bars:
            by_date[b[0]] = b
        return tk, sorted(by_date.values(), key=lambda x: x[0])
    except Exception:
        return tk, None


def main():
    latest = json.load(open(os.path.join(ROOT, "data", "latest.json"), encoding="utf-8"))
    egp_tickers = sorted({s["ticker"] for s in latest.get("stocks", []) if s.get("currency") == "EGP"})
    all_tickers = sorted(set(egp_tickers) & (set(EGX30_WEIGHTS.keys()) | set(EGX70_TICKERS)))
    sector_map = {s["ticker"]: s.get("sectorKey", "services_retail") for s in latest.get("stocks", [])}
    print(f"Fetching 3Y daily OHLCV for {len(all_tickers)} EGP stocks from Yahoo Finance (.CA)...")

    series = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
        for tk, bars in ex.map(fetch_one, all_tickers):
            if bars:
                series[tk] = bars

    print(f"Fetched valid >=260-bar series for {len(series)}/{len(all_tickers)} stocks.")
    cache_path = "/tmp/egx_bt_ohlcv.json"
    with open(cache_path, "w", encoding="utf-8") as f:
        json.dump(
            {
                "egx30Weights": EGX30_WEIGHTS,
                "sectorMap": sector_map,
                "totalQueried": len(all_tickers),
                "series": series,
                "egx30Live": (latest.get("benchmark") or {}).get("close"),
            },
            f,
        )

    out_path = os.path.join(ROOT, "data", "backtest_report.json")
    subprocess.run(["node", os.path.join(ROOT, "scripts", "backtest_3y.js"), cache_path, out_path], check=True)


if __name__ == "__main__":
    main()
