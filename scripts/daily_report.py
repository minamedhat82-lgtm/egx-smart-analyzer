#!/usr/bin/env python3
"""
EGX Daily Diff Report Generator & Telegram Bot Sender (v2)
- ZoneInfo('Africa/Cairo') handles winter UTC+2 & summer DST UTC+3 automatically
- EGX official holiday guard + stale-session detection (no duplicate reports on closed days!)
- Custom Telegram profile (config/telegram_profile.json + TELEGRAM_WATCHLIST env var)
- Sector-aware scoring (banks, nbfs, distribution, real_estate) + Relative Strength + T-bill context
- Saves Top 5 into data/history/YYYY-MM-DD.json and refreshes data/track_record.json
"""

import argparse
import datetime
import html
import json
import os
import sys
import urllib.error
import urllib.request
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from egx_metadata import ARABIC_NAMES, DEFAULT_TBILL_YIELD_PCT, EGX_HOLIDAYS, SECTOR_OVERRIDES
from track_record import build_track_record

CAIRO_TZ = ZoneInfo("Africa/Cairo")

FUND_KEYS = ["pe", "pb", "roe", "de", "netMargin", "divYield", "netIncomeGrowth", "revGrowth"]
FUND_WEIGHTS = {
    "short": {"pe": 14, "pb": 10, "roe": 16, "de": 8, "netMargin": 12, "divYield": 4, "netIncomeGrowth": 20, "revGrowth": 16},
    "medium": {"pe": 16, "pb": 12, "roe": 18, "de": 10, "netMargin": 10, "divYield": 8, "netIncomeGrowth": 14, "revGrowth": 12},
    "long": {"pe": 18, "pb": 14, "roe": 20, "de": 10, "netMargin": 10, "divYield": 14, "netIncomeGrowth": 8, "revGrowth": 6},
}
TECH_WEIGHTS = {
    "short": {"ma": 20, "rsi": 15, "macd": 15, "tv": 14, "adx": 8, "range52": 8, "mom": 10, "rs": 10},
    "medium": {"ma": 24, "rsi": 13, "macd": 13, "tv": 13, "adx": 7, "range52": 10, "mom": 10, "rs": 10},
    "long": {"ma": 28, "rsi": 9, "macd": 11, "tv": 13, "adx": 7, "range52": 12, "mom": 10, "rs": 10},
}

SECTOR_AR = {
    "real_estate": "العقارات",
    "banks": "البنوك",
    "nbfs": "تمويل واستثمار",
    "tourism": "السياحة والمنتجعات",
    "distribution": "توزيع وتجارة",
    "telecom_tech": "اتصالات وتكنولوجيا",
    "chemicals": "أسمدة وبتروكيماويات",
    "construction": "مقاولات ومواد بناء",
    "food_consumer": "أغذية واستهلاكي",
    "pharma_health": "أدوية ورعاية صحية",
    "industrials": "صناعة ومعادن",
    "energy_util": "طاقة ومرافق",
    "shipping": "نقل وملاحة",
    "textiles_durables": "منسوجات وسلع معمرة",
    "services_retail": "خدمات وتجزئة",
}

REGIME_AR = {
    "bullish": "صاعد (Bullish)",
    "sideways": "عرضي / تعافي حذر",
    "below_sma200": "عرضي تحت SMA200 (دفاعي)",
    "bearish": "هابط (Bearish)",
}


def clamp(x, lo, hi):
    return max(lo, min(hi, x))


def score_range(val, pts):
    if val is None:
        return None
    v = float(val)
    if v <= pts[0][0]:
        return pts[0][1]
    for i in range(1, len(pts)):
        if v <= pts[i][0]:
            x0, y0 = pts[i - 1]
            x1, y1 = pts[i]
            return y0 + ((v - x0) / (x1 - x0)) * (y1 - y0)
    return pts[-1][1]


def get_sector_key(s):
    tk = s.get("ticker", "")
    if tk in SECTOR_OVERRIDES:
        return SECTOR_OVERRIDES[tk]
    if s.get("sectorKey"):
        return s["sectorKey"]
    ind = (s.get("industry") or "").lower()
    sec = (s.get("sector") or "").lower()
    if "real estate" in ind:
        return "real_estate"
    if "bank" in ind and "investment bank" not in ind:
        return "banks"
    if sec == "finance":
        return "nbfs"
    return "services_retail"


def load_profile(path="config/telegram_profile.json"):
    default = {
        "horizon": "medium",
        "wFund": 50,
        "universe": "ALL",
        "shariahOnly": False,
        "minLiqM": 10,
        "maxPerSector": 0,
        "tbillRate": DEFAULT_TBILL_YIELD_PCT,
        "watchlist": [],
    }
    if os.path.exists(path):
        try:
            default.update(json.load(open(path, encoding="utf-8")))
        except Exception:
            pass
    wl_env = os.environ.get("TELEGRAM_WATCHLIST", "").strip()
    if wl_env:
        default["watchlist"] = [x.strip().upper() for x in wl_env.split(",") if x.strip()]
    return default


