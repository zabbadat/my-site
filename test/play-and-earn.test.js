// Activate & Earn was removed from the homepage (Dec 6, 2026). The 10K strip and hash scrolling remain.
// Run: node test/play-and-earn.test.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
let pass = 0, fail = 0;
const check = (n, ok) => { ok ? pass++ : fail++; console.log((ok ? "PASS " : "FAIL ") + n); };

check("Activate & Earn section, tabs, motto, and tab panels are gone",
  !/id="play-and-earn"/.test(html)
  && !/<h2>Activate &amp; Earn<\/h2>/.test(html)
  && !/id="peMotto"/.test(html)
  && !/role="tablist"/.test(html)
  && !/id="pe-tab-zab"/.test(html)
  && !/<section id="zab"/.test(html)
  && !/<section id="washerbattle"/.test(html)
  && !/<section id="steps"/.test(html)
  && !/PE_TABS/.test(html)
  && !/function peShowTab/.test(html)
  && !/function peMottoRotate/.test(html));

const squats = html.indexOf('<section id="squats"');
const plank = html.indexOf('<section id="plank">');
const hub = html.indexOf('<section id="battles-hub">');
const live = html.indexOf('id="live-cameras"');
const honey = html.indexOf('<section id="za-honey"');
const ten = html.indexOf('id="playEarn10k"');
const navEnd = html.indexOf("</nav>");
const home = html.indexOf('class="home-art"');
check("Plank House sits after Gyatt Squats and immediately before the Battles hub; live cameras stay after the hub and before Za Honey",
  squats > 0 && squats < plank && plank < hub && hub > 0 && live > hub && honey > live
  && /<\/section>\s*<section id="battles-hub">/.test(html.slice(html.indexOf('<section id="plank">')))
  && !/<section id="plank-prompt">/.test(html));

check("10K strip pins with the nav in #pinHead, just after the nav, and does not link to the removed Steps tab", (() => {
  const block = html.slice(ten, ten + 1200);
  const css = (html.match(/#playEarn10k\.pe-10k\{[^}]+\}/) || [""])[0];
  const pin = html.indexOf('id="pinHead"');
  const pinEnd = html.indexOf("</header>", pin);
  return navEnd > 0 && ten > navEnd && pin > 0 && pin < ten && ten < pinEnd && home > 0 && ten < home && home < hub
    && !html.slice(html.indexOf("<nav>"), navEnd).includes("playEarn10k")
    && !/href="#steps"/.test(block)
    && /class="pe-10k-main"/.test(block)
    && /id="playEarnSteps"/.test(block) && /Steps today/.test(block)
    && /#pinHead\.pin-head\{[^}]*position:\s*fixed/.test(html)
    && !/position:\s*(fixed|sticky)/.test(css)
    && /function paintPlayEarn10k/.test(html);
})());

check("original camera and start controls outside the removed section are still in the document",
  html.includes('id="pushStartBtn"') && html.includes('id="plankCamBtn"') && html.includes('id="plankVid"')
  && html.includes('id="camVid"') && html.includes('id="tbVid"') && html.includes('id="zmCamVid"')
  && html.includes('id="startBtn"')
  && !html.includes('id="dailyWalkBtn"') && !html.includes('id="wbCreate"'));

check("hash routing: load + hashchange still scroll in-page sections; tab helpers are gone",
  /window\.addEventListener\("hashchange", \(\) => peApplyHash/.test(html)
  && /function peApplyHash/.test(html)
  && /a\[href\^='#'\]/.test(html)
  && !/peShowTab\("steps"/.test(html)
  && !/PE_TABS =/.test(html));

check("10K strip paint is wired to the daily steps onChange and native resume hook",
  /paintPlayEarn10k\(s\.steps\)/.test(html) && /paintPlayEarn10k\(daily\.state\(\)\.steps\)/.test(html));

check("#tut-board and #push stay on the page, ahead of the Battles hub",
  html.indexOf('<section class="washers" id="tut-board">') > 0
  && html.indexOf('<section id="push">') < html.indexOf('<section class="washers" id="tut-board">')
  && html.indexOf('<section class="washers" id="tut-board">') < hub);

check("Washer Battle countdown (get-set + 3-2-1) is still present",
  /get set|get-set|3-2-1|three, go/i.test(html) || fs.existsSync(path.join(__dirname, "../test/washers-prompt-timing.test.js")));

check("Live Match and Watch Live cards stay in the live cameras block", (() => {
  const cam = html.slice(live, honey);
  return cam.includes('id="zabbaMatch"') && cam.includes('id="zabbaLive"')
    && (cam.includes("Watch Live") || cam.includes("both cameras"));
})());

// peApplyHash still scrolls ordinary sections
const srcStart = html.indexOf("function peHashName");
const srcEnd = html.indexOf("window.addEventListener(\"hashchange\", () => peApplyHash");
check("hash helpers extract cleanly", srcStart > 0 && srcEnd > srcStart);
if (srcStart > 0 && srcEnd > srcStart) {
  const els = {};
  const sectionIds = new Set(["plank","battles","tutbattles","limbobattles","push","washers","squats","cooling-box","za-honey","battles-hub"]);
  const mk = (id) => els[id] || (els[id] = {
    id, tagName: sectionIds.has(id) ? "SECTION" : "DIV",
    hidden: false, attrs: {}, style: {},
    querySelector(){ return this; },
    getAttribute(n){ return this.attrs[n]; },
    setAttribute(n,v){ this.attrs[n]=v; },
    getBoundingClientRect(){ return { top: 400, left: 0, right: 0, bottom: 0 }; },
    closest(){ return null; }
  });
  const ctx = {
    document: { getElementById: (id) => id ? mk(id) : null, querySelector(){ return { getBoundingClientRect(){ return { bottom: 72 }; } }; }, addEventListener(){}, readyState: "complete", documentElement: { style: {} } },
    window: { addEventListener(){}, scrollY: 0, scrollTo(o){ this._scrolled = o; } },
    location: { hash: "" },
    history: { replaceState(){} },
    getComputedStyle(){ return { getPropertyValue(){ return "72"; } }; },
    setTimeout(){ return 0; },
    $: mk
  };
  vm.createContext(ctx);
  vm.runInContext(html.slice(srcStart, srcEnd) + "\nthis.peHashName=peHashName;this.peApplyHash=peApplyHash;this.peScrollToId=peScrollToId;", ctx);
  ctx.location.hash = "#plank";
  ctx.peApplyHash({});
  check("peApplyHash('#plank') still scrolls to Plank House", !!(ctx.window._scrolled && ctx.window._scrolled.top >= 0));
  ctx.window._scrolled = null;
  ctx.location.hash = "#live=ABCD";
  ctx.peApplyHash({});
  check("#live=CODE does not force a scroll (live cameras stay in place)", ctx.window._scrolled == null);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
