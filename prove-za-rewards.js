/* Proof-clip ZAB rewards for Zabbadat /prove.
 * Phase 1 (this file): pure calculation, claim / daily / weekly / streak writes,
 * and the ZAB pill for the post-clip Share/Save card.
 * Ledger credit (users/{uid}.zabBalance + users/{uid}/zabLedger) stays server-only,
 * matching zab-earn.js. Helpers below build the same tenths ledger shape for Phase 2.
 * Days and weeks use America/New_York (et-day.js): Eastern midnight, Monday-start week.
 * Browser: window.ZabProveZa. Node: require("./prove-za-rewards.js").
 */
(function (root) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && typeof require === "function";
  var ZC = NODE ? require("./zab-currency.js") : (root && root.ZabCurrency);
  var ET = NODE ? require("./et-day.js") : (root && root.ZabbadatEtDay);

  var MIN_MS = 30000;
  var LONG_MS = 60000;
  var FACE_MIN = 0.7;
  var BASE_SHORT = 0.5;
  var BASE_LONG = 1.0;
  var LIVE_BONUS = 0.5;
  var DAY_CAP = 3.0;
  var DAY_CAP_STREAK = 4.5;
  var WEEK_CAP = 15.0;
  var STREAK_3 = 1.0;
  var STREAK_7 = 3.0;
  var STREAK_CAP_DAY = 7;
  var MAX_MS = 12 * 3600000;
  var SOURCE = "proveClip";
  var COL = { clip: "proveClips", claim: "proveZaClaims", day: "proveZaDay", week: "proveZaWeek", streak: "proveZaStreak" };

  function round(n) { return ZC && ZC.roundZab ? ZC.roundZab(n) : Math.round(Number(n) * 10) / 10; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function cleanId(s) { return String(s || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60); }
  function int(n) { n = Math.floor(Number(n) || 0); return n > 0 ? n : 0; }

  function dayKey(ms) {
    if (ET && ET.key) return ET.key(ms);
    var d = new Date(ms == null ? Date.now() : ms);
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
  }
  function addDays(key, n) {
    var p = String(key || "").split("-").map(Number);
    var d = new Date(Date.UTC(p[0], (p[1] || 1) - 1, (p[2] || 1) + n, 12, 0, 0));
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
  }
  function weekday(key) {
    var p = String(key || "").split("-").map(Number);
    return new Date(Date.UTC(p[0], (p[1] || 1) - 1, p[2] || 1, 12, 0, 0)).getUTCDay();
  }
  /* Monday of the Eastern week that contains this instant (YYYY-MM-DD). */
  function weekKey(ms) {
    var day = dayKey(ms), wd = weekday(day), back = wd === 0 ? 6 : wd - 1;
    return addDays(day, -back);
  }
  function yesterdayKey(day) { return addDays(day, -1); }

  function faceRatio(coverFrames, blanketFrames) {
    var c = int(coverFrames), b = int(blanketFrames), t = c + b;
    return t > 0 ? c / t : 0;
  }
  function faceOk(ratio) { return Number(ratio) >= FACE_MIN; }
  function durationOk(ms) { return Number(ms) >= MIN_MS; }
  function baseFor(ms) {
    var n = Number(ms) || 0;
    if (n < MIN_MS) return 0;
    return n >= LONG_MS ? BASE_LONG : BASE_SHORT;
  }
  function dailyCap(streak) { return (Number(streak) || 0) >= STREAK_CAP_DAY ? DAY_CAP_STREAK : DAY_CAP; }

  function nextStreak(state, day) {
    var last = state && state.lastDay ? String(state.lastDay) : "";
    var cur = Math.max(0, Math.floor(Number(state && state.streak) || 0));
    if (last === day) return cur || 1;
    if (last === yesterdayKey(day)) return cur + 1;
    return 1;
  }
  function streakBonusFor(prevStreak, next, alreadyToday) {
    if (alreadyToday) return 0;
    if (next === 3 && prevStreak < 3) return STREAK_3;
    if (next === 7 && prevStreak < 7) return STREAK_7;
    return 0;
  }

  function emptyState() { return { dayEarned: 0, weekEarned: 0, streak: 0, lastDay: "" }; }
  function normState(s) {
    s = s || {};
    return {
      dayEarned: round(Math.max(0, Number(s.dayEarned) || 0)),
      weekEarned: round(Math.max(0, Number(s.weekEarned) || 0)),
      streak: Math.max(0, Math.floor(Number(s.streak) || 0)),
      lastDay: s.lastDay ? String(s.lastDay) : ""
    };
  }

  function clipMetrics(raw) {
    raw = raw || {};
    var cover = int(raw.coverFrames), blanket = int(raw.blanketFrames);
    var ms = Math.max(0, Math.floor(Number(raw.ms) || 0));
    var live = raw.live === true;
    var source = raw.source === "youtube" || raw.source === "hive" || raw.source === "record" ? raw.source : (live ? "hive" : "record");
    return {
      id: cleanId(raw.id),
      ms: ms,
      coverFrames: cover,
      blanketFrames: blanket,
      faceRatio: faceRatio(cover, blanket),
      live: live,
      source: source
    };
  }

  /* Pure payout. `state` is the member's counters BEFORE this clip. */
  function compute(raw, state, nowMs) {
    var clip = clipMetrics(raw), st = normState(state), now = nowMs == null ? Date.now() : nowMs;
    var day = dayKey(now), week = weekKey(now);
    var alreadyToday = st.lastDay === day;
    var out = {
      clip: clip, day: day, week: week, qualified: false, reason: "",
      base: 0, liveBonus: 0, clipReward: 0, streakBonus: 0, amount: 0,
      streak: st.streak, lastDay: st.lastDay, dayCap: dailyCap(st.streak),
      dayEarned: st.dayEarned, weekEarned: st.weekEarned, capped: false,
      faceRatio: clip.faceRatio, live: clip.live, ms: clip.ms
    };
    if (!durationOk(clip.ms)) { out.reason = "short"; return out; }
    if (!faceOk(clip.faceRatio)) { out.reason = "face"; return out; }
    out.qualified = true;
    out.base = baseFor(clip.ms);
    out.liveBonus = clip.live ? LIVE_BONUS : 0;
    out.clipReward = round(out.base + out.liveBonus);
    var streak = alreadyToday ? (st.streak || 1) : nextStreak(st, day);
    var cap = dailyCap(streak);
    out.streak = streak;
    out.lastDay = day;
    out.dayCap = cap;
    var roomDay = round(Math.max(0, cap - st.dayEarned));
    var roomWeek = round(Math.max(0, WEEK_CAP - st.weekEarned));
    var room = round(Math.min(roomDay, roomWeek));
    var clipPay = round(Math.min(out.clipReward, room));
    room = round(room - clipPay);
    var bonusWanted = streakBonusFor(st.streak, streak, alreadyToday);
    var bonusPay = round(Math.min(bonusWanted, room));
    out.streakBonus = bonusPay;
    out.amount = round(clipPay + bonusPay);
    out.dayEarned = round(st.dayEarned + out.amount);
    out.weekEarned = round(st.weekEarned + out.amount);
    if (out.amount < round(out.clipReward + bonusWanted)) {
      out.capped = true;
      out.reason = roomDay <= roomWeek ? "daily-cap" : "weekly-cap";
      if (out.amount > 0 && out.reason === "daily-cap" && clipPay < out.clipReward) out.reason = "daily-cap";
    } else out.reason = "ok";
    if (out.amount === 0 && out.capped) out.reason = roomDay <= 0 ? "daily-cap" : "weekly-cap";
    return out;
  }

  function reasonText(r) {
    if (!r) return "";
    if (r.reason === "short") return "Clips under 30 seconds earn 0 ZAB.";
    if (r.reason === "face") return "This clip needs the face covered and tracked for at least 70% of frames.";
    if (r.reason === "daily-cap") return r.amount > 0 ? "Daily ZAB cap reached for proof clips." : "Daily ZAB cap reached. Come back after Eastern midnight.";
    if (r.reason === "weekly-cap") return r.amount > 0 ? "Weekly ZAB cap reached for proof clips." : "Weekly ZAB cap reached. The week resets Monday at Eastern midnight.";
    if (r.reason === "duplicate") return "This clip was already counted.";
    if (r.reason === "signed-out") return "Sign in to earn ZAB for proof clips.";
    return "";
  }
  function streakText(r) {
    if (!r || !r.qualified) return "";
    var n = r.streak || 0;
    if (n >= 7) return n + "-day streak. Daily cap is 4.5 ZAB.";
    if (n >= 3) return n + "-day streak.";
    if (n === 2) return "2-day streak. One more day unlocks the 3-day bonus.";
    if (n === 1) return "1-day streak.";
    return "";
  }
  function amountHtml(n) {
    if (ZC && ZC.amountHtml) return ZC.amountHtml(n);
    return String(n) + " ZAB";
  }
  function pillHtml(r) {
    r = r || {};
    var earned = round(r.amount || 0);
    var why = reasonText(r);
    var streak = streakText(r);
    var bits = [];
    if (earned >= 0.1) bits.push('<span class="clip-za-amt">Earned ' + amountHtml(earned) + "</span>");
    else bits.push('<span class="clip-za-amt">0 ZAB</span>');
    if (r.live && r.qualified && earned >= 0.1) bits.push('<span class="clip-za-live">Live bonus included</span>');
    if (streak) bits.push('<span class="clip-za-streak">' + (ZC && ZC.esc ? ZC.esc(streak) : streak) + "</span>");
    if (why && (earned < 0.1 || r.capped)) bits.push('<span class="clip-za-why">' + (ZC && ZC.esc ? ZC.esc(why) : why) + "</span>");
    return '<span class="clip-za-pill" role="status">' + bits.join(" ") + "</span>";
  }
  function pillText(r) {
    r = r || {};
    var earned = round(r.amount || 0);
    var parts = [earned >= 0.1 ? ("Earned " + earned + " ZAB") : "0 ZAB"];
    var s = streakText(r); if (s) parts.push(s);
    var w = reasonText(r); if (w && (earned < 0.1 || r.capped)) parts.push(w);
    return parts.join(" ");
  }

  function newClipId(now) {
    return (now || Date.now()).toString(36) + Math.random().toString(36).slice(2, 10);
  }

  function clipDoc(uid, clip, nowTs) {
    var c = clipMetrics(clip);
    return {
      uid: uid, ms: Math.min(c.ms, MAX_MS), coverFrames: c.coverFrames, blanketFrames: c.blanketFrames,
      faceRatio: Math.round(c.faceRatio * 1000) / 1000, live: c.live, source: c.source, createdAt: nowTs
    };
  }
  function claimDoc(uid, clip, result, nowTs) {
    return {
      uid: uid, clipId: clip.id, day: result.day, week: result.week,
      amount: result.amount, base: result.base, liveBonus: result.liveBonus, streakBonus: result.streakBonus,
      streak: result.streak, reason: result.reason, qualified: result.qualified === true,
      status: "pending", createdAt: nowTs
    };
  }

  /* Phase 2 ledger shape: same tenths earn entry zab-balance.js writes. */
  function buildLedgerEarn(uid, clipId, amount) {
    var id = cleanId(clipId), amt = round(amount);
    if (!uid || !id || !(amt >= 0.1)) return null;
    return {
      id: SOURCE + "-" + id,
      tx: { uid: uid, type: "earn", source: SOURCE, amount: amt, units: "clips", qty: 1, setId: id }
    };
  }
  /* Phase 2 / admin adapter. Browsers cannot write this path (firestore.rules). */
  function creditLedger(fs, earn) {
    if (!earn || !earn.tx || !(earn.tx.amount >= 0.1)) return Promise.resolve({ credited: 0, skipped: "invalid" });
    var uid = earn.tx.uid, uRef = ["users", uid], tRef = ["users", uid, "zabLedger", earn.id];
    return fs.tx(function (t) {
      return Promise.all([t.get(uRef), t.get(tRef)]).then(function (got) {
        if (got[1]) return { credited: 0, skipped: "duplicate", balance: got[0] && ZC.isZab(got[0].zabBalance) ? round(got[0].zabBalance) : 0 };
        var prev = got[0] && ZC.isZab(got[0].zabBalance) ? round(got[0].zabBalance) : 0;
        var bal = round(prev + earn.tx.amount);
        var rec = Object.assign({}, earn.tx, { createdAt: fs.ts() });
        if (got[0]) t.update(uRef, { zabBalance: bal, lastTxId: earn.id, updatedAt: fs.ts() });
        else t.set(uRef, { uid: uid, zabBalance: bal, lastTxId: earn.id, createdAt: fs.ts(), updatedAt: fs.ts() });
        t.set(tRef, rec);
        return { credited: earn.tx.amount, balance: bal };
      });
    });
  }

  function stateFromDocs(dayDoc, weekDoc, streakDoc, day, week) {
    return {
      dayEarned: dayDoc && dayDoc.date === day ? dayDoc.earned : 0,
      weekEarned: weekDoc && weekDoc.week === week ? weekDoc.earned : 0,
      streak: streakDoc ? streakDoc.streak : 0,
      lastDay: streakDoc ? streakDoc.lastDay : ""
    };
  }

  /* Phase 1: one transaction writes the clip, the pending claim, and bounded counters.
   * Does not touch zabBalance. Phase 2 server reads the claim and credits the ledger. */
  function recordClaim(fs, uid, raw, nowMs) {
    var clip = clipMetrics(raw);
    if (!uid || !clip.id) return Promise.resolve({ amount: 0, skipped: "invalid", reason: "invalid" });
    var now = nowMs == null ? Date.now() : nowMs;
    var day = dayKey(now), week = weekKey(now);
    var clipRef = [COL.clip, clip.id], claimRef = [COL.claim, clip.id];
    var dayRef = [COL.day, uid + "_" + day], weekRef = [COL.week, uid + "_" + week], streakRef = [COL.streak, uid];
    return fs.tx(function (t) {
      return Promise.all([t.get(claimRef), t.get(dayRef), t.get(weekRef), t.get(streakRef)]).then(function (got) {
        if (got[0]) {
          var dup = compute(clip, stateFromDocs(got[1], got[2], got[3], day, week), now);
          dup.amount = round(got[0].amount || 0);
          dup.reason = "duplicate";
          dup.skipped = "duplicate";
          dup.streak = got[0].streak || dup.streak;
          return dup;
        }
        var result = compute(clip, stateFromDocs(got[1], got[2], got[3], day, week), now);
        var ts = fs.ts();
        t.set(clipRef, clipDoc(uid, clip, ts));
        t.set(claimRef, claimDoc(uid, clip, result, ts));
        if (result.qualified) {
          var prevDay = got[1] && got[1].date === day ? got[1] : null;
          var prevWeek = got[2] && got[2].week === week ? got[2] : null;
          t.set(dayRef, {
            uid: uid, date: day, earned: result.dayEarned,
            clips: ((prevDay && prevDay.clips) || 0) + 1, updatedAt: ts
          });
          t.set(weekRef, {
            uid: uid, week: week, earned: result.weekEarned,
            clips: ((prevWeek && prevWeek.clips) || 0) + 1, updatedAt: ts
          });
          t.set(streakRef, {
            uid: uid, streak: result.streak, lastDay: result.lastDay,
            best: Math.max(result.streak, (got[3] && got[3].best) || 0), updatedAt: ts
          });
        }
        return result;
      });
    });
  }

  var cache = emptyState();
  var bound = { fs: null, uid: "" };
  function $(id) { return root && root.document && root.document.getElementById(id); }
  function paintPill(result) {
    var el = $("clipZaPill"); if (!el) return;
    el.hidden = false;
    el.innerHTML = pillHtml(result);
  }
  function hidePill() { var el = $("clipZaPill"); if (el) { el.hidden = true; el.innerHTML = ""; } }
  function bind(opts) {
    opts = opts || {};
    if (opts.fs) bound.fs = opts.fs;
    if (Object.prototype.hasOwnProperty.call(opts, "uid")) bound.uid = opts.uid || "";
  }
  function onClipReady(raw) {
    var clip = clipMetrics(raw);
    if (!clip.id) clip.id = newClipId();
    var preview = compute(clip, cache, Date.now());
    if (!bound.uid) { preview.reason = preview.qualified ? "signed-out" : preview.reason; preview.amount = 0; paintPill(preview); return Promise.resolve(preview); }
    paintPill(preview);
    if (!bound.fs) return Promise.resolve(preview);
    return recordClaim(bound.fs, bound.uid, clip, Date.now()).then(function (r) {
      cache = { dayEarned: r.dayEarned, weekEarned: r.weekEarned, streak: r.streak, lastDay: r.lastDay };
      paintPill(r);
      return r;
    }, function () { return preview; });
  }

  var api = {
    MIN_MS: MIN_MS, LONG_MS: LONG_MS, FACE_MIN: FACE_MIN, BASE_SHORT: BASE_SHORT, BASE_LONG: BASE_LONG,
    LIVE_BONUS: LIVE_BONUS, DAY_CAP: DAY_CAP, DAY_CAP_STREAK: DAY_CAP_STREAK, WEEK_CAP: WEEK_CAP,
    STREAK_3: STREAK_3, STREAK_7: STREAK_7, STREAK_CAP_DAY: STREAK_CAP_DAY, MAX_MS: MAX_MS, SOURCE: SOURCE, COL: COL,
    dayKey: dayKey, weekKey: weekKey, addDays: addDays, yesterdayKey: yesterdayKey,
    faceRatio: faceRatio, faceOk: faceOk, durationOk: durationOk, baseFor: baseFor, dailyCap: dailyCap,
    nextStreak: nextStreak, clipMetrics: clipMetrics, compute: compute, reasonText: reasonText, streakText: streakText,
    pillHtml: pillHtml, pillText: pillText, newClipId: newClipId, clipDoc: clipDoc, claimDoc: claimDoc,
    buildLedgerEarn: buildLedgerEarn, creditLedger: creditLedger, recordClaim: recordClaim,
    bind: bind, onClipReady: onClipReady, hidePill: hidePill, paintPill: paintPill
  };
  if (NODE) module.exports = api;
  if (root) root.ZabProveZa = api;
})(typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : this));
