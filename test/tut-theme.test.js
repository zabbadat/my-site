// Time-under-tension theme copy + load clock (display / local summary only).
// Does not change ZAB, completion rules, or Firestore field lists.
const fs = require("fs"), path = require("path");
const SS = require("../push-session.js"), SQ = require("../squat-session.js");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const pg = fs.readFileSync(path.join(__dirname, "..", "squat-page.js"), "utf8");
const G = require("../get-set.js");
let pass = 0, fail = 0;
const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || why == null ? "" : " :: " + why}`); ok ? pass++ : fail++; };

function between(s, a, b) {
  const i = s.indexOf(a); if (i < 0) return "";
  const j = s.indexOf(b, i + a.length); return j < 0 ? s.slice(i) : s.slice(i, j);
}

check("highlighted theme class is defined", /\.tut-theme\s*\{/.test(html) && /font-weight:\s*700/.test(html));
const FULL_CUE = "Go on, hold on three. One, two, three, hold.";
const plankLead = (html.match(/<section id="plank">[\s\S]*?<p class="lead">([\s\S]*?)<\/p>/) || ["",""])[1];
const setupTxt = (html.match(/id="plankSetup">([\s\S]*?)<\/p>/) || ["",""])[1];
check("plank-prompt section is gone; Plank House lead is shortened; setup note now includes when the clock starts",
  !/<section id="plank-prompt">/.test(html) && !/id="plankPrompt"/.test(html) && !/id="plankTutLine"/.test(html)
  && plankLead === "Longest good plank in the House wins. The camera times your hold. Same login as Zashers and pushups."
  && setupTxt === "Phone on the floor, on its side, off to your side. Step back until you're head to heels. The clock starts when you hold a proper plank."
  && !setupTxt.includes(FULL_CUE) && !/Honor system\. Not a form judge and not medical treatment\./.test(plankLead));
function themeEl(id) { const m = html.match(new RegExp("<p class=\"tut-theme\" id=\"" + id + "\">[\\s\\S]*?</p>")); return m ? m[0] : ""; }
check("push section heading is TUTS & OG PUSH up sets, with larger gold TUTS and a pink arcade glow",
  /<section id="push">\s*<h2 class="push-brand"><span class="tuts-brand">TUTS<\/span> &amp; OG PUSH up sets<\/h2>\s*<p class="push-tagline">Step equity, breath equity<\/p>/.test(html) &&
  /#push > h2\.push-brand \.tuts-brand \{[^}]*color:\s*#ffe566/.test(html) &&
  /#push > h2\.push-brand \.tuts-brand \{[^}]*rgba\(255,45,149/.test(html) &&
  /@keyframes push-tuts-glow/.test(html) &&
  /prefers-reduced-motion: reduce\) \{\s*#push > h2\.push-brand \.tuts-brand \{ animation: none; \}/.test(html));
check("push heading tagline is Step equity, breath equity, under the title, and the earlier wording is gone",
  /#push > \.push-tagline \{/.test(html) &&
  !/Breath equity behind step equity/.test(html));
check("plank section has a highlighted TUT line in Plank House, before the cue", /id="plankHouseTutLine"/.test(html) && /You're under tension the whole hold, so breathe through it/.test(html) && html.indexOf("plankHouseTutLine") < html.indexOf("Go on, hold on three."));
check("Plank House has the same highlighted TUT line", /You're under tension the whole hold, so breathe through it/.test(themeEl("plankHouseTutLine")));
check("TUT / push section has a highlighted line", /Stay under tension the whole set/.test(themeEl("pushTutLine")));
check("Gyatt Squats have a dedicated highlighted TUT line (no goblet squat)", /Every Gyatt Squat rep is time under tension/.test(themeEl("squatsTutLine")) && !/goblet/i.test(html));
check("hero TUT tagline left with #tutHero (the top hero TUT/intro/actions block was removed)", !themeEl("tutThemeTag") && !/id="tutHero"/.test(html) && !/id="tutThemeTag"/.test(html) && !/Breathe through every second of it\./.test(html));
check("cooling box pairs tension with breath", /Breathe through the tension/.test(themeEl("coolingTutLine")));
check("TUT and plank battles get short highlighted lines", !!themeEl("tbTutLine") && !!themeEl("plankBattleTutLine"));
check("completion and pay rules are unchanged", /A TUT set is complete at 1:20 with at least 10 push-ups/.test(html) && /Hold the top 30 seconds straight for the hold bonus, once per set/.test(html) && /A set is ten reps\. 10 squats = 1 <span class="zab"><span class="za-gold">ZA<\/span>[\s\S]*?\./.test(html) && /1 ZAB once per set at a continuous 60 s hold/.test(html));
check("two-minute note names TUT and says the clock starts on a proper plank, with no countdown (spoken challenge cue is unchanged in code)", /id="challengeNote"[^>]*>Two-minute challenge: hold a push-up plank, arms straight, while the clock runs from 2:00 to 0:00\. The clock starts when a proper plank locks in, with no countdown\./.test(html) && /Those two minutes are time under tension/.test(html) && !/id="challengeNote"[^>]*>[^<]*Go on, hold on three/.test(html));
check("live TUT timers exist for push, plank HUD, and Gyatt Squats HUD", /id="pushLiveTut"/.test(html) && /id="sqHudTut"/.test(html) && /id="plankHudClock"[\s\S]{0,80}>TUT</.test(html));
check("Gyatt spoken theme has no number words and is said after criteria, before the countdown", G.COACH.squats.theme === "Stay under tension: down, hold, and up." && /theme: "Stay under tension: down, hold, and up\."/.test(pg) && pg.indexOf("SAY.theme") > 0 && pg.indexOf("SAY.theme") < pg.indexOf("makeNextSetCountdown({ line: SAY.start })"));
check("plank spoken TUT line is before the go-cue", G.COACH.plank.theme === "You're under tension the whole hold, so breathe through it." && G.COACH.plank.next === "Go on, hold on three.");
check("existing spoken start lines are unchanged", G.COACH.plank.place === "Phone on the floor, on its side, off to your side." && G.COACH.plank.rules === "A clear give-up ends the plank." && G.COACH.plank.next === "Go on, hold on three." && G.COACH.plank.clock === "Clock starts on a proper plank." && G.COACH.squats.place === "Phone up in front of you, camera facing you.");
check("squat save still uses only the allowed fields (no tutMs written to Firestore)", /H\.save\(\{ name: H\.playerName\(\), reps: r\.reps, ms: r\.ms, sessionStartedAt: st\.startedAt \}\)/.test(pg));
check("push finish still posts tutMs for long / TUT sets, and for the optional slow TUT pace through the same tut award path", /record\.tutMs = \(pushMode === "long" \|\| \(typeof pushPaceIsSlow === "function" && pushPaceIsSlow\(\)\)\) && window\.ZabbadatSession \? Math\.round\(window\.ZabbadatSession\.tutToAdd\(typeof pushPaceIsSlow === "function" && pushPaceIsSlow\(\) \? "sets" : pushMode, ms, doneTut\)\) : 0;/.test(html) && /awardZab\("tut", id\)/.test(html));
check("Magic Eye stays fully removed in the combined bundle", !/id="magicEye"/.test(html) && !/magic-eye\.js/.test(html) && !/id="magicEyeCanvas"/.test(html));

{ const c = SS.createTutClock();
  c.tick(1000, true); c.tick(2000, true); c.tick(2500, false); c.tick(4000, false); c.tick(4000, true); c.tick(5000, true);
  check("createTutClock accumulates only while loaded, pauses on rest or a break", c.ms() === 2000 && c.loaded() === true, String(c.ms()));
  c.reset();
  check("createTutClock reset returns to zero", c.ms() === 0 && c.loaded() === false);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