def analyze_stock(s, profile, benchmark=None):
    sec = get_sector_key(s)
    close = s.get("close") or 0
    if close <= 0:
        return None
    h = profile.get("horizon", "medium")
    fw = FUND_WEIGHTS.get(h, FUND_WEIGHTS["medium"])
    tw = TECH_WEIGHTS.get(h, TECH_WEIGHTS["medium"])
    tbill = float(profile.get("tbillRate") or DEFAULT_TBILL_YIELD_PCT)

    f = {}
    if s.get("pe") is not None:
        if sec == "real_estate":
            f["pe"] = 12 if s["pe"] <= 0 else score_range(s["pe"], [(4, 92), (10, 100), (16, 82), (25, 55), (40, 20)])
        else:
            f["pe"] = 12 if s["pe"] <= 0 else score_range(s["pe"], [(3, 92), (7, 100), (11, 88), (16, 65), (24, 38), (40, 12)])
    if s.get("pb") is not None:
        f["pb"] = 10 if s["pb"] <= 0 else score_range(s["pb"], [(0.5, 92), (1.2, 100), (2.0, 82), (3.2, 58), (5.0, 32), (8.0, 10)])
    if s.get("roe") is not None:
        # Context-aware Egypt ROE vs T-bill hurdle
        excess = s["roe"] - tbill
        f["roe"] = score_range(excess, [(-25, 8), (-10, 35), (0, 62), (10, 82), (22, 96), (35, 100)])
    if s.get("de") is not None:
        if sec in ("banks", "nbfs"):
            f["de"] = score_range(s["de"], [(0, 92), (2.5, 86), (5.5, 72), (10, 48)])
        elif sec == "real_estate":
            f["de"] = score_range(s["de"], [(0, 96), (0.8, 88), (1.6, 74), (2.5, 52), (4.0, 25)])
        elif sec == "distribution":
            f["de"] = score_range(s["de"], [(0, 95), (2.0, 82), (5.0, 68), (9.5, 48)])
        else:
            f["de"] = score_range(s["de"], [(0, 100), (0.3, 95), (0.7, 82), (1.2, 62), (2.0, 38), (3.5, 15)])
    if s.get("netMargin") is not None:
        if sec == "distribution":
            f["netMargin"] = score_range(s["netMargin"], [(-2, 10), (1, 45), (3, 72), (6, 92), (12, 100)])
        else:
            f["netMargin"] = score_range(s["netMargin"], [(-10, 5), (0, 20), (8, 48), (16, 72), (28, 92), (45, 100)])
    if s.get("divYield") is not None:
        dy = s["divYield"]
        # Guard against one-off extreme yield anomalies inflating score
        if dy > 15:
            f["divYield"] = 72
        else:
            f["divYield"] = score_range(dy, [(0, 30), (2, 50), (5, 75), (9, 94), (14, 100)])
    if s.get("netIncomeGrowth") is not None:
        # Cap extreme one-off earnings jumps so they don't dominate blindly
        nig = min(float(s["netIncomeGrowth"]), 180.0)
        f["netIncomeGrowth"] = score_range(nig, [(-30, 5), (0, 35), (15, 62), (35, 84), (65, 96), (120, 100)])
    if s.get("revGrowth") is not None:
        f["revGrowth"] = score_range(s["revGrowth"], [(-20, 10), (0, 38), (15, 62), (30, 82), (55, 96), (100, 100)])

    fs = sum(f[k] * fw[k] for k in f)
    fwa = sum(fw[k] for k in f)
    tot_fw = sum(fw.values())
    raw_fund = fs / fwa if fwa else 50.0
    # Coverage confidence shrinkage: gently pulls incomplete scores toward neutral 52
    cov = len(f) / len(FUND_KEYS)
    confidence = min(1.0, cov / 0.75)
    fund_score = 50.0 + (raw_fund - 50.0) * confidence if raw_fund > 50 else raw_fund

    t = {}
    ma_p = ma_d = 0.0
    sma20, sma50, sma200 = s.get("sma20"), s.get("sma50"), s.get("sma200")
    if sma20:
        ma_d += 1.0
        ma_p += 1.0 if close > sma20 else 0.0
    if sma50:
        ma_d += 1.2
        ma_p += 1.2 if close > sma50 else 0.0
    if sma200:
        ma_d += 1.5
        ma_p += 1.5 if close > sma200 else 0.0
    if sma50 and sma200:
        ma_d += 0.8
        ma_p += 0.8 if sma50 > sma200 else 0.0
    if sma20 and sma50:
        ma_d += 0.5
        ma_p += 0.5 if sma20 > sma50 else 0.0
    if ma_d:
        t["ma"] = (ma_p / ma_d) * 100.0

    if s.get("rsi") is not None:
        t["rsi"] = score_range(s["rsi"], [(20, 22), (32, 46), (46, 82), (58, 100), (67, 88), (74, 58), (82, 28), (90, 10)])
    if s.get("macd") is not None and s.get("macdSignal") is not None:
        bull = s["macd"] > s["macdSignal"]
        pos = s["macd"] > 0
        t["macd"] = 96 if (bull and pos) else 76 if bull else 50 if pos else 22
    if s.get("tvRecAll") is not None:
        t["tv"] = clamp((s["tvRecAll"] + 1) * 50, 0, 100)
    if s.get("adx") is not None:
        raw_adx = score_range(s["adx"], [(10, 40), (18, 58), (26, 86), (38, 100), (55, 82)])
        t["adx"] = raw_adx * (1.0 if (sma20 and close > sma20) else 0.65)
    h52, l52 = s.get("high52"), s.get("low52")
    if h52 and l52 and h52 > l52:
        pos52 = ((close - l52) / (h52 - l52)) * 100.0
        t["range52"] = score_range(pos52, [(0, 28), (20, 62), (45, 85), (68, 96), (85, 80), (96, 52), (100, 38)])
    m1, m3 = s.get("perf1M"), s.get("perf3M")
    if m1 is not None or m3 is not None:
        sc1 = score_range(m1, [(-20, 12), (-5, 42), (2, 70), (12, 95), (25, 82), (40, 58)]) if m1 is not None else 50
        sc3 = score_range(m3, [(-30, 12), (-5, 45), (8, 76), (22, 96), (45, 84), (80, 60)]) if m3 is not None else 50
        t["mom"] = sc1 * 0.35 + sc3 * 0.65

    # Relative Strength vs EGX30
    b1m = (benchmark or {}).get("perf1M")
    b3m = (benchmark or {}).get("perf3M")
    rs1 = s.get("rs1M") if s.get("rs1M") is not None else ((m1 - b1m) if (m1 is not None and b1m is not None) else None)
    rs3 = s.get("rs3M") if s.get("rs3M") is not None else ((m3 - b3m) if (m3 is not None and b3m is not None) else None)
    if rs1 is not None or rs3 is not None:
        sr1 = score_range(rs1, [(-20, 12), (-5, 38), (0, 55), (8, 82), (20, 98), (35, 100)]) if rs1 is not None else 50
        sr3 = score_range(rs3, [(-25, 10), (-5, 38), (0, 55), (10, 82), (25, 98), (45, 100)]) if rs3 is not None else 50
        t["rs"] = sr1 * 0.4 + sr3 * 0.6

    ts = sum(t[k] * tw[k] for k in t)
    twa = sum(tw[k] for k in t)
    tech_score = ts / twa if twa else 50.0
    wf = float(profile.get("wFund", 50)) / 100.0
    total_score = fund_score * wf + tech_score * (1.0 - wf)

    atr = s.get("atr") or (close * 0.025)
    near_sma20_pct = ((close - sma20) / sma20) * 100 if sma20 else 0
    if near_sma20_pct > 5:
        anchor = max(sma20 or close * 0.96, close - 0.8 * atr)
        entry_low, entry_high = anchor, max(anchor + 0.2 * atr, close - 0.1 * atr)
        entry_mode = "pullback"
    elif near_sma20_pct < -3.5:
        entry_low = max(s.get("pivotS1") or close * 0.97, close * 0.985)
        entry_high = close + 0.35 * atr
        entry_mode = "rebound"
    else:
        entry_low = close - 0.45 * atr
        entry_high = close + 0.15 * atr
        entry_mode = "balanced"
    entry_low = max(0.01, entry_low)
    entry_high = max(entry_low, entry_high)
    entry_mid = (entry_low + entry_high) / 2

    atr_mult = 1.6 if h == "short" else 3.0 if h == "long" else 2.2
    min_stop = 0.035 if h == "short" else 0.06 if h == "long" else 0.045
    max_stop = 0.11 if h == "short" else 0.22 if h == "long" else 0.15
    stop_cand = entry_mid - atr_mult * atr
    supports = [v for v in (s.get("pivotS1"), sma50, s.get("bbLower")) if v and entry_mid * (1 - max_stop) < v < entry_mid * 0.975]
    if supports:
        stop_cand = (stop_cand + max(supports) * 0.99) / 2
    stop_pct = clamp((entry_mid - stop_cand) / entry_mid, min_stop, max_stop)
    sl = max(0.01, entry_mid * (1 - stop_pct))
    rps = max(0.001, entry_mid - sl)

    # Real chart-resistance TP1/TP2 matching src/core.js (NO synthetic 1.8x inflation!)
    raw_res = sorted(
        float(v)
        for v in (s.get("pivotR1"), s.get("pivotR2"), s.get("bbUpper"), s.get("high52"), s.get("sma200"), s.get("sma50"))
        if v is not None and float(v) > entry_mid * 1.02
    )
    res_levels = []
    for v in raw_res:
        if not res_levels or (v - res_levels[-1]) / res_levels[-1] >= 0.015:
            res_levels.append(v)
    valid_tp1 = next((v for v in res_levels if entry_mid + 0.5 * rps <= v <= entry_mid + 4.5 * rps), None)
    if valid_tp1 is not None:
        tp1, tp1_src = valid_tp1, "resistance"
    else:
        tp1, tp1_src = entry_mid + 2.0 * rps, "atr_ext"
    valid_tp2 = next((v for v in res_levels if tp1 * 1.03 <= v <= entry_mid + 6.5 * rps), None)
    if valid_tp2 is not None:
        tp2, tp2_src = valid_tp2, "resistance"
    else:
        tp2, tp2_src = tp1 + 1.5 * rps, "atr_ext"
    rr1_val = (tp1 - entry_mid) / rps

    # Strict buyability gate matching src/core.js DEFAULT_BUY_GATE
    corp_flag = bool(s.get("corpActionFlag") or (s.get("change") is not None and abs(s["change"]) > 20.5))
    b = benchmark or {}
    is_bear = (b.get("regime") == "bearish") or bool(b.get("sma200") and b.get("close") and b["close"] < b["sma200"])
    min_score = float(profile.get("minBuyScore", 65))
    min_cov_cnt = int(profile.get("minBuyFundCov", 6))
    min_liq_m = float(profile.get("minLiqM", 10))
    min_rr = float(profile.get("minBuyRR", 1.5))
    pause_in_bear = bool(profile.get("pauseInBear", True))

    fail_ar = []
    if pause_in_bear and is_bear:
        fail_ar.append("السوق هابط" if b.get("regime") == "bearish" else "دفاعي: تحت SMA200")
    if (s.get("currency") or "EGP") != "EGP":
        fail_ar.append(f"عملة {s.get('currency')}")
    if total_score < min_score:
        fail_ar.append(f"تقييم {total_score:.0f} < {min_score:.0f}")
    if len(f) < min_cov_cnt:
        fail_ar.append(f"بيانات {len(f)}/8 < {min_cov_cnt}/8")
    liq_m = (s.get("avgVal30") or 0) / 1e6
    if liq_m < min_liq_m:
        fail_ar.append(f"سيولة {liq_m:.1f}M < {min_liq_m:.0f}M")
    if rr1_val < min_rr:
        fail_ar.append(f"R:R 1:{rr1_val:.2f} < {min_rr}")

    in_zone = entry_low <= close <= entry_high * 1.005
    if corp_flag:
        ts_code, ts_ar = "invalidated", f"اتلغت (إجراء رأسمالي{' حتى ' + s['corpActionUntil'] if s.get('corpActionUntil') else ''})"
    elif close <= sl:
        ts_code, ts_ar = "invalidated", "اتلغت (كسر الوقف)"
    elif close >= tp1 * 0.97:
        ts_code, ts_ar = "near_tp", "قرب الهدف TP1"
    elif in_zone and not fail_ar:
        ts_code, ts_ar = "buy_now", "مستوفي شروط الفرز (ربحيتها لم تثبت)"
    elif in_zone and fail_ar:
        ts_code, ts_ar = "wait", f"استنى ({fail_ar[0]})"
    elif close > entry_high * 1.005:
        ts_code, ts_ar = "wait", "استنى تهدئة للمنطقة"
    else:
        ts_code, ts_ar = "wait", "استنى تأكيد ارتداد"

    return {
        "ticker": s["ticker"],
        "nameAr": ARABIC_NAMES.get(s["ticker"], s.get("nameAr") or s["ticker"]),
        "nameEn": s.get("nameEn") or s["ticker"],
        "currency": s.get("currency") or "EGP",
        "indices": s.get("indices") or [],
        "sectorKey": sec,
        "sectorAr": SECTOR_AR.get(sec, sec),
        "shariah": bool(s.get("shariah")),
        "corpActionFlag": corp_flag,
        "corpActionUntil": s.get("corpActionUntil"),
        "close": round(close, 2),
        "change": round(s.get("change") or 0, 2),
        "avgVal30": s.get("avgVal30") or 0,
        "fundScore": round(fund_score, 1),
        "techScore": round(tech_score, 1),
        "totalScore": round(total_score, 1),
        "fundCoverage": round(cov, 2),
        "fAvailCount": len(f),
        "rs1M": round(rs1, 1) if rs1 is not None else None,
        "rs3M": round(rs3, 1) if rs3 is not None else None,
        "entryLow": round(entry_low, 2),
        "entryHigh": round(entry_high, 2),
        "entryMode": entry_mode,
        "sl": round(sl, 2),
        "tp1": round(tp1, 2),
        "tp2": round(tp2, 2),
        "tp1Source": tp1_src,
        "tp2Source": tp2_src,
        "rr1": round(rr1_val, 2),
        "tradeStatus": ts_code,
        "tradeStatusAr": ts_ar,
        "failReasons": fail_ar,
        "anomalies": s.get("anomalies") or [],
    }


