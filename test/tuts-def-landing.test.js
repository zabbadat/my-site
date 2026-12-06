// TUTS tile + top-bar land on the Time Under Tension card so its top edge sits ~22px below the live sticky nav, not under the bar and not on the scoreboard.
// Run: node test/tuts-def-landing.test.js
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const R = []; const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
const nav = html.slice(html.indexOf("<nav>"), html.indexOf("</nav>"));
check("Time Under Tension card has a stable id and is focusable without entering the tab order",
  /<div class="card" id="tut-card" tabindex="-1">/.test(html)
  && /<h3>Time Under Tension - <a class="tut-link" href="#tut-board">TUT<\/a><\/h3>/.test(html)
  && /<p class="tut-def" id="tut-def">/.test(html));
check("goToTuts (tile and top-bar, data-go-tuts) scrolls to #tut-card with a 22px gap, not #tut-board or the definition alone",
  /const TUT_CARD_GAP = 22;/.test(html)
  && /function goToTuts\(e\) \{[\s\S]*?peScrollToId\("tut-card", \{ smooth: false, gap: TUT_CARD_GAP \}\)/.test(html)
  && !/function goToTuts\(e\) \{[\s\S]*?peScrollToId\("tut-board"/.test(html)
  && !/function goToTuts\(e\) \{[\s\S]*?peScrollToId\("tut-def"/.test(html)
  && /<a class="featured" href="#push" id="tileTut" data-go-tuts>/.test(html)
  && /<a href="#push" data-go-tuts>TUTS<\/a>/.test(nav));
check("peScrollToId uses a live-measured nav bottom and an optional gap (default 8; TUTS uses 22), not a hardcoded nav height",
  /const cover = peCoverBottom\(el, heading\);/.test(html)
  && /const gap = \(opts && Number\.isFinite\(\+opts\.gap\)\) \? \+opts\.gap : 8;/.test(html)
  && /getBoundingClientRect\(\)\.top \+ \(window\.scrollY \|\| 0\) - cover - gap/.test(html)
  && /function peCoverBottom\(el, heading\) \{[\s\S]*?nav\.getBoundingClientRect\(\)\.bottom/.test(html));
check("goToTuts focuses #tut-card with preventScroll and flashes a brief highlight on the card",
  /function flashTutDef\(/.test(html) && /\$\("tut-card"\) \|\| \$\("tut-def"\)/.test(html)
  && /el\.focus\(\{ preventScroll: true \}\)/.test(html)
  && /classList\.add\("tut-def-flash"\)/.test(html));
check("highlight uses lime/orange site colors and no pink",
  (/#tut-card\.tut-def-flash\{[^}]*#C6FF00/.test(html) || /#tut-card\.tut-def-flash\{[^}]*--accent-2/.test(html))
  && !/#tut-card\.tut-def-flash\{[^}]*#ff2d95/.test(html) && !/#tut-card\.tut-def-flash\{[^}]*pink/.test(html));
check("Practice TUT movement buttons and the #tut-board scoreboard stay on their own destinations",
  /if \(\$\("tutMovePpp"\)\) \$\("tutMovePpp"\)\.onclick = \(e\) => heroGo\("long", e\);/.test(html)
  && /<a class="btn tut-move-btn" href="#plank">Plank House<\/a>/.test(html)
  && /<a class="btn tut-move-btn" href="#squats">Gyatt Squats<\/a>/.test(html)
  && /id="tutMoveLimbo">Gyatt Limbo Squats<\/a>/.test(html)
  && /<section class="washers" id="tut-board">/.test(html)
  && /<h2><span class="tuts-hl">T<\/span>ime <span class="tuts-hl">U<\/span>nder <span class="tuts-hl">T<\/span>ension <span class="tuts-sets"><span class="tuts-hl">S<\/span>ets<\/span><\/h2>/.test(html));
check("peApplyHash lands #tut-def and #tut-card on the card top with the 22px gap (the card is not a section)",
  /if \(name === "tut-def" \|\| name === "tut-card"\) \{[\s\S]*?peScrollToId\("tut-card"[\s\S]*?gap: 22/.test(html));
const fails = R.filter((x) => !x).length;
console.log(`\n${R.length - fails}/${R.length} passed`);
process.exit(fails ? 1 : 0);
