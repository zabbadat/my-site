// Push TUT finish ending: named sentence only when category is tut-set and awardZab("tut") credited exactly 1 ZAB.
const fs = require("fs"), path = require("path"), vm = require("vm");
const SS = require("../push-session.js"), G = require("../get-set.js"), ZC = require("../zab-currency.js");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const R = []; const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || why == null ? "" : " :: " + why}`); R.push(!!ok); };
const src = html.slice(html.indexOf("function finishPushSet(endedBy) {"), html.indexOf("// One Start button: gate"));
check("finishPushSet found", /function finishPushSet\(endedBy\) \{/.test(src));
function page(o) {
  o = o || {};
  const log = [], store = {}, els = {}, records = [];
  const el = (id) => els[id] || (els[id] = { hidden: false, textContent: "", value: id === "player" ? "Zab" : "" });
  const awards = o.awards || { pushups: 0, tut: 0, hold: 0 };
  const pushState = { reps: o.reps == null ? 10 : o.reps, tut: o.tutMs == null ? (o.ms || 80000) : o.tutMs, elapsed: 0, startedAt: 1000, running: true, finished: false, tick: 7 };
  const ctx = vm.createContext({
    pushState, pushMode: o.mode || "long", $: el, Date: Object.assign(function () { return new global.Date(); }, { now: () => 1000 + (o.ms || 80000) }),
    currentUser: o.signedIn === false ? null : { uid: "u1", displayName: "Zab" }, ZT: true, clearInterval() {},
    pushWake: { stop: () => ({ catch() {} }) }, tutTimeVoice: { end() {}, reset() {} },
    holdReward: { reset() {}, state: () => ({ bestMs: o.holdMs || 0 }) },
    postureGuard: { state: () => ({ count: 0 }), reset() {} },
    formatTime: (ms) => { const t = Math.floor(ms / 1000), m = Math.floor(t / 60), s = String(t % 60).padStart(2, "0"); return String(m).padStart(2, "0") + ":" + s; },
    formatTut: (ms) => { const t = Math.max(0, Math.floor((Number(ms) || 0) / 1000)); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); },
    renderPush() {}, paintPushRows() {}, sessionTouch() {}, camFs() {}, exitPushCam() {},
    zabNote: (tk) => (tk && tk.credited > 0 ? " +" + ZC.fmtZab(tk.credited) + " ZAB." : ""),
    zabRing() { log.push("ring"); },
    window: { ZabbadatSession: SS, ZabbadatGetSet: { interruptSpeak: (w) => log.push("say:" + w), SET_DONE_LINE: G.SET_DONE_LINE }, ZabCurrency: ZC },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem() {} },
    localPush: () => [], pushTotalKey: () => "t", pushTutKey: () => "u", pushSetsKey: () => "s",
    savedPushTotal: () => 0, savedPushSets: () => 0, savedPushTut: () => 0,
    displayNameOf: () => "Zab", pushHoldsThisSet: o.holds || 0, pushLoadClock: { ms: () => o.ms || 80000 },
    awardZab: (source) => { log.push("award:" + source); return Promise.resolve({ credited: awards[source] || 0, source }); },
    saveRemotePush: (r) => { records.push(r); return Promise.resolve("id1"); },
    Math, Number, String, JSON, Promise, Object, parseInt, isFinite
  });
  vm.runInContext(src, ctx);
  return { log, store, els, records, ctx, end: (why) => vm.runInContext(why ? `finishPushSet(${JSON.stringify(why)})` : "finishPushSet()", ctx) };
}
const tick = () => new Promise((r) => setTimeout(r, 20));
(async () => {
  const a = page({ mode: "long", reps: 10, ms: 80000, awards: { pushups: 1, tut: 1, hold: 0 } }); a.end(); await tick();
  check("signed-in tut-set, tut credit 1, plus 1 ZAB push-ups: named TUT sentence after zabNote, tutBit last",
    a.els.pushStatus.textContent === "TUT set complete: 10 reps, 01:20. Zab posted it. +1 ZAB. Push TUT press complete, 1 ZAB earned. Time under tension 1:20.",
    a.els.pushStatus.textContent);
  const b = page({ mode: "long", reps: 12, ms: 80000, holds: 1, awards: { pushups: 1.2, tut: 1, hold: 0.5 } }); b.end(); await tick();
  check("signed-in tut-set with extra push-up and hold ZAB: combined other +1.7 ZAB then the named TUT sentence",
    b.els.pushStatus.textContent === "TUT set complete: 12 reps, 01:20. Zab posted it. +1.7 ZAB. Push TUT press complete, 1 ZAB earned. Time under tension 1:20.",
    b.els.pushStatus.textContent);
  const c = page({ mode: "long", reps: 20, ms: 120000, awards: { pushups: 2, tut: 2, hold: 0 } }); c.end(); await tick();
  check("signed-in tut-set, tut credit 2: no '1 ZAB earned'; tut amount stays as +2 ZAB",
    c.els.pushStatus.textContent === "TUT set complete: 20 reps, 02:00. Zab posted it. +2 ZAB. +2 ZAB. Time under tension 2:00.",
    c.els.pushStatus.textContent);
  const d = page({ mode: "long", reps: 10, ms: 80000, signedIn: false, awards: { pushups: 1, tut: 1 } }); d.end(); await tick();
  check("signed-out tut-set: saved on device, no named ZAB sentence",
    d.els.pushStatus.textContent === "TUT set complete: 10 reps, 01:20. Saved on this device. Sign in to post. Time under tension 1:20."
    && !/1 ZAB earned|\+1 ZAB/.test(d.els.pushStatus.textContent) && d.log.every((x) => !/^award:/.test(x) || true),
    d.els.pushStatus.textContent);
  // signed-out returns before awardZab — confirm no awards were called
  check("signed-out does not claim ZAB", d.log.filter((x) => x.startsWith("award:")).length === 0, d.log.join());
  const e = page({ mode: "long", reps: 8, ms: 50000, awards: { pushups: 0.8, tut: 0, hold: 0 } }); e.end("Knees down"); await tick();
  check("failed TUT (not tut-set): Set failed line, posted, no named TUT sentence",
    e.els.pushStatus.textContent === "Set failed: 8 reps, 00:50. Ready for the next set. Zab posted it. Ended: Knees down. +0.8 ZAB. Time under tension 0:50."
    && !/Push TUT press complete/.test(e.els.pushStatus.textContent),
    e.els.pushStatus.textContent);
  const f = page({ mode: "sets", reps: 10, ms: 45000, awards: { pushups: 1, tut: 0, hold: 0 }, tutMs: 0 }); f.end(); await tick();
  check("regular sets mode: posted line + zabNote + tutBit, no TUT completion sentence",
    f.els.pushStatus.textContent === "Zab posted 10 reps in 00:45. +1 ZAB. Time under tension 0:45."
    && !/Push TUT press complete|TUT set complete/.test(f.els.pushStatus.textContent),
    f.els.pushStatus.textContent);
  const g = page({ mode: "long", reps: 10, ms: 80000, awards: { pushups: 1, tut: 0, hold: 0 } }); g.end(); await tick();
  check("tut-set but tut did not credit: only push-up zabNote, no named sentence",
    g.els.pushStatus.textContent === "TUT set complete: 10 reps, 01:20. Zab posted it. +1 ZAB. Time under tension 1:20.",
    g.els.pushStatus.textContent);
  check("mid-set Keep going line and spoken TUT executed line are unchanged",
    /TUT set complete at 1:20 with " \+ pushState\.reps \+ " push-ups\. Keep going: every second and rep still counts\./.test(html)
    && /Push Press TUT set complete, one Zab earned\./.test(fs.readFileSync(path.join(__dirname, "..", "get-set.js"), "utf8")));
  check("payout jobs unchanged: still awardZab pushups, tut, hold",
    /awardZab\("pushups", id\), record\.tutMs > 0 \? awardZab\("tut", id\) : null, record\.holds > 0 \? awardZab\("hold", id\) : null/.test(src));
  const n = R.filter((x) => !x).length; console.log(`\n${R.length - n}/${R.length} passed`); process.exit(n ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
