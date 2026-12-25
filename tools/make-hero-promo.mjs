#!/usr/bin/env node
/**
 * Rebuild the homepage #zhHeroStage promo clips.
 * Same nine cards, copy, and ~54.53s pacing as promo/zabbadat-hero-promo.mp4.
 * Landscape 1920x1080 and portrait 1080x1440 (3:4) with large high-contrast type.
 *
 *   node tools/make-hero-promo.mjs
 */
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { spawnSync } from "child_process";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "promo");
const workDir = path.join("/tmp", "zabbadat-hero-promo-build");
const DURATION = 54.533333;
const FADE = 0.5;
const CARD_COUNT = 9;
const CARD_LEN = (DURATION + (CARD_COUNT - 1) * FADE) / CARD_COUNT; // 6.5037s so 9 cards + 8 fades = 54.533s
const FPS = 30;

const chrome = ["/usr/bin/google-chrome", "/usr/local/bin/google-chrome"].find((p) => fs.existsSync(p));
if (!chrome) {
  console.error("google-chrome is required to render promo cards");
  process.exit(1);
}

let pw = null;
for (const p of ["playwright", path.join(root, "node_modules/playwright")]) {
  try { pw = require(p); break; } catch (e) {}
}
if (!pw) {
  console.error("playwright is required");
  process.exit(1);
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  if (r.status !== 0) {
    console.error(cmd, args.join(" "), "failed", r.status);
    process.exit(r.status || 1);
  }
}

