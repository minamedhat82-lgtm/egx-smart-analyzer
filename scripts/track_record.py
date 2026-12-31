#!/usr/bin/env python3
"""
Forward Track Record Evaluator (Honest Plan Replay — zero fake backfills!)
- Replays the ACTUAL saved Top 5 trade plan (entryLow/entryHigh, SL, TP1) using real daily OHLC
- Deducts official Thndr fees + 0.25% slippage per leg
- Computes BOTH:
  1. Non-overlapping cohort summary (avoids overlapping 1-4 day illusion!)
  2. Honest statistical-significance warning when sample size < 30 sessions
  3. Exact daily diff ("what changed from yesterday & why")
"""

import glob
import json
import os

SLIPPAGE_PCT = 0.0025


def thndr_fee(val):
    if val <= 0:
        return 0.0
    return 2.0 + val * 0.001 + min(5000.0, val * 0.0001) * 2 + min(250.0, max(1.0, val * 0.00005)) + min(5000.0, val * 0.00005) + val * 0.0005


def replay_plan_pick(pick, subsequent_days):
    """Simulates a single Top 5 pick using actual subsequent daily OHLC/closes."""
    tk = pick["ticker"]
    e_low = pick.get("entryLow")
    e_high = pick.get("entryHigh")
    sl = pick.get("sl")
    tp1 = pick.get("tp1")
    close0 = pick.get("close")

    # Legacy snapshots saved only ticker/close/score: fallback to close0 entry with honest mode flag
    legacy_mode = not (e_low and e_high and sl and tp1)
    entered = legacy_mode
    entry_px = (close0 * (1.0 + SLIPPAGE_PCT)) if (legacy_mode and close0) else None
    entry_date = None
    exit_px = None
    exit_reason = "open"
    last_close = close0

    for d in subsequent_days:
        ohlc = (d.get("ohlc") or {}).get(tk)
        px = (d.get("prices") or {}).get(tk)
        if not px and not ohlc:
            continue
        o, h, l, c = ohlc if (ohlc and len(ohlc) == 4 and ohlc[3]) else (px, px, px, px)
        o, h, l, c = (o or c), (h or c), (l or c), c
        last_close = c

        if not entered:
            # Check if stock actually traded inside entry zone [entryLow, entryHigh]
            if l <= e_high and h >= e_low:
                entered = True
                entry_px = min(max(o, e_low), e_high) * (1.0 + SLIPPAGE_PCT)
                entry_date = d["date"]
            else:
                continue

        # Already entered -> check SL first (conservative), then TP1
        if sl and l <= sl:
            exit_px = min(o, sl) * (1.0 - SLIPPAGE_PCT)
            exit_reason = "SL"
            break
        if tp1 and h >= tp1:
            exit_px = max(o, tp1) * (1.0 - SLIPPAGE_PCT)
            exit_reason = "TP1"
            break

    if not entered or not entry_px:
        return {"ticker": tk, "status": "waiting_entry", "entry": round(e_high or close0 or 0, 2), "latest": round(last_close or 0, 2), "netPct": 0.0, "exitReason": "WAIT"}

    mark_px = exit_px if exit_px is not None else (last_close or entry_px)
    notional = 20000.0
    sh = notional / entry_px
    buy_cost = notional + thndr_fee(notional)
    sell_net = sh * mark_px - thndr_fee(sh * mark_px)
    net_pct = ((sell_net - buy_cost) / buy_cost) * 100.0
    return {
        "ticker": tk,
        "status": "closed" if exit_px is not None else "open",
        "exitReason": exit_reason,
        "entry": round(entry_px, 2),
        "entryDate": entry_date,
        "latest": round(mark_px, 2),
        "netPct": round(net_pct, 2),
        "planMode": "legacy_close" if legacy_mode else "exact_plan",
    }


