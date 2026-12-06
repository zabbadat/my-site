// Emulator check of the PFP picker rules (bppPics, config/bpp gate, bppReports). Needs @firebase/rules-unit-testing + firebase + Java:
// firebase emulators:exec --only firestore --project demo-zab "node <repo>/test/rules-emulator/bpp.rules.mjs" (port 8085)
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, serverTimestamp, addDoc, collection, writeBatch } from 'firebase/firestore';
import fs from 'fs';
const RULES = process.env.RULES_FILE || new URL('../../firestore.rules', import.meta.url);
const env = await initializeTestEnvironment({ projectId: 'demo-zab', firestore: { rules: fs.readFileSync(RULES, 'utf8'), host: '127.0.0.1', port: 8085 } });
const A = env.authenticatedContext('a').firestore(), B = env.authenticatedContext('b').firestore(), M = env.authenticatedContext('m').firestore(), C = env.authenticatedContext('c').firestore(), D = env.authenticatedContext('d').firestore(), E = env.authenticatedContext('e').firestore(), U = env.unauthenticatedContext().firestore();
let ok = 0, bad = 0; const t = async (n, p) => { try { await p; ok++; console.log('PASS', n); } catch (e) { bad++; console.log('FAIL', n, String(e.message).slice(0, 200)); } };
const png = 'data:image/png;base64,' + 'A'.repeat(41836);
const pic = (o) => ({ data: 'data:image/png;base64,iVBORw0KGgo=', at: serverTimestamp(), ...o });
const admin = (fn) => env.withSecurityRulesDisabled((c) => fn(c.firestore()));
const parent = (fs, uid, choice, n) => setDoc(doc(fs, `bppPics/${uid}`), { choice, updatedAt: serverTimestamp(), n });
const addPic = async (fs, uid, id, extra, nAfter) => {
  const b = writeBatch(fs);
  b.set(doc(fs, `bppPics/${uid}`), { choice: id, updatedAt: serverTimestamp(), n: nAfter });
  b.set(doc(fs, `bppPics/${uid}/pics/${id}`), pic(extra || {}));
  return b.commit();
};
const delPic = async (fs, uid, id, nAfter, choice) => {
  const b = writeBatch(fs);
  b.set(doc(fs, `bppPics/${uid}`), { choice, updatedAt: serverTimestamp(), n: nAfter });
  b.delete(doc(fs, `bppPics/${uid}/pics/${id}`));
  return b.commit();
};
await admin((db) => setDoc(doc(db, 'members/m'), { active: true, status: 'active' }));
// open (no config doc)
await t('open: owner saves a picture', assertSucceeds(addPic(A, 'a', 'uabc1234', null, 1)));
await t('open: picture at the byte cap ok', assertSucceeds(addPic(A, 'a', 'ucap12345', { data: png }, 2)));
await t('open: picture over the byte cap denied', assertFails(addPic(A, 'a', 'ubig12345', { data: png + 'AAAA' }, 3)));
await t('open: jpeg data URL denied (PNG only)', assertFails(addPic(A, 'a', 'ujpg12345', { data: 'data:image/jpeg;base64,AAAA' }, 3)));
await t('open: svg data URL denied', assertFails(addPic(A, 'a', 'usvg12345', { data: 'data:image/svg+xml;base64,AAAA' }, 3)));
await t('open: https URL denied', assertFails(addPic(A, 'a', 'uurl12345', { data: 'https://example.com/x.png' }, 3)));
await t('open: extra field denied', assertFails(addPic(A, 'a', 'uext12345', { hidden: false }, 3)));
await t('open: client timestamp denied', assertFails(addPic(A, 'a', 'uts123456', { at: new Date() }, 3)));
await t('open: bad id denied', assertFails(addPic(A, 'a', 'badid', null, 3)));
await t("open: writing someone else's path denied", assertFails(addPic(B, 'a', 'ub1234567', null, 3)));
await t('open: signed out denied', assertFails(addPic(U, 'a', 'uu1234567', null, 3)));
await t("open: reading someone else's pictures denied", assertFails(getDoc(doc(B, 'bppPics/a/pics/uabc1234'))));
await t('open: owner reads own picture', assertSucceeds(getDoc(doc(A, 'bppPics/a/pics/uabc1234'))));
await t('open: choose own upload', assertSucceeds(parent(A, 'a', 'uabc1234', 2)));
await t('open: choose built-in', assertSucceeds(parent(A, 'a', 'za-honey', 2)));
await t('open: junk choice denied', assertFails(parent(A, 'a', '../evil', 2)));
await t('open: parent without n denied', assertFails(setDoc(doc(A, 'bppPics/a'), { choice: 'za-honey', updatedAt: serverTimestamp() })));
await t('open: create without bumping n denied', assertFails(setDoc(doc(A, 'bppPics/a/pics/unobump1'), pic())));
await t('open: owner deletes own picture', assertSucceeds(delPic(A, 'a', 'ucap12345', 1, 'za-honey')));
await t("open: deleting someone else's picture denied", assertFails(delPic(B, 'a', 'uabc1234', 0, 'za-honey')));
await t('config/bpp readable signed in', assertSucceeds(getDoc(doc(A, 'config/bpp'))));
await t('config/bpp not readable signed out', assertFails(getDoc(doc(U, 'config/bpp'))));
await t('config/bpp not writable from the client', assertFails(setDoc(doc(A, 'config/bpp'), { membersOnly: false })));
// hidden (reported) picture can't be overwritten or deleted (id cannot be reused)
await admin((db) => setDoc(doc(db, 'bppPics/a/pics/uhid12345'), { data: 'data:image/png;base64,AAAA', at: new Date(), hidden: true }));
await t('hidden picture cannot be replaced', assertFails(setDoc(doc(A, 'bppPics/a/pics/uhid12345'), pic())));
await t('hidden picture cannot be deleted by its owner', assertFails(delPic(A, 'a', 'uhid12345', 0, 'za-honey')));
await t('hidden picture id cannot be recreated', assertFails(addPic(A, 'a', 'uhid12345', null, 2)));
// members only ON
await admin((db) => setDoc(doc(db, 'config/bpp'), { membersOnly: true }));
await t('members-only: non-member upload denied', assertFails(addPic(A, 'a', 'unm123456', null, 2)));
await t('members-only: non-member custom choice denied', assertFails(parent(A, 'a', 'uabc1234', 1)));
await t('members-only: non-member built-in choice ok', assertSucceeds(parent(A, 'a', 'zd', 1)));
await t('members-only: non-member can still delete own picture', assertSucceeds(delPic(A, 'a', 'uabc1234', 0, 'zd')));
await admin((db) => setDoc(doc(db, 'config/bpp'), { membersOnly: false }));
await t('prep: non-member saves a custom pick while the gate is open', assertSucceeds(addPic(D, 'd', 'udel12345', null, 1)));
await t('prep: non-member selects that custom pick', assertSucceeds(parent(D, 'd', 'udel12345', 1)));
await admin((db) => setDoc(doc(db, 'config/bpp'), { membersOnly: true }));
await t('members-only: non-member can delete the selected custom picture (pick falls back to a built-in)', assertSucceeds(delPic(D, 'd', 'udel12345', 0, 'zd')));
await admin((db) => setDoc(doc(db, 'config/bpp'), { membersOnly: false }));
await t('prep: two custom pictures with the first one selected', assertSucceeds(addPic(E, 'e', 'udel1aaaa', null, 1)));
await t('prep: second custom picture', assertSucceeds(addPic(E, 'e', 'udel2bbbb', null, 2)));
await t('prep: keep the first custom pick', assertSucceeds(parent(E, 'e', 'udel1aaaa', 2)));
await admin((db) => setDoc(doc(db, 'config/bpp'), { membersOnly: true }));
await t('members-only: non-member can delete a non-selected custom picture without changing the saved pick', assertSucceeds(delPic(E, 'e', 'udel2bbbb', 1, 'udel1aaaa')));

