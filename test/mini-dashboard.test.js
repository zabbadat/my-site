// Mini dashboard stays in the 10K step tile. The full Step Equity dashboard was removed with Activate & Earn.
// Run: node test/mini-dashboard.test.js
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
let pass = 0, fail = 0;
const check = (n, ok) => { ok ? pass++ : fail++; console.log((ok ? "PASS " : "FAIL ") + n); };

const navStart = html.indexOf("<nav>"), navEnd = html.indexOf("</nav>");
const strip = html.indexOf('id="playEarn10k"');
const home = html.indexOf('class="home-art"');
const heroEnd = html.indexOf('class="zh-powered"') > 0 ? html.indexOf('class="zh-powered"') : html.indexOf('class="zh-hero"');
const tile = html.slice(strip, heroEnd);

check("full #userDash dashboard and Dashboard control are restored; Dashboard sits on the BPP line and links to #userDash",
  /id="userDash"/.test(html) && /id="goToDash"/.test(html) && /function goToUserDash\(/.test(html) && /id="goToDash"[^>]*>Dashboard</.test(html)
  && /id="pfpDefBpp"[^>]*>Get BPP<\/a> <a class="pe-mini-go" id="goToDash" href="#userDash">Dashboard<\/a>/.test(html)
  && html.indexOf('id="userDash"') > html.indexOf('<section id="steps">') && html.indexOf('id="userDash"') < html.indexOf('<section id="battles-hub">'));
check("mini dashboard sits in the 10K step tile, just after the nav and before the home-art ZD mark, not in the nav",
  strip > navEnd && home > 0 && strip < home
  && html.slice(navStart, navEnd).indexOf("miniDash") < 0
  && tile.indexOf('id="miniDash"') > 0);
check("mini shows ZAB bag, TUT sets, and Breath cycles (no second Steps today readout)",
  /id="miniDashZab"/.test(tile) && /<span class="zab"><span class="za-gold">ZA<\/span>[\s\S]*? bag/.test(tile)
  && /id="miniDashTut"/.test(tile) && /TUT sets/.test(tile)
  && /id="miniDashBreath"/.test(tile) && /Breath cycles/.test(tile)
  && html.slice(html.indexOf('id="miniDash"'), home).indexOf("Steps today") < 0);
check("signed-out nudge is present and does not add a second Google or X sign-in button",
  /id="miniDashNudge">Sign in to track your totals</.test(html)
  && tile.indexOf("signInBtn") < 0 && tile.indexOf("signInXBtn") < 0 && tile.indexOf("startPhoneGoogle") < 0);
check("#signInBtn, #signInXBtn, and startPhoneGoogle are unchanged on the page",
  html.includes('id="signInBtn"') && html.includes('id="signInXBtn"') && /function startPhoneGoogle|startPhoneGoogle\(/.test(html));
check("only the nav is pinned in #pinHead; the 10K tile follows it in the flow (clears --navh)",
  /#pinHead\.pin-head\{[^}]*position:\s*fixed/.test(html)
  && !/#playEarn10k[^}]*position:\s*(fixed|sticky)/.test(html)
  && !/\.pe-mini[^{]*\{[^}]*position:\s*(fixed|sticky)/.test(html)
  && html.indexOf('id="pinHead"') < html.indexOf("</header>") && html.indexOf("</header>") < strip
  && /#pinHead \+ #playEarn10k\.pe-10k\{margin-top:calc\(var\(--navh/.test(html));
check("existing 10K strip keeps Steps today and no longer links to the removed Steps tab",
  /class="pe-10k-main"/.test(tile) && !/href="#steps"/.test(tile)
  && /id="playEarnSteps"/.test(tile) && /Steps today/.test(tile));
check("nav wordmark and home-art ZD mark are still present",
  /<a class="logo" href="\/"[\s\S]*?Zabbadat/.test(html.slice(navStart, navEnd))
  && /class="home-art"[\s\S]*?zd-v2-mark\.svg[\s\S]*?class="word">Zabbadat</.test(html.slice(home, home + 600)));
check("tuck fade is gone so the pinned 10K strip stays visible while scrolling",
  !/tuckMiniDash/.test(html)
  && !/#playEarn10k\.pe-10k\.is-tucked/.test(html));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
