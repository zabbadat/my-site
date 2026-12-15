// Camera hard gate (owner Dec 14): signing in (Google or email) is the minimum to be on camera, anywhere on the site.
// No camera preview for a signed-out visitor, no "Practice without signing in", and a stale remembered practice choice never bypasses it.
// Run: node test/camera-signin-gate.test.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const R = []; const check = (n, ok, info) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (!ok && info != null ? "  " + info : "")); R.push(!!ok); };
const G = require("../signin-gate.js");
const html = read("index.html"), proveHtml = read("prove.html"), proveJs = read("prove-stream.js");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {

// ---------- fake DOM ----------
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx2d), set: (t, k, v) => { t[k] = v; return true; } });
function mkEl(id) { const e = { id, tag: "x", hidden: false, textContent: "", style: {}, dataset: {}, children: [], parentNode: null, disabled: false, value: "", width: 0, height: 0,
  classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, setAttribute(k, v) { e["@" + k] = v; }, getAttribute(k) { return e["@" + k] == null ? null : e["@" + k]; },
  addEventListener() {}, removeEventListener() {}, focus() { if (e.__doc) e.__doc.activeElement = e; },
  appendChild(c) { c.parentNode = e; e.children.push(c); return c; }, removeChild(c) { e.children = e.children.filter((x) => x !== c); c.parentNode = null; return c; },
  getContext() { return ctx2d; }, getBoundingClientRect() { return { width: 0, height: 0, left: 0, top: 0 }; }, querySelector() { return null; }, querySelectorAll() { return []; }, play: async () => {}, captureStream() { return { getVideoTracks: () => [{ stop() {} }] }; } };
  return e; }
function mkDoc() { const els = {}, doc = { els, body: mkEl("body"), documentElement: mkEl("html"), readyState: "complete", hidden: false, activeElement: null,
  getElementById(id) { return els[id] || (els[id] = mkEl(id)); }, createElement(t) { const e = mkEl(""); e.tag = t; e.__doc = doc; return e; }, addEventListener() {}, removeEventListener() {}, querySelectorAll() { return []; } };
  doc.body.__doc = doc;
  doc.find = (id) => { const walk = (e) => { if (e.id === id) return e; for (const c of e.children) { const r = walk(c); if (r) return r; } return null; }; return walk(doc.body); };
  return doc; }
function mkWin(extra) {
  const doc = mkDoc(), gum = { calls: 0 }, timers = [];
  const w = Object.assign({ console, document: doc, performance, Promise, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {} },
    setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame() { return 0; }, Image: function () {}, innerWidth: 390, innerHeight: 844, location: { search: "", hostname: "www.zabbadat.com", href: "https://www.zabbadat.com/", origin: "https://www.zabbadat.com" },
    addEventListener() {}, MediaStream: function () { this.getVideoTracks = () => []; this.getTracks = () => []; },
    navigator: { mediaDevices: { getUserMedia: () => { gum.calls++; return Promise.reject(Object.assign(new Error("denied"), { name: "NotAllowedError" })); } } } }, extra || {});
  w.window = w; vm.createContext(w); w.__gum = gum; w.__timers = timers; w.__doc = doc; return w; }
const load = (w, f) => vm.runInContext(read(f), w, { filename: f });

