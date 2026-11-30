// Gyatt Limbo Squat page wiring: shares the Gyatt Squats camera (#sqVid) so the PFP cover is the same proven path; the
// limbo line lives on its own overlay canvas (never the model input), under the PFP cover; short copy; nothing saved.
const fs = require("fs"), path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const html = read("index.html"), pg = read("limbo-page.js"), lg = read("limbo-squat-session.js"), pfp = read("pfp.js");
const R = []; const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || why == null ? "" : " :: " + why}`); R.push(!!ok); };
check("scripts: limbo-squat-session.js then limbo-page.js (defer), after squat-page.js", /<script src="\/squat-page\.js" defer><\/script>\s*<script src="\/limbo-squat-session\.js"><\/script>\s*<script src="\/limbo-page\.js" defer><\/script>/.test(html));
const sq = (html.match(/<section id="squats"[\s\S]*?<\/section>/) || [""])[0], sect = (sq.match(/<div id="limbo"[\s\S]*$/) || [""])[0];
check("#limbo block at the end of #squats (same camera panel) with both versions", sect && /id="lbHoldBtn"[^>]*>Limbo hold</.test(sect) && /id="lbSumoBtn"[^>]*>Sumo limbo</.test(sect) && /<h3 id="limboTitle">Gyatt Limbo Squat<\/h3>/.test(sect));
const lead = (sect.match(/<p class="lead" id="limboLead">([^<]*)</) || [])[1] || "";
check("instructions are short (two lines max) and include a breathe cue", lead.length > 0 && lead.length <= 120 && /Breathe/.test(lead), lead.length);
check("no new <video>: limbo reuses #sqVid (production PFP OPEN_IDS unchanged)", (sq.match(/<video /g) || []).length === 1 && !/<video /.test(sect) && /var OPEN_IDS = \{ camVid: 1, plankVid: 1, tbVid: 1, sqVid: 1, zlSelf: 1, zmCamVid: 1, coolingVid: 1 \};/.test(pfp));
check("line canvas: own element in #sqStage after the video, pointer-events none, z-index 1 (PFP cover is z-index 2)", /<video id="sqVid"[^>]*><\/video>\s*<canvas id="lbLine" aria-hidden="true" hidden style="position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:1"><\/canvas>/.test(html) && /z-index:2/.test(pfp));
check("line drawn only on #lbLine (never on the video or the model's input canvas)", /var c = \$\("lbLine"\)/.test(pg) && (pg.match(/getContext\("2d"\)/g) || []).length === 2 && !/drawImage/.test(pg));
check("model input is the PFP snapshot (ZabPfp.input) of the raw video, as every other camera", /det\.estimatePoses\(window\.ZabPfp && window\.ZabPfp\.input \? window\.ZabPfp\.input\(vid, det\) : vid, \{ flipHorizontal: true \}\)/.test(pg));
check("each frame: line first, PFP cover after it (ZabPfp.frame after setLine)", pg.indexOf("setLine(vid, r.lineY") > 0 && pg.indexOf("setLine(vid, r.lineY") < pg.indexOf("window.ZabPfp.frame(vid, kps, t)") && pg.indexOf("setLine(vid, pv ?") < pg.indexOf("window.ZabPfp.frame(vid, kps, t)"));
check("the line is cut out around the face logo (ZabPfp.lastHead circle + margin), so the cover always reads on top", /window\.ZabPfp\.lastHead\("sqVid", performance\.now\(\)\)/.test(pg) && /globalCompositeOperation = "destination-out"/.test(pg) && /head\.r \* k \* 1\.15 \+ 4/.test(pg));
check("line colours are never the proof's pure face green", !/#00ff00|#0f0\b|#39ff88/i.test(pg));
check("thin, semi-transparent line (alpha <= 0.6, width <= 3 px)", /globalAlpha = locked \? 0\.6 : 0\.4/.test(pg) && /lineWidth = locked \? 3 : 2/.test(pg));
check("PFP prepare before the camera request; clear on close; never sets PFP on/off", pg.indexOf("ZabPfp.prepare(vid0)") < pg.indexOf("getUserMedia(H.CAM_CONSTRAINTS)") && /window\.ZabPfp\.clear\("sqVid"\)/.test(pg) && !/ZabPfp\.(setOn|setUser)/.test(pg));
check("no openMask / coverBack / rec.js dark cover in the limbo code", !/openMask|coverBack|ZabRec/.test(pg + lg));
check("camera closes on every end (tracks stopped, wrap hidden, full screen off, line hidden)", /function endSet\(r\) \{[\s\S]*?closeCam\(\);/.test(pg) && /getTracks\(\)\.forEach\(function \(t\) \{ t\.stop\(\); \}\)/.test(pg) && /\$\("sqWrap"\)\.hidden = true/.test(pg) && /H\.camFs\("sqWrap", false\)/.test(pg) && /c\.hidden = !on/.test(pg));
check("one camera at a time: limbo ends a running Gyatt Squats set; Squats (stopOtherCams) stops limbo", /SP\.end\(\)/.test(pg) && /window\.ZabLimboPage && window\.ZabLimboPage\.stop\) window\.ZabLimboPage\.stop\(\)/.test(html));
check("End set button on the camera stops limbo only when limbo is active", /\$\("sqEndBtn"\)\.addEventListener\("click", function \(\) \{ if \(st\.active\) stop\(\); \}\)/.test(pg));
check("line set during the 'Stand tall. One, two, three, Go' countdown (standing), live dashed preview before that", /st\.calibrating = true;[\s\S]*?makeNextSetCountdown\(\{ line: SAY\.start \}\)/.test(pg) && /start: P\.stand \+ "\."/.test(pg) && /previewLine\(kps, vh\)/.test(pg) && /setLineDash/.test(pg));
const sayBlock = (pg.match(/var SAY = \{[\s\S]*?\n  \};/) || [""])[0];
check("every spoken line comes from the owner's prompt list (LB.PROMPT), no other wording", sayBlock && !/"[A-Za-z][^"]*"/.test(sayBlock.replace(/\/\/[^\n]*/g, "").replace(/"\."/g, "")), sayBlock);
check("calibration prompt 'Stand tall, face the camera' (sayAndWait, 1.5 s minimum)", /place: P\.calibrate \+ "\."/.test(pg) && /sayAndWait\(SAY\.place, \{ minMs: 1500/.test(pg));
check("set end speaks 'Done.' on the hold time; no 'Set over' / fail lines", /if \(done\) speak\(SAY\.done\)/.test(pg) && !/Set over|stood_up/.test(pg));
check("practice only: no Firestore save, no ZAB award, no sign-in gate", !/H\.save\(|H\.award\(|requireSignIn/.test(pg));
check("push-session.js only read (createGiveUpWatch), never patched", /ZSS\.createGiveUpWatch\(/.test(lg) && !/ZSS\.[A-Za-z]+ =/.test(lg));
check("spelling: Zabbadat / Gyatt on screen, never Gyot in the page source", !/Gyot/.test(pg + sect) && !/Zabadat|Zabbadatt/.test(pg + sect));
check("owner's flow order: spoken setup (lean, fit) with the short description on the camera -> standing check (line at mid-neck) -> countdown -> 'Squat under the line' -> 'Hold'",
  pg.indexOf("msg(ABOUT)") < pg.indexOf("SAY.setup.length") && pg.indexOf("SAY.setup.length") < pg.indexOf("msg(P.calibrate)") && pg.indexOf("msg(P.calibrate)") < pg.indexOf("makeNextSetCountdown(") && pg.indexOf("makeNextSetCountdown(") < pg.indexOf("speak(SAY.go)") && /coach\("hold"\)/.test(pg) && /setup: \[P\.lean \+ "\.", P\.fit \+ "\."\]/.test(pg));
check("setup prompts are spoken with the shared voice helper (get-set.js sayAndWait / plankSpeak)", /GS\.sayAndWait\(SAY\.setup\[si\]/.test(pg) && /GS\.plankSpeak\(line\)/.test(pg));
check("caption on the camera (#lbCap, in #sqWrap) shows the description and prompts in full screen; hidden when the camera closes", /<p id="lbCap" aria-live="polite" hidden/.test(html) && html.indexOf('id="lbCap"') > html.indexOf('id="sqStage"') && html.indexOf('id="lbCap"') < html.indexOf('id="sqEndBtn"') && /\$\("lbCap"\)\.hidden = !on/.test(pg));
const about = (pg.match(/var ABOUT = "([^"]+)"/) || [])[1] || "";
check("description is short (<= 110 chars)", about.length > 0 && about.length <= 110, about.length);
const nf = R.filter((x) => !x).length; console.log(`\n${R.length - nf}/${R.length} passed`); process.exit(nf ? 1 : 0);
