// Today's Hide: 8 AM ET rollover, hit-test, early-day fallback, homepage slot.
const fs = require("fs");
const path = require("path");
const ET = require("../et-day.js");
const H = require("../hide-daily.js");

const R = [];
const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
const T = (s) => Date.parse(s);
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const manText = fs.readFileSync(path.join(root, "hide/manifest.json"), "utf8");
const src = fs.readFileSync(path.join(root, "hide-daily.js"), "utf8");
const man = JSON.parse(manText);

check("7:59 AM ET Nov 23 is still Nov 22", H.teaserKey(T("2026-11-23T12:59:00Z")) === "2026-11-22");
check("8:00 AM ET Nov 23 rolls to Nov 23", H.teaserKey(T("2026-11-23T13:00:00Z")) === "2026-11-23");
check("7:59 AM ET uses et-day keyAtHour 8", ET.keyAtHour(T("2026-11-23T12:59:00Z"), 8) === "2026-11-22");
check("8:00 AM ET uses et-day keyAtHour 8", ET.keyAtHour(T("2026-11-23T13:00:00Z"), 8) === "2026-11-23");
check("just before 8 AM ET Nov 22 stays Nov 21", H.teaserKey(T("2026-11-22T12:59:59Z")) === "2026-11-21");
check("8:00 AM ET Nov 22 is Nov 22", H.teaserKey(T("2026-11-22T13:00:00Z")) === "2026-11-22");
check("DST spring 7:59 AM EDT March 8 is March 7", H.teaserKey(T("2026-03-08T11:59:00Z")) === "2026-03-07");
check("DST spring 8:00 AM EDT March 8 is March 8", H.teaserKey(T("2026-03-08T12:00:00Z")) === "2026-03-08");
check("DST spring atHourMs is 12:00Z", ET.atHourMs(T("2026-03-08T16:00:00Z"), 8) === T("2026-03-08T12:00:00Z"));
check("DST fall 7:59 AM EST Nov 1 is Oct 31", H.teaserKey(T("2026-11-01T12:59:00Z")) === "2026-10-31");
check("DST fall 8:00 AM EST Nov 1 is Nov 1", H.teaserKey(T("2026-11-01T13:00:00Z")) === "2026-11-01");
check("DST fall atHourMs is 13:00Z", ET.atHourMs(T("2026-11-01T16:00:00Z"), 8) === T("2026-11-01T13:00:00Z"));
check("next rollover at 7:59 AM ET is today's 8:00", H.nextRolloverMs(T("2026-11-23T12:59:00Z")) === T("2026-11-23T13:00:00Z"));
check("next rollover at 8:00 AM ET is tomorrow 8:00", H.nextRolloverMs(T("2026-11-23T13:00:00Z")) === T("2026-11-24T13:00:00Z"));
check("next rollover after spring 8 AM is March 9 8 AM EDT",
  H.nextRolloverMs(T("2026-03-08T12:00:00Z")) === T("2026-03-09T12:00:00Z"));
check("midnight key() is unchanged (not the 8 AM teaser key)",
  ET.key(T("2026-11-23T12:59:00Z")) === "2026-11-23" && H.teaserKey(T("2026-11-23T12:59:00Z")) === "2026-11-22");

const ans = H.unpackAnswer(man.days["2026-11-23"].k);
check("manifest unpacks a usable target", !!(ans && ans.x > 0.1 && ans.x < 0.25 && ans.y > 0.8 && ans.y < 0.95 && ans.r > 0 && ans.name));
check("packed name is the reveal line, not in the file as plaintext", ans && ans.name === "A washer.");
check("manifest and filename have no plaintext name or coords",
  !/washer/i.test(manText) && !/0\.161|0\.865/.test(manText) && man.days["2026-11-23"].src === "/hide/2026-11-23.webp");
check("HTML alt has no object name", /alt="Today's hide\. Breathe and look\."/.test(html));
check("hide-daily.js does not hard-code the object name or raw coords",
  !/washer/i.test(src) && !/0\.1615|186\s*\/\s*1152/.test(src));

const tw = 390, th = 292.5;
check("a tap on the object is a hit", H.hitTest(ans.x, ans.y, ans, tw, th));
check("a tap near the object, within the generous radius, is a hit", H.hitTest(ans.x + 0.03, ans.y, ans, tw, th));
check("a miss far from the object is not a hit", !H.hitTest(0.8, 0.2, ans, tw, th));
check("decoy upper-right is a miss", !H.hitTest(0.72, 0.42, ans, tw, th));
check("quadrant of the hide is southwest", H.quadrant(ans.x, ans.y) === "sw");

check("Nov 22 and Nov 23 both have the first picture",
  man.days["2026-11-22"] && man.days["2026-11-23"] &&
  man.days["2026-11-22"].src === man.days["2026-11-23"].src);
check("today's key is used when the entry exists",
  H.pickDay(man, "2026-11-23").key === "2026-11-23" && H.pickDay(man, "2026-11-23").fallback === false);
check("a later day with no entry falls back to the last available",
  H.pickDay(man, "2026-12-18").key === "2026-12-17" && H.pickDay(man, "2026-12-18").fallback === true);
check("Nov 24 uses its own five-item picture",
  H.pickDay(man, "2026-11-24").key === "2026-11-24" && H.pickDay(man, "2026-11-24").fallback === false);
check("a day before the first entry still shows the earliest, so the slot is not empty",
  H.pickDay(man, "2026-11-21").key === "2026-11-22" && H.pickDay(man, "2026-11-21").fallback === true);
check("empty manifest returns null", H.pickDay({ days: {} }, "2026-11-23") === null);
const store = { _d: {}, getItem(k) { return this._d[k] || null; }, setItem(k, v) { this._d[k] = String(v); } };
H.writeFound("2026-11-23", { found: true, looks: 2, at: 1 }, store);
check("found-state persists per teaser-day", H.readFound("2026-11-23", store).found === true && !H.readFound("2026-11-22", store));
const s1 = H.bumpStreak("2026-11-22", store);
const s2 = H.bumpStreak("2026-11-23", store);
check("streak grows on consecutive teaser-days", s1.count === 1 && s2.count === 2 && s2.lastKey === "2026-11-23");
const s3 = H.bumpStreak("2026-11-25", store);
check("streak resets when a day is skipped", s3.count === 1);
const s4 = H.bumpStreak("2026-11-25", store);
check("finding the same day twice does not double the streak", s4.count === 1);

