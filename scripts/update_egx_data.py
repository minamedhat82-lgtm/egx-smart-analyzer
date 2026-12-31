#!/usr/bin/env python3
"""
EGX Stock Analyzer — Live Data Updater (TradingView Egypt Scanner + Live USD/EGP)
- Uses official EGX metadata & sector overrides (100/100 Arabic names)
- Fetches live USD/EGP FX rate + embeds Egypt 12M T-bill benchmark reference
- Archives compact daily snapshots into data/history/YYYY-MM-DD.json for forward track record
- Uses ZoneInfo('Africa/Cairo') for exact winter/summer DST time

Zero external dependencies (Python 3.12 stdlib only).
"""

import argparse
import csv
import datetime
import glob
import json
import os
import re
import shutil
import sys
import urllib.request
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from egx_metadata import (
    ARABIC_NAMES,
    DEFAULT_TBILL_YIELD_PCT,
    EGX30_WEIGHTS,
    EGX33_SHARIAH,
    EGX70_TICKERS,
    EGX_HOLIDAYS,
    FX_EXPOSURE,
    SECTOR_OVERRIDES,
)

CAIRO_TZ = ZoneInfo("Africa/Cairo")
SCANNER_URL = "https://scanner.tradingview.com/egypt/scan"
FOREX_URL = "https://scanner.tradingview.com/forex/scan"

COLUMNS = [
    "name", "description", "currency", "close", "open", "high", "low", "change",
    "volume", "Value.Traded",
    "average_volume_10d_calc", "average_volume_30d_calc", "average_volume_60d_calc",
    "market_cap_basic", "sector", "industry",
    "price_earnings_ttm", "price_book_fq", "return_on_equity_fq", "return_on_assets_fq",
    "debt_to_equity_fq", "current_ratio_fq", "net_margin_ttm", "gross_margin_ttm",
    "dividends_yield_current", "earnings_per_share_basic_ttm",
    "net_income_yoy_growth_ttm", "total_revenue_yoy_growth_ttm",
    "earnings_per_share_diluted_yoy_growth_ttm",
    "price_52_week_high", "price_52_week_low",
    "Perf.W", "Perf.1M", "Perf.3M", "Perf.6M", "Perf.YTD", "Perf.Y",
    "RSI", "Stoch.K", "Stoch.D", "MACD.macd", "MACD.signal",
    "SMA20", "SMA50", "SMA200", "EMA20", "EMA50", "EMA200",
    "BB.lower", "BB.upper", "ATR", "ADX", "VWAP",
    "Pivot.M.Classic.Middle", "Pivot.M.Classic.S1", "Pivot.M.Classic.S2",
    "Pivot.M.Classic.R1", "Pivot.M.Classic.R2",
    "Recommend.All", "Recommend.MA", "Recommend.Other",
    "beta_1_year", "Volatility.D", "relative_volume_10d_calc",
    "price_sales_current", "free_cash_flow_ttm",
    "net_income", "net_income_fy", "total_revenue", "total_revenue_fy",
    "net_margin_fy", "return_on_equity_fy",
    "earnings_release_date", "earnings_release_next_date",
    "total_assets", "total_debt", "dps_common_stock_prim_issue_fy",
]


def safe_round(val, digits=4):
    if val is None or isinstance(val, bool):
        return None
    try:
        f = float(val)
        if f != f:
            return None
        return round(f, digits)
    except (TypeError, ValueError):
        return None


def fetch_json_post(url, payload, timeout=30):
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_usdegp():
    try:
        res = fetch_json_post(
            FOREX_URL,
            {
                "symbols": {"tickers": ["FX_IDC:USDEGP"], "query": {"types": []}},
                "columns": ["close", "change", "Perf.1M", "Perf.3M", "Perf.YTD"],
            },
            timeout=12,
        )
        rows = res.get("data", [])
        if rows:
            d = rows[0]["d"]
            return {
                "pair": "USD/EGP",
                "rate": safe_round(d[0], 2),
                "change": safe_round(d[1], 2),
                "perf1M": safe_round(d[2], 2),
                "perf3M": safe_round(d[3], 2),
                "perfYTD": safe_round(d[4], 2),
            }
    except Exception:
        pass
    return {"pair": "USD/EGP", "rate": None, "change": None, "perf1M": None, "perf3M": None, "perfYTD": None}


