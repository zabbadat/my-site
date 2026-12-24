// Staged Dec 2 top: nutrition only in The Practice; logo strip at original top; mission relocated; dict under zh-hero.
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const R = []; const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || why == null ? "" : " :: " + why}`); R.push(!!ok); };

const art = html.indexOf('class="home-art"');
const line = html.indexOf('class="home-line">Breathe. Activate. Score. Win. Rank. Reward.');
const ten = html.indexOf('id="playEarn10k"');
const powered = html.indexOf('<p class="zh-powered">');
const zh = html.indexOf('class="zh-hero"');
const dict = html.indexOf('id="homeDict"');
const promo = html.indexOf('id="promoBanner"');
const lockup = html.indexOf('class="home-lockup"');
const games = html.indexOf('class="home-games"');
const hero = html.indexOf('<section class="hero">');
const mission = html.indexOf('id="homeMission"');
const nut = html.indexOf('id="playEarnNutrition"');
const approach = html.indexOf('<section id="approach">');
const practice = html.indexOf('id="practiceLine"');
const claim = html.indexOf("Pitch Zashers, walk your steps, claim your free starter pack");

check("one logo strip before the giant hero, exact home-line, no second copy under tiles",
  art > 0 && ten > 0 && ten < art && art < line && line < zh && zh < powered && games > dict && art < hero
  && html.split('class="home-art"').length === 2
  && html.split('class="home-line">Breathe. Activate. Score. Win. Rank. Reward.').length === 2
  && !/class="home-games"[\s\S]*?<\/div>\s*<div class="home-art"/.test(html));

check("page-top 10K sits just after the nav, then logo strip and home-line, then giant .zh-hero (no nutrition in between)",
  ten > 0 && ten > html.indexOf("</nav>") && art > ten && line > art && zh > line
  && /<\/header>\s*<div class="pe-10k" id="playEarn10k">/.test(html.slice(html.indexOf("</header>"), ten + 80))
  && /class="home-line">Breathe\. Activate\. Score\. Win\. Rank\. Reward\.<\/p>\s*<div class="zh-hero"/.test(html)
  && !/<p class="zh-powered"><span>Powered by:<\/span><\/p>\s*<div class="zh-hero"/.test(html)
  && !(ten < nut && nut < zh));

check("Powered by: sits directly above the small Za Honey tile under the giant screen, not above #zhHeroStage", (() => {
  const tag = (html.match(/<p class="zh-powered">[\s\S]*?<\/p>/) || [""])[0];
  return /<\/div>\s*<p class="zh-powered"><span>Powered by:<\/span><\/p>\s*<a class="zh-hero-link" href="#za-honey"/.test(html)
    && tag === '<p class="zh-powered"><span>Powered by:</span></p>'
    && tag.includes("Powered by:") && !tag.includes("zd-v2-mark") && !tag.includes("<img")
    && html.indexOf('id="zhHeroStage"') < html.indexOf('<p class="zh-powered">')
    && /\.zh-hero-link\{[^}]*width:110px/.test(html);
})());

check("every standalone Za Honey logo or tile has Powered by: directly above it, except Live from the Hive side stamps",
  /<div class="zh-logo-credit zh-lockup-credit"><p class="zh-powered"><span>Powered by:<\/span><\/p><a class="zh-logo-link zh-lockup-link"/.test(html)
  && /<div class="zh-logo-credit zh-mark-credit"><p class="zh-powered"><span>Powered by:<\/span><\/p><a class="zh-logo-link zh-mark-link"/.test(html)
  && /<section id="za-honey"[\s\S]*?<div class="zh-logo-credit"><p class="zh-powered"><span>Powered by:<\/span><\/p><p class="zh-credit"><a class="zh-logo-link"/.test(html)
  && /<div class="zh-logo-credit"><p class="zh-powered"><span>Powered by:<\/span><\/p><div class="zh-tile">/.test(html)
  && /<div class="zh-logo-credit footer-credit-wrap"><p class="zh-powered"><span>Powered by:<\/span><\/p><p class="footer-credit"><a class="zh-logo-link"/.test(html)
  && !/Powered by Za Honey/.test(html)
  && !/Powered by:<\/span><\/p>\s*<p class="zh-powered"/.test(html)
  && !/lfh-mark[\s\S]{0,80}Powered by:/.test(html)
  && (html.match(/<p class="zh-powered"><span>Powered by:<\/span><\/p>/g) || []).length >= 6);

check("dictionary entry sits directly under .zh-hero; the signed-in BPP band then #promoBanner follow; wording updated, term is strong, (brand noun) is italic",
  zh > 0 && dict > zh && promo > dict && lockup > promo
  && html.indexOf('id="bppSection"') > dict && html.indexOf('id="bppSection"') < promo
  && /<div class="zh-hero">[\s\S]*?<\/div>\s*<div class="zh-proof-row" id="proofRow">[\s\S]*?<section class="zh-prove-section" id="proveSection" aria-label="Prove it non-robot live stream">\s*<button class="btn zh-prove" id="proveBtn" type="button" aria-label="Press here, go live, grow your hive">Press here, go live, grow your hive<\/button>\s*<p class="zh-hero-bpp-row"><button type="button" class="bpp-room-btn" id="bppSelectHereHero"[^>]*>brand profile picture select here<\/button><\/p>\s*<p class="zh-hero-face-note" id="heroFaceNote">Your brand profile picture covers your face on camera\.<\/p>\s*<p class="zh-hero-dict-row"><span class="zh-hero-dict-text" id="proveDictBtn">Earn <span class="zab"><span class="za-gold">ZA<\/span>[\s\S]*?<svg class="zab-ring"[^>]*>[\s\S]*?<\/svg><\/span>, prove non-AI\.<\/span><\/p>\s*<p class="zh-prove-hint" id="proveHint">[^<]*<\/p>\s*<p class="zh-hive-nod" id="heroHiveNod">[\s\S]*?<\/p>\s*<\/section>\s*<div class="home-dict-block" id="homeDictBlock">[\s\S]*?<div class="zd-dict" id="homeDict">[\s\S]*?Your brand profile picture covers your face so every move markets your brand\.[\s\S]*?Go live to market yourself and grow your hive doing any real actions\.[\s\S]*?All actions are time under tension that earns <span class="zab"><span class="za-gold">ZA<\/span>[\s\S]*?[\s\S]*?rewards, which rank and reward\.[\s\S]*?Market yourself — be seen without being seen\. Brand up, face down\.[\s\S]*?drop your tuts\.[\s\S]*?<\/div>\s*(?:<p class="zd-dict-line zd-dict-grow">Go live, grow your own hive\.<\/p>\s*<p class="zd-dict-line zd-dict-host"><a class="zd-host-btn" href="#host-hive">Inquire about hosting your own honey beehive\.<\/a><\/p>\s*)?<\/div>\s*<\/div>\s*(?:<!--[\s\S]*?-->\s*)*<section id="hiveLiveTop"[\s\S]*?<\/section>\s*<style id="hiveLiveTopCss">[\s\S]*?<\/style>\s*<section id="bppRoom" class="bpp-room" aria-labelledby="bppRoomTitle">[\s\S]*?<section id="bppSection" class="bpp-section" hidden>[\s\S]*?<\/section>\s*<\/section>\s*<p class="hive-transition" id="hiveTransition">[\s\S]*?<\/p>\s*<aside class="promo-banner" id="promoBanner"/.test(html));

check("dict typography is larger reference style (Georgia/Times, not merely bold)",
  /\.home-dict\{[^}]*font-family:Georgia,"Times New Roman",serif/.test(html)
  && /\.home-dict\{[^}]*font-size:clamp\(1\.15rem/.test(html)
  && !/\.home-dict\{[^}]*font-size:clamp\(\.98rem/.test(html));

check("one nutrition tile only, in #approach, matching .card, under the 10k steps card and above #practiceLine",
  html.split('id="playEarnNutrition"').length === 2
  && approach > 0 && approach < nut && nut < practice
  && /<div class="card"><h3>10k steps<\/h3>[\s\S]*?<\/div>\s*<\/div>\s*<a class="card" id="playEarnNutrition" href="#za-honey">[\s\S]*?<h3>Nutrition<\/h3>\s*<p>Fuel up clean\. Za Honey: straight from the hive, nothing added\. Your daily boost\.<\/p>\s*<\/a>\s*<p class="lead" id="practiceLine"/.test(html)
  && /class="tile-ic"[\s\S]*stroke="currentColor" stroke-width="2.5"/.test(html.slice(nut, practice))
  && !/#playEarnNutrition\{[^}]*position:\s*fixed/.test(html)
  && !/body\.arcade-live #playEarnNutrition\{margin-top:calc\(var\(--navh/.test(html)
  && /#approach #playEarnNutrition\{display:block/.test(html));

check("mission three-line block is unique, relocated into .hero-aside to the right of the Zabbadat lockup, above the pitch-washers heading",
  html.split('id="homeMission"').length === 2
  && /<div class="hero-aside">\s*<img class="hero-side" src="\/zd-v2-lockup\.svg"[\s\S]*?<div class="home-mission" id="homeMission">\s*<p class="home-mission-kicker">Move\. Breathe\. Play\.<\/p>\s*<p class="home-mission-line">Zabbadat is health equity you can train, and wellness you can score\.<\/p>\s*<p class="home-mission-line">Stay under tension\. Earn <span class="zab"><span class="za-gold">ZA<\/span>[\s\S]*?[\s\S]*?<\/span>\. Rank up\.<\/p>\s*<\/div>\s*<\/div>/.test(html)
  && hero < mission && mission < claim
  && !/A movement of excellence towards health equity\./.test(html)
  && !/class="zh-hero"[\s\S]{0,80}id="homeMission"/.test(html));

check("zh-hero-link transparent padding does not steal clicks: pointer-events none, visible-art ::before is the hit target",
  /\.zh-hero-link\{[^}]*pointer-events:none/.test(html)
  && /\.zh-hero-link::before\{[^}]*inset:13\.75% 18\.75%[^}]*pointer-events:auto/.test(html)
  && /\.zh-hero-link:focus-visible::after\{[^}]*inset:13\.75% 18\.75%[^}]*pointer-events:none/.test(html)
  && /\.zh-hero-link img,\.zh-hero-link picture\{[^}]*pointer-events:none/.test(html));

check("hero has no h1 or lead line and keeps the regulations link; the one h1 sits in #zhTitle under Za Honey with the eyebrow and subtitle; the profile picture + proof row, then the Prove it non-robot section (hero stack: brand profile select here, The point is to prove non-AI; See the proof removed), follow the icon band", (html.match(/<h1[\s>]/g) || []).length === 1 && !/hero-lead/.test(html) && /<p style="margin-top:1rem"><a href="\/rules">Official regulations/.test(html) && /<div class="zh-title" id="zhTitle">\s*<div class="eyebrow">Movement · <span class="zh-brand-word">Brand<\/span> · Breath · 10,000 steps<\/div>\s*<h1><span class="za-gold">Za<\/span>bbadat — health equity, gamified wellness, where real unaffiliated AI movement resides to go live &amp; grow your hive.<\/h1>\s*<p class="zh-sub">Track &amp; promote your movement — build your brand<\/p>\s*<div class="zh-logo-band" id="zhLogoSlot" role="img" aria-label="Zabbadat activities">[\s\S]*?<\/div>\s*<\/div>\s*<div class="zh-proof-row" id="proofRow">[\s\S]*?<section class="zh-prove-section" id="proveSection" aria-label="Prove it non-robot live stream">\s*<button class="btn zh-prove" id="proveBtn" type="button" aria-label="Press here, go live, grow your hive">Press here, go live, grow your hive<\/button>\s*<p class="zh-hero-bpp-row"><button type="button" class="bpp-room-btn" id="bppSelectHereHero"[^>]*>brand profile picture select here<\/button><\/p>\s*<p class="zh-hero-face-note" id="heroFaceNote">Your brand profile picture covers your face on camera\.<\/p>\s*<p class="zh-hero-dict-row"><span class="zh-hero-dict-text" id="proveDictBtn">Earn <span class="zab"><span class="za-gold">ZA<\/span>[\s\S]*?<svg class="zab-ring"[^>]*>[\s\S]*?<\/svg><\/span>, prove non-AI\.<\/span><\/p>\s*<p class="zh-prove-hint" id="proveHint">[^<]*<\/p>\s*<p class="zh-hive-nod" id="heroHiveNod">[\s\S]*?<\/p>\s*<\/section>\s*<div class="home-dict-block" id="homeDictBlock">[\s\S]*?<div class="zd-dict" id="homeDict">/.test(html));
check("holiday banner untouched; home-paths row and For companies link removed, promo banner sits directly above the Za Honey lockup", (() => {
  return /<aside class="promo-banner" id="promoBanner"[\s\S]*?<strong>Get a free Zashers starter pack\.<\/strong>[\s\S]*?<\/aside>\s*<div class="home-lockup">/.test(html)
    && !/<div class="home-paths"/.test(html)
    && !/<a href="#corporate">For companies<\/a>/.test(html)
    && !/For companies: book a pilot/.test(html)
    && /<h2>For companies<\/h2>/.test(html)
    && /<a href="#corporate">Companies<\/a>/.test(html);
})());

const f = R.filter((x) => !x).length; console.log(`\n${R.length - f}/${R.length} passed`); process.exit(f ? 1 : 0);
