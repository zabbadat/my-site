// Prove exit goes home (owner-approved, Dec 15, 2026): leaving the prove camera ("x Exit", "Stop and exit", "Stop camera", Esc) used to
// stay on the bare /prove.html?start=1 page, which was white. Now stopAll() goes home after the camera and stream are torn down.
// Browser check of where each exit lands: /workspace/prove-logo-dec15/exit-check.mjs.
const fs = require("fs"), path = require("path");
const R = []; const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };
const root = path.join(__dirname, ".."), js = fs.readFileSync(path.join(root, "prove-stream.js"), "utf8"), html = fs.readFileSync(path.join(root, "prove.html"), "utf8");
const stop = js.slice(js.indexOf("async function stopAll()"), js.indexOf("function leaveToHome()"));
const leave = js.slice(js.indexOf("function leaveToHome()"), js.indexOf("function leaveToHome()") + 1400);
check("stopAll() calls leaveToHome() after the camera tracks are stopped, full screen is left and the stream is taken offline", /t\.stop\(\)/.test(stop) && stop.indexOf("setFs(false)") < stop.indexOf("await goOffline();") && stop.indexOf("await goOffline();") < stop.indexOf("leaveToHome();"));
check("leaveToHome: same-origin referrer and history.length > 1 -> history.back(); otherwise location.replace('/')", /same && root\.history && root\.history\.length > 1\) \{ root\.history\.back\(\); return true; \}/.test(leave) && /root\.location\.replace\("\/"\); return true;/.test(leave) && /new URL\(ref, root\.location\.href\)\.origin === root\.location\.origin/.test(leave));
check("leaveToHome: wrapped in try/catch with fallback location.href = '/'", /try \{[\s\S]*catch \(e\) \{ try \{ root\.location\.href = "\/"; \} catch \(e2\) \{\}/.test(leave));
check("leaveToHome: never leaves the viewer (?watch=) page", /if \(watchCodeFromUrl\(root\.location\.search\)\) return false;/.test(leave) && leave.indexOf("watchCodeFromUrl") < leave.indexOf("history.back"));
for (const [label, re] of [["x Exit (#proveExitX)", /xb\.addEventListener\("click", function \(\) \{ stopAll\(\); \}\)/], ["Stop and exit (#proveStopBtn)", /sb\.addEventListener\("click", function \(\) \{ stopAll\(\); \}\)/], ["Stop camera (#proofCamBtn while running)", /cam\.addEventListener\("click", function \(\) \{ if \(S\.running\) stopAll\(\); else startCamera\(\); \}\)/], ["Esc", /e\.key === "Escape" && S\.fs\) stopAll\(\)/]])
  check(label + " goes through stopAll(), so it lands home", re.test(js));
check("prove.html has a visible 'Back to home' link to /", /<a class="back-home" id="proveBackHome" href="\/">[^<]*Back to home<\/a>/.test(html) && /\.back-home \{[^}]*min-height: 44px/.test(html));
check("prove.html has the site dark background #0e1412 and light text (no white page)", /html \{ background: #0e1412; \}/.test(html) && /body \{[^}]*color: #eef4f1; background: #0e1412; \}/.test(html) && !/color: #111;/.test(html));
check("picker wording stays exactly 'Choose the picture that covers your face.' and no retired lane name", html.includes("Choose the picture that covers your face.") && !new RegExp("po" + "na", "i").test(html + js));
console.log(R.filter(Boolean).length + "/" + R.length + " passed");
process.exit(R.every(Boolean) ? 0 : 1);
