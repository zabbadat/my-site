// Final plank status ending: 60 s still " +1 ZAB."; 80 s TUT credit becomes " Plank TUT set complete, 1 ZAB earned."
const fs = require("fs"), path = require("path"), vm = require("vm");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const P = require("../plank-session.js"), PD = require("../plank-daily.js");
const R = []; const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || why == null ? "" : " :: " + why}`); R.push(!!ok); };
const m = /function plankEnded\(r\) \{[\s\S]*?\n\}\n/.exec(html);
check("plankEnded found", !!m);
function env(opts) {
  opts = opts || {};
  const store = {}, log = [];
  const el = () => ({ textContent: "", hidden: false });
  const els = { plankStatus: el(), plankClock: el(), plankHudClock: el(), plankMsg: el(), plankStopBtn: el(), plankAgainBtn: el(), player: { value: "" }, xHandle: { value: "" }, plankSetsToday: el(), plankTotalToday: el(), plankBestToday: el(), plankDaysBody: { innerHTML: "" }, plankBest: el(), plankBoardBody: { innerHTML: "" } };
  const ctx = {
    currentUser: opts.signedIn === false ? null : { uid: "u1", displayName: "Zab" },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); log.push("save:" + k); } },
    sessionTouch() {}, camFs() {}, formatTut: (ms) => { const t = Math.max(0, Math.floor((Number(ms) || 0) / 1000)), m = Math.floor(t / 60), sec = String(t % 60).padStart(2, "0"); return m + ":" + sec; },
    displayNameOf: () => "Zab", escapeHtml: (s) => String(s), publicName: (s) => s,
    window: { ZabbadatPlank: P, ZabbadatGetSet: { plankSpeak: (t) => log.push("say:" + t), PLANK_SET_DONE_LINE: "Set complete" }, ZabbadatPlankDaily: PD },
    PD, Date, Math, Number, String, JSON, Promise,
    plankTimeVoice: { end() {} }, plankSaved: false, plankSessionStartedAt: 1, plankZabSpoken: false, plankTutSpoken: false,
    PLANK_BEST_KEY: "zabbadat-plank-best", plankBest: () => 0, renderPlankBest() {},
    speakPlankZabOnce() { if (!this.plankZabSpoken) { this.plankZabSpoken = true; log.push("say-zab"); } },
    speakPlankTutOnce() { log.push("tut-executed"); },
    renderPlankDays() {}, paintPlankRows() {},
    zabNote: (tk) => (tk && tk.credited > 0 ? " +" + tk.credited + " ZAB." : ""),
    zabRing(el) { log.push("ring"); },
    ZT: true,
    awardZab: (source, id) => { log.push("award:" + source + ":" + id); const r = (opts.awards && opts.awards[source]) || { credited: 0 }; return Promise.resolve(r); },
    saveRemotePlank: (rec) => { log.push("board:" + rec.ms); return Promise.resolve("id1"); },
    saveRemotePlankDaily: () => Promise.resolve(),
    localPlanks: () => { try { return JSON.parse(store["zabbadat-plank-local"] || "[]"); } catch (e) { return []; } },
    $: (id) => els[id] || (els[id] = el()),
    log, els, store
  };
  ctx.window = Object.assign(ctx.window, { ZabCurrency: { fmtZab: (n) => String(n) } });
  vm.createContext(ctx);
  vm.runInContext(m[0].replace(/^function plankEnded/, "plankEnded = function") + "\nthis.plankEnded = plankEnded;", ctx);
  return ctx;
}
async function run(ms, reason, opts) {
  const c = env(opts);
  c.plankEnded({ ms, reason });
  await new Promise((r) => setTimeout(r, 20));
  return { status: c.els.plankStatus.textContent, log: c.log, said: c.log.filter((x) => x.startsWith("say")) };
}
(async () => {
  const a = await run(60000, "stopped", { awards: { plank: { credited: 1, source: "plank" } } });
  check("signed-in 60 s stop: Hold ended details kept, ends with +1 ZAB, no TUT sentence",
    a.status === "Hold ended: Stopped. Time 1:00. Time under tension 1:00. Set 1 today. Posted to the Plank House board. +1 ZAB."
    && !/Plank TUT set complete/.test(a.status), a.status);
  const b = await run(80000, "stopped", { awards: { plank: { credited: 1, source: "plank" }, plankTut: { credited: 1, source: "plankTut" } } });
  check("signed-in 80 s TUT: 60 s +1 ZAB then the TUT completion sentence, Hold ended kept",
    b.status === "Hold ended: Stopped. Time 1:20. Time under tension 1:20. Set 1 today. Posted to the Plank House board. +1 ZAB. Plank TUT set complete, 1 ZAB earned.",
    b.status);
  const c = await run(80000, "stopped", { signedIn: false });
  check("signed-out: no board post, no ZAB sentence",
    c.status === "Hold ended: Stopped. Time 1:20. Time under tension 1:20. Set 1 today. Sign in to post to the Plank House board."
    && !/1 ZAB earned|\+1 ZAB/.test(c.status), c.status);
  const d = await run(20000, "sag", { awards: { plank: { credited: 0 } } });
  check("form-fail under 60 s: Hold ended with reason, posted, no ZAB sentence",
    d.status === "Hold ended: Hips sagged. Time 0:20. Time under tension 0:20. Set 1 today. Posted to the Plank House board."
    && !/1 ZAB earned|\+1 ZAB/.test(d.status), d.status);
  const e = await run(80000, "stopped", { awards: { plank: { credited: 1, source: "plank" }, plankTut: { credited: 0 } } });
  check("80 s but TUT credit refused: only the 60 s +1 ZAB, no TUT sentence",
    e.status === "Hold ended: Stopped. Time 1:20. Time under tension 1:20. Set 1 today. Posted to the Plank House board. +1 ZAB.", e.status);
  const f = await run(80000, "stopped", { awards: { plank: { credited: 0 }, plankTut: { credited: 1, source: "plankTut" } } });
  check("TUT credited and 60 s not: only the TUT sentence, no leftover +1 ZAB from TUT",
    f.status === "Hold ended: Stopped. Time 1:20. Time under tension 1:20. Set 1 today. Posted to the Plank House board. Plank TUT set complete, 1 ZAB earned.", f.status);
  check("in-hold lines unchanged", /const PLANK_ZAB_LINE = "One minute plank\. Plus one ZAB\."/.test(html) && /PLANK_TUT_EXECUTED_LINE/.test(html) && /"plank TUT executed"/.test(html));
  const n = R.filter((x) => !x).length; console.log(`\n${R.length - n}/${R.length} passed`); process.exit(n ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
