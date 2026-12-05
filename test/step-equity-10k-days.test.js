// Step Equity 10K days + streak: a real server claim (zab-earn.js) must show up in the dashboard 10K list and streak,
// and a posted 10,000+ day counts even if its ZAB claim never landed. Run: node test/step-equity-10k-days.test.js
const fsx = require("fs"), path = require("path");
const E = require("../zab-earn.js"), D = require("../lifetime-dash.js"), ET = require("../et-day.js");
const R = []; const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
function fakeFs(T) {
  const db = {};
  return { db, ts: () => T, toMs: (v) => (typeof v === "number" ? v : null),
    tx: async (fn) => { const w = []; const t = { get: async (p) => (db[p.join("/")] ? JSON.parse(JSON.stringify(db[p.join("/")])) : null),
      set: (p, d) => w.push([p.join("/"), d, false]), update: (p, d) => w.push([p.join("/"), d, true]) };
      const out = await fn(t); w.forEach(([k, d, u]) => { db[k] = u ? Object.assign({}, db[k], d) : d; }); return out; } };
}
(async () => {
  const UID = "k3Yw8ZpQ1uXmN5rT7vB2cD4eF6gH";
  // Three days in a row: Dec 3, 4, 5 (Eastern). Each claimed on its own day by the real server code.
  const days = ["2026-12-03", "2026-12-04", "2026-12-05"];
  const f = fakeFs(0);
  const ledger = [];
  for (const d of days) {
    const now = ET.startMs(Date.parse(d + "T17:00:00Z")) + 14 * 3600000; // 2 PM Eastern that day
    f.ts = () => now;
    f.db["dailySteps/" + UID + "_" + d] = { uid: UID, date: d, steps: 10500, name: "Z", source: "native", updatedAt: now - 1000 };
    f.db["users/" + UID] = f.db["users/" + UID] || { uid: UID, zabBalance: 0, lastTxId: "" };
    f.db["zabBoard/" + UID] = f.db["zabBoard/" + UID] || { uid: UID, name: "Z", total: 0 };
    const r = await E.claim(f, UID, { source: "steps10k", id: UID + "_" + d }, now, 0);
    check("server credits 4 ZAB for " + d, r.credited === 4);
  }
  Object.keys(f.db).filter((k) => k.indexOf("/zabLedger/") > 0).forEach((k) => ledger.push(Object.assign({ id: k.split("/").pop() }, f.db[k], { createdAt: 1 })));
  check("server ledger row id/setId carry the uid (the shape the dashboard used to miss)", ledger.length === 3 && ledger.every((t) => /steps10k-da.+_\d{4}-\d{2}-\d{2}$/.test(t.id) && t.setId.indexOf(UID) === 0));
  const list = D.fromLedger(ledger);
  check("dashboard reads the day from a server ledger row", list.map((m) => m.date).join() === "2026-12-05,2026-12-04,2026-12-03");
  const t = D.summarize10k(ledger, "2026-12-05");
  check("three server-awarded days: count 3, 12 ZAB, streak 3", t.count === 3 && t.zab === 12 && t.currentStreak === 3 && t.bestStreak === 3);
  // Legacy shapes still parse.
  check("legacy id steps10k-YYYY-MM-DD still parses", D.fromLedger([{ source: "steps10k", id: "steps10k-2026-11-03", qty: 10000, amount: 4 }])[0].date === "2026-11-03");
  check("legacy setId YYYY-MM-DD still parses", D.fromLedger([{ source: "steps10k", setId: "2026-11-03", qty: 10000, amount: 4 }])[0].date === "2026-11-03");
  // Posted days with 10,000+ steps count even with no ledger row.
  const daily = [
    { uid: UID, date: "2026-12-05", steps: 11000 }, { uid: UID, date: "2026-12-04", steps: 10000 },
    { uid: UID, date: "2026-12-03", steps: 9999 }, { uid: "other", date: "2026-12-02", steps: 30000 }
  ];
  const t2 = D.summarize10k([], "2026-12-05", daily, UID);
  check("posted 10K days count with no ledger row: 2 days, streak 2, no ZAB, other user ignored", t2.count === 2 && t2.zab === 0 && t2.currentStreak === 2 && t2.milestones.every((m) => m.zab === 0));
  const t3 = D.summarize10k(ledger.slice(0, 1), "2026-12-05", daily, UID);
  check("ledger day and posted days merge once (Dec 3 ledger + Dec 4/5 posted = 3 days, 4 ZAB, streak 3)", t3.count === 3 && t3.zab === 4 && t3.currentStreak === 3);
  const sum = D.summarize({ signedIn: true, uid: UID, today: "2026-12-05", ledger: [], daily: daily, session: require("../push-session.js") });
  check("summarize passes the posted days into the 10K streak", sum.tenK.currentStreak === 2 && sum.tenK.count === 2);
  const html = D.cardBodyHtml(sum, (x) => String(x));
  check("card shows the 10K days, the streak and the explain line", /10K streak/.test(html) && /dash10kExplain/.test(html) && /10K day<\/span>/.test(html) && !/dash10kEmpty/.test(html));
  const bad = D.summarize10k([{ source: "steps10k", id: "steps10k-daX", setId: "nodate" }], "2026-12-05");
  check("a row with no date is ignored", bad.count === 0);
  const src = fsx.readFileSync(path.join(__dirname, "..", "lifetime-dash.js"), "utf8");
  check("summarize wires daily rows and uid into summarize10k", /summarize10k\(s\.ledger, today, s\.daily, s\.uid\)/.test(src));
  process.exit(R.every(Boolean) ? 0 : 1);
})();
