/**
 * EGX Phoenix — Private Cloudflare Worker (Option A: $0/month Free Tier)
 * Keeps your portfolio positions & custom alerts strictly inside YOUR private Cloudflare KV
 * (NEVER uploaded to GitHub).
 *
 * Required Bindings / Secrets (set in Cloudflare Dashboard or `wrangler secret put`):
 *   - KV Namespace binding: EGX_KV
 *   - Secret: AUTH_TOKEN          (personal Bearer token you paste into the app's Tools tab)
 *   - Secret: TELEGRAM_BOT_TOKEN  (from @BotFather)
 *   - Secret: TELEGRAM_CHAT_ID    (your Telegram chat ID)
 * Optional Vars:
 *   - DATA_BASE_URL (default: https://minamedhat82-lgtm.github.io/egx-smart-analyzer)
 *   - ALLOWED_ORIGIN (default: https://minamedhat82-lgtm.github.io)
 */

const DEFAULT_DATA_BASE = "https://minamedhat82-lgtm.github.io/egx-smart-analyzer";
const TV_SCAN_URL = "https://scanner.tradingview.com/egypt/scan";

function corsHeaders(env, origin) {
  const allowed = (env.ALLOWED_ORIGIN || "").trim();
  const useOrigin = allowed ? (origin === allowed ? allowed : allowed) : "*";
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

function cairoNow() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short",
  }).formatToParts(now);
  const m = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return { date: `${m.year}-${m.month}-${m.day}`, time: `${m.hour}:${m.minute}`, weekday: m.weekday };
}

function isEgxWorkday(weekday) {
  return ["Sun", "Mon", "Tue", "Wed", "Thu"].includes(weekday);
}

async function sendTelegram(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return { ok: false, error: "telegram_not_configured" };
  const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }),
  });
  return { ok: res.ok, status: res.status };
}

async function fetchTvQuotes(tickers) {
  if (!tickers.length) return {};
  const syms = [...new Set(tickers.map((t) => `EGX:${t.toUpperCase()}`))];
  try {
    const res = await fetch(TV_SCAN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symbols: { tickers: syms, query: { types: [] } },
        columns: ["close", "high", "low", "volume", "average_volume_30d_calc", "relative_volume_10d_calc", "Pivot.M.Classic.R1"],
      }),
    });
    if (!res.ok) return {};
    const body = await res.json();
    const out = {};
    for (const row of body.data || []) {
      const tk = String(row.s || "").replace(/^EGX:/i, "").toUpperCase();
      const d = row.d || [];
      out[tk] = { close: d[0], high: d[1], low: d[2], volume: d[3], avgVol30: d[4], relVol: d[5], pivotR1: d[6] };
    }
    return out;
  } catch {
    return {};
  }
}

