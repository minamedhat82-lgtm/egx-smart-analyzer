#!/usr/bin/env python3
"""
EGX Stock Analyzer — Live Data Updater (TradingView Egypt Scanner)
Fetches real prices, fundamentals, technical indicators, liquidity, and pivot levels
for official EGX30 + EGX70 EWI constituents + EGX30 benchmark index.

Zero external dependencies (Python 3 stdlib only).

Usage:
  python3 update_egx_data.py
  python3 update_egx_data.py --embed path/to/egx_dashboard.html
"""

import argparse
import csv
import datetime
import json
import os
import re
import sys
import urllib.request

SCANNER_URL = "https://scanner.tradingview.com/egypt/scan"

# Official constituents from egx.com.eg (checked Dec 2026)
EGX30_WEIGHTS = {
    "ABUK": 2.63, "ADIB": 2.69, "ALCN": 1.33, "AMOC": 1.06, "BTFH": 1.01,
    "CLHO": 0.79, "COMI": 29.76, "EAST": 5.80, "EFID": 2.19, "HRHO": 2.95,
    "EFIH": 5.23, "EGAL": 1.08, "EMFD": 0.72, "FWRY": 5.46, "GBCO": 0.87,
    "HELI": 0.79, "ISPH": 0.79, "JUFO": 0.72, "MCQE": 0.83, "MFPC": 1.69,
    "ORAS": 4.30, "ORHD": 1.07, "PHDC": 1.23, "CCAP": 2.29, "RAYA": 0.62,
    "SKPC": 0.91, "TMGH": 9.73, "ETEL": 8.79, "RMDA": 0.62, "VLMR": 1.58,
    "VLMRA": 0.48,
}

EGX70_TICKERS = {
    "ACTF", "ATLC", "AMER", "ARAB", "AMIA", "AIDC", "AIHC", "ARCC", "ASCM", "ASPI",
    "AIFI", "BONY", "COSG", "POUL", "CSAG", "PRCL", "CNFN", "CIEB", "DAPH", "DSCW",
    "EGCH", "EGTS", "PHAR", "MPRC", "ETRS", "EHDR", "ELKA", "KABO", "OBRI", "ELSH",
    "ELEC", "NIPH", "UEGC", "SWDY", "ENGC", "EXPA", "ZEOT", "GDWA", "GOUR", "GPIM",
    "HDBK", "IEEC", "ICFC", "ISMQ", "IDRE", "ISMA", "LCSW", "MCRO", "MASR", "MPCO",
    "MEPA", "MPCI", "MBSC", "ATQA", "MTIE", "NCCW", "OFH", "OIH", "ORWE", "PRDC",
    "SIPC", "SDTI", "SCEM", "OCDI", "SVCE", "TAQA", "MOED", "VALU", "UNIP", "ZMID",
}

EGX33_SHARIAH = {
    "ADIB", "SAUD", "AMOC", "ACGC", "ARCC", "CLHO", "EFID", "EFIH", "EGAL", "ETRS",
    "FAIT", "FAITA", "GOUR", "ISPH", "IFAP", "ICFC", "JUFO", "LCSW", "MASR", "MPCO",
    "MCQE", "ATQA", "MTIE", "EGAS", "ORAS", "ORHD", "ORWE", "PHDC", "RACC", "SKPC",
    "OCDI", "TMGH", "ETEL", "RMDA",
}

