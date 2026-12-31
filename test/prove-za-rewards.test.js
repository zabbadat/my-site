// Proof-clip ZA rewards: duration, face gate, live bonus, caps, Eastern midnight, streaks, pill, ledger helpers, rules text.
// Run: node test/prove-za-rewards.test.js
const fsx = require("fs"), path = require("path");
const { execFileSync } = require("child_process");
if (!process.env.__ET_CHILD) {
  let ok = true;
  for (const tz of ["America/New_York", "UTC", "Asia/Tokyo"]) {
    try { process.stdout.write(execFileSync(process.execPath, [__filename], { env: Object.assign({}, process.env, { TZ: tz, __ET_CHILD: "1" }) }).toString()); }
    catch (e) { ok = false; process.stdout.write(String(e.stdout || "") + (e.stderr || "")); }
  }
  process.exit(ok ? 0 : 1);
}
const R = require("../prove-za-rewards.js"), ET = require("../et-day.js"), ZC = require("../zab-currency.js");
const tz = process.env.TZ, out = [];
const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  [${tz}] ${n}`); out.push(!!ok); };
const T = (s) => Date.parse(s);
const clip = (o) => Object.assign({ id: "clipabcd", ms: 60000, coverFrames: 80, blanketFrames: 20, live: false, source: "record" }, o);
const fresh = () => ({ dayEarned: 0, weekEarned: 0, streak: 0, lastDay: "" });

check("29 s pays 0 and reason short", (() => { const r = R.compute(clip({ ms: 29000 }), fresh(), T("2026-12-21T17:00:00Z")); return r.amount === 0 && r.reason === "short" && !r.qualified; })());
check("30 s verified record-only = 0.5 ZA", R.compute(clip({ ms: 30000 }), fresh(), T("2026-12-21T17:00:00Z")).amount === 0.5);
check("59 s verified record-only = 0.5 ZA", R.compute(clip({ ms: 59000 }), fresh(), T("2026-12-21T17:00:00Z")).amount === 0.5);
check("60 s verified record-only = 1.0 ZA", R.compute(clip({ ms: 60000 }), fresh(), T("2026-12-21T17:00:00Z")).amount === 1);
check("60 s live = 1.5 ZA (1.0 + 0.5 live bonus)", R.compute(clip({ ms: 60000, live: true, source: "hive" }), fresh(), T("2026-12-21T17:00:00Z")).amount === 1.5);
check("30 s live = 1.0 ZA (0.5 + 0.5 live bonus)", R.compute(clip({ ms: 30000, live: true, source: "youtube" }), fresh(), T("2026-12-21T17:00:00Z")).amount === 1);
check("69% face-tracked pays 0 even at 60 s", (() => { const r = R.compute(clip({ coverFrames: 69, blanketFrames: 31 }), fresh(), T("2026-12-21T17:00:00Z")); return r.amount === 0 && r.reason === "face" && !r.qualified; })());
check("70% face-tracked qualifies", R.compute(clip({ coverFrames: 70, blanketFrames: 30 }), fresh(), T("2026-12-21T17:00:00Z")).amount === 1);
check("0 frames (blank / lens covered) pays 0", R.compute(clip({ coverFrames: 0, blanketFrames: 0 }), fresh(), T("2026-12-21T17:00:00Z")).reason === "face");
check("live bonus is not paid when the face gate fails", R.compute(clip({ live: true, coverFrames: 10, blanketFrames: 90 }), fresh(), T("2026-12-21T17:00:00Z")).amount === 0);

check("day key is the Eastern date", R.dayKey(T("2026-11-10T04:59:59Z")) === "2026-11-09" && R.dayKey(T("2026-11-10T05:00:00Z")) === "2026-11-10");
check("Eastern week starts Monday", R.weekKey(T("2026-12-21T17:00:00Z")) === "2026-12-21" && R.weekKey(T("2026-12-20T17:00:00Z")) === "2026-12-14");
check("Sunday 11:59 PM ET still belongs to the Monday-start week", R.weekKey(T("2026-12-21T04:59:59Z")) === "2026-12-14");

{
  let st = fresh(), now = T("2026-12-21T17:00:00Z"), paid = 0;
  for (let i = 0; i < 4; i++) { const r = R.compute(clip({ id: "c" + i, ms: 60000 }), st, now); paid = R.compute(clip({ id: "c" + i, ms: 60000 }), st, now).amount; st = { dayEarned: r.dayEarned, weekEarned: r.weekEarned, streak: r.streak, lastDay: r.lastDay }; }
  check("daily cap 3.0 ZA: three 1.0 clips fill the day, the fourth pays 0", st.dayEarned === 3 && paid === 0);
}
{
  const now = T("2026-12-21T17:00:00Z");
  const r = R.compute(clip({ ms: 60000, live: true }), { dayEarned: 2.5, weekEarned: 2.5, streak: 1, lastDay: "2026-12-21" }, now);
  check("daily cap clips a 1.5 live payout down to the remaining 0.5", r.amount === 0.5 && r.capped && r.reason === "daily-cap");
}
{
  const now = T("2026-12-21T17:00:00Z");
  const r = R.compute(clip({ ms: 60000 }), { dayEarned: 0, weekEarned: 14.5, streak: 1, lastDay: "2026-12-20" }, now);
  check("weekly cap 15.0 ZA clips a 1.0 payout down to the remaining 0.5", r.amount === 0.5 && r.capped && r.reason === "weekly-cap");
}
{
  const before = T("2026-11-10T04:59:59Z"), after = T("2026-11-10T05:00:00Z");
  const filled = { dayEarned: 3, weekEarned: 3, streak: 1, lastDay: "2026-11-09" };
  const a = R.compute(clip({ ms: 60000 }), filled, before);
  const b = R.compute(clip({ ms: 60000 }), { dayEarned: 0, weekEarned: 3, streak: 1, lastDay: "2026-11-09" }, after);
  check("Eastern midnight rollover: 11:59 PM ET still capped, 12:00 AM ET pays again", a.amount === 0 && a.reason === "daily-cap" && b.amount === 1 && b.day === "2026-11-10");
}

{
  const d1 = T("2026-12-21T17:00:00Z"), d2 = T("2026-12-22T17:00:00Z"), d3 = T("2026-12-23T17:00:00Z");
  let st = fresh();
  const a = R.compute(clip({ ms: 30000 }), st, d1); st = { dayEarned: a.dayEarned, weekEarned: a.weekEarned, streak: a.streak, lastDay: a.lastDay };
  const b = R.compute(clip({ ms: 30000 }), { dayEarned: 0, weekEarned: st.weekEarned, streak: st.streak, lastDay: st.lastDay }, d2);
  st = { dayEarned: b.dayEarned, weekEarned: b.weekEarned, streak: b.streak, lastDay: b.lastDay };
  const c = R.compute(clip({ ms: 30000 }), { dayEarned: 0, weekEarned: st.weekEarned, streak: st.streak, lastDay: st.lastDay }, d3);
  check("3-day streak pays +1.0 ZA on the first qualifying clip of day 3", a.streak === 1 && b.streak === 2 && c.streak === 3 && c.streakBonus === 1 && c.amount === 1.5);
  const again = R.compute(clip({ ms: 30000 }), { dayEarned: c.dayEarned, weekEarned: c.weekEarned, streak: c.streak, lastDay: c.lastDay }, d3);
  check("3-day bonus is once per streak, not on the second clip of day 3", again.streakBonus === 0 && again.amount === 0.5);
}
{
  let st = { dayEarned: 0, weekEarned: 6, streak: 6, lastDay: "2026-12-26" };
  const d7 = T("2026-12-27T17:00:00Z");
  const r = R.compute(clip({ ms: 60000, live: true }), st, d7);
  check("7-day streak pays +3.0 ZA and unlocks the 4.5 daily cap", r.streak === 7 && r.streakBonus === 3 && r.dayCap === 4.5 && r.amount === 4.5);
  const r2 = R.compute(clip({ ms: 60000 }), { dayEarned: 4, weekEarned: 10, streak: 7, lastDay: "2026-12-27" }, d7);
  check("day 7+ daily cap is 4.5: remaining 0.5 of a 1.0 clip", r2.amount === 0.5 && r2.dayCap === 4.5);
  const miss = R.compute(clip({ ms: 60000 }), { dayEarned: 0, weekEarned: 0, streak: 7, lastDay: "2026-12-25" }, d7);
  check("missing an Eastern day resets the streak to 1 and the daily cap to 3.0", miss.streak === 1 && miss.dayCap === 3 && miss.streakBonus === 0);
}

check("pill HTML uses uniform ZAB and the ring emblem", /ZAB/.test(R.pillHtml(R.compute(clip({ ms: 60000 }), fresh(), T("2026-12-21T17:00:00Z")))) && /zab-ring/.test(R.pillHtml(R.compute(clip({ ms: 60000 }), fresh(), T("2026-12-21T17:00:00Z")))) && !/za-gold/.test(R.pillHtml(R.compute(clip({ ms: 60000 }), fresh(), T("2026-12-21T17:00:00Z")))));
check("pill explains a short clip", /30 seconds/.test(R.pillText(R.compute(clip({ ms: 12000 }), fresh(), T("2026-12-21T17:00:00Z")))));
check("pill explains the face gate", /70%/.test(R.pillText(R.compute(clip({ coverFrames: 1, blanketFrames: 9 }), fresh(), T("2026-12-21T17:00:00Z")))));
check("ledger helper uses tenths and source proveClip", (() => { const e = R.buildLedgerEarn("u1", "clipabcd", 1.5); return e && e.id === "proveClip-clipabcd" && e.tx.amount === 1.5 && e.tx.source === "proveClip" && ZC.isZab(e.tx.amount); })());
check("ledger helper refuses 0", R.buildLedgerEarn("u1", "clipabcd", 0) === null);

function fakeFs() {
  const db = {};
  return { db, ts: () => "TS",
    tx: async (fn) => { const w = []; const t = { get: async (p) => (db[p.join("/")] ? JSON.parse(JSON.stringify(db[p.join("/")])) : null), set: (p, d) => w.push([p.join("/"), d, false]), update: (p, d) => w.push([p.join("/"), d, true]) }; const r = await fn(t); w.forEach(([k, d, u]) => { db[k] = u ? Object.assign({}, db[k], d) : d; }); return r; } };
}

(async () => {
  const f = fakeFs();
  const now = T("2026-12-21T17:00:00Z");
  const r1 = await R.recordClaim(f, "u1", clip({ id: "clipone1", ms: 60000, live: true, source: "hive" }), now);
  check("recordClaim writes clip, pending claim, day, week, streak; does not touch zabBalance", r1.amount === 1.5 && f.db["proveClips/clipone1"].uid === "u1" && f.db["proveZaClaims/clipone1"].status === "pending" && f.db["proveZaDay/u1_2026-12-21"].earned === 1.5 && f.db["proveZaWeek/u1_2026-12-21"].earned === 1.5 && f.db["proveZaStreak/u1"].streak === 1 && !f.db["users/u1"]);
  const r2 = await R.recordClaim(f, "u1", clip({ id: "clipone1", ms: 60000, live: true }), now);
  check("repeat claim for the same clip is idempotent", r2.skipped === "duplicate" && f.db["proveZaDay/u1_2026-12-21"].earned === 1.5);
  const cred = await R.creditLedger(f, R.buildLedgerEarn("u1", "clipone1", 1.5));
  check("Phase 2 creditLedger helper writes the tenths ledger once", cred.credited === 1.5 && f.db["users/u1"].zabBalance === 1.5 && f.db["users/u1/zabLedger/proveClip-clipone1"].amount === 1.5);
  const cred2 = await R.creditLedger(f, R.buildLedgerEarn("u1", "clipone1", 1.5));
  check("creditLedger retry is idempotent", cred2.credited === 0 && cred2.skipped === "duplicate" && f.db["users/u1"].zabBalance === 1.5);

  const rules = fsx.readFileSync(path.join(__dirname, "..", "firestore.rules"), "utf8");
  const page = fsx.readFileSync(path.join(__dirname, "..", "prove.html"), "utf8");
  const js = fsx.readFileSync(path.join(__dirname, "..", "prove-stream.js"), "utf8");
  const engine = fsx.readFileSync(path.join(__dirname, "..", "prove-za-rewards.js"), "utf8");
  check("rules: proof-clip collections exist before the deny-all catch-all", ["proveClips", "proveZaClaims", "proveZaDay", "proveZaWeek", "proveZaStreak"].every((c) => rules.indexOf("match /" + c) > 0 && rules.indexOf("match /" + c) < rules.indexOf("match /{document=**}")));
  check("rules: Phase 2 server-signed credit is documented; client claim status is pending only", /PHASE 2/.test(rules) && /status == 'pending'/.test(rules));
  check("rules: daily cap 3.0 / 4.5 from streak getAfter; weekly cap 15", /streak >= 7 \? 4\.5 : 3\.0/.test(rules) && /earned <= 15/.test(rules));
  check("rules: browsers still cannot write zabLedger or raise zabBalance", /match \/zabLedger\/\{txId\} \{\s*allow read: if request\.auth != null && request\.auth\.uid == uid;\s*allow create, update, delete: if false;/.test(rules) && /allow update, delete: if false;/.test(rules.slice(rules.indexOf("match /users/{uid} {"), rules.indexOf("match /zabBoard/{uid}"))));
  check("prove.html loads the modular reward scripts and the Share/Save pill slot", /src="\/prove-za-rewards\.js"/.test(page) && /src="\/zab-currency\.js"/.test(page) && /src="\/et-day\.js"/.test(page) && /id="clipZaPill"/.test(page) && /za-gold/.test(page));
  check("prove-stream stamps clip duration, clip-scoped face frames, and live vs record-only", /cover0: S\.frames\.cover/.test(js) && /ZabProveZa\.onClipReady/.test(js) && /source: S\.whip \? "youtube"/.test(js));
  check("brand is Zabbadat only in the new engine and doc", !/Pona|RENOb/.test(engine + page + js + fsx.readFileSync(path.join(__dirname, "..", "docs/za-proof-clip-rewards.md"), "utf8")));
  check("et-day.js is the Eastern clock", ET.key(T("2026-07-01T03:59:00Z")) === "2026-06-30");

  const failed = out.filter((x) => !x).length;
  console.log(`\n${out.length - failed}/${out.length} passed`);
  process.exit(failed ? 1 : 0);
})();
