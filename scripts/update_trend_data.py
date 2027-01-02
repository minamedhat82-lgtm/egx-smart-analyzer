#!/usr/bin/env python3
"""
Precomputes exact daily Trend Following screening metrics for EGX Phoenix
using strictly >= 300 adjusted daily sessions (NO SMA200 anywhere).

Rules evaluated (screening only — NOT a buy signal):
  1. emaStack:         Close > EMA20 > EMA50 > EMA100
  2. ema100Rising:     EMA100 > EMA100(20 sessions ago)
  3. breakout55:       Close > High55 (max High of prior 55 sessions excluding last bar)
  4. volExpansion:     Volume >= 1.5x avgVol20Before (mean Volume of prior 20 sessions excluding last bar)
  5. liquidity10M:     avgValEgp >= 10,000,000 EGP
  6. indexAboveEma100: EGX30 Index Close > Index EMA100 (requires >= 300 index sessions)
  7. noCorpAction:     No active corporate action quarantine (latest.json, corp_actions.json, or recent >22% cliff)

Stocks with < 300 adjusted daily sessions are explicitly marked:
  {"available": false, "passed": false, "reasonAr": "غير متاح (أقل من 300 جلسة)"}
and NEVER substituted with shorter history or TradingView MAs.
"""

import concurrent.futures
import datetime
import json
import os
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "data")
MIN_BARS_REQUIRED = 300
MIN_LIQUIDITY_EGP = 10_000_000.0
VOL_EXPANSION_MULT = 1.5
TRAIL_ATR_MULT = 3.0
CLEAN_HISTORY_START = "2012-01-01"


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


def calc_ema_series(values, period):
    """Standard SMA-seeded Exponential Moving Average series."""
    n = len(values)
    out = [None] * n
    if period <= 0 or n < period:
        return out
    seed = sum(values[:period]) / float(period)
    out[period - 1] = seed
    k = 2.0 / (period + 1.0)
    prev = seed
    for i in range(period, n):
        cur = values[i] * k + prev * (1.0 - k)
        out[i] = cur
        prev = cur
    return out


def calc_wilder_atr14(highs, lows, closes, period=14):
    """Wilder's smoothed ATR(14) matching research/quant_lab.js."""
    n = len(closes)
    out = [None] * n
    if n <= period:
        return out
    tr = [0.0] * n
    for i in range(1, n):
        tr[i] = max(
            highs[i] - lows[i],
            abs(highs[i] - closes[i - 1]),
            abs(lows[i] - closes[i - 1]),
        )
    atr_val = sum(tr[1 : period + 1]) / float(period)
    out[period] = atr_val
    for i in range(period + 1, n):
        atr_val = (atr_val * (period - 1) + tr[i]) / float(period)
        out[i] = atr_val
    return out


def clean_bars(raw_bars, min_date=None):
    """Deduplicate by date, sort ascending, and retain only valid positive OHLC bars."""
    by_date = {}
    for row in raw_bars or []:
        if not row or len(row) < 6:
            continue
        dt = str(row[0])[:10]
        if min_date and dt < min_date:
            continue
        try:
            o = float(row[1])
            h = float(row[2])
            l = float(row[3])
            c = float(row[4])
            v = int(row[5] or 0)
            rc = float(row[6]) if len(row) >= 7 and row[6] and float(row[6]) > 0 else c
        except (TypeError, ValueError):
            continue
        if o <= 0 or h <= 0 or l <= 0 or c <= 0:
            continue
        if h < l:
            h, l = l, h
        by_date[dt] = [dt, o, h, l, c, max(0, v), rc]
    return [by_date[k] for k in sorted(by_date.keys())]


def reconcile_splice_scale(bars, bar, max_ratio=1.35, min_ratio=0.70):
    """Splice latest completed bar onto historical series, reconciling scale mismatches (e.g. ORAS)."""
    dt, o, h, l, c, v = bar[:6]
    rc = bar[6] if len(bar) >= 7 and bar[6] else c
    new_bar = [dt, float(o), float(h), float(l), float(c), int(v or 0), float(rc)]
    if not bars:
        return [new_bar], None

    if bars[-1][0] == dt:
        prior = bars[:-1]
    elif dt > bars[-1][0]:
        prior = bars
    else:
        return bars, None

    info = None
    if prior:
        prev_close = float(prior[-1][4])
        if prev_close > 0 and c > 0 and (c / prev_close > max_ratio or c / prev_close < min_ratio):
            anchor = float(o) if (o and o > 0) else float(c)
            ratio = anchor / prev_close
            prior = [
                [
                    r[0],
                    round(float(r[1]) * ratio, 5),
                    round(float(r[2]) * ratio, 5),
                    round(float(r[3]) * ratio, 5),
                    round(float(r[4]) * ratio, 5),
                    int(r[5] or 0),
                    round(float(r[6] if len(r) >= 7 else r[4]) * ratio, 5),
                ]
                for r in prior
            ]
            info = {
                "date": dt,
                "prevClose": round(prev_close, 4),
                "newClose": round(float(c), 4),
                "ratio": round(ratio, 4),
            }

    return prior + [new_bar], info