# Arabic display names for key EGX30 + popular EGX70 stocks
ARABIC_NAMES = {
    "COMI": "البنك التجاري الدولي (CIB)",
    "TMGH": "مجموعة طلعت مصطفى القابضة",
    "ETEL": "المصرية للاتصالات",
    "EAST": "الشرقية للدخان (إيسترن كومباني)",
    "FWRY": "فوري لتكنولوجيا البنوك",
    "EFIH": "إي فاينانس للاستثمارات الرقمية",
    "ORAS": "أوراسكوم كونستراكشون",
    "HRHO": "مجموعة إي إف جي القابضة (هيرميس)",
    "ADIB": "مصرف أبوظبي الإسلامي - مصر",
    "ABUK": "أبوقير للأسمدة والصناعات الكيماوية",
    "CCAP": "القلعة للاستثمارات المالية",
    "EFID": "إيديتا للصناعات الغذائية",
    "MFPC": "مصر لإنتاج الأسمدة (موبكو)",
    "VLMR": "فالمور القابضة (دولار)",
    "VLMRA": "فالمور القابضة (جنيه)",
    "ALCN": "الإسكندرية لتداول الحاويات",
    "PHDC": "بالم هيلز للتعمير",
    "EGAL": "مصر للألمنيوم",
    "ORHD": "أوراسكوم للتنمية مصر",
    "AMOC": "الإسكندرية للزيوت المعدنية (أموك)",
    "BTFH": "بلتون القابضة",
    "SKPC": "سيدي كرير للبتروكيماويات",
    "GBCO": "جي بي كورب",
    "MCQE": "مصر للأسمنت قنا",
    "CLHO": "مستشفى كليوباترا",
    "HELI": "مصر الجديدة للإسكان",
    "ISPH": "ابن سينا فارما",
    "EMFD": "إعمار مصر للتنمية",
    "JUFO": "جهينة للصناعات الغذائية",
    "RAYA": "راية القابضة للاستثمارات",
    "RMDA": "راميدا للأدوية",
    "SWDY": "السويدي إليكتريك",
    "HDBK": "بنك التعمير والإسكان",
    "CIEB": "بنك كريدي أجريكول مصر",
    "EXPA": "البنك المصري لتنمية الصادرات",
    "MASR": "مدينة مصر للإسكان",
    "OCDI": "سوديك",
    "ORWE": "النساجون الشرقيون",
    "TAQA": "طاقة عربية",
    "VALU": "فاليو للتمويل الاستهلاكي",
    "MTIE": "إم إم جروب",
    "EGCH": "كيما للصناعات الكيماوية",
    "ARCC": "العربية للأسمنت",
    "MBSC": "مصر بني سويف للأسمنت",
    "SCEM": "أسمنت سيناء",
    "ATQA": "مصر الوطنية للصلب (عتاقة)",
    "PHAR": "إيبيكو للأدوية",
    "POUL": "القاهرة للدواجن",
    "DSCW": "دايس للملابس الجاهزة",
    "KABO": "كابو للملابس والمنسوجات",
    "LCSW": "ليسيكو مصر",
    "CSAG": "القناة للتوكيلات الملاحية",
    "ETRS": "إيجيترانس",
    "MPRC": "مدينة الإنتاج الإعلامي",
    "CNFN": "كونتكت المالية القابضة",
    "ISMQ": "الحديد والصلب للمناجم والمحاجر",
    "MPCI": "ممفيس للأدوية",
    "NIPH": "النيل للأدوية",
    "MCRO": "ماكرو جروب للمستحضرات",
    "OIH": "أوراسكوم للاستثمار القابضة",
    "ELEC": "الكابلات الكهربائية المصرية",
    "ASCM": "أسيك للتعدين (أسكوم)",
    "ICFC": "الدولية للأسمدة والكيماويات",
    "GDWA": "جدوى للتنمية الصناعية",
    "BONY": "بنيان للتنمية والتجارة",
    "GOUR": "جورميه إيجيبت",
    "ACTF": "أكت فاينانشال",
    "ZMID": "زهراء المعادي للاستثمار",
    "ELSH": "الشمس للإسكان",
    "AMER": "عامر جروب",
    "PRDC": "بايونيرز بروبرتيز",
}

