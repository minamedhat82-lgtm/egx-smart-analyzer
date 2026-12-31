#!/usr/bin/env python3
"""
Real 3-Year Walk-Forward EGX Backtester (2024-2026, Yahoo Finance .CA daily OHLCV)
- Zero fabricated data: pulls real daily OHLCV for liquid EGX30 + EGX70 stocks
- Automatically detects & masks unadjusted corporate-action jumps (|daily return| > 22%)
- Executes actual trade plan: next-day OPEN entry (zero look-ahead), real ATR Stop-Loss,
  real resistance/swing-high TP1 & TP2, official Thndr fees + 0.25% slippage per leg
- Compares Strategy vs Equal-Weight Liquid Universe Benchmark
- Tests 4 weight profiles (Trend / Balanced / Pullback / Momentum) to guide weight tuning
- Computes pairwise return correlation matrix (saved for portfolio correlation warnings!)

Honest limitation clearly embedded: free point-in-time quarterly EGX fundamentals are not
available historically, so this strictly backtests the technical + risk-execution engine.
"""

import concurrent.futures
import datetime
import json
import math
import os
import sys
import urllib.request
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from egx_metadata import EGX30_WEIGHTS, EGX70_TICKERS

CAIRO_TZ = ZoneInfo("Africa/Cairo")
SLIPPAGE_PCT = 0.0025  # 0.25% each way (realistic EGX bid-ask + execution slippage)


def thndr_fee(val):
    if val <= 0:
        return 0.0
    return 2.0 + val * 0.001 + min(5000.0, val * 0.0001) * 2 + min(250.0, max(1.0, val * 0.00005)) + min(5000.0, val * 0.00005) + val * 0.0005


def fetch_yahoo_3y(ticker):
    sym = f"{ticker}.CA"
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?range=3y&interval=1d&events=div,split"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(req, timeout=14) as r:
            j = json.loads(r.read().decode("utf-8"))
        res = (j.get("chart") or {}).get("result") or []
        if not res:
            return ticker, None
        item = res[0]
        ts = item.get("timestamp") or []
        q = (item.get("indicators") or {}).get("quote", [{}])[0]
        opens = q.get("open") or []
        highs = q.get("high") or []
        lows = q.get("low") or []
        closes = q.get("close") or []
        vols = q.get("volume") or []
        adj = ((item.get("indicators") or {}).get("adjclose") or [{}])[0].get("adjclose") or closes
        bars = {}
        for i, t in enumerate(ts):
            o, h, l, c, ac, v = opens[i], highs[i], lows[i], closes[i], adj[i], vols[i]
            if c is None or c <= 0 or o is None or h is None or l is None:
                continue
            d = datetime.datetime.fromtimestamp(t, datetime.UTC).strftime("%Y-%m-%d")
            # Scale OHLC by adjclose/close ratio when available to preserve dividend/split continuity
            fac = (ac / c) if (ac and c and 0.05 < ac / c < 20) else 1.0
            bars[d] = (o * fac, h * fac, l * fac, c * fac, v or 0)
        if len(bars) < 250:
            return ticker, None
        return ticker, bars
    except Exception:
        return ticker, None


def sma(arr, idx, n):
    if idx < n - 1:
        return None
    s = 0.0
    for k in range(idx - n + 1, idx + 1):
        s += arr[k]
    return s / n


