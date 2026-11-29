// Today's Hide breath gate: hunt stays locked until Breath Equity is started.
const fs = require("fs");
const path = require("path");
const H = require("../hide-daily.js");

const R = [];
const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const src = fs.readFileSync(path.join(root, "hide-daily.js"), "utf8");
const cooling = fs.readFileSync(path.join(root, "cooling-box.js"), "utf8");
const LINE = "Start your breath first. Tap Breathe under the picture. Then the hunt unlocks.";

function memStore() {
  return {
    _d: {},
    getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
    setItem(k, v) { this._d[k] = String(v); },
    removeItem(k) { delete this._d[k]; }
  };
}

check("GATE_LINE is the exact on-screen and spoken prompt", H.GATE_LINE === LINE);
check("the prompt sits on the picture, before play",
  /id="todaysHideStage"[\s\S]*id="todaysHideGate"[\s\S]*<\/div>\s*<div class="th-row">/.test(html) &&
  html.includes(`id="todaysHideGate"`) &&
  html.includes(`>${LINE}</p>`));
check("the prompt names the Breathe dial under the picture, then says the hunt unlocks",
  /Start your breath first/.test(LINE) &&
  /Tap Breathe under the picture/.test(LINE) &&
  /Then the hunt unlocks\./.test(LINE) &&
  LINE.indexOf("Start your breath first") < LINE.indexOf("Tap Breathe under the picture") &&
  LINE.indexOf("Tap Breathe under the picture") < LINE.indexOf("Then the hunt unlocks"));
check("the overlay is styled on the picture, not as a larger heading than the daily line",
  /#todays-hide \.th-gate \{/.test(html) &&
  /#todays-hide \.th-gate \{[^}]*position: absolute/.test(html) &&
  /#todays-hide \.th-gate \{[^}]*font-size: 1\.02rem/.test(html));

check("the hunt starts locked", H.isHuntOpen() === false && H.isHuntOpen("2026-12-02", memStore()) === false);

const st = memStore();
H.lockHunt("2026-12-02", st);
check("locked before breath: no gate key and isHuntOpen is false",
  H.isHuntOpen("2026-12-02", st) === false && st.getItem("zd.hide.breath:2026-12-02") == null);

H.unlockHunt("2026-12-02", st);
check("unlocked after breath is started for that teaser day",
  H.isHuntOpen("2026-12-02", st) === true && st.getItem("zd.hide.breath:2026-12-02") === "1");
check("a different teaser day stays locked until breath is started",
  H.isHuntOpen("2026-12-03", st) === false);
H.lockHunt("2026-12-02", st);
check("lockHunt clears the day so tests can re-lock", H.isHuntOpen("2026-12-02", st) === false);

check("taps cannot score while locked: guess returns before looks or fairHit",
  /function guess\(cx, cy\) \{\s*if \(solved\) return;\s*if \(!huntOpen\) \{ blockPlay\(\); return; \}/.test(src));
check("hint is also gated until breath starts",
  /function hint\(it\) \{\s*it = it \|\| selected;\s*if \(!solved && !huntOpen\) \{ blockPlay\(\); return; \}/.test(src));
check("blockPlay shows the exact line and speaks it",
  /function blockPlay\(\) \{\s*setMsg\(GATE_LINE\);\s*speakGate\(\);/.test(src));
check("spoken line uses the existing ZabbadatGetSet.enqueueSpeak helper",
  /ZabbadatGetSet/.test(src) &&
  /GS\.enqueueSpeak\(GATE_LINE\)/.test(src) &&
  src.indexOf("enqueueSpeak(GATE_LINE)") > 0);
check("starting Breath Equity dispatches zabbadat-breath-started, and Hide unlocks on that event",
  /sessionOn = true;[\s\S]*zabbadat-breath-started/.test(cooling) &&
  /addEventListener\("zabbadat-breath-started"/.test(src) &&
  /unlockHunt\(dayKey/.test(src));
check("unlock is stored per teaser day in sessionStorage, not in the manifest or picture files",
  /GATE_PREFIX/.test(src) &&
  /sessionStorage/.test(src) &&
  !fs.readFileSync(path.join(root, "hide/manifest.json"), "utf8").includes("GATE_LINE") &&
  src.indexOf("manifest.json") > 0);
check("module still does not touch pfp, camera, auth, Firebase, or Netlify config",
  !/pfp\.js|ZabPfp|signInWith|firebase|netlify\.toml|firestore/.test(src));

const ok = R.every(Boolean);
console.log((ok ? "OK" : "NOT OK") + "  " + R.filter(Boolean).length + " passed, " + (R.length - R.filter(Boolean).length) + " failed");
process.exit(ok ? 0 : 1);
