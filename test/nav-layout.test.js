// Header nav order + page section order. Run: node test/nav-layout.test.js
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const R = []; const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
const nav = html.slice(html.indexOf("<nav>"), html.indexOf("</nav>"));
const links = [...nav.matchAll(/<a href="(#[^"]+)"[^>]*>(.+?)<\/a>/g)].map((m) => m[1]);
const NAV = ["#approach", "#washers", "#push", "#steps", "#cooling-box", "#plank", "#battles-hub", "#corporate", "#membership"];
check("nav order: ZAB / Activate & Earn top-bar link removed; Breath Equity sits directly after Step Equity; others keep the original order and Zabba Washers label", JSON.stringify(links) === JSON.stringify(NAV));
check("nav: Zabba Washers link immediately follows The Practice", /<a href="#approach">The Practice<\/a>\s*<a href="#washers">Zabba Washers<\/a>/.test(nav));
check("nav: Breath Equity link immediately follows Step Equity", /<a href="#steps">Step Equity<\/a>\s*<a href="#cooling-box">Breath Equity<\/a>/.test(nav));
check("nav: Plank House link immediately precedes Battles", /<a href="#plank">Plank House<\/a>\s*<a href="#battles-hub">Battles<\/a>/.test(nav));
check("promo banner is Holiday Frenzy with holiday still life, starter-pack line unchanged", /<span class="ff-name">Holiday Frenzy<\/span>/.test(html) && /Get a free Zabba washer starter pack\./.test(html) && /data-holiday="wreath"/.test(html) && !/Fall Frenzy/.test(html) && !/data-harvest=/.test(html) && !/cornucopia/.test(html));
check("premium nav: peek and fade kept, no link underline or glow, pink current pill, spy skips hidden sections", !/\.nav-ink/.test(html) && !/#c9b45a/.test(html) && /zd-nav-peek/.test(html) && /fade-r/.test(html) && /prefers-reduced-motion: reduce/.test(html) && /function usable\(/.test(html) && /closest\("\[hidden\]"\)/.test(html) && /#ff2d95/.test(html) && /#f5f7f6/.test(html) && /linear-gradient\(90deg, #ff2d95, #ffe566\)/.test(html) && /\.is-current/.test(html) && /\.zt-badge[^}]*background:#f5f7f6/.test(html) && /font-weight: 700/.test(html.slice(html.indexOf(".logo span"), html.indexOf(".logo span")+200)) && !/translateY\(-2px\)/.test(html.slice(html.indexOf("Premium nav:"), html.indexOf("html.zab-solo-cam-fs nav > div"))) && /text-decoration: none/.test(html.slice(html.indexOf("Premium nav:"), html.indexOf("html.zab-solo-cam-fs nav > div"))) && !/href="#tutbattles"/.test(html.slice(html.indexOf("<nav>"), html.indexOf("</nav>"))));
{ const curStart = html.indexOf("nav > div a:not(.logo).is-current");
  const cur = html.slice(curStart, html.indexOf("@media (prefers-reduced-motion: reduce)", curStart));
  check("active nav pill is a solid #ff2d95 fill behind the label, white weight 800, inset gold ring, hover/focus/active included", /background: #ff2d95/.test(cur) && /background-image: none/.test(cur) && /color: #fff/.test(cur) && /font-weight: 800/.test(cur) && /is-current:hover/.test(cur) && /is-current:focus/.test(cur) && /is-current:active/.test(cur) && /box-shadow: inset 0 0 0 1\.5px #ffe566/.test(cur) && !/linear-gradient/.test(cur));
  const pill = html.slice(html.indexOf("    nav > div a:not(.logo) {"), html.indexOf("    nav > div a:not(.logo):hover"));
  check("inactive nav pills are #ffffff weight 700 with real padding and height", /min-height: 44px/.test(pill) && /padding: \.5rem \.9rem/.test(pill) && /border-radius: 999px/.test(pill) && /font-weight: 700/.test(pill) && /color: #ffffff/.test(pill) && /background: rgba\(255,255,255,\.06\)/.test(pill) && /border: 1px solid rgba\(255,255,255,\.22\)/.test(pill));
  check("Battles has no leftover always-active rule or is-current in HTML; Sign in stays white; logo unchanged", !/is-current/.test(nav) && !/nav a\[href\*=["']#battles/.test(html) && /<a href="#battles-hub">Battles<\/a>/.test(nav) && /src="\/zd-v2-mark\.svg"/.test(nav) && /\.zt-badge[^}]*background:#f5f7f6/.test(html));
  const spy = html.slice(html.indexOf("var pinned="), html.indexOf("try{\n  if(!reduce()"));
  check("spy: no current at top; hash tap landing still marks the target current", /scrollY\|\|0\)<16\)return null/.test(spy) && /location\.hash/.test(spy) && /hashSlack/.test(spy) && /onscrollend/.test(spy) && /setTimeout\(spy,400\)/.test(spy));
  check("spy: a nav tap pins the pill until scroll ends; centering the pill does not use scrollIntoView", /function pin\(/.test(spy) && /pinTimer/.test(spy) && /function sectionFor\(/.test(spy) && spy.includes('role")==="tabpanel"') && /n\.scrollTo/.test(spy) && !/a\.scrollIntoView/.test(spy)); }
check("nav TUTS carries data-go-tuts and uses the same goToTuts path as the TUTS tile; href stays #push for the spy", /<a href="#push" data-go-tuts>TUTS<\/a>/.test(html) && /function goToTuts\(e\)/.test(html) && /goToTuts\(e\); return;/.test(html))

check("nav: TUT Battles link absent", !/href="#tutbattles"/.test(nav) && !/TUT Battles<\/a>/.test(nav));
check("TUT battles section still present with its buttons", /<section id="tutbattles"[^>]*>/.test(html) && /id="tbCreate"/.test(html) && /id="tbJoin"/.test(html) && /id="tbReady"/.test(html));
const sections = [...html.matchAll(/<section[^>]*id="([^"]+)"/g)].map((m) => m[1]);
const SECT = ["bppSection", "claim", "approach", "washers", "play", "board", "cooling-box", "todays-hide", "push", "tut-board", "squats", "plank", "play-and-earn", "zab", "washerbattle", "steps", "battles-hub", "tutbattles", "limbobattles", "battles", "za-honey", "league", "corporate", "order", "membership"];
check("section order: the Brand Profile (BPP) band sits under the hero above #claim; after #squats (which contains Gyatt Limbo Squat) comes Plank House, then Activate & Earn (ZAB, Washer Battle, Steps), then Battles hub, TUT Battles, Gyatt Limbo Squat Battles, Plank Battles, then Za Honey", JSON.stringify(sections) === JSON.stringify(SECT));
// Battles hub: between #push (TUT set-push-up) and #tutbattles; lists every battle section; anchors exist.
{ const i = html.indexOf('<section id="battles-hub">'), hub = html.slice(i, html.indexOf("</section>", i));
  check("Drop your tuts sits inside #push above the Push board, then Activate & Earn tabs after #squats, then Battles hub, TUT, Limbo, Plank Battles", i > html.indexOf('<section id="push">') && html.indexOf('<section id="push">') < html.indexOf('<section class="washers" id="tut-board">') && html.indexOf('<section class="washers" id="tut-board">') < html.indexOf(">Push board<") && html.indexOf(">Push board<") < html.indexOf('<section id="play-and-earn">') && sections.indexOf("push") + 1 === sections.indexOf("tut-board") && sections.indexOf("tut-board") + 1 === sections.indexOf("squats") && sections.indexOf("squats") + 1 === sections.indexOf("plank") && sections.indexOf("plank") + 1 === sections.indexOf("play-and-earn") && sections.indexOf("play-and-earn") + 1 === sections.indexOf("zab") && sections.indexOf("zab") + 1 === sections.indexOf("washerbattle") && sections.indexOf("washerbattle") + 1 === sections.indexOf("steps") && sections.indexOf("steps") + 1 === sections.indexOf("battles-hub") && sections.indexOf("battles-hub") + 1 === sections.indexOf("tutbattles") && sections.indexOf("tutbattles") + 1 === sections.indexOf("limbobattles") && sections.indexOf("limbobattles") + 1 === sections.indexOf("battles") && sections.indexOf("battles") + 1 === sections.indexOf("za-honey"));
  const hrefs = [...hub.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  const battleSections = sections.filter((id) => /<h2>[^<]*Battles<\/h2>/.test(html.slice(html.indexOf('<section'+(html.includes('<section id="'+id+'"')?' id="':' class="washers" id="')+id+'"'), html.indexOf("</h2>", html.indexOf('id="'+id+'"'))+5)) && id !== "battles-hub");
  check("hub lists every battle section on the page (" + battleSections.join(", ") + ")", battleSections.length >= 2 && battleSections.every((id) => hrefs.includes(id)));
  check("every hub link anchor exists", hrefs.length > 0 && hrefs.every((h) => html.includes('id="' + h + '"')));
  check("hub id unique; nav Battles points to #battles-hub", html.split('id="battles-hub"').length === 2 && html.split('id="battles"').length === 2 && /<a href="#battles-hub">Battles<\/a>/.test(nav)); }
// Old Battle Gate (invite links) stays removed; the new Zabba Washer Battle room section replaces it (no nav link).
check("Battle Gate remnants absent: no battle-gate, no ?wb= invite parsing, no Battle Gate text", !/battle-gate/.test(html) && !/parseInvite|wbInvite|wbWake|ZabbaWashersBattle/.test(html) && !/Battle Gate/.test(html));
check("Zabba Washer Battle section present (no nav link), module file present", /<section id="washerbattle"[^>]*>/.test(html) && !/href="#washerbattle">/.test(nav) && fs.existsSync(path.join(__dirname, "..", "washers-battle.js")));
check("solo washers intact: Start game, finishGame, gameWake, pocket lock", /id="startBtn" type="button">Start game</.test(html) && /async function finishGame\(/.test(html) && /const gameWake = makeWake\(/.test(html) && /function setPocket\(/.test(html));
const ok = R.filter(Boolean).length; console.log(`\n${ok}/${R.length} passed`); if (ok !== R.length) process.exit(1);

{ const fs=require('fs'),path=require('path'),assert=require('assert');
  const h=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
  const nav=h.slice(h.indexOf('<nav'),h.indexOf('</nav>'));
  assert(nav.includes('<a href="#battles-hub">Battles</a>'),'nav Battles points to hub');
  assert(!nav.includes('href="#battles"'),'nav no longer jumps to plank battles');
  console.log('PASS nav Battles link -> #battles-hub'); }

{ const fs=require('fs'),path=require('path'),assert=require('assert');
  const h=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
  const s=h.indexOf('<section id="battles-hub"'),hub=h.slice(s,h.indexOf('</section>',s));
  assert(/<a class="card" href="#washerbattle"[^>]*><h3>Zabba Washer Battles<\/h3>/.test(hub),'hub has Zabba Washer Battles card -> #washerbattle');
  assert( /<section id="washerbattle"[^>]*>/.test(h),'#washerbattle target exists');
  assert(hub.indexOf('Zabba Washer Battles')<hub.indexOf('Plank Push Press Tuts Battles') && hub.indexOf('Plank Push Press Tuts Battles')<hub.indexOf('Plank Battles'),'Washer Battles card first, above Plank Push Press Tuts Battles, then Plank Battles');
  console.log('PASS hub Zabba Washer Battles card'); }

// Activate & Earn tabs (ZAB, Washer Battle, Steps) after #squats and before Battles hub; TUT / Limbo / plank family follow the hub
{const h=require('fs').readFileSync(require('path').join(__dirname,'..','index.html'),'utf8');
const pe=h.indexOf('<section id="play-and-earn">'),tk=h.search(/<section id="zab"[^>]*>/),wb=h.search(/<section id="washerbattle"[^>]*>/),steps=h.search(/<section id="steps"[^>]*>/),tut2=h.search(/<section id="tutbattles"[^>]*>/),limbo=h.search(/<section id="limbobattles"[^>]*>/),plank=h.search(/<section id="plank"[^>]*>/),hub=h.indexOf('<section id="battles-hub">'),battles=h.search(/<section id="battles"[^>]*>/),squats=h.search(/<section id="squats"[^>]*>/),ten=h.indexOf('id="playEarn10k"');
if(!(squats>-1&&squats<plank&&plank<pe&&pe<tk&&tk<wb&&wb<steps&&steps<hub&&hub<tut2&&tut2<limbo&&limbo<battles&&ten>0&&ten<hub)){console.log('FAIL Plank House after Gyatt Squats / before Activate & Earn, then ZAB / Washer Battle / Steps, then Battles hub');process.exitCode=1}else console.log('PASS Plank House after Gyatt Squats / before Activate & Earn, then ZAB / Washer Battle / Steps, then Battles hub');
if( (h.match(/<section id="zab"[^>]*>/g) || []).length!==1){console.log('FAIL ZAB section appears once');process.exitCode=1}else console.log('PASS ZAB section appears once');}

{ const nav=html.slice(html.indexOf("<nav>"), html.indexOf("</nav>"));
  if(/<a href="#zab">/.test(nav)){console.log("FAIL nav no longer has the ZAB / Activate & Earn top-bar link"); process.exitCode=1;}
  else console.log("PASS nav no longer has the ZAB / Activate & Earn top-bar link");
  if(!/id="ztBadge"/.test(nav)){console.log("FAIL sign-in / ZAB balance badge stays in the nav"); process.exitCode=1;}
  else console.log("PASS sign-in / ZAB balance badge stays in the nav"); }
