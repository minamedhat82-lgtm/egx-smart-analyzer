#!/usr/bin/env python3
"""
Fetches real Arabic EGX disclosures, earnings, dividends, AGMs, and capital-increase news
via Google News RSS (zero external deps, Python 3.12 stdlib only).
Writes data/news.json.
"""

import datetime
import email.utils
import html
import json
import os
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from egx_metadata import ARABIC_NAMES

CAIRO_TZ = ZoneInfo("Africa/Cairo")

QUERIES = [
    "البورصة المصرية إفصاح OR نتائج أعمال OR توزيعات OR جمعية",
    "البورصة المصرية زيادة رأس مال OR أسهم مجانية OR حق اكتتاب OR كوبون",
]

CATEGORY_RULES = [
    ("capital", ["زيادة رأس", "زيادة راس", "أسهم مجانية", "اسهم مجانية", "حق اكتتاب", "تجزئة", "اكتتاب"]),
    ("dividend", ["توزيعات", "كوبون", "توزيع نقدي", "أرباح نقدية", "نقدية للمساهمين"]),
    ("earnings", ["نتائج أعمال", "نتائج اعمال", "أرباح", "ارباح", "صافي ربح", "إيرادات", "القوائم المالية", "خسائر"]),
    ("agm", ["جمعية عامة", "جمعية عمومية", "الجمعية العادية", "غير العادية", "مجلس إدارة"]),
]


def norm_ar(s):
    s = (s or "").lower()
    s = re.sub(r"[\u0610-\u061A\u064B-\u065F\u0670\u0640]", "", s)
    s = re.sub(r"[أإآٱ]", "ا", s).replace("ة", "ه").replace("ى", "ي").replace("ؤ", "و").replace("ئ", "ي")
    return s


# Build short distinctive Arabic matching tokens per ticker
MATCH_TERMS = []
for tk, name in ARABIC_NAMES.items():
    parts = [p.strip() for p in re.split(r"[()\-]", name) if len(p.strip()) >= 4]
    cleaned = []
    for p in parts:
        # Remove generic prefixes
        pn = norm_ar(p)
        pn = re.sub(r"^(شركه|مجموعه|مصرف|بنك|المصريه ل|الشركه)\s+", "", pn).strip()
        if len(pn) >= 5 and pn not in ("العربيه", "الدوليه", "المصريه", "الاستثمار", "التنميه", "الاسكان", "للادويه"):
            cleaned.append(pn)
    # Also add specific recognizable aliases
    MATCH_TERMS.append((tk, cleaned[:2]))


def detect_category(title):
    t = norm_ar(title)
    for cat, kws in CATEGORY_RULES:
        if any(norm_ar(k) in t for k in kws):
            return cat
    return "disclosure"


def match_tickers(title):
    t_norm = norm_ar(title)
    hits = []
    for tk, terms in MATCH_TERMS:
        if re.search(rf"\b{re.escape(tk)}\b", title):
            hits.append(tk)
            continue
        if any(term and term in t_norm for term in terms):
            hits.append(tk)
    return list(dict.fromkeys(hits))[:3]


def fetch_rss(query):
    url = f"https://news.google.com/rss/search?q={urllib.parse.quote(query)}&hl=ar&gl=EG&ceid=EG:ar"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        xml_bytes = resp.read()
    root = ET.fromstring(xml_bytes)
    items = []
    for el in root.findall(".//item"):
        title = html.unescape((el.findtext("title") or "").strip())
        link = (el.findtext("link") or "").strip()
        pub = (el.findtext("pubDate") or "").strip()
        src = (el.findtext("source") or "").strip()
        if not title or not link:
            continue
        # Strip trailing " - Source"
        if src and title.endswith(f" - {src}"):
            title = title[: -(len(src) + 3)].strip()
        dt_iso = None
        ts = 0
        if pub:
            try:
                dt = email.utils.parsedate_to_datetime(pub)
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=datetime.timezone.utc)
                ts = dt.timestamp()
                dt_iso = dt.astimezone(CAIRO_TZ).strftime("%Y-%m-%d %H:%M")
            except Exception:
                pass
        items.append({
            "title": title,
            "link": link,
            "source": src or "EGX News",
            "publishedAt": dt_iso or "",
            "ts": ts,
            "category": detect_category(title),
            "tickers": match_tickers(title),
        })
    return items


def build_news(out_path="data/news.json", max_items=40):
    seen_titles = set()
    all_items = []
    for q in QUERIES:
        try:
            for it in fetch_rss(q):
                key = norm_ar(it["title"])[:60]
                if key in seen_titles:
                    continue
                seen_titles.add(key)
                all_items.append(it)
        except Exception as e:
            print(f"RSS query warning: {e}", file=sys.stderr)

    all_items.sort(key=lambda x: x["ts"], reverse=True)
    # Remove internal ts field
    clean = [{k: v for k, v in it.items() if k != "ts"} for it in all_items[:max_items]]
    now_cairo = datetime.datetime.now(CAIRO_TZ).strftime("%Y-%m-%d %H:%M القاهرة")
    out = {
        "generatedAt": now_cairo,
        "source": "Google News RSS (Arabic EGX disclosures & corporate actions)",
        "count": len(clean),
        "items": clean,
    }
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    matched = sum(1 for x in clean if x["tickers"])
    print(f"Saved {len(clean)} EGX news/disclosure items ({matched} matched to tickers) -> {out_path}")
    return out


if __name__ == "__main__":
    build_news(sys.argv[1] if len(sys.argv) > 1 else "data/news.json")
