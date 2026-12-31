// Practice TUT card: one statement + two owner lines; the old "hold the plank press" line and general practice line are gone.
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const R = []; const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || why == null ? "" : " :: " + why}`); R.push(!!ok); };
const sec = (html.match(/<section id="approach">([\s\S]*?)<\/section>/) || ["",""])[1];
const cards = sec.match(/<div class="card"[^>]*>[\s\S]*?<\/div>/g) || [];
const tut = cards.find((c) => /<h3>Time Under Tension - /.test(c)) || "";
check("practice section still has four cards; TUT is first, movement/other entries below are unchanged",
  cards.length === 4
  && /<h3>Coordination &amp; strength<\/h3><p>Patterns that organize the body so movement costs less effort\.<\/p>/.test(cards[1])
  && /<h3>Breath & meditation<\/h3>/.test(cards[2])
  && /<h3>10k steps<\/h3>/.test(cards[3]));
check("TUT card heading is unchanged", /<h3>Time Under Tension - <a class="tut-link" href="#tut-board">TUT<\/a><\/h3>/.test(tut));
check("expanded TUT card (owner Dec 5, 2026): definition first, then the bold TUT line, the owner's three lines, then the bold Movements heading over the linked movements, with SloTUT directly under Plank Push Press",
  /<p class="tut-def"[^>]*>Time under tension is how long your muscles stay loaded during a set[^<]*<\/p>\s*<p><strong>TUT is every second you hold the load\.<\/strong><\/p>\s*<p>Time under tension is how long squats, the plank, and push-ups keep your muscles loaded\.<\/p>\s*<p>Your time under tension adds up rep by rep\.<\/p>\s*<p>You can rank it on the tuts board\.<\/p>\s*<p id="tutScience">Time under tension is how long a muscle stays loaded\.[^<]*<\/p>\s*<p><strong>Time Under Tension Movements<\/strong><\/p>\s*<ol class="tut-moves">(\s*<li><a class="btn tut-move-btn" href="#[a-z]+"[^>]*>[^<]+<\/a><\/li>){5}\s*<\/ol>\s*<p class="hs-notice" id="tutHsNotice">Move at your own pace and stop if anything hurts\. Not medical advice\. <a href="\/health-disclaimer">Health &amp; Safety<\/a><\/p>\s*<\/div>/.test(tut));
const deleted = [
  "Hold the pressed plank or keep pushing.",
  "Hold the pressed plank",
  "Hold the plank push press",
  "keep pushing",
  "keep pressing",
  "Your time under tension adds up rep by rep, and you can rank it on the TUTS board."
];
deleted.forEach((t) => check("deleted from the practice section: " + JSON.stringify(t), !sec.includes(t)));
check("the data-app-copy swap for the deleted plank-press line is gone from the TUT card", !/data-app-copy/.test(tut));
check("TUT movements are session-style buttons (class btn tut-move-btn) with SloTUT directly under Plank Push Press",
  /<li><a class="btn tut-move-btn" href="#push" id="tutMovePpp">Plank Push Press<\/a><\/li>\s*<li><a class="btn tut-move-btn" href="#push" id="tutMoveSlotut">SloTUT<\/a><\/li>/.test(tut)
  && /<li><a class="btn tut-move-btn" href="#plank">Plank House<\/a><\/li>/.test(tut)
  && /<li><a class="btn tut-move-btn" href="#squats">Gyatt Squats<\/a><\/li>/.test(tut)
  && /<li><a class="btn tut-move-btn" href="#limbo" id="tutMoveLimbo">Gyatt Limbo Squats<\/a><\/li>/.test(tut));
check("TUT movement button CSS is the 0.9x session pill with yellow-orange-coral (no pink); session --grad is unchanged",
  html.includes("background:linear-gradient(135deg,#C6FF00,#FF8A00,#E2553D)!important")
  && /--grad:linear-gradient\(135deg,#C6FF00,#FF8A00,#FF2E93\)/.test(html)
  && html.includes("padding:.765rem 1.35rem")
  && html.includes("font-size:.855rem")
  && html.includes("min-height:40px")
  && (html.match(/#E2553D/g) || []).length >= 1);
check("hero lead line removed; the only h1 is the #zhTitle title under Za Honey", (html.match(/<h1[\s>]/g) || []).length === 1 && /<div class="zh-title" id="zhTitle">[\s\S]*?<h1>/.test(html) && !/hero-lead/.test(html));
const f = R.filter((x) => !x).length; console.log(`\n${R.length - f}/${R.length} passed`); process.exit(f ? 1 : 0);
