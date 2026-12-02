// Emulator check of the limboBattles/{code} rules (Gyatt Limbo Squat Battles). Needs @firebase/rules-unit-testing + firebase + Java;
// run from a scratch dir that has them installed and a firebase.json with the firestore emulator on port 8091:
//   firebase emulators:exec --only firestore --project demo-limbo "node <repo>/test/rules-emulator/limbo-battles.rules.mjs"
// (not part of npm test: it needs the emulator). 96 checks.
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp, Timestamp, deleteField } from 'firebase/firestore';
import fs from 'fs';
const env = await initializeTestEnvironment({ projectId: 'demo-limbo', firestore: { rules: fs.readFileSync(process.argv[2] || new URL('../../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8091 } });
const db = (u) => u ? env.authenticatedContext(u).firestore() : env.unauthenticatedContext().firestore();
let pass = 0, fail = 0;
const ok = async (n, p) => { try { await assertSucceeds(p); pass++; console.log('PASS', n); } catch (e) { fail++; console.log('FAIL', n, '[expected allow]', String(e.message).slice(0, 120)); } };
const no = async (n, p) => { try { await assertFails(p); pass++; console.log('PASS', n); } catch (e) { fail++; console.log('FAIL', n, '[expected deny, was allowed]'); } };
const seed = (path, data) => env.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), path), data));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const TS = serverTimestamp(), now = () => Date.now();
const T = (ms) => Timestamp.fromMillis(ms);
const seat = (nm, extra) => Object.assign({ name: nm, ready: false, joinedAt: T(now() - 60000) }, extra || {});
const room = (code, o) => Object.assign({ code, createdBy: 'A', status: 'waiting', startAt: null, createdAt: T(now() - 60000), players: { A: seat('A'), B: seat('B') } }, o || {});
const R = (c) => 'limboBattles/' + c;
const live = (code, extra, a, b) => seed(R(code), room(code, Object.assign({ status: 'live', startAt: now() - 5000, players: { A: seat('A', Object.assign({ ready: true }, a || {})), B: seat('B', Object.assign({ ready: true }, b || {})) } }, extra || {})));

// ---- create ----
const fresh = (code, uid, o) => Object.assign({ code, createdBy: uid, status: 'waiting', startAt: null, createdAt: TS, players: { [uid]: { name: uid, ready: false, joinedAt: TS } } }, o || {});
await ok('owner can create a room', setDoc(doc(db('A'), R('K7QX')), fresh('K7QX', 'A')));
await no('signed-out cannot create', setDoc(doc(db(), R('K7Q2')), fresh('K7Q2', 'A')));
await no('create with bad code (0/O) denied', setDoc(doc(db('A'), R('K0QX')), fresh('K0QX', 'A')));
await no('create as someone else denied', setDoc(doc(db('B'), R('K7Q3')), fresh('K7Q3', 'A')));
await no('create with a stake denied', setDoc(doc(db('A'), R('K7Q4')), fresh('K7Q4', 'A', { stake: 5 })));
await no('create with any extra field denied', setDoc(doc(db('A'), R('K7Q5')), fresh('K7Q5', 'A', { winnerUid: 'A' })));
await no('create already ready denied', setDoc(doc(db('A'), R('K7Q6')), fresh('K7Q6', 'A', { players: { A: { name: 'A', ready: true, joinedAt: TS } } })));
await no('create already live denied', setDoc(doc(db('A'), R('K7Q7')), fresh('K7Q7', 'A', { status: 'live' })));
await no('create with seat result fields denied', setDoc(doc(db('A'), R('K7Q8')), fresh('K7Q8', 'A', { players: { A: { name: 'A', ready: false, joinedAt: TS, holdMs: 5 } } })));
await ok('signed-in can read', getDoc(doc(db('C'), R('K7QX'))));
await no('signed-out cannot read', getDoc(doc(db(), R('K7QX'))));
await no('delete denied', deleteDoc(doc(db('A'), R('K7QX'))));
await no('overwrite of an open room by another user denied', setDoc(doc(db('B'), R('K7QX')), fresh('K7QX', 'B')));

// ---- join / ready ----
await ok('second player joins', updateDoc(doc(db('B'), R('K7QX')), { 'players.B': { name: 'B', ready: false, joinedAt: TS } }));
await no('third player cannot join', updateDoc(doc(db('C'), R('K7QX')), { 'players.C': { name: 'C', ready: false, joinedAt: TS } }));
await no('non-player cannot set ready on a seat', updateDoc(doc(db('C'), R('K7QX')), { 'players.A.ready': true }));
await no('B cannot set A ready', updateDoc(doc(db('B'), R('K7QX')), { 'players.A.ready': true }));
await no('non-player cannot start/finish', updateDoc(doc(db('C'), R('K7QX')), { status: 'live', startAt: now() + 3000 }));
await no('cannot start before both ready', updateDoc(doc(db('A'), R('K7QX')), { status: 'live', startAt: now() + 3000 }));
await ok('A ready', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.ready': true }));
await ok('B ready', updateDoc(doc(db('B'), R('K7QX')), { 'players.B.ready': true }));
await no('stake cannot be added later', updateDoc(doc(db('A'), R('K7QX')), { stake: 5 }));
await no('start with startAt in the past denied', updateDoc(doc(db('A'), R('K7QX')), { status: 'live', startAt: now() - 1000 }));
await no('start with startAt > 15 s away denied', updateDoc(doc(db('A'), R('K7QX')), { status: 'live', startAt: now() + 20000 }));
await no('start with stake alongside denied', updateDoc(doc(db('A'), R('K7QX')), { status: 'live', startAt: now() + 3000, stake: 3 }));
await no('start straight to done denied', updateDoc(doc(db('A'), R('K7QX')), { status: 'done', startAt: now() + 3000 }));
await no('countdown status no longer exists', updateDoc(doc(db('A'), R('K7QX')), { status: 'countdown', startAt: now() + 3000 }));
await ok('either player starts: both ready -> live with shared startAt', updateDoc(doc(db('B'), R('K7QX')), { status: 'live', startAt: now() + 3000 }));
await no('start cannot be rewritten (already live)', updateDoc(doc(db('A'), R('K7QX')), { status: 'live', startAt: now() + 4000 }));
await no('ready cannot be toggled after start', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.ready': false }));
await ok('heartbeat seenAt = server time', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.seenAt': TS }));
await no('heartbeat with a client time denied', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.seenAt': T(now()) }));
await no('hold published before Go denied', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.holdMs': 500 }));
await wait(3300);
await ok('A publishes a running hold (0.5 s)', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.holdMs': 300, 'players.A.deepest': 0.62 }));
await no('hold cannot run ahead of the shared clock', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.holdMs': 60000 }));
await no('hold cannot go backwards', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.holdMs': 100 }));
await no('hold must be a whole number of ms', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.holdMs': 310.5 }));
await no('depth cannot go backwards', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.deepest': 0.4 }));
await no('depth above 5 denied', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.deepest': 9 }));
await no('A cannot write B hold', updateDoc(doc(db('A'), R('K7QX')), { 'players.B.holdMs': 100 }));
await no('non-player cannot write a hold', updateDoc(doc(db('C'), R('K7QX')), { 'players.A.holdMs': 200 }));
await no('stopped without stopReason denied', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.stopped': true, 'players.A.stoppedAt': TS }));
await no('stopped with bad reason denied', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.stopped': true, 'players.A.stopReason': 'cheat', 'players.A.stoppedAt': TS }));
await no('stopped=false denied', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.stopped': false }));
await no('stoppedAt must be server time', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.stopped': true, 'players.A.stopReason': 'over', 'players.A.stoppedAt': T(now()) }));
await no('extra seat field denied (stake)', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.stake': 2 }));
await no('extra seat field denied (result)', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.result': { x: 1 } }));
await no('done not allowed before clocks stop', updateDoc(doc(db('A'), R('K7QX')), { status: 'done', loserUid: 'B', winnerUid: 'A', loseReason: 'clock', endedAt: TS }));
await ok('A stops for good (write-once result)', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.holdMs': 320, 'players.A.stopped': true, 'players.A.stopReason': 'over', 'players.A.stoppedAt': TS }));
await no('stopped seat cannot change holdMs', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.holdMs': 900 }));
await no('stopped seat cannot change depth', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.deepest': 1.2 }));
await no('stopped seat cannot change stopReason', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.stopReason': 'frame' }));
await no('stopped seat cannot unstop', updateDoc(doc(db('A'), R('K7QX')), { 'players.A.stopped': deleteField() }));
await no('done while the other clock may still catch up denied', updateDoc(doc(db('B'), R('K7QX')), { status: 'done', loserUid: 'A', winnerUid: 'B', loseReason: 'clock', endedAt: TS }));
await ok('B runs ahead of the stopped clock', updateDoc(doc(db('B'), R('K7QX')), { 'players.B.holdMs': 900, 'players.B.deepest': 0.5 }));
await no('done with the wrong loser denied', updateDoc(doc(db('B'), R('K7QX')), { status: 'done', loserUid: 'B', winnerUid: 'A', loseReason: 'clock', endedAt: TS }));
await no('done as a draw denied (not level)', updateDoc(doc(db('B'), R('K7QX')), { status: 'done', loseReason: 'draw', endedAt: TS }));
await no('done by a non-player denied', updateDoc(doc(db('C'), R('K7QX')), { status: 'done', loserUid: 'A', winnerUid: 'B', loseReason: 'clock', endedAt: TS }));
await no('done with a client endedAt denied', updateDoc(doc(db('B'), R('K7QX')), { status: 'done', loserUid: 'A', winnerUid: 'B', loseReason: 'clock', endedAt: T(now()) }));
await no('done with a stake field denied', updateDoc(doc(db('B'), R('K7QX')), { status: 'done', loserUid: 'A', winnerUid: 'B', loseReason: 'clock', endedAt: TS, stake: 1 }));
await ok('done: stopped clock loses once the other is >0.5 s ahead', updateDoc(doc(db('B'), R('K7QX')), { status: 'done', loserUid: 'A', winnerUid: 'B', loseReason: 'clock', endedAt: TS }));
await no('nothing changes after done (seat)', updateDoc(doc(db('B'), R('K7QX')), { 'players.B.holdMs': 1000 }));
await no('nothing changes after done (winner)', updateDoc(doc(db('A'), R('K7QX')), { winnerUid: 'A', loserUid: 'B' }));
await ok('rematch pointer after done', updateDoc(doc(db('A'), R('K7QX')), { rematchCode: 'M4TC', rematchBy: 'A' }));
await no('bad rematch code denied', updateDoc(doc(db('B'), R('K7QX')), { rematchCode: 'x', rematchBy: 'B' }));
await ok('a done code can be reused as a new room', setDoc(doc(db('C'), R('K7QX')), fresh('K7QX', 'C')));

// ---- both stopped: longer hold wins / tie-break by depth / draw ----
await live('L001', {}, { holdMs: 4000, deepest: 0.7, stopped: true, stopReason: 'over', stoppedAt: T(now() - 1000) }, { holdMs: 3000, deepest: 0.9, stopped: true, stopReason: 'frame', stoppedAt: T(now() - 900) });
await no('both stopped: shorter hold cannot be winner', updateDoc(doc(db('A'), R('L001')), { status: 'done', loserUid: 'A', winnerUid: 'B', loseReason: 'clock', endedAt: TS }));
await ok('both stopped: longer hold wins', updateDoc(doc(db('B'), R('L001')), { status: 'done', loserUid: 'B', winnerUid: 'A', loseReason: 'clock', endedAt: TS }));
await live('L002', {}, { holdMs: 4000, deepest: 0.7, stopped: true, stopReason: 'over', stoppedAt: T(now() - 1000) }, { holdMs: 3800, deepest: 0.9, stopped: true, stopReason: 'over', stoppedAt: T(now() - 900) });
await no('within 0.5 s: deeper must win (A shallower)', updateDoc(doc(db('A'), R('L002')), { status: 'done', loserUid: 'B', winnerUid: 'A', loseReason: 'clock', endedAt: TS }));
await ok('within 0.5 s: deeper wins', updateDoc(doc(db('A'), R('L002')), { status: 'done', loserUid: 'A', winnerUid: 'B', loseReason: 'clock', endedAt: TS }));
await live('L003', {}, { holdMs: 4000, deepest: 0.7, stopped: true, stopReason: 'over', stoppedAt: T(now() - 1000) }, { holdMs: 3800, deepest: 0.7, stopped: true, stopReason: 'over', stoppedAt: T(now() - 900) });
await no('level clocks cannot name a winner', updateDoc(doc(db('A'), R('L003')), { status: 'done', loserUid: 'B', winnerUid: 'A', loseReason: 'clock', endedAt: TS }));
await ok('level clocks, same depth: draw', updateDoc(doc(db('A'), R('L003')), { status: 'done', loseReason: 'draw', endedAt: TS }));
await live('L004', {}, { holdMs: 4000, deepest: 0.7, stopped: true, stopReason: 'over', stoppedAt: T(now() - 1000) }, { holdMs: 1000, deepest: 0.7, stopped: true, stopReason: 'over', stoppedAt: T(now() - 900) });
await no('clear result cannot be recorded as a draw', updateDoc(doc(db('A'), R('L004')), { status: 'done', loseReason: 'draw', endedAt: TS }));

// ---- forfeit: left / silence ----
await live('L010', {});
await ok('A leaves the live match (leftAt = server time)', updateDoc(doc(db('A'), R('L010')), { 'players.A.leftAt': TS }));
await no('leftAt with a client time denied', updateDoc(doc(db('B'), R('L010')), { 'players.B.leftAt': T(now()) }));
await no('left: wrong winner denied', updateDoc(doc(db('B'), R('L010')), { status: 'done', loserUid: 'B', winnerUid: 'A', loseReason: 'left', endedAt: TS }));
await ok('left: the player who stayed wins', updateDoc(doc(db('B'), R('L010')), { status: 'done', loserUid: 'A', winnerUid: 'B', loseReason: 'left', endedAt: TS }));
await live('L011', {});
await no('left forfeit without leftAt denied', updateDoc(doc(db('B'), R('L011')), { status: 'done', loserUid: 'A', winnerUid: 'B', loseReason: 'left', endedAt: TS }));
await no('gone forfeit without claimGone denied', updateDoc(doc(db('B'), R('L011')), { status: 'done', loserUid: 'A', winnerUid: 'B', loseReason: 'gone', endedAt: TS }));
await no('claimGone while the opponent is recent denied', updateDoc(doc(db('B'), R('L011')), { 'players.B.claimGone': true }));
await seed(R('L012'), room('L012', { status: 'live', startAt: now() - 40000, players: { A: seat('A', { ready: true, seenAt: T(now() - 35000) }), B: seat('B', { ready: true, seenAt: T(now() - 2000) }) } }));
await ok('claimGone when the opponent has been silent > 30 s', updateDoc(doc(db('B'), R('L012')), { 'players.B.claimGone': true }));
await no('claimGone on the opponent seat denied', updateDoc(doc(db('B'), R('L012')), { 'players.A.claimGone': true }));
await no('gone forfeit: wrong direction denied', updateDoc(doc(db('A'), R('L012')), { status: 'done', loserUid: 'B', winnerUid: 'A', loseReason: 'gone', endedAt: TS }));
await ok('gone forfeit: the silent player loses', updateDoc(doc(db('A'), R('L012')), { status: 'done', loserUid: 'A', winnerUid: 'B', loseReason: 'gone', endedAt: TS }).catch(() => updateDoc(doc(db('B'), R('L012')), { status: 'done', loserUid: 'A', winnerUid: 'B', loseReason: 'gone', endedAt: TS })));
await seed(R('L013'), room('L013', { status: 'live', startAt: now() - 40000, players: { A: seat('A', { ready: true, seenAt: T(now() - 35000), holdMs: 100, deepest: 0.5, stopped: true, stopReason: 'over', stoppedAt: T(now() - 38000) }), B: seat('B', { ready: true }) } }));
await no('claimGone against a seat that already stopped denied', updateDoc(doc(db('B'), R('L013')), { 'players.B.claimGone': true }));

// ---- waiting room edges ----
await seed(R('W001'), room('W001', { players: { A: seat('A', { ready: true }) } }));
await ok('seat can leave a waiting room (free own seat)', updateDoc(doc(db('A'), R('W001')), { 'players.A': deleteField(), status: 'abandoned' }));
await seed(R('W002'), room('W002', { createdAt: T(now() - 31 * 60000), players: { A: seat('A') } }));
await no('cannot join an expired room', updateDoc(doc(db('B'), R('W002')), { 'players.B': { name: 'B', ready: false, joinedAt: TS } }));
await ok('expired room code can be reused', setDoc(doc(db('B'), R('W002')), fresh('W002', 'B')));
await seed(R('W003'), room('W003'));
await no('cannot write hold in a waiting room', updateDoc(doc(db('A'), R('W003')), { 'players.A.holdMs': 0 }));
await no('name over 40 chars denied on join', updateDoc(doc(db('C'), R('W003')), { 'players.C': { name: 'x'.repeat(41), ready: false, joinedAt: TS } }));

// ---- other collections unaffected ----
await ok('tutBattles create still allowed', setDoc(doc(db('A'), 'tutBattles/TT22'), { code: 'TT22', createdBy: 'A', status: 'waiting', startAt: null, createdAt: TS, players: { A: { name: 'A', ready: false, joinedAt: TS } } }));
await ok('tutBattles join still allowed', updateDoc(doc(db('B'), 'tutBattles/TT22'), { 'players.B': { name: 'B', ready: false, joinedAt: TS } }));
await no('tutBattles seat cannot take limbo fields', updateDoc(doc(db('A'), 'tutBattles/TT22'), { 'players.A.holdMs': 3 }));
await ok('washersBattles create still allowed', setDoc(doc(db('A'), 'washersBattles/WW22'), { code: 'WW22', createdBy: 'A', status: 'waiting', startAt: null, createdAt: TS, players: { A: { name: 'A', ready: false, joinedAt: TS } } }));
await no('limboBattleStats (not added): client write denied', setDoc(doc(db('A'), 'limboBattleStats/A'), { uid: 'A' }));
await no('unknown collection still denied', setDoc(doc(db('A'), 'limboBattlesX/A'), { a: 1 }));
console.log(`\n${pass} passed, ${fail} failed`);
await env.cleanup();
process.exit(fail ? 1 : 0);
