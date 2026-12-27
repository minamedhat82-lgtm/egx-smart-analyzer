#!/usr/bin/env python3
"""
EGX Daily Diff Report Generator & Telegram Bot Sender
Compares data/latest.json against data/previous.json using the EXACT same
scoring, entry zone, stop-loss, and target logic as the mobile dashboard.

Env vars (used in GitHub Actions Secrets):
  TELEGRAM_BOT_TOKEN  - Bot token from @BotFather
  TELEGRAM_CHAT_ID    - Your numeric Telegram chat ID
  APP_URL             - Live GitHub Pages URL (optional, adds Open App button)

Usage:
  python3 scripts/daily_report.py --dry-run
  python3 scripts/daily_report.py --send-telegram
"""

import argparse
import datetime
import json
import os
import sys
import urllib.request
import urllib.error

FUND_KEYS = ["pe", "pb", "roe", "de", "netMargin", "divYield", "netIncomeGrowth", "revGrowth"]
FUND_WEIGHTS_MED = {
    "pe": 16, "pb": 12, "roe": 18, "de": 10,
    "netMargin": 10, "divYield": 8, "netIncomeGrowth": 14, "revGrowth": 12,
}
TECH_WEIGHTS_MED = {
    "ma": 26, "rsi": 14, "macd": 14, "tv": 14, "adx": 8, "range52": 10, "mom": 14,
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


def sector_key(s):
    ind = (s.get("industry") or "").lower()
    sec = (s.get("sector") or "").lower()
    if "real estate" in ind:
        return "real_estate"
    if "bank" in ind and "investment bank" not in ind:
        return "banks"
    if sec == "finance":
        return "nbfs"
    if sec in ("communications", "technology services"):
        return "telecom_tech"
    if sec == "process industries" or "chemical" in ind or "fertilizer" in ind:
        return "chemicals"
    if sec == "non-energy minerals" or any(x in ind for x in ("cement", "steel", "construction")):
        return "construction"
    if sec == "consumer non-durables" or "food" in ind or "tobacco" in ind:
        return "food_consumer"
    if sec in ("health services", "health technology") or "pharma" in ind:
        return "pharma_health"
    if sec in ("producer manufacturing", "industrial services"):
        return "industrials"
    if sec in ("energy minerals", "utilities"):
        return "energy_util"
    if sec == "transportation":
        return "shipping"
    if sec == "consumer durables" or "textile" in ind or "apparel" in ind:
        return "textiles_durables"
    return "services_retail"


SECTOR_AR = {
    "real_estate": "العقارات",
    "banks": "البنوك",
    "nbfs": "خدمات مالية",
    "telecom_tech": "اتصالات وتكنولوجيا",
    "chemicals": "أسمدة وبتروكيماويات",
    "construction": "مقاولات ومواد بناء",
    "food_consumer": "أغذية واستهلاكي",
    "pharma_health": "أدوية ورعاية صحية",
    "industrials": "صناعة ومعادن",
    "energy_util": "طاقة ومرافق",
    "shipping": "نقل وملاحة",
    "textiles_durables": "منسوجات وسلع معمرة",
    "services_retail": "خدمات وتجارة",
}

REGIME_AR = {
    "bullish": "صاعد (Bullish)",
    "sideways": "عرضي / تعافي حذر",
    "bearish": "هابط (Bearish)",
}


def analyze_stock(s):
    sec = sector_key(s)
    is_bank = sec == "banks"
    close = s.get("close") or 0
    if close <= 0:
        return None

    f = {}
    if s.get("pe") is not None:
        f["pe"] = 12 if s["pe"] <= 0 else score_range(s["pe"], [(3, 92), (7, 100), (11, 88), (16, 65), (24, 38), (40, 12)])
    if s.get("pb") is not None:
        f["pb"] = 10 if s["pb"] <= 0 else score_range(s["pb"], [(0.5, 92), (1.2, 100), (2.0, 82), (3.2, 58), (5.0, 32), (8.0, 10)])
    if s.get("roe") is not None:
        f["roe"] = score_range(s["roe"], [(-5, 5), (5, 25), (12, 48), (20, 74), (30, 92), (45, 100)])
    if s.get("de") is not None:
        if is_bank:
            f["de"] = score_range(s["de"], [(0, 90), (1.5, 85), (3.5, 70), (8, 50)])
        else:
            f["de"] = score_range(s["de"], [(0, 100), (0.3, 95), (0.7, 82), (1.2, 62), (2.0, 38), (3.5, 15)])
    if s.get("netMargin") is not None:
        f["netMargin"] = score_range(s["netMargin"], [(-10, 5), (0, 20), (8, 48), (16, 72), (28, 92), (45, 100)])
    if s.get("divYield") is not None:
        f["divYield"] = score_range(s["divYield"], [(0, 30), (2, 50), (5, 75), (9, 94), (14, 100)])
    if s.get("netIncomeGrowth") is not None:
        f["netIncomeGrowth"] = score_range(s["netIncomeGrowth"], [(-30, 5), (0, 35), (15, 62), (35, 84), (65, 98), (120, 100)])
    if s.get("revGrowth") is not None:
        f["revGrowth"] = score_range(s["revGrowth"], [(-20, 10), (0, 38), (15, 62), (30, 82), (55, 96), (100, 100)])

    fs = sum(f[k] * FUND_WEIGHTS_MED[k] for k in f)
    fwa = sum(FUND_WEIGHTS_MED[k] for k in f)
    fund_score = fs / fwa if fwa else 50.0
    fund_cov = len(f) / len(FUND_KEYS)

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

    ts = sum(t[k] * TECH_WEIGHTS_MED[k] for k in t)
    twa = sum(TECH_WEIGHTS_MED[k] for k in t)
    tech_score = ts / twa if twa else 50.0
    total_score = (fund_score + tech_score) / 2.0

    # Entry, SL, TP1, TP2 (Medium horizon matching dashboard)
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

    stop_cand = entry_mid - 2.2 * atr
    supports = [v for v in (s.get("pivotS1"), sma50, s.get("bbLower")) if v and entry_mid * 0.85 < v < entry_mid * 0.975]
    if supports:
        stop_cand = (stop_cand + max(supports) * 0.99) / 2
    stop_pct = clamp((entry_mid - stop_cand) / entry_mid, 0.045, 0.15)
    sl = max(0.01, entry_mid * (1 - stop_pct))
    rps = max(0.001, entry_mid - sl)

    tp1 = entry_mid + 1.8 * rps
    r1 = s.get("pivotR1")
    if r1 and entry_mid + 1.4 * rps < r1 < entry_mid * 1.45:
        tp1 = r1
    tp2 = max(tp1 + rps, entry_mid + 3.0 * rps)
    r2 = s.get("pivotR2")
    if r2 and tp1 * 1.05 < r2 < entry_mid * 1.85:
        tp2 = max(r2, entry_mid + 2.5 * rps)

    return {
        "ticker": s["ticker"],
        "nameAr": s.get("nameAr") or s["ticker"],
        "nameEn": s.get("nameEn") or s["ticker"],
        "currency": s.get("currency") or "EGP",
        "sectorKey": sec,
        "sectorAr": SECTOR_AR.get(sec, sec),
        "shariah": bool(s.get("shariah")),
        "close": round(close, 2),
        "change": round(s.get("change") or 0, 2),
        "avgVal30": s.get("avgVal30") or 0,
        "fundScore": round(fund_score, 1),
        "techScore": round(tech_score, 1),
        "totalScore": round(total_score, 1),
        "fundCoverage": round(fund_cov, 2),
        "entryLow": round(entry_low, 2),
        "entryHigh": round(entry_high, 2),
        "entryMode": entry_mode,
        "sl": round(sl, 2),
        "tp1": round(tp1, 2),
        "tp2": round(tp2, 2),
        "rr1": round((tp1 - entry_mid) / rps, 1),
    }


def eligible_top5(snap):
    items = []
    for raw in snap.get("stocks", []):
        a = analyze_stock(raw)
        if not a:
            continue
        if a["currency"] != "EGP" or a["fundCoverage"] < 0.5 or a["avgVal30"] < 10e6:
            continue
        items.append(a)
    items.sort(key=lambda x: x["totalScore"], reverse=True)
    return items, items[:5]


def build_report(latest, prev=None, app_url=""):
    today_all, today_top5 = eligible_top5(latest)
    today_map = {x["ticker"]: x for x in today_all}
    today_top_tickers = [x["ticker"] for x in today_top5]

    prev_top5, prev_map, prev_regime = [], {}, None
    if prev and prev.get("stocks"):
        prev_all, prev_top5 = eligible_top5(prev)
        prev_map = {x["ticker"]: x for x in prev_all}
        if prev.get("benchmark"):
            prev_regime = prev["benchmark"].get("regime")
    prev_top_tickers = [x["ticker"] for x in prev_top5]

    # Top 5 diff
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

    # Regime summary
    b = latest.get("benchmark") or {}
    regime_now = b.get("regime", "sideways")
    regime_changed = bool(prev_regime and prev_regime != regime_now)

    # Top gainers & losers (liquid EGP universe)
    liquid = [analyze_stock(s) for s in latest.get("stocks", [])]
    liquid = [x for x in liquid if x and x["currency"] == "EGP" and x["avgVal30"] >= 10e6]
    gainers = sorted(liquid, key=lambda x: x["change"], reverse=True)[:3]
    losers = sorted(liquid, key=lambda x: x["change"])[:3]

    # Price proximity alerts on Top 5 + Shariah top 2 + exited stocks
    alerts = []
    watch_list = list(today_top5)
    for t in exited:
        if t in today_map:
            watch_list.append(today_map[t])
    seen = set()
    for s in watch_list:
        tk = s["ticker"]
        if tk in seen:
            continue
        seen.add(tk)
        c = s["close"]
        # Use previous session plan when comparing exited stock
        ref = prev_map.get(tk, s) if tk in exited else s
        if c >= ref["tp2"]:
            alerts.append({"ticker": tk, "nameAr": s["nameAr"], "type": "tp2", "msgAr": f"حقق الهدف الثاني ({ref['tp2']}) — السعر {c}"})
        elif c >= ref["tp1"]:
            alerts.append({"ticker": tk, "nameAr": s["nameAr"], "type": "tp1", "msgAr": f"حقق/لامس الهدف الأول ({ref['tp1']}) — السعر {c}"})
        elif c <= ref["sl"]:
            alerts.append({"ticker": tk, "nameAr": s["nameAr"], "type": "sl_hit", "msgAr": f"كسر وقف الخسارة ({ref['sl']}) — السعر {c}"})
        elif c <= ref["sl"] * 1.025:
            alerts.append({"ticker": tk, "nameAr": s["nameAr"], "type": "sl_near", "msgAr": f"قريب جداً من وقف الخسارة ({ref['sl']}) — السعر {c}"})
        elif ref["entryLow"] <= c <= ref["entryHigh"] * 1.005:
            alerts.append({"ticker": tk, "nameAr": s["nameAr"], "type": "entry", "msgAr": f"قرب/داخل منطقة الدخول ({ref['entryLow']}–{ref['entryHigh']})"})

    # Sector concentration warning
    sec_counts = {}
    for s in today_top5:
        sec_counts[s["sectorAr"]] = sec_counts.get(s["sectorAr"], 0) + 1
    sector_warnings = [f"{sec}: {cnt} أسهم" for sec, cnt in sec_counts.items() if cnt >= 2]

    cairo_now = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=2)).strftime("%Y-%m-%d %H:%M")

    return {
        "generatedAt": latest.get("generatedAt"),
        "cairoTime": cairo_now,
        "prevGeneratedAt": prev.get("generatedAt") if prev else None,
        "hasPrevious": bool(prev_top_tickers),
        "appUrl": app_url,
        "benchmark": {
            "close": b.get("close"),
            "change": b.get("change"),
            "rsi": b.get("rsi"),
            "sma20": b.get("sma20"),
            "sma50": b.get("sma50"),
            "sma200": b.get("sma200"),
            "regime": regime_now,
            "regimeAr": REGIME_AR.get(regime_now, regime_now),
            "regimeScore": b.get("regimeScore"),
            "prevRegime": prev_regime,
            "prevRegimeAr": REGIME_AR.get(prev_regime, prev_regime) if prev_regime else None,
            "regimeChanged": regime_changed,
        },
        "eligibleCount": len(today_all),
        "totalCount": len(latest.get("stocks", [])),
        "top5": top5_enriched,
        "entered": entered,
        "exited": exited,
        "gainers": [{"ticker": x["ticker"], "nameAr": x["nameAr"], "close": x["close"], "change": x["change"]} for x in gainers],
        "losers": [{"ticker": x["ticker"], "nameAr": x["nameAr"], "close": x["close"], "change": x["change"]} for x in losers],
        "alerts": alerts,
        "sectorWarnings": sector_warnings,
    }


