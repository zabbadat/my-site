# Proof-clip ZAB rewards (Zabbadat)

Honey-gold ZAB for face-covered Proof Clips on `/prove`. Amounts are tenths, same as the existing ZAB ledger (`zab-currency.js` `roundZab` / `isZab`). Days and weeks follow `et-day.js`: **America/New_York**, Eastern midnight, DST-safe.

This work is staged on a feature branch. It does **not** go live until the owner says fire, QA/Distro, and Check A/B. Publishing `firestore.rules` in the Firebase Console is a separate manual step (Netlify does not deploy rules).

## Reward rules

| Gate / payout | Value |
| --- | --- |
| Minimum clip length | 30 seconds (Record-only and Go live) |
| Face / quality gate | ≥ 70% of frames in MoveNet face-cover mode (`S.frames.cover` / total frames **during that clip**) |
| 30–59 s verified clip | 0.5 ZAB |
| 60 s+ verified clip | 1.0 ZAB |
| Live bonus (Hive wall or YouTube relay, not record-only) | +0.5 ZAB |
| Daily cap | 3.0 ZAB, resets at Eastern midnight |
| Weekly cap | 15.0 ZAB, Eastern week starts Monday 00:00 ET |
| Day 7+ of an active streak | daily cap becomes 4.5 ZAB (1.5×) |
| 3-day streak milestone | +1.0 ZAB once when the streak first reaches 3 |
| 7-day streak milestone | +3.0 ZAB once when the streak first reaches 7 |

A day counts toward the streak when the member finishes at least one clip that passes the duration and face gates, even if the daily or weekly cap then pays 0. Missing an Eastern day resets the streak to 1 on the next qualifying clip. The 1.5× daily cap applies on day 7 and later while the streak stays active.

Clip pay is applied first against the remaining daily and weekly room. The streak milestone is applied next against whatever room is left. All proof-clip ZAB that day (clip + live bonus + streak bonus) counts toward both caps.

Blank, dark, or lens-covered recordings fail the 70% face-cover gate and earn 0 ZAB. They do not advance the streak.

## Firestore schema (Phase 1)

Client-writable, owner-only, bounded. Catch-all deny still covers anything not listed.

```
proveClips/{clipId}
  uid, ms, coverFrames, blanketFrames, faceRatio, live, source ('record'|'hive'|'youtube'), createdAt

proveZaClaims/{clipId}          // same id as the clip; one claim per clip
  uid, clipId, day, week, amount, base, liveBonus, streakBonus, streak,
  reason, qualified, status: 'pending', createdAt

proveZaDay/{uid}_{YYYY-MM-DD}   // Eastern date
  uid, date, earned, clips, updatedAt

proveZaWeek/{uid}_{YYYY-MM-DD}  // Monday of the Eastern week
  uid, week, earned, clips, updatedAt

proveZaStreak/{uid}
  uid, streak, lastDay, best, updatedAt
```

Existing ledger (unchanged, server-only writes):

```
users/{uid}                      { uid, zabBalance (tenths), lastTxId, createdAt, updatedAt }
users/{uid}/zabLedger/{txId}     { uid, type:'earn', source:'proveClip', amount, units:'clips', qty:1, setId, createdAt }
zabBoard/{uid}                   { uid, name, total, updatedAt }
```

Phase 1 `recordClaim` writes the clip, the pending claim, and the counters in **one transaction**. It does **not** raise `zabBalance`. Duplicate clip ids are idempotent.

## Anti-farming

- One claim doc per clip id. A retry returns the stored amount and credits nothing extra.
- Daily and weekly counters only move up, and only with a matching claim in the same batch (`getAfter` in rules).
- Daily cap is 3.0 ZAB, or 4.5 ZAB when `getAfter(proveZaStreak/{uid}).streak >= 7`.
- Weekly cap is 15.0 ZAB.
- Claim `amount` is a tenth, ≥ 0, ≤ 4.5.
- Clip `ms` is 0…12 h. Face ratio is 0…1. Frame counts are non-negative ints.
- Rules cannot compute America/New_York. The client writes `day` / `week` strings; Phase 2 re-derives them from server time and rejects a mismatch.
- Residual Phase 1 risk: a signed-in browser can still post invented clip metrics within those bounds. Caps limit the damage. Phase 2 closes this.

## UI integration

Modular files (safe to merge beside a separate `/prove` UI polish bundle):

- `prove-za-rewards.js` — calculation, Firestore helpers, pill HTML
- `docs/za-proof-clip-rewards.md` — this plan
- `test/prove-za-rewards.test.js` — unit tests

Small hooks only:

- `prove.html` loads `et-day.js`, `zab-currency.js`, `prove-za-rewards.js`; `#clipZaPill` sits on the existing Share/Save card (`#clipBox`); honey-gold `.zab` / `.za-gold` / `.zab-ring` styles match the home page.
- `prove-stream.js` stamps clip start time, clip-scoped face-cover frames, and live vs record-only, then calls `ZabProveZa.onClipReady` when the clip is ready.

The pill shows the amount earned, streak status, or why the clip paid 0 (too short, face gate, daily cap, weekly cap).

## Phase 1 — Firestore client + rules (this branch)

Ready now, still unpublished:

1. Pure engine and unit tests.
2. Client transaction that records claims and counters.
3. Strict rules for the new collections. Client still **cannot** write `zabLedger` or raise `zabBalance`.
4. Share/Save pill.

Go-live checklist for Phase 1 (after fire + QA):

1. Paste `firestore.rules` into Firebase Console → Firestore Database → Rules → Publish  
   (or `firebase deploy --only firestore:rules`).
2. Confirm a signed-in member can create only their own `proveClips` / `proveZaClaims` / counter docs.
3. Confirm a browser still cannot write `users/{uid}/zabLedger` or raise `zabBalance`.

Until those rules are published, the live project's catch-all deny blocks the new writes. The pill can still show the local calculation.

## Phase 2 — server-signed claim verification (later)

Not in this branch:

1. Netlify function (same pattern as `zab-earn.js` / `/.netlify/functions/zab-earn`): verify the Firebase sign-in credential, read `proveClips/{id}` + `proveZaClaims/{id}`, recompute the payout from stored metrics and server Eastern day/week, then in one admin transaction write `zabLedger`, raise `zabBalance`, keep `zabBoard.total` equal, and mark the claim `status: 'credited'`.
2. Rules then freeze client updates on claims (`status` stays `pending` from the client; only admin SDK sets `credited`).
3. Optional later: on-chain smart contract and wallet withdrawal. Out of scope until the owner asks.

Phase 2 helpers already in `prove-za-rewards.js`: `buildLedgerEarn` and `creditLedger` (admin adapter / tests). Browsers must not call `creditLedger`.

## Tests

`node test/prove-za-rewards.test.js` covers duration thresholds (29 / 30 / 59 / 60 s), the 70% face gate, live bonus, daily and weekly caps, Eastern-midnight rollover, 3-day and 7-day streak bonuses, the 1.5× day-7 cap, pill HTML, ledger helper shape, and `firestore.rules` text for the new collections.

Full suite: `npm test`.
