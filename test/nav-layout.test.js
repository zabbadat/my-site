// Header nav order + page section order. Run: node test/nav-layout.test.js
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const R = []; const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
const nav = html.slice(html.indexOf("<nav>"), html.indexOf("</nav>"));
const links = [...nav.matchAll(/<a href="(#[^"]+)"[^>]*>(.+?)<\/a>/g)].map((m) => m[1]);
const NAV = ["#approach", "#bpp", "#washers", "#push", "#steps", "#cooling-box", "#plank", "#battles-hub", "#corporate", "#membership"];
check("nav order: Step Equity sits after TUTS, then Breath Equity; Activate & Earn stays out; others keep the original order and Zashers label", JSON.stringify(links) === JSON.stringify(NAV));
check("nav: BPP follows The Practice, then Zashers", /<a href="#approach">The Practice<\/a>\s*<a href="#bpp"[^>]*>BPP<\/a>\s*<a href="#washers">Zashers<\/a>/.test(nav));
check("nav: Step Equity sits after TUTS, then Breath Equity", /<a href="#push" data-go-tuts>TUTS<\/a>\s*<a href="#steps">Step Equity<\/a>\s*<a href="#cooling-box">Breath Equity<\/a>/.test(nav));
check("nav: Plank House link immediately precedes Battles", /<a href="#plank">Plank House<\/a>\s*<a href="#battles-hub">Battles<\/a>/.test(nav));
check("promo banner is New Year Kickoff with a New Year still life, starter-pack line and claim buttons unchanged", (() => {
  const banner = html.slice(html.indexOf('<aside class="promo-banner" id="promoBanner"'), html.indexOf("</aside>", html.indexOf('id="promoBanner"')));
  return /<span class="ff-name">New Year Kickoff<\/span>/.test(banner) && /Get a free Zashers starter pack\./.test(banner) && /data-newyear="hive"/.test(banner) && /href="#claim">Claim my free set<\/a>/.test(banner) && /Start game, challenge a friend/.test(banner) && !/Holiday Frenzy/.test(banner) && !/Fall Frenzy/.test(html) && !/data-holiday=/.test(banner) && !/data-harvest=/.test(html) && !/cornucopia/.test(html) && !/snowflake|wreath|candy cane|Christmas/i.test(banner);
})());
check("holiday special headline is Zabbadat New Year Special, with the same trio links and claim card", (() => {
  const special = html.slice(html.indexOf('id="holidayLead"'), html.indexOf('id="tutsGapPractice"'));
  return /<aside class="holiday-special" id="holidaySpecial" aria-label="Zabbadat New Year Special">\s*<p class="holiday-special-headline">Zabbadat New Year Special<\/p>\s*<p class="holiday-special-tagline">New year, new habits\. Move, breathe, and walk 10,000 steps\.<\/p>/.test(special) && /<a class="holiday-trio-card is-specialty" href="#washers">[\s\S]*?<h3>Pitch Zashers<\/h3>/.test(special) && /<a class="holiday-trio-card" href="#steps">[\s\S]*?<h3>Walk your steps<\/h3>/.test(special) && /<a class="holiday-trio-card" href="#claimForm">[\s\S]*?<h3>Claim your free starter pack<\/h3>/.test(special) && !/Holiday Special/.test(special) && !/this season/.test(special);
})());
check("premium nav: peek and fade kept, no link underline or glow, pink current pill, spy skips hidden sections", !/\.nav-ink/.test(html) && !/#c9b45a/.test(html) && /zd-nav-peek/.test(html) && /fade-r/.test(html) && /prefers-reduced-motion: reduce/.test(html) && /function usable\(/.test(html) && /closest\("\[hidden\]"\)/.test(html) && /#ff2d95/.test(html) && /#f5f7f6/.test(html) && /linear-gradient\(90deg, #ff2d95, #ffe566\)/.test(html) && /\.is-current/.test(html) && /\.zt-badge[^}]*background:#f5f7f6/.test(html) && /font-weight: 700/.test(html.slice(html.indexOf(".logo span"), html.indexOf(".logo span")+200)) && !/translateY\(-2px\)/.test(html.slice(html.indexOf("Premium nav:"), html.indexOf("html.zab-solo-cam-fs nav > div"))) && /text-decoration: none/.test(html.slice(html.indexOf("Premium nav:"), html.indexOf("html.zab-solo-cam-fs nav > div"))) && !/href="#tutbattles"/.test(html.slice(html.indexOf("<nav>"), html.indexOf("</nav>"))));
{ const curStart = html.indexOf("nav > div a:not(.logo).is-current");
  const cur = html.slice(curStart, html.indexOf("@media (prefers-reduced-motion: reduce)", curStart));
  check("active nav pill is a solid #ff2d95 fill behind the label, white weight 800, inset gold ring, hover/focus/active included", /background: #ff2d95/.test(cur) && /background-image: none/.test(cur) && /color: #fff/.test(cur) && /font-weight: 800/.test(cur) && /is-current:hover/.test(cur) && /is-current:focus/.test(cur) && /is-current:active/.test(cur) && /box-shadow: inset 0 0 0 1\.5px #ffe566/.test(cur) && !/linear-gradient/.test(cur));
  const pill = html.slice(html.indexOf("    nav > div a:not(.logo) {"), html.indexOf("    nav > div a:not(.logo):hover"));
  check("inactive nav pills are #ffffff weight 700 with real padding and height", /min-height: 44px/.test(pill) && /padding: \.5rem \.9rem/.test(pill) && /border-radius: 999px/.test(pill) && /font-weight: 700/.test(pill) && /color: #ffffff/.test(pill) && /background: rgba\(255,255,255,\.06\)/.test(pill) && /border: 1px solid rgba\(255,255,255,\.22\)/.test(pill));
  check("Battles has no leftover always-active rule or is-current in HTML; Sign in stays white; logo unchanged", !/is-current/.test(nav) && !/nav a\[href\*=["']#battles/.test(html) && /<a href="#battles-hub">Battles<\/a>/.test(nav) && /src="\/zd-v2-mark\.svg"/.test(nav) && /\.zt-badge[^}]*background:#f5f7f6/.test(html));
  const spy = html.slice(html.indexOf("var pinned="), html.indexOf("try{\n  if(!reduce()"));
  check("spy: no current at top; hash tap landing still marks the target current", /scrollY\|\|0\)<16\)return null/.test(spy) && /location\.hash/.test(spy) && /hashSlack/.test(spy) && /onscrollend/.test(spy) && /setTimeout\(spy,400\)/.test(spy));
  check("spy: a nav tap pins the pill until scroll ends; centering the pill does not use scrollIntoView", /function pin\(/.test(spy) && /pinTimer/.test(spy) && /function sectionFor\(/.test(spy) && /n\.scrollTo/.test(spy) && !/a\.scrollIntoView/.test(spy)); }
check("nav TUTS carries data-go-tuts and uses the same goToTuts path as the TUTS tile; href stays #push for the spy", /<a href="#push" data-go-tuts>TUTS<\/a>/.test(html) && /function goToTuts\(e\)/.test(html) && /goToTuts\(e\); return;/.test(html))

check("nav: TUT Battles link absent", !/href="#tutbattles"/.test(nav) && !/TUT Battles<\/a>/.test(nav));
check("TUT battles section still present with its buttons", /<section id="tutbattles"[^>]*>/.test(html) && /id="tbCreate"/.test(html) && /id="tbJoin"/.test(html) && /id="tbReady"/.test(html));
const sections = [...html.matchAll(/<section[^>]*id="([^"]+)"/g)].map((m) => m[1]);
const SECT = ["proveSection", "hiveLiveTop", "bppRoom", "bppSection", "hiveLiveWall", "approach", "washers", "claim", "play", "board", "cooling-box", "todays-hide", "push", "tut-board", "squats", "plank", "steps", "battles-hub", "tutbattles", "limbobattles", "battles", "za-honey", "league", "corporate", "order", "membership", "host-hive"];
check("section order: the prove non-AI section sits under the icon band and above the definition, then the brand profile room (#bppRoom) holding the Brand Profile (BPP) band; The Practice, then the combined Washers section (#washers, #claim, #play), then Live board; after #squats comes Plank House, then the restored Step Equity section, then Battles hub (Activate & Earn stays gone), TUT Battles, Gyatt Limbo Squat Battles, Plank Battles, then Za Honey", JSON.stringify(sections) === JSON.stringify(SECT));
// Battles hub: between #push (TUT set-push-up) and #tutbattles; lists every battle section; anchors exist.
{ const i = html.indexOf('<section id="battles-hub">'), hub = html.slice(i, html.indexOf("</section>", i));
  check("Drop your tuts sits inside #push above the Push board, then after #squats comes Plank House, then Battles hub, TUT, Limbo, Plank Battles (Activate & Earn removed)", i > html.indexOf('<section id="push">') && html.indexOf('<section id="push">') < html.indexOf('<section class="washers" id="tut-board">') && html.indexOf('<section class="washers" id="tut-board">') < html.indexOf(">Push board<") && html.indexOf(">Push board<") < html.indexOf('<section id="battles-hub">') && sections.indexOf("push") + 1 === sections.indexOf("tut-board") && sections.indexOf("tut-board") + 1 === sections.indexOf("squats") && sections.indexOf("squats") + 1 === sections.indexOf("plank") && sections.indexOf("plank") + 1 === sections.indexOf("steps") && sections.indexOf("steps") + 1 === sections.indexOf("battles-hub") && sections.indexOf("battles-hub") + 1 === sections.indexOf("tutbattles") && sections.indexOf("tutbattles") + 1 === sections.indexOf("limbobattles") && sections.indexOf("limbobattles") + 1 === sections.indexOf("battles") && sections.indexOf("battles") + 1 === sections.indexOf("za-honey") && sections.indexOf("play-and-earn") === -1 && sections.indexOf("zab") === -1 && sections.indexOf("washerbattle") === -1);
  const hrefs = [...hub.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]).concat([...hub.matchAll(/data-battle-tab="([^"]+)"/g)].map((m) => m[1]));
  const battleSections = sections.filter((id) => /<h2>[^<]*Battles<\/h2>/.test(html.slice(html.indexOf('<section'+(html.includes('<section id="'+id+'"')?' id="':' class="washers" id="')+id+'"'), html.indexOf("</h2>", html.indexOf('id="'+id+'"'))+5)) && id !== "battles-hub");
  check("hub lists every battle section on the page (" + battleSections.join(", ") + ")", battleSections.length >= 2 && battleSections.every((id) => hrefs.includes(id)));
  check("every hub link anchor exists", hrefs.length > 0 && hrefs.every((h) => html.includes('id="' + h + '"')));
  check("hub id unique; nav Battles points to #battles-hub", html.split('id="battles-hub"').length === 2 && html.split('id="battles"').length === 2 && /<a href="#battles-hub">Battles<\/a>/.test(nav)); }
// Old Battle Gate (invite links) stays removed; the new Zabba Washer Battle room section replaces it (no nav link).
check("Battle Gate remnants absent: no battle-gate, no ?wb= invite parsing, no Battle Gate text", !/battle-gate/.test(html) && !/parseInvite|wbInvite|wbWake|ZabbaWashersBattle/.test(html) && !/Battle Gate/.test(html));
check("Zabba Washer Battle homepage section is gone; the module file remains; nav has no #washerbattle link", !/<section id="washerbattle"[^>]*>/.test(html) && !/href="#washerbattle">/.test(nav) && !/href="#washerbattle"/.test(html) && fs.existsSync(path.join(__dirname, "..", "washers-battle.js")));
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
  assert(!/href="#washerbattle"/.test(hub) && !/Zabba Washer Battles/.test(hub),'hub no longer has the Zabba Washer Battles card (its target section was removed)');
  assert( !/<section id="washerbattle"[^>]*>/.test(h),'#washerbattle section is gone');
  assert(hub.indexOf('Live Match')<hub.indexOf('Plank Push Press Tuts Battles') && hub.indexOf('Plank Push Press Tuts Battles')<hub.indexOf('Plank Battles'),'Live Match card remains, above Plank Push Press Tuts Battles, then Plank Battles');
  console.log('PASS hub no longer links to the removed Washer Battle section'); }

// Activate & Earn (ZAB, Washer Battle, Steps) removed; TUT / Limbo / plank family still follow the Battles hub
{const h=require('fs').readFileSync(require('path').join(__dirname,'..','index.html'),'utf8');
const pe=h.indexOf('<section id="play-and-earn">'),tk=h.search(/<section id="zab"[^>]*>/),wb=h.search(/<section id="washerbattle"[^>]*>/),steps=h.search(/<section id="steps"[^>]*>/),tut2=h.search(/<section id="tutbattles"[^>]*>/),limbo=h.search(/<section id="limbobattles"[^>]*>/),plank=h.search(/<section id="plank"[^>]*>/),hub=h.indexOf('<section id="battles-hub">'),battles=h.search(/<section id="battles"[^>]*>/),squats=h.search(/<section id="squats"[^>]*>/),ten=h.indexOf('id="playEarn10k"');
if(!(squats>-1&&squats<plank&&plank<steps&&steps<hub&&hub<tut2&&tut2<limbo&&limbo<battles&&ten>0&&ten<hub&&pe<0&&tk<0&&wb<0&&steps>-1)){console.log('FAIL Plank House after Gyatt Squats, Step Equity before Battles hub; Activate & Earn tabs are gone');process.exitCode=1}else console.log('PASS Plank House after Gyatt Squats, Step Equity before Battles hub; Activate & Earn tabs are gone');
if( (h.match(/<section id="zab"[^>]*>/g) || []).length!==0){console.log('FAIL ZAB homepage section is gone');process.exitCode=1}else console.log('PASS ZAB homepage section is gone');}

{ const nav=html.slice(html.indexOf("<nav>"), html.indexOf("</nav>"));
  if(/<a href="#zab">/.test(nav)){console.log("FAIL nav no longer has the ZAB / Activate & Earn top-bar link"); process.exitCode=1;}
  else console.log("PASS nav no longer has the ZAB / Activate & Earn top-bar link");
  if(!/id="ztBadge"/.test(nav)){console.log("FAIL sign-in / ZAB balance badge stays in the nav"); process.exitCode=1;}
  else console.log("PASS sign-in / ZAB balance badge stays in the nav"); }