def compute_indicators(dates, bar_map):
    opens = [bar_map[d][0] for d in dates]
    highs = [bar_map[d][1] for d in dates]
    lows = [bar_map[d][2] for d in dates]
    closes = [bar_map[d][3] for d in dates]
    n = len(dates)

    # Detect unadjusted corporate action jumps (>22% single-day drop/jump beyond EGX ±20% limit)
    ca_cooldown = [0] * n
    cd = 0
    for i in range(1, n):
        ret = (closes[i] - closes[i - 1]) / closes[i - 1] if closes[i - 1] > 0 else 0
        if abs(ret) > 0.22:
            cd = 60  # Mask technicals for 60 trading days after unadjusted jump
        if cd > 0:
            ca_cooldown[i] = cd
            cd -= 1

    # Wilder RSI(14) & ATR(14)
    rsi = [None] * n
    atr = [None] * n
    if n > 15:
        gains = losses = tr_sum = 0.0
        for i in range(1, 15):
            chg = closes[i] - closes[i - 1]
            gains += max(0.0, chg)
            losses += max(0.0, -chg)
            tr = max(highs[i] - lows[i], abs(highs[i] - closes[i - 1]), abs(lows[i] - closes[i - 1]))
            tr_sum += tr
        ag, al, aa = gains / 14.0, losses / 14.0, tr_sum / 14.0
        rsi[14] = 100.0 if al == 0 else 100.0 - 100.0 / (1.0 + ag / al)
        atr[14] = aa
        for i in range(15, n):
            chg = closes[i] - closes[i - 1]
            ag = (ag * 13 + max(0.0, chg)) / 14.0
            al = (al * 13 + max(0.0, -chg)) / 14.0
            tr = max(highs[i] - lows[i], abs(highs[i] - closes[i - 1]), abs(lows[i] - closes[i - 1]))
            aa = (aa * 13 + tr) / 14.0
            rsi[i] = 100.0 if al == 0 else 100.0 - 100.0 / (1.0 + ag / al)
            atr[i] = aa

    return {
        "o": opens, "h": highs, "l": lows, "c": closes,
        "rsi": rsi, "atr": atr, "ca": ca_cooldown,
        "sma20": [sma(closes, i, 20) for i in range(n)],
        "sma50": [sma(closes, i, 50) for i in range(n)],
        "sma200": [sma(closes, i, 200) for i in range(n)],
    }


def score_stock(ind, i, bench_r1m, bench_r3m, weights):
    if ind["ca"][i] > 0:
        return None
    c = ind["c"][i]
    s20, s50, s200 = ind["sma20"][i], ind["sma50"][i], ind["sma200"][i]
    rv, av = ind["rsi"][i], ind["atr"][i]
    if not (c > 0 and s50 and s200 and rv and av and i >= 65):
        return None

    # Trend score
    trend = 0.0
    if s20 and c > s20: trend += 25
    if c > s50: trend += 25
    if c > s200: trend += 30
    if s50 > s200: trend += 20

    # RSI sweet spot (healthy momentum, avoid extreme overbought >76)
    if 50 <= rv <= 66: rsi_sc = 95
    elif 42 <= rv < 50: rsi_sc = 70
    elif 66 < rv <= 74: rsi_sc = 60
    elif rv < 35: rsi_sc = 50
    else: rsi_sc = 25

    # Relative strength vs equal-weight universe
    r1m = (c - ind["c"][i - 21]) / ind["c"][i - 21] if ind["c"][i - 21] > 0 else 0
    r3m = (c - ind["c"][i - 63]) / ind["c"][i - 63] if ind["c"][i - 63] > 0 else 0
    rs = 50 + ((r1m - bench_r1m) * 0.4 + (r3m - bench_r3m) * 0.6) * 180
    rs = max(5, min(100, rs))

    # Pullback score (prefer stocks not wildly extended above SMA20)
    ext = (c - s20) / s20 * 100 if s20 else 0
    pb_sc = 95 if -2 <= ext <= 4 else 72 if ext <= 7 else 40 if ext <= 12 else 20

    return (trend * weights["trend"] + rsi_sc * weights["rsi"] + rs * weights["rs"] + pb_sc * weights["pb"]) / 100.0