// ---------- 1. the shared gate: camera option ----------
const CAMERA = ["prove", "pushups", "plank", "squats", "limbo", "sitkari", "mirror21"];
const mkStore = (init) => { const m = Object.assign({}, init || {}); return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, m }; };
for (const f of CAMERA) {
  const doc = mkDoc(), st = mkStore({ ["zd-practice:" + f]: "1" }); let user = false, started = 0;
  const g = G.createSignInGate({ document: doc, storage: st, isSignedIn: () => user, onSignIn: () => {} });
  check("camera gate (" + f + "): stale remembered practice is dropped when the gate is created", st.getItem(G.KEY + f) === null);
  st.setItem(G.KEY + f, "1"); // even if one is written afterwards
  const ok = g.requireSignIn(f, () => { started++; }, { camera: true, practice: true });
  check("camera gate (" + f + "): signed out + stale practice -> blocked, dialog shown", ok === false && g.isOpen() && !!doc.find("signGate"));
  check("camera gate (" + f + "): no 'Practice without signing in' button, even when a caller asks for practice", !doc.find("signGatePractice") && !!doc.find("signGateSignIn") && !!doc.find("signGateCancel"));
  check("camera gate (" + f + "): existing popup wording kept", doc.find("signGateTitle").textContent === "Please sign in" && doc.find("signGateText").textContent === "Sign in to save your sets, steps and ZAB.");
  g.close(); user = true;
  check("camera gate (" + f + "): signed in -> allowed, no dialog", g.requireSignIn(f, null, { camera: true }) === true && !g.isOpen() && started === 0);
}
{ const doc = mkDoc(), st = mkStore({ "zd-practice:walk": "1" }); const g = G.createSignInGate({ document: doc, storage: st, isSignedIn: () => false });
  check("non-camera Practice (live walk, Washers game) is unchanged: remembered practice still lets it start", g.requireSignIn("walk", () => {}, { practice: true }) === true && st.getItem("zd-practice:walk") === "1");
  const d2 = mkDoc(), g2 = G.createSignInGate({ document: d2, storage: mkStore(), isSignedIn: () => false }); g2.requireSignIn("washers", () => {}, { practice: true });
  check("non-camera Practice: the Washers game still offers Practice (not a camera feature)", !!d2.find("signGatePractice"));
  const d3 = mkDoc(), g3 = G.createSignInGate({ document: d3, storage: mkStore(), isSignedIn: () => false }); g3.requireSignIn("tut battle");
  check("battle gate wording unchanged, no Practice", !!d3.find("signGateText") && /Sign in to play a battle/.test(d3.find("signGateText").textContent) && !d3.find("signGatePractice")); }

