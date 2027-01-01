// Go live defaults, scheduled Hive slots, hero promo/live block, Brand copy, and /prove hiveLive label/kind.
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const rd = (f) => fs.readFileSync(path.join(root, f), "utf8");
const idx = rd("index.html"), page = rd("prove.html"), proveJs = rd("prove-stream.js"), wall = rd("hive-live-wall.js");
const rules = rd("firestore.rules"), slotsJs = rd("hive-slots.js"), llms = rd("llms.txt"), m21 = rd("mirror21-test.html");
const PS = require("../prove-stream.js"), H = require("../hive-live-wall.js"), S = require("../hive-slots.js");
const R = []; const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };

const DOCKS = ["coolingWrap", "camWrap", "plankWrap", "sqWrap", "zmCamWrap", "zmLiveSlot", "glbCamWrap"];
function dockChunk(html, id) {
  const i = html.indexOf('data-wl="' + id + '"');
  return i < 0 ? "" : html.slice(i, i + 900);
}

check("all home Go live docks default List on Hive live to checked", DOCKS.every((id) => /<input type="checkbox" data-wl-hive-on checked>/.test(dockChunk(idx, id))));
check("Mirror-21 dock defaults List on Hive live to checked", /data-wl="m21Wrap"[\s\S]{0,900}<input type="checkbox" data-wl-hive-on checked>/.test(m21));
check("no home dock leaves data-wl-hive-on unchecked", !/data-wl-hive-on>/.test(idx) && (idx.match(/data-wl-hive-on checked/g) || []).length === 7);
check("workout-live still publishes only when the Hive box is listed", /if \(on && S\.listed && H\.publish\)/.test(rd("workout-live.js")) && /if \(hiveOn\) sess\.setListed\(!!hiveOn\.checked\)/.test(rd("workout-live.js")));

