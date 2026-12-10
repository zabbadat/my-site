/* Personal records (PRs), per signed-in user and per movement. Stored silently by default (this module does not paint the page).
 * Stored on this device only (localStorage), so no Firestore rules / env / Firebase change. Signed out: nothing stored.
 * Keys: "<prefix>.<uid>" (the limbo key keeps the owner's original name zabLimboBestMs.<uid>).
 * A PR only ever goes up: update() keeps the larger value and reports whether the new one beat a previous record.
 * The server-checked limbo beat-your-record bonus does NOT trust this store (zab-earn.js keeps its own zabLimboBest/{uid}).
 * Browser: window.ZabPr. Node: require("./zab-pr.js"). */
(function (root) {
  "use strict";
  var MOVES = {
    limbo:     { key: "zabLimboBestMs",    units: "ms" },    // longest time under the line in one Gyatt limbo squat set
    plank:     { key: "zabPlankBestMs",    units: "ms" },    // longest plank hold (Plank House)
    pushups:   { key: "zabPushupsBestReps", units: "reps" }, // most push-ups in one set (any mode)
    tut:       { key: "zabTutBestMs",      units: "ms" },    // longest push-up TUT set (time under tension)
    squats:    { key: "zabSquatsBestReps", units: "reps" },  // most Gyatt squats in one set
    challenge: { key: "zabTwoMinBestMs",   units: "ms" },    // longest hold in the two-minute challenge
    walk:      { key: "zabWalkBestSteps",  units: "steps" }, // most steps in one live walk
    breath:    { key: "zabBreathBestMin",  units: "minutes" } // longest completed breath session
  };
  function cleanUid(uid) { return typeof uid === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(uid) ? uid : ""; }
  function key(move, uid) { var m = MOVES[move], u = cleanUid(uid); return m && u ? m.key + "." + u : ""; }
  function get(store, move, uid) {
    var k = key(move, uid); if (!k || !store) return 0;
    try { var v = Number(store.getItem(k)); return isFinite(v) && v > 0 ? v : 0; } catch (e) { return 0; }
  }
  // -> { prev, best, beaten } ; beaten only when there WAS a previous record and the new value is strictly larger.
  function update(store, move, uid, value) {
    var prev = get(store, move, uid), v = Number(value), k = key(move, uid);
    if (!k || !(isFinite(v) && v > 0)) return { prev: prev, best: prev, beaten: false, first: false };
    var best = Math.max(prev, Math.round(v));
    if (best > prev) { try { store.setItem(k, String(best)); } catch (e) {} }
    return { prev: prev, best: best, beaten: prev > 0 && best > prev, first: prev <= 0 && best > 0 };
  }
  // Keep the larger of this device's record and a server-reported one (limbo: zab-earn returns bestMs).
  function sync(store, move, uid, value) { return update(store, move, uid, value).best; }
  function plural(n, w) { return n + " " + w + (n === 1 ? "" : "s"); }
  // Spoken duration: "47 seconds", "1 second", "1 minute", "1 minute 20 seconds".
  function durationWords(ms) {
    var s = Math.floor((Number(ms) || 0) / 1000); if (!(s > 0)) return "";
    if (s < 60) return plural(s, "second");
    var m = Math.floor(s / 60), r = s % 60;
    return plural(m, "minute") + (r ? " " + plural(r, "second") : "");
  }
  // "Your record is 47 seconds." or "" (no record).
  function recordLine(ms) { var w = durationWords(ms); return w ? "Your record is " + w + "." : ""; }
  var NO_RECORD_LINE = "No record yet. Set one.";
  var NO_RECORD_YET = "No record yet — be the first.";
  var NEW_RECORD = "New record!";
  function fmtClock(ms) {
    var t = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    var h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = String(t % 60).padStart(2, "0");
    return h ? h + ":" + String(m).padStart(2, "0") + ":" + sec : m + ":" + sec;
  }
  // On-screen Push Press TUT Set line (page override of the silent-PR default): "Your record: m:ss" or the shared placeholder.
  function yourRecordLine(ms) { var v = Number(ms) || 0; return v > 0 ? "Your record: " + fmtClock(v) : NO_RECORD_YET; }
  // Written PR line for a section (Dec 3): "Your record: 42 push-ups" etc. Same "Your record: ..." style as yourRecordLine.
  // daySteps is not a stored move: it is the most steps in one day from the signed-in user's own dailySteps docs (lifetime-dash.js bestDaySteps).
  function num(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function unit(n, one, many) { n = Math.round(Number(n) || 0); return num(n) + " " + (n === 1 ? one : many); }
  function sectionRecordLine(move, value) {
    var v = Number(value) || 0; if (!(v > 0)) return NO_RECORD_YET;
    if (move === "pushups") return "Your record: " + unit(v, "push-up", "push-ups");
    if (move === "squats") return "Your record: " + unit(v, "Gyatt squat", "Gyatt squats");
    if (move === "challenge") return "Your record: " + fmtClock(v);
    if (move === "walk") return "Your record: " + unit(v, "step", "steps");
    if (move === "breath") return "Your record: " + unit(v, "minute", "minutes");
    if (move === "daySteps") return "Your record: " + unit(v, "step", "steps") + " in a day";
    return "";
  }
  // Value for the "Your record" label on a running clock face (not the two-minute countdown): clock moves as m:ss, counts with a short unit. "" = no record (nothing to beat, line hidden).
  function hudRecordValue(move, value) {
    var v = Number(value) || 0; if (!(v > 0)) return "";
    if (move === "tut" || move === "plank" || move === "limbo") return fmtClock(v);
    if (move === "pushups") return unit(v, "push-up", "push-ups");
    if (move === "squats") return unit(v, "squat", "squats");
    if (move === "breath") return unit(v, "min", "min");
    return "";
  }
  // "New PR hit." cue (owner, Dec 10): spoken once per set / session, on the first check where the live value strictly
  // exceeds the previous best. No previous best (0, or signed out) never speaks: a first-ever result is not a beaten record.
  var NEW_PR_HIT_LINE = "New PR hit.";
  function createHitCue() {
    var prev = 0, said = false;
    return {
      reset: function (previousBest) { var b = Number(previousBest); prev = isFinite(b) && b > 0 ? b : 0; said = false; },
      check: function (value, speak) {
        if (said || !(prev > 0)) return false;
        var v = Number(value);
        if (!(isFinite(v) && v > prev)) return false;
        said = true;
        try { if (typeof speak === "function") speak(NEW_PR_HIT_LINE); } catch (e) {}
        return true;
      },
      said: function () { return said; }
    };
  }
  var api = { hudRecordValue: hudRecordValue, sectionRecordLine: sectionRecordLine, MOVES: MOVES, key: key, get: get, update: update, sync: sync, durationWords: durationWords, recordLine: recordLine, NO_RECORD_LINE: NO_RECORD_LINE, NO_RECORD_YET: NO_RECORD_YET, NEW_RECORD: NEW_RECORD, fmtClock: fmtClock, yourRecordLine: yourRecordLine, NEW_PR_HIT_LINE: NEW_PR_HIT_LINE, createHitCue: createHitCue };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ZabPr = api;
})(this);
