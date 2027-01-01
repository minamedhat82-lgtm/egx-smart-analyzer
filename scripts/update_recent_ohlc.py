#!/usr/bin/env python3
"""
Builds/updates lightweight lazy-loaded chart & benchmark files for EGX Phoenix:
- data/ohlc_recent.json: last N trading days [date, o, h, l, c, v] per stock (NOT inlined into index.html)
- data/egx30_daily.json: weighted EGX30 proxy daily index from 2024-01-01 onward for TWR benchmark comparison

Honest labeling:
- EGX30 daily series is a weighted proxy from constituent history (Yahoo adjusted closes) extended by latest.json.
- Never invents missing bars or missing stocks.
"""

import json
import os
import sys
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "data")
MAX_BARS = 130
BENCH_START = "2024-01-01"


def load_json(path, fallback):
    if os.path.exists(path):
        try:
            with open(path, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return fallback


def save_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def build_egx30_proxy(series, weights, start_date=BENCH_START):
    """Daily weighted-return proxy normalized to 100 at first available trading day >= start_date."""
    all_dates = set()
    by_tk = {}
    for tk, w in (weights or {}).items():
        if not w or tk not in series:
            continue
        m = {}
        for row in series[tk]:
            if len(row) >= 5 and row[0] >= start_date and row[4] and row[4] > 0:
                m[row[0]] = float(row[4])
                all_dates.add(row[0])
        if len(m) >= 5:
            by_tk[tk] = (float(w), m)
    dates = sorted(all_dates)
    if not dates or not by_tk:
        return []
    val = 100.0
    out = [{"date": dates[0], "value": 100.0}]
    prev_px = {tk: m.get(dates[0]) for tk, (_, m) in by_tk.items()}
    for dt in dates[1:]:
        w_sum = 0.0
        r_sum = 0.0
        for tk, (w, m) in by_tk.items():
            cur = m.get(dt)
            prv = prev_px.get(tk)
            if cur is not None and prv is not None and prv > 0:
                ret = cur / prv - 1.0
                # Filter corrupted unadjusted single-day cliffs (>35%)
                if abs(ret) <= 0.35:
                    w_sum += w
                    r_sum += w * ret
            if cur is not None:
                prev_px[tk] = cur
        if w_sum > 0:
            val *= (1.0 + r_sum / w_sum)
            out.append({"date": dt, "value": round(val, 2)})
    return out


def reconcile_splice_scale(arr, bar, max_ratio=1.35, min_ratio=0.70):
    """Detect scale/split mismatches when splicing a TradingView bar onto prior Yahoo history.

    If the incoming close diverges by >35% or <-30% vs the preceding close, rescale prior
    bars in that ticker's series by ratio = (open or close) / prev_close so no artificial
    splice cliff (e.g. ORAS 71.05 -> 730.0 = +927%) remains in ohlc_recent.json.
    """
    dt, o, h, l, c, v = bar
    if not arr:
        return [bar], None

    if arr[-1][0] == dt:
        prior = arr[:-1]
    elif dt > arr[-1][0]:
        prior = arr
    else:
        return arr, None

    info = None
    if prior:
        prev_close = float(prior[-1][4])
        if prev_close > 0 and c > 0 and (c / prev_close > max_ratio or c / prev_close < min_ratio):
            anchor = float(o) if (o and o > 0) else float(c)
            ratio = anchor / prev_close
            prior = [
                [
                    r[0],
                    round(float(r[1]) * ratio, 3),
                    round(float(r[2]) * ratio, 3),
                    round(float(r[3]) * ratio, 3),
                    round(float(r[4]) * ratio, 3),
                    int(r[5] or 0),
                ]
                for r in prior
            ]
            info = {
                "date": dt,
                "prevClose": round(prev_close, 3),
                "newClose": round(float(c), 3),
                "ratio": round(ratio, 4),
                "reconciled": True,
            }

    return prior + [bar], info


def append_latest_snapshot(ohlc_obj, bench_obj, latest):
    dt = (latest.get("dateCairo") or "").strip()
    if not dt or len(dt) != 10:
        return
    stocks = latest.get("stocks") or []
    series = ohlc_obj.setdefault("series", {})
    reconciled_tickers = dict(ohlc_obj.get("reconciledTickers") or {})
    for s in stocks:
        tk = (s.get("ticker") or "").upper()
        c = s.get("close")
        if not tk or not c or c <= 0:
            continue
        o = s.get("open") or c
        h = s.get("high") or max(o, c)
        l = s.get("low") or min(o, c)
        v = int(s.get("volume") or 0)
        bar = [dt, round(float(o), 3), round(float(h), 3), round(float(l), 3), round(float(c), 3), v]
        arr = series.get(tk, [])
        arr, rec_info = reconcile_splice_scale(arr, bar)
        if rec_info:
            reconciled_tickers[tk] = rec_info
        if len(arr) > MAX_BARS:
            arr = arr[-MAX_BARS:]
        series[tk] = arr
    if reconciled_tickers:
        ohlc_obj["reconciled"] = True
        ohlc_obj["reconciledTickers"] = reconciled_tickers
    ohlc_obj["updatedAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    ohlc_obj["lastDate"] = dt

    bm = latest.get("benchmark") or {}
    b_chg = bm.get("change")
    pts = bench_obj.setdefault("points", [])
    if pts and b_chg is not None and abs(float(b_chg)) <= 20:
        last_pt = pts[-1]
        if dt > last_pt["date"]:
            new_val = round(float(last_pt["value"]) * (1.0 + float(b_chg) / 100.0), 2)
            pts.append({"date": dt, "value": new_val})
        elif dt == last_pt["date"] and bm.get("close"):
            pass
    if bm.get("close"):
        bench_obj["latestOfficialClose"] = bm.get("close")
        bench_obj["latestOfficialDate"] = dt
    bench_obj["updatedAt"] = ohlc_obj["updatedAt"]


def main():
    seed_path = sys.argv[1] if len(sys.argv) > 1 else None
    latest = load_json(os.path.join(DATA_DIR, "latest.json"), {})
    ohlc_path = os.path.join(DATA_DIR, "ohlc_recent.json")
    bench_path = os.path.join(DATA_DIR, "egx30_daily.json")

    if seed_path and os.path.exists(seed_path):
        print(f"Seeding recent OHLC & EGX30 proxy from {seed_path}...")
        raw = load_json(seed_path, {})
        raw_series = raw.get("series") or {}
        weights = raw.get("egx30Weights") or {}
        trimmed = {}
        for tk, rows in raw_series.items():
            clean = [
                [r[0], round(float(r[1]), 3), round(float(r[2]), 3), round(float(r[3]), 3), round(float(r[4]), 3), int(r[5] or 0)]
                for r in rows[-MAX_BARS:]
                if len(r) >= 6 and r[4] and r[4] > 0
            ]
            if clean:
                trimmed[tk] = clean
        ohlc_obj = {
            "source": "Yahoo Finance (.CA adjusted daily) + EGX TradingView latest bar",
            "maxBars": MAX_BARS,
            "updatedAt": "",
            "lastDate": "",
            "series": trimmed,
        }
        pts = build_egx30_proxy(raw_series, weights, BENCH_START)
        bench_obj = {
            "labelAr": "مؤشر تقريبي لـ EGX30 (مرجّح بالمكونات)",
            "labelEn": "EGX30 Weighted Proxy (constituent returns)",
            "source": "Yahoo Finance (.CA constituent weights) + latest.json daily change",
            "baseDate": pts[0]["date"] if pts else BENCH_START,
            "baseValue": 100.0,
            "points": pts,
        }
    else:
        ohlc_obj = load_json(ohlc_path, {"source": "latest.json incremental", "maxBars": MAX_BARS, "series": {}})
        bench_obj = load_json(bench_path, {
            "labelAr": "مؤشر تقريبي لـ EGX30 (مرجّح بالمكونات)",
            "labelEn": "EGX30 Weighted Proxy (constituent returns)",
            "points": [],
        })

    append_latest_snapshot(ohlc_obj, bench_obj, latest)
    save_json(ohlc_path, ohlc_obj)
    save_json(bench_path, bench_obj)
    print(
        f"Saved {ohlc_path} ({os.path.getsize(ohlc_path):,} B, {len(ohlc_obj.get('series', {}))} tickers) | "
        f"{bench_path} ({os.path.getsize(bench_path):,} B, {len(bench_obj.get('points', []))} days)"
    )


if __name__ == "__main__":
    main()