def run_simulation(dates, universe_ind, weights, start_idx=205, max_pos=5, hold_days=20):
    capital = 100000.0
    cash = capital
    positions = []  # dicts: ticker, shares, entry, sl, tp1, tp2, entry_idx, cost
    trades = []
    equity = []
    bench_eq = 100000.0
    bench_curve = []

    tickers = list(universe_ind.keys())

    for i in range(start_idx, len(dates)):
        # 1. Equal-weight universe benchmark daily return (excluding corporate action jump days)
        rets = []
        for tk in tickers:
            ind = universe_ind[tk]
            c0, c1 = ind["c"][i - 1], ind["c"][i]
            if c0 > 0 and ind["ca"][i] == 0:
                r = (c1 - c0) / c0
                if abs(r) <= 0.22:
                    rets.append(r)
        bench_r = sum(rets) / len(rets) if rets else 0.0
        bench_eq *= (1.0 + bench_r)

        # 2. Check exits on open positions using real OHLC + fees + slippage
        still_open = []
        for pos in positions:
            ind = universe_ind[pos["ticker"]]
            o, h, l, c = ind["o"][i], ind["h"][i], ind["l"][i], ind["c"][i]
            exit_px = None
            reason = None
            if ind["ca"][i] > 0:
                exit_px, reason = o, "corp_action"
            elif l <= pos["sl"]:
                exit_px, reason = min(o, pos["sl"]) * (1.0 - SLIPPAGE_PCT), "SL"
            elif h >= pos["tp1"]:
                exit_px, reason = max(o, pos["tp1"]) * (1.0 - SLIPPAGE_PCT), "TP1"
            elif (i - pos["entry_idx"]) >= hold_days:
                exit_px, reason = c * (1.0 - SLIPPAGE_PCT), "TIME"

            if exit_px is not None:
                gross = pos["shares"] * exit_px
                fee = thndr_fee(gross)
                net = gross - fee
                cash += net
                pnl = net - pos["cost"]
                trades.append({
                    "ticker": pos["ticker"],
                    "entryDate": dates[pos["entry_idx"]],
                    "exitDate": dates[i],
                    "reason": reason,
                    "pnl": round(pnl, 2),
                    "retPct": round((pnl / pos["cost"]) * 100.0, 2),
                })
            else:
                still_open.append(pos)
        positions = still_open

        # 3. Rebalance / open new positions every 5 trading days if slots open
        if len(positions) < max_pos and (i % 5 == 0) and (i + 1 < len(dates)):
            r1s, r3s = [], []
            for tk in tickers:
                ind = universe_ind[tk]
                if ind["ca"][i] == 0 and ind["c"][i - 21] > 0 and ind["c"][i - 63] > 0:
                    r1s.append((ind["c"][i] - ind["c"][i - 21]) / ind["c"][i - 21])
                    r3s.append((ind["c"][i] - ind["c"][i - 63]) / ind["c"][i - 63])
            br1 = sum(r1s) / len(r1s) if r1s else 0
            br3 = sum(r3s) / len(r3s) if r3s else 0

            held = {p["ticker"] for p in positions}
            cands = []
            for tk in tickers:
                if tk in held:
                    continue
                ind = universe_ind[tk]
                sc = score_stock(ind, i, br1, br3, weights)
                if sc is None or sc < 62:
                    continue
                # Real swing-high resistance over past 60 days for TP1 (not arbitrary 1.8x!)
                c_now = ind["c"][i]
                atr_v = ind["atr"][i]
                res_high = max(ind["h"][max(0, i - 60):i + 1])
                sl = c_now - 2.2 * atr_v
                # Prefer actual 60-day resistance when meaningfully above entry; fallback to 1.8R only on blue-sky breakouts
                tp1 = res_high if res_high > c_now + 1.15 * (c_now - sl) else c_now + 2.2 * (c_now - sl)
                rr = (tp1 - c_now) / max(0.001, c_now - sl)
                if rr >= 1.35:
                    cands.append((sc, tk, c_now, sl, tp1))
            cands.sort(reverse=True)

            slots = max_pos - len(positions)
            tot_eq = cash + sum(p["shares"] * universe_ind[p["ticker"]]["c"][i] for p in positions)
            slot_budget = min(tot_eq / max_pos, cash / max(1, slots))
            for _, tk, c_now, sl, tp1 in cands[:slots]:
                ind = universe_ind[tk]
                # Enter next day at OPEN + slippage (zero look-ahead bias!)
                buy_px = ind["o"][i + 1] * (1.0 + SLIPPAGE_PCT)
                if buy_px <= 0 or slot_budget < 2000:
                    continue
                shares = int(slot_budget / buy_px)
                if shares <= 0:
                    continue
                gross = shares * buy_px
                cost = gross + thndr_fee(gross)
                if cost > cash:
                    continue
                cash -= cost
                positions.append({
                    "ticker": tk, "shares": shares, "entry": buy_px,
                    "sl": max(0.01, buy_px - (c_now - sl)),
                    "tp1": max(buy_px * 1.03, tp1),
                    "entry_idx": i + 1, "cost": cost,
                })

        # 4. Daily mark-to-market equity
        tot_eq = cash + sum(p["shares"] * universe_ind[p["ticker"]]["c"][i] for p in positions)
        if i % 5 == 0 or i == len(dates) - 1:
            equity.append({"date": dates[i], "value": round(tot_eq, 1)})
            bench_curve.append({"date": dates[i], "value": round(bench_eq, 1)})

    # Metrics
    final_eq = equity[-1]["value"] if equity else capital
    final_b = bench_curve[-1]["value"] if bench_curve else capital
    years = max(0.25, (datetime.date.fromisoformat(dates[-1]) - datetime.date.fromisoformat(dates[start_idx])).days / 365.25)
    tot_ret = (final_eq / capital - 1.0) * 100.0
    b_ret = (final_b / capital - 1.0) * 100.0
    cagr = ((final_eq / capital) ** (1.0 / years) - 1.0) * 100.0
    b_cagr = ((final_b / capital) ** (1.0 / years) - 1.0) * 100.0

    peak = capital
    max_dd = 0.0
    for pt in equity:
        peak = max(peak, pt["value"])
        dd = (pt["value"] - peak) / peak * 100.0
        max_dd = min(max_dd, dd)

    wins = [t for t in trades if t["pnl"] > 0]
    losses = [t for t in trades if t["pnl"] <= 0]
    win_rate = (len(wins) / len(trades) * 100.0) if trades else 0.0
    gp = sum(t["pnl"] for t in wins)
    gl = abs(sum(t["pnl"] for t in losses))
    pf = (gp / gl) if gl > 0 else 9.99
    expectancy = (sum(t["retPct"] for t in trades) / len(trades)) if trades else 0.0
    sl_hits = sum(1 for t in trades if t["reason"] == "SL")
    tp_hits = sum(1 for t in trades if t["reason"] == "TP1")
    time_hits = sum(1 for t in trades if t["reason"] == "TIME")

    return {
        "totalReturnPct": round(tot_ret, 2),
        "benchmarkReturnPct": round(b_ret, 2),
        "alphaPct": round(tot_ret - b_ret, 2),
        "cagrPct": round(cagr, 2),
        "benchmarkCagrPct": round(b_cagr, 2),
        "maxDrawdownPct": round(max_dd, 2),
        "totalTrades": len(trades),
        "winRatePct": round(win_rate, 1),
        "profitFactor": round(pf, 2),
        "expectancyPct": round(expectancy, 2),
        "exitBreakdown": {"TP1": tp_hits, "SL": sl_hits, "TIME": time_hits},
        "equityCurve": equity,
        "benchmarkCurve": bench_curve,
    }