def format_telegram_html(report):
    b = report["benchmark"]
    chg_sign = "+" if (b.get("change") or 0) > 0 else ""
    lines = [
        f"📊 <b>تقرير البورصة المصرية اليومي (EGX)</b>",
        f"🕒 {report.get('cairoTime') or report['generatedAt']} (توقيت القاهرة)",
        "",
        f"<b>1️⃣ حالة السوق (EGX30)</b>",
        f"• المؤشر: <b>{b.get('close')}</b> ({chg_sign}{b.get('change')}%)",
        f"• الاتجاه: <b>{b['regimeAr']}</b> ({b.get('regimeScore')}/6)",
        f"• RSI: {b.get('rsi')} | SMA50: {b.get('sma50')} | SMA200: {b.get('sma200')}",
    ]
    if b.get("regimeChanged"):
        lines.append(f"🚨 <b>تحول في اتجاه السوق:</b> من {b['prevRegimeAr']} إلى {b['regimeAr']}")

    lines += ["", "<b>2️⃣ أفضل 5 أسهم اليوم (50/50 متوسط المدى)</b>"]
    for s in report["top5"]:
        sh = " ☪" if s["shariah"] else ""
        if s.get("isNew"):
            tag = "🆕 دخول جديد"
        elif s.get("rankDelta"):
            d = s["rankDelta"]
            tag = f"⬆️ +{d}" if d > 0 else f"⬇️ {d}"
        else:
            tag = "—"
        sc_d = ""
        if s.get("scoreDelta") is not None and s["scoreDelta"] != 0:
            sc_d = f" ({'+' if s['scoreDelta']>0 else ''}{s['scoreDelta']})"
        lines.append(
            f"<b>#{s['rank']} {s['ticker']}</b> ({s['nameAr']}){sh} — <b>{s['totalScore']}</b>{sc_d} [{tag}]\n"
            f"   السعر: {s['close']} | دخول: {s['entryLow']}–{s['entryHigh']} | SL: {s['sl']} | TP1: {s['tp1']}"
        )

    if report["entered"] or report["exited"]:
        lines.append("")
        if report["entered"]:
            lines.append(f"🟢 <b>دخل القائمة:</b> {', '.join(report['entered'])}")
        if report["exited"]:
            lines.append(f"🔴 <b>خرج من القائمة:</b> {', '.join(report['exited'])}")

    if report["sectorWarnings"]:
        lines.append(f"⚠️ <b>تنبيه تركّز قطاعي:</b> {' | '.join(report['sectorWarnings'])}")

    if report["alerts"]:
        lines += ["", "<b>3️⃣ تنبيهات الأسعار والدخول/الوقف</b>"]
        icon_map = {"entry": "🎯", "tp1": "💰", "tp2": "🚀", "sl_near": "⚠️", "sl_hit": "🛑"}
        for a in report["alerts"][:8]:
            lines.append(f"{icon_map.get(a['type'], '•')} <b>{a['ticker']}:</b> {a['msgAr']}")

    lines += ["", "<b>4️⃣ أكبر التحركات اليوم (أسهم عالية السيولة)</b>"]
    g_txt = " | ".join(f"{x['ticker']} (+{x['change']}%)" for x in report["gainers"])
    l_txt = " | ".join(f"{x['ticker']} ({x['change']}%)" for x in report["losers"])
    lines.append(f"🟢 صعوداً: {g_txt}")
    lines.append(f"🔴 هبوطاً: {l_txt}")

    lines += ["", "<i>أداة تحليلية تعليمية وليست توصية مالية مرخصة.</i>"]
    return "\n".join(lines)


