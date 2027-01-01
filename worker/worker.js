/**
 * EGX Phoenix — Private Cloudflare Worker (Option A: $0/month Free Tier)
 * Keeps your portfolio positions & custom alerts strictly inside YOUR private Cloudflare KV
 * (NEVER uploaded to GitHub).
 *
 * Fixes implemented:
 * - DST-aware Africa/Cairo scheduling (covers summer UTC+3 and winter UTC+2 automatically)
 * - 5-minute polling during EGX trading hours (fits well within Cloudflare Free Tier)
 * - Shared EGX holiday calendar fetched from data/egx_holidays.json + expiry warning
 * - TradingView failure / missing / stale-quote detection with anti-spam throttle + recovery alert
 * - Safe intraday high/low touch detection (uses daily H/L only for positions/alerts created before
 *   today's open, 5m H/L after 20 min for same-day entries, and close-only before that to avoid
 *   false triggers from pre-buy moves on TradingView's ~15m delayed feed)
 * - Breakout calculation includes ALL N completed sessions strictly before today (never drops last session)
 */

const DEFAULT_DATA_BASE = "https://minamedhat82-lgtm.github.io/egx-smart-analyzer";
const TV_SCAN_URL = "https://scanner.tradingview.com/egypt/scan";
const TV_DELAY_MS = 15 * 60 * 1000; // TradingView EGX feed is delayed_streaming_900 (~15 min)
const SOURCE_WARN_THROTTLE_MS = 60 * 60 * 1000; // At most 1 degradation warning per 60 min
const STALE_WINDOW_MS = 45 * 60 * 1000; // 45 min unchanged during active session => stale
const CALENDAR_WARN_THROTTLE_MS = 7 * 24 * 60 * 60 * 1000; // Once per week
const HOLIDAY_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

function corsHeaders(env, origin) {
  const allowed = (env.ALLOWED_ORIGIN || "").trim();
  const useOrigin = allowed ? (origin === allowed ? origin : allowed) : "*";
  return {
    "Access-Control-Allow-Origin": useOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Vary": "Origin",
  };
}

function timingSafeEqual(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  return diff === 0;
}

function isAuthorized(req, env) {
  if (!env.AUTH_TOKEN) return false;
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return false;
  return timingSafeEqual(auth.slice(7).trim(), env.AUTH_TOKEN);
}

function jsonResp(obj, status, env, origin) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders(env, origin) },
  });
}

// DST-accurate Africa/Cairo clock
export function getCairoClock(nowDate = new Date()) {
  const d = nowDate instanceof Date ? nowDate : new Date(nowDate);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short",
  }).formatToParts(d);
  const m = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = Number(m.hour) % 24;
  const minute = Number(m.minute);
  return {
    date: `${m.year}-${m.month}-${m.day}`,
    time: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    hour,
    minute,
    minutesOfDay: hour * 60 + minute,
    weekday: m.weekday,
    nowMs: d.getTime(),
  };
}

// Convert a Cairo local date + HH:MM into exact UTC epoch ms (works for both UTC+2 winter & UTC+3 summer)
export function cairoLocalToUtcMs(dateIso, hour, minute) {
  const [y, mo, da] = dateIso.split("-").map(Number);
  // Probe UTC+2 and UTC+3 (Egypt's only offsets) and pick the exact match
  for (const offsetHours of [2, 3]) {
    const cand = Date.UTC(y, mo - 1, da, hour - offsetHours, minute, 0, 0);
    const ck = getCairoClock(new Date(cand));
    if (ck.date === dateIso && ck.hour === hour && ck.minute === minute) return cand;
  }
  return Date.UTC(y, mo - 1, da, hour - 2, minute, 0, 0);
}

export function isEgxWorkday(weekday) {
  return ["Sun", "Mon", "Tue", "Wed", "Thu"].includes(weekday);
}

export function isMorningWindow(clock) {
  return isEgxWorkday(clock.weekday) && clock.minutesOfDay >= 565 && clock.minutesOfDay <= 590; // 09:25 - 09:50 Cairo
}

