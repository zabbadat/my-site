// Slow TUT push-up pace: camera-checked phases, tracking-loss pause, unified ZA, page harness.
// Run: node test/push-slow.test.js
const fs = require("fs"), path = require("path");
const Slow = require("../push-slow.js"), P = require("../push-counter.js"), SS = require("../push-session.js");
const ZB = require("../zab-balance.js"), E = require("../zab-earn.js"), S = require("./lib/push-synth.js");
const run = require("./lib/push-flow-harness.js");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const HTML = path.join(__dirname, "..", "index.html");
let pass = 0, fail = 0; const check = (n, ok, why) => { ok ? pass++ : fail++; console.log((ok ? "PASS " : "FAIL ") + n + (ok || !why ? "" : " :: " + why)); };

check("levels: beginner 3x 3-1-3, standard 5x 5-3-5, advanced 8x 5-3-5",
  Slow.LEVELS.beginner.reps === 3 && Slow.LEVELS.beginner.downMs === 3000 && Slow.LEVELS.beginner.holdMs === 1000 && Slow.LEVELS.beginner.upMs === 3000
  && Slow.LEVELS.standard.reps === 5 && Slow.LEVELS.standard.downMs === 5000 && Slow.LEVELS.standard.holdMs === 3000 && Slow.LEVELS.standard.upMs === 5000
  && Slow.LEVELS.advanced.reps === 8);
check("rep range stays 3 to 8", Slow.clampReps(5, "standard") === 5 && Slow.clampReps(2, "standard") === 5 && Slow.clampReps(9, "advanced") === 8);
check("default counter limits stay pinned", P.DEFAULTS.maxRepMs === 6000 && P.DEFAULTS.topWinMs === 7000);
check("slow counter opts raise only the slow-pace timeouts", Slow.counterOpts().maxRepMs === 22000 && Slow.counterOpts().topWinMs === 24000 && P.DEFAULTS.maxRepMs === 6000);

function kps(seen) { return seen ? S.frameFor(0, S.BASE, 0) : []; }
function step(p, t0, t1, rom, seen, dt) {
  let st = p.state();
  for (let t = t0; t <= t1; t += dt || 100) st = p.tick({ t, kps: kps(seen !== false), rom, seen: seen !== false });
  return st;
}

{ // position + one calm breath, then top rest
  const p = Slow.createSlowPace({ level: "standard" }); p.reset(0);
  let st = p.tick({ t: 0, kps: kps(true), rom: 0 });
  check("recognized in position starts the calm breath", st.phase === "breath" && /calm breath/i.test(st.cue));
  st = step(p, 100, 2000, 0);
  check("breath still running before 4 s", st.phase === "breath");
  st = step(p, 2100, 4100, 0);
  check("after one calm breath the guide waits at the top", st.phase === "top" && /Rest and breathe/i.test(st.cue));
}

{ // 5-3-5 requires full time AND camera position
  const p = Slow.createSlowPace({ level: "standard", reps: 5 }); p.reset(0);
  p.tick({ t: 0, kps: kps(true), rom: 0 });
  step(p, 100, 4100, 0);
  let st = p.tick({ t: 4200, kps: kps(true), rom: 0.3 });
  check("lowering starts the inhale cue", st.phase === "down" && /Inhale/i.test(st.cue));
  st = step(p, 4300, 9000, 0.55);
  check("lowering does not end before the full lowering time", st.phase === "down" && st.guide > 0.3, JSON.stringify({ phase: st.phase, downMs: st.downMs }));
  st = step(p, 9100, 9300, 1);
  check("after the full lower at the bottom the hold starts", st.phase === "hold" && /Hold at the bottom/i.test(st.cue), JSON.stringify(st));
  st = step(p, 9400, 12300, 1);
  check("hold needs the full hold time at the bottom", st.phase === "up" && /Exhale/i.test(st.cue), JSON.stringify(st));
  st = step(p, 12400, 17300, 0.55);
  st = step(p, 17400, 17600, 0.1);
  check("a verified press-up counts one slow rep and returns to the top rest", st.phase === "top" && st.reps === 1, JSON.stringify(st));
  check("TUT accrued across down, hold and up, not the top rest", st.tutMs >= 12000 && st.tutMs <= 14500, String(st.tutMs));
  const rest = step(p, 17600, 19600, 0.05);
  check("resting at the top after a counted rep does not enter lowering or add TUT", rest.phase === "top" && rest.tutMs === st.tutMs && rest.reps === 1, JSON.stringify(rest));
}

{ // first rep from provisional shoulder travel, before the counter locks top/bottom
  const p = Slow.createSlowPace({ level: "beginner", reps: 3 }); p.reset(0);
  const topY = 1.2, botY = 1.75;
  function drive(t0, t1, y) {
    let st = p.state();
    for (let t = t0; t <= t1; t += 100) st = p.tick({ t, kps: kps(true), seen: true, counter: { smooth: y } });
    return st;
  }
  p.tick({ t: 0, kps: kps(true), seen: true, counter: { smooth: topY } });
  drive(100, 4100, topY);
  check("provisional ROM stays at the top during the calm breath", p.state().phase === "top" || p.state().phase === "breath");
  let st = p.tick({ t: 4200, kps: kps(true), seen: true, counter: { smooth: topY + 0.14 } });
  check("first lower is seen before calibration locks", st.phase === "down", JSON.stringify(st));
  for (let t = 4300; t <= 7300; t += 100) p.tick({ t, kps: kps(true), seen: true, counter: { smooth: topY + (botY - topY) * ((t - 4200) / 3000) } });
  drive(7400, 8500, botY);
  for (let t = 8600; t <= 11500; t += 100) p.tick({ t, kps: kps(true), seen: true, counter: { smooth: botY - (botY - topY) * ((t - 8600) / 2900) } });
  st = drive(11600, 11800, topY);
  check("the first valid slow rep counts exactly once", st.reps === 1 && (st.phase === "top" || st.repJustCounted), JSON.stringify(st));
  const holdTop = drive(11900, 13400, topY);
  check("after rep 1 the guide waits at the top and does not add TUT", holdTop.phase === "top" && holdTop.reps === 1 && holdTop.tutMs === st.tutMs, JSON.stringify(holdTop));
}

