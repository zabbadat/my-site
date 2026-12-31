// Health & Safety Disclaimer and Terms of Use: pages, effective dates, footer links on every HTML page, no checkbox gate.
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const rd = (f) => fs.readFileSync(path.join(root, f), "utf8");
const R = []; const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !why ? "" : " :: " + why}`); R.push(!!ok); };

const disc = rd("health-disclaimer.html");
const terms = rd("terms.html");
const idx = rd("index.html");
const sm = rd("sitemap.xml");

check("health-disclaimer.html exists with the full title and Effective December 31, 2026 near the top",
  /<h1>Health, Safety &amp; Liability Disclaimer<\/h1>/.test(disc)
  && /Effective December 31, 2026/.test(disc)
  && disc.indexOf("Effective December 31, 2026") < disc.indexOf("Not medical advice"));
check("terms.html exists with Terms of Use and Effective December 31, 2026 near the top",
  /<h1>Terms of Use<\/h1>/.test(terms) && /Effective December 31, 2026/.test(terms)
  && terms.indexOf("Effective December 31, 2026") < terms.indexOf("Use of the site"));

const discNeed = [
  "Not medical advice.",
  "Zabbadat and Grokbot Gym Fitness &amp; Wellness provide general fitness, movement, and breathing content",
  "You must be 18 or older, or have a parent's or guardian's permission if you are younger.",
  "Consult a healthcare professional.",
  "Stop if something is wrong.",
  "If you think you are having a medical emergency, call 911.",
  "Never force a breath hold.",
  "Do not do breathing exercises while driving, or in or near water.",
  "Sit or lie down if you feel lightheaded.",
  "Assumption of risk.",
  "Your form, space, and equipment.",
  "Automated tools are estimates.",
  'id="zab"',
  "ZAB is an in-game tok" + "en used only for play on Zabbadat.",
  "It has no cash value, is not money, a security, or property, and cannot be bought, sold, transferred for value, or redeemed for cash.",
  "No purchase is necessary.",
  "Any ZAB stakes between players are points only, not a contest, sweepstakes, or gambling.",
  "ZAB balances are automated, may be adjusted or reversed, and may not be final until verified.",
  "The program may change at any time, and holding ZAB gives no ownership interest.",
  "No overexertion incentive.",
  "No guarantee of results.",
  "No warranties.",
  "Limitation of liability and release.",
  "By using zabbadat.com, you confirm you have read and agree to this disclaimer and are physically able to take part."
];
check("disclaimer carries the owner-approved paragraphs, eligibility, breathing safety, emergency line, and ZAB terms",
  discNeed.every((w) => disc.includes(w)), discNeed.filter((w) => !disc.includes(w)).join(" | "));

const termsNeed = [
  "Use of the site.", "Eligibility.", "User conduct.", "ZAB.", "Intellectual property.",
  "Disclaimer and limitation of liability.", "Governing law.", "Disputes.", "Severability.",
  "Changes to terms.", "Contact.",
  "You must be 18 or older, or have a parent's or guardian's permission if you are younger.",
  'href="/health-disclaimer#zab"',
  'href="/health-disclaimer"',
  'href="/privacy"',
  "State of New Jersey",
  "zabbadat@gmail.com"
];
check("terms cover use, eligibility, conduct, ZAB, IP, liability, New Jersey law, disputes, severability, changes, and contact",
  termsNeed.every((w) => terms.includes(w)), termsNeed.filter((w) => !terms.includes(w)).join(" | "));
check("terms make no on-device or camera-privacy claims",
  !/on-device|never recorded|never uploaded|stays on (your|this) (device|phone)|camera video is never/i.test(terms));

check("sitemap lists /health-disclaimer and /terms",
  sm.includes("<loc>https://www.zabbadat.com/health-disclaimer</loc>")
  && sm.includes("<loc>https://www.zabbadat.com/terms</loc>"));

function htmlFiles(dir, acc) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((ent) => {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === "node_modules" || ent.name === ".git") return;
      htmlFiles(p, acc);
    } else if (/\.html$/.test(ent.name) && !/^google/.test(ent.name)) acc.push(p);
  });
  return acc;
}
const pages = htmlFiles(root, []);
const missingHs = pages.filter((p) => !/href="\/health-disclaimer"/.test(fs.readFileSync(p, "utf8")));
const missingTerms = pages.filter((p) => {
  const h = fs.readFileSync(p, "utf8");
  return /<footer[\s>]/.test(h) && !/href="\/terms"/.test(h);
});
check("Health & Safety footer link is present on every HTML page (" + pages.length + ")",
  missingHs.length === 0, missingHs.map((p) => path.relative(root, p)).join(", "));
check("Terms footer link is present next to Health & Safety on every HTML page with a footer",
  missingTerms.length === 0, missingTerms.map((p) => path.relative(root, p)).join(", "));
check("index footer lists Health & Safety then Terms after Privacy and Delete account",
  /<a href="\/privacy">Privacy<\/a>\s*<a href="\/delete-account">Delete account<\/a>\s*<a href="\/health-disclaimer">Health &amp; Safety<\/a>\s*<a href="\/terms">Terms<\/a>/.test(idx));

check("profile card #who has a Health & Safety Disclaimer button",
  /<div class="who" id="who">[\s\S]*?<a class="btn ghost" id="healthDisclaimerBtn" href="\/health-disclaimer">Health &amp; Safety Disclaimer<\/a>/.test(idx));

const notice = /Move at your own pace and stop if anything hurts\. Not medical advice\. <a href="\/health-disclaimer">Health &amp; Safety<\/a>/;
check("short notices sit near Practice TUTS, push session start, and plank camera start",
  /id="tutHsNotice"/.test(idx) && notice.test(idx)
  && /id="pushStartBtn"[\s\S]{0,400}id="pushHsNotice"/.test(idx)
  && /id="plankCamBtn"[\s\S]{0,400}id="plankHsNotice"/.test(idx)
  && (idx.match(/id="tutHsNotice"|id="pushHsNotice"|id="plankHsNotice"/g) || []).length === 3);

check("no checkbox or acceptance gate for the disclaimer or terms",
  !/type="checkbox"[^>]*(disclaimer|terms|health)/i.test(idx + disc + terms)
  && !/I agree to (the )?(disclaimer|terms)/i.test(idx + disc + terms)
  && !/acceptDisclaimer|healthGate|termsGate|agreeHealth/.test(idx));
check("workout start buttons are still present and ungated",
  /<button class="btn" id="pushStartBtn" type="button">Start set<\/button>/.test(idx)
  && /<button class="btn" id="plankCamBtn" type="button">Start plank camera<\/button>/.test(idx)
  && !/pushStartBtn[^>]*disabled/.test(idx.match(/<button class="btn" id="pushStartBtn"[^>]*>/)[0])
  && !/plankCamBtn[^>]*disabled/.test(idx.match(/<button class="btn" id="plankCamBtn"[^>]*>/)[0]));

check("brand is Zabbadat only, with zero Pona, on the new user-facing pages",
  !/Pona/i.test(disc + terms + idx) && /Zabbadat/.test(disc) && /Zabbadat/.test(terms));
check("hero h1, header, and nav markup are still present",
  /<header[\s>]/.test(idx) && /<nav[\s>]/.test(idx) && (idx.match(/<h1[\s>]/g) || []).length === 1);

console.log(`\n${R.filter(Boolean).length}/${R.length} passed`);
process.exit(R.every(Boolean) ? 0 : 1);