def detect_anomalies(s):
    flags = []
    if s.get("corpActionFlag"):
        until_ar = f" (حجر حتى {s['corpActionUntil']})" if s.get("corpActionUntil") else ""
        until_en = f" (quarantined until {s['corpActionUntil']})" if s.get("corpActionUntil") else ""
        chg = s.get("corpActionChange") if s.get("corpActionChange") is not None else s.get("change")
        flags.append({
            "code": "corp_action",
            "ar": f"تحرك يتجاوز الحد السعري ({chg}%){until_ar} — غالباً إجراء رأسمالي. المؤشرات الفنية محجورة لحين تعديل السلسلة السعرية",
            "en": f"Move exceeds EGX ±20% limit ({chg}%){until_en} — likely corporate action. Technicals quarantined",
        })
    if s.get("divYield") is not None and s["divYield"] > 12:
        flags.append({"code": "high_div", "ar": f"توزيع استثنائي مرتفع ({s['divYield']}%) — تحقق من استدامته", "en": f"High div yield ({s['divYield']}%) — verify if one-off"})
    if s.get("pe") is not None and s["pe"] < 0:
        flags.append({"code": "neg_pe", "ar": "شركة خاسرة (P/E سالب)", "en": "Negative earnings (negative P/E)"})
    elif s.get("pe") is not None and s["pe"] > 50:
        flags.append({"code": "extreme_pe", "ar": f"مضاعف ربحية متضخم ({s['pe']}x)", "en": f"Extreme P/E ({s['pe']}x)"})
    if s.get("pb") is not None and s["pb"] > 10:
        flags.append({"code": "extreme_pb", "ar": f"مضاعف دفتري مرتفع جداً ({s['pb']}x)", "en": f"Extreme P/B ({s['pb']}x)"})
    if s.get("netIncomeGrowth") is not None and s["netIncomeGrowth"] > 200:
        flags.append({"code": "jump_ni", "ar": f"قفزة أرباح غير اعتيادية (+{s['netIncomeGrowth']}%) — قد تكون استثنائية", "en": f"Extreme profit jump (+{s['netIncomeGrowth']}%) — check one-off"})
    if s.get("sectorKey") not in ("banks", "nbfs", "distribution", "real_estate") and s.get("de") is not None and s["de"] > 3.0:
        flags.append({"code": "high_de", "ar": f"مديونية مرتفعة جداً (D/E = {s['de']})", "en": f"Very high leverage (D/E = {s['de']})"})
    return flags


def unix_to_date(val):
    if not val or isinstance(val, bool):
        return None
    try:
        return datetime.datetime.fromtimestamp(float(val), datetime.UTC).strftime("%Y-%m-%d")
    except Exception:
        return None


def normalize_sector_key(sym, sector_en, industry_en):
    if sym in SECTOR_OVERRIDES:
        return SECTOR_OVERRIDES[sym]
    ind = (industry_en or "").lower()
    sec = (sector_en or "").lower()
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