async function fetchPublicJson(env, rel) {
  const base = (env.DATA_BASE_URL || DEFAULT_DATA_BASE).replace(/\/+$/, "");
  try {
    const res = await fetch(`${base}/${rel}?t=${Date.now()}`);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

async function runMorningSummary(env, force = false) {
  const rules = await env.EGX_KV.get("user_rules", { type: "json" });
  if (!rules || !Array.isArray(rules.positions) || !rules.positions.length) {
    return { sent: false, reason: "no_positions" };
  }
  const c = cairoNow();
  if (!force && !isEgxWorkday(c.weekday)) return { sent: false, reason: "weekend" };
  const sentKey = `morning_sent_${c.date}`;
  if (!force && (await env.EGX_KV.get(sentKey))) return { sent: false, reason: "already_sent" };

  const [latest, news] = await Promise.all([
    fetchPublicJson(env, "data/latest.json"),
    fetchPublicJson(env, "data/news.json"),
  ]);
  const sMap = Object.fromEntries(((latest && latest.stocks) || []).map((s) => [s.ticker, s]));
  const newsItems = (news && news.items) || [];
  const tMs = Date.parse(`${c.date}T00:00:00Z`);

  const lines = [
    `🌅 ملخص صباحي لصفقاتك (${c.date})`,
    `🕒 آخر سعر متاح: ${(latest && latest.generatedAt) || "غير متاح"} (قد يكون متأخراً — وليس بثاً لحظياً)`,
    "",
  ];

  const prox = rules.positions.map((p) => {
    const s = sMap[p.ticker] || {};
    const px = Number(s.close || p.avgEntry || 0);
    const sl = Number(p.sl || 0) > 0 ? Number(p.sl) : null;
    const dist = sl && px > 0 ? ((px - sl) / px) * 100 : null;
    return { ...p, px, sl, dist, s };
  }).sort((a, b) => (a.dist ?? 999) - (b.dist ?? 999));

  lines.push("🛡️ صفقاتك (مرتبة بالأقرب للوقف):");
  for (const p of prox) {
    const st = p.sl === null ? "⚠️ بلا وقف" : p.px <= p.sl ? "🛑 كسر الوقف!" : `يبعد ${p.dist.toFixed(1)}%`;
    lines.push(`• ${p.ticker}: ${p.px.toFixed(2)} | SL: ${p.sl ? p.sl.toFixed(2) : "غير محدد"} — ${st}`);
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
  if (evLines.length) {
    lines.push("", "📅 أحداث وتحذيرات قادمة (30 يوماً):", ...evLines.slice(0, 8));
  }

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
  if (matchedNews.length) {
    lines.push("", "📰 أخبار وإفصاحات مرتبطة بصفقاتك:", ...matchedNews);
  }

  const tg = await sendTelegram(env, lines.join("\n"));
  if (tg.ok) await env.EGX_KV.put(sentKey, "1", { expirationTtl: 86400 * 3 });
  return { sent: tg.ok, telegram: tg, linesCount: lines.length };
}

async function runAlertsCheck(env, force = false) {
  const rules = await env.EGX_KV.get("user_rules", { type: "json" });
  if (!rules) return { checked: 0, sent: 0, reason: "no_rules" };
  const c = cairoNow();
  if (!force && !isEgxWorkday(c.weekday)) return { checked: 0, sent: 0, reason: "weekend" };

  const alerts = Array.isArray(rules.alerts) ? rules.alerts : [];
  const positions = Array.isArray(rules.positions) ? rules.positions : [];
  const tickers = [...new Set([...alerts.map((a) => a.ticker), ...positions.map((p) => p.ticker)].filter(Boolean))];
  if (!tickers.length) return { checked: 0, sent: 0, reason: "empty" };

  const quotes = await fetchTvQuotes(tickers);
  const needOhlc = alerts.some((a) => a.type === "breakout");
  const ohlc = needOhlc ? await fetchPublicJson(env, "data/ohlc_recent.json") : null;

  const stateKey = `alerts_sent_${c.date}`;
  const sentMap = (await env.EGX_KV.get(stateKey, { type: "json" })) || {};
  const msgs = [];

  for (const a of alerts) {
    const q = quotes[a.ticker];
    if (!q || !(q.close > 0)) continue;
    const key = `al:${a.id}`;
    if (sentMap[key]) continue;
    const px = Number(q.close);
    const thr = Number(a.threshold);
    let hit = false;
    let desc = "";
    if (a.type === "price_above" && thr > 0 && px >= thr) { hit = true; desc = `السعر ${px.toFixed(2)} وصل/تخطى ${thr.toFixed(2)}`; }
    else if (a.type === "price_below" && thr > 0 && px <= thr) { hit = true; desc = `السعر ${px.toFixed(2)} وصل/كسر ${thr.toFixed(2)}`; }
    else if (a.type === "volume_spike" && q.relVol && q.relVol >= (thr || 2)) { hit = true; desc = `حجم نسبي مرتفع ${Number(q.relVol).toFixed(2)}x (≥ ${(thr || 2).toFixed(1)}x)`; }
    else if (a.type === "breakout") {
      const look = Math.max(5, Math.min(120, Math.round(thr || 20)));
      const bars = (ohlc && ohlc.series && ohlc.series[a.ticker]) || [];
      if (bars.length >= 11) {
        const win = bars.slice(-(look + 1), -1);
        const hi = Math.max(...win.map((b) => Number(b[2])));
        if (px >= hi) { hit = true; desc = `اختراق قمة ${win.length} جلسة (${hi.toFixed(2)}) — السعر ${px.toFixed(2)}`; }
      } else if (q.pivotR1 > 0 && px >= q.pivotR1) {
        hit = true; desc = `اختراق مقاومة R1 (${Number(q.pivotR1).toFixed(2)}) — السعر ${px.toFixed(2)}`;
      }
    }
    if (hit) {
      msgs.push(`🔔 ${a.ticker}: ${desc}`);
      sentMap[key] = 1;
    }
  }

  for (const p of positions) {
    const q = quotes[p.ticker];
    if (!q || !(q.close > 0)) continue;
    const px = Number(q.close);
    if (p.sl > 0 && px <= Number(p.sl) && !sentMap[`sl:${p.ticker}`]) {
      msgs.push(`🛑 ${p.ticker}: السعر ${px.toFixed(2)} وصل/كسر وقف الخسارة (${Number(p.sl).toFixed(2)})`);
      sentMap[`sl:${p.ticker}`] = 1;
    }
    if (p.tp1 > 0 && px >= Number(p.tp1) && !sentMap[`tp1:${p.ticker}`]) {
      msgs.push(`🎯 ${p.ticker}: السعر ${px.toFixed(2)} وصل الهدف الأول TP1 (${Number(p.tp1).toFixed(2)})`);
      sentMap[`tp1:${p.ticker}`] = 1;
    }
  }

  if (msgs.length) {
    const header = `⚡ تنبيه جلسة (${c.date} ${c.time} القاهرة — قد يكون السعر متأخراً وليس بثاً لحظياً بالثانية)`;
    const tg = await sendTelegram(env, [header, "", ...msgs].join("\n"));
    if (tg.ok) await env.EGX_KV.put(stateKey, JSON.stringify(sentMap), { expirationTtl: 86400 * 3 });
    return { checked: tickers.length, sent: msgs.length, telegram: tg };
  }
  return { checked: tickers.length, sent: 0 };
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
      const rules = (await env.EGX_KV.get("user_rules", { type: "json" })) || {};
      return jsonResp({
        ok: true,
        updatedAt: rules.updatedAt || null,
        alertsCount: Array.isArray(rules.alerts) ? rules.alerts.length : 0,
        positionsCount: Array.isArray(rules.positions) ? rules.positions.length : 0,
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
    // 07:30 UTC (09:30 Cairo winter) => Morning Summary + Events
    if (event.cron === "30 7 * * 0-4") {
      ctx.waitUntil(runMorningSummary(env, false));
    } else {
      ctx.waitUntil(runAlertsCheck(env, false));
    }
  },
};