def send_telegram(token, chat_id, text, app_url=""):
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    payload = {
        "chat_id": chat_id,
        "text": text[:4000],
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
    with urllib.request.urlopen(req, timeout=20) as resp:
        res = json.loads(resp.read().decode("utf-8"))
        if not res.get("ok"):
            raise RuntimeError(f"Telegram API error: {res}")
        print("Telegram report sent successfully! message_id:", res["result"]["message_id"])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--latest", default="data/latest.json")
    parser.add_argument("--previous", default="data/previous.json")
    parser.add_argument("--out", default="data/latest_report.json")
    parser.add_argument("--send-telegram", action="store_true")
    parser.add_argument("--once-per-day", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    with open(args.latest, "r", encoding="utf-8") as f:
        latest = json.load(f)
    prev = None
    if os.path.exists(args.previous):
        try:
            with open(args.previous, "r", encoding="utf-8") as f:
                prev = json.load(f)
        except Exception:
            prev = None

    app_url = os.environ.get("APP_URL", "").strip()
    report = build_report(latest, prev, app_url=app_url)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(f"Saved daily report -> {args.out}")

    msg = format_telegram_html(report)
    if args.dry_run or not args.send_telegram:
        print("\n--- TELEGRAM PREVIEW ---\n")
        print(msg)
        print("\n------------------------")

    if args.send_telegram:
        today_cairo = (report.get("cairoTime") or "")[:10]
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
        if today_cairo:
            with open(marker_path, "w", encoding="utf-8") as mf:
                mf.write(today_cairo)


if __name__ == "__main__":
    main()