def build_snapshot():
    all_tickers = sorted(set(EGX30_WEIGHTS.keys()) | EGX70_TICKERS)
    query_tickers = ["EGX30"] + all_tickers
    raw = fetch_json_post(
        SCANNER_URL,
        {"symbols": {"tickers": [f"EGX:{t}" for t in query_tickers], "query": {"types": []}}, "columns": COLUMNS},
    )
    usdegp = fetch_usdegp()

    benchmark = None
    stocks = []
    found_symbols = set()

    for row in raw.get("data", []):
        sym = row["s"].split(":")[-1]
        d = dict(zip(COLUMNS, row["d"]))
        close = safe_round(d.get("close"), 3)
        if close is None or close <= 0:
            continue
        found_symbols.add(sym)

        if sym == "EGX30":
            sma20 = safe_round(d.get("SMA20"), 2)
            sma50 = safe_round(d.get("SMA50"), 2)
            sma200 = safe_round(d.get("SMA200"), 2)
            rsi = safe_round(d.get("RSI"), 2)
            macd = safe_round(d.get("MACD.macd"), 2)
            macd_sig = safe_round(d.get("MACD.signal"), 2)
            score = 0
            if sma20 and close > sma20:
                score += 1
            if sma50 and close > sma50:
                score += 1
            if sma200 and close > sma200:
                score += 2
            if rsi and rsi >= 50:
                score += 1
            if macd is not None and macd_sig is not None and macd > macd_sig:
                score += 1
            if score >= 5 and sma200 and close > sma200:
                regime = "bullish"
            elif score <= 2:
                regime = "bearish"
            else:
                regime = "sideways"
            benchmark = {
                "symbol": "EGX30",
                "close": close,
                "change": safe_round(d.get("change"), 2),
                "volume": safe_round(d.get("volume"), 0),
                "sma20": sma20,
                "sma50": sma50,
                "sma200": sma200,
                "rsi": rsi,
                "macd": macd,
                "macdSignal": macd_sig,
                "atr": safe_round(d.get("ATR"), 2),
                "adx": safe_round(d.get("ADX"), 2),
                "perf1M": safe_round(d.get("Perf.1M"), 2),
                "perf3M": safe_round(d.get("Perf.3M"), 2),
                "perfYTD": safe_round(d.get("Perf.YTD"), 2),
                "perfY": safe_round(d.get("Perf.Y"), 2),
                "recommendAll": safe_round(d.get("Recommend.All"), 3),
                "regime": regime,
                "regimeScore": score,
            }
            continue

        avg_vol_30 = d.get("average_volume_30d_calc") or d.get("average_volume_10d_calc") or 0
        avg_val_30 = safe_round(avg_vol_30 * close, 0) if avg_vol_30 else safe_round(d.get("Value.Traded"), 0)
        indices = []
        if sym in EGX30_WEIGHTS:
            indices.append("EGX30")
        if sym in EGX70_TICKERS:
            indices.append("EGX70")

        sector_en = d.get("sector") or "Other"
        industry_en = d.get("industry") or "Other"
        sec_key = normalize_sector_key(sym, sector_en, industry_en)

        # Transparent FY fundamental recovery when TTM/FQ fields are missing in TradingView
        mcap = safe_round(d.get("market_cap_basic"), 0)
        pe_val = safe_round(d.get("price_earnings_ttm"), 2)
        pe_src = "TTM" if pe_val is not None else None
        ni_fy = safe_round(d.get("net_income_fy"), 0) or safe_round(d.get("net_income"), 0)
        if pe_val is None and mcap and ni_fy and ni_fy != 0:
            calc_pe = mcap / ni_fy
            if -200 < calc_pe < 300:
                pe_val = safe_round(calc_pe, 2)
                pe_src = "FY"

        pb_val = safe_round(d.get("price_book_fq"), 2)
        roe_val = safe_round(d.get("return_on_equity_fq"), 2)
        roe_src = "FQ" if roe_val is not None else None
        if roe_val is None:
            roe_fy = safe_round(d.get("return_on_equity_fy"), 2)
            if roe_fy is not None:
                roe_val = roe_fy
                roe_src = "FY"
            elif pb_val and pe_val and pe_val > 0 and pb_val > 0:
                calc_roe = (pb_val / pe_val) * 100.0
                if -150 < calc_roe < 250:
                    roe_val = safe_round(calc_roe, 2)
                    roe_src = "derived"

        nm_val = safe_round(d.get("net_margin_ttm"), 2)
        nm_src = "TTM" if nm_val is not None else None
        if nm_val is None:
            nm_fy = safe_round(d.get("net_margin_fy"), 2)
            if nm_fy is not None:
                nm_val = nm_fy
                nm_src = "FY"

        chg_val = safe_round(d.get("change"), 2)
        corp_action = bool(chg_val is not None and abs(chg_val) > 20.5)

        stock = {
            "ticker": sym,
            "nameEn": d.get("description") or sym,
            "nameAr": ARABIC_NAMES.get(sym, d.get("description") or sym),
            "currency": d.get("currency") or "EGP",
            "indices": indices,
            "egx30Weight": EGX30_WEIGHTS.get(sym, 0),
            "shariah": sym in EGX33_SHARIAH,
            "fxExposure": FX_EXPOSURE.get(sym, "domestic"),
            "sector": sector_en,
            "industry": industry_en,
            "sectorKey": sec_key,
            "corpActionFlag": corp_action,
            "close": close,
            "open": safe_round(d.get("open"), 3),
            "high": safe_round(d.get("high"), 3),
            "low": safe_round(d.get("low"), 3),
            "change": chg_val,
            "volume": safe_round(d.get("volume"), 0),
            "valueTraded": safe_round(d.get("Value.Traded"), 0),
            "avgVol30": safe_round(avg_vol_30, 0),
            "avgVal30": avg_val_30,
            "relVol": safe_round(d.get("relative_volume_10d_calc"), 2),
            "marketCap": mcap,
            "pe": pe_val,
            "peSource": pe_src,
            "pb": pb_val,
            "ps": safe_round(d.get("price_sales_current"), 2),
            "roe": roe_val,
            "roeSource": roe_src,
            "roa": safe_round(d.get("return_on_assets_fq"), 2),
            "de": safe_round(d.get("debt_to_equity_fq"), 2),
            "currentRatio": safe_round(d.get("current_ratio_fq"), 2),
            "netMargin": nm_val,
            "nmSource": nm_src,
            "grossMargin": safe_round(d.get("gross_margin_ttm"), 2),
            "divYield": safe_round(d.get("dividends_yield_current"), 2),
            "eps": safe_round(d.get("earnings_per_share_basic_ttm"), 3),
            "netIncomeGrowth": safe_round(d.get("net_income_yoy_growth_ttm"), 2),
            "revGrowth": safe_round(d.get("total_revenue_yoy_growth_ttm"), 2),
            "epsGrowth": safe_round(d.get("earnings_per_share_diluted_yoy_growth_ttm"), 2),
            "fcf": safe_round(d.get("free_cash_flow_ttm"), 0),
            "earningsLastDate": unix_to_date(d.get("earnings_release_date")),
            "earningsNextDate": unix_to_date(d.get("earnings_release_next_date")),
            "high52": safe_round(d.get("price_52_week_high"), 3),
            "low52": safe_round(d.get("price_52_week_low"), 3),
            "perfW": safe_round(d.get("Perf.W"), 2),
            "perf1M": safe_round(d.get("Perf.1M"), 2),
            "perf3M": safe_round(d.get("Perf.3M"), 2),
            "perf6M": safe_round(d.get("Perf.6M"), 2),
            "perfYTD": safe_round(d.get("Perf.YTD"), 2),
            "perfY": safe_round(d.get("Perf.Y"), 2),
            "rsi": safe_round(d.get("RSI"), 2),
            "stochK": safe_round(d.get("Stoch.K"), 2),
            "stochD": safe_round(d.get("Stoch.D"), 2),
            "macd": safe_round(d.get("MACD.macd"), 4),
            "macdSignal": safe_round(d.get("MACD.signal"), 4),
            "sma20": safe_round(d.get("SMA20"), 3),
            "sma50": safe_round(d.get("SMA50"), 3),
            "sma200": safe_round(d.get("SMA200"), 3),
            "ema20": safe_round(d.get("EMA20"), 3),
            "ema50": safe_round(d.get("EMA50"), 3),
            "ema200": safe_round(d.get("EMA200"), 3),
            "bbLower": safe_round(d.get("BB.lower"), 3),
            "bbUpper": safe_round(d.get("BB.upper"), 3),
            "atr": safe_round(d.get("ATR"), 3),
            "adx": safe_round(d.get("ADX"), 2),
            "vwap": safe_round(d.get("VWAP"), 3),
            "pivotP": safe_round(d.get("Pivot.M.Classic.Middle"), 3),
            "pivotS1": safe_round(d.get("Pivot.M.Classic.S1"), 3),
            "pivotS2": safe_round(d.get("Pivot.M.Classic.S2"), 3),
            "pivotR1": safe_round(d.get("Pivot.M.Classic.R1"), 3),
            "pivotR2": safe_round(d.get("Pivot.M.Classic.R2"), 3),
            "tvRecAll": safe_round(d.get("Recommend.All"), 3),
            "tvRecMA": safe_round(d.get("Recommend.MA"), 3),
            "tvRecOsc": safe_round(d.get("Recommend.Other"), 3),
            "beta": safe_round(d.get("beta_1_year"), 2),
            "volatilityD": safe_round(d.get("Volatility.D"), 2),
        }
        stock["anomalies"] = detect_anomalies(stock)
        stocks.append(stock)

    # Compute Relative Strength vs EGX30 after benchmark is parsed
    b1m = (benchmark or {}).get("perf1M")
    b3m = (benchmark or {}).get("perf3M")
    for s in stocks:
        s["rs1M"] = safe_round(s["perf1M"] - b1m, 2) if (s["perf1M"] is not None and b1m is not None) else None
        s["rs3M"] = safe_round(s["perf3M"] - b3m, 2) if (s["perf3M"] is not None and b3m is not None) else None

    missing = sorted(set(all_tickers) - found_symbols)
    now_cairo = datetime.datetime.now(CAIRO_TZ)
    return {
        "generatedAt": now_cairo.strftime("%Y-%m-%d %H:%M القاهرة"),
        "generatedAtIso": now_cairo.isoformat(),
        "dateCairo": now_cairo.strftime("%Y-%m-%d"),
        "source": "TradingView Egypt Scanner (EGX)",
        "constituentSource": "egx.com.eg (EGX30 / EGX70 EWI / EGX33 Shariah, Dec 2026)",
        "count": len(stocks),
        "missingTickers": missing,
        "macro": {
            "usdEgp": usdegp,
            "tbill12mPct": DEFAULT_TBILL_YIELD_PCT,
            "tbillSource": "CBE 364D T-Bill Secondary Market (Dec 23, 2026)",
        },
        "benchmark": benchmark,
        "stocks": stocks,
    }