def fetch_yahoo_daily(symbol, days=820, retries=2, timeout=15):
    """Fetch adjusted daily OHLCV bars from Yahoo Finance chart API with retries."""
    now = int(time.time())
    p1 = now - int(days) * 86400
    p2 = now + 86400
    url = (
        f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(symbol)}"
        f"?period1={p1}&period2={p2}&interval=1d&events=div%7Csplit"
    )
    last_err = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            res = (data.get("chart") or {}).get("result") or []
            if not res:
                return []
            r = res[0]
            ts = r.get("timestamp") or []
            q = ((r.get("indicators") or {}).get("quote") or [{}])[0]
            adj = ((r.get("indicators") or {}).get("adjclose") or [{}])[0].get("adjclose") or []
            opens = q.get("open") or []
            highs = q.get("high") or []
            lows = q.get("low") or []
            closes = q.get("close") or []
            vols = q.get("volume") or []

            by_date = {}
            for i, t in enumerate(ts):
                c = closes[i] if i < len(closes) else None
                o = opens[i] if i < len(opens) else None
                h = highs[i] if i < len(highs) else None
                l = lows[i] if i < len(lows) else None
                v = vols[i] if i < len(vols) else 0
                if c is None or c <= 0 or o is None or o <= 0 or h is None or h <= 0 or l is None or l <= 0:
                    continue
                if h < l:
                    h, l = l, h
                ac = adj[i] if i < len(adj) else None
                factor = (ac / c) if (ac and ac > 0 and c > 0 and 0.001 < (ac / c) < 1000) else 1.0
                d_str = datetime.datetime.fromtimestamp(t, datetime.timezone.utc).strftime("%Y-%m-%d")
                by_date[d_str] = [
                    d_str,
                    round(o * factor, 5),
                    round(h * factor, 5),
                    round(l * factor, 5),
                    round(c * factor, 5),
                    int(v or 0),
                    round(c, 5),
                ]
            return [by_date[k] for k in sorted(by_date.keys())]
        except Exception as exc:
            last_err = exc
            if attempt < retries:
                time.sleep(0.5 * (attempt + 1))
    return []


def evaluate_index_trend(points, source, label_ar, min_bars=MIN_BARS_REQUIRED):
    """Evaluate EGX30 index Close vs EMA100 strictly requiring >= min_bars sessions."""
    clean = []
    seen = set()
    for pt in points or []:
        dt = pt.get("date")
        val = pt.get("value")
        if not dt or val is None:
            continue
        try:
            v = float(val)
        except (TypeError, ValueError):
            continue
        if v <= 0 or dt in seen:
            continue
        seen.add(dt)
        clean.append((str(dt)[:10], v))
    clean.sort(key=lambda x: x[0])

    n = len(clean)
    if n < min_bars:
        return {
            "available": False,
            "source": source,
            "labelAr": label_ar,
            "barsCount": n,
            "close": round(clean[-1][1], 2) if n else None,
            "ema100": None,
            "aboveEma100": False,
            "lastDate": clean[-1][0] if n else None,
            "reasonAr": f"غير متاح (أقل من {min_bars} جلسة)",
        }

    closes = [x[1] for x in clean]
    ema100_series = calc_ema_series(closes, 100)
    last_close = closes[-1]
    last_ema100 = ema100_series[-1]
    return {
        "available": True,
        "source": source,
        "labelAr": label_ar,
        "barsCount": n,
        "close": round(last_close, 2),
        "ema100": round(last_ema100, 2),
        "aboveEma100": bool(last_close > last_ema100),
        "lastDate": clean[-1][0],
    }