def _pick_diversified(items, max_per_sec, limit=5):
    if not max_per_sec or max_per_sec <= 0:
        return items[:limit]
    picked = []
    counts = {}
    for x in items:
        if counts.get(x["sectorKey"], 0) < max_per_sec:
            picked.append(x)
            counts[x["sectorKey"]] = counts.get(x["sectorKey"], 0) + 1
        if len(picked) == limit:
            break
    return picked


def eligible_top5(snap, profile):
    uni = profile.get("universe", "ALL")
    sh_only = bool(profile.get("shariahOnly", False))
    min_liq = float(profile.get("minLiqM", 10)) * 1e6
    max_per_sec = int(profile.get("maxPerSector", 0) or 0)
    b = snap.get("benchmark")

    all_analyzed = []
    eligible = []
    for raw in snap.get("stocks", []):
        a = analyze_stock(raw, profile, b)
        if not a:
            continue
        all_analyzed.append(a)
        if uni != "ALL" and uni not in a["indices"]:
            continue
        if sh_only and not a["shariah"]:
            continue
        if a["currency"] != "EGP" or a["fundCoverage"] < 0.5 or a["avgVal30"] < min_liq:
            continue
        if a["corpActionFlag"]:
            continue
        eligible.append(a)
    eligible.sort(key=lambda x: x["totalScore"], reverse=True)
    actionable = [x for x in eligible if x["tradeStatus"] == "buy_now"]
    top5 = _pick_diversified(actionable, max_per_sec, 5)
    watchlist = _pick_diversified(eligible, max_per_sec, 5)
    return all_analyzed, eligible, top5, watchlist