function cardHtml(orient) {
  const portrait = orient === "portrait";
  const W = portrait ? 1080 : 1920;
  const H = portrait ? 1440 : 1080;
  const zd = "zd-square.png";
  const honey = "za-honey-tile.png";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Zabbadat promo card</title>
<style>
  @font-face { font-family: Figtree; src: url("fonts/figtree-700.ttf") format("truetype"); font-weight: 600 700; }
  @font-face { font-family: Figtree; src: url("fonts/figtree-800.ttf") format("truetype"); font-weight: 800; }
  @font-face { font-family: Fraunces; src: url("fonts/fraunces-700.ttf") format("truetype"); font-weight: 700; }
  @font-face { font-family: Outfit; src: url("fonts/outfit-700.ttf") format("truetype"); font-weight: 600 800; }
  :root {
    --ink:#141414; --cream:#FBF7EF; --gold:#D4A017; --gold2:#C49212; --muted:#3F3A32;
    --dark:#0C0C0C; --paper:#FFFcf6;
  }
  * { box-sizing:border-box; margin:0; padding:0; }
  html,body { width:${W}px; height:${H}px; overflow:hidden; background:#000; }
  body { font-family:Figtree,Outfit,system-ui,sans-serif; -webkit-font-smoothing:antialiased; }
  .card { width:${W}px; height:${H}px; position:relative; overflow:hidden; }
  .kicker { font-weight:800; letter-spacing:.14em; text-transform:uppercase; color:var(--gold2); }
  h1,h2,.display { font-family:Fraunces,Georgia,serif; font-weight:700; line-height:1.05; color:var(--ink); }
  .gold { color:var(--gold); }
  .rule { height:6px; width:${portrait ? 220 : 280}px; background:var(--gold); border:0; }
  .body { font-weight:700; color:var(--ink); line-height:1.28; }
  .sub { font-weight:650; color:var(--muted); line-height:1.32; }
  img.zd { display:block; object-fit:contain; }
  img.honey { display:block; object-fit:contain; background:#000; }

  /* ---------- landscape 1920x1080 ---------- */
  .land { background:var(--cream); }
  .land.dark { background:var(--dark); color:#F7F1E6; }
  .land .pad { position:absolute; inset:0; padding:72px 88px; display:flex; flex-direction:column; }
  .land .kicker { font-size:40px; }
  .land h1 { font-size:92px; }
  .land h2 { font-size:84px; }
  .land .body { font-size:42px; }
  .land .sub { font-size:36px; }
  .land .open { align-items:center; justify-content:center; text-align:center; gap:28px; }
  .land .open img.zd { width:168px; height:168px; }
  .land .open h1 { font-size:128px; color:#fff; }
  .land .open .goldline { font-family:Fraunces,Georgia,serif; font-size:84px; font-weight:700; color:var(--gold); }
  .land .open .sub { color:#E8D7B0; font-size:40px; font-weight:700; }
  .land .split { display:grid; grid-template-columns: 1fr 1.05fr; gap:48px; height:100%; align-items:center; }
  .land .goldbox { background:var(--gold); color:#141414; border-radius:28px; padding:56px 60px; display:flex; flex-direction:column; gap:36px; }
  .land .goldbox h3 { font-size:48px; font-weight:800; }
  .land .goldbox p { font-size:38px; font-weight:700; line-height:1.3; }
  .land .logoplate { background:#111; border-radius:18px; min-height:520px; display:flex; align-items:center; justify-content:center; }
  .land .logoplate img { width:340px; height:340px; }
  .land .sidegold { position:absolute; top:0; right:0; width:28%; height:100%; background:var(--gold); }
  .land .hiveart { width:520px; height:520px; }
  .land .bars { display:flex; align-items:flex-end; gap:18px; height:520px; }
  .land .bar { width:78px; display:flex; flex-direction:column; align-items:center; gap:12px; }
  .land .bar i { display:block; width:100%; }
  .land .bar b { font-size:26px; letter-spacing:.04em; font-weight:800; }
  .land .bar span { font-size:26px; font-weight:800; background:var(--gold); padding:6px 10px; }
  .land .bar.dark span { background:#1a1a1a; color:#fff; }
  .land .honeys { display:flex; align-items:center; gap:28px; }
  .land .honeys img { width:340px; height:340px; }
  .land .chip { display:inline-flex; background:var(--gold); color:#141414; font-weight:800; font-size:34px; padding:14px 22px; }
  .land .join { justify-content:center; gap:28px; padding:90px 110px; }
  .land .join h1 { color:#fff; font-size:108px; }
  .land .join .sub { color:#E8D7B0; font-size:40px; }
  .land .join .cta { color:var(--gold); font-size:48px; font-weight:800; }
  .land .sidegold-left { position:absolute; top:0; left:0; width:18%; height:100%; background:var(--gold); }

  /* ---------- portrait 1080x1440 ---------- */
  .port { background:var(--cream); }
  .port.dark { background:var(--dark); color:#F7F1E6; }
  .port .pad { position:absolute; inset:0; padding:72px 64px 80px; display:flex; flex-direction:column; }
  .port .kicker { font-size:44px; }
  .port h1 { font-size:92px; }
  .port h2 { font-size:84px; }
  .port .body { font-size:48px; }
  .port .sub { font-size:42px; }
  .port .open { align-items:center; justify-content:center; text-align:center; gap:36px; }
  .port .open img.zd { width:240px; height:240px; }
  .port .open h1 { font-size:132px; color:#fff; }
  .port .open .goldline { font-family:Fraunces,Georgia,serif; font-size:84px; font-weight:700; color:var(--gold); }
  .port .open .sub { color:#F0DDB0; font-size:46px; font-weight:700; max-width:16ch; }
  .port .stack { display:flex; flex-direction:column; gap:36px; height:100%; }
  .port .goldbox { background:var(--gold); color:#141414; border-radius:28px; padding:44px 40px; display:flex; flex-direction:column; gap:28px; flex:1; justify-content:center; }
  .port .goldbox h3 { font-size:52px; font-weight:800; }
  .port .goldbox p { font-size:42px; font-weight:700; line-height:1.28; }
  .port .logoplate { background:#111; border-radius:22px; height:420px; display:flex; align-items:center; justify-content:center; }
  .port .logoplate img { width:300px; height:300px; }
  .port .hiveart { width:420px; height:420px; align-self:center; }
  .port .bars { display:flex; align-items:flex-end; justify-content:center; gap:14px; height:340px; }
  .port .bar { width:92px; display:flex; flex-direction:column; align-items:center; gap:10px; }
  .port .bar i { display:block; width:100%; }
  .port .bar b { font-size:28px; letter-spacing:.02em; font-weight:800; }
  .port .bar span { font-size:28px; font-weight:800; background:var(--gold); padding:6px 8px; }
  .port .bar.dark span { background:#1a1a1a; color:#fff; }
  .port .honeys { display:flex; justify-content:center; gap:24px; }
  .port .honeys img { width:280px; height:280px; }
  .port .chip { display:inline-flex; align-self:flex-start; background:var(--gold); color:#141414; font-weight:800; font-size:40px; padding:16px 22px; }
  .port .join { justify-content:center; gap:36px; }
  .port .join h1 { color:#fff; font-size:108px; }
  .port .join .sub { color:#F0DDB0; font-size:46px; }
  .port .join .cta { color:var(--gold); font-size:52px; font-weight:800; }
  .port .topgold { height:28px; background:var(--gold); margin:-72px -64px 36px; }
</style>
</head>
<body>
${portrait ? portraitCards(zd, honey) : landscapeCards(zd, honey)}
<script>
  const id = new URLSearchParams(location.search).get("card") || "open";
  document.querySelectorAll(".card").forEach((el) => { el.hidden = el.dataset.card !== id; });
</script>
</body>
</html>`;
}

function bars(scale) {
  const items = [
    { n: "01", h: 0.92, label: "BREATH", dark: false },
    { n: "02", h: 0.48, label: "PUSH", dark: true },
    { n: "03", h: 0.70, label: "PLANK", dark: false },
    { n: "04", h: 0.38, label: "TUTS", dark: true },
    { n: "05", h: 0.86, label: "10K", dark: false },
    { n: "06", h: 0.58, label: "PRs", dark: true }
  ];
  return `<div class="bars">${items.map((it) => {
    const px = Math.round(it.h * scale);
    const fill = it.dark ? "#1a1a1a" : "#D4A017";
    return `<div class="bar${it.dark ? " dark" : ""}"><span>${it.n}</span><i style="height:${px}px;background:${fill}"></i><b>${it.label}</b></div>`;
  }).join("")}</div>`;
}

function hiveSvg(size) {
  return `<svg class="hiveart" viewBox="0 0 520 520" width="${size}" height="${size}" aria-hidden="true">
    <circle cx="260" cy="270" r="92" fill="#1a1a1a"/>
    <path d="M260 178 L260 362 M176 222 L344 318 M176 318 L344 222" stroke="#D4A017" stroke-width="18"/>
    <rect x="78" y="78" width="120" height="120" fill="#1a1a1a" transform="rotate(-18 138 138)"/>
    <rect x="322" y="70" width="128" height="128" fill="#D4A017" transform="rotate(16 386 134)"/>
    <rect x="70" y="330" width="124" height="124" fill="#D4A017" transform="rotate(14 132 392)"/>
    <rect x="338" y="338" width="110" height="110" fill="#1a1a1a" transform="rotate(-12 393 393)"/>
  </svg>`;
}

function landscapeCards(zd, honey) {
  return `
  <section class="card land dark" data-card="open"><div class="pad open">
    <img class="zd" src="${zd}" alt="">
    <h1>Zabbadat</h1>
    <div class="goldline">Prove Non-AI.</div>
    <hr class="rule">
    <p class="sub">Go live, prove non-AI, and grow your hive.</p>
  </div></section>

  <section class="card land" data-card="shift"><div class="pad" style="gap:36px">
    <div>
      <p class="kicker">The Shift</p>
      <h1 style="margin-top:18px">The AI Feed</h1>
      <h1 class="gold">vs. Real Humans</h1>
    </div>
    <div class="goldbox">
      <div><h3>The AI Feed</h3><p>Endless synthetic noise filling every screen.</p></div>
      <div><h3>Real Humans</h3><p>Real breath, real movement, real presence — buried.</p></div>
    </div>
  </div></section>

  <section class="card land" data-card="breath"><div class="pad" style="justify-content:center;gap:36px">
    <p class="kicker">Breath First</p>
    <h1>To move, <span class="gold">to breathe,</span><br>and to walk <span class="gold">10,000 steps.</span></h1>
    <hr class="rule">
    <p class="sub">Reconnect with your breath in everything you do.</p>
  </div></section>

  <section class="card land" data-card="prove"><div class="sidegold"></div><div class="pad split">
    <div style="display:flex;flex-direction:column;gap:28px;z-index:1">
      <p class="kicker">Layer 1 · Prove</p>
      <h1>Go Live:<br><span class="gold">Proof of Any Action</span></h1>
      <p class="body">Broadcast any real human action on camera.</p>
      <p class="sub">Your Brand Profile Picture smoothly covers your face the whole time — never put your face online.</p>
      <hr class="rule">
    </div>
    <div class="logoplate" style="z-index:1"><img src="${zd}" alt=""></div>
  </div></section>

  <section class="card land" data-card="hive"><div class="pad split">
    <div style="display:flex;flex-direction:column;gap:22px">
      <p class="kicker">Community Discovery · zabbadat.com</p>
      <h1>Live Now<br><span class="gold">in the Hive</span></h1>
      <p class="body">Inline Live Player</p>
      <p class="sub">Auto-rotating spotlight on zabbadat.com</p>
      <p class="body">30-Second Proof Clips</p>
      <p class="sub">One-tap capture with start/end trim bar</p>
      <p class="body">Optional Simulcast</p>
      <p class="sub">YouTube, Twitch, Kick &amp; TikTok</p>
      <hr class="rule">
    </div>
    ${hiveSvg(520)}
  </div></section>

  <section class="card land" data-card="practice"><div class="pad split">
    <div style="display:flex;flex-direction:column;gap:26px">
      <p class="kicker">Layer 2 · The Practice</p>
      <h1>The Practice:<br><span class="gold">Solo Stats</span></h1>
      <p class="body">Camera-verified solo training to document real effort and stack personal records.</p>
      <p class="sub">Breathing movement · Push-ups · Plank · TUTs · 10,000 daily steps (Step Equity)</p>
      <hr class="rule">
    </div>
    ${bars(420)}
  </div></section>

  <section class="card land" data-card="honey"><div class="pad split">
    <div class="honeys">
      <img class="honey" src="${honey}" alt="">
      <img class="honey" src="${honey}" alt="" style="width:280px;height:280px;margin-top:80px">
    </div>
    <div style="display:flex;flex-direction:column;gap:22px">
      <p class="kicker">Real Food · From Our Hives</p>
      <h1>Za Honey:<br><span class="gold">Real Fuel</span></h1>
      <p class="body">Raw, local, all-natural honey from Zabbadat’s own hives.</p>
      <p class="sub"><span class="gold" style="font-weight:800">The Zab Shot:</span> unfiltered ACV with the mother, Za Honey, golden turmeric, and a hint of lavender — take before training with one long exhale.</p>
      <div class="chip">Ships Anywhere in the US</div>
      <hr class="rule">
      <p class="sub">Real food product — not a supplement or medical claim.</p>
    </div>
  </div></section>

  <section class="card land" data-card="host"><div class="sidegold-left"></div><div class="pad" style="padding-left:22%;gap:28px;justify-content:center">
    <p class="kicker">#Host-Hive · Licensed Apiarists · Hagglebot Offering</p>
    <h1>Host Your Own<br><span class="gold">Honey Beehive</span></h1>
    <p class="body"><span class="gold">01 · Garden &amp; Crop Pollination</span></p>
    <p class="sub">Natural bee pollination for healthier gardens, flowers, and stronger crop yields.</p>
    <p class="body"><span class="gold">02 · Pure Local Honey</span></p>
    <p class="sub">A bottle of real honey harvested for hosting a hive right on your property.</p>
    <hr class="rule">
    <p class="body">Monthly fee · Waitlist open at zabbadat.com</p>
  </div></section>

  <section class="card land dark" data-card="join"><div class="pad join">
    <h1>Join the <span class="gold">Hive.</span></h1>
    <p class="sub">Earn honey-gold ZA from verified practice &amp; proof clips · Build your brand identity</p>
    <hr class="rule">
    <p class="cta">Breathe. Move. Go live. Prove non-AI.</p>
    <p class="sub">Start today at zabbadat.com</p>
  </div></section>`;
}

function portraitCards(zd, honey) {
  return `
  <section class="card port dark" data-card="open"><div class="pad open">
    <img class="zd" src="${zd}" alt="">
    <h1>Zabbadat</h1>
    <div class="goldline">Prove Non-AI.</div>
    <hr class="rule">
    <p class="sub">Go live, prove non-AI, and grow your hive.</p>
  </div></section>

  <section class="card port" data-card="shift"><div class="pad stack">
    <div>
      <p class="kicker">The Shift</p>
      <h1 style="margin-top:16px">The AI Feed</h1>
      <h1 class="gold">vs. Real Humans</h1>
    </div>
    <div class="goldbox">
      <div><h3>The AI Feed</h3><p>Endless synthetic noise filling every screen.</p></div>
      <div><h3>Real Humans</h3><p>Real breath, real movement, real presence — buried.</p></div>
    </div>
  </div></section>

  <section class="card port" data-card="breath"><div class="pad" style="justify-content:center;gap:40px">
    <p class="kicker">Breath First</p>
    <h1>To move,<br><span class="gold">to breathe,</span><br>and to walk<br><span class="gold">10,000 steps.</span></h1>
    <hr class="rule">
    <p class="sub">Reconnect with your breath in everything you do.</p>
  </div></section>

  <section class="card port" data-card="prove"><div class="pad stack">
    <div class="topgold"></div>
    <p class="kicker">Layer 1 · Prove</p>
    <h1>Go Live:<br><span class="gold">Proof of Any Action</span></h1>
    <p class="body">Broadcast any real human action on camera.</p>
    <p class="sub">Your Brand Profile Picture smoothly covers your face the whole time — never put your face online.</p>
    <div class="logoplate"><img src="${zd}" alt=""></div>
  </div></section>

  <section class="card port" data-card="hive"><div class="pad stack">
    <p class="kicker">Community Discovery · zabbadat.com</p>
    <h1>Live Now<br><span class="gold">in the Hive</span></h1>
    <p class="body">Inline Live Player</p>
    <p class="sub">Auto-rotating spotlight on zabbadat.com</p>
    <p class="body">30-Second Proof Clips</p>
    <p class="sub">One-tap capture with start/end trim bar</p>
    <p class="body">Optional Simulcast</p>
    <p class="sub">YouTube, Twitch, Kick &amp; TikTok</p>
    ${hiveSvg(360)}
  </div></section>

  <section class="card port" data-card="practice"><div class="pad stack">
    <p class="kicker">Layer 2 · The Practice</p>
    <h1>The Practice:<br><span class="gold">Solo Stats</span></h1>
    <p class="body">Camera-verified solo training to document real effort and stack personal records.</p>
    <p class="sub">Breathing movement · Push-ups · Plank · TUTs · 10,000 daily steps (Step Equity)</p>
    ${bars(260)}
  </div></section>

  <section class="card port" data-card="honey"><div class="pad stack">
    <div class="honeys">
      <img class="honey" src="${honey}" alt="">
      <img class="honey" src="${honey}" alt="">
    </div>
    <p class="kicker">Real Food · From Our Hives</p>
    <h1>Za Honey:<br><span class="gold">Real Fuel</span></h1>
    <p class="body">Raw, local, all-natural honey from Zabbadat’s own hives.</p>
    <p class="sub"><span class="gold" style="font-weight:800">The Zab Shot:</span> unfiltered ACV with the mother, Za Honey, golden turmeric, and a hint of lavender — take before training with one long exhale.</p>
    <div class="chip">Ships Anywhere in the US</div>
    <p class="sub">Real food product — not a supplement or medical claim.</p>
  </div></section>

  <section class="card port" data-card="host"><div class="pad stack">
    <div class="topgold"></div>
    <p class="kicker">#Host-Hive · Licensed Apiarists · Hagglebot Offering</p>
    <h1>Host Your Own<br><span class="gold">Honey Beehive</span></h1>
    <p class="body"><span class="gold">01 · Garden &amp; Crop Pollination</span></p>
    <p class="sub">Natural bee pollination for healthier gardens, flowers, and stronger crop yields.</p>
    <p class="body"><span class="gold">02 · Pure Local Honey</span></p>
    <p class="sub">A bottle of real honey harvested for hosting a hive right on your property.</p>
    <hr class="rule">
    <p class="body">Monthly fee · Waitlist open at zabbadat.com</p>
  </div></section>

  <section class="card port dark" data-card="join"><div class="pad join">
    <h1>Join the<br><span class="gold">Hive.</span></h1>
    <p class="sub">Earn honey-gold ZA from verified practice and proof clips. Build your brand identity.</p>
    <hr class="rule">
    <p class="cta">Breathe. Move. Go live. Prove non-AI.</p>
    <p class="sub">Start today at zabbadat.com</p>
  </div></section>`;
}

const CARDS = ["open", "shift", "breath", "prove", "hive", "practice", "honey", "host", "join"];

async function renderCards(orient) {
  const portrait = orient === "portrait";
  const W = portrait ? 1080 : 1920;
  const H = portrait ? 1440 : 1080;
  const htmlPath = path.join(workDir, orient + ".html");
  fs.writeFileSync(htmlPath, cardHtml(orient));
  fs.copyFileSync(path.join(root, "zd-square.png"), path.join(workDir, "zd-square.png"));
  fs.copyFileSync(path.join(root, "za-honey-tile.png"), path.join(workDir, "za-honey-tile.png"));
  const fontDir = path.join(workDir, "fonts");
  fs.mkdirSync(fontDir, { recursive: true });
  const fontSrc = path.join("/tmp", "zabbadat-hero-promo-build", "fonts");
  for (const name of ["figtree-700.ttf", "figtree-800.ttf", "fraunces-700.ttf", "outfit-700.ttf"]) {
    const from = path.join(fontSrc, name);
    if (fs.existsSync(from)) fs.copyFileSync(from, path.join(fontDir, name));
  }
  const browser = await pw.chromium.launch({ executablePath: chrome, args: ["--no-sandbox"], headless: true });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const frames = [];
  try {
    for (const card of CARDS) {
      const url = "file://" + htmlPath + "?card=" + card;
      await page.goto(url, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts && document.fonts.ready);
      await page.waitForTimeout(250);
      const fp = path.join(workDir, orient + "-" + card + ".png");
      await page.screenshot({ path: fp, type: "png" });
      frames.push(fp);
    }
  } finally {
    await browser.close();
  }
  return frames;
}

function encode(frames, dest) {
  const args = ["-y"];
  frames.forEach((fp) => {
    args.push("-loop", "1", "-t", CARD_LEN.toFixed(4), "-i", fp);
  });
  args.push("-f", "lavfi", "-t", DURATION.toFixed(4), "-i", "anullsrc=channel_layout=stereo:sample_rate=44100");
  const parts = [];
  let last = "[0:v]";
  for (let i = 1; i < frames.length; i++) {
    const out = i === frames.length - 1 ? "[vout]" : "[v" + i + "]";
    const offset = (i * (CARD_LEN - FADE)).toFixed(4);
    parts.push(`${last}[${i}:v]xfade=transition=fade:duration=${FADE}:offset=${offset}${out}`);
    last = out;
  }
  parts.push(`[vout]fps=${FPS},format=yuv420p,trim=duration=${DURATION.toFixed(4)},setpts=PTS-STARTPTS[v]`);
  args.push(
    "-filter_complex", parts.join(";"),
    "-map", "[v]", "-map", `${frames.length}:a`,
    "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "96k", "-ac", "2", "-ar", "44100",
    "-movflags", "+faststart",
    "-shortest",
    dest
  );
  run("ffmpeg", args);
}

async function ensureFonts() {
  const fontDir = path.join(workDir, "fonts");
  fs.mkdirSync(fontDir, { recursive: true });
  const files = {
    "figtree-700.ttf": "https://fonts.gstatic.com/s/figtree/v9/_Xmz-HUzqDCFdgfMsYiV_F7wfS-Bs_eYR15e.ttf",
    "figtree-800.ttf": "https://fonts.gstatic.com/s/figtree/v9/_Xmz-HUzqDCFdgfMsYiV_F7wfS-Bs_f_R15e.ttf",
    "fraunces-700.ttf": "https://fonts.gstatic.com/s/fraunces/v40/6NUh8FyLNQOQZAnv9bYEvDiIdE9Ea92uemAk_WBq8U_9v0c2Wa0K7iN7hzFUPJH58nib1603gg7S2nfgRYIcUByjDg.ttf",
    "outfit-700.ttf": "https://fonts.gstatic.com/s/outfit/v15/QGYyz_MVcBeNP4NjuGObqx1XmO1I4e6yC4E.ttf"
  };
  for (const [name, url] of Object.entries(files)) {
    const dest = path.join(fontDir, name);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) continue;
    const r = spawnSync("curl", ["-fsSL", "-o", dest, url], { stdio: "inherit" });
    if (r.status !== 0) {
      console.error("font download failed", name);
      process.exit(1);
    }
  }
}

async function main() {
  fs.mkdirSync(workDir, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });
  await ensureFonts();
  console.log("Rendering landscape cards…");
  const land = await renderCards("landscape");
  console.log("Rendering portrait cards…");
  const port = await renderCards("portrait");
  const landOut = path.join(outDir, "zabbadat-hero-promo.mp4");
  const portOut = path.join(outDir, "zabbadat-hero-promo-portrait.mp4");
  console.log("Encoding landscape…");
  encode(land, landOut);
  console.log("Encoding portrait…");
  encode(port, portOut);
  for (const fp of [landOut, portOut]) {
    const st = fs.statSync(fp);
    console.log(path.basename(fp), st.size, "bytes");
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