def evaluate_ticker_trend(
    bars,
    index_above_ema100,
    avg_val_egp=None,
    corp_action=False,
    min_bars=MIN_BARS_REQUIRED,
    currency="EGP",
):
    """Evaluate exact Trend Following metrics & 7 conditions for one ticker."""
    n = len(bars)
    if n < min_bars:
        return {
            "available": False,
            "passed": False,
            "barsCount": n,
            "reasonAr": f"غير متاح (أقل من {min_bars} جلسة)",
        }

    highs = [b[2] for b in bars]
    lows = [b[3] for b in bars]
    closes = [b[4] for b in bars]
    vols = [b[5] for b in bars]
    raw_closes = [b[6] if len(b) >= 7 else b[4] for b in bars]

    ema20_s = calc_ema_series(closes, 20)
    ema50_s = calc_ema_series(closes, 50)
    ema100_s = calc_ema_series(closes, 100)
    atr14_s = calc_wilder_atr14(highs, lows, closes, 14)

    close = closes[-1]
    ema20 = ema20_s[-1]
    ema50 = ema50_s[-1]
    ema100 = ema100_s[-1]
    ema100_prev20 = ema100_s[-21]
    atr14 = atr14_s[-1]

    # Strictly prior 55 sessions excluding the last bar
    high55 = max(highs[-56:-1])
    dist_high55_pct = ((close - high55) / high55) * 100.0 if high55 > 0 else 0.0

    # Strictly prior 20 sessions excluding the last bar
    last_vol = vols[-1]
    avg_vol20_before = sum(vols[-21:-1]) / 20.0
    vol_ratio = (last_vol / avg_vol20_before) if avg_vol20_before > 0 else 0.0

    # Liquidity in EGP (prefer live avgVal30 for EGP stocks, fallback to 30-day raw turnover)
    if avg_val_egp is not None and str(currency).upper() == "EGP":
        avg_val = float(avg_val_egp)
    else:
        window = min(30, n)
        avg_val = sum(vols[-window + j] * raw_closes[-window + j] for j in range(window)) / float(window)

    # Highest close over recent 55 sessions (including last bar) for suggested 3xATR trailing stop
    highest_close55 = max(closes[-55:])
    trailing_stop_3atr = max(0.01, highest_close55 - TRAIL_ATR_MULT * atr14)

    # Check for unadjusted >22% single-day jump in last 60 sessions
    recent_cliff = False
    start_idx = max(1, n - 60)
    for j in range(start_idx, n):
        if closes[j - 1] > 0 and abs((closes[j] - closes[j - 1]) / closes[j - 1]) > 0.22:
            recent_cliff = True
            break

    conditions = {
        "emaStack": bool(close > ema20 and ema20 > ema50 and ema50 > ema100),
        "ema100Rising": bool(ema100 > ema100_prev20),
        "breakout55": bool(close > high55),
        "volExpansion": bool(avg_vol20_before > 0 and last_vol >= VOL_EXPANSION_MULT * avg_vol20_before),
        "liquidity10M": bool(str(currency).upper() == "EGP" and avg_val >= MIN_LIQUIDITY_EGP),
        "indexAboveEma100": bool(index_above_ema100),
        "noCorpAction": bool((not corp_action) and (not recent_cliff)),
    }
    failed_rules = [rule for rule, ok in conditions.items() if not ok]
    passed = len(failed_rules) == 0

    return {
        "available": True,
        "passed": passed,
        "barsCount": n,
        "lastDate": bars[-1][0],
        "close": round(close, 3),
        "ema20": round(ema20, 3),
        "ema50": round(ema50, 3),
        "ema100": round(ema100, 3),
        "ema100Prev20": round(ema100_prev20, 3),
        "high55": round(high55, 3),
        "distHigh55Pct": round(dist_high55_pct, 2),
        "lastVol": int(last_vol),
        "avgVol20Before": round(avg_vol20_before, 1),
        "volRatio": round(vol_ratio, 2),
        "avgValEgp": round(avg_val, 0),
        "atr14": round(atr14, 3),
        "highestClose55": round(highest_close55, 3),
        "trailingStop3Atr": round(trailing_stop_3atr, 3),
        "conditions": conditions,
        "failedRules": failed_rules,
    }


def resolve_index_trend(data_dir=DATA_DIR, check_yahoo_index=True):
    """Use Yahoo ^CASE30 if >= 300 clean bars are available, else honest egx30_daily.json proxy."""
    if check_yahoo_index:
        case30_bars = fetch_yahoo_daily("^CASE30", days=820, retries=1, timeout=10)
        if len(case30_bars) >= MIN_BARS_REQUIRED:
            pts = [{"date": b[0], "value": b[4]} for b in case30_bars]
            return evaluate_index_trend(
                pts,
                source="yahoo_case30",
                label_ar=f"مؤشر EGX30 الرسمي (^CASE30 — {len(pts)} جلسة)",
            )

    bench = load_json(os.path.join(data_dir, "egx30_daily.json"), {})
    pts = bench.get("points") or []
    return evaluate_index_trend(
        pts,
        source="egx30_daily_proxy",
        label_ar=f"مؤشر تقريبي لـ EGX30 (مرجّح بالمكونات — {len(pts)} جلسة)",
    )


