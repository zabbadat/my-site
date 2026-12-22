// Prove Go Live: Built-in (Zabbadat link) vs YouTube (via relay). Covered canvas only, /prove lane only,
// no stream-credential persistence, relay offline fallback, mid-stream drop + reconnect, clean teardown.
// Run: node test/prove-youtube-toggle.test.js
const fs = require("fs"), path = require("path");
const PS = require("../prove-stream.js");
const W = require("../netlify/functions/youtube-whip.js")._test;
const R = []; const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !why ? "" : " :: " + why}`); R.push(!!ok); };
const root = path.join(__dirname, "..");
const page = fs.readFileSync(path.join(root, "prove.html"), "utf8");
const js = fs.readFileSync(path.join(root, "prove-stream.js"), "utf8");
const whip = fs.readFileSync(path.join(root, "netlify/functions/youtube-whip.js"), "utf8");

check("toggle labels: Built-in (Zabbadat link) and YouTube (via relay) on the idle page and in the live controls",
  (page.match(/Built-in \(Zabbadat link\)/g) || []).length >= 2 && (page.match(/YouTube \(via relay\)/g) || []).length >= 2
  && /id="proveModeBuiltinPage"/.test(page) && /id="proveModeYoutubePage"/.test(page) && /id="proveModeBuiltin"/.test(page) && /id="proveModeYoutube"/.test(page));
check("toggle is squared-off broadcast chrome (4px, not a pill) and both options are 44px",
  /\.bcast-mode \{[^}]*border-radius: 4px/.test(page) && /\.bcast-opt \{[^}]*min-height: 44px/.test(page) && /\.bcast-opt \{[^}]*border-radius: 0/.test(page));
check("YouTube relay status UI is present and states the credential stays on the relay",
  /id="proveRelayHealth"/.test(page) && /id="proveRelayHealthPage"/.test(page) && /stream credential stays on the relay/.test(page)
  && /never asks for it, logs it, or stores it/.test(page));
check("no stream-credential input, and prove code never writes a credential to localStorage or Firestore",
  !/<input[^>]*(stream.?key|youtube.?key|whip.?pass)/i.test(page) && !/localStorage\.setItem\([^)]*(stream|youtube|whip|credential)/i.test(js)
  && !/setDoc\([^)]*(streamKey|youtubeKey|whipPass)/i.test(js) && !/streamKey|youtubeKey|YOUTUBE_STREAM/.test(js + page));
check("face cover picker and Proof Time clock stay on the live screen for both modes",
  /id="coverPillLive"/.test(page) && /id="proveClock"/.test(page) && /Proof time/.test(page) && /id="proofOut"/.test(page));
check("only the covered #proofOut canvas is captured; raw camera is never started on WHIP",
  /S\.out\.captureStream\(/.test(js) && /startWhip\(S\.outStream/.test(js) && !/startWhip\(S\.raw/.test(js) && /canvas id="proofOut"/.test(page) && !/<video/.test(page.slice(page.indexOf('id="proofHost"'), page.indexOf('id="proofWatch"'))));
check("YouTube WHIP uses only lane=prove / WHIP_FN; prove page code never names the washers lane",
  PS.WHIP_FN === "/.netlify/functions/youtube-whip?lane=prove" && PS.isProveWhipUrl(PS.WHIP_FN) && !PS.isProveWhipUrl("/.netlify/functions/youtube-whip")
  && !/lane=washers|\/washers\/whip/.test(js + page));
check("Built-in is the default mode; YouTube start failure falls back to Built-in without stopping the camera",
  /bcast: "builtin"/.test(js) && /fallbackToBuiltin/.test(js) && /YouTube relay unreachable. Switched to the Built-in Zabbadat link/.test(js)
  && !/fallbackToBuiltin[\s\S]{0,400}getTracks\(\)\.forEach/.test(js));
check("reconnect uses bounded backoff and a connection-health label; Stop/exit clear whip timers and the supervisor",
  /WHIP_RETRY = \{ maxAttempts: 5, baseMs: 500, maxMs: 8000/.test(js) && /createWhipSupervisor/.test(js) && /onWhipDrop/.test(js)
  && /clearTimeout\(S\.whipGrace\)/.test(js) && /S\.whipSup/.test(js) && /whipHealthLabel/.test(js));
check("overlay paint loop stays on requestAnimationFrame and is not restarted by relay reconnect",
  /raf\(paint\)/.test(js) && /function paint\(now\)/.test(js) && !/onWhipDrop[\s\S]{0,200}compose\(/.test(js) && !/createWhipSupervisor[\s\S]{0,80}compose\(/.test(js));
check("normalizeBcastMode: youtube stays youtube; anything else is builtin",
  PS.normalizeBcastMode("youtube") === "youtube" && PS.normalizeBcastMode("builtin") === "builtin" && PS.normalizeBcastMode("washers") === "builtin" && PS.normalizeBcastMode("") === "builtin");
check("backoffMs is bounded: 500, 1000, 2000, 4000, 8000, then stays at 8000",
  PS.backoffMs(0) === 500 && PS.backoffMs(1) === 1000 && PS.backoffMs(2) === 2000 && PS.backoffMs(3) === 4000 && PS.backoffMs(4) === 8000 && PS.backoffMs(8) === 8000);
check("health labels cover ready, live, reconnecting, offline, fallback",
  PS.whipHealthLabel("ready") === "Relay ready" && PS.whipHealthLabel("live") === "YouTube relay live" && /Reconnecting \(2\/5\)/.test(PS.whipHealthLabel("reconnecting", { attempt: 2, max: 5 }))
  && PS.whipHealthLabel("offline") === "Relay unreachable" && PS.whipHealthLabel("fallback") === "Switched to Built-in");

(async () => {
  const waits = [];
  const fakeWait = (ms) => { waits.push(ms); return Promise.resolve(); };

  { // start success
    let health = [];
    const sup = PS.createWhipSupervisor({
      probe: async () => ({ configured: true, whipUrl: PS.WHIP_FN }),
      connect: async () => ({ id: "s1" }),
      disconnect: async () => {},
      onHealth: (h) => health.push(h),
      wait: fakeWait
    });
    const r = await sup.start();
    check("supervisor start: configured prove lane goes live", r.ok === true && sup.health() === "live" && health.includes("checking") && health.includes("live"));
    await sup.stop();
  }

  { // relay offline at start: instant fallback, no backoff waits
    waits.length = 0; let fell = null, connects = 0;
    const sup = PS.createWhipSupervisor({
      probe: async () => ({ configured: false, unreachable: true }),
      connect: async () => { connects++; return { id: "nope" }; },
      fallback: async (info) => { fell = info; },
      wait: fakeWait
    });
    const r = await sup.start();
    check("relay offline at start: no WHIP connect, no backoff wait, instant fallback",
      r.ok === false && r.fallback === true && r.reason === "offline" && connects === 0 && waits.length === 0 && fell && fell.reason === "offline" && sup.health() === "fallback");
  }

  { // relay not set up
    let fell = null;
    const sup = PS.createWhipSupervisor({
      probe: async () => ({ configured: false }),
      connect: async () => ({ id: "nope" }),
      fallback: async (info) => { fell = info; },
      wait: fakeWait
    });
    const r = await sup.start();
    check("relay not set up at start: instant fallback, reason unset", r.fallback === true && r.reason === "unset" && fell && fell.reason === "unset");
  }

  { // connect throw at start
    let fell = 0;
    const sup = PS.createWhipSupervisor({
      probe: async () => ({ configured: true, whipUrl: PS.WHIP_FN }),
      connect: async () => { throw new Error("Relay returned 502"); },
      fallback: async () => { fell++; },
      wait: fakeWait
    });
    const r = await sup.start();
    check("WHIP connect failure at start: instant fallback, camera path untouched by supervisor", r.fallback === true && r.reason === "connect" && fell === 1);
  }

  { // mid-stream drop then reconnect on the second try
    waits.length = 0; let n = 0, dropped = 0, fell = 0;
    const sup = PS.createWhipSupervisor({
      probe: async () => ({ configured: true, whipUrl: PS.WHIP_FN }),
      connect: async () => { n++; if (n === 2) throw new Error("drop"); return { id: "s" + n }; },
      disconnect: async () => { dropped++; },
      fallback: async () => { fell++; },
      wait: fakeWait
    });
    const started = await sup.start();
    const rec = await sup.dropped();
    check("mid-stream drop: first reconnect wait is 500 ms, then WHIP comes back live; no fallback",
      started.ok && rec.ok === true && sup.health() === "live" && waits[0] === 500 && dropped === 1 && fell === 0 && n === 3);
    await sup.stop();
  }

  { // mid-stream drop, retries exhaust, then fallback
    waits.length = 0; let fell = null, connects = 0;
    const sup = PS.createWhipSupervisor({
      retry: { maxAttempts: 3, baseMs: 500, maxMs: 8000 },
      probe: async () => ({ configured: true, whipUrl: PS.WHIP_FN }),
      connect: async () => { connects++; if (connects === 1) return { id: "live" }; throw new Error("still down"); },
      disconnect: async () => {},
      fallback: async (info) => { fell = info; },
      wait: fakeWait
    });
    await sup.start();
    const rec = await sup.dropped();
    check("mid-stream drop: 3 bounded reconnects (500, 1000, 2000) then fallback; camera supervisor does not throw",
      rec.ok === false && rec.fallback === true && rec.reason === "exhausted" && waits.join() === "500,1000,2000" && fell && fell.reason === "exhausted" && sup.health() === "fallback");
  }

  { // stop during reconnect: no fallback after teardown
    let fell = 0, release;
    const hold = new Promise((ok) => { release = ok; });
    const sup = PS.createWhipSupervisor({
      probe: async () => ({ configured: true, whipUrl: PS.WHIP_FN }),
      connect: async () => ({ id: "s" }),
      disconnect: async () => {},
      fallback: async () => { fell++; },
      wait: () => hold
    });
    await sup.start();
    const pending = sup.dropped();
    await sup.stop();
    release();
    const rec = await pending;
    check("Stop during reconnect: supervisor reports stopped and does not fall back or revive WHIP",
      rec.reason === "stopped" && fell === 0);
  }

  { // refuse a non-prove ingest URL
    let connects = 0, fell = null;
    const sup = PS.createWhipSupervisor({
      probe: async () => ({ configured: true, whipUrl: "/.netlify/functions/youtube-whip" }),
      connect: async () => { connects++; return { id: "x" }; },
      fallback: async (info) => { fell = info; },
      wait: fakeWait
    });
    const r = await sup.start();
    check("supervisor refuses a WHIP URL that is not the prove lane", r.fallback === true && r.reason === "bad-lane" && connects === 0 && fell && fell.reason === "bad-lane");
  }

  // youtube-whip prove lane: unreachable droplet, washers path still refused, credentials never returned
  const KEYS = ["LIVE_WHIP_URL", "LIVE_WHIP_USER", "LIVE_WHIP_PASSWORD", "LIVE_WHIP_PUBLISH_USER", "LIVE_WHIP_PUBLISH_PASSWORD", "LIVE_WHIP_URL_PROVE", "LIVE_WHIP_USER_PROVE", "LIVE_WHIP_PASSWORD_PROVE"];
  const saved = {}; KEYS.forEach((k) => { saved[k] = process.env[k]; delete process.env[k]; });
  const savedFetch = global.fetch;
  const ev = (o) => Object.assign({ httpMethod: "POST", headers: { origin: "https://www.zabbadat.com", "content-type": "application/json", host: "www.zabbadat.com" }, body: "{}", queryStringParameters: { lane: "prove" } }, o);
  try {
    process.env.LIVE_WHIP_URL_PROVE = "http://live.zabbadat.com:8889/prove/whip";
    process.env.LIVE_WHIP_USER_PROVE = "pu";
    process.env.LIVE_WHIP_PASSWORD_PROVE = "pp";
    global.fetch = async () => { throw new Error("connect ECONNREFUSED"); };
    const down = await W.handler(ev());
    const body = JSON.parse(down.body);
    check("prove probe: droplet down -> configured true, unreachable true, prove whipUrl, no credentials",
      down.statusCode === 200 && body.configured === true && body.unreachable === true && body.whipUrl === PS.WHIP_FN && !/"pu"|"pp"|password|publish/i.test(down.body) && !("user" in body) && !("password" in body));

    let hit = "";
    global.fetch = async (u) => { hit = String(u); return { status: 200, text: async () => "ok", headers: { get: () => "" } }; };
    const up = JSON.parse((await W.handler(ev())).body);
    check("prove probe: droplet answers -> reachable, still no credentials, GET is the relay origin",
      up.configured === true && !up.unreachable && up.whipUrl === PS.WHIP_FN && /live\.zabbadat\.com:8889\/?$/.test(hit) && !/pu|pp/.test(JSON.stringify(up)));

    global.fetch = async () => { throw new Error("relay hung"); };
    const sdp = await W.handler(ev({ headers: { origin: "https://www.zabbadat.com", "content-type": "application/sdp", host: "www.zabbadat.com" }, body: "v=0 offer" }));
    check("prove SDP: relay throw -> 502 Relay unreachable, no credentials",
      sdp.statusCode === 502 && JSON.parse(sdp.body).error === "Relay unreachable" && !/pu|pp/.test(sdp.body));

    process.env.LIVE_WHIP_URL_PROVE = "http://live.zabbadat.com:8889/washers/whip";
    check("LIVE_WHIP_URL_PROVE pointing at /washers/whip is refused", W.relayConfig("prove").configured === false);
    check("youtube-whip source still never reads a YouTube stream-credential env var", !/process\.env\.YOUTUBE_STREAM_KEY/.test(whip));
  } finally {
    global.fetch = savedFetch;
    KEYS.forEach((k) => { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; });
  }

  console.log("\n" + R.filter(Boolean).length + "/" + R.length + " passed");
  process.exit(R.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
