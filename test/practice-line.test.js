// The practice-section line: exact text, directly under The practice section's cards, before the Washers section.
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const R = []; const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
const LINE = "Learn coordination, health, attention, and time under tension, a game that makes being active the point.";
const m = html.match(/<section id="approach">([\s\S]*?)<\/section>\s*<section class="washers" id="washers">/);
check("practice section found (<h2>The practice</h2>) and followed directly by the Washers section", !!m && /<h2>The practice<\/h2>/.test(m[1]));
const sec = m ? m[1] : "";
check("exact line, em dash, 'make' (not 'makes')", html.includes(`>${LINE}</p>`) && !/games that makes/.test(html));
check("line appears once", html.split(LINE).length === 2);
const tail = sec.slice(sec.lastIndexOf("</div>") + 6).trim();
check("DOM order: heading, lede, card grid, nutrition card, then the practice line as the last element",
  /<a class="card" id="playEarnNutrition" href="#za-honey">[\s\S]*?<h3>Nutrition<\/h3>[\s\S]*?<\/a>\s*<p class="lead" id="practiceLine" style="margin-top:1.6rem">/.test(tail)
  && tail.endsWith(`<p class="lead" id="practiceLine" style="margin-top:1.6rem">${LINE}</p>
    <p class="lead host-hive-ad"><a href="#host-hive">Inquire about hosting your own honey beehive.</a></p>`));
check("reuses the section's lede class (class=\"lead\"), no new CSS rule", /class="lead" id="practiceLine"/.test(sec) && !/practiceLine\s*\{/.test(html));
check("the brand paragraph sits right after the first practice paragraph", /<p class="lead">A movement building hub for everyone to move, breathe, belong, and go live to grow your hive\.<\/p>\s*<p class="lead">Build your brand while you train\. Go live with your brand picture covering your face, and be seen without being seen\.<\/p>/.test(sec));
check("the practice lede includes time under tension", sec.includes('<p class="lead">Health equity starts here. Learn coordination, breath, strength, and time under tension, all through games that make being active the point.</p>'));
check("the fuel paragraph sits before the compounding paragraph", sec.includes('<p class="lead">Fuel the practice with real, whole food that supports every rep and every breath.</p>'));
check("the Za Honey paragraph sits before the compounding paragraph and links Za Honey to #za-honey", sec.includes('<p class="lead"><a href="#za-honey">Za Honey</a> comes from our own hives: raw, local, and all natural.</p>') && !/ZAB Honey/.test(sec));
check("compounding paragraph sits under the lead and above the TUT card, outside the grid",
  /<p class="lead">Health equity starts here\. Learn coordination, breath, strength, and time under tension, all through games that make being active the point\.<\/p>\s*<p class="lead">Fuel the practice with real, whole food that supports every rep and every breath\.<\/p>\s*<p class="lead"><a href="#za-honey">Za Honey<\/a> comes from our own hives: raw, local, and all natural\.<\/p>\s*<p id="practiceCompound">Small, consistent daily actions build on each other over time\. Each one adds to the next, until they grow into lasting health equity\. That payoff is rewarding, not only physically, but mentally and through in-game rewards too\.<\/p>\s*<div class="grid">\s*<div class="card"[^>]*><h3>Time Under Tension - <a class="tut-link" href="#tut-board">TUT<\/a><\/h3>/.test(sec)
  && !/<div class="grid">[\s\S]*id="practiceCompound"/.test(sec));
check("compounding line is styled outside the grid, with no desktop grid-row placement",
  /#approach > #practiceCompound \{\s*margin: 0 0 1\.15rem;\s*color: var\(--muted\);\s*font-size: \.95rem;\s*line-height: 1\.5;\s*max-width: 36rem;\s*\}/.test(html)
  && !/#approach \.grid > #practiceCompound/.test(html)
  && !/#practiceCompound \{\s*grid-column: 1;\s*grid-row: 2;/.test(html));
const f = R.filter((x) => !x).length; console.log(`\n${R.length - f}/${R.length} passed`); process.exit(f ? 1 : 0);