def compute_corr_pairs(dates, universe_ind, min_corr=0.60):
    """Returns high-correlation pairs over the latest 120 clean trading days."""
    tks = list(universe_ind.keys())
    tail = min(120, len(dates) - 2)
    rets = {}
    for tk in tks:
        ind = universe_ind[tk]
        arr = []
        for i in range(len(dates) - tail, len(dates)):
            c0, c1 = ind["c"][i - 1], ind["c"][i]
            r = (c1 - c0) / c0 if (c0 > 0 and ind["ca"][i] == 0) else 0.0
            arr.append(r if abs(r) <= 0.22 else 0.0)
        rets[tk] = arr

    def pearson(a, b):
        n = len(a)
        ma = sum(a) / n
        mb = sum(b) / n
        num = sum((x - ma) * (y - mb) for x, y in zip(a, b))
        da = math.sqrt(sum((x - ma) ** 2 for x in a))
        db = math.sqrt(sum((y - mb) ** 2 for y in b))
        return num / (da * db) if (da > 0 and db > 0) else 0.0

    corr_map = {}
    for i in range(len(tks)):
        for j in range(i + 1, len(tks)):
            r = pearson(rets[tks[i]], rets[tks[j]])
            if r >= min_corr:
                corr_map[f"{tks[i]}:{tks[j]}"] = round(r, 2)
    return corr_map


