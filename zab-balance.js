/* ZAB: balance + transaction log. Earning is server-checked (zab-earn.js); browsers call claimEarn, never award.
 * Data model (Firestore):
 *   users/{uid}                 { uid, zabBalance:number (ZAB in tenths), lastTxId, createdAt, updatedAt }
 *   users/{uid}/zabLedger/{txId}  { uid, type:'earn', source, amount, units, qty, setId, createdAt }
 * Each award runs in ONE Firestore transaction: tx doc create + balance += amount, lastTxId = txId.
 * txId = "<source>-<setId>" is deterministic per set/session, so a retry finds the existing tx and
 * credits nothing (idempotent). Rules also forbid re-creating or editing a tx.
 * Rates (each set stands alone; plank/TUT/walk remainders are NOT carried):
 *   pushups: 1 rep = 0.1 · plank: 60 s = 1 once per set (no pay past the first minute) · walk: 10 min = 1 · tut: 60 s = 1
 *   squats: 10 counted reps = 1 ZAB per set (Gyatt Squats, front camera); a set's leftover 1-9 reps are not carried
 *   washers: 1 Zabba Washers game won (reached 21, signed in, verified) = 1 (setId = game id)
 * Browser: window.ZabBalance. Node: require("./zab-balance.js").
 */
(function (root) {
  "use strict";
  var ZC = typeof module !== "undefined" && module.exports ? require("./zab-currency.js") : root.ZabCurrency;
  var RATES = {
    pushups: { units: "reps", per: 1, max: 5000, zab: 0.1 },
    // Gyatt Squats: 10 squats = 1 ZAB (whole tens per set; no daily cap on the server for this source). max = one set's rule cap.
    squats: { units: "reps", per: 10, max: 1000 },
    // Regular plank: 1 ZAB once per set, paid at a continuous 60 s hold. Time past 60 s does not earn more.
    plank: { units: "seconds", per: 60, max: 60 },
    // 80-second regular plank TUT: 1 more ZAB once per set, stacks on the 60 s plank pay.
    plankTut: { units: "seconds", per: 80, max: 80 },
    walk: { units: "minutes", per: 10, max: 1440 },
    tut: { units: "seconds", per: 60, max: 7200 },
    washers: { units: "wins", per: 1, max: 1 },
    // 30-second top hold (push-ups): each hold credits 0.5 ZAB (qty 1 hold, amount 0.5).
    hold: { units: "holds", per: 1, max: 1, zab: 0.5 },
    // 10,000 steps in a local day: a 4 ZAB bonus once per day (setId = YYYY-MM-DD), on top of the walk earn.
    steps10k: { units: "steps", per: 10000, max: 10000, zab: 4 },
    // Gyatt limbo squat: a full 60 s under the line = 1 ZAB per set (server-checked, body-only claim; day cap in zab-earn.js).
    limbo: { units: "sets", per: 1, max: 1 },
    // Gyatt limbo squat beat-your-record bonus: 1 ZAB on top of the set's 1 ZAB when a paid set beats the server-kept record
    // (zab-earn.js zabLimboBest/{uid}); paid by the server inside the limbo claim, never claimable on its own without that flag.
    limboPr: { units: "sets", per: 1, max: 1 },
    // Personal-record beat: 1 ZAB when a verified session strictly beats the server-kept zabPrBest/{uid}_{move} (zab-earn.js).
    // First server-side record sets the mark and pays nothing. Cap: PR_ZAB_PER_MOVE_PER_DAY per movement per Eastern day.
    // The device zab-pr.js store is never used for payout.
    pr: { units: "records", per: 1, max: 1 }
  };
  // Breath Equity: completing 2–4 minutes = 1 ZAB, 5+ minutes = 3 ZAB, under 2 minutes = 0. Only on a finished session.
  function breathZabFor(minutes) {
    var m = Math.floor(Number(minutes) || 0);
    if (m >= 5) return 3;
    if (m >= 2) return 1;
    return 0;
  }
  var PENDING_KEY = "zdZabPending";
  // qty from raw measurements: reps as-is; ms -> whole seconds / minutes.
  function qtyFrom(source, raw) {
    var n = Number(raw) || 0;
    if (source === "pushups" || source === "squats") return Math.max(0, Math.floor(n));
    if (source === "walk") return Math.max(0, Math.floor(n / 60000));
    if (source === "plank" || source === "plankTut" || source === "tut") return Math.max(0, Math.floor(n / 1000));
    if (source === "washers") return n > 0 ? 1 : 0;
    if (source === "hold") return n >= 1 ? 1 : 0;
    if (source === "steps10k") return n >= 10000 ? 10000 : 0;
    if (source === "breath") return Math.max(0, Math.floor(n));
    return 0;
  }
  function zabFor(source, qty) {
    if (source === "breath") return breathZabFor(qty);
    var r = RATES[source]; if (!r) return 0;
    var q = Math.min(Math.max(0, Math.floor(Number(qty) || 0)), r.max);
    return ZC.roundZab(Math.floor(q / r.per) * (r.zab || 1));
  }
  function cleanId(s) { return String(s || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60); }
  function txId(source, setId) { return source + "-" + cleanId(setId); }
  function newSetId(now) { return (now || Date.now()).toString(36) + Math.random().toString(36).slice(2, 8); }
  // Build the log entry; null when nothing is earned or input is invalid.
  function buildEarn(uid, source, qty, setId) {
    var r = RATES[source]; if (!r || !uid || !cleanId(setId)) return null;
    var q = Math.min(Math.max(0, Math.floor(Number(qty) || 0)), r.max), amount = zabFor(source, q);
    if (!(amount >= 0.1)) return null;
    return { id: txId(source, setId), tx: { uid: uid, type: "earn", source: source, amount: amount, units: r.units, qty: q, setId: cleanId(setId) } };
  }
  // Zabba Washers: 1 ZAB for a won game, once per gameId; null on loss / no user / no id.
  // 10K bonus: 4 ZAB once per local day (dateKey YYYY-MM-DD); null below 10,000 steps or without a valid day.
  function tenKEarn(uid, steps, dateKey) { return /^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || "")) ? buildEarn(uid, "steps10k", qtyFrom("steps10k", steps), dateKey) : null; }
  function washersWinEarn(uid, won, gameId) { return won ? buildEarn(uid, "washers", 1, gameId) : null; }
  function validEarn(t) {
    var r = t && RATES[t.source];
    return !!(r && t.type === "earn" && t.units === r.units && Number.isInteger(t.qty) && t.qty >= 0 && t.qty <= r.max
      && ZC.isZab(t.amount) && t.amount >= 0.1 && ZC.roundZab(t.amount) <= zabFor(t.source, t.qty));
  }
  function profileFrom(d, uid) { return { uid: uid, zabBalance: d && ZC.isZab(d.zabBalance) ? ZC.roundZab(d.zabBalance) : 0, exists: !!d }; }
  /* fs adapter: { tx(fn) -> Promise; fn(t) with t.get(path) -> data|null, t.set(path, data), t.update(path, patch); ts() }
   * paths are arrays like ["users", uid] / ["users", uid, "zabLedger", id]. */
  function ensureProfile(fs, uid) {
    return fs.tx(function (t) {
      return t.get(["users", uid]).then(function (d) {
        if (d) return profileFrom(d, uid);
        t.set(["users", uid], { uid: uid, zabBalance: 0, lastTxId: "", createdAt: fs.ts(), updatedAt: fs.ts() });
        return { uid: uid, zabBalance: 0, exists: true, created: true };
      });
    });
  }
  function award(fs, earn) {
    if (!earn || !validEarn(earn.tx)) return Promise.resolve({ credited: 0, skipped: "invalid" });
    var uid = earn.tx.uid, uRef = ["users", uid], tRef = ["users", uid, "zabLedger", earn.id];
    return fs.tx(function (t) {
      return Promise.all([t.get(uRef), t.get(tRef)]).then(function (got) {
        if (got[1]) return { credited: 0, skipped: "duplicate", balance: profileFrom(got[0], uid).zabBalance };
        var bal = ZC.roundZab(profileFrom(got[0], uid).zabBalance + earn.tx.amount);
        var rec = Object.assign({}, earn.tx, { createdAt: fs.ts() });
        if (got[0]) t.update(uRef, { zabBalance: bal, lastTxId: earn.id, updatedAt: fs.ts() });
        else t.set(uRef, { uid: uid, zabBalance: bal, lastTxId: earn.id, createdAt: fs.ts(), updatedAt: fs.ts() });
        t.set(tRef, rec);
        return { credited: earn.tx.amount, balance: bal };
      });
    });
  }
  // Offline/failed awards wait in localStorage under their fixed id and are retried (idempotent).
  function queue(store, earn) { var q = readQ(store); if (!q.some(function (e) { return e.id === earn.id; })) q.push(earn); store.setItem(PENDING_KEY, JSON.stringify(q.slice(-50))); }
  function readQ(store) { try { var q = JSON.parse(store.getItem(PENDING_KEY) || "[]"); return Array.isArray(q) ? q : []; } catch (e) { return []; } }
  function drop(store, id) { store.setItem(PENDING_KEY, JSON.stringify(readQ(store).filter(function (e) { return e.id !== id; }))); }
  function earnAndQueue(fs, store, earn) {
    if (!earn) return Promise.resolve({ credited: 0 });
    queue(store, earn);
    return award(fs, earn).then(function (r) { drop(store, earn.id); return r; });
  }
  function flush(fs, store, uid) {
    var q = readQ(store).filter(function (e) { return e.tx && e.tx.uid === uid; });
    return q.reduce(function (p, e) { return p.then(function () { return award(fs, e).then(function () { drop(store, e.id); }, function () {}); }); }, Promise.resolve());
  }
  // ---- Server-checked earning (netlify/functions/zab-earn.js; zab-earn.js). The page saves the session doc first, then
  // asks the server for ZAB for that session id: post({ source, id }) -> { credited, balance }. Pending claims wait in
  // localStorage and are retried only for network / server errors (a 4xx answer is final). award() above is kept for the
  // server, tests and tools; browsers can no longer write the ledger (firestore.rules).
  // Board name fallback when the wanted name is taken (same as zab-names.js withSuffix): "<name> 1234", stable per uid.
  function nameWithSuffix(name, uid) {
    var h = 0, id = String(uid || ""); for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 10000;
    return Array.from(String(name || "").replace(/\s+/g, " ").trim()).slice(0, 19).join("").trim() + " " + String(1000 + (h % 9000));
  }
  var CLAIM_KEY = "zdZabClaims";
  function readClaims(store) { try { var q = JSON.parse(store.getItem(CLAIM_KEY) || "[]"); return Array.isArray(q) ? q : []; } catch (e) { return []; } }
  function claimKey(c) { return c.source + ":" + c.id; }
  function keepClaim(store, c) { var q = readClaims(store); if (!q.some(function (x) { return claimKey(x) === claimKey(c); })) q.push(c); store.setItem(CLAIM_KEY, JSON.stringify(q.slice(-50))); }
  function dropClaim(store, c) { store.setItem(CLAIM_KEY, JSON.stringify(readClaims(store).filter(function (x) { return claimKey(x) !== claimKey(c); }))); }
  var CLAIM_SOURCES = ["pushups", "tut", "hold", "plank", "plankTut", "walk", "washers", "tutBattle", "steps10k", "squats", "breath", "limbo", "limboPr", "challenge"];
  function claimEarn(post, store, source, id, extra) {
    var c = { source: String(source || ""), id: cleanId(id) };
    if (extra && typeof extra === "object") {
      if (extra.minutes != null) c.minutes = extra.minutes;
      if (extra.rounds != null) c.rounds = extra.rounds;
      if (extra.ms != null) c.ms = extra.ms;
      if (extra.mode != null) c.mode = extra.mode;
    }
    if (CLAIM_SOURCES.indexOf(c.source) < 0 || !c.id) return Promise.resolve({ credited: 0, skipped: "invalid" });
    // Limbo claims are never queued in localStorage: the id is a server-issued, short-lived set id (zab-earn.js startLimbo), so a stored
    // claim could only be stale or hand-written. They are posted once, live, and dropped.
    if (c.source !== "limbo" && c.source !== "limboPr") keepClaim(store, c);
    return post(c).then(function (r) { dropClaim(store, c); return r; }, function (e) { if (c.source === "limbo" || c.source === "limboPr" || (e && e.status && e.status < 500)) dropClaim(store, c); throw e; });
  }
  function flushClaims(post, store) {
    readClaims(store).filter(function (c) { return c.source === "limbo" || c.source === "limboPr"; }).forEach(function (c) { dropClaim(store, c); }); // never credit a stored limbo claim
    return readClaims(store).reduce(function (p, c) { return p.then(function () { return claimEarn(post, store, c.source, c.id, c).catch(function () {}); }); }, Promise.resolve());
  }
  // App only (Capacitor native): the 30-second top hold is called "plank push press". Browsers keep "30-second holds".
  function isNativeApp() { return typeof root !== "undefined" && !!(root && root.Capacitor && typeof root.Capacitor.isNativePlatform === "function" && root.Capacitor.isNativePlatform()); }
  var APP = isNativeApp();
  var LABEL = { pushups: "Push-ups", squats: "Gyatt Squats", plank: "Plank", plankTut: "Plank TUT", walk: "Walking", tut: "TUT", washers: "Won Zashers", hold: APP ? "30-second plank push presses" : "30-second holds", steps10k: "10K steps bonus", breath: "Breath Equity", limboPr: "Gyatt limbo squat record bonus", limbo: "Gyatt limbo squat", pr: "Personal record", challenge: "Two-minute challenge" };
  var WAGER_TYPE = { stake: "Battle stake", payout: "Battle win", refund: "Battle refund" };
  var WAGER_GAME = { washers: "Zashers Battle", tut: "Push Press TUT Battle", plank: "Plank Battle" };
  function mins(m) { m = Math.floor(m); return m + " minute" + (m === 1 ? "" : "s"); }
  var UNIT = { pushups: function (n) { return n + " push-up" + (n === 1 ? "" : "s"); }, squats: function (n) { return n + " squat" + (n === 1 ? "" : "s"); }, plank: function (n) { return mins(n / 60); }, plankTut: function (n) { return mins(n / 60); },
    tut: function (n) { return mins(n / 60); }, walk: function (n) { return mins(n); },
    washers: function (n) { return n + " game" + (n === 1 ? "" : "s") + " won"; }, hold: function (n) { return APP ? n + " 30-second plank push press" + (n === 1 ? "" : "es") : n + " 30-second hold" + (n === 1 ? "" : "s"); },
    steps10k: function (n) { return Number(n).toLocaleString("en-US") + " steps in a day"; },
    limbo: function (n) { return n + " set" + (n === 1 ? "" : "s"); },
    limboPr: function (n) { return n + " record" + (n === 1 ? "" : "s"); },
    pr: function (n) { return n + " personal record" + (n === 1 ? "" : "s"); },
    breath: function (n) { return n + " minute" + (n === 1 ? "" : "s") + " of Breath Equity"; } };
  var OF = { pushups: "", squats: "", plank: " of plank", tut: " of TUT", walk: " of walking", hold: "", steps10k: "" };
  // Display lines built from RATES so the page always matches the earn math.
  // Earn rates: nine lines, one tile each (2 columns on phones, 4 on wide screens), built from RATES so they match the earn math.
  // Owner wording (Nov 16): "One set of 10 Gyatt Squats = 1 ZAB" (no daily cap, zab-earn.js NO_DAY_CAP), "4 ZAB for 10,000 steps"
  // (once per Eastern day), "1 ZAB for a 60-second plank" (once per set). Plank push press = the 30-second top hold (RATES.hold).
  function rateLines() {
    var one = function (k) { var r = RATES[k]; return UNIT[k](r.per) + OF[k] + " = " + ZC.fmtZab(r.zab || 1) + " ZAB"; };
    return [one("pushups"),
      ZC.fmtZab(RATES.plank.zab || 1) + " ZAB for a " + RATES.plank.per + "-second plank",
      ZC.fmtZab(RATES.plankTut.zab || 1) + " ZAB for an " + RATES.plankTut.per + "-second plank TUT",
      one("tut"), one("walk"),
      "One set of " + RATES.squats.per + " Gyatt Squats = " + ZC.fmtZab(RATES.squats.zab || 1) + " ZAB",
      ZC.fmtZab(RATES.steps10k.zab) + " ZAB for " + RATES.steps10k.per.toLocaleString("en-US") + " steps",
      "Won Zashers game = " + ZC.fmtZab(RATES.washers.zab || 1) + " ZAB",
      "30-second plank push press = " + ZC.fmtZab(RATES.hold.zab) + " ZAB bonus",
      "Breath Equity: 2 minutes = 1 ZAB, 5 minutes = 3 ZAB"];
  }
  function txLine(t) {
    t = t || {};
    var src = LABEL[t.source] || String(t.source || "?"), q = Number(t.qty) || 0;
    var c = t.createdAt, d = c && typeof c.toDate === "function" ? c.toDate() : (c instanceof Date ? c : null);
    var amt = Number(t.amount) || 0, when = d ? d.toLocaleString() : "just now";
    // Battle bets (server-written): stake is negative, win / refund positive.
    if (t.source === "wager") {
      var g = WAGER_GAME[t.game] || "Battle", w = WAGER_TYPE[t.type] || "Battle wager";
      return { source: w, amount: (amt < 0 ? "−" : "+") + ZC.fmtZab(Math.abs(amt)), qty: g + (t.code ? " " + t.code : ""), when: when };
    }
    // Player-to-player sends (server-written by netlify/functions/zab-send): names only, never emails.
    if (t.source === "transfer") {
      var who = holderName({ name: t.type === "send" ? t.toName : t.fromName, uid: t.type === "send" ? t.to : t.from });
      return { source: t.type === "send" ? "Sent" : "Received", amount: (amt < 0 ? "−" : "+") + ZC.fmtZab(Math.abs(amt)), qty: (t.type === "send" ? "to " : "from ") + who, when: when };
    }
    return { source: src, amount: (amt < 0 ? "−" + ZC.fmtZab(Math.abs(amt)) : "+" + ZC.fmtZab(amt)), qty: UNIT[t.source] ? UNIT[t.source](q) : q + " " + (t.units || ""), when: when };
  }
  function txRowsHtml(list, esc) {
    if (!list || !list.length) return '<tr><td colspan="4">No <span class="zab"><span class="za-gold">ZA</span><svg class="zab-ring" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2.6"/><circle cx="12" cy="12" r="3.6" fill="none" stroke="currentColor" stroke-width="2.6"/></svg></span> earned yet. Finish a set, plank or walk to earn your first.</td></tr>';
    return list.map(function (t) { var l = txLine(t); return "<tr><td>" + esc(l.source) + "</td><td>" + esc(l.amount) + (ZC ? " " + ZC.html("ZAB") : " ZAB") + "</td><td>" + esc(l.qty) + "</td><td>" + esc(l.when) + "</td></tr>"; }).join("");
  }
  // Header badge when signed in: "<n> ZAB (ring)" (no name, so nothing to leak); signed out: "Sign in".
  function badgeParts(name, balance, maxName) {
    maxName = maxName || 16;
    var n = String(name || "").trim();
    if (!n || /\S+@\S+\.\S+/.test(n)) n = "Player";
    if (n.length > maxName) n = n.slice(0, maxName - 1).trim() + "\u2026";
    return { name: n, amount: ZC.fmtZab(Math.max(0, Number(balance) || 0)) };
  }
  // Public "Top ZAB" mirror: zabBoard/{uid} = { uid, name, total, updatedAt } (name = leaderboard publicName,
  // never an email; total = the owner's users/{uid}.zabBalance, enforced by rules). Written best-effort, outside the
  // award transaction, so earning never depends on it.
  function boardEntry(uid, name, total) {
    var n = badgeParts(name, total, 40).name;
    return { uid: String(uid), name: n, total: ZC.roundZab(Math.max(0, Number(total) || 0)) };
  }
  // "Bank of Zabba \u2013 Top ZAB: Zab \u00b7 12 ZAB" (the ring is added by ZabCurrency) or null (hide) when there is no usable entry.
  function topLine(entry) {
    if (!entry || !(Number(entry.total) > 0)) return null;
    var p = badgeParts(entry.name, entry.total, 24), t = Number(entry.total);
    return "Bank of Zabba \u2013 Top ZAB: " + p.name + " \u00b7 " + ZC.fmtZab(t) + " ZAB";
  }
  // ---- "ZAB Holders" scoreboard (top 10 from the zabBoard mirror: { uid, name, total, updatedAt }; the name was
  // written as a leaderboard name, never an email, and the rules forbid '@'). Pure view logic, no DOM.
  // Safe name: trimmed, never an email-looking or empty value (fallback "Zabba #1234", stable per uid), long names cut.
  function holderName(entry, maxLen) {
    maxLen = maxLen || 24;
    var e = entry || {}, n = String(e.name == null ? "" : e.name).replace(/\s+/g, " ").trim();
    if (!n || n.indexOf("@") >= 0 || (/\S+\.\S+/.test(n) && /\.(com|net|org|io|co|me)\b/i.test(n))) {
      var h = 0, id = String(e.uid || e.id || n || "");
      for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 10000;
      return "Zabba #" + (1000 + h % 9000);
    }
    var chars = Array.from(n);
    return chars.length > maxLen ? chars.slice(0, maxLen - 1).join("").trim() + "\u2026" : n;
  }
  // Top `max` holders with a balance above zero. Sorted by balance (high first), ties by name then uid so the order is
  // stable. Ties share a rank (1, 1, 3). Top three ranks are flagged for highlighting. `me` = the viewer's uid.
  function holdersView(entries, me, max) {
    max = max || 10;
    var rows = (entries || []).filter(function (e) { return e && Number(e.total) > 0; }).map(function (e) {
      return { uid: String(e.uid || e.id || ""), name: holderName(e), total: ZC.roundZab(Number(e.total)) };
    });
    rows.sort(function (a, b) {
      return b.total - a.total || (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0) || (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0);
    });
    rows = rows.slice(0, max);
    rows.forEach(function (r, i) { r.rank = i && rows[i - 1].total === r.total ? rows[i - 1].rank : i + 1; r.top = r.rank <= 3; r.me = !!me && r.uid === me; });
    return rows;
  }
  var HOLDER_NOTE = { loading: "Loading the ZAB holders\u2026", empty: "No ZAB holders on the board yet. Earn some ZAB and be the first.", error: "Couldn\u2019t load the ZAB holders right now. Try again in a moment.", signedout: "Sign in to see the ZAB holders." };
  // state: "loading" | "empty" | "error" | "signedout" | "ok" (rows from holdersView).
  function holdersHtml(state, rows, esc) {
    esc = esc || function (x) { return String(x).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    if (state !== "ok" || !rows || !rows.length) return '<p class="zt-h-note" data-state="' + (state === "ok" ? "empty" : state) + '">' + (ZC && ZC.html ? ZC.html(HOLDER_NOTE[state === "ok" ? "empty" : state] || HOLDER_NOTE.error) : esc(HOLDER_NOTE[state === "ok" ? "empty" : state] || HOLDER_NOTE.error)) + "</p>";
    return '<ol class="zt-holders">' + rows.map(function (r) {
      return '<li class="zt-h' + (r.top ? " zt-top zt-r" + r.rank : "") + (r.me ? " zt-me" : "") + '"><span class="zt-h-rank" aria-label="Rank ' + r.rank + '">' + r.rank + '</span>' +
        '<span class="zt-h-name">' + esc(r.name) + (r.me ? ' <em class="zt-h-you">you</em>' : "") + '</span>' +
        '<span class="zt-h-bal">' + esc(ZC.fmtZab(r.total)) + (ZC ? " " + ZC.html("ZAB") : " ZAB") + "</span></li>";
    }).join("") + "</ol>";
  }
  var api = { tenKEarn: tenKEarn, holderName: holderName, holdersView: holdersView, holdersHtml: holdersHtml, boardEntry: boardEntry, topLine: topLine, badgeParts: badgeParts, rateLines: rateLines, txLine: txLine, txRowsHtml: txRowsHtml, RATES: RATES, qtyFrom: qtyFrom, zabFor: zabFor, txId: txId, newSetId: newSetId, buildEarn: buildEarn, washersWinEarn: washersWinEarn, validEarn: validEarn,
    profileFrom: profileFrom, ensureProfile: ensureProfile, award: award, claimEarn: claimEarn, nameWithSuffix: nameWithSuffix, flushClaims: flushClaims, readClaims: readClaims, CLAIM_KEY: CLAIM_KEY, earnAndQueue: earnAndQueue, flush: flush, readQ: readQ, PENDING_KEY: PENDING_KEY, CLAIM_SOURCES: CLAIM_SOURCES, breathZabFor: breathZabFor };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ZabBalance = api;
})(typeof window !== "undefined" ? window : this);
