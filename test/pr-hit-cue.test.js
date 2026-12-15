// "New PR hit." cue (owner, Dec 10): spoken once per set / session, on the first check where the live value strictly
// exceeds the signed-in device record (zab-pr.js). No previous record: silent. Existing PR lines unchanged.
const fs = require("fs"), path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const PR = require("../zab-pr.js"), html = read("index.html"), sq = read("squat-page.js"), lb = read("limbo-page.js"), plank = read("plank-session.js");
const R = []; const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };

check("line is exactly 'New PR hit.'", PR.NEW_PR_HIT_LINE === "New PR hit.");
{
  const out = []; const say = (t) => out.push(t);
  const c = PR.createHitCue();
  c.reset(0);
  check("no previous record: never speaks", c.check(1e9, say) === false && out.length === 0);
  c.reset(30000);
  check("equal to the record: no cue", c.check(30000, say) === false);
  check("first value above the record: cue once", c.check(30001, say) === true && out.length === 1 && out[0] === "New PR hit.");
  check("later values in the same set: no repeat", c.check(40000, say) === false && out.length === 1);
  c.reset(30000);
  check("new set resets the once-per-set guard", c.check(31000, say) === true && out.length === 2);
}
check("existing end-of-set PR-ZAB line unchanged", /G\.plankSpeak\("New personal record hit, one ZAB earned"\);/.test(html));
check("cue uses the shared plankSpeak queue (no new TTS)", /prHitCheck\(move, value\).*G\.plankSpeak\(line\)/.test(html) && /function prHitCheck\(reps\) \{ try \{ if \(prHitCue\) prHitCue\.check\(reps, speak\); \}/.test(sq) && /function prHitCheck\(ms\) \{ try \{ if \(prHitCue\) prHitCue\.check\(ms, speak\); \}/.test(lb));
check("plank: live good-form tick + credited end, reset per hold", /r\.phase === "holding" && r\.frame === "ok"\) typeof prHitCheck === "function" && prHitCheck\("plank", r\.ms\)/.test(html) && /if \(r\.ms > 0\) typeof prHitCheck === "function" && prHitCheck\("plank", r\.ms\);/.test(html) && (html.match(/typeof prHitReset === "function" && prHitReset\("plank"\)/g) || []).length === 2);
check("push-ups, TUT (long set), two-minute challenge, live walk, breath wired", /prHitCheck\("pushups", pushState\.reps\)/.test(html) && /prHitCheck\("tut", now\)/.test(html) && /prHitCheck\("challenge", pushChallenge\.state\(\)\.heldMs\)/.test(html) && /prHitCheck\("walk", walkSession\.steps\(st\)\)/.test(html) && /prHitCheck\("breath", rec\.minutes\)/.test(html));
check("Gyatt squats and solo limbo wired", /prHitCheck\(r\.reps\)/.test(sq) && /prHitReset\(\);/.test(sq) && /prHitCheck\(r\.underMs\)/.test(lb) && /prHitReset\(\);/.test(lb));
check("early-end values (Dec 14 false-end fix: bad 5000, miss 4000, gap 1000; knee 140 unchanged)", /kneeAngle: 140,/.test(plank) && /badMs: 5000,/.test(plank) && /missMs: 4000,/.test(plank) && /gapMs: 1000,/.test(plank));
const bad = R.filter((x) => !x).length; console.log(`\n${R.length - bad}/${R.length} passed`); process.exit(bad ? 1 : 0);
