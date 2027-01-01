#!/usr/bin/env python3
"""
EGX Intraday Session Telegram Alerts
- Runs during EGX trading hours (Sun-Thu 10:00-14:35 Africa/Cairo, skips EGX_HOLIDAYS)
- Fetches LIVE prices directly from TradingView Egypt Scanner
- Checks active plans from data/latest_report.json (top5 + watchlist) + optional config watchlist
- Fires deduplicated Telegram alerts ONLY on actionable Entry / SL / TP1 / TP2 / Corp-Action hits
- Persists sent keys in data/intraday_alert_state.json so the same alert never spams twice in a session

Zero external dependencies (Python 3.12 stdlib only).
"""

import argparse
import datetime
import html
import json
import os
import sys
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from egx_metadata import ARABIC_NAMES, EGX_HOLIDAYS

CAIRO_TZ = ZoneInfo("Africa/Cairo")
SCANNER_URL = "https://scanner.tradingview.com/egypt/scan"


def is_confirmed_egx_holiday(date_str):
    name = EGX_HOLIDAYS.get(date_str)
    if not name:
        return False
    return "إجازة محتملة" not in name


def is_egx_session_open(now_cairo):
    if now_cairo.weekday() in (4, 5):  # Fri=4, Sat=5
        return False
    if is_confirmed_egx_holiday(now_cairo.strftime("%Y-%m-%d")):
        return False
    hm = now_cairo.hour * 60 + now_cairo.minute
    return (10 * 60) <= hm <= (14 * 60 + 35)


