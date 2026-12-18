// Plank instructions (spoken + on-screen) walk through the side-view setup and what ends the hold. Run: node test/plank-copy.test.js
const fs = require("fs"), path = require("path");
const rd = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const G = require("../get-set.js"), P = require("../plank-session.js");
const R = []; const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
const C = G.COACH.plank, words = (t) => t.trim().split(/\s+/).length;
check("spoken place line (in the tap)", C.place === "Phone on the floor, on its side, off to your side.");
check("spoken criteria line (camera up)", C.criteria === "Step back until you're head to heels.");
check("spoken rules line (fresh start only)", C.rules === "A clear give-up ends the plank.");
check("each spoken line is short enough to finish inside the 10 s speech cap (<= 22 words)", [C.place, C.criteria, C.rules, C.clock, C.theme, C.next].every((l) => words(l) <= 22));
check("the lines cover the walk-through: phone on the floor on its side, step back head to heels; setup does not preview the countdown", /on the floor, on its side, off to your side/.test(C.place) && /Step back until you're head to heels/.test(C.criteria) && !/3, 2, 1, Hold/.test(C.criteria) && !C.cue);
check("the rules line is the give-up line", C.rules === "A clear give-up ends the plank.");
check("on-screen setup prompt (get-set.js POSITION.plank) matches", G.POSITION.plank.length <= 2 && G.POSITION.plank[0] === C.place && G.POSITION.plank[1] === C.criteria);
const html = rd("index.html"), plank = rd("plank.html");
const setup = html.match(/id="plankSetup">([\s\S]*?)<\/p>/)[1], status = html.match(/id="plankStatus"[^>]*>([\s\S]*?)<\/p>/)[1];
check("index.html set-up note: shortened side-view setup plus when the clock starts, without previewing the countdown", setup === "Phone on the floor, on its side, off to your side. Step back until you're head to heels. The clock starts when you hold a proper plank." && !/in the outline/.test(setup) && !/3, 2, 1, Hold/.test(setup));
check("index.html status note (Dec 2): one short sentence, the clock line", status === "Clock starts on a proper plank." && !/sagging/i.test(status));
check("after start the on-screen line is the one short start line; no rules / theme / count stack is spoken", html.includes('$("plankStatus").textContent = "Clock starts on a proper plank.";') && !/plankSpeak\(window\.ZabbadatGetSet\.COACH\.plank\.(rules|theme|next)\)/.test(html) && /if \(typeof speakPlankStart === "function"\) speakPlankStart\(\)/.test(html));
check("plank.html describes the same setup and the give-up line", /Prop your phone on the floor, off to your side, sideways or upright/.test(plank) && /outline shows you head to heels/.test(plank) && /Turn to show your side/.test(plank) && /A clear give-up ends the plank/.test(plank));
check("no old plank setup wording left anywhere (a few steps away, screen facing you, Place your phone on the ground)", ![html, plank, rd("get-set.js")].some((t) => /a few steps away, (with the )?screen facing you|Place your phone on the ground|Get your whole body in camera view/.test(t)));
check("framing messages shown on screen come from the guide (whole body / turn / sideways)", P.MSG.whole === "Step back until your whole body fits" && html.includes('"Step back until your whole body fits"') && /r\.framing\.msg/.test(html));
check("plank stays side-view only: no front-view or placement choice text", !/front-facing|lean your phone/i.test(C.place + C.criteria + C.rules + setup + status));
check("push-up copy: leaned-up front-facing, criteria one short sentence (Dec 2)", G.COACH.pushups.place === "Lean your phone up in front of you, camera facing you." && G.COACH.pushups.criteria === "Shoulders and hands in frame." && G.COACH.tut.criteria === "Shoulders and hands in frame.");
check("plank page: the Plank House board and ZAB lines are untouched", /Every 60 seconds of plank earns 1 <span class="zab"><span class="za-gold">ZA<\/span>[\s\S]*?/.test(plank) && /honor system, not a form judge/.test(plank));
check("no Ready / get set / go wording left in the plank intro (index set-up + status, plank.html, spoken criteria)", ![setup, status, plank, C.criteria].some((x) => /says go|say go|get set|"Ready"/.test(x)) && /Clock starts/.test(status) && !/3, 2, 1, Hold/.test(status));
check("clock line says when timing starts; next-set line leads into One, two, three, hold", C.clock === "Clock starts on a proper plank." && C.next === "Go on, hold on three.");

const FULL_CUE = "Go on, hold on three. One, two, three, hold.";
check("plank start cue is the exact owner line, once (no doubled count)",
  G.PLANK_SET_LINE + " " + G.PLANK_STEPS.map((s) => s[1]).join(", ") + "." === FULL_CUE
  && (G.PLANK_SET_LINE + " " + G.PLANK_STEPS.map((s) => s[1]).join(", ") + ".").split(/one, two, three, hold/i).length === 2
  && !/one, two, three, hold/i.test(G.PLANK_SIDE_LINE));
check("TUT theme line kept in COACH and on the prompt card, but no longer stacked into the spoken start (Dec 2: one short start sentence)", C.theme === "You're under tension the whole hold, so breathe through it." && !/COACH\.plank\.theme\)/.test(html));
const plankLead = (html.match(/<section id="plank">[\s\S]*?<p class="lead">([\s\S]*?)<\/p>/) || ["",""])[1];
check("homepage plank-prompt is gone; Plank House sits after #squats (Gyatt Limbo Squat) and before the Battles hub (Activate & Earn removed); Battles go Limbo then Plank Battles; 10K sits just after the nav, with a shortened lead and the clock sentence on the setup note",
  !/<section id="plank-prompt">/.test(html) && !/id="plankPrompt"/.test(html) &&
  html.indexOf('id="playEarn10k"') > html.indexOf("</nav>") &&
  html.indexOf('id="playEarn10k"') < html.indexOf('class="home-art"') &&
  html.indexOf('<section id="battles-hub">') < html.indexOf('<section id="limbobattles"') &&
  html.indexOf('<section id="limbobattles"') < html.search(/<section id="battles"[^>]*>/) &&
  html.indexOf('<section id="squats"') < html.indexOf('<section id="plank">') &&
  html.indexOf('<section id="plank">') < html.indexOf('<section id="battles-hub">') &&
  !/<section id="play-and-earn">/.test(html) &&
  html.search(/<section id="battles"[^>]*>/) < html.indexOf('<section id="za-honey"') &&
  ((html.slice(html.indexOf('<section id="push">')).match(/<h2[^>]*>([\s\S]*?)<\/h2>/) || ["",""])[1].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim() === "TUTS & OG PUSH up sets") &&
  plankLead === "Longest good plank in the House wins. The camera times your hold. Same login as Zashers and pushups." &&
  html.split("Go on, hold on three. One, two, three, hold.").length === 1 /* challenge note no longer quotes the spoken cue; behavior still uses it */ &&
  !/id="magicEye"/.test(html) && !/magic-eye\.js/.test(html));