# FX / Revenue exposure classification:
#   "usd_exporter" -> Heavy USD revenue / natural hedge (fertilizers, petrochemicals, metals, shipping, textiles, cables)
#   "commodity"    -> Commodity-linked / partial USD pricing power
#   "mixed"        -> Mixed EGP + USD / regional ops
#   "domestic"     -> Primarily EGP domestic demand
FX_EXPOSURE = {
    "ABUK": "usd_exporter", "MFPC": "usd_exporter", "EGAL": "usd_exporter",
    "ALCN": "usd_exporter", "SKPC": "usd_exporter", "ORWE": "usd_exporter",
    "DSCW": "usd_exporter", "LCSW": "usd_exporter", "CSAG": "usd_exporter",
    "SWDY": "usd_exporter", "ORAS": "usd_exporter", "KABO": "usd_exporter",
    "VLMR": "usd_exporter", "ASCM": "usd_exporter", "EGCH": "commodity",
    "AMOC": "commodity", "ISMQ": "commodity", "ATQA": "commodity",
    "MCQE": "commodity", "ARCC": "commodity", "MBSC": "commodity",
    "SCEM": "commodity", "SVCE": "commodity", "ICFC": "commodity",
    "ELEC": "commodity",
    "COMI": "mixed", "ETEL": "mixed", "HRHO": "mixed", "ORHD": "mixed",
    "EXPA": "mixed", "VLMRA": "mixed", "ETRS": "mixed", "MPRC": "mixed",
    "EGTS": "mixed", "SDTI": "mixed", "SDTI": "mixed", "TAQA": "mixed",
    "CIEB": "mixed", "ADIB": "mixed", "EMFD": "mixed", "PHAR": "mixed",
    "OIH": "mixed", "CCAP": "mixed",
}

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
]


def safe_round(val, digits=4):
    if val is None or isinstance(val, bool):
        return None
    try:
        f = float(val)
        if f != f:  # NaN check
            return None
        return round(f, digits)
    except (TypeError, ValueError):
        return None


