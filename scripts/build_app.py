#!/usr/bin/env python3
"""
Builds self-contained index.html from modular src/ + latest data/ JSON files.
Eliminates stale EMBEDDED_REPORT and keeps source files clean & maintainable.
"""

import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_json_safe(path, fallback):
    if os.path.exists(path):
        try:
            return json.load(open(path, encoding="utf-8"))
        except Exception:
            pass
    return fallback


def inject_json(html, tag_id, data):
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    pattern = rf'(<script id="{re.escape(tag_id)}" type="application/json">)(.*?)(</script>)'
    out, n = re.subn(pattern, lambda m: m.group(1) + raw + m.group(3), html, flags=re.S)
    if n != 1:
        raise RuntimeError(f"Expected 1 occurrence of <script id='{tag_id}'>, found {n}")
    return out


def build(out_path=None):
    out_path = out_path or os.path.join(ROOT, "index.html")
    tpl = open(os.path.join(ROOT, "src", "template.html"), encoding="utf-8").read()
    css = open(os.path.join(ROOT, "src", "styles.css"), encoding="utf-8").read()
    core_js = open(os.path.join(ROOT, "src", "core.js"), encoding="utf-8").read()
    app_js = open(os.path.join(ROOT, "src", "app.js"), encoding="utf-8").read()

    html = tpl.replace("/*__INLINE_STYLES__*/", css, 1)
    html = html.replace("/*__INLINE_CORE__*/", core_js, 1)
    html = html.replace("/*__INLINE_APP__*/", app_js, 1)

    snap = load_json_safe(os.path.join(ROOT, "data", "latest.json"), {"stocks": [], "benchmark": None})
    rep = load_json_safe(os.path.join(ROOT, "data", "latest_report.json"), {})
    trk = load_json_safe(os.path.join(ROOT, "data", "track_record.json"), {"sessionsRecorded": 0, "cohorts": [], "summary": {}})
    news = load_json_safe(os.path.join(ROOT, "data", "news.json"), {"items": []})
    bt = load_json_safe(os.path.join(ROOT, "data", "backtest_report.json"), {"profiles": [], "highCorrPairs": {}})
    hol = load_json_safe(os.path.join(ROOT, "data", "egx_holidays.json"), {"validThrough": "2027-12-31", "warnDaysBeforeExpiry": 45, "holidays": {}})
    trend = load_json_safe(os.path.join(ROOT, "data", "trend_following.json"), {})

    html = inject_json(html, "egx-snapshot-data", snap)
    html = inject_json(html, "egx-report-data", rep)
    html = inject_json(html, "egx-track-data", trk)
    html = inject_json(html, "egx-news-data", news)
    html = inject_json(html, "egx-backtest-data", bt)
    html = inject_json(html, "egx-holidays-data", hol)
    html = inject_json(html, "egx-trend-data", trend)

    with open(out_path, "w", encoding="utf-8") as f:
        f.write(html)
    tf_sum = trend.get("summary") or {}
    print(f"Built {out_path} ({len(html):,} bytes | {len(snap.get('stocks', []))} stocks | track: {trk.get('sessionsRecorded', 0)} | news: {len(news.get('items', []))} | bt: {bt.get('universeCount', 0)} | trend: {tf_sum.get('passedCount', 0)}/{tf_sum.get('availableCount', 0)})")


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else None)
