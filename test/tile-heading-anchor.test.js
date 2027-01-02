// Home tiles land on the section heading, just below the sticky nav. Run: node test/tile-heading-anchor.test.js
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const R = []; const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };

const games = (html.match(/<div class="home-games"[\s\S]*?<\/div>/) || [""])[0];
const tiles = [...games.matchAll(/<a\b([^>]*)>[\s\S]*?<span>([^<]+)<\/span>/g)].map((m) => ({
  attrs: m[1],
  label: m[2],
  href: (m[1].match(/href="([^"]+)"/) || [])[1] || "",
  id: (m[1].match(/\bid="([^"]+)"/) || [])[1] || ""
}));

check("home-games has 10 tiles", tiles.length === 10);

const expect = [
  ["Zashers", "#washers", ""],
  ["TUTS", "#push", "tileTut"],
  ["OG push-ups", "#push", "tileSets"],
  ["Plank Push Press", "#push", "tilePpp"],
  ["Step Equity", "#steps", ""],
  ["Gyatt Squats", "#squats", "tileSquats"],
  ["Plank House", "#plank", ""],
  ["Breath Equity", "#cooling-box", "tileBreathEquity"],
  ["Nutrition", "#za-honey", "tileNutrition"],
  ["Battles", "#battles-hub", ""]
];
expect.forEach(([label, href, id], i) => {
  const t = tiles[i];
  check(label + " tile keeps href " + href, t && t.label === label && t.href === href && (!id || t.id === id));
});

check("Plank Push Press tile still starts time-under-tension mode at #push",
  /if \(\$\("tilePpp"\)\) \$\("tilePpp"\)\.onclick = \(e\) => heroGo\("long", e\);/.test(html));