await t('members-only: member upload ok', assertSucceeds(addPic(M, 'm', 'umem12345', null, 1)));
await t('members-only: member custom choice ok', assertSucceeds(parent(M, 'm', 'umem12345', 1)));
await admin((db) => setDoc(doc(db, 'members/m'), { active: false, status: 'canceled' }));
await t('members-only: lapsed member upload denied', assertFails(addPic(M, 'm', 'umem99999', null, 2)));
await admin((db) => setDoc(doc(db, 'config/bpp'), { membersOnly: false }));
await t('flipped back off: non-member upload ok', assertSucceeds(addPic(A, 'a', 'uback1234', null, 1)));
// cap: at most 6 pictures
for (let i = 1; i <= 6; i++) await addPic(C, 'c', 'ucap0' + i + 'ab', null, i);
await t('cap: 6 pictures ok', assertSucceeds(getDoc(doc(C, 'bppPics/c/pics/ucap06ab'))));
await t('cap: 7th picture denied', assertFails(addPic(C, 'c', 'ucap07ab', null, 7)));
// reports
await t('report ok', assertSucceeds(addDoc(collection(A, 'bppReports'), { by: 'a', targetUid: 'b', picId: 'ux1234567', reason: 'not mine', at: serverTimestamp() })));
await t('report as someone else denied', assertFails(addDoc(collection(A, 'bppReports'), { by: 'b', targetUid: 'b', picId: 'ux1234567', reason: 'x', at: serverTimestamp() })));
await t('report signed out denied', assertFails(addDoc(collection(U, 'bppReports'), { by: 'a', targetUid: 'b', picId: 'ux', reason: 'x', at: serverTimestamp() })));
// neighbour unchanged
await t('members doc still not client-writable', assertFails(setDoc(doc(A, 'members/a'), { active: true, status: 'active' })));
console.log(`\n${ok} passed, ${bad} failed`); await env.cleanup(); process.exit(bad ? 1 : 0);
