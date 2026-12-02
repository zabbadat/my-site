// Nutrition tile under #playEarn10k, and the one-line equity line between .zh-hero and #promoBanner.
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const R = []; const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || why == null ? "" : " :: " + why}`); R.push(!!ok); };
const ten = html.indexOf('id="playEarn10k"'), nut = html.indexOf('id="playEarnNutrition"'), art = html.indexOf('class="home-art"');
const zh = html.indexOf('class="zh-hero"'), mission = html.indexOf('id="homeMission"'), dict = html.indexOf('id="homeDict"'), promo = html.indexOf('id="promoBanner"'), paths = html.indexOf('class="home-paths"'), games = html.indexOf('class="home-games"'), hero = html.indexOf('<section class="hero">');
check("nutrition tile sits immediately after #playEarn10k and immediately before .zh-hero",
  ten > 0 && nut > ten && zh > nut
  && /id="playEarn10k"[\s\S]*?<\/div>\s*<a class="pe-nutrition" id="playEarnNutrition"[\s\S]*?<\/a>\s*<div class="zh-hero"/.test(html.slice(ten, zh + 40)));
check("nutrition tile links to #za-honey, is not fixed, and is not a shop or new section",
  /<a class="pe-nutrition" id="playEarnNutrition" href="#za-honey">/.test(html)
  && !/#playEarnNutrition\{[^}]*position:\s*fixed/.test(html)
  && !/id="za-honey-shop"|checkout/.test((html.match(/id="playEarnNutrition"[\s\S]*?<\/a>/) || [""])[0]));
const tile = (html.match(/<a class="pe-nutrition" id="playEarnNutrition"[\s\S]*?<\/a>/) || [""])[0];
check("title, description, and tile-ic honey-dipper icon (same stroke style as home-games)",
  /<b>Nutrition<\/b>/.test(tile)
  && /Eat well\. Za Honey is simple daily fuel from the hive, with nothing added\./.test(tile)
  && /class="tile-ic"[\s\S]*stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/.test(tile)
  && !/health claim|supplement|medical/i.test(tile)
  && !/pe-10k-track|playEarnSteps|playEarn10kFill/.test(tile));
const ncss = (html.match(/#playEarnNutrition\{[^}]+\}/) || [""])[0];
check("same side margins as the 10k strip (8%, 6% under 700px), 14px radius, --card, lime border, Outfit",
  /margin:0 8%/.test(ncss) && /border-radius:14px/.test(ncss) && /var\(--card/.test(ncss)
  && /rgba\(198,255,0/.test(ncss) && /font-family:Outfit/.test(ncss)
  && /@media \(max-width:700px\)\{#playEarnNutrition\{margin-left:6%;margin-right:6%\}\}/.test(html)
  && !/position:\s*fixed/.test(ncss));
check("arcade-live hides only the 10k strip; nutrition stays in normal flow with nav clearance, and is-tucked is not applied to it",
  /body\.arcade-live #playEarn10k\{display:none\}/.test(html)
  && !/body\.arcade-live #playEarnNutrition\{display:none\}/.test(html)
  && /body\.arcade-live #playEarnNutrition\{margin-top:calc\(var\(--navh,4\.6rem\) \+ \.2rem\)\}/.test(html)
  && /#playEarn10k\.pe-10k\.is-tucked/.test(html)
  && !/#playEarnNutrition[^}]*is-tucked/.test(html)
  && !/playEarnNutrition[\s\S]{0,80}is-tucked/.test(html));
check("mission blurb is exactly the three owner lines, directly under .zh-hero, with a ZAB ring on Earn ZAB",
  /<div class="home-mission" id="homeMission">\s*<p class="home-mission-kicker">Move\. Breathe\. Play\.<\/p>\s*<p class="home-mission-line">Zabbadat is health equity you can train, and wellness you can score\.<\/p>\s*<p class="home-mission-line">Stay under tension\. Earn <span class="zab">ZAB[\s\S]*?<\/span>\. Rank up\.<\/p>\s*<\/div>/.test(html)
  && !/A movement of excellence towards health equity\./.test(html)
  && !/id="homeEquity"/.test(html));
check("dictionary entry sits under the blurb and above #promoBanner; term is strong, (noun) is italic; holiday banner and home-paths are otherwise untouched",
  zh > 0 && mission > zh && dict > mission && promo > dict && paths > promo && art > games && art < hero
  && /<div class="zh-hero">[\s\S]*?<\/div>\s*<div class="home-mission" id="homeMission">[\s\S]*?<\/div>\s*<p class="home-dict" id="homeDict"><strong>Zabbadat<\/strong> <i>\(noun\)<\/i>: a movement of excellence in health equity and gamified wellness, in which movements such as the limbo squat, the plank, and the push-up build time under tension, earn <span class="zab">ZAB[\s\S]*?<\/span> rewards, and rank on the TUT scoreboard, alongside 10,000 steps and Za Honey nutrition\.<\/p>\s*<aside class="promo-banner" id="promoBanner"/.test(html)
  && /<aside class="promo-banner" id="promoBanner"[\s\S]*?<strong>Get a free Zabba washer starter pack\.<\/strong>[\s\S]*?<\/aside>\s*<div class="home-paths" role="navigation" aria-label="More ways to play">\s*<a href="#corporate">For companies: book a pilot<\/a>\s*<a href="#order">Order boards &amp; packs<\/a>\s*<a href="#league">League night<\/a>\s*<\/div>/.test(html)
  && /class="home-games"[\s\S]*?<\/div>\s*<div class="home-art" aria-hidden="true">[\s\S]*?<\/div>\s*<p class="home-line">Breathe\. Activate\. Score\. Win\. Rank\. Reward\.<\/p>\s*<section class="hero">/.test(html));
check("hero h1 is unchanged (ampersand wording stays)", /<h1>Zabbadat: health equity &amp; gamified wellness<\/h1>/.test(html));
const f = R.filter((x) => !x).length; console.log(`\n${R.length - f}/${R.length} passed`); process.exit(f ? 1 : 0);