def write_csv(snapshot, path):
    fields = [
        "ticker", "nameAr", "nameEn", "currency", "indices", "shariah", "fxExposure",
        "sectorKey", "sector", "industry", "close", "change", "avgVal30", "marketCap",
        "pe", "pb", "roe", "de", "netMargin", "divYield", "netIncomeGrowth", "revGrowth",
        "rsi", "macd", "macdSignal", "sma20", "sma50", "sma200", "atr", "adx",
        "pivotS1", "pivotP", "pivotR1", "pivotR2", "high52", "low52",
        "perfW", "perf1M", "perf3M", "rs1M", "rs3M", "perfYTD", "tvRecAll",
    ]
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for s in snapshot["stocks"]:
            row = {k: s.get(k) for k in fields}
            row["indices"] = "|".join(s.get("indices", []))
            w.writerow(row)


def add_trading_days(date_str, count=60):
    dt = datetime.date.fromisoformat(date_str)
    added = 0
    while added < count:
        dt += datetime.timedelta(days=1)
        if dt.weekday() in (4, 5):  # Fri=4, Sat=5
            continue
        if dt.isoformat() in EGX_HOLIDAYS:
            continue
        added += 1
    return dt.isoformat()


def apply_corp_action_quarantine(snapshot, data_dir, quarantine_days=60):
    """Persists >20.5% price cliffs across sessions so unadjusted technicals stay quarantined for 60 trading days."""
    date_str = snapshot.get("dateCairo") or datetime.datetime.now(CAIRO_TZ).strftime("%Y-%m-%d")
    ca_path = os.path.join(data_dir, "corp_actions.json")
    hist_dir = os.path.join(data_dir, "history")

    registry = {}
    if os.path.exists(ca_path):
        try:
            loaded = json.load(open(ca_path, encoding="utf-8"))
            if isinstance(loaded, dict):
                registry = loaded
        except Exception:
            registry = {}

    # 1. Scan archived daily history for day-over-day price cliffs exceeding EGX ±20% limit
    files = sorted(glob.glob(os.path.join(hist_dir, "*.json")))[-70:]
    prev = None
    for fp in files:
        try:
            d = json.load(open(fp, encoding="utf-8"))
        except Exception:
            continue
        if prev and d.get("date") and d.get("prices"):
            for tk, px in d["prices"].items():
                p0 = (prev.get("prices") or {}).get(tk)
                if p0 and px and p0 > 0:
                    chg = round(((px - p0) / p0) * 100.0, 2)
                    if abs(chg) > 20.5:
                        until = add_trading_days(d["date"], quarantine_days)
                        cur = registry.get(tk)
                        if not cur or cur.get("quarantineUntil", "") < until:
                            registry[tk] = {
                                "detectedDate": d["date"],
                                "prevDate": prev.get("date"),
                                "prevClose": round(p0, 3),
                                "close": round(px, 3),
                                "changePct": chg,
                                "quarantineUntil": until,
                                "source": "history_cliff",
                            }
        prev = d

    # 2. Check today's scanner daily moves and OHLC gap vs previous archived close
    prev_prices = (prev.get("prices") or {}) if prev and prev.get("date") != date_str else {}
    for s in snapshot.get("stocks", []):
        tk = s["ticker"]
        chg = s.get("change")
        detected_chg = None
        src = None
        if chg is not None and abs(chg) > 20.5:
            detected_chg, src = chg, "daily_change"
        elif prev_prices.get(tk) and s.get("close"):
            p0 = prev_prices[tk]
            if p0 > 0:
                calc_chg = round(((s["close"] - p0) / p0) * 100.0, 2)
                if abs(calc_chg) > 20.5:
                    detected_chg, src = calc_chg, "prev_close_gap"
        if detected_chg is not None:
            until = add_trading_days(date_str, quarantine_days)
            registry[tk] = {
                "detectedDate": date_str,
                "prevClose": prev_prices.get(tk),
                "close": s.get("close"),
                "changePct": detected_chg,
                "quarantineUntil": until,
                "source": src,
            }

    # 3. Prune expired entries & apply active quarantine flags onto snapshot stocks
    active = {tk: v for tk, v in registry.items() if v.get("quarantineUntil", "") >= date_str}
    for s in snapshot.get("stocks", []):
        tk = s["ticker"]
        if tk in active:
            info = active[tk]
            s["corpActionFlag"] = True
            s["corpActionDate"] = info.get("detectedDate")
            s["corpActionUntil"] = info.get("quarantineUntil")
            s["corpActionChange"] = info.get("changePct")
            s["anomalies"] = detect_anomalies(s)

    os.makedirs(data_dir, exist_ok=True)
    with open(ca_path, "w", encoding="utf-8") as f:
        json.dump(active, f, ensure_ascii=False, indent=2)
    return active