{ // rushed drop and stay at the bottom does not cycle phases or count a rep
  const p = Slow.createSlowPace({ level: "beginner", reps: 3 }); p.reset(0);
  p.tick({ t: 0, kps: kps(true), rom: 0 });
  step(p, 100, 4100, 0);
  p.tick({ t: 4200, kps: kps(true), rom: 0.4 });
  const st = step(p, 4300, 20000, 1);
  check("fast drop that stays at the bottom never counts a slow rep", st.reps === 0 && st.phase !== "top" && st.phase !== "done", JSON.stringify(st));
}

{ // incomplete hold: leave the bottom before the hold time finishes
  const p = Slow.createSlowPace({ level: "beginner", reps: 3 }); p.reset(0);
  p.tick({ t: 0, kps: kps(true), rom: 0 });
  step(p, 100, 4100, 0);
  p.tick({ t: 4200, kps: kps(true), rom: 0.3 });
  step(p, 4300, 7000, 0.55);
  step(p, 7100, 7300, 1);
  const mid = p.state();
  const left = step(p, 7400, 9000, 0.45);
  check("leaving the bottom pauses the hold and does not count a rep", mid.phase === "hold" && left.phase === "hold" && left.reps === 0 && left.holdMs < 1000, JSON.stringify({ mid, left }));
}

{ // tracking loss excludes the whole lost interval
  const p = Slow.createSlowPace({ level: "standard" }); p.reset(0);
  p.tick({ t: 0, kps: kps(true), rom: 0 });
  step(p, 100, 4100, 0);
  p.tick({ t: 4200, kps: kps(true), rom: 0.4 });
  step(p, 4300, 5200, 0.6);
  const before = p.state();
  const lost = step(p, 5300, 8300, 0.6, false);
  check("lost camera pauses and does not award untracked time", lost.paused && lost.tutMs === before.tutMs && lost.downMs === before.downMs && /Paused/i.test(lost.cue), JSON.stringify({ before, lost }));
  const back = p.tick({ t: 8400, kps: kps(true), rom: 0.7 });
  check("tracking resume continues the same phase without catching up the lost seconds", !back.paused && back.phase === "down" && back.downMs < before.downMs + 300, JSON.stringify({ before, back }));
}

{ // optional halfway hold accumulates only in the halfway position
  const p = Slow.createSlowPace({ level: "beginner", reps: 3, halfway: true }); p.reset(0);
  p.tick({ t: 0, kps: kps(true), rom: 0 });
  step(p, 100, 4100, 0);
  for (let i = 0; i < 3; i++) {
    p.tick({ t: p.state() && 0, kps: kps(true), rom: 0.3 });
    // drive one beginner rep: 3s down, 1s hold, 3s up
    const t0 = (p.state().phase === "down" ? 0 : 0);
    void t0;
    const start = 5000 + i * 9000;
    // Use absolute times from a running clock stored on the pace via successive ticks
  }
  // rebuild with a continuous clock
  const q = Slow.createSlowPace({ level: "beginner", reps: 3, halfway: true }); q.reset(0);
  q.tick({ t: 0, kps: kps(true), rom: 0 });
  step(q, 100, 4100, 0);
  let t = 4200;
  for (let i = 0; i < 3; i++) {
    q.tick({ t, kps: kps(true), rom: 0.3 });
    step(q, t + 100, t + 2800, 0.55);
    step(q, t + 2900, t + 3100, 1);
    step(q, t + 3200, t + 4300, 1);
    step(q, t + 4400, t + 7400, 0.55);
    step(q, t + 7500, t + 7700, 0.1);
    t += 8000;
  }
  const st = q.state();
  check("after the last beginner rep the optional halfway hold starts", st.phase === "halfway" && /90 degrees/i.test(st.cue), JSON.stringify(st));
  const away = step(q, t, t + 1500, 0.1);
  check("halfway time does not accumulate away from the halfway position", away.halfMs === 0 && away.phase === "halfway", JSON.stringify(away));
  const held = step(q, t + 1600, t + 2600, 0.5);
  check("halfway hold counts as time under tension only while halfway", held.halfMs >= 800 && held.tutMs > away.tutMs, JSON.stringify(held));
}

{ // unified ZA: same rates, same sources, same daily caps
  const preview = Slow.zaPreview(5, 65000, { pushups: (n) => ZB.zabFor("pushups", n), tut: (ms) => ZB.zabFor("tut", ZB.qtyFrom("tut", ms)), round: (x) => Math.round(x * 10) / 10 });
  check("5 slow reps + 65 s TUT = 0.5 + 1 ZA from existing rates", preview.pushups === 0.5 && preview.tut === 1 && preview.credited === 1.5, JSON.stringify(preview));
  check("no new ZA source or daily cap", !E.KINDS.slow && E.DAY_CAP.tut === 30 && E.DAY_CAP.pushups === 50 && E.DAY_CAP.hold === 10);
  const m = E.measure("tut", { uid: "u1", reps: 5, ms: 80000, tutMs: 65000 }, "u1", Date.now());
  check("server TUT measure uses the existing 60 s = 1 ZA rule", m.qty === 65 && m.amount === 1);
  const r = E.measure("pushups", { uid: "u1", reps: 5, ms: 80000, tutMs: 65000 }, "u1", Date.now());
  check("server push-up measure stays 1 rep = 0.1 ZA", r.qty === 5 && r.amount === 0.5);
  check("slow TUT ranking still uses the existing 1:20 and 10-rep completed-set rule", SS.TUT_DONE.minMs === 80000 && SS.TUT_DONE.minReps === 10 && !SS.isTutSetDoc({ tutMs: 65000, ms: 80000, reps: 5 }) && SS.isTutSetDoc({ tutMs: 90000, ms: 90000, reps: 10 }));
}

{ // slow 13 s reps count only with the slow counter opts; default still rejects a 10 s rep
  S.reseed(5);
  const slowSegs = [...S.hold(1200), ...S.reps(3, 13000), ...S.hold(500)];
  const slow = S.run(P.createCounter, slowSegs, {}, Slow.counterOpts());
  check("slow pace counter counts 13 s reps", slow.reps === 3, String(slow.reps));
  S.reseed(5);
  const def = S.run(P.createCounter, [...S.hold(1200), ...S.reps(2, 1500), ...S.full(10000), ...S.reps(1, 1500), ...S.hold(500)]);
  check("default counter still rejects a 10 s rep", def.reps === 3, String(def.reps));
}

