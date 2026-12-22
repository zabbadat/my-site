// POST /.netlify/functions/youtube-whip
// Two jobs, both server-side only:
//   1. JSON body (or empty): { configured: true|false }. Never returns a publish
//      password, user, or the YouTube stream key.
//   2. Content-Type application/sdp (and PATCH / DELETE with ?session=): proxy the
//      WHIP session to the MediaMTX (or other) relay, attaching publish credentials
//      from Netlify env. The browser talks only to this function.
//
// Env (set on Netlify later; not set in this branch):
//   LIVE_WHIP_URL                 e.g. https://live.zabbadat.com/washers/whip
//                                 or http://USER:PASS@host:8889/washers/whip
//   LIVE_WHIP_USER                publish user (optional if the URL already has userinfo)
//   LIVE_WHIP_PASSWORD            publish password (optional if the URL already has userinfo)
// Aliases: LIVE_WHIP_PUBLISH_USER / LIVE_WHIP_PUBLISH_PASSWORD
//
// Lanes (?lane=, default washers). Only "washers" and "prove" are allowed; anything else is refused.
//   washers (default, no ?lane): exactly the env and behavior above, unchanged.
//   prove (Prove non-AI: Proof of any action, own relay path and own env), its own env only, no fallback:
//     LIVE_WHIP_URL_PROVE          e.g. http://live.zabbadat.com:8889/prove/whip
//     LIVE_WHIP_USER_PROVE         publish user for the relay's prove path
//     LIVE_WHIP_PASSWORD_PROVE     publish password for the relay's prove path
//   The prove lane only talks to a /prove/ path on the relay (ingest URL and sessions).
// The YouTube stream key stays on the relay. This function never reads it.
const ORIGINS = ["https://zabbadat.com", "https://www.zabbadat.com", "capacitor://localhost", "https://localhost"];
function allowedOrigins() {
  return ORIGINS.concat([process.env.URL, process.env.DEPLOY_PRIME_URL].filter(Boolean).map((u) => String(u).replace(/\/+$/, "")));
}
const header = (h, k) => { if (!h) return ""; const f = Object.keys(h).find((x) => x.toLowerCase() === k); return f ? String(h[f] || "") : ""; };
function originOf(event) {
  const o = header(event.headers, "origin");
  if (o) return o;
  const r = header(event.headers, "referer");
  try { return r ? new URL(r).origin : ""; } catch { return ""; }
}
const reply = (statusCode, obj, origin, extra) => ({ statusCode, body: typeof obj === "string" ? obj : JSON.stringify(obj), headers: Object.assign(
  { "Content-Type": typeof obj === "string" ? "application/sdp" : "application/json", "Cache-Control": "no-store", Vary: "Origin" },
  origin ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, PATCH, DELETE, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Expose-Headers": "Location", "Access-Control-Max-Age": "600" } : {},
  extra || {}) });