export function isSessionWindow(clock) {
  return isEgxWorkday(clock.weekday) && clock.minutesOfDay >= 600 && clock.minutesOfDay <= 885; // 10:00 - 14:45 Cairo
}

export function evaluateHolidayCalendar(cal, dateIso) {
  if (!cal || typeof cal !== "object" || !cal.holidays || typeof cal.holidays !== "object") {
    return { loaded: false, isHoliday: false, isTentativeHoliday: false, holidayName: null, validThrough: null, daysRemaining: null, expiringSoon: true, expired: true };
  }
  const holidayName = cal.holidays[dateIso] || null;
  const isTentativeHoliday = Boolean(holidayName && String(holidayName).includes("إجازة محتملة"));
  const isHoliday = Boolean(holidayName) && !isTentativeHoliday;
  const dates = Object.keys(cal.holidays).sort();
  const validThrough = String(cal.validThrough || (dates.length ? dates[dates.length - 1] : ""));
  const warnDays = Number(cal.warnDaysBeforeExpiry || 45);
  const daysRemaining = validThrough
    ? Math.round((Date.parse(`${validThrough}T00:00:00Z`) - Date.parse(`${dateIso}T00:00:00Z`)) / 86400000)
    : null;
  return {
    loaded: true,
    isHoliday,
    isTentativeHoliday,
    holidayName,
    validThrough: validThrough || null,
    daysRemaining,
    warnDaysBeforeExpiry: warnDays,
    expired: daysRemaining !== null && daysRemaining < 0,
    expiringSoon: daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= warnDays,
  };
}

// Fix #5: Include ALL N completed sessions strictly prior to todayCairo (never drops yesterday's bar!)
export function computeCompletedBreakoutHigh(bars, lookback, todayCairo) {
  const n = Math.max(5, Math.min(120, Math.round(Number(lookback) || 20)));
  const clean = (Array.isArray(bars) ? bars : [])
    .filter((b) => Array.isArray(b) && typeof b[0] === "string" && Number(b[2]) > 0)
    .sort((a, b) => a[0].localeCompare(b[0]));
  const completed = todayCairo ? clean.filter((b) => b[0] < todayCairo) : clean;
  if (completed.length < n) {
    return { available: false, high: null, sessionsUsed: completed.length, required: n, lastCompletedDate: completed.length ? completed[completed.length - 1][0] : null };
  }
  const win = completed.slice(-n);
  const high = Math.max(...win.map((b) => Number(b[2])));
  return { available: true, high, sessionsUsed: win.length, required: n, lastCompletedDate: win[win.length - 1][0] };
}

// Fix #4: Safe intraday high/low window selection preventing false triggers from pre-buy moves
export function computeEffectiveRange(quote, sinceIso, clock) {
  const close = Number(quote?.close || 0);
  if (!(close > 0)) return { close: null, low: null, high: null, mode: "unavailable" };

  const sessionOpenMs = cairoLocalToUtcMs(clock.date, 10, 0);
  let sinceMs = NaN;
  if (sinceIso) {
    const s = String(sinceIso).trim();
    sinceMs = /^\d{4}-\d{2}-\d{2}$/.test(s)
      ? cairoLocalToUtcMs(s, 0, 0)
      : Date.parse(s);
  }

  const posNums = (arr) => arr.map(Number).filter((v) => Number.isFinite(v) && v > 0);

  // Case A: Position/alert existed BEFORE today's EGX session open -> full session high/low is 100% post-entry
  if (!Number.isFinite(sinceMs) || sinceMs < sessionOpenMs) {
    const lows = posNums([close, quote.low5, quote.low15, quote.low]);
    const highs = posNums([close, quote.high5, quote.high15, quote.high]);
    return { close, low: Math.min(...lows), high: Math.max(...highs), mode: "session_hl" };
  }

  // Case B: Bought / edited / created DURING today's session -> NEVER use daily H/L (could pre-date buy!)
  const elapsedMs = clock.nowMs - sinceMs;
  if (elapsedMs >= TV_DELAY_MS + 15 * 60 * 1000) {
    const lows = posNums([close, quote.low5, quote.low15]);
    const highs = posNums([close, quote.high5, quote.high15]);
    return { close, low: Math.min(...lows), high: Math.max(...highs), mode: "bar15_hl" };
  }
  if (elapsedMs >= TV_DELAY_MS + 5 * 60 * 1000) {
    const lows = posNums([close, quote.low5]);
    const highs = posNums([close, quote.high5]);
    return { close, low: Math.min(...lows), high: Math.max(...highs), mode: "bar5_hl" };
  }
  return { close, low: close, high: close, mode: "close_only_recent_entry" };
}

