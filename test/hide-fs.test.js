// Today's Hide full-screen breathe view (hide-fs.js): fit math, counter, wiring.
const fs = require("fs");
const path = require("path");
const F = require("../hide-fs.js");
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const src = fs.readFileSync(path.join(root, "hide-fs.js"), "utf8");
const hd = fs.readFileSync(path.join(root, "hide-daily.js"), "utf8");
const R = [];
const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
let s = F.fitSize(366, 600, 1152, 864);
check("fit: portrait phone is width-bound", s.w === 366 && s.h === 274);
s = F.fitSize(1232, 420, 1152, 864);
check("fit: wide desktop is height-bound", s.h <= 420 && s.w === 560);
check("fit: zero stage gives zero", F.fitSize(0, 0, 1152, 864).w === 0);
check("counter 0/5", F.countText(0, 5) === "0/5");
check("counter clamps", F.countText(7, 5) === "5/5" && F.countText(0, 0) === "0/1");
check("intro lasts a beat", F.FS.INTRO_MS >= 1000 && F.FS.INTRO_MS <= 3000);
check("hide-fs.js loads after hide-daily.js and before cooling-box.js",
  html.indexOf('src="/hide-daily.js"') < html.indexOf('src="/hide-fs.js"') && html.indexOf('src="/hide-fs.js"') < html.indexOf('src="/cooling-box.js"'));
check("takeover is fixed full-screen", /#todays-hide\.th-fs \{[^}]*position: fixed; inset: 0/.test(html));
check("rest of page hidden, not dimmed", /\.th-fs-hidden \{ display: none !important; \}/.test(html));
check("intro: ring large over dimmed picture", /th-fs-intro \.th-breath-slot \{ grid-area: stage/.test(html) && /th-fs-intro \.th-stage \{ opacity: \.22/.test(html));
check("never starts or stops a breath itself", !/startSession|\.stop\(\)/.test(src));
check("opens only on a breath start that follows a tap on the Hide ring", /started && !isOpen && tapAt/.test(src));
check("hide-daily exposes refit (pan/zoom re-clamp only)", /refit: function/.test(hd) && /_refit = function \(\) \{ clampPan\(\); applyTransform\(\); \}/.test(hd));
check("close via X, Esc and Back", /todaysHideClose/.test(src) && /Escape/.test(src) && /popstate/.test(src));
if (R.some((x) => !x)) process.exit(1);
