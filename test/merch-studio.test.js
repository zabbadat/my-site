// Zabbadat Custom Shirt Studio: catalog, state, print spots, Gelato v4 payload, preview-only function.
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const S = require("../merch-studio.js");
const G = require("../gelato-order.js");
const F = require("../netlify/functions/gelato-order.js");
const R = []; const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };
const rd = (f) => fs.readFileSync(path.join(root, f), "utf8");

const page = rd("merch.html"), app = rd("merch-app.js"), studio = rd("merch-studio.js"), idx = rd("index.html");
const retired = new RegExp("p" + "ona", "i");

check("studio page, scripts, BPP icon, and Gelato helper exist",
  ["merch.html", "merch-studio.js", "merch-app.js", "gelato-order.js", "merch-bpp-icon.svg", "netlify/functions/gelato-order.js"].every((f) => fs.existsSync(path.join(root, f))));
check("brand spelling is Zabbadat only on the studio files",
  /Zabbadat/.test(page + studio + app) && !retired.test(page + studio + app + rd("gelato-order.js") + rd("merch-bpp-icon.svg")));
check("homepage is not linked to /merch and index.html is unchanged by a merch nav item",
  !/href="\/merch"/.test(idx) && !/href="\/merch.html"/.test(idx));
check("locked homepage h1 stays verbatim",
  idx.includes('<h1><span class="za-gold">Za</span>bbadat — health equity, gamified wellness, where real unaffiliated AI movement resides to go live &amp; grow your hive.</h1>'));
check("PR #10 hero order stays logo/tagline, giant stage, Powered by Za Honey, single-line eyebrow",
  idx.indexOf('class="home-art"') < idx.indexOf('class="home-line"')
  && idx.indexOf('class="home-line"') < idx.indexOf('id="zhHeroStage"')
  && idx.indexOf('id="zhHeroStage"') < idx.indexOf('<p class="zh-powered">')
  && /<div class="eyebrow">Movement · <span class="zh-brand-word">Brand<\/span> · Breath · 10,000 steps<\/div>/.test(idx));

check("five Bella+Canvas 3001 colors and six sizes",
  S.COLORS.map((c) => c.hex).join(",") === "#111111,#F7F7F5,#3E3F42,#C8C9CB,#D4A017"
  && S.SIZES.join(",") === "S,M,L,XL,2XL,3XL");
check("price copy is labeled as an estimate with the Gelato reference rates",
  /Estimate only/.test(S.PRICE.label) && /\$10\.69/.test(S.PRICE.label) && /\$8\.55/.test(S.PRICE.label) && /\$4\.99/.test(S.PRICE.label) && /\$0\.99/.test(S.PRICE.label));

const logoIds = S.LOGOS.map((l) => l.id);
check("first-class logos: official lockup, ZD emblem, BPP icon, Za Honey logo, zabbadat.com wordmark",
  ["official", "zd", "bpp", "za-honey", "url"].every((id) => logoIds.includes(id))
  && S.logoById("official").src === "/zd-v2-lockup.svg"
  && S.logoById("zd").src === "/zd-v2-mark.svg"
  && S.logoById("bpp").src === "/merch-bpp-icon.svg"
  && S.logoById("za-honey").src === "/za-honey-logo-lg.png"
  && S.logoById("url").text === "zabbadat.com"
  && fs.existsSync(path.join(root, "zd-v2-lockup.svg"))
  && fs.existsSync(path.join(root, "za-honey-logo-lg.png")));
const HOME_ICONS = [
  { id: "icon-flex", file: "merch-icon-flex.svg", path: 'M24 12.5v17M24 29.5l-6 13M24 29.5l6 13M24 20H11v-9M24 20h13v-9M12 20c1-7 8-9 10.5-1M36 20c-1-7-8-9-10.5-1' },
  { id: "icon-ring", file: "merch-icon-ring.svg", path: 'r="10"' },
  { id: "icon-push", file: "merch-icon-push.svg", path: "M34 19 10 27M30 21v11M8 34h34M14 26l-2 8" },
  { id: "icon-stack", file: "merch-icon-stack.svg", path: 'rx="16" ry="6"' },
  { id: "icon-squat", file: "merch-icon-squat.svg", path: "M14.3 12 22.8 22.2M23.6 28.2 9.6 29.4M9.6 29.4 10.4 42M15.4 15.6 5.6 22.4" },
  { id: "icon-limbo", file: "merch-icon-limbo.svg", path: "M8 20 24 8l16 12M12 18v4M36 18v4" }
];
HOME_ICONS.forEach((ic) => {
  const svg = rd(ic.file);
  check("homepage icon mark is selectable and matches the icon band: " + ic.id,
    logoIds.includes(ic.id) && S.logoById(ic.id).src === "/" + ic.file && S.logoById(ic.id).mono
    && idx.includes(ic.path) && svg.includes(ic.path));
});
check("6-icon movement strip is a selectable wide mark using the same homepage paths",
  logoIds.includes("icon-strip") && S.logoById("icon-strip").wide
  && HOME_ICONS.every((ic) => rd("merch-icon-strip.svg").includes(ic.path) || ic.id === "icon-ring")
  && /r="10"/.test(rd("merch-icon-strip.svg")) && /r="3.6"/.test(rd("merch-icon-strip.svg")));
