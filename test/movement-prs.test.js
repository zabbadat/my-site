// Personal records for every movement (Dec 2): per signed-in user, this device only (zab-pr.js).
// Most stay silent (no scoreboard). On-screen exceptions: Limbo / Plank Battles "Record to beat", and Push Press TUT Set "Your record".
// Device PRs stay local (zab-pr.js). PR ZAB is server-side only (test/pr-zab.test.js): zabPrBest vs the verified session, not this store.
const fs = require("fs"), path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const PR = require("../zab-pr.js"), html = read("index.html"), sq = read("squat-page.js"), pg = read("limbo-page.js");
const R = []; const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
check("moves tracked: limbo, plank, pushups, tut, squats, challenge, walk, breath", JSON.stringify(Object.keys(PR.MOVES)) === JSON.stringify(["limbo", "plank", "pushups", "tut", "squats", "challenge", "walk", "breath"]));
check("keys", ["zabLimboBestMs.u", "zabPlankBestMs.u", "zabPushupsBestReps.u", "zabTutBestMs.u", "zabSquatsBestReps.u", "zabTwoMinBestMs.u", "zabWalkBestSteps.u", "zabBreathBestMin.u"].join() === Object.keys(PR.MOVES).map((m) => PR.key(m, "u")).join());
check("page helpers: signed in only (currentUser), localStorage only", /function prUpdate\(move, value\) \{ const u = typeof currentUser !== "undefined" && currentUser; const r = u && window\.ZabPr \? window\.ZabPr\.update\(localStorage, move, u\.uid, value\) : null; if \(r && typeof paintSectionRecords === "function"\) paintSectionRecords\(\); return r; \}/.test(html));
check("plank hold updates the plank record when it ends", /typeof prUpdate === "function"\) prUpdate\("plank", r\.ms\)/.test(html));
check("push-up set updates pushups (reps) and tut (TUT ms) records", /prUpdate\("pushups", record\.reps\)/.test(html) && /prUpdate\("tut", record\.tutMs\)/.test(html));
check("two-minute challenge, live walk, breath update their records", /prUpdate\("challenge", r\.heldMs\)/.test(html) && /prUpdate\("walk", r\.steps\)/.test(html) && /prUpdate\("breath", rec\.minutes\)/.test(html));
check("Gyatt squats update through the host (H.pr)", /if \(H && H\.pr && r\.reps > 0\) H\.pr\("squats", r\.reps\)/.test(sq) && /pr: \(move, value\) => prUpdate\(move, value\)/.test(html));
check("limbo record kept on every set end (zabLimboBestMs.<uid>)", /PR\.update\(localStorage, "limbo", u, ms\)/.test(pg));
const htmlNoAllowed = html.replace(/id="(glbRecordCard|glbRecordVal|glbRecordLabel|glbRecordNew|battleRecordCard|battleRecordVal|battleRecordLabel|battleRecordNew|pushTutRecordLine|lbRecordLine|pushSetsRecordLine|twoMinRecordLine|sqRecordLine|walkRecordLine|breathRecordLine|stepsRecordLine|camHudRecord|sqHudRecord|lbHudRecord|plankHudRecord|coolingHoldRecord|coolingClockRecord)"/g, "id=\"ok\"");
check("no on-screen PR element or PR board added beyond the limbo/plank battle, Push Press TUT Set, solo Gyatt Limbo Squat and (Dec 3) per-section written record lines and clock-face record rows", !/id="[^"]*(Pr[A-Z]|PR|Record)[^"]*"/.test(htmlNoAllowed));
check("Push Press TUT Set record line uses zab-pr tut store and the shared placeholder",
  /id="pushTutRecordLine"/.test(html) && /Your record: /.test(PR.yourRecordLine(83000)) && PR.yourRecordLine(83000) === "Your record: 1:23"
  && PR.yourRecordLine(0) === "No record yet — be the first." && PR.NO_RECORD_YET === "No record yet — be the first." && PR.NEW_RECORD === "New record!"
  && /prGet\("tut"\)/.test(html) && /pushTutJustBeat/.test(html) && /el\.hidden = !long \|\| running/.test(html));
check("solo Gyatt Limbo Squat shows the signed-in device record", /id="lbRecordLine"/.test(html) && /function paintRecord\(\)/.test(pg) && /PR\.yourRecordLine/.test(pg) && /paintRecord\(\);/.test(pg));
check("index comment documents the on-screen record override for these displays only", /Override \(Dec 2\): Push Press TUT Set shows the signed-in device record/.test(html));

check("zab-pr.js has no Firestore / network calls", !/fetch\(|firestore|collection\(/i.test(read("zab-pr.js").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")));
const bad = R.filter((x) => !x).length; console.log(`\n${R.length - bad}/${R.length} passed`); process.exit(bad ? 1 : 0);