check("prove hiveLive payload carries a clean label and kind prove", PS.wallLabel() === "Proof" && PS.wallKind() === "prove" && /label: wallLabel\(\), kind: wallKind\(\)/.test(proveJs));
check("prove wall label stays within 40 chars", PS.wallLabel().length > 0 && PS.wallLabel().length <= 40 && PS.wallKind().length <= 24);
check("prove publish writes label and kind onto hiveLive/{code}", /setDoc\(F\.doc\(F\.db, WALL_COLL, code\), \{ uid: uid, code: code, pic: wallPic\(\), viewers:[\s\S]*label: wallLabel\(\), kind: wallKind\(\)/.test(proveJs));

{
  const now = Date.UTC(2026, 11, 24, 15, 7, 0);
  const id = S.slotIdFromMs(now);
  const slots = S.upcomingSlots(now);
  check("slot ids are deterministic 10-minute UTC buckets", id === "20261224-1500" && S.parseSlotId(id).startAt === Date.UTC(2026, 11, 24, 15, 0, 0) && S.parseSlotId(id).endAt === Date.UTC(2026, 11, 24, 15, 10, 0));
  check("picker lists the next 2 hours of 10-minute slots, including the current bucket", slots.length >= 12 && slots.length <= 13 && slots[0].id === "20261224-1500" && slots.every((s) => s.endAt === s.startAt + 600000));
  check("invalid slot ids and non-10-minute minutes are rejected", S.parseSlotId("20261224-1507") === null && S.parseSlotId("nope") === null && S.isValidSlotId("20261224-1510"));
  const ok = S.validateCreate({ uid: "u1", label: "Proof", kind: "prove", startAt: slots[0].startAt, endAt: slots[0].endAt }, slots[0].id, now);
  check("valid create payload is accepted", ok.ok && ok.row.label === "Proof" && ok.row.kind === "prove");
  check("label over 40, kind over 24, and a window that is not 10 minutes are rejected",
    !S.validateCreate({ uid: "u1", label: "x".repeat(41), kind: "prove", startAt: slots[0].startAt, endAt: slots[0].endAt }, slots[0].id, now).ok
    && !S.validateCreate({ uid: "u1", label: "Proof", kind: "k".repeat(25), startAt: slots[0].startAt, endAt: slots[0].endAt }, slots[0].id, now).ok
    && !S.validateCreate({ uid: "u1", label: "Proof", kind: "prove", startAt: slots[0].startAt, endAt: slots[0].startAt + 1 }, slots[0].id, now).ok);
  check("slot state is Open / Booked / Yours", S.slotState(null, "u1") === "open" && S.slotState({ uid: "u2" }, "u1") === "booked" && S.slotState({ uid: "u1" }, "u1") === "yours");
  check("only the owner can cancel; nobody can overwrite a claimed slot", S.canCancel({ uid: "u1" }, "u1") && !S.canCancel({ uid: "u1" }, "u2") && !S.canOverwrite({ uid: "u2" }, "u1") && S.canOverwrite(null, "u1"));
}

{
  const i = rules.indexOf("match /hiveSlots/{slotId}"), end = rules.indexOf("match /{document=**}");
  const blk = i > 0 ? rules.slice(i, end) : "";
  check("rules: hiveSlots block exists before the deny-all catch-all", i > 0 && i < end);
  check("rules: anyone can read hiveSlots", /allow read: if true;/.test(blk));
  check("rules: signed-in create of an unclaimed slot for own uid, with field types, 10-minute window, label and kind caps",
    /allow create: if request\.auth != null/.test(blk)
    && /sn\(\)\.uid == request\.auth\.uid/.test(blk)
    && /sn\(\)\.endAt == sn\(\)\.startAt \+ 600000/.test(blk)
    && /sn\(\)\.label\.size\(\) <= 40/.test(blk)
    && /sn\(\)\.kind\.size\(\) <= 24/.test(blk)
    && /sn\(\)\.createdAt == request\.time/.test(blk)
    && /slotId\.matches\('\^\[0-9\]\{8\}-\(0\[0-9\]\|1\[0-9\]\|2\[0-3\]\)\(00\|10\|20\|30\|40\|50\)\$'\)/.test(blk));
  check("rules: no overwrite; only the owner can delete their slot", /allow update: if false;/.test(blk) && /allow delete: if request\.auth != null && resource\.data\.uid == request\.auth\.uid;/.test(blk));
}

check("index: Schedule a 10-min live slot picker sits in the Hive live section with movement selector, Reserve, Cancel, and sign-in prompt",
  /id="hiveSlots"/.test(idx) && /Schedule a 10-min live slot/.test(idx) && /id="hiveSlotsKind"/.test(idx) && /id="hiveSlotsReserve">Reserve</.test(idx) && /id="hiveSlotsCancel"/.test(idx) && /id="hiveSlotsSignIn">Sign in to reserve a slot</.test(idx)
  && idx.indexOf('id="hiveLiveTop"') < idx.indexOf('id="hiveSlots"') && idx.indexOf('id="hiveSlots"') < idx.indexOf('id="bppRoom"'));
check("index: loads hive-slots.js and binds Firestore hiveSlots", /<script src="\/hive-slots\.js"><\/script>/.test(idx) && /window\.ZabHiveSlots\.bind\(window\.ZabHiveSlotsFs\)/.test(idx) && /collection, query, where, onSnapshot, doc, setDoc, deleteDoc, getDoc/.test(idx));

check("hero eyebrow is Movement · Brand · Breath · 10,000 steps with honey-gold Brand",
  /<div class="eyebrow">Movement · <span class="zh-brand-word">Brand<\/span> · Breath · 10,000 steps<\/div>/.test(idx)
  && /\.zh-title \.eyebrow \.zh-brand-word\{color:#D4A017!important;font-weight:800/.test(idx)
  && /\.zh-title \.eyebrow\{[^}]*white-space:nowrap/.test(idx)
  && /\.zh-title \.eyebrow\{[^}]*font-weight:800/.test(idx));
check("owner-locked hero h1 is unchanged", /<h1><span class="za-gold">Za<\/span>bbadat — health equity, gamified wellness, where real unaffiliated AI movement resides to go live &amp; grow your hive\.<\/h1>/.test(idx));
check("giant hero stage fills the top .zh-hero block with mute, fullscreen, promo reel, and Go live / Schedule slot CTAs; a small Za Honey tile with Powered by: sits under the screen",
  /<div class="zh-hero">\s*<div class="zh-hero-stage" id="zhHeroStage"/.test(idx)
  && /id="zhHeroStage"[\s\S]*?<p class="zh-powered"><span>Powered by:<\/span><\/p>\s*<a class="zh-hero-link" href="#za-honey"/.test(idx)
  && idx.indexOf('id="zhHeroStage"') < idx.indexOf('class="zh-hero-link"')
  && idx.indexOf('class="home-art"') < idx.indexOf('class="home-line"')
  && idx.indexOf('class="home-line"') < idx.indexOf('id="zhHeroStage"')
  && !/<p class="zh-powered"><span>Powered by:<\/span><\/p>\s*<div class="zh-hero">/.test(idx)
  && /class="zh-hero-feed"/.test(idx) && /class="zh-hero-mute"/.test(idx) && /class="zh-hero-full"/.test(idx) && /class="zh-hero-go">Go live</.test(idx) && /class="zh-hero-slot">Schedule slot</.test(idx)
  && /\/promo\/zabbadat-hero-promo\.mp4/.test(idx) && /id="za-honey"/.test(idx));
check("hero mode is live when anyone is live, otherwise promo", H.heroMode(0) === "promo" && H.heroMode(2) === "live");
check("promo playlist is five distinct hooks and skips empty MP4 slots",
  H.PROMO_PLAYLIST.length === 5
  && ["Live from the Hive", "Move. Breathe. Walk 10,000 Steps.", "Za Honey", "Prove Any Action", "Schedule a 10-Minute Live Slot"].every((t) => H.PROMO_PLAYLIST.some((x) => x.title === t))
  && H.PROMO_PLAYLIST.some((x) => x.id === "za-honey" && x.pic === "/za-honey-tile.png" && x.logo === "/za-honey-logo.png")
  && H.PROMO_VIDEO_SRC === "/promo/zabbadat-hero-promo.mp4"
  && H.playablePromo([{ type: "mp4", src: "" }, { type: "spot", title: "Za Honey" }]).length === 1
  && H.nextPromoIndex(4, 5) === 0
  && H.nextReelState({ phase: "video", idx: 0 }, true, 5).phase === "slides"
  && H.nextReelState({ phase: "slides", idx: 4 }, true, 5).phase === "video"
  && H.promoReel(false).length === 5 && H.promoReel(true).length === 6);
check("hive-live-wall paints the hero stage and attaches the live feed there", /function paintHero\(/.test(wall) && /zh-hero-feed/.test(wall) && /heroMode\(liveCount\)/.test(wall) && /zhHeroStage/.test(wall));

check("#hltTitle is the Brand up, face down line, not the duplicate Live from the hive subheading",
  /<h2 id="hltTitle" class="hlw-title">Brand up, face down\. Get seen without being seen\.<\/h2>/.test(idx)
  && !/<h2 id="hltTitle" class="hlw-title">Live from the hive<\/h2>/.test(idx));
check("BPP room lead uses the owner two-line copy; picker lead stays practical",
  /id="bppRoomLead">Pick the picture that covers your face on camera\.<br>Your selection puts your brand on every camera whenever you record or go live\. Be seen without being seen\. Brand up, face down\./.test(idx)
  && /class="bpp-lead"><span data-bpp-label><\/span>: pick the picture that covers your face on camera\./.test(idx)
  && !/id="bppRoomLead">Brand up, face down\./.test(idx));
check("/prove title, subtitle, and meta replace Proof of any action",
  /Brand up, face down/.test(page) && /Get seen without being seen/.test(page) && !/Proof of any action/.test(page));
check("llms.txt and home SEO descriptions carry the new positioning",
  /Brand up, face down/.test(llms) && /Get seen without being seen/.test(llms) && /Brand up, face down/.test(idx)
  && /What does "Brand up, face down" mean\?/.test(llms) && /How do 10-minute Hive live slots work\?/.test(llms) && /Does my camera stay private until I go live\?/.test(llms));
check("home and prove titles, sitemap, and default-on Hive listing copy are updated",
  /<title>Zabbadat™ — Brand Up, Face Down: Go Live &amp; Prove Non-AI<\/title>/.test(idx)
  && /<title>Go Live Face-Covered — Brand Up, Face Down \| Zabbadat<\/title>/.test(page)
  && /<loc>https:\/\/www\.zabbadat\.com\/prove<\/loc>/.test(rd("sitemap.xml"))
  && /<lastmod>2026-12-23<\/lastmod>/.test(rd("sitemap.xml"))
  && /Listed on the Hive schedule/.test(idx)
  && /Come back then and tap Go live/.test(slotsJs)
  && /You're listed on the Hive live wall\. Uncheck to stay link-only\./.test(rd("workout-live.js"))
  && /white-space:normal;text-wrap:balance/.test(idx));
check("brand spelling is Zabbadat only in the new user-facing files", !/Pona/i.test(idx + page + llms + slotsJs + wall) && !/Zabadat/.test(slotsJs + wall.replace(/alternateName": "Zabadat"/g, "")));

async function browser() {
  let pw = null; for (const p of ["playwright", "/workspace/pwtools/node_modules/playwright"]) { try { pw = require(p); break; } catch (e) {} }
  if (!pw || !fs.existsSync("/usr/bin/google-chrome")) { console.log("SKIP  browser pass (playwright or chrome missing)"); return; }
  const http = require("http");
  const types = { ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".css": "text/css", ".webp": "image/webp", ".ico": "image/x-icon", ".json": "application/json", ".mp4": "video/mp4" };
  const srv = http.createServer((q, r) => { let f = decodeURIComponent(q.url.split("?")[0]); if (f === "/") f = "/index.html"; const fp = path.join(root, f); fs.readFile(fp, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": types[path.extname(fp)] || "application/octet-stream" }); r.end(d); }); }).listen(0);
  const port = srv.address().port;
  const b = await pw.chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"], headless: true });
  try {
    for (const vp of [{ w: 390, h: 844, name: "390" }, { w: 1280, h: 800, name: "1280" }]) {
      const c = await b.newContext({ viewport: { width: vp.w, height: vp.h } });
      const p = await c.newPage(); const errs = []; const cons = [];
      p.on("pageerror", (e) => errs.push(String(e)));
      p.on("console", (m) => { if (m.type() === "error") cons.push(m.text()); });
      void cons;
      await p.goto("http://127.0.0.1:" + port + "/", { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(2200);
      const home = await p.evaluate(() => {
        const stage = document.getElementById("zhHeroStage");
        const hero = document.querySelector(".zh-hero");
        const eyebrow = document.querySelector(".zh-title .eyebrow");
        const brand = document.querySelector(".zh-brand-word");
        const slots = document.getElementById("hiveSlots");
        const title = document.getElementById("hltTitle");
        const sr = stage && stage.getBoundingClientRect();
        const screen = stage && stage.querySelector(".zh-hero-screen");
        const scr = screen && screen.getBoundingClientRect();
        const docks = ["coolingWrap", "camWrap", "plankWrap", "sqWrap", "zmCamWrap", "zmLiveSlot", "glbCamWrap"].map((id) => {
          const box = document.querySelector('[data-wl="' + id + '"] [data-wl-hive-on]');
          const go = document.querySelector('[data-wl="' + id + '"] [data-wl-go]');
          return { id: id, checked: !!(box && box.checked), go: !!(go && go.textContent === "Go live") };
        });
        return {
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          heroFits: !!(sr && sr.left >= -1 && sr.right <= window.innerWidth + 1 && sr.width > 40),
          giant: !!(sr && scr && sr.width >= Math.min(window.innerWidth * 0.94, 1100) && (window.innerWidth <= 767 && window.innerHeight > window.innerWidth ? (scr.width / Math.max(scr.height, 1) > 0.7 && scr.width / Math.max(scr.height, 1) < 0.8) : (scr.width / Math.max(scr.height, 1) > 1.6 && scr.width / Math.max(scr.height, 1) < 1.9))),
          smallHoneyTile: (() => { const a = hero && hero.querySelector(".zh-hero-link"); const p = hero && hero.querySelector(".zh-powered"); if (!a || !p || !sr) return false; const ar = a.getBoundingClientRect(); return ar.width >= 100 && ar.width <= 120 && p.getBoundingClientRect().top >= sr.bottom - 2 && /Powered by:/.test(p.textContent); })(),
          mode: stage && stage.getAttribute("data-mode"),
          promoVideo: !!(stage && stage.querySelector(".zh-hero-promo") && !stage.querySelector(".zh-hero-promo").hidden),
          promoShown: !!(stage && ((stage.querySelector(".zh-hero-promo") && !stage.querySelector(".zh-hero-promo").hidden) || (stage.querySelector(".zh-hero-spot") && !stage.querySelector(".zh-hero-spot").hidden))),
          liveHidden: !!(stage && stage.querySelector(".zh-hero-feed") && stage.querySelector(".zh-hero-feed").hidden),
          cta: !!(stage && stage.querySelector(".zh-hero-go") && stage.querySelector(".zh-hero-slot")),
          promoFullShown: !!(stage && stage.querySelector(".zh-hero-full") && !stage.querySelector(".zh-hero-full").hidden),
          promoMuteShown: !!(stage && stage.querySelector(".zh-hero-mute") && !stage.querySelector(".zh-hero-mute").hidden),
          eyebrowFits: (() => { const el = document.querySelector(".zh-title .eyebrow"); if (!el) return false; const r = el.getBoundingClientRect(); return r.left >= 8 && r.right <= window.innerWidth - 8 && el.scrollWidth <= el.clientWidth + 1; })(),
          eyebrow: eyebrow && eyebrow.textContent.replace(/\s+/g, " ").trim(),
          brandColor: brand && getComputedStyle(brand).color,
          title: title && title.textContent,
          slotCount: document.querySelectorAll("#hiveSlotsList .hs-slot").length,
          signIn: !!(document.getElementById("hiveSlotsSignIn") && !document.getElementById("hiveSlotsSignIn").hidden),
          docks: docks
        };
      });
      check("browser " + vp.name + ": giant hero promo reel, Brand eyebrow, slot picker, checked docks, no overflow",
        (vp.w === 390 ? !home.overflow : home.heroFits) && home.giant && home.smallHoneyTile && home.mode === "promo" && home.promoShown && home.liveHidden && home.cta
        && home.eyebrow === "Movement · Brand · Breath · 10,000 steps" && home.brandColor === "rgb(212, 160, 23)" && home.promoFullShown && home.promoMuteShown && home.eyebrowFits
        && home.title === "Brand up, face down. Get seen without being seen."
        && home.slotCount >= 12 && home.signIn && home.docks.every((d) => d.checked && d.go),
        JSON.stringify(home));

      const live = await p.evaluate(() => {
        const now = Date.now();
        window.ZabHiveWall.render([{ id: "ABCDE", code: "ABCDE", pic: "/za-honey-tile.png", viewers: 2, startedAt: now - 5000, updatedAt: now, label: "Proof", kind: "prove" }]);
        const stage = document.getElementById("zhHeroStage");
        const game = document.getElementById("hltSpotGame") || document.querySelector("#hltSpot .hlw-game");
        return {
          mode: stage && stage.getAttribute("data-mode"),
          liveShown: !!(stage && stage.querySelector(".zh-hero-feed") && !stage.querySelector(".zh-hero-feed").hidden),
          mute: stage && stage.querySelector(".zh-hero-mute") && !stage.querySelector(".zh-hero-mute").hidden,
          full: stage && stage.querySelector(".zh-hero-full") && !stage.querySelector(".zh-hero-full").hidden,
          pill: stage && stage.querySelector(".zh-hero-pill") && stage.querySelector(".zh-hero-pill").textContent,
          liveFlag: stage && stage.querySelector(".zh-hero-liveflag") && !stage.querySelector(".zh-hero-liveflag").hidden,
          label: game && game.textContent
        };
      });
      check("browser " + vp.name + ": hero cuts over to the live face-covered stream with mute, fullscreen, LIVE FROM THE HIVE, and Proof label",
        live.mode === "live" && live.liveShown && live.mute && live.full && live.pill === "LIVE FROM THE HIVE" && live.liveFlag && live.label === "Proof", JSON.stringify(live));

      const clicks = await p.evaluate(async () => {
        const out = [];
        for (const id of ["coolingWrap", "camWrap", "plankWrap", "sqWrap", "zmCamWrap", "zmLiveSlot", "glbCamWrap"]) {
          const wrap = document.getElementById(id);
          const dock = document.querySelector('[data-wl="' + id + '"]');
          const go = dock && dock.querySelector("[data-wl-go]");
          if (wrap) wrap.hidden = false;
          if (id === "glbCamWrap") { const limbo = document.getElementById("limbobattles"); if (limbo) limbo.hidden = false; }
          if (go) { go.click(); out.push({ id: id, clicked: true, disabled: !!go.disabled }); }
          else out.push({ id: id, clicked: false });
        }
        return out;
      });
      check("browser " + vp.name + ": all home Go live docks are clickable", clicks.every((x) => x.clicked), JSON.stringify(clicks));
      check("browser " + vp.name + ": no page errors on home", errs.length === 0, errs.join(" | "));
      await c.close();
    }

    const c2 = await b.newContext({ viewport: { width: 1280, height: 800 } });
    const p2 = await c2.newPage(); const errs2 = [];
    p2.on("pageerror", (e) => errs2.push(String(e)));
    await p2.goto("http://127.0.0.1:" + port + "/prove.html", { waitUntil: "domcontentloaded" });
    await p2.waitForTimeout(1200);
    const prove = await p2.evaluate(() => ({
      sub: (document.querySelector("#proofHost .sub") || {}).textContent,
      title: document.title,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1
    }));
    check("browser: /prove shows Brand up, face down positioning and no overflow", prove.sub === "Brand up, face down. Get seen without being seen." && /Brand Up, Face Down/.test(prove.title) && !prove.overflow, JSON.stringify(prove));
    check("browser: no page errors on prove", errs2.length === 0, errs2.join(" | "));

    const c3 = await b.newContext({ viewport: { width: 390, height: 844 } });
    const p3 = await c3.newPage(); const errs3 = [];
    p3.on("pageerror", (e) => errs3.push(String(e)));
    await p3.goto("http://127.0.0.1:" + port + "/mirror21-test.html", { waitUntil: "domcontentloaded" });
    await p3.waitForTimeout(800);
    const m = await p3.evaluate(() => {
      const box = document.querySelector('[data-wl="m21Wrap"] [data-wl-hive-on]');
      const go = document.querySelector('[data-wl="m21Wrap"] [data-wl-go]');
      const wrap = document.getElementById("m21Wrap"); if (wrap) wrap.hidden = false;
      if (go) go.click();
      return { checked: !!(box && box.checked), clicked: !!go, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
    });
    check("browser 390: Mirror-21 Go live dock is checked and clickable", m.checked && m.clicked && !m.overflow, JSON.stringify(m));
    check("browser: no page errors on Mirror-21", errs3.length === 0, errs3.join(" | "));
    await c2.close(); await c3.close();
  } finally { await b.close(); srv.close(); }
}

browser().then(() => { console.log("\n" + R.filter(Boolean).length + "/" + R.length + " passed"); process.exit(R.every(Boolean) ? 0 : 1); }, (e) => { console.log("FAIL  browser pass :: " + (e && e.stack || e)); process.exit(1); });