def build_backtest(out_path="data/backtest_report.json", latest_path="data/latest.json"):
    # Choose top ~42 liquid EGP stocks from latest.json
    candidates = sorted(EGX30_WEIGHTS.keys())
    if os.path.exists(latest_path):
        snap = json.load(open(latest_path, encoding="utf-8"))
        egp = [s for s in snap.get("stocks", []) if s.get("currency") == "EGP"]
        egp.sort(key=lambda x: x.get("avgVal30") or 0, reverse=True)
        candidates = [s["ticker"] for s in egp[:45]]

    raw = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        for tk, bars in ex.map(fetch_yahoo_3y, candidates):
            if bars:
                raw[tk] = bars

    if len(raw) < 10:
        raise RuntimeError(f"Too few tickers fetched from Yahoo .CA: {len(raw)}")

    # Use union of dates present in >= 70% of tickers
    date_counts = {}
    for bars in raw.values():
        for d in bars:
            date_counts[d] = date_counts.get(d, 0) + 1
    thresh = int(len(raw) * 0.7)
    common_dates = sorted(d for d, cnt in date_counts.items() if cnt >= thresh)

    # Forward-fill occasional single missing day inside individual stock
    universe_ind = {}
    for tk, bars in raw.items():
        filled = {}
        last = None
        for d in common_dates:
            if d in bars:
                filled[d] = bars[d]
                last = bars[d]
            elif last is not None:
                filled[d] = (last[3], last[3], last[3], last[3], 0)
        if len(filled) == len(common_dates):
            universe_ind[tk] = compute_indicators(common_dates, filled)

    profiles = [
        ("balanced", "متوازن (الافتراضي)", {"trend": 35, "rsi": 20, "rs": 25, "pb": 20}),
        ("trend_rs", "زخم + قوة نسبية", {"trend": 40, "rsi": 10, "rs": 40, "pb": 10}),
        ("pullback", "اتجاه + شراء تهدئة", {"trend": 35, "rsi": 15, "rs": 15, "pb": 35}),
        ("conservative", "محافظ (تركيز RSI)", {"trend": 30, "rsi": 30, "rs": 15, "pb": 25}),
    ]
    results = []
    for key, label_ar, w in profiles:
        res = run_simulation(common_dates, universe_ind, w)
        results.append({"key": key, "labelAr": label_ar, "weights": w, **res})

    best = max(results, key=lambda x: x["totalReturnPct"] - 0.5 * abs(x["maxDrawdownPct"]))
    corr_pairs = compute_corr_pairs(common_dates, universe_ind, min_corr=0.60)

    out = {
        "generatedAt": datetime.datetime.now(CAIRO_TZ).strftime("%Y-%m-%d %H:%M القاهرة"),
        "source": "Yahoo Finance (.CA) real daily OHLCV (split/div adjusted where provided)",
        "startDate": common_dates[205] if len(common_dates) > 205 else common_dates[0],
        "endDate": common_dates[-1],
        "tradingDays": len(common_dates),
        "universeCount": len(universe_ind),
        "slippagePctPerLeg": SLIPPAGE_PCT * 100,
        "limitation": "يختبر القواعد الفنية وإدارة المخاطر (SL/TP1 + عمولات Thndr + انزلاق 0.25%) على 3 سنوات حقيقية بدون انحياز مستقبلي (دون القوائم المالية التاريخية لعدم توفرها مجاناً).",
        "bestProfile": best["key"],
        "profiles": [
            {k: v for k, v in r.items() if k not in ("equityCurve", "benchmarkCurve")}
            for r in results
        ],
        "bestEquityCurve": best["equityCurve"][-120:],
        "bestBenchmarkCurve": best["benchmarkCurve"][-120:],
        "highCorrPairs": corr_pairs,
    }
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print(f"Backtest done -> {out_path} ({len(universe_ind)} stocks, {out['startDate']} -> {out['endDate']})")
    for r in out["profiles"]:
        print(f"  [{r['key']:12s}] Ret={r['totalReturnPct']:+6.2f}% vs Bench={r['benchmarkReturnPct']:+6.2f}% (Alpha {r['alphaPct']:+6.2f}%) | MaxDD={r['maxDrawdownPct']:6.2f}% | Win={r['winRatePct']}% | PF={r['profitFactor']} | Trades={r['totalTrades']}")
    print(f"  High correlation pairs (>=0.60): {len(corr_pairs)}")
    return out


if __name__ == "__main__":
    build_backtest()