def fetch_scanner(tickers):
    tv_symbols = [f"EGX:{t}" for t in tickers]
    payload = {
        "symbols": {"tickers": tv_symbols, "query": {"types": []}},
        "columns": COLUMNS,
    }
    req = urllib.request.Request(
        SCANNER_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def build_snapshot():
    all_tickers = sorted(set(EGX30_WEIGHTS.keys()) | EGX70_TICKERS)
    query_tickers = ["EGX30"] + all_tickers
    raw = fetch_scanner(query_tickers)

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
            # Market regime classification (max 6 pts; SMA200 weighs 2 pts)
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
            "close": close,
            "open": safe_round(d.get("open"), 3),
            "high": safe_round(d.get("high"), 3),
            "low": safe_round(d.get("low"), 3),
            "change": safe_round(d.get("change"), 2),
            "volume": safe_round(d.get("volume"), 0),
            "valueTraded": safe_round(d.get("Value.Traded"), 0),
            "avgVol30": safe_round(avg_vol_30, 0),
            "avgVal30": avg_val_30,
            "relVol": safe_round(d.get("relative_volume_10d_calc"), 2),
            "marketCap": safe_round(d.get("market_cap_basic"), 0),
            # Fundamentals
            "pe": safe_round(d.get("price_earnings_ttm"), 2),
            "pb": safe_round(d.get("price_book_fq"), 2),
            "ps": safe_round(d.get("price_sales_current"), 2),
            "roe": safe_round(d.get("return_on_equity_fq"), 2),
            "roa": safe_round(d.get("return_on_assets_fq"), 2),
            "de": safe_round(d.get("debt_to_equity_fq"), 2),
            "currentRatio": safe_round(d.get("current_ratio_fq"), 2),
            "netMargin": safe_round(d.get("net_margin_ttm"), 2),
            "grossMargin": safe_round(d.get("gross_margin_ttm"), 2),
            "divYield": safe_round(d.get("dividends_yield_current"), 2),
            "eps": safe_round(d.get("earnings_per_share_basic_ttm"), 3),
            "netIncomeGrowth": safe_round(d.get("net_income_yoy_growth_ttm"), 2),
            "revGrowth": safe_round(d.get("total_revenue_yoy_growth_ttm"), 2),
            "epsGrowth": safe_round(d.get("earnings_per_share_diluted_yoy_growth_ttm"), 2),
            "fcf": safe_round(d.get("free_cash_flow_ttm"), 0),
            # Performance & 52W range
            "high52": safe_round(d.get("price_52_week_high"), 3),
            "low52": safe_round(d.get("price_52_week_low"), 3),
            "perfW": safe_round(d.get("Perf.W"), 2),
            "perf1M": safe_round(d.get("Perf.1M"), 2),
            "perf3M": safe_round(d.get("Perf.3M"), 2),
            "perf6M": safe_round(d.get("Perf.6M"), 2),
            "perfYTD": safe_round(d.get("Perf.YTD"), 2),
            "perfY": safe_round(d.get("Perf.Y"), 2),
            # Technicals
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
        stocks.append(stock)

    missing = sorted(set(all_tickers) - found_symbols)
    now_utc = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    return {
        "generatedAt": now_utc,
        "source": "TradingView Egypt Scanner (EGX)",
        "constituentSource": "egx.com.eg (EGX30 / EGX70 EWI / EGX33 Shariah, Dec 2026)",
        "count": len(stocks),
        "missingTickers": missing,
        "benchmark": benchmark,
        "stocks": stocks,
    }


def write_csv(snapshot, path):
    fields = [
        "ticker", "nameAr", "nameEn", "currency", "indices", "shariah", "fxExposure",
        "sector", "industry", "close", "change", "avgVal30", "marketCap",
        "pe", "pb", "roe", "de", "netMargin", "divYield", "netIncomeGrowth", "revGrowth",
        "rsi", "macd", "macdSignal", "sma20", "sma50", "sma200", "atr", "adx",
        "pivotS1", "pivotP", "pivotR1", "pivotR2", "high52", "low52",
        "perfW", "perf1M", "perf3M", "perfYTD", "tvRecAll",
    ]
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for s in snapshot["stocks"]:
            row = {k: s.get(k) for k in fields}
            row["indices"] = "|".join(s.get("indices", []))
            w.writerow(row)


def embed_into_html(snapshot, html_path):
    with open(html_path, "r", encoding="utf-8") as f:
        html = f.read()
    pattern = r"(<script id=\"egx-snapshot-data\" type=\"application/json\">)(.*?)(</script>)"
    data_json = json.dumps(snapshot, ensure_ascii=False, separators=(",", ":"))
    new_html, count = re.subn(pattern, lambda m: m.group(1) + data_json + m.group(3), html, flags=re.S)
    if count == 0:
        raise RuntimeError(f"Could not find <script id=\"egx-snapshot-data\"> in {html_path}")
    with open(html_path, "w", encoding="utf-8") as f:
        f.write(new_html)
    print(f"Embedded snapshot ({snapshot['count']} stocks) into {html_path}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", default=os.path.dirname(os.path.abspath(__file__)))
    parser.add_argument("--embed", help="Optional HTML dashboard path to update embedded snapshot")
    parser.add_argument("--data-dir", help="If set, archives previous latest.json -> previous.json and saves latest.json & latest.csv")
    args = parser.parse_args()

    snapshot = build_snapshot()
    os.makedirs(args.out_dir, exist_ok=True)
    json_path = os.path.join(args.out_dir, "egx_snapshot.json")
    csv_path = os.path.join(args.out_dir, "egx_snapshot.csv")

    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(snapshot, f, ensure_ascii=False, indent=2)
    write_csv(snapshot, csv_path)

    if args.data_dir:
        import shutil
        os.makedirs(args.data_dir, exist_ok=True)
        latest_json = os.path.join(args.data_dir, "latest.json")
        prev_json = os.path.join(args.data_dir, "previous.json")
        latest_csv = os.path.join(args.data_dir, "latest.csv")
        if os.path.exists(latest_json):
            try:
                old_date = (json.load(open(latest_json, encoding="utf-8")).get("generatedAt") or "")[:10]
                new_date = (snapshot.get("generatedAt") or "")[:10]
                # Archive only when the trading date actually advances so same-day re-runs keep yesterday's diff!
                if old_date != new_date or not os.path.exists(prev_json):
                    shutil.copyfile(latest_json, prev_json)
            except Exception:
                shutil.copyfile(latest_json, prev_json)
        shutil.copyfile(json_path, latest_json)
        shutil.copyfile(csv_path, latest_csv)
        print(f"Synced data dir -> {latest_json} (previous archived if new date)")

    print(f"Saved {snapshot['count']} stocks -> {json_path} & {csv_path}")
    if snapshot["benchmark"]:
        b = snapshot["benchmark"]
        print(f"EGX30: {b['close']} ({b['change']}%) | Regime: {b['regime']} (score {b['regimeScore']}/6)")
    if snapshot["missingTickers"]:
        print(f"Missing ({len(snapshot['missingTickers'])}): {', '.join(snapshot['missingTickers'])}")

    if args.embed:
        embed_into_html(snapshot, args.embed)


if __name__ == "__main__":
    main()