def build_report(latest, prev=None, app_url="", profile=None):
    profile = profile or load_profile()
    today_all_an, today_elig, today_top5, today_watchlist = eligible_top5(latest, profile)
    today_all_map = {x["ticker"]: x for x in today_all_an}
    today_top_tickers = [x["ticker"] for x in today_top5]

    prev_top5, prev_map, prev_regime = [], {}, None
    if prev and prev.get("stocks"):
        _, prev_elig, prev_top5, _ = eligible_top5(prev, profile)
        prev_map = {x["ticker"]: x for x in prev_elig}
        if prev.get("benchmark"):
            prev_regime = prev["benchmark"].get("regime")
    prev_top_tickers = [x["ticker"] for x in prev_top5]

    entered = [t for t in today_top_tickers if t not in prev_top_tickers] if prev_top_tickers else []
    exited = [t for t in prev_top_tickers if t not in today_top_tickers] if prev_top_tickers else []

    top5_enriched = []
    for rank, s in enumerate(today_top5, start=1):
        old_rank = prev_top_tickers.index(s["ticker"]) + 1 if s["ticker"] in prev_top_tickers else None
        old_score = prev_map[s["ticker"]]["totalScore"] if s["ticker"] in prev_map else None
        old_close = prev_map[s["ticker"]]["close"] if s["ticker"] in prev_map else None
        top5_enriched.append({
            **s,
            "rank": rank,
            "prevRank": old_rank,
            "rankDelta": (old_rank - rank) if old_rank else None,
            "isNew": (old_rank is None) if prev_top_tickers else False,
            "scoreDelta": round(s["totalScore"] - old_score, 1) if old_score is not None else None,
            "priceDeltaPct": round(((s["close"] - old_close) / old_close) * 100, 2) if old_close else s["change"],
        })

    b = latest.get("benchmark") or {}
    regime_now = b.get("regime", "sideways")
    regime_changed = bool(prev_regime and prev_regime != regime_now)

    liquid = [x for x in today_all_an if x["currency"] == "EGP" and x["avgVal30"] >= 10e6]
    gainers = sorted(liquid, key=lambda x: x["change"], reverse=True)[:3]
    losers = sorted(liquid, key=lambda x: x["change"])[:3]

    alerts = []
    watch_tickers = list(today_top_tickers) + list(exited) + list(profile.get("watchlist") or [])
    seen = set()
    for tk in watch_tickers:
        if tk in seen or tk not in today_all_map:
            continue
        seen.add(tk)
        s = today_all_map[tk]
        c = s["close"]
        ref = prev_map.get(tk, s) if tk in exited else s
        is_wl = tk in (profile.get("watchlist") or [])
        prefix = "⭐ " if is_wl else ""
        if c >= ref["tp2"]:
            alerts.append({"ticker": tk, "nameAr": s["nameAr"], "type": "tp2", "msgAr": f"{prefix}حقق الهدف الثاني ({ref['tp2']}) — السعر {c}"})
        elif c >= ref["tp1"]:
            alerts.append({"ticker": tk, "nameAr": s["nameAr"], "type": "tp1", "msgAr": f"{prefix}حقق/لامس الهدف الأول ({ref['tp1']}) — السعر {c}"})
        elif c <= ref["sl"]:
            alerts.append({"ticker": tk, "nameAr": s["nameAr"], "type": "sl_hit", "msgAr": f"{prefix}كسر وقف الخسارة ({ref['sl']}) — السعر {c}"})
        elif c <= ref["sl"] * 1.025:
            alerts.append({"ticker": tk, "nameAr": s["nameAr"], "type": "sl_near", "msgAr": f"{prefix}قريب جداً من وقف الخسارة ({ref['sl']}) — السعر {c}"})
        elif ref["entryLow"] <= c <= ref["entryHigh"] * 1.005:
            alerts.append({"ticker": tk, "nameAr": s["nameAr"], "type": "entry", "msgAr": f"{prefix}قرب/داخل منطقة الدخول ({ref['entryLow']}–{ref['entryHigh']})"})

    sec_counts = {}
    for s in today_top5:
        sec_counts[s["sectorAr"]] = sec_counts.get(s["sectorAr"], 0) + 1
    sector_warnings = [f"{sec}: {cnt} أسهم" for sec, cnt in sec_counts.items() if cnt >= 2]

    now_cairo = datetime.datetime.now(CAIRO_TZ)
    macro = latest.get("macro") or {}
    return {
        "generatedAt": now_cairo.strftime("%Y-%m-%d %H:%M القاهرة"),
        "cairoTime": now_cairo.strftime("%Y-%m-%d %H:%M"),
        "dateCairo": now_cairo.strftime("%Y-%m-%d"),
        "prevGeneratedAt": prev.get("generatedAt") if prev else None,
        "hasPrevious": bool(prev_top_tickers),
        "appUrl": app_url,
        "profile": {
            "horizon": profile.get("horizon"),
            "wFund": profile.get("wFund"),
            "shariahOnly": profile.get("shariahOnly"),
            "minLiqM": profile.get("minLiqM"),
            "maxPerSector": profile.get("maxPerSector"),
            "tbillRate": profile.get("tbillRate"),
        },
        "macro": macro,
        "benchmark": {
            "close": b.get("close"),
            "change": b.get("change"),
            "rsi": b.get("rsi"),
            "sma20": b.get("sma20"),
            "sma50": b.get("sma50"),
            "sma200": b.get("sma200"),
            "regime": regime_now,
            "regimeAr": REGIME_AR.get("below_sma200" if (regime_now != "bearish" and b.get("sma200") and b.get("close") and b["close"] < b["sma200"]) else regime_now, regime_now),
            "regimeScore": b.get("regimeScore"),
            "prevRegime": prev_regime,
            "prevRegimeAr": REGIME_AR.get(prev_regime, prev_regime) if prev_regime else None,
            "regimeChanged": regime_changed,
        },
        "eligibleCount": len(today_elig),
        "totalCount": len(latest.get("stocks", [])),
        "buyableCount": len(today_top5),
        "top5": top5_enriched,
        "watchlist": today_watchlist,
        "entered": entered,
        "exited": exited,
        "gainers": [{"ticker": x["ticker"], "nameAr": x["nameAr"], "close": x["close"], "change": x["change"]} for x in gainers],
        "losers": [{"ticker": x["ticker"], "nameAr": x["nameAr"], "close": x["close"], "change": x["change"]} for x in losers],
        "alerts": alerts,
        "sectorWarnings": sector_warnings,
    }


