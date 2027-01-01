// Workout-camera Go live: opt-in toggle on push-ups/TUT, plank, and breathing; face-covered canvas only;
// sign-in gate; stream-drop reconnect; Share/Copy fallback; clean teardown even when stop throws.
// Run: node test/workout-live.test.js
const fs = require("fs"), path = require("path");
const WL = require("../workout-live.js");
const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const R = []; const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (!ok && why ? " :: " + why : "")); R.push(!!ok); };

const html = read("index.html"), js = read("workout-live.js"), pfp = read("pfp.js"), prove = read("prove-stream.js"), cool = read("cooling-box.js");

function fakeTrack() { return { readyState: "live", stop() { this.readyState = "ended"; } }; }
function fakeStream() { const t = fakeTrack(); return { getVideoTracks: () => [t], getTracks: () => [t], _t: t }; }
function fakeSig() {
  const roots = {}, casters = {};
  return {
    local: true, roots, casters,
    ts: () => Date.now(), append: (x) => x,
    setRoot: async (code, d) => { if (roots[code]) throw new Error("exists"); roots[code] = d; },
    setCaster: async (code, seat, d) => { casters[code + "/" + seat] = d; },
    watchPeers: () => () => {}
  };
}
function fakeCasterFactory(state) {
  return function () {
    const c = {
      starts: 0, stops: 0, live: false,
      async start() { c.starts++; state.starts++; if (state.failStart) throw new Error("start failed"); c.live = true; },
      async stop() { c.stops++; state.stops++; if (state.throwStop) throw new Error("stop boom"); c.live = false; }
    };
    state.caster = c; return c;
  };
}
function timers() {
  const q = [];
  return {
    q,
    setTimeout: (f, ms) => { const id = { f, ms, dead: false }; q.push(id); return id; },
    clearTimeout: (id) => { if (id) id.dead = true; },
    setInterval: () => 0, clearInterval() {},
    flush(ms) { q.filter((x) => !x.dead && (ms == null || x.ms <= ms)).forEach((x) => { x.dead = true; x.f(); }); }
  };
}

