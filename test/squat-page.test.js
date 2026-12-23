// Gyatt Squats page wiring: scripts loaded, host bridge, face logo on every pose frame + cleared on stop, cadence
// starts after Go as pacing guidance (no resync when a pose rep finishes early or late), End set, camera closes on every end, Eastern-day totals.
const fs = require("fs"), path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const html = read("index.html"), pg = read("squat-page.js"), gs = require("../get-set.js"), SS = require("../squat-session.js"), ETD = require("../et-day.js");
const R = []; const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || why == null ? "" : " :: " + why}`); R.push(!!ok); };

check("index loads gyatt-cadence.js, squat-counter.js, squat-session.js, then squat-page.js (defer, after the module's helpers)", /<script src="\/gyatt-cadence\.js"><\/script>\s*<script src="\/squat-counter\.js"><\/script>\s*<script src="\/squat-session\.js"><\/script>\s*<script src="\/squat-page\.js" defer><\/script>/.test(html));
check("host bridge defined before the Firebase awaits (camera works offline); save added once Firebase loads", html.indexOf("window.ZabSquatHost = {") > 0 && html.indexOf("window.ZabSquatHost = {") < html.indexOf('await import("https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js")') && html.indexOf("window.ZabSquatHost.save = async") > html.indexOf("const db = getFirestore(app);"));
check("host: Vision on iOS (ensurePushPose), same camera constraints, sign-in gate with practice, stops push-up and plank cameras", /ensurePose: \(\) => ensurePushPose\(\)/.test(html) && /CAM_CONSTRAINTS,/.test(html) && /if \(camOn\) stopCam\(\); if \(pushStarting\) cancelPushStart\(\); if \(plankLoop\) stopPlankCam\(\);/.test(html));
check("save writes squats/{id} with exactly the rule fields (source camera, reps capped 1000)", /addDoc\(collection\(db, "squats"\)/.test(html) && /source: "camera", sessionStartedAt: Math\.round\(Number\(record\.sessionStartedAt\)\), createdAt: serverTimestamp\(\)/.test(html) && /Math\.min\(1000, Math\.floor\(Number\(record\.reps\)/.test(html));
check("ZAB: claimed through the server as source 'squats' after a saved set of 10+", /award: \(id\) => awardZab\("squats", id\)/.test(html) && /if \(r\.reps >= 10\) H\.award\(id\)/.test(pg));
check("face logo: ZabPfp.frame(vid, kps, t) on every pose frame from camera open (tick starts before the countdown)", /window\.ZabPfp\.frame\(vid, kps, t\)/.test(pg) && pg.indexOf("tick(++st.loopId)") < pg.indexOf("makeNextSetCountdown(") && !/ZabPfp\.(setOn|setUser|plankFrame)/.test(pg));
check("instant lock: pose model load starts right after the camera request, before it resolves", pg.indexOf("getUserMedia(H.CAM_CONSTRAINTS)") < pg.indexOf("H.ensurePose().catch(function () {})") && pg.indexOf("H.ensurePose().catch(function () {})") < pg.indexOf("await gum"));
check("face logo cleared when the camera closes", /window\.ZabPfp\.clear\("sqVid"\)/.test(pg));
check("camera closes on every end: endSet -> closeCam (tracks stopped, wrap hidden, full screen off, wake lock off)", /function endSet\(r\) \{[\s\S]*?closeCam\(\);/.test(pg) && /getTracks\(\)\.forEach\(function \(t\) \{ t\.stop\(\); \}\)/.test(pg) && /\$\("sqWrap"\)\.hidden = true/.test(pg) && /H\.camFs\("sqWrap", false\)/.test(pg));
check("auto end from the set logic ends the set (r.ended -> endSet)", /if \(r\.ended\) \{ endSet\(r\); return; \}/.test(pg));
check("End set button: during start cancels, during the set stops with reason 'stopped'", /\$\("sqEndBtn"\)\.addEventListener\("click", endNow\)/.test(pg) && /st\.set\.stop\(now\(\), "stopped"\)/.test(pg));
check("standing baseline calibrated during the 'Gyatt squat on three. One, two, three, Go' countdown", /st\.calibrating = true;[\s\S]*?makeNextSetCountdown\(\{ line: SAY\.start \}\)/.test(pg) && /start: "Gyatt squat on three\."/.test(pg) && /if \(st\.calibrating && st\.counter\) st\.counter\.calibrate\(kps, t\)/.test(pg));
check("cadence starts 1 s after Go; set clock at Go; stops with the set", /CADENCE_LEAD_MS = 1000/.test(pg) && /st\.set\.start\(now\(\)\);[\s\S]*?setTimeout\(function \(\) \{ st\.cadenceTimer = null; if \(st\.running && live\(\)\) cadence\.start\(\); \}, CADENCE_LEAD_MS\)/.test(pg) && /function stopCadence\(\)[^\n]*cadence\.stop\("set"\)/.test(pg));
check("voice is guidance only: a pose rep never calls cadence.resync (early or late squats still count)", (pg.match(/cadence\.resync\(/) || []).length === 0 && /Do not resync the voice/.test(pg) && /paintReps\(r\.reps\)/.test(pg));
check("reps come from pose only (the cadence never sets reps)", !/onRep[\s\S]{0,80}paintReps/.test(pg) && /paintReps\(r\.reps\)/.test(pg));
check("intro lines (Dec 2: one short sentence each): phone in front, camera facing you; whole body, feet wide, toes out", gs.COACH.squats.place === "Phone up in front of you, camera facing you." && gs.COACH.squats.criteria === "Whole body in frame, feet wide, toes out.");
check("countdown: shared get-set runner (One, two, three, Go timing) with the squat start line", /GS\.makeNextSetCountdown\(\{ line: SAY\.start \}\)/.test(pg) && gs.NEXT_STEPS.map((x) => x[1]).join() === "One,two,three,Go");
// ten-rep set end
check("set done: the tenth pose rep ends via set_done -> cadence.complete (Squeeze, then 'Set complete.', loop stops)", /var done = r\.reason === "set_done";/.test(pg) && /if \(done && cadence\) cadence\.complete\(null, r\.reps\);/.test(pg));
check("set done on screen: 'Set done', check mark, button reads 'Start next set'; the closing top beat does not repaint", /textContent = done \? "Set done"/.test(pg) && /setStartLabel\(true\)/.test(pg) && /"Start next set"/.test(pg) && /if \(!st\.running\) return; \/\/ the closing top beat/.test(pg));
check("Start next set reuses start() (no setup talk on a restart) and resets the label at Go", /\$\("sqStartBtn"\)\.addEventListener\("click", start\)/.test(pg) && /setStartLabel\(false\)/.test(pg) && /sessionPlan\("squats"\) === "restart"/.test(pg));
check("End set stays on the camera during the set", /<div id="sqWrap"[\s\S]*?<button class="btn cam-end-btn" id="sqEndBtn"[\s\S]*?<\/div>[\s\S]*?<p class="note" id="sqStatus"/.test(html));
check("ZAB: one save per set, one award keyed to that saved set (10 reps = 1 ZAB; no double pay)", (pg.match(/H\.save\(/g) || []).length === 1 && (pg.match(/H\.award\(/g) || []).length === 1 && /function endSet\(r\) \{\s*if \(!st\.running\) return;\s*st\.running = false;/.test(pg));
check("description: owner's form, glutes the whole way, reps from movement, ten reps, 10 squats = 1 ZAB", /whole body in view/.test(html) && /Glutes on the whole rep/.test(html) && /A rep counts when you reach parallel and stand back up/.test(html) && /A set is ten reps\. 10 squats = 1 <span class="zab"><span class="za-gold">ZA<\/span>[\s\S]*?\./.test(html) && /one and a half to two times shoulder width/.test(html) && /forty-five degrees/.test(html) && /Sit back, chest up, knees out over your toes/.test(html) && /Thighs at or below parallel/.test(html) && /Drive through your heels/.test(html));
// nothing spoken in squats carries a number
const NUM = /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b|\d/i;
const sayBlock = pg.slice(pg.indexOf("var SAY = {"), pg.indexOf("};", pg.indexOf("var SAY = {")));
const spokenStrings = (sayBlock.match(/"[^"]*"/g) || []).map((x) => x.slice(1, -1)).filter((x) => /[A-Z]/.test(x[0]) && x !== "Gyatt squat on three.");
const formCues = ["Chest up", "Knees out", "Lower to parallel"].every((s) => spokenStrings.includes(s));
check("form cues: Chest up, Knees out, Lower to parallel (and Squeeze at the top is on screen during the rise)", formCues && /Squeeze at the top/.test(pg));
check("no spoken rep numbers: coaching and set-end lines have no number word (setup may describe stance; the start count is One/two/three/Go; cadence counts are not in SAY)", spokenStrings.length >= 12 && spokenStrings.concat(gs.COACH.squats.place).every((x) => !NUM.test(x)), spokenStrings.filter((x) => NUM.test(x)).join("|"));
check("setup stance lives only in the spoken criteria (Dec 2: one short sentence, 'feet wide, toes out'), never as a rep announcement", /feet wide, toes out/.test(gs.COACH.squats.criteria) && !/forty-five/.test(gs.COACH.squats.criteria));
check("coaching goes through cadence.coach (never over a cue), at most once per 8 s per kind", /cadence\.coach\(line\) === "idle"/.test(pg) && /COACH_EVERY_MS = 8000/.test(pg));
check("only Start set starts; no Pause / Finish / Reset in the glue", !/Pause|Finish set|Reset total/.test(pg));
// Eastern-day totals
const mem = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m }; };
const s = mem(), before = Date.parse("2026-11-17T04:59:00Z"), after = Date.parse("2026-11-17T05:00:30Z"); // 11:59 PM / 12:00 AM Eastern
SS.recordSet(s, 12, before); SS.recordSet(s, 8, before); SS.recordSet(s, 0, before);
check("day totals: 2 sets / 20 squats on Nov 16 Eastern (a 0-rep set is not a set)", JSON.stringify(SS.getDay(s, before)) === JSON.stringify({ reps: 20, sets: 2 }) && SS.dayKey(before) === "zabbadat-squats-day-2026-11-16");
check("Eastern midnight: Nov 17 starts at 0 without any reset button", JSON.stringify(SS.getDay(s, after)) === JSON.stringify({ reps: 0, sets: 0 }) && SS.dayKey(after) === "zabbadat-squats-day-2026-11-17");
check("msToMidnight: 1 minute before Eastern midnight = 60 s; page repaints then", Math.abs(SS.msToMidnight(before) - 60000) < 2 && /midnightRepaint\(\)/.test(pg) && /SS\.msToMidnight\(\)/.test(pg));
check("DST-safe: after spring forward (Mar 14 2027) the day flips at 04:00 UTC (EDT midnight)", SS.dayKey(Date.parse("2027-03-15T03:59:00Z")) === "zabbadat-squats-day-2027-03-14" && SS.dayKey(Date.parse("2027-03-15T04:00:30Z")) === "zabbadat-squats-day-2027-03-15");
const nf = R.filter((x) => !x).length; console.log(`\n${R.length - nf}/${R.length} passed`); process.exit(nf ? 1 : 0);