async function sendTelegram(env, text, fetchFn = fetch) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return { ok: false, error: "telegram_not_configured" };
  const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
  const res = await fetchFn(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }),
  });
  return { ok: res.ok, status: res.status };
}

export async function fetchTvQuotes(tickers, fetchFn = fetch) {
  const unique = [...new Set((tickers || []).map((t) => String(t || "").toUpperCase()).filter(Boolean))];
  if (!unique.length) return { ok: true, status: 200, error: null, quotes: {}, missingTickers: [] };
  const syms = unique.map((t) => `EGX:${t}`);
  try {
    const res = await fetchFn(TV_SCAN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symbols: { tickers: syms, query: { types: [] } },
        columns: ["close", "open", "high", "low", "high|5", "low|5", "high|15", "low|15", "volume", "average_volume_30d_calc", "relative_volume_10d_calc", "update_mode"],
      }),
    });
    if (!res.ok) return { ok: false, status: res.status, error: `HTTP ${res.status}`, quotes: {}, missingTickers: unique };
    const body = await res.json();
    const quotes = {};
    for (const row of body.data || []) {
      const tk = String(row.s || "").replace(/^EGX:/i, "").toUpperCase();
      const d = row.d || [];
      if (Number(d[0]) > 0) {
        quotes[tk] = {
          close: Number(d[0]),
          open: Number(d[1]) || null,
          high: Number(d[2]) || null,
          low: Number(d[3]) || null,
          high5: Number(d[4]) || null,
          low5: Number(d[5]) || null,
          high15: Number(d[6]) || null,
          low15: Number(d[7]) || null,
          volume: Number(d[8]) || 0,
          avgVol30: Number(d[9]) || null,
          relVol: d[10] !== null && d[10] !== undefined ? Number(d[10]) : null,
          updateMode: d[11] || null,
        };
      }
    }
    const missingTickers = unique.filter((t) => !quotes[t]);
    const ok = Object.keys(quotes).length > 0;
    return { ok, status: res.status, error: ok ? null : "empty_quotes", quotes, missingTickers };
  } catch (err) {
    return { ok: false, status: 0, error: String(err?.message || err || "network_error"), quotes: {}, missingTickers: unique };
  }
}

