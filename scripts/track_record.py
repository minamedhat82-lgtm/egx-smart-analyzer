#!/usr/bin/env python3
"""
Forward Track Record Evaluator (Zero fake backfills — strictly uses real archived daily snapshots)
Evaluates actual equal-weight Top 5 performance vs EGX30 after Thndr round-trip fees.
"""

import json
import os
import glob

# Official Thndr Egypt Dec 2026 standard round-trip estimate (~0.37% total for >10k EGP orders)
def thndr_fee(val):
    if val <= 0:
        return 0.0
    fixed = 2.0
    var = val * 0.001
    egx = min(5000.0, val * 0.0001)
    mcdr = min(5000.0, val * 0.0001)
    fra = min(250.0, max(1.0, val * 0.00005))
    risk = min(5000.0, val * 0.00005)
    stamp = val * 0.0005
    return fixed + var + egx + mcdr + fra + risk + stamp


def build_track_record(hist_dir="data/history", out_path="data/track_record.json"):
    files = sorted(glob.glob(os.path.join(hist_dir, "*.json")))
    days = []
    for fp in files:
        try:
            d = json.load(open(fp, encoding="utf-8"))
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
        latest = days[-1]
        if latest["date"] == entry["date"]:
            # Same-day cohort — still tracking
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

        days_held = len(days) - 1 - i
        rets = []
        details = []
        for p in picks:
            tk = p["ticker"]
            buy_p = p.get("close") or entry["prices"].get(tk)
            sell_p = latest["prices"].get(tk)
            if not buy_p or not sell_p:
                continue
            notional = 20000.0
            sh = notional / buy_p
            buy_cost = notional + thndr_fee(notional)
            sell_net = sh * sell_p - thndr_fee(sh * sell_p)
            net_pct = ((sell_net - buy_cost) / buy_cost) * 100.0
            rets.append(net_pct)
            details.append({"ticker": tk, "entry": round(buy_p, 2), "latest": round(sell_p, 2), "netPct": round(net_pct, 2)})

        if not rets:
            continue
        avg_ret = sum(rets) / len(rets)
        egx_s, egx_e = entry.get("egx30"), latest.get("egx30")
        egx_pct = ((egx_e - egx_s) / egx_s) * 100.0 if (egx_s and egx_e) else 0.0
        cohorts.append({
            "date": entry["date"],
            "daysHeld": days_held,
            "picks": [p["ticker"] for p in picks],
            "egx30Start": egx_s,
            "egx30End": egx_e,
            "top5NetPct": round(avg_ret, 2),
            "egx30Pct": round(egx_pct, 2),
            "alphaPct": round(avg_ret - egx_pct, 2),
            "status": "active",
            "details": details,
        })

    active = [c for c in cohorts if c["status"] == "active"]
    win_rate = (sum(1 for c in active if c["top5NetPct"] > 0) / len(active) * 100.0) if active else None
    beat_egx = (sum(1 for c in active if c["alphaPct"] > 0) / len(active) * 100.0) if active else None
    avg_alpha = (sum(c["alphaPct"] for c in active) / len(active)) if active else None

    result = {
        "sessionsRecorded": len(days),
        "startDate": days[0]["date"] if days else None,
        "latestDate": days[-1]["date"] if days else None,
        "summary": {
            "completedCohorts": len(active),
            "winRatePct": round(win_rate, 1) if win_rate is not None else None,
            "beatEgx30Pct": round(beat_egx, 1) if beat_egx is not None else None,
            "avgAlphaPct": round(avg_alpha, 2) if avg_alpha is not None else None,
        },
        "cohorts": list(reversed(cohorts[-30:])),
        "egx30Series": [{"date": d["date"], "close": d.get("egx30")} for d in days[-60:]],
    }
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    print(f"Track record updated -> {out_path} ({len(days)} sessions recorded, {len(active)} evaluated cohorts)")
    return result


if __name__ == "__main__":
    build_track_record()