const LANES = ["washers", "prove"];
// "" for a refused lane. Missing / empty lane means washers (the original behavior).
function laneOf(event) {
  const raw = (event && event.queryStringParameters && event.queryStringParameters.lane);
  if (raw == null || raw === "") return "washers";
  const l = String(raw).trim().toLowerCase();
  return LANES.includes(l) ? l : "";
}
function relayConfig(lane) {
  const prove = lane === "prove";
  const env = process.env;
  let url = String((prove ? env.LIVE_WHIP_URL_PROVE : env.LIVE_WHIP_URL) || "").trim();
  let user = String((prove ? env.LIVE_WHIP_USER_PROVE : (env.LIVE_WHIP_USER || env.LIVE_WHIP_PUBLISH_USER)) || "").trim();
  let pass = String((prove ? env.LIVE_WHIP_PASSWORD_PROVE : (env.LIVE_WHIP_PASSWORD || env.LIVE_WHIP_PUBLISH_PASSWORD)) || "").trim();
  if (url) {
    try {
      const u = new URL(url);
      if (u.username || u.password) {
        if (!user) user = decodeURIComponent(u.username || "");
        if (!pass) pass = decodeURIComponent(u.password || "");
        u.username = "";
        u.password = "";
        url = u.toString();
      }
    } catch (e) {}
  }
  // The prove lane must point at the relay's /prove/ path, never another lane's ingest.
  if (prove && url) { try { if (!/^\/prove\//.test(new URL(url).pathname)) url = ""; } catch (e) { url = ""; } }
  return { url, user, pass, configured: !!url, lane: prove ? "prove" : "washers" };
}
function laneSession(lane, path) {
  if (!path) return "";
  if (lane === "prove" && !/^\/prove\//.test(path)) return "";
  return path;
}
// Netlify hands non-text bodies (application/sdp, the WHIP offer) to the function base64-encoded; the relay needs the plain text.
function bodyOf(event) { const b = (event && event.body) || ""; return event && event.isBase64Encoded ? Buffer.from(b, "base64").toString("utf8") : b; }
function basicAuth(user, pass) {
  if (!user && !pass) return "";
  return "Basic " + Buffer.from(String(user) + ":" + String(pass), "utf8").toString("base64");
}
// Session query is a path on the same relay (e.g. /washers/whip/xxxx). Refuse absolute URLs and userinfo.
function sessionPath(raw) {
  const s = String(raw || "").trim();
  if (!s || s.length > 500) return "";
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) return ""; // no scheme
  if (s.includes("@") || s.includes("\\") || s.includes("..")) return "";
  const path = s.startsWith("/") ? s : "/" + s;
  if (!/^\/[A-Za-z0-9._~/-]+$/.test(path)) return "";
  return path;
}
function relayOrigin(whipUrl) {
  try { const u = new URL(whipUrl); return u.origin; } catch (e) { return ""; }
}
function clientLocation(event, path, lane) {
  const proto = header(event.headers, "x-forwarded-proto") || "https";
  const host = header(event.headers, "host") || "www.zabbadat.com";
  return `${proto}://${host}/.netlify/functions/youtube-whip?${lane === "prove" ? "lane=prove&" : ""}session=${encodeURIComponent(path)}`;
}
function locationPathFromRelay(location, whipUrl) {
  if (!location) return "";
  try {
    const abs = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(location) ? location : new URL(location, whipUrl).toString();
    const u = new URL(abs);
    u.username = ""; u.password = "";
    return u.pathname + (u.search || "");
  } catch (e) { return ""; }
}

async function proxy(event, cfg, method, targetUrl, body, contentType) {
  const headers = { Accept: "application/sdp, application/json, */*" };
  const auth = basicAuth(cfg.user, cfg.pass);
  if (auth) headers.Authorization = auth;
  if (contentType) headers["Content-Type"] = contentType;
  const init = { method, headers };
  if (body != null && method !== "DELETE") init.body = body;
  // Prove lane: bound the relay hop so a hung droplet cannot stall Go Live. Washers proxy is unchanged.
  let timer = 0, ac = null;
  if (cfg.lane === "prove" && typeof AbortController === "function") {
    ac = new AbortController();
    timer = setTimeout(() => { try { ac.abort(); } catch (e) {} }, 10000);
    init.signal = ac.signal;
  }
  let r;
  try { r = await fetch(targetUrl, init); }
  finally { if (timer) clearTimeout(timer); }
  const text = await r.text();
  const loc = r.headers.get("location") || r.headers.get("Location") || "";
  const path = locationPathFromRelay(loc, cfg.url);
  const extra = {};
  if (path) extra.Location = clientLocation(event, path, cfg.lane);
  const ct = (r.headers.get("content-type") || "").toLowerCase();
  const asSdp = ct.includes("application/sdp") || /^v=0/i.test(text);
  return reply(r.status, asSdp || method === "DELETE" ? text : (text || "{}"), originOf(event) && allowedOrigins().includes(originOf(event)) ? originOf(event) : "", extra);
}

async function handler(event) {
  const origin = originOf(event), okOrigin = allowedOrigins().includes(origin);
  const cors = okOrigin ? origin : "";
  if (event.httpMethod === "OPTIONS") return reply(okOrigin ? 204 : 403, okOrigin ? {} : { configured: false }, cors);
  if (!okOrigin) return reply(403, { configured: false }, "");
  const lane = laneOf(event);
  if (!lane) return reply(400, { error: "Unknown lane (washers or prove only)", configured: false }, cors);
  const cfg = relayConfig(lane);
  const ct = header(event.headers, "content-type").toLowerCase();
  const session = laneSession(lane, sessionPath((event.queryStringParameters || {}).session));
  const method = event.httpMethod;

  if ((method === "PATCH" || method === "DELETE") && session) {
    if (!cfg.configured) return reply(200, { configured: false, error: "Relay is not configured" }, cors);
    const target = relayOrigin(cfg.url) + session;
    try { return await proxy(event, cfg, method, target, bodyOf(event), ct || "application/trickle-ice-sdpfrag"); }
    catch (e) { if (lane === "prove") return reply(502, { configured: true, error: "Relay unreachable" }, cors); throw e; }
  }

  if (method === "POST" && (ct.includes("application/sdp") || /^\s*v=0/i.test(String(bodyOf(event))))) {
    if (!cfg.configured) return reply(200, { configured: false, error: "Relay is not configured" }, cors);
    try { return await proxy(event, cfg, "POST", cfg.url, bodyOf(event), "application/sdp"); }
    catch (e) { if (lane === "prove") return reply(502, { configured: true, error: "Relay unreachable" }, cors); throw e; }
  }

  if (method !== "POST") return reply(405, { error: "POST only, or PATCH/DELETE with a session", configured: false }, cors);
  // Status probe (JSON). Never include user, password, or a pre-authenticated ingest URL.
  if (!cfg.configured) return reply(200, { configured: false }, cors);
  if (lane === "prove") {
    const up = await proveRelayReachable(cfg);
    if (!up) return reply(200, { configured: true, unreachable: true, whipUrl: "/.netlify/functions/youtube-whip?lane=prove" }, cors);
  }
  return reply(200, { configured: true, whipUrl: lane === "prove" ? "/.netlify/functions/youtube-whip?lane=prove" : "/.netlify/functions/youtube-whip" }, cors);
}
async function proveRelayReachable(cfg) {
  const origin = relayOrigin(cfg && cfg.url);
  if (!origin) return false;
  const ac = typeof AbortController === "function" ? new AbortController() : null;
  const timer = ac ? setTimeout(() => { try { ac.abort(); } catch (e) {} }, 3000) : 0;
  try {
    await fetch(origin + "/", { method: "GET", signal: ac ? ac.signal : undefined });
    return true; // any HTTP response means the droplet accepted the connection
  } catch (e) { return false; }
  finally { if (timer) clearTimeout(timer); }
}
exports.handler = (event) => handler(event);
exports._test = { bodyOf, handler, allowedOrigins, relayConfig, sessionPath, locationPathFromRelay, basicAuth, laneOf, laneSession, LANES, proveRelayReachable };