async function fetchPublicJson(env, rel, fetchFn = fetch) {
  const base = (env.DATA_BASE_URL || DEFAULT_DATA_BASE).replace(/\/+$/, "");
  try {
    const res = await fetchFn(`${base}/${rel}?t=${Date.now()}`);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

async function loadHolidayCalendar(env, clock, fetchFn = fetch) {
  const cached = await env.EGX_KV.get("holidays_cache", { type: "json" });
  if (cached && cached.cal && cached.fetchedAt && (clock.nowMs - Number(cached.fetchedAt) < HOLIDAY_CACHE_TTL_MS)) {
    return cached.cal;
  }
  const fresh = await fetchPublicJson(env, "data/egx_holidays.json", fetchFn);
  if (fresh && fresh.holidays) {
    await env.EGX_KV.put("holidays_cache", JSON.stringify({ fetchedAt: clock.nowMs, cal: fresh }), { expirationTtl: 86400 * 7 });
    return fresh;
  }
  return cached?.cal || null;
}

async function maybeWarnCalendarExpiry(env, holStatus, clock, fetchFn = fetch) {
  if (!holStatus.expiringSoon && !holStatus.expired && holStatus.loaded) return false;
  const lastWarn = Number((await env.EGX_KV.get("holiday_expiry_warn_at")) || 0);
  if (lastWarn && (clock.nowMs - lastWarn < CALENDAR_WARN_THROTTLE_MS)) return false;

  const msg = !holStatus.loaded
    ? `⚠️ تعذر تحميل قائمة إجازات البورصة المشتركة (data/egx_holidays.json). قد تُرسل تنبيهات في أيام الإجازات حتى يعود الملف.`
    : holStatus.expired
      ? `🚨 انتهت صلاحية قائمة إجازات البورصة (آخر تاريخ: ${holStatus.validThrough}). حدّث ملف data/egx_holidays.json لإجازات السنة الجديدة.`
      : `📅 تنبيه: قائمة إجازات البورصة تنتهي خلال ${holStatus.daysRemaining} يوماً (${holStatus.validThrough}). يُرجى تحديث data/egx_holidays.json قريباً.`;
  const tg = await sendTelegram(env, msg, fetchFn);
  if (tg.ok) await env.EGX_KV.put("holiday_expiry_warn_at", String(clock.nowMs), { expirationTtl: 86400 * 14 });
  return tg.ok;
}

async function updateSourceHealth(env, issueReason, clock, force, fetchFn = fetch) {
  const prev = (await env.EGX_KV.get("source_health", { type: "json" })) || {
    status: "ok", consecutiveIssues: 0, alerted: false, lastAlertMs: 0, degradedSince: null, lastReason: null,
  };

  if (issueReason) {
    const next = {
      status: "degraded",
      consecutiveIssues: Number(prev.consecutiveIssues || 0) + 1,
      alerted: Boolean(prev.alerted),
      lastAlertMs: Number(prev.lastAlertMs || 0),
      degradedSince: prev.degradedSince || `${clock.date} ${clock.time}`,
      lastReason: issueReason,
    };
    const shouldWarn = (next.consecutiveIssues >= 2 || force) && (!next.alerted || (clock.nowMs - next.lastAlertMs >= SOURCE_WARN_THROTTLE_MS));
    let warned = false;
    if (shouldWarn) {
      const msg = [
        `⚠️ تحذير فحص الأسعار (${clock.date} ${clock.time} القاهرة)`,
        `السبب: ${issueReason}`,
        `لن نكرر هذا التحذير لأكثر من مرة كل ساعة، وسنرسل لك رسالة تلقائياً فور عودة المصدر للعمل.`,
      ].join("\n");
      const tg = await sendTelegram(env, msg, fetchFn);
      if (tg.ok) {
        next.alerted = true;
        next.lastAlertMs = clock.nowMs;
        warned = true;
      }
    }
    await env.EGX_KV.put("source_health", JSON.stringify(next), { expirationTtl: 86400 * 7 });
    return { status: "degraded", warned, consecutiveIssues: next.consecutiveIssues };
  }

  // Healthy run: if previously degraded & warned, send ONE recovery message!
  if (prev.status === "degraded") {
    let recoveredMsg = false;
    if (prev.alerted) {
      const msg = `✅ عاد مصدر أسعار TradingView للعمل بشكل طبيعي (${clock.date} ${clock.time} القاهرة — كانت المشكلة منذ ${prev.degradedSince || "سابقاً"}).`;
      const tg = await sendTelegram(env, msg, fetchFn);
      recoveredMsg = tg.ok;
    }
    await env.EGX_KV.put("source_health", JSON.stringify({
      status: "ok", consecutiveIssues: 0, alerted: false, lastAlertMs: 0, degradedSince: null, lastReason: null,
    }), { expirationTtl: 86400 * 7 });
    return { status: "ok", recoveredMsg };
  }
  return { status: "ok", recoveredMsg: false };
}

export async function runMorningSummary(env, force = false, opts = {}) {
  const fetchFn = opts.fetchFn || fetch;
  const clock = getCairoClock(opts.now || new Date());
  const rules = await env.EGX_KV.get("user_rules", { type: "json" });
  const realPositions = (rules && Array.isArray(rules.positions) ? rules.positions : []).filter((p) => p && p.mode !== "paper");
  if (!realPositions.length) {
    return { sent: false, reason: "no_positions" };
  }
  if (!force && !isEgxWorkday(clock.weekday)) return { sent: false, reason: "weekend" };
  if (!force && !isMorningWindow(clock)) return { sent: false, reason: "outside_morning_window", cairoTime: clock.time };

  const cal = await loadHolidayCalendar(env, clock, fetchFn);
  const hol = evaluateHolidayCalendar(cal, clock.date);
  await maybeWarnCalendarExpiry(env, hol, clock, fetchFn);
  if (!force && hol.isHoliday) {
    return { sent: false, reason: "holiday", holidayName: hol.holidayName };
  }

  const sentKey = `morning_sent_${clock.date}`;
  if (!force && (await env.EGX_KV.get(sentKey))) return { sent: false, reason: "already_sent" };

  const [latest, news] = await Promise.all([
    fetchPublicJson(env, "data/latest.json", fetchFn),
    fetchPublicJson(env, "data/news.json", fetchFn),
  ]);
  const sMap = Object.fromEntries(((latest && latest.stocks) || []).map((s) => [s.ticker, s]));
  const newsItems = (news && news.items) || [];
  const tMs = Date.parse(`${clock.date}T00:00:00Z`);

  const lines = [
    `🌅 ملخص صباحي لصفقاتك (${clock.date})`,
    `🕒 آخر سعر مسجّل: ${(latest && latest.generatedAt) || "غير متاح"} (أسعار متأخرة/إغلاق — وليست بثاً لحظياً)`,
    "",
  ];

  const prox = realPositions.map((p) => {
    const s = sMap[p.ticker] || {};
    const px = Number(s.close || p.avgEntry || 0);
    const sl = Number(p.sl || 0) > 0 ? Number(p.sl) : null;
    const dist = sl && px > 0 ? ((px - sl) / px) * 100 : null;
    return { ...p, px, sl, dist, s };
  }).sort((a, b) => (a.dist ?? 999) - (b.dist ?? 999));

  lines.push("🛡️ صفقاتك (مرتبة بالأقرب للوقف):");
  for (const p of prox) {
    const st = p.sl === null ? "⚠️ بلا وقف" : p.px <= p.sl ? "🛑 كسر الوقف!" : `يبعد ${p.dist.toFixed(1)}%`;
    lines.push(`• ${p.ticker} (${p.remainShares || "?"} سهم): ${p.px.toFixed(2)} | SL: ${p.sl ? p.sl.toFixed(2) : "غير محدد"} — ${st}`);
  }

  const evLines = [];
  for (const p of prox) {
    if (p.s.corpActionFlag) evLines.push(`🚨 إجراء رأسمالي/قفزة سعرية على ${p.ticker}`);
    if (p.s.earningsNextDate && /^\d{4}-\d{2}-\d{2}$/.test(p.s.earningsNextDate)) {
      const diff = Math.round((Date.parse(`${p.s.earningsNextDate}T00:00:00Z`) - tMs) / 86400000);
      if (diff >= -1 && diff <= 30) evLines.push(`📅 نتائج تقديرية لـ ${p.ticker}: ${p.s.earningsNextDate} (بعد ${diff} يوم)`);
    }
    if (p.s.divYield && Number(p.s.divYield) >= 5) {
      evLines.push(`💰 ${p.ticker} توزيعات ${Number(p.s.divYield).toFixed(1)}% (تاريخ الاستحقاق غير متاح بالمصدر)`);
    }
  }
  if (evLines.length) lines.push("", "📅 أحداث وتحذيرات قادمة (30 يوماً):", ...evLines.slice(0, 8));

  const matchedNews = [];
  for (const p of prox) {
    for (const n of newsItems) {
      const tks = Array.isArray(n.tickers) ? n.tickers.map((x) => String(x).toUpperCase()) : [];
      if (tks.includes(p.ticker) || new RegExp(`\\b${p.ticker}\\b`, "i").test(String(n.title || ""))) {
        matchedNews.push(`• [${p.ticker}] ${n.title}`);
        if (matchedNews.length >= 4) break;
      }
    }
    if (matchedNews.length >= 4) break;
  }
  if (matchedNews.length) lines.push("", "📰 أخبار وإفصاحات مرتبطة بصفقاتك:", ...matchedNews);

  const tg = await sendTelegram(env, lines.join("\n"), fetchFn);
  if (tg.ok) await env.EGX_KV.put(sentKey, "1", { expirationTtl: 86400 * 3 });
  return { sent: tg.ok, telegram: tg, linesCount: lines.length, cairoTime: clock.time };
}

export async function runAlertsCheck(env, force = false, opts = {}) {
  const fetchFn = opts.fetchFn || fetch;
  const clock = getCairoClock(opts.now || new Date());
  const rules = await env.EGX_KV.get("user_rules", { type: "json" });
  if (!rules) return { checked: 0, sent: 0, reason: "no_rules" };
  if (!force && !isEgxWorkday(clock.weekday)) return { checked: 0, sent: 0, reason: "weekend" };
  if (!force && !isSessionWindow(clock)) return { checked: 0, sent: 0, reason: "outside_session_window", cairoTime: clock.time };

  const cal = await loadHolidayCalendar(env, clock, fetchFn);
  const hol = evaluateHolidayCalendar(cal, clock.date);
  await maybeWarnCalendarExpiry(env, hol, clock, fetchFn);
  if (!force && hol.isHoliday) {
    return { checked: 0, sent: 0, reason: "holiday", holidayName: hol.holidayName };
  }

  const alerts = Array.isArray(rules.alerts) ? rules.alerts : [];
  const positions = (Array.isArray(rules.positions) ? rules.positions : []).filter((p) => p && p.mode !== "paper");
  const tickers = [...new Set([...alerts.map((a) => a.ticker), ...positions.map((p) => p.ticker)].filter(Boolean))];
  if (!tickers.length) return { checked: 0, sent: 0, reason: "empty" };

  const tv = await fetchTvQuotes(tickers, fetchFn);
  if (!tv.ok) {
    const h = await updateSourceHealth(env, `فشل جلب الأسعار من TradingView (${tv.error})`, clock, force, fetchFn);
    return { checked: 0, sent: 0, reason: "source_failed", error: tv.error, health: h };
  }

  // Detect stale quotes during active session (10:45 - 14:15 Cairo): identical sig for >= 45m or zero volume on all tickers
  const sig = tickers.sort().map((tk) => {
    const q = tv.quotes[tk];
    return q ? `${tk}:${q.close}:${q.high}:${q.low}:${q.volume}` : `${tk}:NA`;
  }).join("|");
  const sigKey = `quote_sig_${clock.date}`;
  const prevSig = await env.EGX_KV.get(sigKey, { type: "json" });
  let staleReason = null;
  const activeMidSession = clock.minutesOfDay >= 645 && clock.minutesOfDay <= 855; // 10:45 - 14:15 Cairo
  const allZeroVol = Object.values(tv.quotes).every((q) => !(q.volume > 0));
  if (activeMidSession && allZeroVol) {
    staleReason = "حجم التداول = 0 لجميع الأسهم المراقبة أثناء الجلسة (السعر قديم أو السوق متوقف)";
  } else if (activeMidSession && prevSig && prevSig.sig === sig && (clock.nowMs - Number(prevSig.sinceMs) >= STALE_WINDOW_MS)) {
    staleReason = `لم تتغير الأسعار أو أحجام التداول لأكثر من 45 دقيقة منذ ${prevSig.sinceTime} (قد تكون بيانات قديمة)`;
  }
  if (!prevSig || prevSig.sig !== sig) {
    await env.EGX_KV.put(sigKey, JSON.stringify({ sig, sinceMs: clock.nowMs, sinceTime: clock.time }), { expirationTtl: 86400 * 2 });
  }

  let issueReason = null;
  if (tv.missingTickers.length) {
    issueReason = `أسعار ناقصة من TradingView للأسهم: ${tv.missingTickers.join(", ")}`;
  } else if (staleReason) {
    issueReason = staleReason;
  }
  const health = await updateSourceHealth(env, issueReason, clock, force, fetchFn);

  const needOhlc = alerts.some((a) => a.type === "breakout");
  const ohlc = needOhlc ? await fetchPublicJson(env, "data/ohlc_recent.json", fetchFn) : null;

  const stateKey = `alerts_sent_${clock.date}`;
  const sentMap = (await env.EGX_KV.get(stateKey, { type: "json" })) || {};
  const msgs = [];

  for (const a of alerts) {
    const q = tv.quotes[a.ticker];
    if (!q) continue;
    const key = `al:${a.id}:${a.threshold}`;
    if (sentMap[key]) continue;
    const range = computeEffectiveRange(q, a.createdAt || null, clock);
    const thr = Number(a.threshold);
    let hit = false;
    let desc = "";

    if (a.type === "price_above" && thr > 0 && range.high >= thr) {
      hit = true;
      desc = range.close >= thr
        ? `السعر ${range.close.toFixed(2)} وصل/تخطى ${thr.toFixed(2)}`
        : `أعلى سعر (${range.high.toFixed(2)}) لمس/تخطى ${thr.toFixed(2)} — آخر سعر ${range.close.toFixed(2)}`;
    } else if (a.type === "price_below" && thr > 0 && range.low <= thr) {
      hit = true;
      desc = range.close <= thr
        ? `السعر ${range.close.toFixed(2)} وصل/كسر ${thr.toFixed(2)}`
        : `أقل سعر (${range.low.toFixed(2)}) لمس/كسر ${thr.toFixed(2)} — آخر سعر ${range.close.toFixed(2)}`;
    } else if (a.type === "volume_spike" && q.relVol !== null && q.relVol >= (thr || 2)) {
      hit = true;
      desc = `حجم نسبي مرتفع ${q.relVol.toFixed(2)}x (≥ ${(thr || 2).toFixed(1)}x)`;
    } else if (a.type === "breakout") {
      const bars = (ohlc && ohlc.series && ohlc.series[a.ticker]) || [];
      const brk = computeCompletedBreakoutHigh(bars, thr || 20, clock.date);
      if (brk.available && range.high >= brk.high) {
        hit = true;
        desc = range.close >= brk.high
          ? `اختراق قمة ${brk.sessionsUsed} جلسة مكتملة (${brk.high.toFixed(2)} حتى ${brk.lastCompletedDate}) — السعر ${range.close.toFixed(2)}`
          : `أعلى سعر (${range.high.toFixed(2)}) اخترق قمة ${brk.sessionsUsed} جلسة مكتملة (${brk.high.toFixed(2)}) — آخر سعر ${range.close.toFixed(2)}`;
      }
    }
    if (hit) {
      msgs.push(`🔔 ${a.ticker}: ${desc}`);
      sentMap[key] = 1;
    }
  }

  for (const p of positions) {
    const q = tv.quotes[p.ticker];
    if (!q) continue;
    const sinceIso = p.levelsUpdatedAt || p.openedAt || p.date || null;
    const range = computeEffectiveRange(q, sinceIso, clock);
    const posId = p.id || p.ticker;

    if (Number(p.sl) > 0) {
      const sl = Number(p.sl);
      const slKey = `sl:${posId}:${sl}`;
      if (!sentMap[slKey] && range.low <= sl) {
        const detail = range.close <= sl
          ? `السعر ${range.close.toFixed(2)} وصل/كسر وقف الخسارة (${sl.toFixed(2)})`
          : `أقل سعر (${range.low.toFixed(2)}) لمس/كسر وقف الخسارة (${sl.toFixed(2)}) ثم ارتد لـ ${range.close.toFixed(2)}`;
        msgs.push(`🛑 ${p.ticker} (${p.remainShares || "?"} سهم): ${detail}`);
        sentMap[slKey] = 1;
      }
    }
    if (Number(p.tp1) > 0) {
      const tp1 = Number(p.tp1);
      const tpKey = `tp1:${posId}:${tp1}`;
      if (!sentMap[tpKey] && range.high >= tp1) {
        const detail = range.close >= tp1
          ? `السعر ${range.close.toFixed(2)} وصل الهدف الأول TP1 (${tp1.toFixed(2)})`
          : `أعلى سعر (${range.high.toFixed(2)}) لمس الهدف الأول TP1 (${tp1.toFixed(2)}) ثم عاد لـ ${range.close.toFixed(2)}`;
        msgs.push(`🎯 ${p.ticker} (${p.remainShares || "?"} سهم): ${detail}`);
        sentMap[tpKey] = 1;
      }
    }
    if (Number(p.tp2) > 0) {
      const tp2 = Number(p.tp2);
      const tp2Key = `tp2:${posId}:${tp2}`;
      if (!sentMap[tp2Key] && range.high >= tp2) {
        const detail = range.close >= tp2
          ? `السعر ${range.close.toFixed(2)} وصل الهدف الثاني TP2 (${tp2.toFixed(2)})`
          : `أعلى سعر (${range.high.toFixed(2)}) لمس الهدف الثاني TP2 (${tp2.toFixed(2)}) ثم عاد لـ ${range.close.toFixed(2)}`;
        msgs.push(`🚀 ${p.ticker} (${p.remainShares || "?"} سهم): ${detail}`);
        sentMap[tp2Key] = 1;
      }
    }
  }

  if (msgs.length) {
    const header = `⚡ تنبيه جلسة (${clock.date} ${clock.time} القاهرة — أسعار TradingView متأخرة ~15 دقيقة وليست بثاً لحظياً)`;
    const tg = await sendTelegram(env, [header, "", ...msgs].join("\n"), fetchFn);
    if (tg.ok) await env.EGX_KV.put(stateKey, JSON.stringify(sentMap), { expirationTtl: 86400 * 3 });
    return { checked: tickers.length, sent: msgs.length, telegram: tg, health, cairoTime: clock.time };
  }
  return { checked: tickers.length, sent: 0, health, cairoTime: clock.time };
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(env, origin) });
    }
    const url = new URL(req.url);
    if (!isAuthorized(req, env)) {
      return jsonResp({ error: "unauthorized" }, 401, env, origin);
    }
    if (url.pathname === "/status" && req.method === "GET") {
      const [rules, health] = await Promise.all([
        env.EGX_KV.get("user_rules", { type: "json" }),
        env.EGX_KV.get("source_health", { type: "json" }),
      ]);
      const r = rules || {};
      return jsonResp({
        ok: true,
        updatedAt: r.updatedAt || null,
        alertsCount: Array.isArray(r.alerts) ? r.alerts.length : 0,
        positionsCount: Array.isArray(r.positions) ? r.positions.length : 0,
        sourceHealth: health || { status: "ok" },
      }, 200, env, origin);
    }
    if (url.pathname === "/sync" && req.method === "POST") {
      let body;
      try { body = await req.json(); } catch { return jsonResp({ error: "invalid_json" }, 400, env, origin); }
      const clean = {
        updatedAt: String(body.updatedAt || new Date().toISOString()),
        alerts: (Array.isArray(body.alerts) ? body.alerts : []).slice(0, 100),
        positions: (Array.isArray(body.positions) ? body.positions : []).slice(0, 50),
        capital: Number(body.capital || 0),
        maxOpenRiskPct: Number(body.maxOpenRiskPct || 6),
      };
      await env.EGX_KV.put("user_rules", JSON.stringify(clean));
      return jsonResp({ ok: true, updatedAt: clean.updatedAt, alertsCount: clean.alerts.length, positionsCount: clean.positions.length }, 200, env, origin);
    }
    if (url.pathname === "/run-morning" && req.method === "POST") {
      return jsonResp(await runMorningSummary(env, true), 200, env, origin);
    }
    if (url.pathname === "/run-alerts" && req.method === "POST") {
      return jsonResp(await runAlertsCheck(env, true), 200, env, origin);
    }
    return jsonResp({ error: "not_found" }, 404, env, origin);
  },

  async scheduled(event, env, ctx) {
    const clock = getCairoClock(new Date());
    if (isMorningWindow(clock)) {
      ctx.waitUntil(runMorningSummary(env, false));
    } else if (isSessionWindow(clock)) {
      ctx.waitUntil(runAlertsCheck(env, false));
    }
  },
};