def is_market_stale(latest, prev):
    if not prev:
        return False
    lb = latest.get("benchmark") or {}
    pb = prev.get("benchmark") or {}
    return bool(lb.get("close") and lb.get("close") == pb.get("close") and lb.get("volume") == pb.get("volume"))


def _esc(val):
    return html.escape(str(val if val is not None else ""), quote=False)


def _truncate_html_lines(lines, limit=4000):
    out = []
    total = 0
    for line in lines:
        add = len(line) + (1 if out else 0)
        if total + add > limit:
            break
        out.append(line)
        total += add
    return "\n".join(out)


def format_telegram_html(report):
    b = report["benchmark"]
    p = report.get("profile") or {}
    fx = ((report.get("macro") or {}).get("usdEgp") or {}).get("rate")
    chg_sign = "+" if (b.get("change") or 0) > 0 else ""
    sh_label = " • شرعي فقط ☪" if p.get("shariahOnly") else ""
    lines = [
        f"📊 <b>تقرير البورصة المصرية اليومي (EGX)</b>",
        f"🕒 {_esc(report['generatedAt'])}",
        f"<i>الملف: {_esc(p.get('horizon','medium'))} ({p.get('wFund',50)}/{100-int(p.get('wFund',50))}){sh_label}</i>" + (f" | 💵 USD/EGP: <b>{_esc(fx)}</b>" if fx else ""),
        "",
        f"<b>1️⃣ حالة السوق (EGX30)</b>",
        f"• المؤشر: <b>{_esc(b.get('close'))}</b> ({chg_sign}{_esc(b.get('change'))}%)",
        f"• الاتجاه: <b>{_esc(b['regimeAr'])}</b> ({_esc(b.get('regimeScore'))}/6)",
        f"• RSI: {_esc(b.get('rsi'))} | SMA50: {_esc(b.get('sma50'))} | SMA200: {_esc(b.get('sma200'))}",
    ]
    if b.get("regimeChanged"):
        lines.append(f"🚨 <b>تحول في اتجاه السوق:</b> من {_esc(b['prevRegimeAr'])} إلى {_esc(b['regimeAr'])}")

    lines += ["", "<b>2️⃣ أسهم مستوفية شروط الفرز (ربحيتها لم تثبت تاريخياً)</b>"]
    if not report["top5"]:
        lines.append("⏸ <b>مفيش سهم مستوفي الشروط النهارده</b> — لا يوجد سهم يحقق كل شروط الفرز معاً (التقييم ≥65، البيانات ≥75%، السيولة ≥10M، R:R ≥1.5، داخل منطقة الدخول).")
    else:
        for s in report["top5"]:
            sh = " ☪" if s["shariah"] else ""
            rs = f" | RS1M: {'+' if s['rs1M']>0 else ''}{s['rs1M']}%" if s.get("rs1M") is not None else ""
            if s.get("isNew"):
                tag = "🆕 دخول جديد"
            elif s.get("rankDelta"):
                d = s["rankDelta"]
                tag = f"⬆️ +{d}" if d > 0 else f"⬇️ {d}"
            else:
                tag = "—"
            sc_d = f" ({'+' if s['scoreDelta']>0 else ''}{s['scoreDelta']})" if (s.get("scoreDelta") not in (None, 0)) else ""
            lines.append(
                f"<b>#{s['rank']} {_esc(s['ticker'])}</b> ({_esc(s['nameAr'])}){sh} — <b>{s['totalScore']}</b>{sc_d} [{tag}]\n"
                f"   السعر: {s['close']} | دخول: {s['entryLow']}–{s['entryHigh']} | SL: {s['sl']} | TP1: {s['tp1']} (1:{s.get('rr1')}){rs}"
            )

    wl = report.get("watchlist") or []
    top_tks = {x["ticker"] for x in report["top5"]}
    wl_only = [x for x in wl if x["ticker"] not in top_tks]
    if wl_only:
        lines += ["", "<b>👀 قائمة المراقبة (ليست للشراء الآن)</b>"]
        for x in wl_only[:5]:
            lines.append(f"• <b>{_esc(x['ticker'])}</b> ({x['totalScore']}) — {_esc(x.get('tradeStatusAr','استنى'))}")

    if report["entered"] or report["exited"]:
        lines.append("")
        if report["entered"]:
            lines.append(f"🟢 <b>دخل فرص الشراء:</b> {_esc(', '.join(report['entered']))}")
        if report["exited"]:
            lines.append(f"🔴 <b>خرج من فرص الشراء:</b> {_esc(', '.join(report['exited']))}")

    if report["sectorWarnings"]:
        lines.append(f"⚠️ <b>تنبيه تركّز قطاعي:</b> {_esc(' | '.join(report['sectorWarnings']))}")

    if report["alerts"]:
        lines += ["", "<b>3️⃣ تنبيهات الأسعار والمحفظة</b>"]
        icon_map = {"entry": "🎯", "tp1": "💰", "tp2": "🚀", "sl_near": "⚠️", "sl_hit": "🛑"}
        for a in report["alerts"][:10]:
            lines.append(f"{icon_map.get(a['type'], '•')} <b>{_esc(a['ticker'])}:</b> {_esc(a['msgAr'])}")

    lines += ["", "<b>4️⃣ أكبر التحركات اليوم (أسهم عالية السيولة)</b>"]
    g_txt = " | ".join(f"{_esc(x['ticker'])} (+{x['change']}%)" for x in report["gainers"])
    l_txt = " | ".join(f"{_esc(x['ticker'])} ({x['change']}%)" for x in report["losers"])
    lines.append(f"🟢 صعوداً: {g_txt}")
    lines.append(f"🔴 هبوطاً: {l_txt}")

    lines += ["", "<i>أداة تحليلية تعليمية وليست توصية مالية مرخصة.</i>"]
    return _truncate_html_lines(lines, limit=4000)


