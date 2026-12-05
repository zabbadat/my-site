// Written "Your record: ..." line inside each section (Dec 3), signed in only. Data: existing zab-pr.js device store; daily steps from the user's own dailySteps (lifetime-dash.js bestDaySteps).
// No Washers record. Existing record displays, spoken lines and the plank cue stay as they were.
const fs = require("fs"), path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const PR = require("../zab-pr.js"), D = require("../lifetime-dash.js"), html = read("index.html"), prSrc = read("zab-pr.js");
const R = []; const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
const L = PR.sectionRecordLine;

check("OG push-ups text", L("pushups", 42) === "Your record: 42 push-ups" && L("pushups", 1) === "Your record: 1 push-up");
check("Gyatt squats text", L("squats", 30) === "Your record: 30 Gyatt squats" && L("squats", 1) === "Your record: 1 Gyatt squat");
check("two-minute challenge text (m:ss)", L("challenge", 102000) === "Your record: 1:42" && L("challenge", 120000) === "Your record: 2:00");
check("walk text", L("walk", 3456) === "Your record: 3,456 steps" && L("walk", 1) === "Your record: 1 step");
check("breath text", L("breath", 5) === "Your record: 5 minutes" && L("breath", 1) === "Your record: 1 minute");
check("daily steps text", L("daySteps", 12345) === "Your record: 12,345 steps in a day");
check("no record: shared placeholder, same as the existing lines", ["pushups", "squats", "challenge", "walk", "breath", "daySteps"].every((m) => L(m, 0) === PR.NO_RECORD_YET && L(m, undefined) === "No record yet — be the first."));
check("no Washers record", L("washers", 5) === "" && !PR.MOVES.washers && !/id="washers\w*Record/i.test(html) && !/washers[^\n]{0,40}sectionRecordLine/i.test(html));
check("MOVES unchanged (no new stored move; daily steps reuse dailySteps)", Object.keys(PR.MOVES).join() === "limbo,plank,pushups,tut,squats,challenge,walk,breath");

// Elements sit inside the right section
const sect = (id) => { const i = html.indexOf('id="' + id + '"'); const j = html.indexOf("<section", i + 1); return html.slice(i, j < 0 ? undefined : j); };
const within = (secId, elId) => sect(secId).includes('id="' + elId + '"');
check("OG push-up + two-minute lines are in #push", within("push", "pushSetsRecordLine") && within("push", "twoMinRecordLine"));
check("push-up line sits right after the Push Press TUT line; two-min line right after the challenge note", /id="pushTutRecordLine"[^\n]*\n\s*<p class="note" id="pushSetsRecordLine"/.test(html) && /id="challengeNote"[^\n]*\n\s*<p class="note" id="twoMinRecordLine"/.test(html));
check("Gyatt squats line is in #squats", within("squats", "sqRecordLine") && !/id="lbRecordLine"[^\n]*sq/.test(html));
check("walk + daily steps lines are in #steps", within("steps", "walkRecordLine") && within("steps", "stepsRecordLine"));
check("walk line is under 'Live walk sessions'; daily line is right under the steps HUD", /Live walk sessions<\/h3>\s*<p class="lead" id="walkLead">[^\n]*\n\s*<p class="note" id="walkRecordLine"/.test(html) && /id="walkSteps">0<\/b><span>Session steps<\/span><\/div>\s*<\/div>\s*<p class="note" id="stepsRecordLine"/.test(html));
check("breath line is in #cooling-box", within("cooling-box", "breathRecordLine"));
check("new lines start hidden", ["pushSetsRecordLine", "twoMinRecordLine", "sqRecordLine", "walkRecordLine", "breathRecordLine", "stepsRecordLine"].every((id) => new RegExp('id="' + id + '"[^>]*hidden').test(html)));

// Behaviour: run paintSectionRecords against a fake DOM + store
const m = /function paintSectionRecords\(\) \{[\s\S]*?\n\}\n(?=\/\/ "Your record" on each running clock face)/.exec(html); check("paintSectionRecords found", !!m);
function run(state) {
  const els = {}; ["pushSetsRecordLine", "twoMinRecordLine", "sqRecordLine", "walkRecordLine", "breathRecordLine"].forEach((id) => { els[id] = { hidden: true, textContent: "" }; });
  const store = { m: state.store || {}, getItem(k) { return k in this.m ? this.m[k] : null; }, setItem(k, v) { this.m[k] = String(v); } };
  const f = new Function("$", "window", "currentUser", "pushState", "pushMode", "prGet", "paintHudRecords", m[0] + "; return paintSectionRecords;");
  const u = state.uid ? { uid: state.uid } : null;
  f((id) => els[id], { ZabPr: PR }, u, state.pushState || { running: false, finished: false }, state.mode || "long", (mv) => PR.get(store, mv, state.uid), () => {})();
  return els;
}
const st = { "zabPushupsBestReps.u1": "42", "zabSquatsBestReps.u1": "30", "zabTwoMinBestMs.u1": "102000", "zabWalkBestSteps.u1": "3456", "zabBreathBestMin.u1": "5" };
let e = run({ uid: "u1", store: st, mode: "sets" });
check("signed in, OG push-ups mode: push-up line shown, two-min line hidden", e.pushSetsRecordLine.hidden === false && e.pushSetsRecordLine.textContent === "Your record: 42 push-ups" && e.twoMinRecordLine.hidden === true);
check("signed in: squats, walk, breath lines shown with their own record", e.sqRecordLine.textContent === "Your record: 30 Gyatt squats" && e.walkRecordLine.textContent === "Your record: 3,456 steps" && e.breathRecordLine.textContent === "Your record: 5 minutes" && !e.sqRecordLine.hidden && !e.walkRecordLine.hidden && !e.breathRecordLine.hidden);
e = run({ uid: "u1", store: st, mode: "challenge" });
check("two-minute challenge mode: its own line shown, push-up line hidden", e.twoMinRecordLine.hidden === false && e.twoMinRecordLine.textContent === "Your record: 1:42" && e.pushSetsRecordLine.hidden === true);
e = run({ uid: "u1", store: st, mode: "long" });
check("Push Press TUT mode: neither new push line shows (its own #pushTutRecordLine is untouched)", e.pushSetsRecordLine.hidden && e.twoMinRecordLine.hidden);
e = run({ uid: "u1", store: st, mode: "sets", pushState: { running: true, finished: false } });
check("hidden while a set is running", e.pushSetsRecordLine.hidden === true);
e = run({ uid: "u1", store: {}, mode: "sets" });
check("signed in, no record yet: placeholder", e.pushSetsRecordLine.textContent === "No record yet — be the first." && e.sqRecordLine.textContent === "No record yet — be the first.");
e = run({ uid: "", store: st, mode: "sets" });
check("signed out: every new line hidden, nothing painted (no one else's record)", Object.keys(e).every((k) => e[k].hidden === true && e[k].textContent === ""));
e = run({ uid: "u2", store: st, mode: "sets" });
check("another user's record on the device is not shown (per uid)", e.pushSetsRecordLine.textContent === "No record yet — be the first.");

// Per-exercise: only that exercise's own record
const stOnlyWalk = { "zabWalkBestSteps.u1": "900" }; e = run({ uid: "u1", store: stOnlyWalk, mode: "sets" });
check("each section shows only its own PR", e.walkRecordLine.textContent === "Your record: 900 steps" && e.sqRecordLine.textContent === PR.NO_RECORD_YET && e.breathRecordLine.textContent === PR.NO_RECORD_YET);

// Daily steps: most steps in a day from the user's own dailySteps docs
const rows = [{ uid: "u1", date: "2026-12-01", steps: 8000 }, { uid: "u1", date: "2026-12-02", steps: 14250 }, { uid: "u1", date: "2026-12-03", steps: 5000 }, { uid: "other", date: "2026-12-02", steps: 99999 }];
check("daily steps best = largest single day (own docs only)", D.summarize({ signedIn: true, uid: "u1", daily: rows, today: "2026-12-03" }).bests.steps.steps === 14250);
check("daily steps painted from the dashboard, only once loaded and signed in",
  /paintStepsRecord\(dashState\.dailyReady \? \(sum\.bests && sum\.bests\.steps \? sum\.bests\.steps\.steps : 0\) : null\)/.test(html) && /paintStepsRecord\(null\);\s*paintMiniDash\(\);\s*return;/.test(html) && /dashState\.daily = rows; dashState\.dailyReady = true;/.test(html)
  && /window\.ZabPr\.sectionRecordLine\("daySteps", best\)/.test(html));
check("daily steps uses dailySteps where uid == signed-in uid", /query\(collection\(db, "dailySteps"\), where\("uid", "==", u\.uid\)\)/.test(html));

// ---- Your record on each running clock face ----
check("hud values: clocks as m:ss, counts with a unit, none when no record", PR.hudRecordValue("tut", 95000) === "1:35" && PR.hudRecordValue("tut", 125000) === "2:05" && PR.hudRecordValue("plank", 61000) === "1:01" && PR.hudRecordValue("limbo", 47000) === "0:47" && PR.hudRecordValue("pushups", 42) === "42 push-ups" && PR.hudRecordValue("squats", 30) === "30 squats" && PR.hudRecordValue("breath", 5) === "5 min" && PR.hudRecordValue("tut", 0) === "");
check("TUT record is not capped at 1:20 (full session time)", PR.hudRecordValue("tut", 200000) === "3:20");
check("no clock-face value for the two-minute challenge or Washers", PR.hudRecordValue("challenge", 90000) === "" && PR.hudRecordValue("washers", 5) === "");
const inStrip = (stripId, recId) => { const i = html.indexOf('class="arcade-strip" id="' + stripId + '"'); const e = html.indexOf('id="' + recId + '"', i); return i > 0 && e > i && e - i < 1500 && !/<canvas|<video/.test(html.slice(i, e)); };
check("each clock strip carries its own Your record row (push camera, squats, limbo, plank, breath hold)", inStrip("camHud", "camHudRecord") && inStrip("sqHud", "sqHudRecord") && inStrip("lbHud", "lbHudRecord") && inStrip("plankHud", "plankHudRecord") && inStrip("coolingHoldStrip", "coolingHoldRecord"));
check("breath also shows it under the running #coolingClock", /id="coolingClock" hidden>0:00<\/p>\s*<p class="cooling-record" id="coolingClockRecord" hidden>/.test(html));
check("label reads 'Your record'", (html.match(/<span class="arcade-pr-lbl">Your record<\/span>/g) || []).length === 6);
check("record row is hidden until painted; existing clock cells are kept inside .arcade-cells", ["camHudRecord", "sqHudRecord", "lbHudRecord", "plankHudRecord", "coolingHoldRecord", "coolingClockRecord"].every((id) => new RegExp('id="' + id + '" hidden').test(html)) && /<div class="arcade-cells">\s*<div class="arcade-cell"><span class="arcade-num" id="camHudReps">0<\/span>/.test(html));
check("no two-minute record on the countdown: push clock maps only long->tut, sets->pushups", /put\("camHudRecord", mode === "long" \? "tut" : mode === "sets" \? "pushups" : "", true\)/.test(html));
check("no Washers clock record", !/washers\w*HudRecord|washersStrip\w*Record/i.test(html) && !/put\("[a-z]*[Ww]asher/.test(html));
check("no wrap number added", !/wrap/i.test(html.slice(html.indexOf("function paintHudRecords"), html.indexOf("function paintHudRecords") + 1600)));
check("no new font-size on clock numbers; record text is its own small class", !/\.arcade-num\{[^}]*font-size:(2[5-9]|[3-9]\d)px/.test(html) && /\.arcade-pr-val\{font-size:\.6rem/.test(html));
check("repaints with the clock showing/hiding, sign-in and each PR update", /setInterval\(paintHudRecords, 1000\)/.test(html) && /\n  paintHudRecords\(\);\n\}/.test(html));

// behaviour of paintHudRecords on a fake DOM
const hm = /function paintHudRecords\(\) \{[\s\S]*?\n\}\n(?=if \(typeof setInterval)/.exec(html); check("paintHudRecords found", !!hm);
function runHud(o) {
  const ids = ["camHudRecord", "sqHudRecord", "lbHudRecord", "plankHudRecord", "coolingHoldRecord", "coolingClockRecord"], els = {};
  ids.forEach((id) => { const v = { textContent: "" }; els[id] = { hidden: true, v, querySelector: () => v }; });
  els.coolingClock = { hidden: o.clockHidden !== false };
  const store = { m: o.store || {}, getItem(k) { return k in this.m ? this.m[k] : null } };
  new Function("$", "window", "currentUser", "pushMode", "prGet", hm[0] + "; paintHudRecords();")((id) => els[id], { ZabPr: PR }, o.uid ? { uid: o.uid } : null, o.mode || "long", (mv) => PR.get(store, mv, o.uid));
  return els;
}
const big = { "zabTutBestMs.u1": "200000", "zabPushupsBestReps.u1": "42", "zabSquatsBestReps.u1": "30", "zabLimboBestMs.u1": "47000", "zabPlankBestMs.u1": "61000", "zabBreathBestMin.u1": "5", "zabTwoMinBestMs.u1": "90000" };
let h = runHud({ uid: "u1", store: big, mode: "long", clockHidden: false });
check("Push Press TUT mode: push clock shows the TUT record (3:20, past 1:20) and not the push-up record", !h.camHudRecord.hidden && h.camHudRecord.v.textContent === "3:20");
check("squats / limbo / plank / breath clocks show their own record", h.sqHudRecord.v.textContent === "30 squats" && h.lbHudRecord.v.textContent === "0:47" && h.plankHudRecord.v.textContent === "1:01" && h.coolingHoldRecord.v.textContent === "5 min" && h.coolingClockRecord.v.textContent === "5 min" && !h.coolingClockRecord.hidden);
h = runHud({ uid: "u1", store: big, mode: "sets" });
check("OG push-ups mode: push clock shows the push-up record", h.camHudRecord.v.textContent === "42 push-ups" && !h.camHudRecord.hidden);
h = runHud({ uid: "u1", store: big, mode: "challenge" });
check("two-minute countdown: no record on the clock", h.camHudRecord.hidden === true && h.camHudRecord.v.textContent === "");
h = runHud({ uid: "u1", store: big, mode: "long" });
check("breath running-clock line follows #coolingClock (hidden when the clock is hidden)", h.coolingClockRecord.hidden === true);
h = runHud({ uid: "", store: big, mode: "long", clockHidden: false });
check("signed out: no record on any clock", Object.keys(h).filter((k) => /Record$/.test(k)).every((k) => h[k].hidden === true && h[k].v.textContent === ""));
h = runHud({ uid: "u1", store: {}, mode: "long", clockHidden: false });
check("no record yet: nothing to beat, rows stay hidden", Object.keys(h).filter((k) => /Record$/.test(k)).every((k) => h[k].hidden === true));

// ---- spoken lines ----
const gs = read("get-set.js"), G = require("../get-set.js");
check("threshold line (Push Press TUT only): 'Push Press TUT set complete, one Zab earned.'", G.TUT_EXECUTED_LINE === "Push Press TUT set complete, one Zab earned." && /var TUT_EXECUTED_LINE = "Push Press TUT set complete, one Zab earned\.";/.test(gs));
check("threshold line is not the PR line and the PR line is not the threshold line", G.TUT_EXECUTED_LINE !== "New personal record hit, one ZAB earned" && /G\.plankSpeak\("New personal record hit, one ZAB earned"\)/.test(html) && !/TUT_EXECUTED_LINE[^\n]*New personal record hit/.test(gs));
check("PR-beat spoken line is exactly 'New personal record hit, one ZAB earned' (PR line and ZAB line in one utterance)", /G\.plankSpeak\("New personal record hit, one ZAB earned"\);/.test(html) && !/plankSpeak\("New PR hit"\)/.test(html));
check("the credit confirmation after the TUT credit is text only (not spoken), so nothing is said twice", /z \+= " Push TUT press complete, 1 ZAB earned\."/.test(html) && !/(plankSpeak|enqueueSpeak|speakAndWait|\.say)\([^)]*Push TUT press complete/.test(html));

// Wiring and untouched pieces
check("lines repaint on auth change, mode change/render, and every PR update", /showUser\(u\); zabOnUser\(u\);[^\n]*\n\s*onAuthStateChanged\(auth, \(\) => \{ if \(typeof paintSectionRecords === "function"\) paintSectionRecords\(\); \}\);/.test(html) && /paintPushTutRecord\(\);\s*if \(typeof paintSectionRecords === "function"\) paintSectionRecords\(\);\s*\}/.test(html) && /if \(r && typeof paintSectionRecords === "function"\) paintSectionRecords\(\); return r;/.test(html));
check("existing displays still present", ["pushTutRecordLine", "lbRecordLine", "plankBest", "glbRecordVal", "battleRecordVal"].every((id) => html.includes('id="' + id + '"')));
check("Push Press TUT line logic unchanged", /el\.hidden = !long \|\| running;/.test(html) && /window\.ZabPr\.yourRecordLine\(ms\)/.test(html));
check("limbo bonus line unchanged (separate limbo-session line)", /New record\. Plus one ZAB/.test(read("limbo-squat-session.js")));
check("plank cue not added here", !/Hold steady, plank initiated/.test(html + read("plank-session.js")));
check("no font-size added for the new lines", !/#(pushSetsRecordLine|twoMinRecordLine|sqRecordLine|walkRecordLine|breathRecordLine|stepsRecordLine)[^{]*\{[^}]*font/.test(html));
check("zab-pr.js still has no network / Firestore", !/fetch\(|firestore|collection\(/i.test(prSrc.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")));
const bad = R.filter((x) => !x).length; console.log(`\n${R.length - bad}/${R.length} passed`); process.exit(bad ? 1 : 0);