def fetch_live_quotes(tickers):
    if not tickers:
        return {}
    payload = {
        "symbols": {"tickers": [f"EGX:{t}" for t in sorted(set(tickers))], "query": {"types": []}},
        "columns": ["close", "change", "high", "low", "volume"],
    }
    req = urllib.request.Request(
        SCANNER_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"},
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    out = {}
    for row in data.get("data", []):
        tk = row["s"].split(":")[-1]
        d = row.get("d") or []
        if len(d) >= 5 and d[0] is not None:
            out[tk] = {"close": float(d[0]), "change": d[1], "high": d[2], "low": d[3], "volume": d[4]}
    return out


def evaluate_intraday_triggers(plans, quotes, date_str, state_sent, benchmark_regime="sideways"):
    """Pure trigger evaluator (unit-testable with zero network calls)."""
    alerts = []
    sent_keys = set(state_sent or [])
    is_bear = benchmark_regime == "bearish"

    for p in plans:
        tk = p.get("ticker")
        q = quotes.get(tk)
        if not tk or not q:
            continue
        c = q["close"]
        chg = q.get("change")
        hi = q.get("high") if q.get("high") is not None else c
        lo = q.get("low") if q.get("low") is not None else c
        name_ar = ARABIC_NAMES.get(tk, p.get("nameAr") or tk)

        def emit(ev, msg_html):
            key = f"{date_str}|{tk}|{ev}"
            if key in sent_keys:
                return
            sent_keys.add(key)
            alerts.append({"key": key, "ticker": tk, "event": ev, "price": c, "html": msg_html})

        if p.get("corpActionFlag") or (chg is not None and abs(float(chg)) > 20.5):
            emit("corp_action", f"🛑 <b>تنبيه إجراء رأسمالي: {html.escape(tk)}</b> ({html.escape(name_ar)})\nتحرك {chg}% يتجاوز الحد السعري — السعر {c}. المؤشرات الفنية غير موثوقة.")
            continue

        sl = p.get("sl")
        tp1 = p.get("tp1")
        tp2 = p.get("tp2")
        e_low = p.get("entryLow")
        e_high = p.get("entryHigh")

        if sl and lo <= sl:
            emit("sl", f"🛑 <b>كسر وقف الخسارة: {html.escape(tk)}</b> ({html.escape(name_ar)})\nالسعر {c} (أدنى الجلسة {lo}) ≤ SL <b>{sl}</b>")
        elif tp2 and hi >= tp2:
            emit("tp2", f"🚀 <b>تحقيق الهدف الثاني TP2: {html.escape(tk)}</b> ({html.escape(name_ar)})\nالسعر {c} (أعلى الجلسة {hi}) ≥ TP2 <b>{tp2}</b>")
        elif tp1 and hi >= tp1:
            emit("tp1", f"🎯 <b>تحقيق الهدف الأول TP1: {html.escape(tk)}</b> ({html.escape(name_ar)})\nالسعر {c} (أعلى الجلسة {hi}) ≥ TP1 <b>{tp1}</b>")
        elif (
            e_low and e_high and e_low <= c <= e_high * 1.005
            and not is_bear
            and float(p.get("totalScore") or 0) >= 65
            and int(p.get("fAvailCount") or 0) >= 6
            and float(p.get("rr1") or 0) >= 1.5
            and (p.get("avgVal30") or 0) >= 10e6
        ):
            emit("entry", f"🟢 <b>مستوفي شروط الفرز (ربحيتها لم تثبت): {html.escape(tk)}</b> ({html.escape(name_ar)})\nآخر سعر مسجّل <b>{c}</b> داخل {e_low}–{e_high} | SL {sl} | TP1 {tp1} (1:{p.get('rr1')}) | تقييم {p.get('totalScore')}")

    return alerts, sorted(sent_keys)


def send_telegram(token, chat_id, text_html):
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    body = urllib.parse.urlencode({
        "chat_id": chat_id,
        "text": text_html,
        "parse_mode": "HTML",
        "disable_web_page_preview": "true",
    }).encode("utf-8")
    req = urllib.request.Request(url, data=body, method="POST")
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--report", default="data/latest_report.json")
    parser.add_argument("--state", default="data/intraday_alert_state.json")
    parser.add_argument("--force", action="store_true", help="Run outside EGX trading hours / holidays")
    parser.add_argument("--dry-run", action="store_true", help="Print alerts without sending Telegram")
    args = parser.parse_args()

    now_cairo = datetime.datetime.now(CAIRO_TZ)
    date_str = now_cairo.strftime("%Y-%m-%d")
    if not args.force and not is_egx_session_open(now_cairo):
        print(f"EGX session closed ({now_cairo.strftime('%Y-%m-%d %H:%M Cairo')}) — skipping intraday alerts.")
        return

    if not os.path.exists(args.report):
        print(f"Report file missing: {args.report}")
        return
    report = json.load(open(args.report, encoding="utf-8"))

    # Deduplicate plans across top5 + watchlist
    by_tk = {}
    for item in (report.get("top5") or []) + (report.get("watchlist") or []):
        tk = item.get("ticker")
        if tk and tk not in by_tk:
            by_tk[tk] = item
    plans = list(by_tk.values())
    if not plans:
        print("No active plans to monitor.")
        return

    state = {}
    if os.path.exists(args.state):
        try:
            state = json.load(open(args.state, encoding="utf-8"))
        except Exception:
            state = {}
    # Reset old days automatically so state file stays tiny
    sent_today = state.get("sent", []) if state.get("date") == date_str else []

    quotes = fetch_live_quotes(list(by_tk.keys()) + ["EGX30"])
    bench = report.get("benchmark") or {}
    b_is_bear = (bench.get("regime") == "bearish") or bool(bench.get("sma200") and bench.get("close") and bench["close"] < bench["sma200"])
    b_regime = "bearish" if b_is_bear else bench.get("regime", "sideways")
    alerts, updated_sent = evaluate_intraday_triggers(plans, quotes, date_str, sent_today, b_regime)

    print(f"Checked {len(plans)} plans @ {now_cairo.strftime('%H:%M Cairo')} | New alerts: {len(alerts)}")
    if not alerts:
        return

    msg = f"⚡ <b>تنبيه جلسة البورصة المصرية ({now_cairo.strftime('%H:%M')} القاهرة — قد يكون السعر متأخراً)</b>\n\n"
    msg += "\n\n".join(a["html"] for a in alerts)
    msg += "\n\n<i>تنبيه تحليلي آلي — ليس توصية مالية مرخصة.</i>"

    if args.dry_run:
        print(msg)
        return

    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    chat_id = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
    if not token or not chat_id:
        print("TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID missing — skipping send.")
        return

    res = send_telegram(token, chat_id, msg)
    print("Telegram sent:", res.get("ok"), "message_id:", (res.get("result") or {}).get("message_id"))
    with open(args.state, "w", encoding="utf-8") as f:
        json.dump({"date": date_str, "updatedAt": now_cairo.isoformat(), "sent": updated_sent}, f, indent=2)


if __name__ == "__main__":
    main()