def archive_compact_history(snapshot, data_dir):
    """Stores a compact daily price/score record in data/history/YYYY-MM-DD.json for forward track record."""
    date_str = snapshot.get("dateCairo") or datetime.datetime.now(CAIRO_TZ).strftime("%Y-%m-%d")
    hist_dir = os.path.join(data_dir, "history")
    os.makedirs(hist_dir, exist_ok=True)
    b = snapshot.get("benchmark") or {}
    compact = {
        "date": date_str,
        "generatedAt": snapshot.get("generatedAt"),
        "egx30": b.get("close"),
        "egx30Change": b.get("change"),
        "regime": b.get("regime"),
        "prices": {s["ticker"]: s["close"] for s in snapshot.get("stocks", []) if s.get("currency") == "EGP"},
        "ohlc": {
            s["ticker"]: [s.get("open"), s.get("high"), s.get("low"), s["close"]]
            for s in snapshot.get("stocks", [])
            if s.get("currency") == "EGP"
        },
    }
    # Attach top5 snapshot computed by daily_report.py later (or preserve if exists)
    out_path = os.path.join(hist_dir, f"{date_str}.json")
    if os.path.exists(out_path):
        try:
            old = json.load(open(out_path, encoding="utf-8"))
            if "top5" in old and "top5" not in compact:
                compact["top5"] = old["top5"]
        except Exception:
            pass
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(compact, f, ensure_ascii=False, separators=(",", ":"))
    return out_path


