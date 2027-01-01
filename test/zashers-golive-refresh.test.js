// Zashers Go live must refresh cameras without throwing, and the stream must stay up.
// Regression: zlRefreshCams lived inside if (ZL) in the page's type=module script, so
// zlGoLive threw "zlRefreshCams is not defined" and the catch stopped the camera.
const fs = require("fs"), path = require("path"), os = require("os");
const { spawnSync } = require("child_process");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const R = []; const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };

const modStart = html.indexOf('<script type="module">');
const modEnd = html.indexOf("</script>", modStart);
const mod = modStart >= 0 && modEnd > modStart ? html.slice(modStart, modEnd) : "";

function declIndex(src, name) {
  const re = new RegExp("(?:^|\\n)([ \\t]*)(async )?function " + name + "\\s*\\(");
  const m = re.exec(src);
  if (!m) return -1;
  return m.index + (m[0].charAt(0) === "\n" ? 1 : 0);
}
function declIndent(src, name) {
  const re = new RegExp("(?:^|\\n)([ \\t]*)(async )?function " + name + "\\s*\\(");
  const m = re.exec(src);
  return m ? m[1] : null;
}
function extractFn(src, name) {
  const start = declIndex(src, name);
  if (start < 0) return "";
  const open = src.indexOf("{", start);
  let depth = 0, i = open, q = null;
  for (; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (q) {
      if (c === "\\") { i++; continue; }
      if (c === q) q = null;
      continue;
    }
    if (c === "/" && n === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (c === "/" && n === "*") { i += 2; while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++; i++; continue; }
    if (c === "'" || c === '"' || c === "`") { q = c; continue; }
    if (c === "{") depth++;
    else if (c === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return "";
}

const goAt = declIndex(mod, "zlGoLive");
const refreshAt = declIndex(mod, "zlRefreshCams");
const switchAt = declIndex(mod, "zlSwitchCam");
check("page app script is an ES module, where block functions stay inside the block",
  modStart >= 0 && /<script type="module">/.test(html));
check("zlGoLive still refreshes the Zashers camera list after the caster starts",
  /async function zlGoLive\(\) \{[\s\S]*?await zlCaster\.start\([\s\S]*?zlRefreshCams\(true\);[\s\S]*?zlCastCode = zmCode;/.test(mod));
check("zlRefreshCams is declared in the same module scope as zlGoLive",
  goAt >= 0 && refreshAt >= 0 && declIndent(mod, "zlGoLive") === "" && declIndent(mod, "zlRefreshCams") === "",
  "goIndent=" + JSON.stringify(declIndent(mod, "zlGoLive")) + " refreshIndent=" + JSON.stringify(declIndent(mod, "zlRefreshCams")));
check("zlRefreshCams is not nested inside the if (ZL) live-controls block",
  refreshAt >= 0 && switchAt >= 0 && refreshAt < switchAt && declIndent(mod, "zlSwitchCam") === "  ");
check("camera picker change and devicechange still refresh or switch the live camera",
  /\$\("zlCamPick"\)\.onchange = \(\) => zlSwitchCam\(\$\("zlCamPick"\)\.value\)/.test(mod)
  && /devicechange", \(\) => zlRefreshCams\(true\)/.test(mod)
  && /async function zlSwitchCam\(deviceId\)/.test(mod));
check("a failed Go live still stops tracks only when the cast never started",
  /catch \(e\) \{ if \(!zlCastCode\) \{ zlStopTracks\(\);/.test(mod));

const goSrc = extractFn(mod, "zlGoLive");
const refreshSrc = extractFn(mod, "zlRefreshCams");
const switchSrc = extractFn(mod, "zlSwitchCam");
check("extracted Go live, camera refresh, and camera switch helpers from the page module",
  /zlRefreshCams\(true\)/.test(goSrc) && /C\.enumerate/.test(refreshSrc) && /zlCaster\.setTrack/.test(switchSrc));

const harness = `
const notes = [];
const stopped = { tracks: 0 };
let zlBusy = false, zlCastCode = null, zmCode = "K7QX2", zlFacing = "environment", zlMuted = false;
let zlCamList = [];
const currentUser = { uid: "u1" };
function liveTrack() { return { readyState: "live", stop() { stopped.tracks++; this.readyState = "ended"; } }; }
let zlStreamTracks = [liveTrack()];
let zlStream = { getVideoTracks: () => zlStreamTracks, getAudioTracks: () => [], getTracks: () => zlStreamTracks };
const pick = { hidden: true, value: "", innerHTML: "", options: [] };
const devices = [
  { deviceId: "cam-a", label: "Front Camera", external: false },
  { deviceId: "cam-b", label: "USB Camera", external: true }
];
const $ = (id) => id === "zlCamPick" ? pick : (id === "zlSelf" ? { srcObject: zlStream, play() { return Promise.resolve(); } } : null);
const zlMySeat = () => 0;
const zlCastPaint = () => {};
const zlCastNote = (t) => { notes.push(String(t || "")); };
const zlWake = { start() {}, stop() {} };
const zlWarmCam = async () => zlStream;
const zlWaitShield = async () => true;
const zlOutbound = () => zlStream;
const zlPaintSelf = () => {};
const zlPfpStart = () => {};
const zlStopTracks = () => { stopped.tracks++; zlStreamTracks.forEach((t) => t.stop()); };
const zlv = { refresh() {} };
const zlCam = async (facing, deviceId) => {
  const tracks = [liveTrack()];
  return { id: deviceId || facing, getVideoTracks: () => tracks, getAudioTracks: () => [], getTracks: () => tracks };
};
const zlCaster = {
  started: 0,
  async start() { this.started++; },
  async setTrack() {},
  async setAudioTrack() {},
  setMaxBitrate() {}
};
const ZL = { MAX_VIEWERS: 4, hooks: { sourceTrack: (s) => s.getVideoTracks()[0] } };
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({}) };
window.WashersFs = { enterCast() {}, exitCast() {}, requestNativeFs() {} };
window.ZabPfp = { isOn: () => false };
window.ZabStreamCam = {
  storedQuality: () => "standard",
  liveBitrate: () => 2000000,
  storedDevice: () => "cam-a",
  storedExplicit: () => false,
  saveDevice() {},
  async enumerate() { return devices.slice(); },
  newlyAdded: () => [],
  pickExternal: () => null,
  pickPreferred: (list) => list[0],
  fillPicker: (sel, list, id) => { sel.options = list; sel.value = id || ""; }
};
${refreshSrc}
${goSrc}
${switchSrc}
await zlGoLive();
const liveNote = notes[notes.length - 1] || "";
const stayedLive = zlCaster.started === 1 && zlCastCode === "K7QX2" && stopped.tracks === 0 && zlStreamTracks[0].readyState === "live";
const refreshed = zlCamList.length === 2 && pick.options.length === 2;
await zlRefreshCams(true);
zlCastCode = "K7QX2";
await zlSwitchCam("cam-b");
const switched = zlStream && zlStream.id === "cam-b" && zlStream.getVideoTracks()[0].readyState === "live" && zlCastCode === "K7QX2";
if (!stayedLive || !refreshed || !switched || /zlRefreshCams is not defined/.test(notes.join(" "))) {
  console.error(JSON.stringify({ stayedLive, refreshed, switched, notes, stopped, zlCastCode, started: zlCaster.started, cams: zlCamList.length }));
  process.exit(1);
}
console.log("harness-ok");
`;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zl-refresh-"));
const file = path.join(dir, "golive.mjs");
fs.writeFileSync(file, harness);
const ran = spawnSync(process.execPath, [file], { encoding: "utf8" });
check("extracted module Go live starts, refreshes cameras, switches camera, and keeps tracks live",
  ran.status === 0 && /harness-ok/.test(ran.stdout || ""),
  ((ran.stderr || "") + (ran.stdout || "")).slice(0, 500));
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}

async function browser() {
  let pw = null; for (const p of ["playwright", "/workspace/pwtools/node_modules/playwright"]) { try { pw = require(p); break; } catch (e) {} }
  const chrome = ["/usr/bin/google-chrome", "/usr/local/bin/google-chrome"].find((p) => fs.existsSync(p));
  if (!pw || !chrome) { console.log("SKIP  browser pass (playwright or chrome missing)"); return; }
  const http = require("http");
  const root = path.join(__dirname, "..");
  const types = { ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".css": "text/css", ".webp": "image/webp", ".ico": "image/x-icon", ".json": "application/json", ".mp4": "video/mp4" };
  const srv = http.createServer((q, r) => {
    let f = decodeURIComponent(q.url.split("?")[0]); if (f === "/") f = "/index.html";
    fs.readFile(path.join(root, f), (e, d) => {
      if (e) { r.writeHead(404); r.end(); return; }
      r.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
      r.end(d);
    });
  }).listen(0);
  const port = srv.address().port;
  const b = await pw.chromium.launch({
    executablePath: chrome,
    args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
    headless: true
  });
  try {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const p = await c.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e && e.message || e)));
    p.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
    await p.goto("http://127.0.0.1:" + port + "/#zabbaMatch", { waitUntil: "domcontentloaded" });
    await p.waitForTimeout(1500);
    const lobby = await p.evaluate(() => ({
      match: !!document.getElementById("zabbaMatch"),
      pick: !!document.getElementById("zlCamPick"),
      live: !!document.getElementById("zmLiveSlot"),
      solo: !!document.getElementById("zmSolo")
    }));
    check("browser Zashers lobby loads with the live camera picker markup",
      lobby.match && lobby.pick && lobby.live && lobby.solo, JSON.stringify(lobby));
    check("browser Zashers page load does not throw zlRefreshCams is not defined",
      !errors.some((e) => /zlRefreshCams is not defined/.test(e)), errors.slice(0, 6).join(" | "));
    await c.close();
  } finally {
    await b.close();
    srv.close();
  }
}

(async () => {
  try { await browser(); } catch (e) { check("browser pass", false, String(e && e.stack || e)); }
  console.log("\n" + R.filter(Boolean).length + "/" + R.length + " passed");
  process.exit(R.every(Boolean) ? 0 : 1);
})();
