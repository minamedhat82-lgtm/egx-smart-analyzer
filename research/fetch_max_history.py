#!/usr/bin/env python3
"""
Fetches maximum available daily OHLCV + adjclose + div/split events (2005-01-01 -> 2026-12-31)
from Yahoo Finance (.CA) for all EGP tickers in EGX30+EGX70, and runs a strict data audit.
Zero fake bars; saves to /tmp/egx_max_ohlcv.json.
"""

import concurrent.futures
import datetime
import json
import os
import sys
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from egx_metadata import EGX30_WEIGHTS, EGX70_TICKERS

P1 = 1104537600  # 2005-01-01 UTC
P2 = 1798848000  # 2027-01-01 UTC


def fetch_one(tk):
    sym = f"{tk}.CA"
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?period1={P1}&period2={P2}&interval=1d&events=div%7Csplit"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        res = (data.get("chart") or {}).get("result") or []
        if not res:
            return tk, None
        r = res[0]
        ts = r.get("timestamp") or []
        q = ((r.get("indicators") or {}).get("quote") or [{}])[0]
        adj = ((r.get("indicators") or {}).get("adjclose") or [{}])[0].get("adjclose") or []
        opens, highs, lows, closes, vols = q.get("open") or [], q.get("high") or [], q.get("low") or [], q.get("close") or [], q.get("volume") or []
        ev = r.get("events") or {}
        splits = {}
        for k, sv in (ev.get("splits") or {}).items():
            d_str = datetime.datetime.fromtimestamp(int(sv.get("date", k)), datetime.UTC).strftime("%Y-%m-%d")
            splits[d_str] = sv.get("splitRatio")
        divs = {}
        for k, dv in (ev.get("dividends") or {}).items():
            d_str = datetime.datetime.fromtimestamp(int(dv.get("date", k)), datetime.UTC).strftime("%Y-%m-%d")
            divs[d_str] = dv.get("amount")

        by_date = {}
        for i, t in enumerate(ts):
            c = closes[i] if i < len(closes) else None
            o = opens[i] if i < len(opens) else None
            h = highs[i] if i < len(highs) else None
            l = lows[i] if i < len(lows) else None
            v = vols[i] if i < len(vols) else 0
            if c is None or c <= 0 or o is None or h is None or l is None or o <= 0 or h <= 0 or l <= 0:
                continue
            if h < l:
                h, l = l, h
            ac = adj[i] if i < len(adj) else None
            # Keep raw unadjusted price in volume*close calculation for realistic historical EGP turnover!
            # Use adjclose factor ONLY for return/indicator series (clamping insane Yahoo corruptions).
            factor = (ac / c) if (ac and ac > 0 and c > 0 and 0.001 < (ac / c) < 1000) else 1.0
            d_str = datetime.datetime.fromtimestamp(t, datetime.UTC).strftime("%Y-%m-%d")
            # Store [date, adjO, adjH, adjL, adjC, vol, rawC]
            by_date[d_str] = [
                d_str,
                round(o * factor, 5),
                round(h * factor, 5),
                round(l * factor, 5),
                round(c * factor, 5),
                int(v or 0),
                round(c, 5),
            ]
        bars = sorted(by_date.values(), key=lambda x: x[0])
        if len(bars) < 260:
            return tk, None
        return tk, {"bars": bars, "splits": splits, "divCount": len(divs)}
    except Exception:
        return tk, None


def main():
    latest = json.load(open(os.path.join(ROOT, "data", "latest.json"), encoding="utf-8"))
    egp_tickers = sorted({s["ticker"] for s in latest.get("stocks", []) if s.get("currency") == "EGP"})
    all_tickers = sorted(set(egp_tickers) & (set(EGX30_WEIGHTS.keys()) | set(EGX70_TICKERS)))
    sector_map = {s["ticker"]: s.get("sectorKey", "services_retail") for s in latest.get("stocks", [])}
    print(f"Fetching MAX daily OHLCV (2005-2026) for {len(all_tickers)} EGP tickers...")

    series = {}
    split_total = 0
    div_total = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
        for tk, obj in ex.map(fetch_one, all_tickers):
            if obj:
                series[tk] = obj["bars"]
                split_total += len(obj["splits"])
                div_total += obj["divCount"]

    # Audit coverage by year & unadjusted jumps > 22%
    yr_counts = {}
    jumps = []
    flat_zeros = 0
    for tk, bars in series.items():
        yrs = {b[0][:4] for b in bars}
        for y in yrs:
            yr_counts[y] = yr_counts.get(y, 0) + 1
        for i in range(1, len(bars)):
            if bars[i][5] == 0:
                flat_zeros += 1
            p0, p1 = bars[i - 1][4], bars[i][4]
            if p0 > 0:
                r = (p1 - p0) / p0
                if abs(r) > 0.22:
                    jumps.append([tk, bars[i][0], round(r * 100, 1)])

    print(f"Fetched: {len(series)}/{len(all_tickers)} tickers | splits: {split_total} | divs: {div_total}")
    print(f"Unadjusted jumps (|ret|>22%): {len(jumps)} | Zero-vol bars: {flat_zeros}")
    print("Coverage by year (selected):", {y: yr_counts[y] for y in sorted(yr_counts) if int(y) % 2 == 0 or int(y) >= 2021})
    print("Top extreme jumps:", sorted(jumps, key=lambda x: -abs(x[2]))[:12])

    out = "/tmp/egx_max_ohlcv.json"
    with open(out, "w", encoding="utf-8") as f:
        json.dump(
            {
                "egx30Weights": EGX30_WEIGHTS,
                "sectorMap": sector_map,
                "totalQueried": len(all_tickers),
                "yearCoverage": yr_counts,
                "unadjustedJumpCount": len(jumps),
                "sampleJumps": sorted(jumps, key=lambda x: -abs(x[2]))[:25],
                "series": series,
            },
            f,
        )
    print(f"Saved -> {out} ({os.path.getsize(out)/1e6:.1f} MB)")


if __name__ == "__main__":
    main()