const hideAt = html.indexOf('id="todays-hide"');
const coolingAt = html.indexOf('id="cooling-box"');
const hideCssAt = html.indexOf('id="todaysHideCss"');
const pushAt = html.indexOf('<section id="push">');
check("#todays-hide sits after #cooling-box (todaysHideCss stays with it) and before the TUT section",
  hideAt > 0 && coolingAt > 0 && hideCssAt > 0 && pushAt > 0 && coolingAt < hideCssAt && hideCssAt < hideAt && hideAt < pushAt && html.indexOf('<section id="battles-hub">') > pushAt);
const hideSection = html.slice(hideAt, pushAt);
check("the hide section itself has no object name", !/washer/i.test(hideSection));
check("section copy and breath cue are present",
  /<h2(?:\s[^>]*)?>Today's Hide<\/h2>/.test(html) && /Breathe and look\./.test(html) &&
  /Pinch to look closer\. Tap when you see it\./.test(html) &&
  /Same 4-count as the cooling box\./.test(html));
check("list and zoom controls are in the hide section",
  html.includes('id="todaysHideList"') && html.includes('id="todaysHideZoomIn"') &&
  html.includes('id="todaysHideZoomOut"') && html.includes('id="todaysHideMarks"'));
const hideChunk = html.slice(html.indexOf('id="todays-hide"'), html.indexOf('<section id="push">'));
const at = (id) => hideChunk.indexOf(id);
check("layout order is kicker, line, list, picture, Hint and zoom, then breath and the cue",
  hideChunk.indexOf("th-kicker") >= 0 &&
  hideChunk.indexOf("th-kicker") < at('id="todaysHideLine"') &&
  at('id="todaysHideLine"') > 0 &&
  at('id="todaysHideLine"') < at('id="todaysHideList"') &&
  at('id="todaysHideList"') < at('id="todaysHideStage"') &&
  at('id="todaysHideStage"') < at('id="todaysHideHint"') &&
  at('id="todaysHideHint"') < at('id="todaysHideZoomOut"') &&
  at('id="todaysHideZoomOut"') < at('id="todaysHideZoomIn"') &&
  at('id="todaysHideZoomIn"') < at('id="todaysHideBreath"') &&
  at('id="todaysHideBreath"') < at('id="todaysHideCue"') &&
  /id="todaysHideCue">Breathe and look\./.test(hideChunk));
check("breath-first prompt is on the picture with the exact gate line",
  hideChunk.indexOf('id="todaysHideStage"') < hideChunk.indexOf('id="todaysHideGate"') &&
  hideChunk.indexOf('id="todaysHideGate"') < hideChunk.indexOf('id="todaysHideHint"') &&
  hideChunk.includes("Start your breath first. Tap Breathe under the picture. Then the hunt unlocks."));
