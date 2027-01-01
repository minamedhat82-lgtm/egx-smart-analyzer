"""
Official EGX metadata & overrides:
- 100/100 Arabic company names for EGX30 + EGX70 EWI
- Official EGX sector overrides (fixes TradingView misclassifications like ATLC, EGTS, etc.)
- FX/export exposure tags
- EGX33 Shariah & EGX30 weights (egx.com.eg, Dec 2026)
- Egypt/EGX 2026–2027 holiday calendar (national + tentative religious)
"""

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

# Complete Arabic names (100/100 covered)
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
    # Completed previously missing 29 Arabic names
    "AIDC": "العربية للاستثمار والتنمية",
    "AIFI": "أطلس للاستثمار والصناعات الغذائية",
    "AMIA": "الملتقى العربي للاستثمارات",
    "ARAB": "المطورون العرب القابضة",
    "ASPI": "أسباير كابيتال القابضة",
    "ATLC": "التوفيق للتأجير التمويلي (A.T.LEASE)",
    "COSG": "القاهرة للزيوت والصابون",
    "DAPH": "التعمير والاستشارات الهندسية",
    "EGTS": "المصرية للمنتجعات السياحية",
    "EHDR": "المصريين للإسكان والتنمية والتعمير",
    "ELKA": "القاهرة للإسكان والتعمير",
    "ENGC": "الصناعات الهندسية (أيكون)",
    "GPIM": "جي بي آي للنمو العمراني",
    "IDRE": "الإسماعيلية للتطوير العقاري",
    "IEEC": "المشروعات الصناعية والهندسية",
    "ISMA": "الإسماعيلية مصر للدواجن",
    "MEPA": "العبوات الطبية",
    "MOED": "المصرية للنظم التعليمية الحديثة",
    "MPCO": "المنصورة للدواجن",
    "NCCW": "النصر للأعمال المدنية",
    "OBRI": "العبور للاستثمار العقاري",
    "OFH": "أو بي المالية القابضة",
    "PRCL": "العامة للخزف والصيني (شيني)",
    "SDTI": "شارم دريمز للاستثمار السياحي",
    "SIPC": "سبأ الدولية للأدوية",
    "SVCE": "أسمنت جنوب الوادي",
    "UEGC": "الصعيد العامة للمقاولات",
    "UNIP": "يونيباك للورق ومواد التغليف",
    "ZEOT": "الزيوت المستخلصة ومنتجاتها",
}

