/* TUT Battles: battle-only judge + result helpers. Rooms/ready/countdown come from battle-rooms.js
 * (same controller, different collection: tutBattles/{code}). Solo push counter and posture guard are
 * reused as separate instances, never modified.
 * Browser: window.ZabbaTutBattle. Node: require("./tut-battle.js").
 */
(function (root) {
  const PR = typeof module !== "undefined" && module.exports ? require("./battle-presence.js") : root && root.ZabbaPresence;
  const SS = typeof module !== "undefined" && module.exports ? require("./push-session.js") : root && root.ZabbadatSession;
  // 3:00 head-to-head: clock = room startAt (end of the shared countdown) + durationMs, same on both phones.
  // Top rests are allowed (no "stop repping" loss); each continuous top hold credits at most topCapMs of TUT.
  // settleMs: wait after 3:00 so both phones' final reps/TUT reach the room before the time-up result is decided.
  // gapMs: a dropout shorter than this never restarts a loss window (noisy tracking cannot hide a real break). uprightMs: a clear
  // stand-up (straight legs running down the frame, off the top) for this long loses as "standing" (same rule as solo sets).
  const RULES = { startGraceMs: 0, gapMs: 300, uprightMs: 1000, postureHoldMs: 750, outOfFrameMs: 2500, publishMs: 1000, minScore: 0.3, durationMs: 180000, topCapMs: 10000, settleMs: 3000 };
  // Published rules only allow loseReason in [standing, knees, frame, stopped, left] and only a self-reported loss.
  // Time-up therefore reuses the allowed value "stopped" = "lost on time (less TUT, then fewer reps)".
  const TIME_UP = "stopped";
  const REASONS = { standing: "Stood up / left plank flagged", knees: "Knees down flagged", frame: "Out of frame", stopped: "Time: less time under tension", left: "Left the battle" };
  const WIN_REASON = "Time: more time under tension";
  function hasUpperBody(kps, min) {
    let n = 0; for (const k of kps || []) if (k && /shoulder$/.test(k.name) && (k.score == null || k.score >= min)) n++;
    return n >= 1;
  }
  // guard = createPostureGuard({holdMs: 750}) instance from push-session.js (separate from solo game's).
  function createJudge(guard, opts) {
    const o = Object.assign({}, RULES, opts || {});
    const view = SS && SS.createViewWatch ? SS.createViewWatch(SS.VIEW_CHEST) : null; // TUT Battle keeps the 4 s chest-on-floor loss (opt-in since Nov 29)
    const giveUp = SS && SS.createGiveUpWatch ? SS.createGiveUpWatch({ kneelMs: o.postureHoldMs, leaveMs: o.outOfFrameMs, neverSeenMs: Math.max(o.outOfFrameMs, 6000), minFrames: 5, badRatio: 0.75, gapMs: o.gapMs, okGraceMs: 150, leaveReason: "frame" }) : null;
    let st, nextKnee3D = null;
    function reset(t0) { st = { t0, lastSeen: t0, lost: null }; nextKnee3D = null; if (guard) guard.reset(); if (view) view.reset(); if (giveUp) giveUp.reset(t0); }
    function setKnee3D(v) { nextKnee3D = v; }
    reset(0);
    function legSeen(kps) {
      const has = (n) => (kps || []).some((k) => k && k.name === n && (k.score == null || k.score >= 0.5));
      return (has("left_hip") && has("left_knee")) || (has("right_hip") && has("right_knee"));
    }
    // kps: pose keypoints; t: ms; topWidth: counter's calibrated top width (px) or 0. frameW (optional) sizes the
    // pickup check. No time-without-reps rule. Shoulder-width shrink is not a loss (a long top hold looks like that).
    // Picking the phone up and elbows down are not losses. Knees down, standing up, hard collapse, and leaving the frame lose.
    function update(kps, t, topWidth, frameW, atTop, extra) {
      if (st.lost) return st.lost;
      const seen = hasUpperBody(kps, o.minScore);
      // Set-up grace (owner Nov 28): until the first rep, or startGraceMs after the clock starts, getting into plank
      // (not in view yet, rising from the floor) never loses. Detectors start clean after it.
      const repsNow = extra && typeof extra.reps === "number" ? extra.reps : null;
      if (o.startGraceMs > 0 && !(repsNow != null && repsNow >= 1) && t - st.t0 < o.startGraceMs) {
        if (seen) st.lastSeen = t;
        nextKnee3D = null; if (guard) guard.reset(); if (view) view.reset(); if (giveUp) giveUp.reset(t); st.upSince = null; st.upN = 0;
        return null;
      }
      if (seen) st.lastSeen = t;
      const g = seen && guard ? guard.update(kps, t, topWidth) : (guard ? guard.state() : null);
      const v = seen && view ? view.update(kps, t, typeof frameW === "number" ? frameW : 640, atTop === true) : null;
      const vPend = view && view.pending ? view.pending() : null;
      const rawK3 = (extra && (extra.knee3D || (extra.pose3d && extra.pose3d.kneeAngleDeg))) || nextKnee3D; nextKnee3D = null;
      const k3 = rawK3 && SS && SS.minKnee3D ? SS.minKnee3D(rawK3) : null;
      const k3Straight = k3 != null && k3 >= 140;
      const k3Bent = seen && k3 != null && k3 < 140 && legSeen(kps);
      const uprightNow = seen && atTop !== true && SS && SS.isUpright && SS.isUpright(kps, topWidth, o.minScore, 0.5);
      const kneelNow = seen && ((g && g.frame === "knees" && !k3Straight) || k3Bent);
      const standNow = seen && (v === "standing" || vPend === "standing" || uprightNow);
      if (giveUp) {
        const gu = giveUp.update({ t, seen, kneel: kneelNow, stand: standNow, liftedAt: view && view.liftedAt ? view.liftedAt() : null });
        if (gu) return (st.lost = gu);
      }
      if (!seen || (t - st.lastSeen > 0 && t - st.lastSeen < o.gapMs)) return null;
      if (uprightNow) { if (st.upSince == null) { st.upSince = t; st.upN = 0; } st.upN += 1; if (t - st.upSince >= o.uprightMs && st.upN >= 5) return (st.lost = "standing"); } else { st.upSince = null; st.upN = 0; }
      if (g && g.event === "knees" && !k3Straight) return (st.lost = "knees");
      if (v === "standing") return (st.lost = "standing");
      if (v === "collapse") return (st.lost = "knees");
      return null;
    }
    return { update, reset, setKnee3D, state: () => st };
  }
  function throttle(ms, now) { let last = -Infinity; return () => { const t = now(); if (t - last >= ms) { last = t; return true; } return false; }; }
  const other = (r, uid) => Object.keys((r && r.players) || {}).find((u) => u !== uid) || null;
  // First to break writes itself as loser; idempotent (only while live and no result yet).
  function reportLoss(fs, code, uid, reason, mine) {
    return fs.tx(code, (t) => { const r = t.get();
      if (!r || r.status !== "live" || r.loserUid || !(uid in r.players) || forfeitLoser(r)) return false;
      const p = "players." + uid;
      t.update({ status: "done", loserUid: uid, winnerUid: other(r, uid), loseReason: reason, endedAt: fs.ts(),
        [p + ".reps"]: mine.reps | 0, [p + ".tutMs"]: Math.round(mine.tutMs) || 0 });
      return true; });
  }
  // Time left on the shared 3:00 clock (server ms). endAt = startAt + durationMs.
  function endAt(room, o) { return room && room.startAt != null ? room.startAt + ((o && o.durationMs) || RULES.durationMs) : null; }
  function timeLeft(room, serverNowMs, o) { const e = endAt(room, o); return e == null ? null : Math.max(0, e - serverNowMs); }
  // Time-up decision from the room doc only (both phones see the same values): more TUT wins, then more reps; else draw.
  function timeUpLoser(room) {
    const ids = Object.keys((room && room.players) || {}); if (ids.length !== 2) return null;
    const [a, b] = ids.map((u) => ({ u, tut: Math.round(room.players[u].tutMs) || 0, reps: room.players[u].reps | 0 }));
    if (a.tut !== b.tut) return a.tut < b.tut ? a.u : b.u;
    if (a.reps !== b.reps) return a.reps < b.reps ? a.u : b.u;
    return null; // draw
  }
  // Called by each phone after endAt + settleMs. Only the loser writes (self-reported loss, allowed by the
  // published rules) with loseReason "stopped"; the winner's phone no-ops. Idempotent: no-op once done.
  // Returns "lost" | "won" | "draw" | "done" | false.
  function settleTimeUp(fs, code, uid) {
    return fs.tx(code, (t) => { const r = t.get();
      if (!r || !(uid in (r.players || {}))) return false;
      if (r.status === "done") return "done";
      if (r.status !== "live" || r.loserUid) return false;
      if (forfeitLoser(r)) return "done"; /* a forfeit (left / 30 s silence) already decided it */
      const loser = timeUpLoser(r);
      if (loser == null) return "draw";
      if (loser !== uid) return "won";
      t.update({ status: "done", loserUid: uid, winnerUid: other(r, uid), loseReason: TIME_UP, endedAt: fs.ts() });
      return "lost"; });
  }
  // Forfeit while the battle is live: a seat that left (leftAt) or whose opponent recorded 30 s of silence (claimGone).
  // Returns { loser: uid|null, both: bool } or null. Only used before a result is written (status done already names the loser).
  function forfeitLoser(room) {
    if (!room || room.status === "done" || !room.players) return null;
    const ids = Object.keys(room.players), gone = PR ? PR.goneUids(room) : [];
    const out = ids.filter((u) => !!room.players[u].leftAt || gone.indexOf(u) >= 0);
    if (out.length === 0) return null;
    return out.length === 2 ? { loser: null, both: true } : { loser: out[0], both: false };
  }
  const isDone = (r) => !!r && (r.status === "done" || !!forfeitLoser(r));
  const stale = (r, uid, nowMs, toMs) => PR.staleOpponent(r, uid, nowMs, toMs, isDone);
  const claimGone = (fs, code, uid, nowMs) => PR.claimGone(fs, code, uid, nowMs, isDone);
  // Winner / loser line for the result: "Time: more time under tension" for a time-up win, else the loss reason.
  function resultText(room, uid) {
    if (!room || room.status !== "done") return "";
    if (room.loseReason === TIME_UP) return room.winnerUid === uid ? WIN_REASON : REASONS.stopped;
    return REASONS[room.loseReason] || "Out";
  }
  function publishLive(fs, code, uid, mine) { return fs.update(code, { ["players." + uid + ".reps"]: mine.reps | 0, ["players." + uid + ".tutMs"]: Math.round(mine.tutMs) || 0 }); }
  // Stats doc per player; each client updates only its own, once per battle (lastBattle guard).
  function nextStats(prev, room, uid) {
    const s = Object.assign({ wins: 0, losses: 0, bestTutMs: 0, bestReps: 0, battles: 0, lastBattle: null }, prev || {});
    if (!room || room.status !== "done" || s.lastBattle === room.code || !(uid in room.players)) return null;
    const me = room.players[uid] || {}, won = room.winnerUid === uid;
    return { name: me.name || s.name || "Player", wins: s.wins + (won ? 1 : 0), losses: s.losses + (won ? 0 : 1), battles: s.battles + 1,
      bestTutMs: Math.max(s.bestTutMs, me.tutMs | 0), bestReps: Math.max(s.bestReps, me.reps | 0), lastBattle: room.code };
  }
  function recordResult(statsFs, room, uid) {
    return statsFs.tx(uid, (t) => { const n = nextStats(t.get(), room, uid); if (!n) return false; t.set(Object.assign({ uid }, n, { updatedAt: statsFs.ts() })); return true; });
  }
  function rankStats(list) { return list.slice().sort((a, b) => b.wins - a.wins || a.losses - b.losses || b.bestTutMs - a.bestTutMs); }
  const api = { forfeitLoser, isDone, stale, claimGone, heartbeat: PR && PR.heartbeat, RULES, REASONS, TIME_UP, WIN_REASON, endAt, timeLeft, timeUpLoser, settleTimeUp, resultText, hasUpperBody, createJudge, throttle, reportLoss, publishLive, nextStats, recordResult, rankStats, other };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.ZabbaTutBattle = api;
})(typeof window !== "undefined" ? window : null);