check("the daily line has extra space above the item pills",
  /#todays-hide \.th-line \{[^}]*margin: 0 auto 1\.55rem/.test(html));
check("the daily line is styled as the largest text in the section",
  /#todays-hide \.th-line \{[^}]*font-size: clamp\(1\.5rem/.test(html) &&
  /h2\.th-kicker \{[^}]*font-size: \.7rem/.test(html));
check("index.html loads hide-daily.js immediately after et-day.js",
  html.indexOf('src="/et-day.js"') > 0 &&
  html.indexOf('src="/et-day.js"') < html.indexOf('src="/hide-daily.js"') &&
  html.indexOf('src="/hide-daily.js"') < html.indexOf('src="/plank-daily.js"'));
check("asset file exists", fs.existsSync(path.join(root, "hide/2026-11-23.webp")));
check("new hide pictures exist",
  fs.existsSync(path.join(root, "hide/2026-11-24.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-11-25.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-11-26.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-11-27.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-11-28.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-11-29.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-11-30.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-12-01.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-12-02.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-12-03.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-12-04.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-12-05.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-12-06.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-12-07.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-12-08.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-12-09.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-12-10.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-12-11.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-12-12.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-12-13.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-12-14.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-12-15.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-12-16.webp")) &&
  fs.existsSync(path.join(root, "hide/2026-12-17.webp")));
check("design note is in the branch as a doc only",
  fs.existsSync(path.join(root, "docs/todays-hide-design.md")));
check("module does not touch pfp, camera, auth, Firebase, or Netlify config",
  !/pfp\.js|ZabPfp|signInWith|firebase|netlify\.toml|firestore/.test(src));
check("no ZAB pay in this module", !/zab-earn|zabEarn|ZAB/.test(src));
check("share text is spoiler-free",
  !/washer/i.test(H.shareText(2, 3)) && /Found today's hide on Zabbadat\. 2 looks\. Day 3\./.test(H.shareText(2, 3)) &&
  H.shareUrl() === "https://www.zabbadat.com/#todays-hide");


const ZOOM_UI = { x0: 0.86, y0: 0.82 };
const MARGIN = 0.04;
const cssW = 390, cssH = 292.5;
for (const day of ["2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"]) {
  const its = H.unpackDay(man.days[day]);
  check(day + " has five packed items", its.length === 5);
  if (day === "2026-11-24" || day === "2026-11-25") {
    check(day + " includes the steel ring in the list", its.some((it) => /washer/i.test(it.name)));
  } else {
    check(day + " does not repeat Nov 25's finds",
      !its.some((it) => /washer|water bottle|jump rope|work glove|chalk/i.test(it.name)));
  }
  const namesPlain = its.some((it) => JSON.stringify(man.days[day]).toLowerCase().includes(String(it.name).toLowerCase()));
  check(day + " names and coords are packed, not plaintext",
    !namesPlain &&
    !/washer/i.test(JSON.stringify(man.days[day])) &&
    !its.some((it) => String(man.days[day].ks).includes(String(it.x.toFixed(3)))));
  check(day + " asset path matches the day", man.days[day].src === "/hide/" + day + ".webp");
  let inside = true, clearUi = true, okR = true;
  for (const it of its) {
    if (!(it.x > MARGIN && it.x < 1 - MARGIN && it.y > MARGIN && it.y < 1 - MARGIN)) inside = false;
    if (it.r <= 0 || it.r > 0.2) okR = false;
    if ((it.x + it.r) > ZOOM_UI.x0 && (it.y + it.r) > ZOOM_UI.y0) clearUi = false;
  }
  check(day + " hit boxes sit inside the picture", inside && okR);
  check(day + " hit boxes stay clear of the zoom-corner branding/UI zone", clearUi);
  let sep = true;
  for (let i = 0; i < its.length; i++) {
    for (let j = i + 1; j < its.length; j++) {
      const dx = (its[i].x - its[j].x) * cssW;
      const dy = (its[i].y - its[j].y) * cssH;
      const dist = Math.hypot(dx, dy);
      const need = H.objectRadiusCss(its[i], cssW) + H.objectRadiusCss(its[j], cssW) + 2 * H.SNAP_PX;
      if (dist < need) sep = false;
    }
  }
  check(day + " items are far enough that snap zones do not overlap at 1x", sep);
}

// Consecutive days from Nov 25 on share no find names; 26-28 also avoid Nov 24's set.
{
  const names = {};
  for (const day of ["2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"]) {
    names[day] = H.unpackDay(man.days[day]).map((it) => it.name.toLowerCase());
  }
  const overlap = (a, b) => a.some((n) => b.includes(n));
  check("Nov 25 and Nov 26 share no finds", !overlap(names["2026-11-25"], names["2026-11-26"]));
  check("Nov 26 and Nov 27 share no finds", !overlap(names["2026-11-26"], names["2026-11-27"]));
  check("Nov 27 and Nov 28 share no finds", !overlap(names["2026-11-27"], names["2026-11-28"]));
  check("Nov 28 and Nov 29 share no finds", !overlap(names["2026-11-28"], names["2026-11-29"]));
  check("Nov 25 and Nov 27 share no finds", !overlap(names["2026-11-25"], names["2026-11-27"]));
  check("Nov 25 and Nov 28 share no finds", !overlap(names["2026-11-25"], names["2026-11-28"]));
  check("Nov 26 and Nov 28 share no finds", !overlap(names["2026-11-26"], names["2026-11-28"]));
  check("Nov 26 and Nov 29 share no finds", !overlap(names["2026-11-26"], names["2026-11-29"]));
  check("Nov 27 and Nov 29 share no finds", !overlap(names["2026-11-27"], names["2026-11-29"]));
  check("Nov 25 and Nov 29 share no finds", !overlap(names["2026-11-25"], names["2026-11-29"]));
  check("Nov 29 and Nov 30 share no finds", !overlap(names["2026-11-29"], names["2026-11-30"]));
  check("Nov 24 and Nov 30 share no finds", !overlap(names["2026-11-24"], names["2026-11-30"]));
  check("Nov 25 and Nov 30 share no finds", !overlap(names["2026-11-25"], names["2026-11-30"]));
  check("Nov 26 and Nov 30 share no finds", !overlap(names["2026-11-26"], names["2026-11-30"]));
  check("Nov 27 and Nov 30 share no finds", !overlap(names["2026-11-27"], names["2026-11-30"]));
  check("Nov 28 and Nov 30 share no finds", !overlap(names["2026-11-28"], names["2026-11-30"]));
  check("Nov 30 and Dec 1 share no finds", !overlap(names["2026-11-30"], names["2026-12-01"]));
  check("Nov 24 and Dec 1 share no finds", !overlap(names["2026-11-24"], names["2026-12-01"]));
  check("Nov 25 and Dec 1 share no finds", !overlap(names["2026-11-25"], names["2026-12-01"]));
  check("Nov 26 and Dec 1 share no finds", !overlap(names["2026-11-26"], names["2026-12-01"]));
  check("Nov 27 and Dec 1 share no finds", !overlap(names["2026-11-27"], names["2026-12-01"]));
  check("Nov 28 and Dec 1 share no finds", !overlap(names["2026-11-28"], names["2026-12-01"]));
  check("Nov 29 and Dec 1 share no finds", !overlap(names["2026-11-29"], names["2026-12-01"]));
  check("Dec 1 and Dec 2 share no finds", !overlap(names["2026-12-01"], names["2026-12-02"]));
  check("Nov 24 and Dec 2 share no finds", !overlap(names["2026-11-24"], names["2026-12-02"]));
  check("Nov 25 and Dec 2 share no finds", !overlap(names["2026-11-25"], names["2026-12-02"]));
  check("Nov 26 and Dec 2 share no finds", !overlap(names["2026-11-26"], names["2026-12-02"]));
  check("Nov 27 and Dec 2 share no finds", !overlap(names["2026-11-27"], names["2026-12-02"]));
  check("Nov 28 and Dec 2 share no finds", !overlap(names["2026-11-28"], names["2026-12-02"]));
  check("Nov 29 and Dec 2 share no finds", !overlap(names["2026-11-29"], names["2026-12-02"]));
  check("Nov 30 and Dec 2 share no finds", !overlap(names["2026-11-30"], names["2026-12-02"]));
  check("Dec 2 and Dec 3 share no finds", !overlap(names["2026-12-02"], names["2026-12-03"]));
  check("Nov 24 and Dec 3 share no finds", !overlap(names["2026-11-24"], names["2026-12-03"]));
  check("Nov 25 and Dec 3 share no finds", !overlap(names["2026-11-25"], names["2026-12-03"]));
  check("Nov 26 and Dec 3 share no finds", !overlap(names["2026-11-26"], names["2026-12-03"]));
  check("Nov 27 and Dec 3 share no finds", !overlap(names["2026-11-27"], names["2026-12-03"]));
  check("Nov 28 and Dec 3 share no finds", !overlap(names["2026-11-28"], names["2026-12-03"]));
  check("Nov 29 and Dec 3 share no finds", !overlap(names["2026-11-29"], names["2026-12-03"]));
  check("Nov 30 and Dec 3 share no finds", !overlap(names["2026-11-30"], names["2026-12-03"]));
  check("Dec 1 and Dec 3 share no finds", !overlap(names["2026-12-01"], names["2026-12-03"]));
  check("Dec 3 and Dec 4 share no finds", !overlap(names["2026-12-03"], names["2026-12-04"]));
  check("Nov 24 and Dec 4 share no finds", !overlap(names["2026-11-24"], names["2026-12-04"]));
  check("Nov 25 and Dec 4 share no finds", !overlap(names["2026-11-25"], names["2026-12-04"]));
  check("Nov 26 and Dec 4 share no finds", !overlap(names["2026-11-26"], names["2026-12-04"]));
  check("Nov 27 and Dec 4 share no finds", !overlap(names["2026-11-27"], names["2026-12-04"]));
  check("Nov 28 and Dec 4 share no finds", !overlap(names["2026-11-28"], names["2026-12-04"]));
  check("Nov 29 and Dec 4 share no finds", !overlap(names["2026-11-29"], names["2026-12-04"]));
  check("Nov 30 and Dec 4 share no finds", !overlap(names["2026-11-30"], names["2026-12-04"]));
  check("Dec 1 and Dec 4 share no finds", !overlap(names["2026-12-01"], names["2026-12-04"]));
  check("Dec 2 and Dec 4 share no finds", !overlap(names["2026-12-02"], names["2026-12-04"]));
  check("Dec 4 and Dec 5 share no finds", !overlap(names["2026-12-04"], names["2026-12-05"]));
  check("Nov 24 and Dec 5 share no finds", !overlap(names["2026-11-24"], names["2026-12-05"]));
  check("Nov 25 and Dec 5 share no finds", !overlap(names["2026-11-25"], names["2026-12-05"]));
  check("Nov 26 and Dec 5 share no finds", !overlap(names["2026-11-26"], names["2026-12-05"]));
  check("Nov 27 and Dec 5 share no finds", !overlap(names["2026-11-27"], names["2026-12-05"]));
  check("Nov 28 and Dec 5 share no finds", !overlap(names["2026-11-28"], names["2026-12-05"]));
  check("Nov 29 and Dec 5 share no finds", !overlap(names["2026-11-29"], names["2026-12-05"]));
  check("Nov 30 and Dec 5 share no finds", !overlap(names["2026-11-30"], names["2026-12-05"]));
  check("Dec 1 and Dec 5 share no finds", !overlap(names["2026-12-01"], names["2026-12-05"]));
  check("Dec 2 and Dec 5 share no finds", !overlap(names["2026-12-02"], names["2026-12-05"]));
  check("Dec 3 and Dec 5 share no finds", !overlap(names["2026-12-03"], names["2026-12-05"]));
  check("Dec 5 and Dec 6 share no finds", !overlap(names["2026-12-05"], names["2026-12-06"]));
  check("Nov 24 and Dec 6 share no finds", !overlap(names["2026-11-24"], names["2026-12-06"]));
  check("Nov 25 and Dec 6 share no finds", !overlap(names["2026-11-25"], names["2026-12-06"]));
  check("Nov 26 and Dec 6 share no finds", !overlap(names["2026-11-26"], names["2026-12-06"]));
  check("Nov 27 and Dec 6 share no finds", !overlap(names["2026-11-27"], names["2026-12-06"]));
  check("Nov 28 and Dec 6 share no finds", !overlap(names["2026-11-28"], names["2026-12-06"]));
  check("Nov 29 and Dec 6 share no finds", !overlap(names["2026-11-29"], names["2026-12-06"]));
  check("Nov 30 and Dec 6 share no finds", !overlap(names["2026-11-30"], names["2026-12-06"]));
  check("Dec 1 and Dec 6 share no finds", !overlap(names["2026-12-01"], names["2026-12-06"]));
  check("Dec 2 and Dec 6 share no finds", !overlap(names["2026-12-02"], names["2026-12-06"]));
  check("Dec 3 and Dec 6 share no finds", !overlap(names["2026-12-03"], names["2026-12-06"]));
  check("Dec 4 and Dec 6 share no finds", !overlap(names["2026-12-04"], names["2026-12-06"]));
  check("Dec 6 and Dec 7 share no finds", !overlap(names["2026-12-06"], names["2026-12-07"]));
  check("Nov 24 and Dec 7 share no finds", !overlap(names["2026-11-24"], names["2026-12-07"]));
  check("Nov 25 and Dec 7 share no finds", !overlap(names["2026-11-25"], names["2026-12-07"]));
  check("Nov 26 and Dec 7 share no finds", !overlap(names["2026-11-26"], names["2026-12-07"]));
  check("Nov 27 and Dec 7 share no finds", !overlap(names["2026-11-27"], names["2026-12-07"]));
  check("Nov 28 and Dec 7 share no finds", !overlap(names["2026-11-28"], names["2026-12-07"]));
  check("Nov 29 and Dec 7 share no finds", !overlap(names["2026-11-29"], names["2026-12-07"]));
  check("Nov 30 and Dec 7 share no finds", !overlap(names["2026-11-30"], names["2026-12-07"]));
  check("Dec 1 and Dec 7 share no finds", !overlap(names["2026-12-01"], names["2026-12-07"]));
  check("Dec 2 and Dec 7 share no finds", !overlap(names["2026-12-02"], names["2026-12-07"]));
  check("Dec 3 and Dec 7 share no finds", !overlap(names["2026-12-03"], names["2026-12-07"]));
  check("Dec 4 and Dec 7 share no finds", !overlap(names["2026-12-04"], names["2026-12-07"]));
  check("Dec 5 and Dec 7 share no finds", !overlap(names["2026-12-05"], names["2026-12-07"]));
  check("Dec 7 and Dec 8 share no finds", !overlap(names["2026-12-07"], names["2026-12-08"]));
  check("Nov 24 and Dec 8 share no finds", !overlap(names["2026-11-24"], names["2026-12-08"]));
  check("Nov 25 and Dec 8 share no finds", !overlap(names["2026-11-25"], names["2026-12-08"]));
  check("Nov 26 and Dec 8 share no finds", !overlap(names["2026-11-26"], names["2026-12-08"]));
  check("Nov 27 and Dec 8 share no finds", !overlap(names["2026-11-27"], names["2026-12-08"]));
  check("Nov 28 and Dec 8 share no finds", !overlap(names["2026-11-28"], names["2026-12-08"]));
  check("Nov 29 and Dec 8 share no finds", !overlap(names["2026-11-29"], names["2026-12-08"]));
  check("Nov 30 and Dec 8 share no finds", !overlap(names["2026-11-30"], names["2026-12-08"]));
  check("Dec 1 and Dec 8 share no finds", !overlap(names["2026-12-01"], names["2026-12-08"]));
  check("Dec 2 and Dec 8 share no finds", !overlap(names["2026-12-02"], names["2026-12-08"]));
  check("Dec 3 and Dec 8 share no finds", !overlap(names["2026-12-03"], names["2026-12-08"]));
  check("Dec 4 and Dec 8 share no finds", !overlap(names["2026-12-04"], names["2026-12-08"]));
  check("Dec 5 and Dec 8 share no finds", !overlap(names["2026-12-05"], names["2026-12-08"]));
  check("Dec 6 and Dec 8 share no finds", !overlap(names["2026-12-06"], names["2026-12-08"]));

  check("Dec 8 and Dec 9 share no finds", !overlap(names["2026-12-08"], names["2026-12-09"]));
  check("Nov 24 and Dec 9 share no finds", !overlap(names["2026-11-24"], names["2026-12-09"]));
  check("Nov 25 and Dec 9 share no finds", !overlap(names["2026-11-25"], names["2026-12-09"]));
  check("Nov 26 and Dec 9 share no finds", !overlap(names["2026-11-26"], names["2026-12-09"]));
  check("Nov 27 and Dec 9 share no finds", !overlap(names["2026-11-27"], names["2026-12-09"]));
  check("Nov 28 and Dec 9 share no finds", !overlap(names["2026-11-28"], names["2026-12-09"]));
  check("Nov 29 and Dec 9 share no finds", !overlap(names["2026-11-29"], names["2026-12-09"]));
  check("Nov 30 and Dec 9 share no finds", !overlap(names["2026-11-30"], names["2026-12-09"]));
  check("Dec 1 and Dec 9 share no finds", !overlap(names["2026-12-01"], names["2026-12-09"]));
  check("Dec 2 and Dec 9 share no finds", !overlap(names["2026-12-02"], names["2026-12-09"]));
  check("Dec 3 and Dec 9 share no finds", !overlap(names["2026-12-03"], names["2026-12-09"]));
  check("Dec 4 and Dec 9 share no finds", !overlap(names["2026-12-04"], names["2026-12-09"]));
  check("Dec 5 and Dec 9 share no finds", !overlap(names["2026-12-05"], names["2026-12-09"]));
  check("Dec 6 and Dec 9 share no finds", !overlap(names["2026-12-06"], names["2026-12-09"]));
  check("Dec 7 and Dec 9 share no finds", !overlap(names["2026-12-07"], names["2026-12-09"]));

  check("Dec 9 and Dec 10 share no finds", !overlap(names["2026-12-09"], names["2026-12-10"]));
  check("Nov 24 and Dec 10 share no finds", !overlap(names["2026-11-24"], names["2026-12-10"]));
  check("Nov 25 and Dec 10 share no finds", !overlap(names["2026-11-25"], names["2026-12-10"]));
  check("Nov 26 and Dec 10 share no finds", !overlap(names["2026-11-26"], names["2026-12-10"]));
  check("Nov 27 and Dec 10 share no finds", !overlap(names["2026-11-27"], names["2026-12-10"]));
  check("Nov 28 and Dec 10 share no finds", !overlap(names["2026-11-28"], names["2026-12-10"]));
  check("Nov 29 and Dec 10 share no finds", !overlap(names["2026-11-29"], names["2026-12-10"]));
  check("Nov 30 and Dec 10 share no finds", !overlap(names["2026-11-30"], names["2026-12-10"]));
  check("Dec 1 and Dec 10 share no finds", !overlap(names["2026-12-01"], names["2026-12-10"]));
  check("Dec 2 and Dec 10 share no finds", !overlap(names["2026-12-02"], names["2026-12-10"]));
  check("Dec 3 and Dec 10 share no finds", !overlap(names["2026-12-03"], names["2026-12-10"]));
  check("Dec 4 and Dec 10 share no finds", !overlap(names["2026-12-04"], names["2026-12-10"]));
  check("Dec 5 and Dec 10 share no finds", !overlap(names["2026-12-05"], names["2026-12-10"]));
  check("Dec 6 and Dec 10 share no finds", !overlap(names["2026-12-06"], names["2026-12-10"]));
  check("Dec 7 and Dec 10 share no finds", !overlap(names["2026-12-07"], names["2026-12-10"]));
  check("Dec 8 and Dec 10 share no finds", !overlap(names["2026-12-08"], names["2026-12-10"]));

  check("Nov 24 and Dec 11 share no finds", !overlap(names["2026-11-24"], names["2026-12-11"]));
  check("Nov 25 and Dec 11 share no finds", !overlap(names["2026-11-25"], names["2026-12-11"]));
  check("Nov 26 and Dec 11 share no finds", !overlap(names["2026-11-26"], names["2026-12-11"]));
  check("Nov 27 and Dec 11 share no finds", !overlap(names["2026-11-27"], names["2026-12-11"]));
  check("Nov 28 and Dec 11 share no finds", !overlap(names["2026-11-28"], names["2026-12-11"]));
  check("Nov 29 and Dec 11 share no finds", !overlap(names["2026-11-29"], names["2026-12-11"]));
  check("Nov 30 and Dec 11 share no finds", !overlap(names["2026-11-30"], names["2026-12-11"]));
  check("Dec 1 and Dec 11 share no finds", !overlap(names["2026-12-01"], names["2026-12-11"]));
  check("Dec 2 and Dec 11 share no finds", !overlap(names["2026-12-02"], names["2026-12-11"]));
  check("Dec 3 and Dec 11 share no finds", !overlap(names["2026-12-03"], names["2026-12-11"]));
  check("Dec 4 and Dec 11 share no finds", !overlap(names["2026-12-04"], names["2026-12-11"]));
  check("Dec 5 and Dec 11 share no finds", !overlap(names["2026-12-05"], names["2026-12-11"]));
  check("Dec 6 and Dec 11 share no finds", !overlap(names["2026-12-06"], names["2026-12-11"]));
  check("Dec 7 and Dec 11 share no finds", !overlap(names["2026-12-07"], names["2026-12-11"]));
  check("Dec 8 and Dec 11 share no finds", !overlap(names["2026-12-08"], names["2026-12-11"]));
  check("Dec 9 and Dec 11 share no finds", !overlap(names["2026-12-09"], names["2026-12-11"]));
  check("Dec 10 and Dec 11 share no finds", !overlap(names["2026-12-10"], names["2026-12-11"]));
  check("Nov 24 and Dec 12 share no finds", !overlap(names["2026-11-24"], names["2026-12-12"]));
  check("Nov 25 and Dec 12 share no finds", !overlap(names["2026-11-25"], names["2026-12-12"]));
  check("Nov 26 and Dec 12 share no finds", !overlap(names["2026-11-26"], names["2026-12-12"]));
  check("Nov 27 and Dec 12 share no finds", !overlap(names["2026-11-27"], names["2026-12-12"]));
  check("Nov 28 and Dec 12 share no finds", !overlap(names["2026-11-28"], names["2026-12-12"]));
  check("Nov 29 and Dec 12 share no finds", !overlap(names["2026-11-29"], names["2026-12-12"]));
  check("Nov 30 and Dec 12 share no finds", !overlap(names["2026-11-30"], names["2026-12-12"]));
  check("Dec 1 and Dec 12 share no finds", !overlap(names["2026-12-01"], names["2026-12-12"]));
  check("Dec 2 and Dec 12 share no finds", !overlap(names["2026-12-02"], names["2026-12-12"]));
  check("Dec 3 and Dec 12 share no finds", !overlap(names["2026-12-03"], names["2026-12-12"]));
  check("Dec 4 and Dec 12 share no finds", !overlap(names["2026-12-04"], names["2026-12-12"]));
  check("Dec 5 and Dec 12 share no finds", !overlap(names["2026-12-05"], names["2026-12-12"]));
  check("Dec 6 and Dec 12 share no finds", !overlap(names["2026-12-06"], names["2026-12-12"]));
  check("Dec 7 and Dec 12 share no finds", !overlap(names["2026-12-07"], names["2026-12-12"]));
  check("Dec 8 and Dec 12 share no finds", !overlap(names["2026-12-08"], names["2026-12-12"]));
  check("Dec 9 and Dec 12 share no finds", !overlap(names["2026-12-09"], names["2026-12-12"]));
  check("Dec 10 and Dec 12 share no finds", !overlap(names["2026-12-10"], names["2026-12-12"]));
  check("Dec 11 and Dec 12 share no finds", !overlap(names["2026-12-11"], names["2026-12-12"]));
  check("Nov 24 and Dec 13 share no finds", !overlap(names["2026-11-24"], names["2026-12-13"]));
  check("Nov 25 and Dec 13 share no finds", !overlap(names["2026-11-25"], names["2026-12-13"]));
  check("Nov 26 and Dec 13 share no finds", !overlap(names["2026-11-26"], names["2026-12-13"]));
  check("Nov 27 and Dec 13 share no finds", !overlap(names["2026-11-27"], names["2026-12-13"]));
  check("Nov 28 and Dec 13 share no finds", !overlap(names["2026-11-28"], names["2026-12-13"]));
  check("Nov 29 and Dec 13 share no finds", !overlap(names["2026-11-29"], names["2026-12-13"]));
  check("Nov 30 and Dec 13 share no finds", !overlap(names["2026-11-30"], names["2026-12-13"]));
  check("Dec 1 and Dec 13 share no finds", !overlap(names["2026-12-01"], names["2026-12-13"]));
  check("Dec 2 and Dec 13 share no finds", !overlap(names["2026-12-02"], names["2026-12-13"]));
  check("Dec 3 and Dec 13 share no finds", !overlap(names["2026-12-03"], names["2026-12-13"]));
  check("Dec 4 and Dec 13 share no finds", !overlap(names["2026-12-04"], names["2026-12-13"]));
  check("Dec 5 and Dec 13 share no finds", !overlap(names["2026-12-05"], names["2026-12-13"]));
  check("Dec 6 and Dec 13 share no finds", !overlap(names["2026-12-06"], names["2026-12-13"]));
  check("Dec 7 and Dec 13 share no finds", !overlap(names["2026-12-07"], names["2026-12-13"]));
  check("Dec 8 and Dec 13 share no finds", !overlap(names["2026-12-08"], names["2026-12-13"]));
  check("Dec 9 and Dec 13 share no finds", !overlap(names["2026-12-09"], names["2026-12-13"]));
  check("Dec 10 and Dec 13 share no finds", !overlap(names["2026-12-10"], names["2026-12-13"]));
  check("Dec 11 and Dec 13 share no finds", !overlap(names["2026-12-11"], names["2026-12-13"]));
  check("Dec 12 and Dec 13 share no finds", !overlap(names["2026-12-12"], names["2026-12-13"]));
  check("Nov 24 and Dec 14 share no finds", !overlap(names["2026-11-24"], names["2026-12-14"]));
  check("Nov 25 and Dec 14 share no finds", !overlap(names["2026-11-25"], names["2026-12-14"]));
  check("Nov 26 and Dec 14 share no finds", !overlap(names["2026-11-26"], names["2026-12-14"]));
  check("Nov 27 and Dec 14 share no finds", !overlap(names["2026-11-27"], names["2026-12-14"]));
  check("Nov 28 and Dec 14 share no finds", !overlap(names["2026-11-28"], names["2026-12-14"]));
  check("Nov 29 and Dec 14 share no finds", !overlap(names["2026-11-29"], names["2026-12-14"]));
  check("Nov 30 and Dec 14 share no finds", !overlap(names["2026-11-30"], names["2026-12-14"]));
  check("Dec 1 and Dec 14 share no finds", !overlap(names["2026-12-01"], names["2026-12-14"]));
  check("Dec 2 and Dec 14 share no finds", !overlap(names["2026-12-02"], names["2026-12-14"]));
  check("Dec 3 and Dec 14 share no finds", !overlap(names["2026-12-03"], names["2026-12-14"]));
  check("Dec 4 and Dec 14 share no finds", !overlap(names["2026-12-04"], names["2026-12-14"]));
  check("Dec 5 and Dec 14 share no finds", !overlap(names["2026-12-05"], names["2026-12-14"]));
  check("Dec 6 and Dec 14 share no finds", !overlap(names["2026-12-06"], names["2026-12-14"]));
  check("Dec 7 and Dec 14 share no finds", !overlap(names["2026-12-07"], names["2026-12-14"]));
  check("Dec 8 and Dec 14 share no finds", !overlap(names["2026-12-08"], names["2026-12-14"]));
  check("Dec 9 and Dec 14 share no finds", !overlap(names["2026-12-09"], names["2026-12-14"]));
  check("Dec 10 and Dec 14 share no finds", !overlap(names["2026-12-10"], names["2026-12-14"]));
  check("Dec 11 and Dec 14 share no finds", !overlap(names["2026-12-11"], names["2026-12-14"]));
  check("Dec 12 and Dec 14 share no finds", !overlap(names["2026-12-12"], names["2026-12-14"]));
  check("Dec 13 and Dec 14 share no finds", !overlap(names["2026-12-13"], names["2026-12-14"]));
  check("Nov 24 and Dec 15 share no finds", !overlap(names["2026-11-24"], names["2026-12-15"]));
  check("Nov 25 and Dec 15 share no finds", !overlap(names["2026-11-25"], names["2026-12-15"]));
  check("Nov 26 and Dec 15 share no finds", !overlap(names["2026-11-26"], names["2026-12-15"]));
  check("Nov 27 and Dec 15 share no finds", !overlap(names["2026-11-27"], names["2026-12-15"]));
  check("Nov 28 and Dec 15 share no finds", !overlap(names["2026-11-28"], names["2026-12-15"]));
  check("Nov 29 and Dec 15 share no finds", !overlap(names["2026-11-29"], names["2026-12-15"]));
  check("Nov 30 and Dec 15 share no finds", !overlap(names["2026-11-30"], names["2026-12-15"]));
  check("Dec 1 and Dec 15 share no finds", !overlap(names["2026-12-01"], names["2026-12-15"]));
  check("Dec 2 and Dec 15 share no finds", !overlap(names["2026-12-02"], names["2026-12-15"]));
  check("Dec 3 and Dec 15 share no finds", !overlap(names["2026-12-03"], names["2026-12-15"]));
  check("Dec 4 and Dec 15 share no finds", !overlap(names["2026-12-04"], names["2026-12-15"]));
  check("Dec 5 and Dec 15 share no finds", !overlap(names["2026-12-05"], names["2026-12-15"]));
  check("Dec 6 and Dec 15 share no finds", !overlap(names["2026-12-06"], names["2026-12-15"]));
  check("Dec 7 and Dec 15 share no finds", !overlap(names["2026-12-07"], names["2026-12-15"]));
  check("Dec 8 and Dec 15 share no finds", !overlap(names["2026-12-08"], names["2026-12-15"]));
  check("Dec 9 and Dec 15 share no finds", !overlap(names["2026-12-09"], names["2026-12-15"]));
  check("Dec 10 and Dec 15 share no finds", !overlap(names["2026-12-10"], names["2026-12-15"]));
  check("Dec 11 and Dec 15 share no finds", !overlap(names["2026-12-11"], names["2026-12-15"]));
  check("Dec 12 and Dec 15 share no finds", !overlap(names["2026-12-12"], names["2026-12-15"]));
  check("Dec 13 and Dec 15 share no finds", !overlap(names["2026-12-13"], names["2026-12-15"]));
  check("Dec 14 and Dec 15 share no finds", !overlap(names["2026-12-14"], names["2026-12-15"]));
  check("Nov 24 and Dec 16 share no finds", !overlap(names["2026-11-24"], names["2026-12-16"]));
  check("Nov 25 and Dec 16 share no finds", !overlap(names["2026-11-25"], names["2026-12-16"]));
  check("Nov 26 and Dec 16 share no finds", !overlap(names["2026-11-26"], names["2026-12-16"]));
  check("Nov 27 and Dec 16 share no finds", !overlap(names["2026-11-27"], names["2026-12-16"]));
  check("Nov 28 and Dec 16 share no finds", !overlap(names["2026-11-28"], names["2026-12-16"]));
  check("Nov 29 and Dec 16 share no finds", !overlap(names["2026-11-29"], names["2026-12-16"]));
  check("Nov 30 and Dec 16 share no finds", !overlap(names["2026-11-30"], names["2026-12-16"]));
  check("Dec 1 and Dec 16 share no finds", !overlap(names["2026-12-01"], names["2026-12-16"]));
  check("Dec 2 and Dec 16 share no finds", !overlap(names["2026-12-02"], names["2026-12-16"]));
  check("Dec 3 and Dec 16 share no finds", !overlap(names["2026-12-03"], names["2026-12-16"]));
  check("Dec 4 and Dec 16 share no finds", !overlap(names["2026-12-04"], names["2026-12-16"]));
  check("Dec 5 and Dec 16 share no finds", !overlap(names["2026-12-05"], names["2026-12-16"]));
  check("Dec 6 and Dec 16 share no finds", !overlap(names["2026-12-06"], names["2026-12-16"]));
  check("Dec 7 and Dec 16 share no finds", !overlap(names["2026-12-07"], names["2026-12-16"]));
  check("Dec 8 and Dec 16 share no finds", !overlap(names["2026-12-08"], names["2026-12-16"]));
  check("Dec 9 and Dec 16 share no finds", !overlap(names["2026-12-09"], names["2026-12-16"]));
  check("Dec 10 and Dec 16 share no finds", !overlap(names["2026-12-10"], names["2026-12-16"]));
  check("Dec 11 and Dec 16 share no finds", !overlap(names["2026-12-11"], names["2026-12-16"]));
  check("Dec 12 and Dec 16 share no finds", !overlap(names["2026-12-12"], names["2026-12-16"]));
  check("Dec 13 and Dec 16 share no finds", !overlap(names["2026-12-13"], names["2026-12-16"]));
  check("Dec 14 and Dec 16 share no finds", !overlap(names["2026-12-14"], names["2026-12-16"]));
  check("Dec 15 and Dec 16 share no finds", !overlap(names["2026-12-15"], names["2026-12-16"]));
  check("Nov 24 and Dec 17 share no finds", !overlap(names["2026-11-24"], names["2026-12-17"]));
  check("Nov 25 and Dec 17 share no finds", !overlap(names["2026-11-25"], names["2026-12-17"]));
  check("Nov 26 and Dec 17 share no finds", !overlap(names["2026-11-26"], names["2026-12-17"]));
  check("Nov 27 and Dec 17 share no finds", !overlap(names["2026-11-27"], names["2026-12-17"]));
  check("Nov 28 and Dec 17 share no finds", !overlap(names["2026-11-28"], names["2026-12-17"]));
  check("Nov 29 and Dec 17 share no finds", !overlap(names["2026-11-29"], names["2026-12-17"]));
  check("Nov 30 and Dec 17 share no finds", !overlap(names["2026-11-30"], names["2026-12-17"]));
  check("Dec 1 and Dec 17 share no finds", !overlap(names["2026-12-01"], names["2026-12-17"]));
  check("Dec 2 and Dec 17 share no finds", !overlap(names["2026-12-02"], names["2026-12-17"]));
  check("Dec 3 and Dec 17 share no finds", !overlap(names["2026-12-03"], names["2026-12-17"]));
  check("Dec 4 and Dec 17 share no finds", !overlap(names["2026-12-04"], names["2026-12-17"]));
  check("Dec 5 and Dec 17 share no finds", !overlap(names["2026-12-05"], names["2026-12-17"]));
  check("Dec 6 and Dec 17 share no finds", !overlap(names["2026-12-06"], names["2026-12-17"]));
  check("Dec 7 and Dec 17 share no finds", !overlap(names["2026-12-07"], names["2026-12-17"]));
  check("Dec 8 and Dec 17 share no finds", !overlap(names["2026-12-08"], names["2026-12-17"]));
  check("Dec 9 and Dec 17 share no finds", !overlap(names["2026-12-09"], names["2026-12-17"]));
  check("Dec 10 and Dec 17 share no finds", !overlap(names["2026-12-10"], names["2026-12-17"]));
  check("Dec 11 and Dec 17 share no finds", !overlap(names["2026-12-11"], names["2026-12-17"]));
  check("Dec 12 and Dec 17 share no finds", !overlap(names["2026-12-12"], names["2026-12-17"]));
  check("Dec 13 and Dec 17 share no finds", !overlap(names["2026-12-13"], names["2026-12-17"]));
  check("Dec 14 and Dec 17 share no finds", !overlap(names["2026-12-14"], names["2026-12-17"]));
  check("Dec 15 and Dec 17 share no finds", !overlap(names["2026-12-15"], names["2026-12-17"]));
  check("Dec 16 and Dec 17 share no finds", !overlap(names["2026-12-16"], names["2026-12-17"]));




}


const A = { x: 0.5, y: 0.5, r: 0.02, name: "A", id: "0" };
const B = { x: 0.8, y: 0.5, r: 0.02, name: "B", id: "1" };
const core = H.objectRadiusCss(A, cssW);
function fh(nx, scale, target) { return H.fairHit(nx, 0.5, target || A, cssW, cssH, scale); }
check("1x tap on the object is a direct hit, not a snap", fh(A.x, 1).hit && fh(A.x, 1).snap === false);
check("1x near-hit within 26 screen px snaps", fh(A.x + (core + 20) / cssW, 1).hit && fh(A.x + (core + 20) / cssW, 1).snap);
check("1x tap beyond the 26 px tolerance misses", !fh(A.x + (core + 32) / cssW, 1).hit);
check("same image offset that snaps at 1x misses at 4x zoom", !fh(A.x + (core + 20) / cssW, 4).hit);
check("4x zoom still snaps a 20 screen-px near-hit", fh(A.x + (core + 20 / 4) / cssW, 4).hit && fh(A.x + (core + 20 / 4) / cssW, 4).snap);
check("a tap on a different item does not snap to the selected one", !fh(B.x, 1, A).hit);
check("that same tap is a hit only for the selected item", fh(B.x, 1, B).hit);
check("SNAP_PX is a fingertip-sized 24-28 screen px", H.SNAP_PX >= 24 && H.SNAP_PX <= 28);
check("legacy single-item days still unpack through unpackDay",
  H.unpackDay(man.days["2026-11-23"]).length === 1 &&
  H.unpackDay(man.days["2026-11-23"])[0].name === "A washer.");

const LINES = {
  "2026-11-22": "Know the field. Know your breath. Then strike.",
  "2026-11-23": "Know the field. Know your breath. Then strike.",
  "2026-11-24": "Breathe still. The hidden reveal themselves to the calm.",
  "2026-11-25": "Stay hard. One more breath. One more find.",
  "2026-11-26": "Breathe big, look bold. All five are yours.",
  "2026-11-27": "Slow breath, kind eyes. You'll find them.",
  "2026-11-28": "Quiet breath. The field yields its finds.",
  "2026-11-29": "Breathe hard. Look harder. Get all five.",
  "2026-11-30": "Breathe strong. Look sharp. Take all five.",
  "2026-12-01": "Easy breath, gentle eyes. Find all five.",
  "2026-12-02": "Breathe still. See what the field conceals.",
  "2026-12-03": "Don't ease up. Breathe. Find them all.",
  "2026-12-04": "Breathe deep. Look proud. All five yours.",
  "2026-12-05": "Gentle breath, patient eyes. Find all five.",
  "2026-12-06": "Calm breath. The hidden come into view.",
  "2026-12-07": "Don't let up. Breathe. Spot all five.",
  "2026-12-08": "Breathe huge. Look wide. Hunt all five.",
  "2026-12-09": "Breathe soft. Look kindly. Find all five.",
  "2026-12-10": "Quiet breath. Watch the field unfold.",
  "2026-12-11": "No excuses. Breathe. Find all five.",
  "2026-12-12": "Breathe bold. Look bright. Claim all five.",
  "2026-12-13": "Soft breath, warm eyes. Find all five.",
  "2026-12-14": "Still breath, steady gaze. The hidden appear.",
  "2026-12-15": "Keep grinding. Breathe. Track down all five.",
  "2026-12-16": "Breathe big. Look bold. You've got this.",
  "2026-12-17": "Warm breath, patient eyes. You'll find all five."
};
for (const [day, line] of Object.entries(LINES)) {
  check(day + " has the exact daily line", man.days[day] && man.days[day].line === line);
}
check("dayLine falls back when a record has no line",
  H.dayLine({}) === "Breathe and look." &&
  H.dayLine({ line: "  " }) === "Breathe and look." &&
  H.dayLine(man.days["2026-11-24"]) === LINES["2026-11-24"]);
check("a later missing day falls back to the last picture and its line",
  H.dayLine(H.pickDay(man, "2026-12-18").rec) === LINES["2026-12-17"]);

const ok = R.every(Boolean);
console.log((ok ? "OK" : "NOT OK") + "  " + R.filter(Boolean).length + " passed, " + (R.length - R.filter(Boolean).length) + " failed");
process.exit(ok ? 0 : 1);