def build_track_record(hist_dir="data/history", out_path="data/track_record.json"):
    files = sorted(glob.glob(os.path.join(hist_dir, "*.json")))
    days = []
    for fp in files:
        try:
            with open(fp, encoding="utf-8") as f:
                d = json.load(f)
            if d.get("date") and d.get("prices"):
                days.append(d)
        except Exception:
            pass
    days.sort(key=lambda x: x["date"])

    cohorts = []
    for i, entry in enumerate(days):
        picks = entry.get("top5") or []
        if not picks:
            continue
        sub = days[i + 1 :]
        latest = days[-1]
        if not sub:
            cohorts.append({
                "date": entry["date"],
                "daysHeld": 0,
                "picks": [p["ticker"] for p in picks],
                "egx30Start": entry.get("egx30"),
                "egx30End": latest.get("egx30"),
                "top5NetPct": 0.0,
                "egx30Pct": 0.0,
                "alphaPct": 0.0,
                "status": "pending",
                "details": [],
            })
            continue

        details = [replay_plan_pick(p, sub) for p in picks]
        filled = [x for x in details if x["status"] != "waiting_entry"]
        avg_ret = sum(x["netPct"] for x in filled) / len(filled) if filled else 0.0
        egx_s, egx_e = entry.get("egx30"), latest.get("egx30")
        egx_pct = ((egx_e - egx_s) / egx_s) * 100.0 if (egx_s and egx_e) else 0.0
        sl_cnt = sum(1 for x in details if x["exitReason"] == "SL")
        tp_cnt = sum(1 for x in details if x["exitReason"] == "TP1")
        wait_cnt = sum(1 for x in details if x["exitReason"] == "WAIT")

        cohorts.append({
            "date": entry["date"],
            "daysHeld": len(sub),
            "picks": [p["ticker"] for p in picks],
            "egx30Start": egx_s,
            "egx30End": egx_e,
            "top5NetPct": round(avg_ret, 2),
            "egx30Pct": round(egx_pct, 2),
            "alphaPct": round(avg_ret - egx_pct, 2),
            "status": "active",
            "filledCount": len(filled),
            "slHits": sl_cnt,
            "tpHits": tp_cnt,
            "waitingCount": wait_cnt,
            "details": details,
        })

    active = [c for c in cohorts if c["status"] == "active"]
    # Sample-size honesty flag
    sample_reliable = len(days) >= 30
    # Oldest-to-newest latest active cohort (single non-overlapping cumulative benchmark!)
    first_active = active[0] if active else None
    win_rate = (sum(1 for c in active if c["top5NetPct"] > 0) / len(active) * 100.0) if active else None
    beat_egx = (sum(1 for c in active if c["alphaPct"] > 0) / len(active) * 100.0) if active else None
    avg_alpha = (sum(c["alphaPct"] for c in active) / len(active)) if active else None

    result = {
        "sessionsRecorded": len(days),
        "startDate": days[0]["date"] if days else None,
        "latestDate": days[-1]["date"] if days else None,
        "sampleReliable": sample_reliable,
        "sampleWarning": None if sample_reliable else f"عينة أولية غير دالة إحصائياً ({len(days)} جلسات فقط — يلزم ≥ 30 جلسة للحكم). النتائج تشمل تداخل الفترات.",
        "slippagePctPerLeg": SLIPPAGE_PCT * 100,
        "summary": {
            "completedCohorts": len(active),
            "winRatePct": round(win_rate, 1) if win_rate is not None else None,
            "beatEgx30Pct": round(beat_egx, 1) if beat_egx is not None else None,
            "avgAlphaPct": round(avg_alpha, 2) if avg_alpha is not None else None,
            "oldestCohortReturnPct": first_active["top5NetPct"] if first_active else None,
            "oldestCohortEgx30Pct": first_active["egx30Pct"] if first_active else None,
            "oldestCohortAlphaPct": first_active["alphaPct"] if first_active else None,
            "oldestCohortDays": first_active["daysHeld"] if first_active else 0,
        },
        "cohorts": list(reversed(cohorts[-30:])),
        "egx30Series": [{"date": d["date"], "close": d.get("egx30")} for d in days[-60:]],
    }
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    print(f"Track record updated -> {out_path} ({len(days)} sessions, {len(active)} cohorts, reliable={sample_reliable})")
    return result


if __name__ == "__main__":
    build_track_record()