// ---------- 2. static inventory: every getUserMedia site ----------
const files = fs.readdirSync(ROOT).filter((f) => /\.(js|html)$/.test(f));
const gumFiles = files.filter((f) => /getUserMedia/.test(read(f))).sort();
const GATED_FILES = ["bpp.js", "cooling-box.js", "index.html", "limbo-page.js", "mirror21-page.js", "prove-stream.js", "squat-page.js"];
const WASHERS_FILES = ["match-pfp-cam.js", "washers-live-controls.js"]; // Zabba Washers live cast + match camera: separate project, left as it was (they sit behind the Washers match sign-in)
check("every page or script that calls getUserMedia is either gated here or a known Washers file (a new camera file must be added deliberately)", JSON.stringify(gumFiles) === JSON.stringify(GATED_FILES.concat(WASHERS_FILES).sort()), gumFiles.join(","));
const fnSlice = (src, start, end) => { const i = src.indexOf(start); if (i < 0) throw new Error("missing " + start); return src.slice(i, src.indexOf(end, i + start.length)); };
const GATE_RE = /requireSignIn\("(pushups|plank)", null, \{ camera: true \}\)/;
{ const s = fnSlice(html, "async function openCam()", "function stopCam()"); check("push-ups openCam(): gate is the first statement, before any getUserMedia", /^async function openCam\(\) \{\n\s*if \(!requireSignIn\("pushups", null, \{ camera: true \}\)\) return false;/.test(s) && s.indexOf("requireSignIn") < s.indexOf("getUserMedia")); }
{ const s = fnSlice(html, "async function startPush()", "function beginPushClock"); check("push-ups startPush(): camera gate before the camera, no practice", GATE_RE.test(s) && !/practice/.test(s) && s.indexOf("requireSignIn") < s.indexOf("openCam")); }
{ const s = fnSlice(html, "async function startPlankCam()", '$("plankCamBtn").onclick'); check("plank startPlankCam(): camera gate before getUserMedia, no practice", GATE_RE.test(s) && !/practice/.test(s) && s.indexOf("requireSignIn") < s.indexOf("getUserMedia")); }
{ const s = fnSlice(html, "async function startNativePlank(P)", '$("plankCamBtn").onclick'); check("plank (iOS app plugin) startNativePlank(): same camera gate, no practice", GATE_RE.test(s) && !/practice/.test(s) && s.indexOf("requireSignIn") < s.indexOf("P.start")); }
{ const s = fnSlice(html, "async function tbCamOn(", "function tbCamOff()"); check("TUT battle tbCamOn(): sign-in required first (battles need an account), before getUserMedia", /^async function tbCamOn\(placed\) \{\n\s*if \(!requireSignIn\("tut battle"\)\) return;/.test(s) && s.indexOf("requireSignIn") < s.indexOf("getUserMedia")); }
{ const s = fnSlice(html, "async function glbCamOn()", "\nfunction glbCamOff"); check("Gyatt limbo battle glbCamOn(): sign-in required first, before getUserMedia", /^async function glbCamOn\(\) \{\n\s*if \(!requireSignIn\("limbo battle"\)\) return;/.test(s) && s.indexOf("requireSignIn") < s.indexOf("getUserMedia")); }
{ const h = html.slice(html.indexOf('$("proveBtn").onclick'), html.indexOf("\n", html.indexOf('$("proveBtn").onclick'))); check("home 'Press prove non-AI' button: camera gate, no practice, goes to /prove.html?start=1 only when signed in", /requireSignIn\("prove", null, \{ camera: true \}\)\) return; go\(\);/.test(h) && !/practice/.test(h)); }
{ const sq = read("squat-page.js"), lb = read("limbo-page.js");
  check("Gyatt Squats start(): camera gate (signed in or no camera), no practice", /if \(!H\.user \|\| !H\.user\(\)\) \{[^\n]*requireSignIn\("squats", null, \{ camera: true \}\)[^\n]*return; \}/.test(sq) && !/practice: true/.test(sq) && sq.indexOf("H.user()") < sq.indexOf("getUserMedia"));
  check("Gyatt limbo (hold) start(): camera gate (signed in or no camera), no practice", /if \(!H\.user \|\| !H\.user\(\)\) \{[^\n]*requireSignIn\("limbo", null, \{ camera: true \}\)[^\n]*return; \}/.test(lb) && lb.indexOf("H.user()") < lb.indexOf("getUserMedia")); }
{ const cb = read("cooling-box.js");
  check("Sitkari cooling box: camera mode refuses to start signed out (startSession) and startCoolingCam re-checks before getUserMedia", /function startSession\(mode\) \{\n\s*if \(mode === "camera" && !camSignedIn\(\)\) return;/.test(cb) && /async function startCoolingCam\(\) \{[\s\S]*?if \(!camSignedIn\(\)\) return false;[\s\S]*?getUserMedia/.test(cb) && /requireSignIn\("sitkari", null, \{ camera: true \}\)/.test(cb));
  check("cooling host bridge supplies user() and requireSignIn()", /window\.ZabCoolingHost = \{\n\s*user: \(\) => currentUser, requireSignIn:/.test(html)); }
{ const m = read("mirror21-page.js"), t = read("mirror21-test.html");
  check("Mirror-21 test page: start() does nothing without a signed-in uid (before getUserMedia); the page fills ZabM21Auth from Firebase", /function start\(\) \{\n\s*if \(!signedIn\(\)\)/.test(m) && m.indexOf("signedIn()") < m.indexOf("getUserMedia") && /window\.ZabM21Auth = \{ known: true, uid: u && u\.uid/.test(t) && /onAuthStateChanged/.test(t)); }
{ const b = read("bpp.js"), i = b.indexOf("function startSnap() {"), seg = b.slice(i, b.indexOf("getUserMedia", i)); check("Brand profile picture photo-snap camera: startSnap() needs a signed-in user before getUserMedia", /function startSnap\(\) \{\n\s*if \(!S\.user\)/.test(seg)); }
// no practice path left for any camera feature; Practice survives only for the live walk and the Washers game
{ const all = files.map((f) => [f, read(f)]); const hits = []; for (const [f, s] of all) { const re = /requireSignIn\("([^"]+)"[^\n]*practice: true/g; let m; while ((m = re.exec(s))) hits.push(f + ":" + m[1]); }
  check("only the live walk and the Washers game still use Practice (no camera feature does)", hits.every((h) => /:(walk|washers)$/.test(h)) && hits.length === 3, hits.join(", ")); }
check("signin-gate.js is loaded on prove.html before prove-stream.js (same popup there)", proveHtml.indexOf('<script src="/signin-gate.js"><\/script>') > 0 && proveHtml.indexOf('<script src="/signin-gate.js"><\/script>') < proveHtml.indexOf('<script src="/prove-stream.js"><\/script>'));
check("prove.html: Firebase failing to load tells prove there is no sign-in (setUser(null)), so it asks for sign-in instead of waiting", /Firebase unavailable[^\n]*window\.ZabProve\.setUser\(null\)/.test(proveHtml));
check("prove.html: ?start=1 still only calls startCamera() (the gate lives inside it)", /\?start=1|start=1/.test(proveHtml) && /window\.ZabProve\.startCamera\(\)/.test(proveHtml));

{ const i = proveJs.indexOf("  var S = {"), lit = proveJs.slice(i, proveJs.indexOf("};", i)); const keys = (lit.match(/[{,]\s*([A-Za-z_]+):/g) || []).map((k) => k.replace(/[{,:\s]/g, "")); const dup = keys.filter((k, j) => keys.indexOf(k) !== j);
  check("prove-stream.js state object S has no duplicate keys (a repeated key silently overrides, e.g. the lock gate)", dup.length === 0, dup.join(",")); }
// ---------- 3. prove (behavioral): the direct link, the button, signed out / signed in ----------
async function proveEnv(search) { const w = mkWin({ location: { search: search || "", hostname: "www.zabbadat.com", href: "https://www.zabbadat.com/prove.html", origin: "https://www.zabbadat.com" } });
  load(w, "signin-gate.js"); vm.runInContext(proveJs, w, { filename: "prove-stream.js" }); return w; }
{ const w = await proveEnv("?start=1"); const P = w.ZabProve, d = w.__doc;
  const r0 = await P.startCamera(); // exactly what prove.html does for the direct ?start=1 link before Firebase has answered
  check("direct link, sign-in state still loading: waits, camera never requested", r0 === false && w.__gum.calls === 0 && d.getElementById("camNote").textContent === "Checking sign-in\u2026" && !P._state.running && !P._state.starting);
  P.setUser(null);
  check("direct link, signed out: the sign-in dialog replaces the camera (no getUserMedia, no full screen, no camera)", w.__gum.calls === 0 && !!d.find("signGate") && !P._state.running && !P._state.starting && P._state.fs !== true && d.getElementById("camNote").textContent === "Sign in on the home page to use the camera.");
  check("direct link, signed out: no Practice button in the prove dialog; Sign in goes to the home page sign-in", !d.find("signGatePractice") && !!d.find("signGateSignIn") && d.getElementById("proveWrap").classList.contains("cam-fs") === false);
  d.find("signGateSignIn").onclick(); check("prove dialog Sign in -> /#play (home sign-in box)", w.location.href === "/#play");
  const r1 = await P.startCamera(); check("signed out: the 'Press prove non-AI' button on prove.html (startCamera) is blocked too", r1 === false && w.__gum.calls === 0 && !P._state.running); }
{ const w = await proveEnv("?start=1"); const P = w.ZabProve;
  w.localStorage.setItem = () => {}; w.sessionStorage.getItem = () => "1"; // every stale remembered practice answers yes
  P.setUser(null); await P.startCamera(); check("stale remembered practice (sessionStorage says yes) does not open the prove camera", w.__gum.calls === 0 && !P._state.running); }
{ const w = await proveEnv("?start=1"); const P = w.ZabProve;
  const p = P.startCamera(); await p; P.setUser({ uid: "u1" }); await wait(20);
  check("direct link, signed in (state arrives after the page loads): the camera opens (getUserMedia asked once)", w.__gum.calls >= 1); }
{ const w = await proveEnv(); const P = w.ZabProve; P.setUser({ uid: "u1" }); await P.startCamera(); await wait(20);
  check("signed in: the button opens the camera (getUserMedia asked, video then audio retry)", w.__gum.calls >= 1 && !w.__doc.find("signGate")); }
{ const w = await proveEnv("?start=1"); const P = w.ZabProve; await P.startCamera(); const t = w.__timers.find((x) => x.ms === 8000);
  check("sign-in state never arrives: after 8 s the sign-in dialog shows, never the camera", !!t && (t.f(), w.__gum.calls === 0 && !!w.__doc.find("signGate"))); }
{ const w = await proveEnv(); const P = w.ZabProve; P.setUser({ uid: "u1" }); P._state.running = true; P.setUser(null);
  check("signing out while the prove camera is on stops it (stopAll)", P._state.running === false); }
{ const w = await proveEnv("?watch=ABCDE"); const P = w.ZabProve; 
  check("watch links stay viewable signed out: no sign-in dialog, no camera, host section hidden and the watch section shown", !w.__doc.find("signGate") && w.__gum.calls === 0 && w.__doc.getElementById("proofHost").hidden === true && w.__doc.getElementById("proofWatch").hidden === false);
  const v = fnSlice(proveJs, "function startViewer(", "\n  }\n"); check("the watch/viewer code never opens a camera and has no sign-in check", !/getUserMedia|signedIn\(|showGate/.test(v)); }

// ---------- 4. index.html camera functions (behavioral, signed out): nothing starts ----------
{ const src = (s, e) => fnSlice(html, s, e);
  const run = async (fnSrc, call, extra) => { const log = []; const w = { console, log, Promise, setTimeout, performance, window: null, navigator: { mediaDevices: { getUserMedia: () => { log.push("gum"); return Promise.reject(new Error("x")); } } } }; w.window = w; vm.createContext(w);
    vm.runInContext("let signed = false; let camOn = false, poseLoopOn = false, plankLoop = false, plankStarting = false, camWake = null, camStream = null; const $ = () => ({ hidden: true, textContent: '', style: {} }); function requireSignIn(f, fn, o) { log.push('gate:' + f + ':' + (o && o.camera ? 'camera' : 'plain')); return signed; } function stopCoolingCamIfAny() {}" + (extra || "") + "\n" + fnSrc, w);
    const out = await vm.runInContext(call, w); const signedOut = log.slice(); log.length = 0; vm.runInContext("signed = true", w); return { out, signedOut, log: w.log }; };
  for (const [name, fn, call, feat, kind] of [
    ["openCam (push-ups)", "async " + src("async function openCam()", "function stopCam()").replace(/^async /, ""), "openCam()", "pushups", "camera"],
    ["startPlankCam (plank)", "async " + src("async function startPlankCam()", "\n}\n").replace(/^async /, "") + "\n}", "startPlankCam()", "plank", "camera"],
    ["tbCamOn (TUT battle)", "async " + src("async function tbCamOn(", "function tbCamOff()").replace(/^async /, ""), "tbCamOn(null)", "tut battle", "plain"],
    ["glbCamOn (limbo battle)", "async " + src("async function glbCamOn()", "\nfunction glbCamOff").replace(/^async /, ""), "glbCamOn()", "limbo battle", "plain"],
  ]) { const r = await run(fn, call, "let tbStream = null, tbLoop = false, tbCounter = null; let plankStartSeq = 0;");
    check(name + ": signed out -> gate asked (" + feat + ", " + kind + "), camera never requested", r.signedOut.join(",") === "gate:" + feat + ":" + kind && r.out !== true && r.log.length === 0, JSON.stringify(r.signedOut)); }
}

// ---------- 5. Gyatt Squats / Gyatt limbo pages (behavioral through their real start()) ----------
{ const mk = async (page, mods, signedIn) => { const w = mkWin({ ZabbadatGetSet: undefined }); const log = [];
    w.ZabSquatHost = { user: () => (signedIn ? { uid: "u1" } : null), requireSignIn: (f, fn, o) => { log.push("gate:" + f + ":" + (o && o.camera ? "camera" : "plain") + ":" + typeof fn); return !!signedIn; },
      wake: { start: () => Promise.resolve(), stop: () => Promise.resolve() }, unlockGetSet() {}, stopOtherCams() {}, sessionPlan: () => "restart", sessionCommit() {}, sessionTouch() {}, camFs() { log.push("camFs"); }, CAM_CONSTRAINTS: { video: true }, ensurePose: () => Promise.resolve(),
      attachCam: () => Promise.resolve(), stopCamTracks() {}, camErrorText: () => "", isNativeApp: () => false, playerName: () => "P", pr() {}, startLimbo: () => Promise.resolve(null) };
    for (const m of mods) load(w, m); load(w, page); w.__log = log; return w; };
  const SQM = ["get-set.js", "gyatt-cadence.js", "squat-counter.js", "squat-session.js"], LBM = ["get-set.js", "squat-counter.js", "limbo-squat-session.js"];
  for (const [label, page, mods, api, feat] of [["Gyatt Squats", "squat-page.js", SQM, "ZabSquatPage", "squats"], ["Gyatt limbo", "limbo-page.js", SQM.concat(["limbo-squat-session.js", "limbo-battle.js"]).filter((m, i, a) => a.indexOf(m) === i && fs.existsSync(path.join(ROOT, m))), "ZabLimboPage", "limbo"]]) {
    try { const out = await mk(page, mods, false); await out[api].start(); check(label + " start(), signed out: gate asked as a camera feature (no practice callback), camera never requested, no full screen", out.__gum.calls === 0 && out.__log.includes("gate:" + feat + ":camera:object") && !out.__log.includes("camFs"), JSON.stringify(out.__log));
      const on = await mk(page, mods, true); await on[api].start(); await wait(20); check(label + " start(), signed in: the camera is requested exactly as before", on.__gum.calls >= 1, String(on.__gum.calls)); }
    catch (e) { check(label + " behavioral start() test ran", false, String(e && e.stack || e).split("\n").slice(0, 3).join(" | ")); } } }

const ok = R.filter(Boolean).length; console.log("\n" + ok + "/" + R.length + " passed"); if (ok !== R.length) process.exit(1);
})().catch((e) => { console.log(e && e.stack || e); process.exit(1); });