check("TUTS tile carries data-go-tuts: it shares the one goToTuts path with the top-bar link (Practice TUT card #tut-card, 22px below the live nav)",
  /<a class="featured" href="#push" id="tileTut" data-go-tuts>/.test(html)
  && /if \(a\.hasAttribute\("data-go-tuts"\)\) \{ goToTuts\(e\); return; \}/.test(html)
  && /function goToTuts\(e\) \{[\s\S]*?replaceState\(null, "", "#tut-def"\)[\s\S]*?peScrollToId\("tut-card", \{ smooth: false, gap: TUT_CARD_GAP \}\)[\s\S]*?flashTutDef\(\)/.test(html)
  && /<div class="card" id="tut-card" tabindex="-1">/.test(html)
  && /<p class="tut-def" id="tut-def">/.test(html)
  && /el\.focus\(\{ preventScroll: true \}\)/.test(html));
check("OG push-ups tile still starts sets mode",
  /if \(\$\("tileSets"\)\) \$\("tileSets"\)\.onclick = \(e\) => heroGo\("sets", e\);/.test(html));
check("heroGo still lands on the #push set starter",
  /function heroGo\(mode, e, targetId\) \{[\s\S]*?peScrollToId\(targetId \|\| "push"/.test(html));

const dest = {
  washers: "Zashers",
  push: "TUTS",
  "tut-board": "Time Under Tension",
  squats: "Gyatt Squats",
  plank: "Plank House",
  steps: "Step Equity",
  "cooling-box": "Breath Equity",
  "za-honey": "Za Honey",
  "battles-hub": "Battles"
};
Object.entries(dest).forEach(([id, title]) => {
  const re = new RegExp('<section[^>]*\\bid="' + id + '"[^>]*>\\s*<h2[^>]*>[\\s\\S]*?' + title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  check("#" + id + " heading is " + title, re.test(html));
});

const fn = html.slice(html.indexOf("function peScrollToId("), html.indexOf("function peApplyHash("));
const helpers = html.slice(html.indexOf("function peHeadingEl("), html.indexOf("function peApplyHash("));
check("peScrollToId aims at the section heading",
  /function peHeadingEl\(el\)/.test(helpers) && helpers.includes(':scope > h1, :scope > h2') && /peHeadingEl\(el\)/.test(fn));
check("peScrollToId accounts for the sticky nav",
  /function peCoverBottom\(el, heading\)/.test(helpers) && helpers.includes("getBoundingClientRect().bottom") && !helpers.includes("#play-and-earn .pe-chrome") && /peCoverBottom\(el, heading\)/.test(fn));
check("peScrollToId forces an instant jump so html { scroll-behavior: smooth } cannot leave the heading mid-page",
  helpers.includes('style.scrollBehavior = "auto"') && helpers.includes('behavior: "instant"') && helpers.includes("function peInstantScrollTo"));
check("peScrollToId re-aligns after layout shifts and cancels a prior in-flight scroll",
  helpers.includes("1200") && helpers.includes("2000") && helpers.includes("ResizeObserver") && helpers.includes("if (typeof peScrollStop === \"function\") peScrollStop()"));
check("section headings have scroll-margin-top so a native hash jump also clears the nav",
  /section\[id\]\s*>\s*h1\s*,\s*section\[id\]\s*>\s*h2/.test(html) && html.includes("section[id] > h1, section[id] > h2") && /scroll-margin-top:\s*calc\(var\(--navh, 4\.5rem\) \+ \.5rem\)/.test(html));

// TUTS card: bold definition line, bold Movements heading, four linked movements; Practice intro lines.
check("TUT card: bold line directly under the definition",
  /<p class="tut-def"[^>]*>[^<]*<\/p>\s*<p><strong>TUT is every second you hold the load\.<\/strong><\/p>/.test(html));
check("TUT card: bold Time Under Tension Movements heading over a numbered list of session-style buttons, with SloTUT directly under Plank Push Press",
  /<p><strong>Time Under Tension Movements<\/strong><\/p>\s*<ol class="tut-moves">\s*<li><a class="btn tut-move-btn" href="#push" id="tutMovePpp">Plank Push Press<\/a><\/li>\s*<li><a class="btn tut-move-btn" href="#push" id="tutMoveSlotut">SloTUT<\/a><\/li>\s*<li><a class="btn tut-move-btn" href="#plank">Plank House<\/a><\/li>\s*<li><a class="btn tut-move-btn" href="#squats">Gyatt Squats<\/a><\/li>\s*<li><a class="btn tut-move-btn" href="#limbo" id="tutMoveLimbo">Gyatt Limbo Squats<\/a><\/li>\s*<\/ol>/.test(html));
check("TUT movement buttons use a yellow-orange-coral gradient (no pink) at 0.9x session-button size",
  html.includes("background:linear-gradient(135deg,#C6FF00,#FF8A00,#E2553D)!important")
  && html.includes("padding:.765rem 1.35rem")
  && html.includes("font-size:.855rem")
  && html.includes("min-height:40px")
  && html.includes(".card ol.tut-moves a.tut-move-btn")
  && !html.includes(".card ol.tut-moves a.tut-move-btn{background:var(--grad)"));
check("list links reuse the tile paths (Plank Push Press = heroGo long; limbo = peScrollToId limbo)",
  html.includes('$("tutMovePpp").onclick = (e) => heroGo("long", e)') && html.includes('id="tutMoveSlotut"') && /tutMoveSlotut"\)\) \$\("tutMoveSlotut"\)\.onclick/.test(html) && html.includes('setPushPace("slow")') && html.includes('peScrollToId("limbo", { smooth: false })'));
check("Practice: two new p.lead lines sit in order above the Learned coordination line",
  /<h2>The practice<\/h2>\s*<p class="lead">A movement building hub for everyone to move, breathe, belong, and go live to grow your hive\.<\/p>\s*<p class="lead">Build your brand while you train\. Go live with your brand picture covering your face, and be seen without being seen\.<\/p>\s*<p class="lead">Zabbadat turns everyday movement into a daily beneficial practice with reward mechanisms in place\.<\/p>\s*<p class="lead">Health equity starts here\. Learn coordination, breath, strength, and time under tension, all through games that make being active the point\.<\/p>/.test(html));
check("the dropped 'A game that makes being active the point.' line is not added", !html.includes('<p class="lead">A game that makes being active the point.</p>'));

const ok = R.every(Boolean); console.log(ok ? "ALL PASS" : "SOME FAILED"); process.exit(ok ? 0 : 1);