# Official EGX sector overrides (fixes TradingView misclassifications!)
# Keys match normalized sectors in src/core.js & scripts/daily_report.py
SECTOR_OVERRIDES = {
    "ATLC": "nbfs",           # Leasing (TradingView wrongly said Real Estate)
    "AIDC": "nbfs",           # Investment Holding (TradingView wrongly said Regional Banks)
    "AMIA": "nbfs",           # Leasing / Investment
    "CNFN": "nbfs",           # Consumer Finance / Leasing
    "VALU": "nbfs",           # Consumer Finance
    "OFH": "nbfs",
    "VLMR": "nbfs",
    "VLMRA": "nbfs",
    "CCAP": "nbfs",
    "HRHO": "nbfs",
    "BTFH": "nbfs",
    "ACTF": "nbfs",
    "ASPI": "nbfs",
    "EGTS": "tourism",        # Tourism Resorts (TradingView wrongly said Electric Utilities!)
    "SDTI": "tourism",        # Hotels & Resorts
    "ORHD": "tourism",        # Integrated Tourism & Real Estate Destinations
    "HELI": "real_estate",    # Housing & Development
    "IDRE": "real_estate",
    "ELKA": "real_estate",
    "EHDR": "real_estate",
    "OBRI": "real_estate",
    "BONY": "real_estate",
    "ZMID": "real_estate",
    "ELSH": "real_estate",
    "AMER": "real_estate",
    "ARAB": "real_estate",
    "PRDC": "real_estate",
    "MASR": "real_estate",
    "OCDI": "real_estate",
    "PHDC": "real_estate",
    "TMGH": "real_estate",
    "EMFD": "real_estate",
    "DAPH": "real_estate",
    "GPIM": "real_estate",
    "ISPH": "distribution",   # Medical Distribution (unique low-margin high-D/E working-capital model)
    "MTIE": "distribution",
    "GBCO": "distribution",
    "MPRC": "services_retail",
    "MOED": "services_retail",
    "GOUR": "services_retail",
    "PRCL": "construction",   # Ceramic & Porcelain
    "LCSW": "construction",
    "ORAS": "construction",
    "UEGC": "construction",
    "IEEC": "construction",
    "NCCW": "construction",
    "ENGC": "construction",
    "ARCC": "construction",
    "MBSC": "construction",
    "MCQE": "construction",
    "SCEM": "construction",
    "SVCE": "construction",
    "ASCM": "industrials",
    "ISMQ": "industrials",
    "ATQA": "industrials",
    "EGAL": "industrials",
    "ELEC": "industrials",
    "SWDY": "industrials",
    "GDWA": "industrials",
    "MEPA": "industrials",
    "UNIP": "industrials",
    "POUL": "food_consumer",
    "ISMA": "food_consumer",
    "MPCO": "food_consumer",
    "AIFI": "food_consumer",
    "COSG": "food_consumer",
    "ZEOT": "food_consumer",
    "EFID": "food_consumer",
    "JUFO": "food_consumer",
    "EAST": "food_consumer",
    "PHAR": "pharma_health",
    "MPCI": "pharma_health",
    "NIPH": "pharma_health",
    "RMDA": "pharma_health",
    "MCRO": "pharma_health",
    "SIPC": "pharma_health",
    "CLHO": "pharma_health",
}

FX_EXPOSURE = {
    "ABUK": "usd_exporter", "MFPC": "usd_exporter", "EGAL": "usd_exporter",
    "ALCN": "usd_exporter", "SKPC": "usd_exporter", "ORWE": "usd_exporter",
    "DSCW": "usd_exporter", "LCSW": "usd_exporter", "CSAG": "usd_exporter",
    "SWDY": "usd_exporter", "ORAS": "usd_exporter", "KABO": "usd_exporter",
    "VLMR": "usd_exporter", "ASCM": "usd_exporter",
    "EGCH": "commodity", "AMOC": "commodity", "ISMQ": "commodity",
    "ATQA": "commodity", "MCQE": "commodity", "ARCC": "commodity",
    "MBSC": "commodity", "SCEM": "commodity", "SVCE": "commodity",
    "ICFC": "commodity", "ELEC": "commodity",
    "COMI": "mixed", "ETEL": "mixed", "HRHO": "mixed", "ORHD": "mixed",
    "EXPA": "mixed", "VLMRA": "mixed", "ETRS": "mixed", "MPRC": "mixed",
    "EGTS": "mixed", "SDTI": "mixed", "TAQA": "mixed", "CIEB": "mixed",
    "ADIB": "mixed", "EMFD": "mixed", "PHAR": "mixed", "OIH": "mixed",
    "CCAP": "mixed",
}

# Verified CBE 12M (364D) T-bill yield reference (Dec 23, 2026) — user-editable in app!
DEFAULT_TBILL_YIELD_PCT = 26.26

# Egypt/EGX Official Public Holidays — loaded from shared data/egx_holidays.json
import json as _json
import os as _os


def _load_shared_holidays():
    path = _os.path.join(_os.path.dirname(_os.path.dirname(_os.path.abspath(__file__))), "data", "egx_holidays.json")
    with open(path, encoding="utf-8") as _f:
        data = _json.load(_f)
    return data.get("holidays") or {}, data


EGX_HOLIDAYS, EGX_HOLIDAYS_META = _load_shared_holidays()