def build_trend_data(seed_path=None, data_dir=DATA_DIR, check_yahoo_index=True):
    """Compute complete Trend Following payload for all stocks in data/latest.json."""
    latest = load_json(os.path.join(data_dir, "latest.json"), {})
    corp_actions = load_json(os.path.join(data_dir, "corp_actions.json"), {})
    latest_date = (latest.get("dateCairo") or "").strip()
    stocks_list = latest.get("stocks") or []

    index_info = resolve_index_trend(data_dir=data_dir, check_yahoo_index=check_yahoo_index)
    index_ok = bool(index_info.get("available") and index_info.get("aboveEma100"))

    # Load historical series from seed file OR fetch ~2+ years from Yahoo Finance (.CA)
    raw_series = {}
    if seed_path and os.path.exists(seed_path):
        seed_obj = load_json(seed_path, {})
        for tk, rows in (seed_obj.get("series") or {}).items():
            raw_series[tk.upper()] = clean_bars(rows, min_date=CLEAN_HISTORY_START)
    else:
        tickers = sorted({(s.get("ticker") or "").upper() for s in stocks_list if s.get("ticker")})

        def _fetch_tk(tk):
            return tk, clean_bars(fetch_yahoo_daily(f"{tk}.CA", days=820, retries=2, timeout=15))

        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            for tk, bars in pool.map(_fetch_tk, tickers):
                if bars:
                    raw_series[tk] = bars

    stocks_out = {}
    available_count = 0
    unavailable_count = 0
    passed_count = 0

    for s in sorted(stocks_list, key=lambda x: (x.get("ticker") or "").upper()):
        tk = (s.get("ticker") or "").upper()
        if not tk:
            continue
        bars = list(raw_series.get(tk) or [])

        # Append latest completed bar from latest.json if newer/matching, reconciling scale mismatches
        c = s.get("close")
        if latest_date and len(latest_date) == 10 and c and float(c) > 0 and bars:
            o = float(s.get("open") or c)
            h = float(s.get("high") or max(o, float(c)))
            l = float(s.get("low") or min(o, float(c)))
            v = int(s.get("volume") or 0)
            if h < l:
                h, l = l, h
            latest_bar = [latest_date, round(o, 5), round(h, 5), round(l, 5), round(float(c), 5), max(0, v), round(float(c), 5)]
            bars, _ = reconcile_splice_scale(bars, latest_bar)

        # Corporate action quarantine check from BOTH latest.json AND data/corp_actions.json
        ca_entry = corp_actions.get(tk) if isinstance(corp_actions, dict) else None
        ca_active = bool(s.get("corpActionFlag"))
        if ca_entry and isinstance(ca_entry, dict):
            q_until = str(ca_entry.get("quarantineUntil") or "")
            if not latest_date or not q_until or q_until >= latest_date:
                ca_active = True

        res = evaluate_ticker_trend(
            bars=bars,
            index_above_ema100=index_ok,
            avg_val_egp=s.get("avgVal30"),
            corp_action=ca_active,
            min_bars=MIN_BARS_REQUIRED,
            currency=s.get("currency") or "EGP",
        )
        stocks_out[tk] = res
        if res["available"]:
            available_count += 1
            if res["passed"]:
                passed_count += 1
        else:
            unavailable_count += 1

    return {
        "generatedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "lastDate": latest_date or index_info.get("lastDate") or "",
        "minBarsRequired": MIN_BARS_REQUIRED,
        "index": index_info,
        "summary": {
            "total": len(stocks_out),
            "availableCount": available_count,
            "unavailableCount": unavailable_count,
            "passedCount": passed_count,
        },
        "stocks": stocks_out,
    }


def main():
    seed_path = sys.argv[1] if len(sys.argv) > 1 else None
    out_path = os.path.join(DATA_DIR, "trend_following.json")
    payload = build_trend_data(seed_path=seed_path, data_dir=DATA_DIR, check_yahoo_index=True)
    save_json(out_path, payload)
    sm = payload["summary"]
    idx = payload["index"]
    passed_tickers = [tk for tk, v in payload["stocks"].items() if v.get("passed")]
    print(
        f"Saved {out_path} ({os.path.getsize(out_path):,} B) | "
        f"Total: {sm['total']} | Avail (>=300): {sm['availableCount']} | Unavail (<300): {sm['unavailableCount']} | "
        f"Passed: {sm['passedCount']} {passed_tickers} | "
        f"Index ({idx['source']}): {idx['close']} vs EMA100 {idx['ema100']} ({'ABOVE' if idx['aboveEma100'] else 'BELOW'})"
    )


if __name__ == "__main__":
    main()
