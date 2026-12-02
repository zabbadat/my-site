// Runs the REAL client modules (battle-rooms.js controller + limbo-battle.js room writes + battle-presence.js) against the Firestore
// emulator with the repo's firestore.rules, as two signed-in players (A, B) and an outsider (C). Same adapter as index.html mkBattleFs.
//   firebase emulators:exec --only firestore --project demo-limbo "node <repo>/test/rules-emulator/limbo-battles.client.mjs"
// (emulator on port 8091; needs @firebase/rules-unit-testing + firebase installed in the scratch dir; not part of npm test)
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, updateDoc, onSnapshot, runTransaction, serverTimestamp, deleteField } from 'firebase/firestore';
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const root = new URL('../../', import.meta.url).pathname;
const BR = require(root + 'battle-rooms.js'), L = require(root + 'limbo-battle.js'), PR = require(root + 'battle-presence.js');
const env = await initializeTestEnvironment({ projectId: 'demo-limbo', firestore: { rules: fs.readFileSync(root + 'firestore.rules', 'utf8'), host: '127.0.0.1', port: 8091 } });
const mk = (db) => (col) => ({
  del: () => deleteField(),
  tx: (code, fn) => runTransaction(db, async (t) => { const ref = doc(db, col, code); const snap = await t.get(ref); return fn({ get: () => (snap.exists() ? snap.data() : null), set: (d) => t.set(ref, d), update: (p) => t.update(ref, p) }); }),
  update: (code, p) => updateDoc(doc(db, col, code), p),
  watch: (code, cb) => onSnapshot(doc(db, col, code), (d) => cb(d.exists() ? d.data() : null), () => cb(null)),
  ts: () => serverTimestamp(),
  toMs: (v) => (v && v.toMillis ? v.toMillis() : typeof v === 'number' ? v : null),
});
let pass = 0, fail = 0; const check = (n, ok, why) => { (ok ? pass++ : fail++); console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : why || ''); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fsA = mk(env.authenticatedContext('A').firestore())('limboBattles'), fsB = mk(env.authenticatedContext('B').firestore())('limboBattles'), fsC = mk(env.authenticatedContext('C').firestore())('limboBattles');
const mkCtl = (f) => BR.controller(f, { leadMs: 3000, startStatus: 'live' });
const A = mkCtl(fsA), B = mkCtl(fsB), C = mkCtl(fsC);
const read = (f, code) => f.tx(code, (t) => t.get());
const tryp = async (p) => { try { return { ok: await p }; } catch (e) { return { err: e }; } };

