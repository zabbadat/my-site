// Prove non-AI: Proof of any action (staged Dec 14, 2026). The home "Press prove non-AI" section opens a general any-action proof (prove.html), not push-ups:
// the cover always holds the face, the gate fails closed, the page never shows the raw camera, the entry handler, and the drafted Firestore rules.
const fs = require("fs"), path = require("path");
const PS = require("../prove-stream.js");
const R = []; const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !why ? "" : " :: " + why}`); R.push(!!ok); };
const K = (name, x, y, score = 0.9) => ({ name, x, y, score });
function body(cx, cy, s = 1, faceScore = 0.9) {
  return [K("nose", cx, cy, faceScore), K("left_eye", cx - 14 * s, cy - 12 * s, faceScore), K("right_eye", cx + 14 * s, cy - 12 * s, faceScore),
    K("left_ear", cx - 30 * s, cy - 5 * s, faceScore), K("right_ear", cx + 30 * s, cy - 5 * s, faceScore),
    K("left_shoulder", cx - 75 * s, cy + 95 * s), K("right_shoulder", cx + 75 * s, cy + 95 * s), K("left_hip", cx - 55 * s, cy + 260 * s), K("right_hip", cx + 55 * s, cy + 260 * s)];
}
const inside = (c, k, m = 0) => Math.hypot(k.x - c.x, k.y - c.y) + m <= c.r;
let allIn = true, n = 0;
for (const s of [0.5, 1, 1.6]) for (let cx = 120; cx <= 1160; cx += 130) for (let cy = 120; cy <= 420; cy += 75) {
  const kps = body(cx, cy, s), c = PS.coverFor(kps, 1280, 720); n++;
  if (!c) { allIn = false; continue; }
  for (const k of kps.slice(0, 5)) if (!inside(c, k, 60 * s * 0.5)) allIn = false;
}
check("cover holds every face point + half a head width (" + n + " poses)", allIn);
check("no keypoints -> no cover (blanket)", PS.coverFor([], 1280, 720) === null && PS.coverFor(null, 1280, 720) === null);
check("all keypoints low confidence -> no cover (blanket)", PS.coverFor(body(640, 300, 1, 0.05).map((k) => Object.assign({}, k, { score: 0.05 })), 1280, 720) === null);
const g = PS.createGate({ lockFrames: 2 }); const c1 = { x: 100, y: 100, r: 80 };
const a = g.step(c1), b = g.step(c1), m = g.step(null), d1 = g.step(c1), d2 = g.step({ x: 120, y: 100, r: 40 });
check("gate: first good frame blankets, second shows the cover, a miss blankets at once and must re-lock", a.mode === "blanket" && b.mode === "cover" && m.mode === "blanket" && d1.mode === "blanket" && d2.mode === "cover");
const code = PS.genCode(); check("codes: 5 chars, no 0/O/1/I; ?watch= parsed", PS.isValidCode(code) && !/[01OI]/.test(code) && PS.watchCodeFromUrl("?watch=" + code.toLowerCase()) === code && PS.watchCodeFromUrl("?watch=OOOOO") === "");
check("watch link points at /prove.html", PS.watchLink("ABCDE") === "https://www.zabbadat.com/prove.html?watch=ABCDE");
check("cover choice: a Brand Profile Picture pick is the cover; no pick, default logo or signed out -> the Zabbadat logo; account photo / unsafe URLs never",
  PS.coverChoice({ uid: "u" }, "/za-honey-tile.png").kind === "bpp" && [PS.coverChoice({ uid: "u" }, ""), PS.coverChoice({ uid: "u" }, PS.P.logo), PS.coverChoice(null, "/za-honey-tile.png")].every((c) => c.kind === "logo")
  && PS.coverChoice({ uid: "u", photoURL: "https://lh3.googleusercontent.com/a/x" }, "https://lh3.googleusercontent.com/a/x").kind === "logo" && PS.coverChoice({ uid: "u" }, "javascript:alert(1)").kind === "logo");
check("clock format: 0 -> 00:00, 65 s -> 01:05, 1 h 2 m 3 s -> 1:02:03", PS.fmtClock(0) === "00:00" && PS.fmtClock(65000) === "01:05" && PS.fmtClock(3723000) === "1:02:03");
check("any-action label, single action", PS.actionLabel() === "Any real action" && PS.ACTIONS.length === 1 && PS.ACTIONS[0].id === "any");
(async () => {
  if (typeof BroadcastChannel === "function") {
    const A = PS.localSig("zab-prove-test"), B = PS.localSig("zab-prove-test"); let seen = null;
    A.watchPeers("ABCDE", 0, "s", (l) => { if (l.length) seen = l; });
    await A.setCaster("ABCDE", "0", { uid: "u", live: true, sid: "s", facing: "user", updatedAt: A.ts() });
    await B.createPeer("ABCDE", "p1", { seat: 0, sid: "s", offer: "v=0 x", vIce: [], cIce: [] });
    await B.updatePeer("ABCDE", "p1", { vIce: B.append("c1") });
    await new Promise((r) => setTimeout(r, 120));
    check("local signaling: viewer's peer + ICE reach the caster tab", seen && seen[0].id === "p1" && seen[0].data.vIce.join() === "c1");
    A.close(); B.close();
  }
  const root = path.join(__dirname, ".."), page = fs.readFileSync(path.join(root, "prove.html"), "utf8"), idx = fs.readFileSync(path.join(root, "index.html"), "utf8"), js = fs.readFileSync(path.join(root, "prove-stream.js"), "utf8"), rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
  // hero + entry
  const hero = idx.slice(idx.indexOf('<div class="zh-title" id="zhTitle">'), idx.indexOf('<div class="zh-proof-row"'));
  check("hero (#zhTitle): eyebrow, the ONE h1 'where real movement resides', tagline, icon band; no button, and the proof statement is not a second h1", /<h1>Zabbadat — health equity, gamified wellness, and where real movement resides<\/h1>/.test(hero) && /<p class="zh-sub">Track &amp; promote your movement — build your brand<\/p>/.test(hero) && /zh-logo-band/.test(hero) && !/<button/.test(hero) && !/proveBtn/.test(hero) && (idx.match(/<h1[\s>]/g) || []).length === 1);
  const row = idx.slice(idx.indexOf('<div class="zh-proof-row"'), idx.indexOf('<section class="zh-prove-section"'));
  check("two-column row sits right after the icon band: LEFT the brand profile picture button, RIGHT 'Proof of humanity, non-AI' (a <p>, not an h1) with 'Proof of any action' under it", idx.indexOf('id="zhLogoSlot"') < idx.indexOf('id="proofRow"') && row.indexOf('id="proofPicBtn"') < row.indexOf('id="proofHead"') && /<p class="zh-proof-head" id="proofHead">Proof of humanity, non-AI<\/p>/.test(row) && /<p class="zh-proof-sub" id="proofSub">Proof of any action<\/p>/.test(row));
  check("full-screen picture view: role=dialog aria-modal, labelled by the statement, Close button, statement overlaid; Esc / tap-outside / Close close it; focus goes to Close and returns", /id="proofFs" role="dialog" aria-modal="true" aria-labelledby="proofFsHead"/.test(row) && /id="proofFsClose" aria-label="Close full-screen picture"/.test(row) && /<figcaption class="proof-fs-text">/.test(row) && /e\.key === "Escape"/.test(idx) && /closest\("\.proof-fs-fig"\)\) close\(\)/.test(idx) && /closeB\.focus\(\)/.test(idx) && /back\.focus/.test(idx));
  check("the row's picture is pfp.js pictureSrc() (Brand Profile Picture pick) with the Zabbadat logo default", /window\.ZabPfp\.pictureSrc\(\)/.test(idx) && /src="\/zd-square\.png"/.test(row));
  const sec = idx.slice(idx.indexOf('<section class="zh-prove-section"'), idx.indexOf('<p class="home-dict" id="homeDict">'));
  check("the prove non-AI section sits directly below the icon band and directly above p#homeDict, with the button 'Press prove non-AI' and a hint line", idx.indexOf('id="zhLogoSlot"') < idx.indexOf('id="proveSection"') && /<\/section>\s*$/.test(sec) && /<button class="btn zh-prove" id="proveBtn" type="button">Press prove non-AI<\/button>/.test(sec) && /id="proveHint">Go live doing any real action/.test(sec));
  const h = idx.slice(idx.indexOf('$("proveBtn").onclick'), idx.indexOf("\nfunction renderTutHistory()"));
  check("handler: not push-up specific (no heroGo, startPush or pushStartBtn); same requireSignIn gate with Practice; goes to /prove.html?start=1", !/heroGo|startPush|pushStartBtn/.test(h) && /requireSignIn\("prove", go, \{ practice: true \}\)/.test(h) && /\/prove\.html\?start=1/.test(h));
  // page
  const host = page.slice(page.indexOf('<section id="proofHost">'), page.indexOf('<section id="proofWatch"'));
  check("page: the streamer section has no live camera <video>; only the covered canvas", /<canvas id="proofOut"/.test(host) && !/<video/.test(host));
  check("page: sends only the output canvas (captureStream); raw video stays detached", /S\.out\.captureStream\(/.test(js) && !/appendChild\(v\)/.test(js) && !/appendChild\(S\.vid\)/.test(js));
  check("page: label 'Show any real action', Go live, consent gates Go live, full screen from the tap with the cover on screen before the camera resolves", /id="proveLabel">Show any real action</.test(page) && /id="proofLiveBtn"[^>]*>Go live</.test(page) && /id="proofConsent"/.test(page) && /proofConsent/.test(js)
    && (() => { const i = js.indexOf("async function startCamera"), gu = js.indexOf("getUserMedia", i), f = js.indexOf("setFs(true)", i), c = js.indexOf('compose("blanket"', i); return i > 0 && f > 0 && f < gu && c > 0 && c < gu; })());
  check("page: Go live needs sign-in (signed-out visitors can preview only)", /Sign in on the home page to go live/.test(js) && /S\.user && S\.user\.uid/.test(js));
  check("page: preview build is noindex; hero text on the page is the same headline and subline", /name="robots" content="noindex/.test(page) && /<h1 id="proofTitle">Proof of humanity, non-AI<\/h1>/.test(page) && /<p class="sub">Proof of any action<\/p>/.test(page));
  check("YouTube lane stays off: no YouTube, WHIP, relay or Pona strings in the new stream code or page", !/youtube|whip|rtmp|pona/i.test(js.replace(/Derived from the Pona prototype[^\n]*\n|Dropped from the Pona build[^\n]*\n|\(unchanged from Pona\)/g, "").replace(/the YouTube mode \(the YouTube lane stays off\)/, "")) && !/youtube|whip|rtmp|pona/i.test(page));
  check("cover source is pfp.js pictureSrc() (Brand Profile Picture, then logo); the account photo is never read", /L\.pictureSrc\(\)/.test(js) && !/photoUrl|photoURL/.test(js) && /\/bpp\.js/.test(page) && /ZabBpp\.onUser\(u, bppFs\)/.test(page));
  check("Firebase only imports from the same gstatic version as the home page; no stream key or relay anywhere", !/stream ?key\s*[:=]/i.test(js + page) && /firebasejs\/11\.0\.2/.test(page));
  // rules
  const i = rules.indexOf("match /proofLive/{code}");
  check("rules: proofLive drafted before the deny-all catch-all, action must be 'any'", i > 0 && i < rules.indexOf("match /{document=**}") && /pr\(\)\.action in \['any'\]/.test(rules) && !/'exercise'/.test(rules.slice(i)));
  check("brand spelled Zabbadat only", !/Zabadat|ZabbaDat(?!\b)/.test(page));
  console.log("\n" + R.filter(Boolean).length + "/" + R.length + " passed"); process.exit(R.every(Boolean) ? 0 : 1);
})();