check("plank page no longer previews countdown and explains proper plank", !/3, 2, 1, Hold/.test(plank) && /Clock starts on a proper plank/.test(plank));
// Exercise the actual New hold handler with an already-running camera, not a camera-start stub.
const vm = require("vm"), els = {}, said = []; let now = 100;
const PRm = require("../zab-pr.js");
const ctx = { performance: { now: () => now }, $: (id) => els[id] || (els[id] = {}), currentUser: { uid: "u1" }, prGet: () => 47000, window: { ZabPr: PRm, ZabbadatPlank: { createPlankHold: () => ({}) }, ZabbadatGetSet: { COACH: G.COACH, plankSpeak: (s) => said.push(s) } } };
vm.createContext(ctx);
const fnSrc = (name) => html.match(new RegExp("function " + name + "\\(\\) \\{[\\s\\S]*?\\n\\}"))[0];
vm.runInContext('let plankLoop = true, plankHold, plankSaved = true, plankCueSeq = 9;\nconst PLANK_START_LINE = "Clock starts on a proper plank.";\n' + fnSrc("plankRecordLine") + "\n" + fnSrc("speakPlankStart") + "\n" + fnSrc("newPlankHold") + '\n' + html.split('\n').find((l) => l.startsWith('$("plankAgainBtn").onclick = ')), ctx);
ctx.$("plankAgainBtn").onclick();
check("New hold clears saved/cue state (no lead-in timer: the clock starts on detected form)", vm.runInContext("!plankSaved && plankCueSeq === 0", ctx) && !/plankLeadUntil/.test(fnSrc("newPlankHold")));
check("New hold (signed in, record 47 s) says the old record, then the one short start line; restores the status", said.length === 2 && said[0] === "Your record is 47 seconds." && said[1] === "Clock starts on a proper plank." && ctx.$("plankStatus").textContent === "Clock starts on a proper plank.");
ctx.prGet = () => 0; said.length = 0; ctx.$("plankAgainBtn").onclick();
check("first time (signed in, no record): exactly 'No record yet. Set one.' before the start line", said[0] === "No record yet. Set one." && said[1] === "Clock starts on a proper plank.");
ctx.currentUser = null; said.length = 0; ctx.$("plankAgainBtn").onclick();
check("signed out: no record line, just the start line", said.length === 1 && said[0] === "Clock starts on a proper plank.");
vm.runInContext("plankLoop = false", ctx); said.length = 0; ctx.$("plankAgainBtn").onclick();
check("New hold does nothing with the camera stopped", said.length === 0);
const fails = R.filter((x) => !x).length; console.log(`\n${R.length - fails}/${R.length} passed`); process.exit(fails ? 1 : 0);
