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
  ["Zabba Washers", "#washers", ""],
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

check("TUTS and Plank Push Press tiles still start time-under-tension mode",
  /\["tileTut","tilePpp"\]\.forEach\(\(id\) => \{ if \(\$\(id\)\) \$\(id\)\.onclick = \(e\) => heroGo\("long", e\); \}\);/.test(html));
check("OG push-ups tile still starts sets mode",
  /if \(\$\("tileSets"\)\) \$\("tileSets"\)\.onclick = \(e\) => heroGo\("sets", e\);/.test(html));
check("heroGo still lands on the #push set starter",
  /function heroGo\(mode, e\) \{[\s\S]*?peScrollToId\("push"/.test(html));

const dest = {
  washers: "The Game of Zabba Washers",
  push: "TUTS",
  steps: "Step Equity",
  squats: "Gyatt Squats",
  plank: "Plank House",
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
check("peScrollToId accounts for the sticky nav (and Activate & Earn chrome in that section)",
  /function peCoverBottom\(el, heading\)/.test(helpers) && helpers.includes("getBoundingClientRect().bottom") && helpers.includes("#play-and-earn .pe-chrome") && /peCoverBottom\(el, heading\)/.test(fn));
check("peScrollToId forces an instant jump so html { scroll-behavior: smooth } cannot leave the heading mid-page",
  helpers.includes('style.scrollBehavior = "auto"') && helpers.includes('behavior: "instant"') && helpers.includes("function peInstantScrollTo"));
check("peScrollToId re-aligns after layout shifts and cancels a prior in-flight scroll",
  helpers.includes("1200") && helpers.includes("2000") && helpers.includes("ResizeObserver") && helpers.includes("if (typeof peScrollStop === \"function\") peScrollStop()"));
check("section headings have scroll-margin-top so a native hash jump also clears the nav",
  /section\[id\]\s*>\s*h1\s*,\s*section\[id\]\s*>\s*h2/.test(html) && html.includes("section[id] > h1, section[id] > h2") && /scroll-margin-top:\s*calc\(var\(--navh, 4\.5rem\) \+ \.5rem\)/.test(html));

const ok = R.every(Boolean); console.log(ok ? "ALL PASS" : "SOME FAILED"); process.exit(ok ? 0 : 1);
