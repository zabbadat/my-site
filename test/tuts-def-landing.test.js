// TUTS tile + top-bar land on the Practice definition (#tut-def), not the scoreboard. Run: node test/tuts-def-landing.test.js
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const R = []; const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
const nav = html.slice(html.indexOf("<nav>"), html.indexOf("</nav>"));
check("definition paragraph has a stable id and is focusable without entering the tab order", /<p class="tut-def" id="tut-def" tabindex="-1">/.test(html));
check("goToTuts (tile and top-bar, data-go-tuts) scrolls to #tut-def, not #tut-board",
  /function goToTuts\(e\) \{[\s\S]*?peScrollToId\("tut-def", \{ smooth: false \}\)/.test(html)
  && !/function goToTuts\(e\) \{[\s\S]*?peScrollToId\("tut-board"/.test(html)
  && /<a class="featured" href="#push" id="tileTut" data-go-tuts>/.test(html)
  && /<a href="#push" data-go-tuts>TUTS<\/a>/.test(nav));
check("goToTuts focuses #tut-def with preventScroll and flashes a brief highlight",
  /function flashTutDef\(/.test(html) && /el\.focus\(\{ preventScroll: true \}\)/.test(html)
  && /classList\.add\("tut-def-flash"\)/.test(html));
check("highlight uses lime/orange site colors and no pink",
  /#tut-def\.tut-def-flash\{[^}]*#C6FF00/.test(html) || /#tut-def\.tut-def-flash\{[^}]*--accent-2/.test(html)
  && !/#tut-def\.tut-def-flash\{[^}]*#ff2d95/.test(html) && !/#tut-def\.tut-def-flash\{[^}]*pink/.test(html));
check("Practice TUT movement buttons and the #tut-board scoreboard stay on their own destinations",
  /if \(\$\("tutMovePpp"\)\) \$\("tutMovePpp"\)\.onclick = \(e\) => heroGo\("long", e\);/.test(html)
  && /<a class="btn tut-move-btn" href="#plank">Plank House<\/a>/.test(html)
  && /<a class="btn tut-move-btn" href="#squats">Gyatt Squats<\/a>/.test(html)
  && /id="tutMoveLimbo">Gyatt Limbo Squats<\/a>/.test(html)
  && /<section class="washers" id="tut-board">/.test(html)
  && /<h2><span class="tuts-hl">T<\/span>ime <span class="tuts-hl">U<\/span>nder <span class="tuts-hl">T<\/span>ension <span class="tuts-sets"><span class="tuts-hl">S<\/span>ets<\/span><\/h2>/.test(html));
check("peApplyHash lands #tut-def on the definition (it is not a section)",
  /if \(name === "tut-def"\) \{[\s\S]*?peScrollToId\("tut-def"/.test(html));
const fails = R.filter((x) => !x).length;
console.log(`\n${R.length - fails}/${R.length} passed`);
process.exit(fails ? 1 : 0);
