// The Live-board entry card into #washerbattle was removed with the Washer Battle tab.
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
let pass = 0, fail = 0;
const check = (n, ok) => { ok ? pass++ : fail++; console.log((ok ? "PASS " : "FAIL ") + n); };
check("entry card is gone", !/id="washerBattleEntry"/.test(html) && !/id="washerBattleEntryBtn"/.test(html));
check("target section #washerbattle is gone", !/<section id="washerbattle"/.test(html) && !/href="#washerbattle"/.test(html));
check("solo play section and Live board remain, in that order", html.indexOf('<section id="play">') > 0 && html.indexOf('<section id="play">') < html.indexOf('<section id="board">') && /id="boardBody"/.test(html) && /id="startBtn"/.test(html));
check("no new washerBattleEntry section or CSS was added", !/<section[^>]*washerBattleEntry/.test(html) && !/washerBattleEntry\s*\{/.test(html));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