check("page: OG Push-Ups stays the default standard path and SloTUT is its own button",
  html.includes('id="modeSetsBtn" aria-pressed="false">OG Push-Ups</button>') && html.includes('id="paceSlowBtn" aria-pressed="false">SloTUT</button>')
  && !/id="paceStandardBtn"/.test(html) && !/>Standard pace</.test(html)
  && html.includes('id="modeLongBtn" aria-pressed="true">Plank Push Press TUT Set</button>'));
check("page: Slow TUT is offered in the default TUT set and OG push-ups, not the challenge",
  /function pushPaceIsSlow\(\) \{ return pushPace === "slow" && pushMode !== "challenge"/.test(html)
  && /id="pushPaceToggle"/.test(html) && /Slow TUT is another time-under-tension push-up pace/.test(html));
check("page: honey-gold guide, breath cues, side-camera setup, scientific TUT blurb, no history or country framing",
  /#slowPaceBar \{[^}]*background: #D4A017/.test(html) && /Inhale while lowering/.test(fs.readFileSync(path.join(__dirname, "..", "push-slow.js"), "utf8"))
  && /phone to the side/.test(html)
  && /id="tutScience">Time under tension is how long a muscle stays loaded\./.test(html)
  && /id="slowTutScience">Time under tension is how long a muscle stays loaded\./.test(html)
  && !/Soviet|Russia|USSR|FitBeacon|JUAV7bryQM0/i.test(html + fs.readFileSync(path.join(__dirname, "..", "push-slow.js"), "utf8")));
check("page: PFP cover still runs on every push-up pose frame",
  /ZabPfp\.frame\(vid, pose \? pose\.keypoints : \[\], tFrame\)/.test(html) && html.indexOf("ZabPfp.frame") < html.indexOf("pushCounter.update"));
check("page: OG sets save tutMs 0 for both paces; long sets save elapsed TUT; tut award stays once",
  /record\.tutMs = pushMode === "long" && window\.ZabbadatSession \? Math\.round\(window\.ZabbadatSession\.tutToAdd\(pushMode, ms, doneTut\)\) : 0;/.test(html)
  && /awardZab\("pushups", id\), record\.tutMs > 0 \? awardZab\("tut", id\)/.test(html)
  && (html.match(/awardZab\("tut", id\)/g) || []).length === 1
  && /Estimated ZAB/.test(html));
check("page: knees stance is gone, Regular level name, challenge hides the pace toggle, fullscreen keeps the guide",
  !/slowStanceKneesBtn|allowKnees|stance === "knees"/.test(html + fs.readFileSync(path.join(__dirname, "..", "push-slow.js"), "utf8"))
  && /Regular · 5 reps/.test(html) && /#pushPaceToggle\[hidden\]/.test(html)
  && /#camWrap\.cam-fs #slowPaceGuide/.test(html) && /pushTargetBeforeSlow/.test(html)
  && /CAM_NOTE_FRONT/.test(html) && /Whole body in frame, from the side/.test(html)
  && /ZAB " \+ zabRound\(tk\.credited\) \+ "\."/.test(html) && /track\.clientHeight/.test(html));
check("same mode, same ZA: OG slow preview uses reps only; long slow uses elapsed TUT like standard long",
  Slow.zaPreview(5, 0).credited === 0.5 && SS.tutToAdd("sets", 90000, 40000) === 40000 && SS.tutToAdd("long", 90000, 40000) === 90000);
check("page: slow paint does not overwrite Target reps, and counted-rep notes are not replaced by pace cues",
  !/if \(slow && \$\("pushTarget"\) && !pushState\.running\) \$\("pushTarget"\)\.value/.test(html)
  && /Counted " \+ pushState\.reps/.test(html)
  && /slowLive \? pushState\.tut/.test(html));
check("page: brand is Zabbadat only in the new user-facing files", !/Pona/i.test(html + fs.readFileSync(path.join(__dirname, "..", "push-slow.js"), "utf8")));
check("locked homepage hero h1 is unchanged", html.includes('<h1><span class="za-gold">Za</span>bbadat — health equity, gamified wellness, where real unaffiliated AI movement resides to go live &amp; grow your hive.</h1>'));

function slowScript(kind) {
  // Start flow is about 9.6 s. Then 4 s breath, then reps.
  return (t) => {
    if (t < 10000) return { d: 0 };
    const u = t - 10000;
    if (u < 4500) return { d: 0 };
    const cycle = 9000, rest = 1500;
    const local = (u - 4500) % (cycle + rest);
    if (kind === "good") {
      if (local < 3000) return { d: local / 3000 };
      if (local < 4000) return { d: 1 };
      if (local < 7000) return { d: 1 - (local - 4000) / 3000 };
      return { d: 0 };
    }
    if (kind === "rush") {
      if (local < 400) return { d: local / 400 };
      if (local < 2000) return { d: 1 };
      if (local < 2400) return { d: 1 - (local - 2000) / 400 };
      return { d: 0 };
    }
    if (kind === "dropStay") return { d: u < 4700 ? Math.min(1, (u - 4500) / 200) : 1 };
    if (kind === "lost") {
      if (u > 8000 && u < 12000) return { d: 0, gone: true };
      if (local < 3000) return { d: local / 3000 };
      if (local < 4000) return { d: 1 };
      if (local < 7000) return { d: 1 - (local - 4000) / 3000 };
      return { d: 0 };
    }
    return { d: 0 };
  };
}

(async () => {
  const good = await run(HTML, { mode: "sets", pace: "slow", slowLevel: "beginner", script: slowScript("good"), ms: 10000 + 4500 + 3 * 10500 + 2000 });
  check("harness: a full beginner slow set counts exactly 3 verified reps, including the first", good.reps === 3 && good.finished && good.tut > 15000, JSON.stringify({ reps: good.reps, tut: good.tut, finished: good.finished, slow: good.slow }));

  const shallow = await run(HTML, { mode: "sets", pace: "slow", slowLevel: "beginner", ms: 28000, script: (t) => {
    if (t < 14500) return { d: 0 };
    const u = t - 14500;
    if (u < 3000) return { d: 0.45 * u / 3000 };
    if (u < 4000) return { d: 0.45 };
    if (u < 7000) return { d: 0.45 * (1 - (u - 4000) / 3000) };
    return { d: 0 };
  }});
  check("harness: a first slow rep to 45% depth does not count", shallow.reps === 0, JSON.stringify({ reps: shallow.reps, slow: shallow.slow }));

  const noHold = await run(HTML, { mode: "sets", pace: "slow", slowLevel: "beginner", ms: 28000, script: (t) => {
    if (t < 14500) return { d: 0 };
    const u = t - 14500;
    if (u < 3000) return { d: u / 3000 };
    if (u < 6000) return { d: 1 - (u - 3000) / 3000 };
    return { d: 0 };
  }});
  check("harness: a first full descent with no separate bottom hold does not count", noHold.reps === 0, JSON.stringify({ reps: noHold.reps, slow: noHold.slow }));

  const rushUp = await run(HTML, { mode: "sets", pace: "slow", slowLevel: "beginner", ms: 42000, script: (t) => {
    if (t < 14500) return { d: 0 };
    const u = t - 14500;
    if (u < 3000) return { d: u / 3000 };
    if (u < 4000) return { d: 1 };
    if (u < 7000) return { d: 1 - (u - 4000) / 3000 };
    if (u < 8500) return { d: 0 };
    const v = u - 8500;
    if (v < 3000) return { d: v / 3000 };
    if (v < 4000) return { d: 1 };
    if (v < 4300) return { d: 1 - (v - 4000) / 300 };
    return { d: 0 };
  }});
  check("harness: a rushed press-up after a valid first rep does not count as rep 2", rushUp.reps === 1, JSON.stringify({ reps: rushUp.reps, slow: rushUp.slow, tut: rushUp.tut }));

  const abortDown = await run(HTML, { mode: "sets", pace: "slow", slowLevel: "beginner", ms: 34000, script: (t) => {
    if (t < 14500) return { d: 0 };
    const u = t - 14500;
    if (u < 3000) return { d: u / 3000 };
    if (u < 4000) return { d: 1 };
    if (u < 7000) return { d: 1 - (u - 4000) / 3000 };
    if (u < 8500) return { d: 0 };
    const v = u - 8500;
    if (v < 1500) return { d: 0.5 * v / 1500 };
    if (v < 2500) return { d: 0.5 * (1 - (v - 1500) / 1000) };
    return { d: 0 };
  }});
  check("harness: returning to the top mid-descent resets the lower and does not keep adding TUT", abortDown.reps === 1 && abortDown.slow && abortDown.slow.phase === "top" && abortDown.tut < 12000, JSON.stringify({ reps: abortDown.reps, tut: abortDown.tut, slow: abortDown.slow }));

  const rest40 = await run(HTML, { mode: "sets", pace: "slow", slowLevel: "beginner", ms: 21500 + 40000, script: (t) => {
    if (t < 14500) return { d: 0 };
    const u = t - 14500;
    if (u < 3000) return { d: u / 3000 };
    if (u < 4000) return { d: 1 };
    if (u < 7000) return { d: 1 - (u - 4000) / 3000 };
    return { d: 0 };
  }});
  check("harness: a 35-40 s top rest does not end a Slow OG set", rest40.finished !== true && rest40.reps === 1, JSON.stringify({ reps: rest40.reps, finished: rest40.finished, log: rest40.log }));

  const two = await run(HTML, { mode: "sets", pace: "slow", slowLevel: "beginner", script: slowScript("good"), ms: 10000 + 4500 + 2 * 10500 + 800 });
  check("harness: two valid beginner reps count exactly 2, not 1", two.reps === 2 && !two.finished, JSON.stringify({ reps: two.reps, finished: two.finished, slow: two.slow }));

  const longGood = await run(HTML, { mode: "long", pace: "slow", slowLevel: "beginner", script: slowScript("good"), ms: 10000 + 4500 + 3 * 10500 + 2000 });
  check("harness: Slow TUT also runs in the default Plank Push Press mode and counts exactly 3", longGood.reps === 3 && longGood.tut > 8000, JSON.stringify({ reps: longGood.reps, tut: longGood.tut, slow: longGood.slow }));

  const rush = await run(HTML, { mode: "sets", pace: "slow", slowLevel: "beginner", script: slowScript("rush"), ms: 28000 });
  check("harness: rushed reps do not count as slow TUT reps", rush.reps === 0, JSON.stringify({ reps: rush.reps, slow: rush.slow }));

  const stay = await run(HTML, { mode: "sets", pace: "slow", slowLevel: "beginner", script: slowScript("dropStay"), ms: 28000 });
  check("harness: dropping fast and staying at the bottom counts 0 slow reps", stay.reps === 0, JSON.stringify({ reps: stay.reps, slow: stay.slow }));

  const lost = await run(HTML, {
    mode: "sets", pace: "slow", slowLevel: "beginner", ms: 30000,
    frames: (t) => {
      const w = slowScript("lost")(t);
      return w.gone ? [] : S.frameFor(w.d, S.BASE, t);
    }
  });
  check("harness: several seconds of lost tracking do not add untracked TUT or finish the set early", lost.running !== false && lost.finished !== true && lost.tut < 20000, JSON.stringify({ reps: lost.reps, tut: lost.tut, finished: lost.finished, running: lost.running, slow: lost.slow, log: lost.log }));
  check("harness: lost tracking pauses the slow set", !!(lost.slow && (lost.slow.paused || lost.tut < 18000)), JSON.stringify(lost.slow));

  const lostLong = await run(HTML, {
    mode: "sets", pace: "slow", slowLevel: "beginner", ms: 42000,
    frames: (t) => {
      if (t > 22000 && t < 34000) return [];
      const w = slowScript("good")(t);
      return S.frameFor(w.d, S.BASE, t);
    }
  });
  check("harness: 12 s out of view ends a Slow TUT Sets set under the 10 s rule", lostLong.finished === true && /frame|Out of frame|discard|finish/.test(JSON.stringify(lostLong.log) + lostLong.status), JSON.stringify({ reps: lostLong.reps, finished: lostLong.finished, log: lostLong.log, status: lostLong.status }));

  const stuck = await run(HTML, {
    mode: "sets", pace: "slow", slowLevel: "beginner", ms: 10000 + 4500 + 10500 + 9000,
    script: (t) => {
      if (t < 14500) return { d: 0 };
      const u = t - 14500;
      if (u < 10500) return slowScript("good")(t);
      return { d: 1 };
    }
  });
  check("harness: staying stuck at the bottom after a slow rep ends the set instead of running forever", stuck.finished === true && stuck.reps >= 1, JSON.stringify({ reps: stuck.reps, finished: stuck.finished, log: stuck.log, slow: stuck.slow }));

  const half = await run(HTML, {
    mode: "sets", pace: "slow", slowLevel: "beginner", slowHalfway: true, ms: 10000 + 4500 + 3 * 10500 + 20000,
    script: (t) => {
      const endReps = 10000 + 4500 + 3 * 10500;
      if (t < endReps) return slowScript("good")(t);
      return { d: 0.5 };
    }
  });
  check("harness: optional halfway hold up to 20 s does not auto-end the set", half.finished !== true || (half.slow && half.slow.halfMs >= 15000), JSON.stringify({ reps: half.reps, finished: half.finished, slow: half.slow, log: half.log }));

  const standard = await run(HTML, { mode: "sets", script: (t) => ({ d: t < 10000 ? 0 : ((t - 10000) % 2000) < 800 ? ((t - 10000) % 2000) / 800 : ((t - 10000) % 2000) < 1100 ? 1 : ((t - 10000) % 2000) < 1900 ? 1 - (((t - 10000) % 2000) - 1100) / 800 : 0 }), ms: 22000 });
  check("harness: standard pace still counts ordinary reps", standard.reps >= 4, JSON.stringify({ reps: standard.reps }));

  function linearTempo(levelId) {
    const L = Slow.levelOf(levelId);
    return (t) => {
      if (t < 14500) return { d: 0 };
      const u = t - 14500;
      const cycle = L.downMs + L.holdMs + L.upMs, rest = 1500;
      const local = u % (cycle + rest);
      if (local < L.downMs) return { d: local / L.downMs };
      if (local < L.downMs + L.holdMs) return { d: 1 };
      if (local < cycle) return { d: 1 - (local - L.downMs - L.holdMs) / L.upMs };
      return { d: 0 };
    };
  }
  function cueDriver() {
    let depth = 0, topSince = null, lowering = false;
    return (t, st) => {
      const shown = st && (st.paceNote || st.cue) || "";
      if (!st || st.paused || st.phase === "wait" || st.phase === "breath" || st.phase === "done") { depth = 0; topSince = null; lowering = false; return depth; }
      if (!lowering && /Rest and breathe/i.test(shown)) {
        depth = 0;
        if (topSince == null) topSince = t;
        if (t - topSince > 1200) { lowering = true; depth = Math.min(0.35, (t - topSince - 1200) / 800); }
        return depth;
      }
      if (lowering && st.phase === "top") {
        depth = Math.min(0.40, depth + 0.02);
        return depth;
      }
      topSince = null;
      if (st.phase === "hold") { depth = 1; return depth; }
      if (st.phase === "down") { depth = Math.max(depth, Math.max(0, Math.min(1, Number(st.guide) || 0))); return depth; }
      if (st.phase === "up") {
        depth = Math.max(0, Math.min(1, Number(st.guide) || 0));
        if (depth <= 0.02) { depth = 0; lowering = false; }
        return depth;
      }
      if (/Rest and breathe/i.test(shown)) { depth = 0; lowering = false; return 0; }
      return depth;
    };
  }
  for (const level of ["beginner", "standard", "advanced"]) {
    const L = Slow.levelOf(level);
    const repsWanted = L.reps;
    const span = repsWanted * (L.downMs + L.holdMs + L.upMs + 1500) + 2500;
    for (const mode of ["sets", "long"]) {
      const linear = await run(HTML, { mode, pace: "slow", slowLevel: level, script: linearTempo(level), ms: 14500 + span });
      check("harness: " + mode + " " + level + " linear original tempo counts " + repsWanted + " full reps to the top", linear.reps === repsWanted, JSON.stringify({ reps: linear.reps, slow: linear.slow }));
      const cued = await run(HTML, { mode, pace: "slow", slowLevel: level, drive: cueDriver(), ms: 14500 + span + 8000 });
      check("harness: " + mode + " " + level + " following the live cues counts " + repsWanted + " full reps to the top", cued.reps === repsWanted, JSON.stringify({ reps: cued.reps, slow: cued.slow }));
    }
  }

  function shallowRepeat(t) {
    if (t < 14500) return { d: 0 };
    const local = (t - 14500) % 8500;
    if (local < 3000) return { d: 0.45 * local / 3000 };
    if (local < 4000) return { d: 0.45 };
    if (local < 7000) return { d: 0.45 * (1 - (local - 4000) / 3000) };
    return { d: 0 };
  }
  function noHoldRepeat(t) {
    if (t < 14500) return { d: 0 };
    const local = (t - 14500) % 7500;
    if (local < 3000) return { d: local / 3000 };
    if (local < 6000) return { d: 1 - (local - 3000) / 3000 };
    return { d: 0 };
  }
  for (const mode of ["sets", "long"]) {
    const sh = await run(HTML, { mode, pace: "slow", slowLevel: "beginner", script: shallowRepeat, ms: 42000 });
    check("harness: " + mode + " repeated 45% shallow reps count 0", sh.reps === 0, JSON.stringify({ reps: sh.reps, slow: sh.slow }));
    const nh = await run(HTML, { mode, pace: "slow", slowLevel: "beginner", script: noHoldRepeat, ms: 42000 });
    check("harness: " + mode + " repeated no-hold reps count 0", nh.reps === 0, JSON.stringify({ reps: nh.reps, slow: nh.slow }));
    const mixed = await run(HTML, { mode, pace: "slow", slowLevel: "beginner", ms: 42000, script: (t) => {
      if (t < 14500) return { d: 0 };
      const u = t - 14500;
      if (u < 7000) return shallowRepeat(t);
      if (u < 8500) return { d: 0 };
      const v = u - 8500;
      if (v < 3000) return { d: v / 3000 };
      if (v < 4000) return { d: 1 };
      if (v < 7000) return { d: 1 - (v - 4000) / 3000 };
      return { d: 0 };
    }});
    check("harness: " + mode + " a shallow rep followed by a valid rep counts only the valid rep", mixed.reps === 1, JSON.stringify({ reps: mixed.reps, slow: mixed.slow }));
  }

  const rest45 = await run(HTML, { mode: "sets", pace: "slow", slowLevel: "beginner", ms: 14500 + 7000 + 45000, script: (t) => {
    if (t < 14500) return { d: 0 };
    const u = t - 14500;
    if (u < 3000) return { d: u / 3000 };
    if (u < 4000) return { d: 1 };
    if (u < 7000) return { d: 1 - (u - 4000) / 3000 };
    return { d: 0 };
  }});
  check("harness: a 45 s top rest after one Beginner rep adds no extra TUT", rest45.reps === 1 && rest45.tut < 9000 && rest45.slow && rest45.slow.phase === "top", JSON.stringify({ reps: rest45.reps, tut: rest45.tut, slow: rest45.slow, finished: rest45.finished }));
  const rest45Long = await run(HTML, { mode: "long", pace: "slow", slowLevel: "beginner", ms: 14500 + 7000 + 45000, script: (t) => {
    if (t < 14500) return { d: 0 };
    const u = t - 14500;
    if (u < 3000) return { d: u / 3000 };
    if (u < 4000) return { d: 1 };
    if (u < 7000) return { d: 1 - (u - 4000) / 3000 };
    return { d: 0 };
  }});
  check("harness: long a 45 s top rest after one Beginner rep adds no extra TUT", rest45Long.reps === 1 && rest45Long.slow && rest45Long.slow.tutMs < 9000 && rest45Long.slow.phase === "top", JSON.stringify({ reps: rest45Long.reps, tut: rest45Long.tut, slow: rest45Long.slow }));

  const dip = await run(HTML, { mode: "sets", pace: "slow", slowLevel: "beginner", ms: 28000, script: (t) => {
    if (t < 14500) return { d: 0 };
    const u = t - 14500;
    if (u < 800) return { d: 0.25 * u / 800 };
    if (u < 1600) return { d: 0.25 * (1 - (u - 800) / 800) };
    if (u < 4000) return { d: 0 };
    const v = u - 4000;
    if (v < 3000) return { d: v / 3000 };
    if (v < 4000) return { d: 1 };
    if (v < 7000) return { d: 1 - (v - 4000) / 3000 };
    return { d: 0 };
  }});
  check("harness: a shallow dip that returns to the top restores rest and a later valid rep still counts", dip.reps === 1 && dip.slow && (dip.slow.phase === "top" || dip.slow.done), JSON.stringify({ reps: dip.reps, tut: dip.tut, slow: dip.slow }));
  const dipLong = await run(HTML, { mode: "long", pace: "slow", slowLevel: "beginner", ms: 28000, script: (t) => {
    if (t < 14500) return { d: 0 };
    const u = t - 14500;
    if (u < 800) return { d: 0.25 * u / 800 };
    if (u < 1600) return { d: 0.25 * (1 - (u - 800) / 800) };
    if (u < 4000) return { d: 0 };
    const v = u - 4000;
    if (v < 3000) return { d: v / 3000 };
    if (v < 4000) return { d: 1 };
    if (v < 7000) return { d: 1 - (v - 4000) / 3000 };
    return { d: 0 };
  }});
  check("harness: long a shallow dip that returns to the top restores rest and a later valid rep still counts", dipLong.reps === 1, JSON.stringify({ reps: dipLong.reps, slow: dipLong.slow }));

  const halfUp = await run(HTML, { mode: "long", pace: "slow", slowLevel: "beginner", ms: 28000, script: (t) => {
    if (t < 14500) return { d: 0 };
    const u = t - 14500;
    if (u < 3000) return { d: u / 3000 };
    if (u < 4000) return { d: 1 };
    if (u < 7000) return { d: Math.max(0.25, 1 - (u - 4000) / 3000) };
    return { d: 0.25 };
  }});
  check("harness: a press-up that stops at 75% of the way up does not count", halfUp.reps === 0, JSON.stringify({ reps: halfUp.reps, slow: halfUp.slow }));
  const halfUpSets = await run(HTML, { mode: "sets", pace: "slow", slowLevel: "beginner", ms: 28000, script: (t) => {
    if (t < 14500) return { d: 0 };
    const u = t - 14500;
    if (u < 3000) return { d: u / 3000 };
    if (u < 4000) return { d: 1 };
    if (u < 7000) return { d: Math.max(0.25, 1 - (u - 4000) / 3000) };
    return { d: 0.25 };
  }});
  check("harness: sets a press-up that stops at 75% of the way up does not count", halfUpSets.reps === 0, JSON.stringify({ reps: halfUpSets.reps, slow: halfUpSets.slow }));

  const lostHold = await run(HTML, {
    mode: "sets", pace: "slow", slowLevel: "beginner", ms: 36000,
    frames: (t) => {
      if (t > 17500 && t < 19000) return [];
      const w = linearTempo("beginner")(t);
      return S.frameFor(w.d, S.BASE, t);
    }
  });
  check("harness: brief tracking loss during a Beginner hold still allows later valid reps", lostHold.reps >= 1 && lostHold.finished !== true, JSON.stringify({ reps: lostHold.reps, tut: lostHold.tut, slow: lostHold.slow, finished: lostHold.finished }));
  const lostHoldLong = await run(HTML, {
    mode: "long", pace: "slow", slowLevel: "beginner", ms: 36000,
    frames: (t) => {
      if (t > 17500 && t < 19000) return [];
      const w = linearTempo("beginner")(t);
      return S.frameFor(w.d, S.BASE, t);
    }
  });
  check("harness: long brief tracking loss during a Beginner hold still allows later valid reps", lostHoldLong.reps >= 1, JSON.stringify({ reps: lostHoldLong.reps, tut: lostHoldLong.tut, slow: lostHoldLong.slow }));

  { // browser-like irregular frame timing still counts a Beginner 3-1-3
    const p = Slow.createSlowPace({ level: "beginner", reps: 3 }); p.reset(0);
    const steps = [17, 33, 41, 24, 50, 16, 33];
    let t = 0, i = 0, rom = 0;
    p.tick({ t: 0, kps: kps(true), rom: 0 });
    while (t < 4100) { t += steps[i++ % steps.length]; p.tick({ t, kps: kps(true), rom: 0 }); }
    const drivePhase = (dur, from, to) => {
      const t0 = t, t1 = t + dur;
      while (t < t1) { t += steps[i++ % steps.length]; const u = Math.min(1, (t - t0) / dur); rom = from + (to - from) * u; p.tick({ t, kps: kps(true), rom }); }
    };
    for (let r = 0; r < 3; r++) {
      drivePhase(3000, 0, 1);
      drivePhase(1000, 1, 1);
      drivePhase(3000, 1, 0);
      drivePhase(1200, 0, 0);
    }
    check("irregular browser-like frames still count 3 Beginner reps", p.state().reps === 3, JSON.stringify(p.state()));
  }

  {
    const p = Slow.createSlowPace({ level: "beginner", reps: 3 }); p.reset(0);
    p.tick({ t: 0, kps: kps(true), rom: 0 });
    step(p, 100, 4100, 0);
    p.tick({ t: 4200, kps: kps(true), rom: 0.3 });
    step(p, 4300, 7000, 0.55);
    step(p, 7100, 7300, 1);
    step(p, 7400, 8500, 1);
    step(p, 8600, 11400, 0.4);
    step(p, 11500, 11700, 0.1);
    const after = p.state();
    const rest = step(p, 11800, 14000, 0.101);
    check("resting at ROM 0.101 after a counted rep stays at the top and adds no TUT", after.reps === 1 && rest.phase === "top" && rest.tutMs === after.tutMs, JSON.stringify({ after, rest }));
  }

  function synthTempo(levelId, depthScale) {
    const L = Slow.levelOf(levelId);
    return (t) => {
      if (t < 4500) return 0;
      const u = t - 4500, cycle = L.downMs + L.holdMs + L.upMs, rest = 1500;
      const local = u % (cycle + rest);
      let d = 0;
      if (local < L.downMs) d = local / L.downMs;
      else if (local < L.downMs + L.holdMs) d = 1;
      else if (local < cycle) d = 1 - (local - L.downMs - L.holdMs) / L.upMs;
      return depthScale == null ? d : d * depthScale;
    };
  }
  function runSynth(levelId, opts) {
    const L = Slow.levelOf(levelId);
    const reps = opts.reps == null ? L.reps : opts.reps;
    if (opts.seed != null) S.reseed(opts.seed);
    const cfg = Object.assign({}, S.BASE, opts.noise != null ? { noise: opts.noise } : {});
    const ctr = P.createCounter(Slow.counterOpts());
    const pace = Slow.createSlowPace({ level: levelId, reps });
    pace.reset(0);
    const depthAt = opts.depthAt || synthTempo(levelId, opts.depthScale);
    const frames = opts.frames || [opts.dt || 33];
    const end = opts.ms || (4500 + reps * (L.downMs + L.holdMs + L.upMs + 1500) + 2500);
    let last = pace.state(), i = 0, t = 0;
    while (t <= end) {
      const d = depthAt(t);
      const gone = opts.lost && t >= opts.lost[0] && t < opts.lost[1];
      const k = gone ? [] : S.frameFor(d, cfg, t);
      ctr.update(k, t, 640);
      const stC = ctr.state();
      const rom = stC && stC.top != null && stC.bottom != null && stC.smooth != null && stC.bottom !== stC.top ? (stC.smooth - stC.top) / (stC.bottom - stC.top) : null;
      last = pace.tick({ t, kps: k, seen: Slow.bodySeen(k), rom, counter: stC });
      t += frames[i++ % frames.length];
    }
    return last;
  }
  for (const dt of [33, 83, 120, 135, 150]) {
    for (const level of ["beginner", "standard", "advanced"]) {
      const L = Slow.levelOf(level);
      const st = runSynth(level, { dt, reps: L.reps });
      check("synth: " + dt + " ms " + level + " original tempo counts " + L.reps, st.reps === L.reps && st.done, JSON.stringify({ reps: st.reps, phase: st.phase, cue: st.cue }));
    }
  }
  {
    const st = runSynth("beginner", { frames: [33, 83, 120, 50, 150, 70], reps: 3 });
    check("synth: irregular frames still count 3 Beginner reps", st.reps === 3, JSON.stringify({ reps: st.reps, phase: st.phase }));
  }
  for (const dt of [33, 120, 135, 150]) {
    for (const level of ["beginner", "standard", "advanced"]) {
      const st = runSynth(level, { dt, noise: 0, seed: 1, reps: 3 });
      check("synth: " + dt + " ms noise 0 " + level + " counts 3", st.reps === 3, JSON.stringify({ reps: st.reps, phase: st.phase }));
    }
  }
  for (const seed of [11, 1, 2, 3]) {
    check("synth: QA beginner 135 ms noise 0.002 seed " + seed + " counts 3", runSynth("beginner", { dt: 135, noise: 0.002, seed, reps: 3 }).reps === 3);
    check("synth: QA beginner 135 ms noise 0.003 seed " + seed + " counts 3", runSynth("beginner", { dt: 135, noise: 0.003, seed, reps: 3 }).reps === 3);
    check("synth: QA regular 33 ms noise 0.002 seed " + seed + " counts 3", runSynth("standard", { dt: 33, noise: 0.002, seed, reps: 3 }).reps === 3);
    check("synth: QA beginner 33 ms noise 0.006 seed " + seed + " counts 3", runSynth("beginner", { dt: 33, noise: 0.006, seed, reps: 3 }).reps === 3);
    check("synth: QA regular 33 ms noise 0.006 seed " + seed + " counts 3", runSynth("standard", { dt: 33, noise: 0.006, seed, reps: 3 }).reps === 3);
  }
  {
    const st = runSynth("beginner", { dt: 33, reps: 2, lost: [8000, 11500], ms: 36000 });
    check("synth: brief tracking loss still allows 2 Beginner reps", st.reps >= 2, JSON.stringify({ reps: st.reps, phase: st.phase }));
  }
  {
    const shallow = (t) => { if (t < 4500) return 0; const local = (t - 4500) % 8500; if (local < 3000) return 0.45 * local / 3000; if (local < 4000) return 0.45; if (local < 7000) return 0.45 * (1 - (local - 4000) / 3000); return 0; };
    const noHold = (t) => { if (t < 4500) return 0; const local = (t - 4500) % 7500; if (local < 3000) return local / 3000; if (local < 6000) return 1 - (local - 3000) / 3000; return 0; };
    const rush = (t) => { if (t < 4500) return 0; const local = (t - 4500) % 4000; if (local < 400) return local / 400; if (local < 2000) return 1; if (local < 2400) return 1 - (local - 2000) / 400; return 0; };
    const halfUp = (t) => { if (t < 4500) return 0; const u = t - 4500; if (u < 3000) return u / 3000; if (u < 4000) return 1; if (u < 7000) return Math.max(0.25, 1 - (u - 4000) / 3000); return 0.25; };
    for (const dt of [33, 150]) {
      check("synth: " + dt + " ms repeated shallow reps count 0", runSynth("beginner", { dt, depthAt: shallow, ms: 28000 }).reps === 0);
      check("synth: " + dt + " ms repeated no-hold reps count 0", runSynth("beginner", { dt, depthAt: noHold, ms: 28000 }).reps === 0);
      check("synth: " + dt + " ms rushed reps count 0", runSynth("beginner", { dt, depthAt: rush, ms: 24000 }).reps === 0);
      check("synth: " + dt + " ms incomplete press-up counts 0", runSynth("beginner", { dt, depthAt: halfUp, ms: 22000 }).reps === 0);
    }
    check("synth: noise seed 3 no-hold reps count 0", runSynth("beginner", { dt: 33, noise: 0.002, seed: 3, depthAt: noHold, ms: 28000 }).reps === 0);
    check("synth: noise seed 11 shallow reps count 0 and return to the top cue", (() => { const st = runSynth("beginner", { dt: 33, noise: 0.002, seed: 11, depthAt: shallow, ms: 22000 }); return st.reps === 0 && /Rest and breathe/i.test(st.cue); })());
    check("synth: 70% depth stays below the full-depth hold gate", runSynth("beginner", { dt: 33, depthScale: 0.70, reps: 3 }).reps === 0);
    check("synth: 45% depth counts 0", runSynth("beginner", { dt: 33, depthScale: 0.45, reps: 3 }).reps === 0);
    check("synth: 85% depth counts 3 Beginner reps", runSynth("beginner", { dt: 33, depthScale: 0.85, reps: 3 }).reps === 3);
    check("synth: 85% depth counts 3 Regular reps", runSynth("standard", { dt: 33, depthScale: 0.85, reps: 3 }).reps === 3);
    check("synth: clean no-hold reps count 0", runSynth("beginner", { dt: 33, depthAt: noHold, ms: 28000 }).reps === 0);
    check("depth gate: bottom band is ROM 0.80 and hold band is ROM 0.60", Slow.POS.bottom === 0.80 && Slow.POS.hold === 0.60);
    for (const level of ["beginner", "standard", "advanced"]) {
      for (const dt of [33, 150]) for (const noise of [0.002, 0.006]) for (const seed of [1, 3, 11]) {
        const L = Slow.levelOf(level);
        check("synth: noisy valid " + level + " " + dt + " ms noise " + noise + " seed " + seed + " counts " + L.reps,
          runSynth(level, { dt, noise, seed, reps: L.reps }).reps === L.reps);
      }
    }
    for (const dt of [33, 135]) for (const noise of [0.002, 0.006]) for (const seed of [1, 3, 11]) {
      check("synth: noisy no-hold " + dt + " ms noise " + noise + " seed " + seed + " counts 0",
        runSynth("beginner", { dt, noise, seed, depthAt: noHold, ms: 28000 }).reps === 0);
      check("synth: noisy shallow " + dt + " ms noise " + noise + " seed " + seed + " counts 0",
        runSynth("beginner", { dt, noise, seed, depthAt: shallow, ms: 28000 }).reps === 0);
      check("synth: noisy rushed " + dt + " ms noise " + noise + " seed " + seed + " counts 0",
        runSynth("beginner", { dt, noise, seed, depthAt: rush, ms: 24000 }).reps === 0);
      check("synth: noisy incomplete press " + dt + " ms noise " + noise + " seed " + seed + " counts 0",
        runSynth("beginner", { dt, noise, seed, depthAt: halfUp, ms: 22000 }).reps === 0);
      check("synth: noisy 70% depth " + dt + " ms noise " + noise + " seed " + seed + " counts 0",
        runSynth("beginner", { dt, noise, seed, depthScale: 0.70, reps: 3 }).reps === 0);
    }
    const afterValid = (bad) => (t) => {
      if (t < 4500) return 0;
      if (t < 11500) return synthTempo("beginner")(t);
      if (t < 13000) return 0;
      return bad(t - 8500);
    };
    check("synth: noisy no-hold after a valid rep counts only the valid rep",
      runSynth("beginner", { dt: 33, noise: 0.006, seed: 3, depthAt: afterValid(noHold), ms: 28000 }).reps === 1);
    check("synth: noisy 70% depth after a valid rep counts only the valid rep",
      runSynth("beginner", { dt: 33, noise: 0.004, seed: 1, depthScale: 0.70, reps: 3, ms: 20000 }).reps === 0
      && runSynth("beginner", { dt: 33, noise: 0.004, seed: 1, depthAt: afterValid((t) => 0.70 * synthTempo("beginner")(t)), ms: 32000 }).reps === 1);
    check("synth: noisy incomplete press after a valid rep counts only the valid rep",
      runSynth("beginner", { dt: 33, noise: 0.006, seed: 11, depthAt: afterValid(halfUp), ms: 26000 }).reps === 1);
    check("synth: 85% Beginner at 135 ms noise 0.002 counts 3",
      runSynth("beginner", { dt: 135, noise: 0.002, seed: 1, depthScale: 0.85, reps: 3 }).reps === 3);
  }

  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
