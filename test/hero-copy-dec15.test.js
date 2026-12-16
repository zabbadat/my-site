// Hero copy + brand profile room (owner Dec 15, 10:40-10:53 PM ET). Staged only.
const fs = require("fs"), path = require("path");
let pass = 0, fail = 0;
const check = (n, c) => { if (c) { pass++; console.log("PASS  " + n); } else { fail++; console.log("FAIL  " + n); } };
const root = path.join(__dirname, "..");
const idx = fs.readFileSync(path.join(root, "index.html"), "utf8"), bpp = fs.readFileSync(path.join(root, "bpp.js"), "utf8");
const head = (idx.match(/<p class="zh-proof-head" id="proofHead">([^<]*)<\/p>/) || [])[1];
check("hero headline is exactly 'proof human non-AI'", head === "proof human non-AI");
check("hero headline is one single line: white-space nowrap, no <br>, and slightly larger (clamp up to 5.25rem, was 4.75rem)", /\.zh-proof-text \.zh-proof-head\{font-size:clamp\(1\.9rem,10\.1vw,5\.25rem\);white-space:nowrap;text-wrap:nowrap\}/.test(idx) && !/<br/.test(head || ""));
check("subline 'Proof of any action' unchanged", /<p class="zh-proof-sub" id="proofSub">Proof of any action<\/p>/.test(idx));
const btn = (idx.match(/<button class="btn zh-prove" id="proveBtn"[^>]*>([^<]*)<\/button>/) || []);
check("hero button visible text and aria-label are exactly 'press prove non-robot'", btn[1] === "press prove non-robot" && /id="proveBtn" type="button" aria-label="press prove non-robot"/.test(idx) && !/press it non-robot/.test(idx));
check("hero button still wired to the hard camera sign-in gate, then /prove.html?start=1", idx.includes('$("proveBtn").onclick = () => { const go = () => { location.href = "/prove.html?start=1"; }; if (!requireSignIn("prove", null, { camera: true })) return; go(); };'));
check("hero stack (Dec 16 buttons): #proveBtn, then new #bppSelectHereHero 'brand profile select here', then plain-text #proveDictBtn 'The point is to prove non-AI.' (Dec 16 batch: no longer a button), then the 'Go live, grow your hive.' hint; no 'Prove it non-AI'; 'See the proof' removed", /<button class="btn zh-prove" id="proveBtn"[^>]*>press prove non-robot<\/button>\s*<p class="zh-hero-bpp-row"><button type="button" class="bpp-room-btn" id="bppSelectHereHero" aria-controls="bpp" aria-expanded="false">brand profile select here<\/button><\/p>\s*<p class="zh-hero-dict-row"><span class="zh-hero-dict-text" id="proveDictBtn">The point is to prove non-AI\.<\/span><\/p>\s*<p class="zh-prove-hint" id="proveHint">Go live, grow your hive\.<\/p>/.test(idx) && !/seeProofBtn|zh-see-proof|See the proof/.test(idx));
check("'The point is to prove non-AI.' is plain non-clickable text (Dec 16 batch): no button, no handler; 'Prove it non-AI' gone", !/<button[^>]*id="proveDictBtn"/.test(idx) && !idx.includes('$("proveDictBtn").onclick') && (idx.match(/id="proveDictBtn"/g) || []).length === 1 && !/Prove it non-AI/i.test(idx.replace(/<!--[\s\S]*?-->/g, "").replace(/\/\*[\s\S]*?\*\//g, "")));
const dict = (idx.match(/<p class="home-dict" id="homeDict">([\s\S]*?)<\/p>/) || [])[1] || "";
const dictText = dict.replace(/<span class="zab">[\s\S]*?<\/span>/, "ZAB").replace(/<[^>]+>/g, "");
check("definition: (brand noun), owner-approved wording, period after 'selected brand', then 'Your profile picture covers your face.'",
  dictText === "Zabbadat (brand noun): a movement of action excellence in health equity and gamified wellness, in which any activity counts, including push-ups, plank, squats, steps, breathing, Washers, and go live doing any real action while promoting your selected brand. Your profile picture covers your face. All actions are time under tension. Earn ZAB rewards and rank on the TUTS."
  && /<strong>Zabbadat<\/strong> <i>\(brand noun\)<\/i>/.test(dict) && /<span class="zab">ZAB<svg class="zab-ring"/.test(dict));
check("definition no longer has verb noun, fishing, cooking or setting up a camera", !/verb noun/.test(dict) && !/fishing|cooking|setting up a camera/i.test(dict));
const dEnd = idx.indexOf("</p>", idx.indexOf('<p class="home-dict" id="homeDict">'));
const room = idx.indexOf('<section id="bppRoom"'), sel = idx.indexOf('id="bppSelectHere"'), band = idx.indexOf('<section id="bppSection"'), promo = idx.indexOf('<aside class="promo-banner" id="promoBanner"');
check("'brand profile select here' (#bppSelectHere) stays inside #bppRoom, before the BPP band and #promoBanner; nothing but the definition text between the definition and #bppRoom (Dec 16 buttons)", dEnd < room && room < sel && sel < band && band < promo && /^<\/p>\s*<p class="home-dict-tagline" id="homeDictTagline">Go live, grow your hive\.<\/p>\s*<\/div>\s*<\/div>\s*<section id="bppRoom"/.test(idx.slice(dEnd)) && !/proveDictRow/.test(idx));
check("button label is exactly 'brand profile select here', a real button with aria-controls=bpp", /<button type="button" class="bpp-room-btn" id="bppSelectHere" aria-controls="bpp" aria-expanded="false">brand profile select here<\/button>/.test(idx));
check("room copy: title 'Brand profile pics', body uses the owner's exact text", /<h2 id="bppRoomTitle">Brand profile pics<\/h2>/.test(idx) && idx.includes("<p class=\"bpp-room-lead\" id=\"bppRoomLead\">Pick the picture that covers your face on camera. Your pictures on every camera if you're recorded.</p>"));
check("room preview image #bppRoomImg present, fed by pfp.js pictureSrc()", /<img id="bppRoomImg" src="\/zd-square\.png"/.test(idx) && /bppRoomImg/.test(bpp) && /ZabPfp\.pictureSrc\(\)/.test(bpp));
const wire = bpp.slice(bpp.indexOf('["bppSelectHere", "bppSelectHereHero"].forEach(function (selId)'), bpp.indexOf('var defBpp = $("pfpDefBpp")'));
check("shared handler is bound to both #bppSelectHere and #bppSelectHereHero", wire.length > 0 && bpp.includes('["bppSelectHere", "bppSelectHereHero"].forEach(function (id)') && bpp.includes('var selHere = $(selId);'));
check("button opens the existing picker when signed in (openPicker), and signed out goes to the existing sign-in (#signInBtn/#play) like #pfpDefBpp, no camera", /openPicker\(\)/.test(wire) && /if \(!S\.user\)/.test(wire) && /\$\("signInBtn"\) \|\| \$\("play"\)/.test(wire) && !/getUserMedia/.test(wire));
check("signed out then signed in: picker opens after sign-in (sessionStorage flag consumed in onUser)", /zabBppSelectAfterSignIn/.test(wire) && /zabBppSelectAfterSignIn[\s\S]{0,300}openPicker\(\)/.test(bpp.slice(bpp.indexOf("function onUser"))));
check("existing BPP content kept: card title, lead, Choose a picture, grid, take/upload, caption", ['id="bppTitle"', 'class="bpp-lead"', 'id="bppOpen"', 'id="bppGrid"', 'id="bppTake"', 'id="bppUpload"', 'id="bppCaption"'].every((k) => idx.includes(k)));
check("room hidden in solo camera / cooling full screen", /html\.zab-solo-cam-fs #bppRoom\{display:none/.test(idx) && /html\.zab-cooling-fs #bppRoom\{display:none/.test(idx));
check("zero retired lane name in index.html and bpp.js", !new RegExp("p" + "ona", "i").test(idx + bpp));
console.log("\n" + pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
