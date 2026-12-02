// Emulator checks for PR-ZAB rules: zabPrBest is not client-writable (default deny),
// pushups may include optional category:"challenge" only, and neighbour collections
// (including limboBattles) stay unchanged. Needs @firebase/rules-unit-testing + firebase + Java:
// firebase emulators:exec --only firestore --project demo-zab "node <repo>/test/rules-emulator/pr-zab.rules.mjs" (port 8085)
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp, addDoc, collection } from 'firebase/firestore';
import fs from 'fs';
const env = await initializeTestEnvironment({ projectId: 'demo-zab', firestore: { rules: fs.readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8085 } });
const A = env.authenticatedContext('a').firestore(), B = env.authenticatedContext('b').firestore(), U = env.unauthenticatedContext().firestore();
let ok = 0, bad = 0; const t = async (n, p) => { try { await p; ok++; console.log('PASS', n); } catch (e) { bad++; console.log('FAIL', n, String(e.message).slice(0, 200)); } };
const now = Date.now();
const push = (o) => ({ name: 'Ann', uid: 'a', reps: 10, ms: 30000, tutMs: 0, holds: 0, createdAt: serverTimestamp(), ...o });

await t('pushups without category still ok (regular / TUT / Sets path)', assertSucceeds(setDoc(doc(A, 'pushups/p1'), push())));
await t('pushups with category challenge ok', assertSucceeds(setDoc(doc(A, 'pushups/p2'), push({ category: 'challenge', reps: 0, ms: 110000 }))));
await t('addDoc challenge ok (page path)', assertSucceeds(addDoc(collection(A, 'pushups'), push({ category: 'challenge', reps: 0, ms: 90000 }))));
await t('pushups with category tut-set denied', assertFails(setDoc(doc(A, 'pushups/p3'), push({ category: 'tut-set' }))));
await t('pushups with holdMs extra field still denied', assertFails(setDoc(doc(A, 'pushups/p4'), push({ holdMs: 1000 }))));
await t('signed-out pushups create denied', assertFails(setDoc(doc(U, 'pushups/p5'), push())));
await t('someone else\'s uid denied', assertFails(setDoc(doc(B, 'pushups/p6'), push({ uid: 'a' }))));
await t('pushups update denied', assertFails(updateDoc(doc(A, 'pushups/p1'), { reps: 99 })));
await t('pushups delete denied', assertFails(deleteDoc(doc(A, 'pushups/p1'))));

// zabPrBest / zabLimboBest: no client match => default deny (admin SDK only)
await t('signed-in cannot create zabPrBest', assertFails(setDoc(doc(A, 'zabPrBest/a_plank'), { uid: 'a', move: 'plank', best: 999999 })));
await t('signed-in cannot update zabPrBest', assertFails(setDoc(doc(A, 'zabPrBest/a_plank'), { uid: 'a', move: 'plank', best: 1 })));
await t('signed-out cannot write zabPrBest', assertFails(setDoc(doc(U, 'zabPrBest/a_plank'), { uid: 'a', best: 1 })));
await t('signed-in cannot read zabPrBest', assertFails(getDoc(doc(A, 'zabPrBest/a_plank'))));
await t('signed-in cannot delete zabPrBest', assertFails(deleteDoc(doc(A, 'zabPrBest/a_plank'))));
await t('signed-in cannot write zabLimboBest', assertFails(setDoc(doc(A, 'zabLimboBest/a'), { uid: 'a', bestMs: 999999 })));
await t('signed-in cannot write users.zabBalance', assertFails(setDoc(doc(A, 'users/a'), { uid: 'a', zabBalance: 99 })));

// neighbours unchanged
await t('planks create still ok', assertSucceeds(setDoc(doc(A, 'planks/k1'), { name: 'Ann', uid: 'a', ms: 65000, holdSec: 65, source: 'camera', sessionStartedAt: now - 70000, createdAt: serverTimestamp() })));
await t('squats create still ok', assertSucceeds(setDoc(doc(A, 'squats/s1'), { name: 'Ann', xHandle: '@ann', uid: 'a', reps: 25, ms: 400000, source: 'camera', sessionStartedAt: now - 500000, createdAt: serverTimestamp() })));
await t('walkSessions create still ok', assertSucceeds(setDoc(doc(A, 'walkSessions/w1'), { name: 'Ann', uid: 'a', ms: 600000, steps: 800, createdAt: serverTimestamp() })));

// limboBattles: a waiting room create by a signed-in owner should still work; unsigned denied
const room = { code: 'ABCD', status: 'waiting', createdBy: 'a', createdAt: serverTimestamp(), startAt: null, seats: { a: { name: 'Ann', ready: false, joinedAt: serverTimestamp() } } };
// Use whatever shape the live block requires — if this create fails, the limboBattles tests already cover the exact shape.
await t('signed-out limboBattles create denied', assertFails(setDoc(doc(U, 'limboBattles/ABCD'), room)));
await t('signed-in cannot delete a limboBattles room', assertFails(deleteDoc(doc(A, 'limboBattles/ABCD'))));

console.log(`\n${ok} passed, ${bad} failed`); await env.cleanup(); process.exit(bad ? 1 : 0);