(async () => {
  // ---- static: camera screens, canvas-only, gate, teardown hooks ----
  check("Go live dock is on the push-up / TUT camera (#camWrap)", /id="camWrap"[\s\S]*data-wl="camWrap"[\s\S]*data-wl-go[^>]*>Go live</.test(html));
  check("Go live dock is on the plank camera (#plankWrap)", /id="plankWrap"[\s\S]*data-wl="plankWrap"[\s\S]*data-wl-go[^>]*>Go live</.test(html));
  check("Go live dock is on the breathing camera (#coolingWrap)", /id="coolingWrap"[\s\S]*data-wl="coolingWrap"[\s\S]*data-wl-go[^>]*>Go live</.test(html));
  check("Hive list switch is checked by default on Breath Equity, push-ups/TUTs, and plank, matching the other docks", ["coolingWrap", "camWrap", "plankWrap", "sqWrap", "zmCamWrap", "zmLiveSlot", "glbCamWrap"].every((id) => {
    const i = html.indexOf('data-wl="' + id + '"'), chunk = html.slice(i, i + 900);
    return /data-wl-hive-on checked/.test(chunk);
  }) && /data-wl="m21Wrap"[\s\S]{0,900}data-wl-hive-on checked/.test(read("mirror21-test.html")));
  check("each dock has Stop live, stream code, viewer count, Share, and the Hive list switch", ["camWrap", "plankWrap", "coolingWrap"].every((id) => {
    const i = html.indexOf('data-wl="' + id + '"'), chunk = html.slice(i, i + 900);
    return /data-wl-stop[^>]*>Stop live</.test(chunk) && /data-wl-code/.test(chunk) && /data-wl-viewers/.test(chunk) && /data-wl-share[^>]*>Share</.test(chunk) && /data-wl-hive/.test(chunk);
  }));
  check("squared broadcast-monitor CSS (no rounded live pills)", /\.wl-btn\{[^}]*border-radius:0/.test(html) && /\.wl-box\{[^}]*border-radius:0/.test(html) && /\.wl-btn\{[^}]*"Press Start 2P"/.test(html));
  check("plank live dock sits in the fullscreen bottom stack with End set", /function camFsStack\(/.test(html) && /\.cam-fs \.cam-fs-actions \.wl-dock/.test(html));
  check("index loads prove-stream.js then workout-live.js after zabba-live.js", html.indexOf('src="/zabba-live.js"') < html.indexOf('src="/prove-stream.js"') && html.indexOf('src="/prove-stream.js"') < html.indexOf('src="/workout-live.js"'));
  check("prove-stream.js wires the prove camera only on the prove page (home load stays helpers-only)", /function provePage\(/.test(prove) && /if \(provePage\(\)\)/.test(prove));
  check("workout-live.js never calls getUserMedia and never reads a raw camera srcObject", !/getUserMedia/.test(js) && !/srcObject/.test(js) && /shieldCanvas/.test(js) && /captureStream/.test(js));
  check("pfp.js still exports shieldCanvas + sourceStream (covered outbound, never raw while PFP is on)", /api\.shieldCanvas = shieldCanvas/.test(pfp) && /if \(isOn\(\)\) \{[\s\S]*?return cv\.captureStream[\s\S]*?return null;/.test(pfp));
  check("Go live is behind the existing camera sign-in gate", /requireSignIn/.test(js) && /camera: true/.test(js) && /Sign in to go live/.test(js));
  check("ending the push / TUT set or stopping the camera stops the live cast without waiting", /function stopCam\(\) \{\n\s*if \(typeof endPushOnCameraStop === "function"\) endPushOnCameraStop\(\);\n\s*try \{ if \(window\.ZabWorkoutLive && window\.ZabWorkoutLive\.stopFor\) window\.ZabWorkoutLive\.stopFor\("camWrap"\);/.test(html));
  check("ending the plank hold stops the live cast", /function stopPlankCam\(\) \{\n\s*sessionTouch\(\);[\s\S]{0,180}ZabWorkoutLive\.stopFor\("plankWrap"\)/.test(html));
  check("stopping the breathing camera stops the live cast", /function stopCoolingCam\(\) \{\n\s*try \{ if \(root\.ZabWorkoutLive && root\.ZabWorkoutLive\.stopFor\) root\.ZabWorkoutLive\.stopFor\("coolingWrap"\);/.test(cool));
  check("watch link reuses prove-stream.js /prove.html?watch=<CODE>", WL.watchLink("ABCDE") === "https://www.zabbadat.com/prove.html?watch=ABCDE");
  check("Hive list switch stays hidden unless a public directory is actually available", WL.hiveDirectoryAvailable({}) === false && WL.hiveDirectoryAvailable({ ZabHiveLive: { publish() {} } }) === true);
  check("Go live dock is on the Zashers match camera (#zmCamWrap) and Live tab camera (#zmLiveSlot)", /data-wl="zmCamWrap"[\s\S]*data-wl-go[^>]*>Go live</.test(html) && /data-wl="zmLiveSlot"[\s\S]*data-wl-go[^>]*>Go live</.test(html));
  check("Go live dock is on Gyatt Squats (#sqWrap) and Limbo Battles (#glbCamWrap)", /id="sqWrap"[\s\S]*data-wl="sqWrap"[\s\S]*data-wl-go[^>]*>Go live</.test(html) && /id="glbCamWrap"[\s\S]*data-wl="glbCamWrap"[\s\S]*data-wl-go[^>]*>Go live</.test(html));
  check("Limbo Battles Go live dock sits outside #glbCamWrap and flows in normal document order so it cannot cover the camera or player names", /id="glbCamWrap"[^>]*>[\s\S]*?<\/div>\s*<div class="wl-cam-flow" data-wl-cam-host="glbCamWrap"><\/div>\s*<div class="wl-dock wl-dock-limbo" data-wl="glbCamWrap">/.test(html) && /#glbCamWrap\[hidden\]\+\[data-wl-cam-host\],#glbCamWrap\[hidden\]\+\[data-wl-cam-host\]\+\.wl-dock-limbo,#glbCamWrap\[hidden\]\+\.wl-dock-limbo\{display:none!important\}/.test(html) && /\.wl-dock-limbo\{position:static;/.test(html));
  check("new camera docks keep Stop live, code, viewers, Share, and Hive list", ["zmCamWrap", "zmLiveSlot", "sqWrap", "glbCamWrap"].every((id) => {
    const i = html.indexOf('data-wl="' + id + '"'), chunk = html.slice(i, i + 900);
    return /data-wl-stop[^>]*>Stop live</.test(chunk) && /data-wl-code/.test(chunk) && /data-wl-viewers/.test(chunk) && /data-wl-share[^>]*>Share</.test(chunk) && /data-wl-hive/.test(chunk);
  }));
  check("CAMS labels the new games for the Hive wall", WL.CAMS.zmCamWrap.label === "Zashers" && WL.CAMS.sqWrap.label === "Gyatt Squats" && WL.CAMS.glbCamWrap.label === "Limbo Battles" && WL.CAMS.m21Wrap.label === "Mirror-21" && WL.camOf("zmLiveSlot").vid === "zlSelf");
  check("Mirror-21 test page has the opt-in Go live dock and loads workout-live.js", /data-wl="m21Wrap"/.test(read("mirror21-test.html")) && /src="\/workout-live\.js"/.test(read("mirror21-test.html")) && /stopFor\("m21Wrap"\)/.test(read("mirror21-page.js")));
  check("ending Gyatt Squats, Limbo, or the Zashers match camera stops the Hive cast", /stopFor\("sqWrap"\)/.test(read("squat-page.js")) && /stopFor\("sqWrap"\)/.test(read("limbo-page.js")) && /stopFor\("glbCamWrap"\)/.test(html) && /stopFor\("zmCamWrap"\)/.test(read("match-pfp-cam.js")));
  check("Hive publish writes the activity label", /row\.label/.test(read("hive-live-wall.js")) && /label: cam\.label/.test(js));
  check("wireDock does not create a session just to copy the default Hive checkbox", !/if \(hiveOn && hiveOn\.checked\) sessionFor\(wrapId\)\.setListed\(true\)/.test(js) && /if \(hiveOn\) sess\.setListed\(!!hiveOn\.checked\)/.test(js));
  check("setFirestore propagates into already-created workout live sessions", /api\.setFirestore = function \(fs\) \{\s*F = fs;\s*Object\.keys\(sessions\)\.forEach/.test(js) && /function setFirestore\(fs\) \{ opts\.F = fs \|\| null; \}/.test(js));
  check("Washers match transport files stay free of a second raw-camera path", !/getUserMedia/.test(js) && !/srcObject/.test(read("zabba-live.js")));

  // ---- covered canvas capture ----
  const canvas = { captureStream(fps) { canvas.fps = fps; return fakeStream(); } };
  check("captureCovered uses canvas.captureStream, never a video element", WL.captureCovered(canvas, 24) && canvas.fps === 24);
  check("captureCovered returns null when the canvas cannot stream", WL.captureCovered(null) === null && WL.captureCovered({}) === null);
  check("coveredCanvas refuses raw fallback when PFP is off or the shield is missing",
    WL.coveredCanvas("camVid", { ZabPfp: { isOn: () => false, shieldCanvas: () => canvas } }) === null
    && WL.coveredCanvas("camVid", { ZabPfp: { isOn: () => true, shieldCanvas: () => null } }) === null
    && WL.coveredCanvas("camVid", { ZabPfp: { isOn: () => true, shieldCanvas: () => canvas } }) === canvas);

  // ---- sign-in gate ----
  {
    let gated = 0;
    const sess = WL.createSession({ wrapId: "camWrap", isSignedIn: () => false, requireSignIn: () => { gated++; }, capture: async () => fakeStream(), sig: fakeSig(), caster: fakeCasterFactory({ starts: 0, stops: 0 }) });
    const snap = await sess.goLive();
    check("signed-out Go live is blocked by the sign-in gate and never starts a caster", gated === 1 && snap.live === false && snap.want === false && /Sign in/.test(snap.status));
  }

  // ---- go live, drop, reconnect ----
  {
    const T = timers(), state = { starts: 0, stops: 0 }, sig = fakeSig();
    let streams = 0;
    const sess = WL.createSession({
      wrapId: "plankWrap", user: { uid: "u1" }, isSignedIn: () => true, sig, caster: fakeCasterFactory(state),
      capture: async () => { streams++; return fakeStream(); },
      setTimeout: T.setTimeout, clearTimeout: T.clearTimeout, setInterval: T.setInterval, clearInterval: T.clearInterval, shieldWaitMs: 0
    });
    const live = await sess.goLive();
    check("signed-in Go live publishes a 5-character code and reports live", live.live === true && /^[A-HJ-NP-Z2-9]{5}$/.test(live.code) && state.starts === 1 && !!sig.roots[live.code]);
    const code = live.code;
    sess.notifyDrop("ice");
    const dropped = sess.snapshot();
    check("a stream drop keeps the workout session wanting live and shows reconnect status (camera is not stopped here)", dropped.want === true && dropped.live === false && dropped.reconnecting === true && /Reconnecting/.test(dropped.status) && /workout camera stays on/.test(dropped.status));
    T.flush(800);
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    const back = sess.snapshot();
    check("automatic reconnect reuses the same watch code and starts the caster again", back.live === true && back.code === code && state.starts === 2 && streams === 2 && back.reconnecting === false);
  }

  // ---- reconnect keeps retrying when start fails; workout is not involved ----
  {
    const T = timers(), state = { starts: 0, stops: 0, failStart: false }, sig = fakeSig();
    const sess = WL.createSession({
      wrapId: "coolingWrap", user: { uid: "u1" }, isSignedIn: () => true, sig, caster: fakeCasterFactory(state),
      capture: async () => fakeStream(),
      setTimeout: T.setTimeout, clearTimeout: T.clearTimeout, shieldWaitMs: 0
    });
    await sess.goLive();
    state.failStart = true;
    sess.notifyDrop("offline");
    T.flush(800);
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    const mid = sess.snapshot();
    check("failed reconnect stays in reconnecting with status feedback and does not clear the want-live flag", mid.want === true && mid.live === false && mid.reconnecting === true && /reconnect/i.test(mid.status));
    state.failStart = false;
    T.flush(1600);
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    check("a later reconnect succeeds after a failed attempt", sess.snapshot().live === true && state.starts >= 3);
  }

  // ---- teardown failure modes ----
  {
    const state = { starts: 0, stops: 0, throwStop: true };
    const sess = WL.createSession({
      wrapId: "camWrap", user: { uid: "u1" }, isSignedIn: () => true, sig: fakeSig(), caster: fakeCasterFactory(state),
      capture: async () => fakeStream(), shieldWaitMs: 0
    });
    await sess.goLive();
    const st = sess.state.stream;
    let threw = false;
    try { await sess.stop(); } catch (e) { threw = true; }
    check("Stop live still tears down when caster.stop throws", threw === false && sess.snapshot().live === false && sess.snapshot().want === false && sess.snapshot().code === "" && state.stops === 1);
    check("teardown stops the covered canvas tracks", st && st._t.readyState === "ended");
  }
  {
    const T = timers(), state = { starts: 0, stops: 0 };
    const sess = WL.createSession({
      wrapId: "camWrap", user: { uid: "u1" }, isSignedIn: () => true, sig: fakeSig(), caster: fakeCasterFactory(state),
      capture: async () => fakeStream(), setTimeout: T.setTimeout, clearTimeout: T.clearTimeout, shieldWaitMs: 0
    });
    await sess.goLive();
    sess.notifyDrop("net");
    await sess.stop();
    T.flush();
    await new Promise((r) => setImmediate(r));
    check("Stop live during reconnect cancels the retry and does not come back live", sess.snapshot().want === false && sess.snapshot().live === false && state.starts === 1);
  }
  {
    const sess = WL.createSession({
      wrapId: "camWrap", user: { uid: "u1" }, isSignedIn: () => true, sig: fakeSig(), caster: fakeCasterFactory({ starts: 0, stops: 0 }),
      capture: async () => null, shieldWaitMs: 0
    });
    const snap = await sess.goLive();
    check("missing face-cover canvas refuses to go live and never falls back to raw video", snap.live === false && snap.want === false && /Face-cover canvas|profile protection|Couldn't go live/.test(snap.status));
  }

  // ---- share / copy fallback ----
  {
    const link = WL.watchLink("ABCDE");
    const shared = [];
    const r1 = await WL.shareOrCopy(link, { navigator: { share: async (p) => { shared.push(p); }, canShare: () => true } });
    check("Share uses navigator.share when it is available", r1.ok && r1.via === "share" && shared[0].url === link);
    const copied = [];
    const r2 = await WL.shareOrCopy(link, { navigator: {}, clipboard: { writeText: async (t) => { copied.push(t); } } });
    check("Copy falls back to clipboard when navigator.share is unavailable", r2.ok && r2.via === "clipboard" && copied[0] === link);
    const r3 = await WL.shareOrCopy(link, { navigator: { share: async () => { throw Object.assign(new Error("cancel"), { name: "AbortError" }); } } });
    check("cancelling the share sheet is not treated as a hard failure", r3.via === "cancel");
    let execed = 0;
    const fakeDoc = {
      body: { appendChild() {}, },
      createElement() { return { style: {}, setAttribute() {}, select() {}, setSelectionRange() {}, value: "" }; },
      execCommand() { execed++; return true; }
    };
    fakeDoc.body.appendChild = function (n) { n.parentNode = fakeDoc.body; };
    fakeDoc.body.removeChild = function () {};
    const r4 = await WL.shareOrCopy(link, { navigator: {}, clipboard: { writeText: async () => { throw new Error("denied"); } }, document: fakeDoc });
    check("when clipboard is blocked, execCommand copy is the next fallback", r4.ok && r4.via === "exec" && execed === 1);
    const r5 = await WL.shareOrCopy(link, { navigator: {}, document: null });
    check("with no share and no clipboard, the watch link is returned for a manual copy", r5.ok === false && r5.via === "manual" && r5.link === link);
  }

  // ---- Hive wall opt-in: publish with the live code, unpublish with the SAME code on Stop live ----
  {
    const H = require("../hive-live-wall.js");
    const docs = {}, intervals = {}, calls = { publish: [], unpublish: [], deleted: [] };
    let nextT = 1;
    const F = {
      db: {}, doc: (db, coll, code) => coll + "/" + code,
      setDoc: async (ref, d) => { docs[ref] = Object.assign({}, d); },
      updateDoc: async (ref, d) => { docs[ref] = Object.assign(docs[ref] || {}, d); },
      deleteDoc: async (ref) => { calls.deleted.push(ref); delete docs[ref]; },
      serverTimestamp: () => Date.now()
    };
    // Same contract as the hive-live-wall.js browser bridge: publish writes hiveLive/{code} and starts a 20 s heartbeat;
    // unpublish stops that heartbeat and deletes the doc.
    const hive = {
      async publish(info) {
        calls.publish.push(info && info.code);
        if (!H.isValidCode(info && info.code) || !info.uid) return false;
        await F.setDoc(F.doc(F.db, H.COLL, info.code), { uid: info.uid, code: info.code, pic: "/zd-square.png", viewers: 0, startedAt: F.serverTimestamp(), updatedAt: F.serverTimestamp() });
        if (intervals[info.code]) clearInterval(intervals[info.code]);
        intervals[info.code] = nextT++;
        return true;
      },
      async unpublish(info) {
        const code = info && info.code;
        calls.unpublish.push(code);
        if (code && intervals[code]) delete intervals[code];
        if (!H.isValidCode(code)) return false;
        await F.deleteDoc(F.doc(F.db, H.COLL, code));
        return true;
      }
    };
    const state = { starts: 0, stops: 0 };
    const sess = WL.createSession({
      wrapId: "camWrap", root: { ZabHiveLive: hive }, user: { uid: "u1" }, isSignedIn: () => true, sig: fakeSig(), caster: fakeCasterFactory(state),
      capture: async () => fakeStream(), shieldWaitMs: 0
    });
    sess.setListed(true);
    const live = await sess.goLive();
    const code = live.code;
    check("workout Go Live with Hive wall opt-in calls ZabHiveLive.publish with the live code", live.live === true && /^[A-HJ-NP-Z2-9]{5}$/.test(code) && calls.publish.length === 1 && calls.publish[0] === code && !!docs["hiveLive/" + code] && !!intervals[code]);
    await sess.stop();
    check("Stop live calls ZabHiveLive.unpublish with that exact code (not an empty string)", calls.unpublish.length === 1 && calls.unpublish[0] === code && calls.unpublish[0] !== "");
    check("Stop live clears the Hive wall heartbeat timer and removes the hiveLive doc", !intervals[code] && Object.keys(intervals).length === 0 && calls.deleted.length === 1 && calls.deleted[0] === "hiveLive/" + code && !docs["hiveLive/" + code]);
    check("Stop live still clears the session code after unpublishing", sess.snapshot().code === "" && sess.snapshot().listed === false);
    const bridge = read("hive-live-wall.js");
    check("hive-live-wall.js unpublish stops the per-code heartbeat interval before deleting hiveLive/{code}", /async function unpublishWorkout\(info\) \{\s*var code = info && info\.code;\s*if \(code && pubTimers\[code\]\) \{ clearInterval\(pubTimers\[code\]\); delete pubTimers\[code\]; \}/.test(bridge) && /F\.deleteDoc\(F\.doc\(F\.db, COLL, code\)\)/.test(bridge));
  }

  // ---- regression: dock wired with Hive checkbox on BEFORE setFirestore still goes live and lists ----
  {
    let pw = null; for (const p of ["/workspace/pwtools/node_modules/playwright", "playwright"]) { try { pw = require(p); break; } catch (e) {} }
    if (!pw || !fs.existsSync("/usr/bin/google-chrome")) {
      check("browser: dock checked before setFirestore still goes live and writes hiveLive", false, "playwright or chrome missing");
    } else {
      const b = await pw.chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"], headless: true });
      try {
        const p = await b.newPage();
        await p.setContent(`<!doctype html><html><body>
          <div id="sqWrap">
            <div class="wl-dock" data-wl="sqWrap">
              <button type="button" data-wl-go>Go live</button>
              <button type="button" data-wl-stop hidden>Stop live</button>
              <div data-wl-box hidden><code data-wl-code>-----</code><span data-wl-viewers>0 viewers</span><div data-wl-link></div>
              <label data-wl-hive hidden><input type="checkbox" data-wl-hive-on checked> List on Hive live</label>
              <p data-wl-status></p></div>
            </div>
          </div>
        </body></html>`);
        await p.addScriptTag({ path: path.join(ROOT, "prove-stream.js") });
        await p.addScriptTag({ path: path.join(ROOT, "workout-live.js") });
        const before = await p.evaluate(() => ({ wired: !!document.querySelector('[data-wl="sqWrap"]'), hasSessionApi: !!(window.ZabWorkoutLive && window.ZabWorkoutLive.setFirestore) }));
        const result = await p.evaluate(async () => {
          const docs = {};
          const canvas = document.createElement("canvas"); canvas.width = 64; canvas.height = 64;
          const ctx = canvas.getContext("2d"); if (ctx) { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 64, 64); }
          window.ZabPfp = { isOn: () => true, shieldCanvas: () => canvas, pictureSrc: () => "/zd-square.png" };
          window.ZabProve = window.ZabProve || {};
          window.ZabProve.firestoreSig = () => ({
            setRoot: async () => {}, setCaster: async () => {}, watchPeers: () => () => {}, ts: () => Date.now(), append: (x) => x
          });
          window.ZabProve.genCode = () => "ABCDE";
          window.ZabProve.watchLink = (code) => "/prove.html?watch=" + code;
          window.ZabProve.coverChoice = () => ({ kind: "logo" });
          window.ZabbaLive = { caster: () => ({ start: async () => {}, stop: async () => {} }) };
          const published = [];
          window.ZabHiveLive = {
            publish: async (info) => { published.push(info); docs["hiveLive/" + info.code] = info; return true; },
            unpublish: async () => true
          };
          const fsApi = { db: {}, where() {}, arrayUnion() {}, Timestamp: { now: () => Date.now() } };
          window.ZabWorkoutLive.setFirestore(fsApi);
          window.ZabWorkoutLive.setUser({ uid: "u-reg" });
          document.querySelector("[data-wl-go]").click();
          const t0 = Date.now();
          while (Date.now() - t0 < 2500) {
            const snap = window.ZabWorkoutLive.sessionFor("sqWrap").snapshot();
            if (snap.live || /not ready|Couldn't|Sign in|profile/i.test(snap.status || "")) break;
            await new Promise((r) => setTimeout(r, 40));
          }
          const snap = window.ZabWorkoutLive.sessionFor("sqWrap").snapshot();
          return { live: snap.live, listed: snap.listed, code: snap.code, status: snap.status, published: published.slice(), hive: docs["hiveLive/" + snap.code] || null };
        });
        check("browser: dock checked before setFirestore still goes live and writes hiveLive", before.wired && before.hasSessionApi && result.live === true && result.listed === true && result.code === "ABCDE" && result.published.length === 1 && result.hive && result.hive.uid === "u-reg" && result.hive.label === "Gyatt Squats", JSON.stringify({ before, result }));
      } finally { await b.close(); }
    }
  }

  const ok = R.filter(Boolean).length;
  console.log("\n" + ok + "/" + R.length + " passed");
  process.exit(ok === R.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