check("studio preview recolors line icons to the selected ink",
  /logo.line/.test(app) && /logo.wide/.test(app) && /is-wide/.test(page));

const phraseTexts = S.PHRASES.map((p) => p.text);
[
  "Cover your face",
  "Promote your brand",
  "Show your market",
  "Be seen without being seen",
  "Brand up, face down",
  "Drop Your Tuts",
  "Breathe. Activate. Score. Win. Rank. Reward.",
  "To move, to breathe, and to walk 10,000 steps",
  "Live from the hive."
].forEach((t) => check("phrase catalog includes exact wording: " + t, phraseTexts.includes(t)));
check("custom phrase sanitizes tags and caps at 60",
  S.sanitizePhrase("  <b>Hi</b> there  ") === "Hi there"
  && S.sanitizePhrase("x".repeat(80)).length === 60
  && S.MAX_CUSTOM === 60);

check("layouts are None, Logo only, Phrase only, Logo + Phrase",
  S.LAYOUTS.map((l) => l.name).join("|") === "None|Logo only|Phrase only|Logo + Phrase");
check("inks and type presets match the studio spec",
  S.INKS.map((i) => i.hex).join(",") === "#D4A017,#FFFFFF,#111111"
  && S.TYPESETS.map((t) => t.name).join("|") === "Bold Sans|Athletic Condensed|Clean Minimal");

const brand = S.applyPreset("brand-up-face-down");
check("preset Brand Up, Face Down: ZD left chest + Brand up, face down back",
  brand.spots.front.layout === "logo" && brand.spots.front.logoId === "zd" && brand.spots.front.placement === "left-chest"
  && brand.spots.back.layout === "phrase" && S.phraseText(brand.spots.back) === "Brand up, face down");
const seen = S.applyPreset("be-seen");
check("preset Be Seen Without Being Seen: BPP center front + phrase back",
  seen.spots.front.logoId === "bpp" && seen.spots.front.placement === "center-chest"
  && S.phraseText(seen.spots.back) === "Be seen without being seen");
const cover = S.applyPreset("cover-promote");
check("preset Cover Your Face · Promote Your Brand fills front, back, and a sleeve",
  cover.spots.front.logoId === "zd" && S.phraseText(cover.spots.front) === "Cover your face"
  && S.phraseText(cover.spots.back) === "Promote your brand"
  && S.phraseText(cover.spots.sleeveLeft) === "Show your market");
const hive = S.applyPreset("hive-10k");
check("preset Hive Movement 10K: Za Honey left chest + 10k phrase back",
  hive.spots.front.logoId === "za-honey" && hive.spots.front.placement === "left-chest"
  && S.phraseText(hive.spots.back) === "To move, to breathe, and to walk 10,000 steps");
const tuts = S.applyPreset("drop-your-tuts");
check("preset Drop Your Tuts: official logo left chest + Drop Your Tuts with zabbadat.com on the back",
  tuts.spots.front.logoId === "official" && tuts.spots.front.placement === "left-chest"
  && tuts.spots.back.layout === "logo-phrase" && tuts.spots.back.logoId === "url"
  && S.phraseText(tuts.spots.back) === "Drop Your Tuts");

check("print areas: front/back 4725×5906, sleeves 1170×1050, embroidery 1200×1200 at 300 DPI",
  S.PRINT.dpi === 300 && S.PRINT.front.w === 4725 && S.PRINT.front.h === 5906
  && S.PRINT.back.w === 4725 && S.PRINT.sleeveLeft.w === 1170 && S.PRINT.sleeveRight.h === 1050
  && S.PRINT.embroidery.gelato === "chest-left-embroidery");
check("left chest embroidery maps to chest-left-embroidery; otherwise front stays front",
  G.fileTypeForSpot("front", { placement: "left-chest", embroidery: true }) === "chest-left-embroidery"
  && G.fileTypeForSpot("front", { placement: "left-chest", embroidery: false }) === "front"
  && G.fileTypeForSpot("back", {}) === "back"
  && G.fileTypeForSpot("sleeveLeft", {}) === "sleeve-left"
  && G.fileTypeForSpot("sleeveRight", {}) === "sleeve-right");

const uid = G.productUid("M", "black");
check("Gelato productUid maps Bella+Canvas 3001 size and color",
  uid === "apparel_product_gca_t-shirt_gsc_crewneck_gcu_unisex_gqa_prm_gsi_m_gco_black_gpr_4-0_bella-and-canvas_3001"
  && G.productUid("2XL", "athletic-heather").includes("gsi_2xl_gco_athletic-heather"));

