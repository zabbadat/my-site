// Brand Profile Picker / BPP (bpp.js): the gate, file sniffing, crop, and the owner's hard rule (Dec 6, 2026): every upload / photo is
// conformed to EXACTLY the built-in PFP's pixel size and file format (/zd-square.png: 512 x 512 PNG, RGB 8-bit) and is never
// more bytes than that file. Run: node test/bpp.test.js
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const P = require("../bpp.js");
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? "PASS " : "FAIL ") + n + (x ? "  " + x : "")); };
const deflate = (u) => zlib.deflateSync(u, { level: 9 });
const ref = fs.readFileSync(path.join(__dirname, "..", "zd-square.png")), refInfo = P.pngInfo(new Uint8Array(ref));
check("TARGET matches the live built-in PFP file (/zd-square.png)", refInfo && refInfo.w === P.TARGET.w && refInfo.h === P.TARGET.h && refInfo.colorType === P.TARGET.colorType && refInfo.bitDepth === P.TARGET.bitDepth && ref.length === P.TARGET.maxBytes, JSON.stringify(refInfo) + " bytes=" + ref.length);
check("default preset is that file", P.PRESETS[0].id === P.DEFAULT_ID && P.PRESETS[0].src === P.TARGET.ref);
for (const p of P.PRESETS) check("preset file exists: " + p.src, fs.existsSync(path.join(__dirname, "..", p.src.slice(1))));
check("name + acronym live in one spot: BPP_NAME = Brand Profile Picture / BPP", P.BPP_NAME && P.BPP_NAME.label === "Brand Profile Picture" && P.BPP_NAME.acronym === "BPP");
// gate
check("gate: signed out never", !P.gateAllows({ signedIn: false, member: true, membersOnly: false }));
check("gate: default flag is open (BPP_MEMBERS_ONLY = false)", P.BPP_MEMBERS_ONLY === false && P.gateAllows({ signedIn: true, member: false }));
check("gate: config membersOnly=false -> any signed-in user", P.gateAllows({ signedIn: true, member: false, membersOnly: false }));
check("gate: config membersOnly=true -> non-member blocked", !P.gateAllows({ signedIn: true, member: false, membersOnly: true }));
check("gate: config membersOnly=true -> member allowed", P.gateAllows({ signedIn: true, member: true, membersOnly: true }));
// sniff
const u8 = (s) => new Uint8Array(Buffer.from(s, "binary"));
check("sniff png", P.sniff(new Uint8Array(ref)) === "png");
check("sniff jpeg", P.sniff(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16])) === "jpeg");
check("sniff webp", P.sniff(u8("RIFF\x00\x00\x00\x00WEBPVP8 ")) === "webp");
check("sniff gif", P.sniff(u8("GIF89a....")) === "gif");
check("sniff heic (iPhone ftypheic)", P.sniff(u8("\x00\x00\x00\x18ftypheic\x00\x00\x00\x00mif1heic")) === "heic");
check("sniff heic (ftypmif1)", P.sniff(u8("\x00\x00\x00\x1cftypmif1\x00\x00\x00\x00mif1heic")) === "heic");
check("sniff svg", P.sniff(u8('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"></svg>')) === "svg");
check("sniff bare svg", P.sniff(u8("  <svg viewBox='0 0 1 1'></svg>")) === "svg");
check("sniff renamed .txt", P.sniff(u8("hello, this is a text file renamed to photo.jpg")) === "unknown");
check("sniff 0-byte", P.sniff(new Uint8Array(0)) === "empty");
check("reasons are one line", Object.values(P.REASON).every((r) => r.length < 70 && !/\n/.test(r)));
// crop
const strip = P.cropRect(10000, 100, null, null);
check("10000x100 strip: centred 100x100 square", strip.side === 100 && strip.sx === 4950 && strip.sy === 0, JSON.stringify(strip));
const tall = P.cropRect(3000, 4000, null, null);
check("portrait: square of the width, a little high", tall.side === 3000 && tall.sy < 500, JSON.stringify(tall));
const face = P.cropRect(4000, 3000, { x: 3000, y: 500, width: 400, height: 500 }, null);
check("face box: square centred on the face, inside the picture", Math.abs(face.sx + face.side / 2 - 3200) < 1 && face.sx + face.side <= 4000 && face.sy >= 0, JSON.stringify(face));
const zoom = P.cropRect(1000, 1000, null, { zoom: 2, dx: 1, dy: -1 });
check("adjust: zoom 2 moved right/up stays inside", zoom.side === 500 && zoom.sx === 500 && zoom.sy === 0, JSON.stringify(zoom));
// conform
const W = P.TARGET.w, H = P.TARGET.h; let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const noise = new Uint8Array(W * H * 4); for (let i = 0; i < noise.length; i += 4) { noise[i] = rnd() * 256; noise[i + 1] = rnd() * 256; noise[i + 2] = rnd() * 256; noise[i + 3] = 255; }
const photo = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, d = Math.hypot(x - 256, y - 210); photo[i] = (d < 130 ? 210 : 40 + y / 4) + rnd() * 25; photo[i + 1] = (d < 130 ? 160 : 90 + x / 8) + rnd() * 25; photo[i + 2] = 140 + rnd() * 25; photo[i + 3] = 255; }
const alpha = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, inside = Math.hypot(x - 256, y - 256) < 200; alpha[i] = 255; alpha[i + 1] = 200; alpha[i + 2] = 0; alpha[i + 3] = inside ? 255 : 0; }
const logo = new Uint8Array(W * H * 4); for (let i = 0; i < logo.length; i += 4) { const p = i / 4, x = p % W, y = (p / W) | 0, on = Math.abs(Math.hypot(x - 256, y - 256) - 200) < 10; logo[i] = logo[i + 1] = logo[i + 2] = on ? 255 : 0; logo[i + 3] = 255; }
(async () => {
  for (const [name, px] of [["pure noise (worst case)", noise], ["photo-like", photo], ["transparent PNG", alpha], ["flat logo", logo]]) {
    const o = await P.conform(px, W, H, deflate), info = P.pngInfo(o.bytes);
    check(`${name}: exactly ${W}x${H}, PNG RGB 8-bit (colour type 2), <= ${P.TARGET.maxBytes} bytes`, info && info.w === W && info.h === H && info.colorType === 2 && info.bitDepth === 8 && o.bytes.length <= P.TARGET.maxBytes, `${o.bytes.length} B via ${o.step}`);
    // decodes as a valid PNG (zlib + CRCs)
    let okPng = true; try { const dv = Buffer.from(o.bytes); let off = 8, idat = []; while (off < dv.length) { const len = dv.readUInt32BE(off), type = dv.toString("ascii", off + 4, off + 8); if (type === "IDAT") idat.push(dv.subarray(off + 8, off + 8 + len)); off += 12 + len; } const raw = zlib.inflateSync(Buffer.concat(idat)); okPng = raw.length === H * (W * 3 + 1); } catch (e) { okPng = false; }
    check(`${name}: valid PNG stream (inflates to ${H} rows of ${W * 3 + 1} bytes)`, okPng);
    if (name === "transparent PNG") { // flattened onto the cover backing, no alpha channel
      const raw = zlib.inflateSync(Buffer.from(o.bytes.subarray(41, o.bytes.length - 16)));
      check("transparent PNG: corners flattened to the cover backing #0b0d1a", Math.abs(raw[1] - 11) <= 6 && Math.abs(raw[2] - 13) <= 6 && Math.abs(raw[3] - 26) <= 6, [raw[0], raw[1], raw[2], raw[3]].join(","));
    }
    if (name === "flat logo") check("flat logo keeps full detail (first step)", o.step === "1px/full", o.step);
  }
  check("tighter cap still always fits (falls to a flat colour at worst)", (await P.conform(noise, W, H, deflate, { maxBytes: 1500 })).bytes.length <= 1500);
  check("dataUrlOk: base64 PNG under the cap", P.dataUrlOk("data:image/png;base64," + "A".repeat(41836)) && !P.dataUrlOk("data:image/png;base64," + "A".repeat(41840)) && !P.dataUrlOk("data:image/svg+xml;base64,AAAA") && !P.dataUrlOk("https://x/y.png"));

const site = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const bppSrc = fs.readFileSync(path.join(__dirname, "..", "bpp.js"), "utf8");
check("caption is the rights, consent, and undoxed line", /id="bppCaption">Only upload pictures you have the rights to\. No one else's face without their consent\. Pictures are resized to match the format to cover your face and to keep you undoxed\.</.test(site));
check("title is an h2 (major section heading)", /<h2 id="bppTitle">/.test(site));
check("BPP badge is aria-hidden so it stays out of the h2 name", /<span class="bpp-badge"[^>]*aria-hidden="true"/.test(site));
check("BPP line (name, Brand up, Get BPP, Dashboard) follows the enable-protection switch row in the flow under the pinned nav-only header, after the mini dashboard #playEarn10k", /<p class="pfp-protect-def" id="pfpProtectDef"><span class="pfp-bpp-name">BPP - Brand Profile Picture\.<\/span> <span class="pfp-def-hook">Brand up<\/span> <a class="btn pfp-def-bpp" id="pfpDefBpp" href="#bpp">Get BPP<\/a> <a class="pe-mini-go" id="goToDash" href="#userDash">Dashboard<\/a><\/p>/.test(site) && site.indexOf('id="playEarn10k"') < site.indexOf('id="pfpRow"') && site.indexOf('id="pfpRow"') < site.indexOf('id="pfpProtectDef"') && /#pinHead\.pin-head\{[^}]*position:\s*fixed/.test(site) && site.indexOf('id="pinHead"') < site.indexOf('id="pfpProtectDef"') && site.indexOf("</header>") < site.indexOf('id="playEarn10k"') && !/BPP stands for Brand Profile Picture/.test(site));

check("Get BPP is a primary link on the BPP line with a Brand up hook, not a second button",
  /id="pfpDefBpp" href="#bpp">Get BPP</.test(site)
  && /<span class="pfp-def-hook">Brand up</.test(site)
  && !/<button[^>]*>\s*Brand up\s*</.test(site)
  && !/<button[^>]*>\s*Get BPP\s*</.test(site)
  && /#pfpProtectDef \.pfp-def-bpp\{[^}]*min-height:44px/.test(site)
  && /#pfpProtectDef \.pfp-def-bpp\{[^}]*background:var\(--grad\)/.test(site));
check("vendor files have a long-cache Netlify header", /\/vendor\/\*/.test(fs.readFileSync(path.join(__dirname, "..", "_headers"), "utf8")));
check("heic2any is self-hosted, not loaded from a CDN", fs.existsSync(path.join(__dirname, "..", "vendor", "heic2any.min.js")) && bppSrc.includes("/vendor/heic2any.min.js") && !bppSrc.includes("jsdelivr") && !bppSrc.includes("cdn."));
  check("newId matches the rules' id pattern", P.ID_RE.test(P.newId()));
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