// ---- a full match: create, join, third refused, ready, shared start, holds, stop, settle, rematch ----
const code = await A.createRoom({ uid: 'A', name: 'Ann' });
check('A creates a room (client createRoom)', /^[A-HJ-NP-Z2-9]{4}$/.test(code));
await B.joinRoom(code, { uid: 'B', name: 'Bo' });
let r = await read(fsA, code);
check('B joins (client joinRoom): two seats', Object.keys(r.players).sort().join() === 'A,B');
const third = await tryp(C.joinRoom(code, { uid: 'C', name: 'Cy' }));
check('third player cannot join', !!third.err);
const out = await tryp(fsC.update(code, { ['players.A.ready']: true }));
check('outsider cannot write a seat', !!out.err);
await A.setReady(code, { uid: 'A' }, true); await B.setReady(code, { uid: 'B' }, true);
r = await read(fsA, code);
check('both ready: room is live with one shared startAt (client maybeStart)', r.status === 'live' && Number.isInteger(r.startAt), JSON.stringify(r).slice(0, 200));
const hb = await tryp(PR.heartbeat(fsA, code, 'A'));
check('heartbeat (battle-presence.js) accepted', !hb.err, hb.err && hb.err.message);
check('claimGone refused while the opponent is fresh', (await tryp(L.claimGone(fsA, code, 'A', Date.now()))).ok === false);
const early = await tryp(L.publishHold(fsA, code, 'A', { holdMs: 1500, deepest: 0.6 }));
check('a hold written before Go is refused by the rules', !!early.err);
await wait(Math.max(0, r.startAt - Date.now()) + 2500);
const h1 = await tryp(L.publishHold(fsA, code, 'A', { holdMs: 1500, deepest: 0.6 }));
check('A publishes a running hold after Go', !h1.err, h1.err && h1.err.message);
const ahead = await tryp(L.publishHold(fsA, code, 'A', { holdMs: 60000, deepest: 0.6 }));
check('a hold ahead of the shared clock is refused', !!ahead.err);
const s1 = await tryp(L.publishStop(fsA, code, 'A', { holdMs: 1800, deepest: 0.65, stopReason: 'over' }));
check('A stops for good (publishStop)', !s1.err, s1.err && s1.err.message);
const s2 = await tryp(L.publishHold(fsA, code, 'A', { holdMs: 2200, deepest: 0.7 }));
check('a stopped clock cannot be changed', !!s2.err);
r = await read(fsB, code);
check('decide(): nothing yet (B not ahead by > 0.5 s)', L.decide(r) == null && (await L.endRoom(fsB, code)) === false);
const h2 = await tryp(L.publishHold(fsB, code, 'B', { holdMs: 2600, deepest: 0.5 }));
check('B publishes a running hold', !h2.err, h2.err && h2.err.message);
r = await read(fsB, code);
check('decide(): B is more than 0.5 s ahead of the stopped clock', L.decide(r) && L.decide(r).winnerUid === 'B');
const wrong = await tryp(fsA.update(code, { status: 'done', loseReason: 'clock', loserUid: 'B', winnerUid: 'A', endedAt: serverTimestamp() }));
check('writing the wrong winner is refused', !!wrong.err);
const done = await tryp(Promise.allSettled([L.endRoom(fsA, code), L.endRoom(fsB, code)]).then((x) => { if (!x.some((y) => y.status === 'fulfilled' && y.value === 'done')) throw new Error('no write landed: ' + JSON.stringify(x.map((y) => y.status === 'fulfilled' ? y.value : String(y.reason)))); return x; }));
r = await read(fsA, code);
check('both phones settle: room done, B wins on the clock (one write lands; the racing second one is refused or a no-op, both are fine)', !done.err && r.status === 'done' && r.winnerUid === 'B' && r.loserUid === 'A' && r.loseReason === 'clock', JSON.stringify(done.err && done.err.message));
check('nothing changes after done', !!(await tryp(L.publishHold(fsB, code, 'B', { holdMs: 2900, deepest: 0.5 }))).err);
const code2 = await A.createRoom({ uid: 'A', name: 'Ann' });
const rm = await tryp(fsA.update(code, { rematchCode: code2, rematchBy: 'A' }));
check('rematch pointer written, rematch room created and joined', !rm.err && (await B.joinRoom(code2, { uid: 'B', name: 'Bo' })) === code2, rm.err && rm.err.message);

// ---- draw ----
const d = await A.createRoom({ uid: 'A', name: 'Ann' }); await B.joinRoom(d, { uid: 'B', name: 'Bo' });
await A.setReady(d, { uid: 'A' }, true); await B.setReady(d, { uid: 'B' }, true);
let dr = await read(fsA, d); await wait(Math.max(0, dr.startAt - Date.now()) + 2200);
await L.publishStop(fsA, d, 'A', { holdMs: 1500, deepest: 0.6, stopReason: 'frame' });
await L.publishStop(fsB, d, 'B', { holdMs: 1700, deepest: 0.6, stopReason: 'over' });
check('both stopped within 0.5 s, same depth: draw is accepted', (await L.endRoom(fsA, d)) === 'draw' && (await read(fsA, d)).loseReason === 'draw');

// ---- leave = forfeit ----
const l = await A.createRoom({ uid: 'A', name: 'Ann' }); await B.joinRoom(l, { uid: 'B', name: 'Bo' });
await A.setReady(l, { uid: 'A' }, true); await B.setReady(l, { uid: 'B' }, true);
await A.leave(l, { uid: 'A' });
check('leaving a live match records leftAt; the stayer wins by forfeit', (await L.endRoom(fsB, l)) === 'forfeit' && (await read(fsB, l)).winnerUid === 'B' && (await read(fsB, l)).loseReason === 'left');

// ---- waiting room: a seat can leave, the room abandons ----
const w = await A.createRoom({ uid: 'A', name: 'Ann' });
check('leaving a waiting room abandons it', (await A.leave(w, { uid: 'A' })) === 'abandoned' && (await read(fsA, w)).status === 'abandoned');
console.log(`\n${pass} passed, ${fail} failed`);
await env.cleanup(); process.exit(fail ? 1 : 0);
