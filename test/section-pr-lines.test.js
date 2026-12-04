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
const m = /function paintSectionRecords\(\) \{[\s\S]*?\n\}\n(?=loadGlbRecord)/.exec(html); check("paintSectionRecords found", !!m);
function run(state) {
  const els = {}; ["pushSetsRecordLine", "twoMinRecordLine", "sqRecordLine", "walkRecordLine", "breathRecordLine"].forEach((id) => { els[id] = { hidden: true, textContent: "" }; });
  const store = { m: state.store || {}, getItem(k) { return k in this.m ? this.m[k] : null; }, setItem(k, v) { this.m[k] = String(v); } };
  const f = new Function("$", "window", "currentUser", "pushState", "pushMode", "prGet", m[0] + "; return paintSectionRecords;");
  const u = state.uid ? { uid: state.uid } : null;
  f((id) => els[id], { ZabPr: PR }, u, state.pushState || { running: false, finished: false }, state.mode || "long", (mv) => PR.get(store, mv, state.uid))();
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

// Wiring and untouched pieces
check("lines repaint on auth change, mode change/render, and every PR update", /showUser\(u\); zabOnUser\(u\);[^\n]*\n\s*onAuthStateChanged\(auth, \(\) => \{ if \(typeof paintSectionRecords === "function"\) paintSectionRecords\(\); \}\);/.test(html) && /paintPushTutRecord\(\);\s*if \(typeof paintSectionRecords === "function"\) paintSectionRecords\(\);\s*\}/.test(html) && /if \(r && typeof paintSectionRecords === "function"\) paintSectionRecords\(\); return r;/.test(html));
check("existing displays still present", ["pushTutRecordLine", "lbRecordLine", "plankBest", "glbRecordVal", "battleRecordVal"].every((id) => html.includes('id="' + id + '"')));
check("Push Press TUT line logic unchanged", /el\.hidden = !long \|\| running;/.test(html) && /window\.ZabPr\.yourRecordLine\(ms\)/.test(html));
check("spoken lines unchanged", /PR hit, one ZAB earned/.test(html) && /New record. Plus one ZAB/.test(read("limbo-squat-session.js")));
check("plank cue not added here", !/Hold steady, plank initiated/.test(html + read("plank-session.js")));
check("no font-size added for the new lines", !/#(pushSetsRecordLine|twoMinRecordLine|sqRecordLine|walkRecordLine|breathRecordLine|stepsRecordLine)[^{]*\{[^}]*font/.test(html));
check("zab-pr.js still has no network / Firestore", !/fetch\(|firestore|collection\(/i.test(prSrc.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")));
const bad = R.filter((x) => !x).length; console.log(`\n${R.length - bad}/${R.length} passed`); process.exit(bad ? 1 : 0);