def send_telegram(token, chat_id, text, app_url=""):
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    payload = {
        "chat_id": chat_id,
        "text": text,
        "parse_mode": "HTML",
        "disable_web_page_preview": True,
    }
    if app_url:
        payload["reply_markup"] = {
            "inline_keyboard": [[{"text": "📱 فتح تطبيق محلل EGX على الموبايل", "url": app_url}]]
        }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            res = json.loads(resp.read().decode("utf-8"))
            if not res.get("ok"):
                raise RuntimeError(f"Telegram API error: {res}")
            print("Telegram report sent successfully! message_id:", res["result"]["message_id"])
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Telegram HTTP {exc.code}: {body}") from exc


def update_history_top5(hist_dir, date_str, top5):
    fp = os.path.join(hist_dir, f"{date_str}.json")
    if not os.path.exists(fp):
        return
    try:
        d = json.load(open(fp, encoding="utf-8"))
        d["top5"] = [
            {
                "ticker": s["ticker"],
                "close": s["close"],
                "score": s["totalScore"],
                "entryLow": s.get("entryLow"),
                "entryHigh": s.get("entryHigh"),
                "sl": s.get("sl"),
                "tp1": s.get("tp1"),
            }
            for s in top5
        ]
        with open(fp, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
    except Exception:
        pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--latest", default="data/latest.json")
    parser.add_argument("--previous", default="data/previous.json")
    parser.add_argument("--out", default="data/latest_report.json")
    parser.add_argument("--profile", default="config/telegram_profile.json")
    parser.add_argument("--hist-dir", default="data/history")
    parser.add_argument("--track-out", default="data/track_record.json")
    parser.add_argument("--send-telegram", action="store_true")
    parser.add_argument("--once-per-day", action="store_true")
    parser.add_argument("--respect-holidays", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    now_cairo = datetime.datetime.now(CAIRO_TZ)
    today_cairo = now_cairo.strftime("%Y-%m-%d")

    with open(args.latest, "r", encoding="utf-8") as f:
        latest = json.load(f)
    prev = None
    if os.path.exists(args.previous):
        try:
            with open(args.previous, "r", encoding="utf-8") as f:
                prev = json.load(f)
        except Exception:
            prev = None

    latest_date = (latest.get("dateCairo") or latest.get("generatedAt") or "")[:10]
    if args.respect_holidays:
        if latest_date and latest_date != today_cairo:
            hol = f" ({EGX_HOLIDAYS[today_cairo]})" if today_cairo in EGX_HOLIDAYS else ""
            print(
                f"Skipping scheduled run: latest snapshot is still from {latest_date} "
                f"(market unchanged or closed on {today_cairo}{hol})."
            )
            return
        if is_market_stale(latest, prev):
            print("Skipping scheduled Telegram: EGX30 appears unchanged vs previous session (possible holiday).")
            return
        if today_cairo in EGX_HOLIDAYS and "محتملة" not in EGX_HOLIDAYS[today_cairo] and "تقديري" not in EGX_HOLIDAYS[today_cairo]:
            print(f"Skipping scheduled run: {today_cairo} is an official EGX holiday ({EGX_HOLIDAYS[today_cairo]}).")
            return

    profile = load_profile(args.profile)
    app_url = os.environ.get("APP_URL", "").strip()
    report = build_report(latest, prev, app_url=app_url, profile=profile)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(f"Saved daily report -> {args.out}")

    # Persist Top 5 into history archive & refresh real forward track record
    hist_date = latest.get("dateCairo") or today_cairo
    update_history_top5(args.hist_dir, hist_date, report["top5"])
    build_track_record(args.hist_dir, args.track_out)

    msg = format_telegram_html(report)
    if args.dry_run or not args.send_telegram:
        print("\n--- TELEGRAM PREVIEW ---\n")
        print(msg)
        print("\n------------------------")

    if args.send_telegram:
        marker_path = os.path.join(os.path.dirname(os.path.abspath(args.out)), "last_telegram_date.txt")
        if args.once_per_day and os.path.exists(marker_path):
            last_sent = open(marker_path, encoding="utf-8").read().strip()
            if last_sent == today_cairo:
                print(f"Skipping Telegram send: report already sent for {today_cairo} (once-per-day guard).")
                return
        token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
        chat_id = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
        if not token or not chat_id:
            print("WARNING: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set — skipping Telegram send.", file=sys.stderr)
            return
        send_telegram(token, chat_id, msg, app_url=app_url)
        with open(marker_path, "w", encoding="utf-8") as mf:
            mf.write(today_cairo)


if __name__ == "__main__":
    main()
