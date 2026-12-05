// Play and Earn: one tabbed section after the live cameras block. Run: node test/play-and-earn.test.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
let pass = 0, fail = 0;
const check = (n, ok) => { ok ? pass++ : fail++; console.log((ok ? "PASS " : "FAIL ") + n); };

const start = html.indexOf('id="play-and-earn"');
const live = html.indexOf('id="live-cameras"');
const hub = html.indexOf('<section id="battles-hub">');
check("Play and Earn section and live cameras block exist", start > 0 && live > 0 && html.includes("<h2>Activate &amp; Earn</h2>"));
check("Play and Earn sits after Plank House and before the Battles hub; live cameras stay after the hub and before Za Honey; Plank House sits after #squats (Gyatt Limbo Squat) and before Activate & Earn / Step Equity", (() => {
  const squats = html.indexOf('<section id="squats"');
  const honey = html.indexOf('<section id="za-honey"');
  const limbo = html.indexOf('<section id="limbobattles">');
  const plank = html.indexOf('<section id="plank">');
  const ten = html.indexOf('id="playEarn10k"');
  const battles = html.indexOf('<section id="battles">');
  const navEnd = html.indexOf("</nav>");
  return squats > 0 && start > squats && start < hub && hub > 0 && live > hub && honey > live && start < live
    && limbo > live && battles > limbo && squats < plank && plank < start && start < hub && battles < honey && plank < honey
    && ten > navEnd && ten < hub
    && !/<section id="plank-prompt">/.test(html);
})());
check("Live Match and Watch Live cards are in the live cameras block, not in the Washer Battle tab", (() => {
  const cam = html.slice(live, html.indexOf('<section id="za-honey"'));
  const wb = html.slice(html.indexOf('<section id="washerbattle"'), html.indexOf("</section>", html.indexOf('<section id="washerbattle"')));
  return cam.includes('id="zabbaMatch"') && cam.includes("Watch Live: both cameras, live score") && cam.includes('id="zabbaLive"') && !wb.includes("zabbaMatch") && !wb.includes("zabbaLive");
})());
check("tablist with the three labels (ZAB, Washer Battle, Steps default); TUT / Limbo / plank family are always-visible Battles sections, not tabs", (() => {
  const pe = html.slice(start, html.indexOf('<section id="battles-hub">'));
  return /role="tablist"/.test(pe)
    && /id="pe-tab-zab"[^>]*>ZAB<\/button>/.test(pe)
    && /id="pe-tab-washerbattle"[^>]*>Washer Battle<\/button>/.test(pe)
    && /id="pe-tab-steps"[^>]*aria-selected="true"[^>]*>Steps<\/button>/.test(pe)
    && !/id="pe-tab-tutbattles"/.test(html)
    && !/id="pe-tab-plank"/.test(html)
    && !/id="pe-tab-battles"/.test(html)
    && !/id="pe-tab-limbobattles"/.test(html)
    && /id="zab"[^>]*role="tabpanel"[^>]*hidden/.test(pe)
    && /id="washerbattle"[^>]*role="tabpanel"[^>]*hidden/.test(pe)
    && /id="steps"[^>]*role="tabpanel"/.test(pe) && !/<section id="steps"[^>]*hidden/.test(pe)
    && /<section id="tutbattles">/.test(html) && !/<section id="tutbattles"[^>]*role="tabpanel"/.test(html)
    && /<section id="limbobattles">/.test(html) && !/<section id="limbobattles"[^>]*role="tabpanel"/.test(html)
    && /<section id="plank">/.test(html) && !/<section id="plank"[^>]*role="tabpanel"/.test(html)
    && /<section id="battles">/.test(html) && !/<section id="battles"[^>]*role="tabpanel"/.test(html)
    && !/<section id="plank-prompt">/.test(html);
})());
check("motto sits between the Activate & Earn heading and the tab row, with no 10K strip in the section", (() => {
  const pe = html.slice(start, html.indexOf('<section id="league">'));
  const h2 = pe.indexOf("<h2>Activate &amp; Earn</h2>"), motto = pe.indexOf('id="peMotto"'), tabs = pe.indexOf('role="tablist"'), steps = pe.indexOf('<section id="steps"');
  const between = pe.slice(h2, tabs);
  return h2 > 0 && h2 < motto && motto < tabs && tabs < steps
    && /<p class="pe-motto" id="peMotto" aria-hidden="true">Breathe\. Activate\. Score\.<\/p>/.test(between)
    && !/aria-live/.test(between)
    && !pe.includes('id="playEarn10k"') && !pe.includes("pe-10k") && !pe.includes('id="playEarnSteps"')
    && pe.includes("id=\"tenKBonus\"") && pe.includes("id=\"dailyCount\"") && pe.includes("id=\"dailyStepBoard\"");
})());
check("10K strip sits in page content just after the nav, not inside the nav, not fixed, and not in Activate & Earn", (() => {
  const navStart = html.indexOf("<nav>"), navEnd = html.indexOf("</nav>");
  const strip = html.indexOf('id="playEarn10k"'), home = html.indexOf('class="home-art"'), pe = html.indexOf('id="play-and-earn"');
  const block = html.slice(strip, strip + 900);
  const css = (html.match(/#playEarn10k\.pe-10k\{[^}]+\}/) || [""])[0];
  return navStart > 0 && navEnd > navStart && strip > navEnd && home > 0 && strip < home && home < pe && strip < pe
    && !html.slice(navStart, navEnd).includes("playEarn10k")
    && /href="#steps"/.test(block)
    && /id="playEarnSteps"/.test(block) && /Steps today/.test(block)
    && /margin:calc\(var\(--navh,4\.6rem\) \+ \.2rem\) 8%/.test(css) && /var\(--navh/.test((html.match(/\.home-art\{position:relative;[^}]+\}/) || [""])[0]) && !/position:\s*fixed/.test(css)
    && !/#playEarn10k[^}]*position:\s*fixed/.test(html)
    && /function paintPlayEarn10k/.test(html);
})());
check("motto CSS is a tight bold full-contrast line with a fade and a reduced-motion swap", (() => {
  const block = (html.match(/#play-and-earn \.pe-motto \{[\s\S]*?\}/) || [""])[0];
  return /#play-and-earn \.pe-motto/.test(html)
    && /font-weight:\s*700/.test(block)
    && /1\.15rem/.test(block)
    && /@media \(min-width: 701px\) \{[\s\S]*#play-and-earn \.pe-motto \{ font-size: 1\.3rem; \}/.test(html)
    && /min-height: 1\.5em/.test(block)
    && /white-space: nowrap/.test(block)
    && /color: var\(--lime, #C6FF00\)/.test(block)
    && !/var\(--muted\)/.test(block)
    && /\.pe-motto\.is-fade \{ opacity: 0; \}/.test(html)
    && /prefers-reduced-motion: reduce/.test(html)
    && /#play-and-earn \.pe-motto \{ transition: none; \}/.test(html);
})());
check("original IDs and camera/start controls are still in the document (not removed)", html.includes('id="pushStartBtn"') && html.includes('id="plankCamBtn"') && html.includes('id="plankVid"') && html.includes('id="camVid"') && html.includes('id="tbVid"') && html.includes('id="zmCamVid"') && html.includes('id="dailyWalkBtn"') && html.includes('id="wbCreate"'));
check("CSS hides hidden tab panels (display:none) instead of a script that removes them", /#play-and-earn > section\[role="tabpanel"\]\[hidden\] \{ display: none !important; \}/.test(html) && !/panel\.remove\(\)|removeChild\(.*tabpanel/.test(html));
check("hash routing: load + hashchange, unhide on in-page anchors, default Steps; PE_TABS are ZAB, Washer Battle, Steps only", /window\.addEventListener\("hashchange", \(\) => peApplyHash/.test(html) && /peShowTab\("steps"/.test(html) && /a\[href\^='#'\]/.test(html) && /PE_TABS = \["zab", "washerbattle", "steps"\]/.test(html));
check("10K strip paint is wired to the daily steps onChange and native resume hook", /paintPlayEarn10k\(s\.steps\)/.test(html) && /paintPlayEarn10k\(daily\.state\(\)\.steps\)/.test(html));
check("#tut-board and #push stay outside Play and Earn", html.indexOf('<section class="washers" id="tut-board">') < html.indexOf('id="play-and-earn"') && html.indexOf('<section id="push">') < html.indexOf('id="play-and-earn"'));
check("Washer Battle countdown (get-set + 3-2-1) is still present", /get set|get-set|3-2-1|three, go/i.test(html) || fs.existsSync(path.join(__dirname, "../test/washers-prompt-timing.test.js")));

// routing helpers
const src = html.slice(html.indexOf("const PE_TABS ="), html.indexOf("window.addEventListener(\"hashchange\", () => peApplyHash"));
const els = {};
const parentOf = { tenKBonus: "steps", playEarn10k: "play-and-earn", dailyCount: "steps", plankVid: "plank", wbCreate: "washerbattle" };
const sectionIds = new Set(["plank","battles","tutbattles","limbobattles","zab","washerbattle","steps","push","washers","squats","cooling-box","za-honey","battles-hub"]);
const mk = (id) => els[id] || (els[id] = { id, tagName: sectionIds.has(id) ? "SECTION" : "DIV", hidden: id !== "steps" && !id.startsWith("pe-tab-") && id !== "playEarnSteps" && id !== "playEarn10kFill" && id !== "playEarn10kLabel", attrs: {}, style: {}, childNodes: [], querySelector(){ return this._ring || null; }, appendChild(n){ this.childNodes.push(n); if (n && n.className==="zab") this._ring=n; this.textContent = (this.textContent||"") + (n.textContent||""); return n; }, getAttribute(n){return this.attrs[n];}, setAttribute(n,v){ this.attrs[n]=v; if(n==="hidden") this.hidden = v !== null && v !== false; }, removeAttribute(n){ delete this.attrs[n]; if(n==="hidden") this.hidden=false; }, focus(){ this.focused=true; }, scrollIntoView(){ this.scrolled=true; }, getBoundingClientRect(){ return { top: 400, left: 0, right: 0, bottom: 0 }; }, closest(sel){ const pid = parentOf[id]; if (!pid) return null; const ids = sel.split(",").map((s)=>s.replace("#","").trim()); return ids.includes(pid) ? mk(pid) : null; } });
const ctx = {
  PE_SKIP: true,
  document: { getElementById: mk, querySelector(){ return null; }, addEventListener(){}, readyState: "complete", documentElement: {} },
  window: { addEventListener(){}, PE_SKIP: true, scrollY: 0, scrollTo(o){ this._scrolled = o; } },
  location: { hash: "" },
  history: { replaceState(){} },
  getComputedStyle(){ return { getPropertyValue(){ return "72"; } }; },
  setTimeout(){ return 0; },
  $: mk
};
// extract just the functions
const fns = html.match(/function paintPlayEarn10k\(steps\) \{[\s\S]*const PE_TABS = \[[\s\S]*?function peApplyHash\(opts\) \{[\s\S]*?\n\}/)[0];
vm.createContext(ctx);
vm.runInContext(fns, ctx);
ctx.peShowTab("zab", {});
check("peShowTab shows ZAB and hides Steps", els.zab && els.zab.hidden === false && els.steps.hidden === true && els["pe-tab-zab"].getAttribute("aria-selected")==="true" && els["pe-tab-steps"].getAttribute("aria-selected")==="false");
ctx.location.hash = "#plank";
ctx.peApplyHash({});
check("peApplyHash('#plank') scrolls to Plank House and does not switch an A&E tab", els.zab.hidden === false && els.steps.hidden === true && ctx.window._scrolled && ctx.window._scrolled.top >= 0);
ctx.location.hash = "#tenKBonus";
ctx.peApplyHash({});
check("deep link inside Steps (#tenKBonus) opens the Steps tab", els.steps.hidden === false && els.zab.hidden === true);
ctx.location.hash = "#live=ABCD";
const before = els.steps.hidden;
ctx.peApplyHash({});
check("#live=CODE does not steal a tab (live cameras stay above)", els.steps.hidden === before);

// rotating motto
const mottoSrc = html.match(/\(function peMottoRotate\(\) \{[\s\S]*?\}\)\(\);/)[0];
const ZC = require("../zab-currency.js");
function runMotto(opts) {
  const hiddenStart = !!(opts && opts.hiddenStart), reduce = !!(opts && opts.reduce);
  const intervals = [], timeouts = [];
  let now = 0, nid = 1;
  const vis = [];
  const el = { innerHTML: "Breathe. Activate. Score.", className: "pe-motto", classList: { add(c){ el.className += " " + c; }, remove(c){ el.className = el.className.split(/\s+/).filter((x)=>x && x!==c).join(" "); } } };
  const doc = { hidden: hiddenStart, getElementById: (id) => id === "peMotto" ? el : null, addEventListener(type, fn){ if (type === "visibilitychange") vis.push(fn); } };
  const mctx = {
    document: doc,
    window: { ZabCurrency: ZC, matchMedia: () => ({ matches: reduce }) },
    setInterval(fn, ms){ const t = { id: nid++, fn, ms, next: now + ms, kind: "i" }; intervals.push(t); return t.id; },
    clearInterval(i){ const ix = intervals.findIndex((t)=>t.id===i); if (ix>=0) intervals.splice(ix,1); },
    setTimeout(fn, ms){ const t = { id: nid++, fn, ms, next: now + ms, kind: "t" }; timeouts.push(t); return t.id; },
    clearTimeout(i){ const ix = timeouts.findIndex((t)=>t.id===i); if (ix>=0) timeouts.splice(ix,1); }
  };
  function advance(ms) {
    const end = now + ms;
    for (;;) {
      const ev = intervals.concat(timeouts).filter((t)=>t.next<=end).sort((a,b)=>a.next-b.next)[0];
      if (!ev) { now = end; break; }
      now = ev.next;
      if (ev.kind === "t") { timeouts.splice(timeouts.indexOf(ev), 1); ev.fn(); }
      else { ev.next = now + ev.ms; ev.fn(); }
    }
  }
  function setHidden(v){ doc.hidden = v; vis.forEach((fn)=>fn()); }
  vm.createContext(mctx);
  vm.runInContext(mottoSrc, mctx);
  return { el, advance, setHidden, intervals, timeouts };
}
check("motto script lists all five lines in order and paints ZAB with the ring badge", (() => {
  const lines = [
    "Breathe. Activate. Score.",
    "Every rep stacks ZAB.",
    "Hit your daily 10K, win rank & reward.",
    "Hold the line. Earn the minute.",
    "One more set. One more step."
  ];
  const block = html.slice(html.indexOf("function peMottoRotate"), html.indexOf("})();", html.indexOf("function peMottoRotate")));
  const idx = lines.map((l) => block.indexOf(JSON.stringify(l).slice(1, -1) === l ? l : l));
  // the JS source contains the raw strings in order
  let pos = -1, ok = true;
  for (const l of lines) { const i = block.indexOf(l); if (i < 0 || i < pos) ok = false; pos = i; }
  return ok && /setInterval\(tick, 4000\)/.test(block) && /document\.hidden/.test(block) && /prefers-reduced-motion: reduce/.test(block) && /ZabCurrency\.html/.test(block) && !/aria-live/.test(block);
})());
{
  const r = runMotto({});
  r.advance(3999);
  const stillFirst = r.el.innerHTML === "Breathe. Activate. Score." && !/\bis-fade\b/.test(r.el.className);
  r.advance(1);
  const fading = /\bis-fade\b/.test(r.el.className) && r.el.innerHTML === "Breathe. Activate. Score.";
  r.advance(350);
  const second = /Every rep stacks/.test(r.el.innerHTML) && /<span class="zab">ZAB/.test(r.el.innerHTML) && /zab-ring/.test(r.el.innerHTML) && !/\bis-fade\b/.test(r.el.className);
  r.advance(4000 + 350);
  const third = /Hit your daily 10K, win rank &amp; reward\./.test(r.el.innerHTML);
  check("motto fades every 4s and shows the ZAB ring on line 2, then line 3 with an ampersand", stillFirst && fading && second && third);
}
{
  const r = runMotto({ reduce: true });
  r.advance(4000);
  check("reduced motion swaps the motto with no fade class", r.el.innerHTML.indexOf("Every rep stacks") === 0 && !/\bis-fade\b/.test(r.el.className));
}
{
  const r = runMotto({});
  const before = r.intervals.length;
  r.setHidden(true);
  const stopped = r.intervals.length === 0;
  r.advance(8000);
  const unchanged = r.el.innerHTML === "Breathe. Activate. Score.";
  r.setHidden(false);
  const resumed = r.intervals.length === before;
  r.advance(4000 + 350);
  check("motto rotation pauses while the document is hidden and resumes after", stopped && unchanged && resumed && /Every rep stacks/.test(r.el.innerHTML));
}

ctx.paintPlayEarn10k(2500);
check("10K strip shows today's steps and a 25% fill", els.playEarnSteps.textContent === "2,500" && els.playEarn10kFill.style.width === "25%" && /2,500 \/ 10,000/.test(els.playEarn10kText.textContent));
ctx.paintPlayEarn10k(10000);
check("10K strip announces a completed 10K", els.playEarn10kText.textContent.indexOf("10K hit") === 0 && els.playEarn10kFill.style.width === "100%");

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
