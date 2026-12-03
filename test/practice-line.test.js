// The practice-section line: exact text, directly under The practice section's cards, before the Washers section.
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const R = []; const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
const LINE = "Learn coordination, strength, breath, and meditation \u2014 games that make being active the point.";
const m = html.match(/<section id="approach">([\s\S]*?)<\/section>\s*<section class="washers" id="washers">/);
check("practice section found (<h2>The practice</h2>) and followed directly by the Washers section", !!m && /<h2>The practice<\/h2>/.test(m[1]));
const sec = m ? m[1] : "";
check("exact line, em dash, 'make' (not 'makes')", html.includes(`>${LINE}</p>`) && !/games that makes/.test(html));
check("line appears once", html.split(LINE).length === 2);
const tail = sec.slice(sec.lastIndexOf("</div>") + 6).trim();
check("DOM order: heading, lede, card grid, nutrition card, then the practice line as the last element",
  /<a class="card" id="playEarnNutrition" href="#za-honey">[\s\S]*?<h3>Nutrition<\/h3>[\s\S]*?<\/a>\s*<p class="lead" id="practiceLine" style="margin-top:1.6rem">/.test(tail)
  && tail.endsWith(`<p class="lead" id="practiceLine" style="margin-top:1.6rem">${LINE}</p>`));
check("reuses the section's lede class (class=\"lead\"), no new CSS rule", /class="lead" id="practiceLine"/.test(sec) && !/practiceLine\s*\{/.test(html));
check("the practice lede includes time under tension", sec.includes('<p class="lead">Learned coordination, breath, attention, and time under tension, a game that makes being active the point. Health equity starts here.</p>'));
check("compounding paragraph sits in the grid directly under the TUT card, before the other practice cards",
  /<div class="card"><h3>Time Under Tension - <a class="tut-link" href="#tut-board">TUT<\/a><\/h3>[\s\S]*?<p>You can rank it on the tuts board\.<\/p>\s*<\/div>\s*<p id="practiceCompound">Think of it like dollar-cost averaging in investing, or the daily compounding in Atomic Habits\. Small, consistent actions add up, and over time they compound into healthier health equity\. That's very rewarding\.<\/p>\s*<div class="card"><h3>Coordination &amp; strength<\/h3>/.test(sec)
  && /<p class="lead">Learned coordination, breath, attention, and time under tension, a game that makes being active the point\. Health equity starts here\.<\/p>\s*<div class="grid">/.test(sec));
check("compounding line is a full-width grid row on narrow screens, and column 1 row 2 from 1100px so the four cards stay in one desktop row",
  /#approach \.grid > #practiceCompound \{\s*grid-column: 1 \/ -1;/.test(html)
  && /@media \(min-width: 1100px\) \{\s*#approach \.grid > #practiceCompound \{\s*grid-column: 1;\s*grid-row: 2;/.test(html));
const f = R.filter((x) => !x).length; console.log(`\n${R.length - f}/${R.length} passed`); process.exit(f ? 1 : 0);
