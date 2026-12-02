/* Gyatt Limbo Squat Battles: running clocks, no countdown. Reuses Gyatt limbo fire-line /
 * depth helpers from limbo-squat-session.js (ZabbadatLimbo). Rooms live in limboBattles/{code}
 * (firestore.rules, released 2026-12-02): battle-rooms.js controller with startStatus "live"
 * (waiting -> live with one shared startAt -> done). Each seat publishes its own running
 * holdMs / deepest, then stopped + stopReason + stoppedAt once (write-once); decide() on both
 * phones picks the winner and endRoom() writes it (the rules re-check it against the seats).
 * No stake / wager (zaba-wager.js has no limbo game type).
 * Browser: window.ZabbaLimboBattle. Node: require("./limbo-battle.js").
 */
(function (root) {
  const LIMBO = (typeof module !== "undefined" && module.exports)
    ? require("./limbo-squat-session.js")
    : (root && root.ZabbadatLimbo);
  const PR = typeof module !== "undefined" && module.exports ? require("./battle-presence.js") : root && root.ZabbaPresence;

  // frameGoneMs: leave the frame this long and that player's clock stops for good.
  // tieMs: hold times within this window are a tie on time (then deepest, then draw).
  // silenceMs: an opponent heartbeat (or the shared Go) more than 30 s old is a forfeit (claimGone).
  const RULES = { frameGoneMs: 3000, tieMs: 500, silenceMs: 30000, okMs: (LIMBO && LIMBO.LIMBO && LIMBO.LIMBO.okMs) || 200 };

  function fmt(ms) {
    const n = Math.max(0, Math.round(Number(ms) || 0) / 1000);
    const m = Math.floor(n / 60), s = Math.floor(n % 60);
    return m + ":" + String(s).padStart(2, "0");
  }

  function other(r, uid) { return Object.keys((r && r.players) || {}).find((u) => u !== uid) || null; }

  // runningHold is already ahead of a stopped clock by more than the tie window, so the runner cannot be caught.
  function alreadyAhead(stoppedHoldMs, runningHoldMs, o) {
    const w = (o && o.tieMs) || RULES.tieMs;
    return (Number(runningHoldMs) || 0) - (Number(stoppedHoldMs) || 0) > w;
  }

  // Compare two finished (or decided) seats. Returns loser uid, or null for a draw.
  // Longer hold wins; within tieMs, deeper drop wins; else draw.
  function holdWinner(a, b, o) {
    const w = (o && o.tieMs) || RULES.tieMs;
    const ah = Number(a.holdMs) || 0, bh = Number(b.holdMs) || 0;
    if (Math.abs(ah - bh) > w) return ah < bh ? a.u : b.u;
    const ad = Number(a.deepest) || 0, bd = Number(b.deepest) || 0;
    if (ad !== bd) return ad < bd ? a.u : b.u;
    return null;
  }

  function decide(room, o) {
    const ids = Object.keys((room && room.players) || {});
    if (ids.length !== 2) return null;
    const [a, b] = ids.map((u) => {
      const p = room.players[u] || {};
      return { u, holdMs: Number(p.holdMs) || 0, deepest: Number(p.deepest) || 0, stopped: !!p.stopped };
    });
    if (a.stopped && b.stopped) {
      const loser = holdWinner(a, b, o);
      if (loser == null) return { status: "draw" };
      return { status: "done", loserUid: loser, winnerUid: loser === a.u ? b.u : a.u };
    }
    if (a.stopped && !b.stopped && alreadyAhead(a.holdMs, b.holdMs, o)) {
      return { status: "done", loserUid: a.u, winnerUid: b.u };
    }
    if (b.stopped && !a.stopped && alreadyAhead(b.holdMs, a.holdMs, o)) {
      return { status: "done", loserUid: b.u, winnerUid: a.u };
    }
    return null;
  }

  // Forfeit: a seat left the match (leftAt), or the other seat recorded claimGone (it was silent for 30 s).
  // Returns { loser, winner, reason: "left" | "gone" }, { both: true } when both left, or null.
  function forfeitOf(room) {
    if (!room || !room.players) return null;
    const ids = Object.keys(room.players);
    if (ids.length !== 2) return null;
    const [a, b] = ids, pa = room.players[a] || {}, pb = room.players[b] || {};
    if (pa.leftAt && pb.leftAt) return { both: true };
    if (pa.leftAt) return { loser: a, winner: b, reason: "left" };
    if (pb.leftAt) return { loser: b, winner: a, reason: "left" };
    if (pa.claimGone === true) return { loser: b, winner: a, reason: "gone" };
    if (pb.claimGone === true) return { loser: a, winner: b, reason: "gone" };
    return null;
  }

  // Per-player running clock: counts up only while under the fire line at legal depth.
  // Stops for good when the head rises over the line, or the player is out of frame for frameGoneMs.
  function createScorer(opts) {
    const o = Object.assign({}, RULES, (LIMBO && LIMBO.LIMBO) || {}, opts || {});
    const set = LIMBO && LIMBO.createLimboSet ? LIMBO.createLimboSet(Object.assign({}, o, { holdMs: 1e12, overLine: "pause" })) : null;
    let st = null;
    function reset() {
      st = { t0: null, lastT: null, holdMs: 0, deepest: 0, counting: false, stopped: false, stopReason: null, goneSince: null, inFrame: false, under: false };
      if (set && set.stop) { try { set.stop(); } catch (e) {} }
    }
    reset();
    function start(t0) { st.t0 = t0; st.lastT = t0; if (set && set.start) set.start(t0); }
    function stopForGood(reason, t) {
      if (st.stopped) return st;
      st.stopped = true; st.stopReason = reason || "over"; st.counting = false; st.lastT = t;
      return st;
    }
    // Simple test hook (no pose): { t, under, inFrame, drop }
    function tick(ev) {
      const t = ev.t, dt = st.lastT == null ? 0 : Math.max(0, t - st.lastT);
      if (st.lastT != null) { /* continue */ }
      st.lastT = t;
      if (st.stopped) return snapshot();
      const inFrame = ev.inFrame !== false;
      st.inFrame = inFrame;
      if (!inFrame) {
        if (st.goneSince == null) st.goneSince = t;
        if (t - st.goneSince >= o.frameGoneMs) return snapshot(stopForGood("frame", t));
      } else st.goneSince = null;
      const under = inFrame && ev.under === true;
      st.under = under;
      if (isFinite(ev.drop) && ev.drop > st.deepest) st.deepest = ev.drop;
      if (st.t0 != null && under && !st.stopped) {
        st.counting = true;
        st.holdMs += dt;
      } else {
        st.counting = false;
        // Rising above the fire line after the clock has started (and after any hold) stops it for good.
        if (st.t0 != null && inFrame && ev.under === false && (st.holdMs > 0 || ev.risen === true)) {
          return snapshot(stopForGood("over", t));
        }
      }
      return snapshot();
    }
    // Pose hook: reuse Gyatt limbo fire-line + depth (createLimboSet counts only while under+deep).
    function updatePose(kps, t, frameH, extra) {
      if (st.stopped) return snapshot();
      if (!set) return tick({ t: t, under: false, inFrame: false });
      if (st.t0 != null && set.state && !set.state().started && set.start) set.start(st.t0 || t);
      const r = set.update(kps, t, frameH, extra || {});
      const inFrame = !!(r && (r.frameH || r.head || r.side !== "unknown"));
      const gone = !inFrame || (r && r.why === "frame") || (r && r.hint === "stepback" && !r.counting && !r.deep && !r.head);
      const under = !!(r && r.counting);
      const drop = r && isFinite(r.drop) ? r.drop : NaN;
      // Rising over the line: limbo set pauses counting (overLine: pause). After any hold, treat "over" as stop-for-good.
      const risen = !!(r && r.side === "over" && st.holdMs > 0);
      return tick({ t: t, under: under && !risen, inFrame: !gone, drop: drop, risen: risen });
    }
    function snapshot() {
      return { holdMs: Math.round(st.holdMs), deepest: st.deepest, counting: st.counting, stopped: st.stopped, stopReason: st.stopReason, clock: fmt(st.holdMs) };
    }
    return { start, tick, updatePose, reset, state: snapshot, fmt };
  }

  function nextStats(prev, room, uid) {
    const s = Object.assign({ wins: 0, losses: 0, bestHoldMs: 0, battles: 0, lastBattle: null }, prev || {});
    if (!room || room.status !== "done" || s.lastBattle === room.code || !(uid in (room.players || {}))) return null;
    const me = room.players[uid] || {}, won = room.winnerUid === uid;
    return { name: me.name || s.name || "Player", wins: s.wins + (won ? 1 : 0), losses: s.losses + (won ? 0 : 1), battles: s.battles + 1,
      bestHoldMs: Math.max(s.bestHoldMs, me.holdMs | 0), lastBattle: room.code };
  }
  function rankStats(list) { return list.slice().sort((a, b) => b.wins - a.wins || a.losses - b.losses || b.bestHoldMs - a.bestHoldMs); }

  const MAX_HOLD_MS = 7200000, MAX_DEPTH = 5;

  // Record to beat: longest hold from completed limboBattles rooms (status "done").
  // Seats store holdMs on the player (limbo rules/schema). Also accepts players.{uid}.result.holdMs.
  const NO_RECORD = "No record yet — be the first.";
  const NEW_RECORD = "New record!";
  function fmtTenths(ms) {
    const tenths = Math.round(Math.max(0, Number(ms) || 0) / 100);
    const m = Math.floor(tenths / 600), s = Math.floor((tenths % 600) / 10), t = tenths % 10;
    return m + ":" + String(s).padStart(2, "0") + "." + t;
  }
  function playerHoldMs(p) {
    if (!p || typeof p !== "object") return 0;
    if (p.result && !p.result.forfeit && isFinite(Number(p.result.holdMs))) return Math.max(0, Number(p.result.holdMs) || 0);
    return Math.max(0, Number(p.holdMs) || 0);
  }
  function playerName(p) {
    if (!p || typeof p !== "object") return "";
    const n = (typeof p.pubName === "string" && p.pubName.trim()) || (typeof p.name === "string" && p.name.trim()) || "";
    return n.slice(0, 40);
  }
  function bestHold(rooms) {
    let best = null;
    for (const r of rooms || []) {
      if (!r || r.status !== "done" || !r.players) continue;
      for (const uid of Object.keys(r.players)) {
        const p = r.players[uid], holdMs = playerHoldMs(p);
        if (!(holdMs > 0)) continue;
        if (!best || holdMs > best.holdMs) best = { holdMs: holdMs, name: playerName(p), uid: uid };
      }
    }
    return best;
  }
  function recordText(best) {
    if (!best || !(best.holdMs > 0)) return NO_RECORD;
    const t = fmtTenths(best.holdMs);
    return best.name ? t + " " + best.name : t;
  }
  // No top-level bestHoldMs is written, so a cheap orderBy is not available. Page query: where status=="done", limit 200, pick max client-side. No composite index.
  const RECORD_QUERY = { collection: "limboBattles", status: "done", orderBy: null, limit: 200 };

  // ---- room writes (fs = battle-rooms.js adapter: tx / update / ts / toMs). Each phone writes only its own seat. ----
  // Running hold, a few times a second at most (caller throttles): holdMs and deepest only ever grow.
  function publishHold(fs, code, uid, snap) {
    return fs.update(code, { ["players." + uid + ".holdMs"]: Math.min(MAX_HOLD_MS, Math.max(0, Math.round(Number(snap.holdMs) || 0))),
      ["players." + uid + ".deepest"]: Math.min(MAX_DEPTH, Math.max(0, Number(snap.deepest) || 0)) });
  }
  // My clock stopped for good: final hold + depth + reason, written once (the rules freeze these fields after).
  function publishStop(fs, code, uid, snap) {
    const p = "players." + uid + ".";
    return fs.update(code, { [p + "holdMs"]: Math.min(MAX_HOLD_MS, Math.max(0, Math.round(Number(snap.holdMs) || 0))),
      [p + "deepest"]: Math.min(MAX_DEPTH, Math.max(0, Number(snap.deepest) || 0)),
      [p + "stopped"]: true, [p + "stopReason"]: snap.stopReason === "frame" ? "frame" : "over", [p + "stoppedAt"]: fs.ts() });
  }
  // The opponent's heartbeat is > 30 s old (baseline: the shared start) and it has not stopped, left or claimed: it is gone.
  function stale(room, uid, nowMs, toMs) {
    if (!room || room.status !== "live" || room.startAt == null || !room.players || !(uid in room.players)) return false;
    const o = other(room, uid), p = o && room.players[o], me = room.players[uid];
    if (!p || p.stopped || p.leftAt || p.claimGone || me.leftAt || me.claimGone) return false;
    toMs = toMs || ((v) => (typeof v === "number" ? v : v && v.toMillis ? v.toMillis() : null));
    return nowMs - Math.max(toMs(room.startAt) || 0, toMs(p.seenAt) || 0) > RULES.silenceMs;
  }
  function claimGone(fs, code, uid, nowMs) {
    return fs.tx(code, (t) => { const r = t.get(); if (!stale(r, uid, nowMs, fs.toMs)) return false;
      t.update({ ["players." + uid + ".claimGone"]: true }); return true; });
  }
  // Settle the match once the clocks (or a forfeit) decide it. Reads the room fresh, writes status done with the same
  // winner both phones compute; safe to call from both (the second write is refused because the room is already done).
  // Returns "done" | "draw" | "forfeit" | false (not decided yet / already over).
  function endRoom(fs, code) {
    return fs.tx(code, (t) => {
      const r = t.get(); if (!r || r.status !== "live" || !r.players) return false;
      const d = decide(r), at = fs.ts();
      if (d && d.status === "draw") { t.update({ status: "done", loseReason: "draw", endedAt: at }); return "draw"; }
      if (d) { t.update({ status: "done", loseReason: "clock", loserUid: d.loserUid, winnerUid: d.winnerUid, endedAt: at }); return "done"; }
      const f = forfeitOf(r);
      if (f && !f.both) { t.update({ status: "done", loseReason: f.reason, loserUid: f.loser, winnerUid: f.winner, endedAt: at }); return "forfeit"; }
      return false;
    });
  }
  function resultText(room, uid) {
    if (!room || room.status !== "done") return "";
    if (room.loseReason === "draw") return "Draw: hold times within 0.5 s and the same depth.";
    if (room.loseReason === "left") return room.winnerUid === uid ? "Your opponent left the match. You win." : "You left the match. You lose.";
    if (room.loseReason === "gone") return room.winnerUid === uid ? "Your opponent went silent for 30 seconds. You win." : "You went silent for 30 seconds. You lose.";
    if (room.winnerUid === uid) return "You held under the fire line longer.";
    if (room.loserUid === uid) return "Opponent held under the fire line longer.";
    return "";
  }

  const api = { RULES, MAX_HOLD_MS, MAX_DEPTH, fmt, fmtTenths, other, alreadyAhead, holdWinner, decide, forfeitOf, createScorer, resultText, nextStats, rankStats,
    publishHold, publishStop, stale, claimGone, endRoom, heartbeat: PR && PR.heartbeat,
    NO_RECORD, NEW_RECORD, playerHoldMs, bestHold, recordText, RECORD_QUERY };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.ZabbaLimboBattle = api;
})(typeof window !== "undefined" ? window : null);