def embed_json_tag(html, tag_id, obj):
    pattern = rf'(<script id="{re.escape(tag_id)}" type="application/json">)(.*?)(</script>)'
    data_json = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    new_html, count = re.subn(pattern, lambda m: m.group(1) + data_json + m.group(3), html, flags=re.S)
    if count == 0:
        raise RuntimeError(f'Could not find <script id="{tag_id}"> in HTML')
    return new_html


def embed_into_html(snapshot, html_path):
    with open(html_path, "r", encoding="utf-8") as f:
        html = f.read()
    html = embed_json_tag(html, "egx-snapshot-data", snapshot)
    with open(html_path, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"Embedded snapshot ({snapshot['count']} stocks) into {html_path}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", default="/tmp/egx_out")
    parser.add_argument("--embed", help="Optional HTML dashboard path to update embedded snapshot")
    parser.add_argument("--data-dir", help="Sync latest.json, archive previous.json (only when date & market close change), and write data/history/")
    args = parser.parse_args()

    snapshot = build_snapshot()
    os.makedirs(args.out_dir, exist_ok=True)
    json_path = os.path.join(args.out_dir, "egx_snapshot.json")
    csv_path = os.path.join(args.out_dir, "egx_snapshot.csv")

    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(snapshot, f, ensure_ascii=False, indent=2)
    write_csv(snapshot, csv_path)

    if args.data_dir:
        os.makedirs(args.data_dir, exist_ok=True)
        latest_json = os.path.join(args.data_dir, "latest.json")
        prev_json = os.path.join(args.data_dir, "previous.json")
        latest_csv = os.path.join(args.data_dir, "latest.csv")
        unchanged_new_day = False
        if os.path.exists(latest_json):
            try:
                old = json.load(open(latest_json, encoding="utf-8"))
                old_date = (old.get("dateCairo") or old.get("generatedAt") or "")[:10]
                new_date = snapshot["dateCairo"]
                old_b = old.get("benchmark") or {}
                new_b = snapshot.get("benchmark") or {}
                old_egx, new_egx = old_b.get("close"), new_b.get("close")
                old_vol, new_vol = old_b.get("volume"), new_b.get("volume")
                market_moved = (old_egx != new_egx) or (old_vol != new_vol)
                if old_date != new_date and not market_moved and old_egx is not None:
                    unchanged_new_day = True
                elif (old_date != new_date and market_moved) or not os.path.exists(prev_json):
                    shutil.copyfile(latest_json, prev_json)
            except Exception:
                shutil.copyfile(latest_json, prev_json)
        if unchanged_new_day:
            print(
                f"Market unchanged vs previous session ({old_date}: EGX30={old_egx}, vol={old_vol}) — "
                f"keeping existing {latest_json} and skipping history archive for {snapshot['dateCairo']}."
            )
        else:
            active_ca = apply_corp_action_quarantine(snapshot, args.data_dir)
            with open(json_path, "w", encoding="utf-8") as f:
                json.dump(snapshot, f, ensure_ascii=False, indent=2)
            shutil.copyfile(json_path, latest_json)
            shutil.copyfile(csv_path, latest_csv)
            hist_file = archive_compact_history(snapshot, args.data_dir)
            ca_msg = f" | quarantined: {','.join(sorted(active_ca.keys()))}" if active_ca else ""
            print(f"Synced data dir -> {latest_json} | history -> {hist_file}{ca_msg}")

    print(f"Saved {snapshot['count']} stocks | USD/EGP: {snapshot['macro']['usdEgp'].get('rate')}")
    if snapshot["benchmark"]:
        b = snapshot["benchmark"]
        print(f"EGX30: {b['close']} ({b['change']}%) | Regime: {b['regime']} (score {b['regimeScore']}/6)")
    if snapshot["missingTickers"]:
        print(f"Missing ({len(snapshot['missingTickers'])}): {', '.join(snapshot['missingTickers'])}")

    if args.embed:
        embed_into_html(snapshot, args.embed)


if __name__ == "__main__":
    main()