const payload = G.buildDraftPayload(tuts, { front: "https://cdn.zabbadat.com/front.png", back: "https://cdn.zabbadat.com/back.png" });
const v = G.validateDesign(tuts), pv = G.validatePayload(payload);
check("draft payload is orderType draft with mapped files and never a fabricated order id",
  payload.orderType === "draft" && payload.currency === "USD" && payload.items[0].files.length === 2
  && payload.items[0].files[0].type === "front" && payload.items[0].files[1].type === "back"
  && !payload.id && v.ok && pv.ok);
const emb = S.clone(tuts); emb.spots.front.embroidery = true;
check("embroidery draft file type is chest-left-embroidery",
  G.buildDraftPayload(emb, {}).items[0].files[0].type === "chest-left-embroidery");
check("empty design fails print-area validation", !G.validateDesign(S.defaultState()).ok);
check("public URL helper rejects localhost and accepts https",
  !G.isPublicHttpUrl("http://localhost/x.png") && G.isPublicHttpUrl("https://www.zabbadat.com/front.png"));

check("page lists every logo, phrase, preset, view switcher, save/reset, export, and payload drawer",
  /Zabbadat Official Branded Logo/.test(studio) && /zabbadat.com/.test(page + studio)
  && /Drop Your Tuts/.test(studio) && /Download Print-Ready PNGs/.test(page)
  && /Preview Gelato API Payload/.test(page) && /Copy JSON/.test(page)
  && /data-view-btn="front"/.test(page) && /data-view-btn="back"/.test(page) && /data-view-btn="sleeves"/.test(page)
  && /id="saveBtn"/.test(page) && /id="resetBtn"/.test(page) && /localStorage/.test(studio)
  && /crossOrigin|img.src = src/.test(app));
check("clean /merch route is merch.html and sitemap lists the studio",
  fs.existsSync(path.join(root, "merch.html")) && /rel="canonical" href="https:\/\/www\.zabbadat\.com\/merch"/.test(page)
  && /https:\/\/www\.zabbadat\.com\/merch/.test(rd("sitemap.xml")));

const store = { data: {}, getItem(k) { return this.data[k] || null; }, setItem(k, v) { this.data[k] = String(v); } };
S.saveState(tuts, store);
check("localStorage save/load round-trips the Drop Your Tuts preset",
  S.loadState(store).spots.front.logoId === "official" && S.phraseText(S.loadState(store).spots.back) === "Drop Your Tuts");

(async () => {
  delete process.env.GELATO_API_KEY;
  let r = await F.handler({ httpMethod: "GET", headers: {}, body: "" });
  check("Gelato function GET is 405", r.statusCode === 405);
  r = await F.handler({ httpMethod: "POST", headers: {}, body: "{" });
  check("Gelato function bad JSON is 400", r.statusCode === 400);
  r = await F.handler({ httpMethod: "POST", headers: {}, body: JSON.stringify({ design: S.defaultState() }) });
  check("empty design is rejected", r.statusCode === 400);

  r = await F.handler({ httpMethod: "POST", headers: {}, body: JSON.stringify({ design: tuts, fileUrls: {} }) });
  const body = JSON.parse(r.body);
  check("missing GELATO_API_KEY returns preview-only with the exact draft payload and no fake order id",
    r.statusCode === 200 && body.mode === "preview-only" && body.configured === false
    && /GELATO_API_KEY/.test(body.message) && body.payload.orderType === "draft"
    && !body.gelato && !body.orderId && !/"id":/.test(JSON.stringify(body.gelato || {})));

  process.env.GELATO_API_KEY = "test-gelato-key";
  r = await F.handler({ httpMethod: "POST", headers: {}, body: JSON.stringify({ design: tuts, fileUrls: {} }) });
  const keyed = JSON.parse(r.body);
  check("API key without public PNG URLs stays preview-only and does not invent a Gelato order",
    keyed.mode === "preview-only" && keyed.configured === true && keyed.payload.orderType === "draft" && !keyed.gelato);

  const origFetch = global.fetch;
  global.fetch = async (url, opts) => {
    check("live draft POST targets Gelato Order API v4 with X-API-KEY and orderType draft",
      url === "https://order.gelatoapis.com/v4/orders" && opts.headers["X-API-KEY"] === "test-gelato-key"
      && JSON.parse(opts.body).orderType === "draft");
    return { ok: true, status: 200, text: async () => JSON.stringify({ id: "gelato-real-draft", orderType: "draft" }) };
  };
  r = await F.handler({
    httpMethod: "POST",
    headers: {},
    body: JSON.stringify({
      design: tuts,
      fileUrls: { front: "https://cdn.zabbadat.com/front.png", back: "https://cdn.zabbadat.com/back.png" }
    })
  });
  const live = JSON.parse(r.body);
  check("configured key plus public PNG URLs returns the real Gelato draft response",
    live.mode === "gelato-draft" && live.gelato.id === "gelato-real-draft" && live.gelato.orderType === "draft");
  global.fetch = origFetch;
  delete process.env.GELATO_API_KEY;

  const failed = R.filter((x) => !x).length;
  console.log("\n" + (R.length - failed) + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
