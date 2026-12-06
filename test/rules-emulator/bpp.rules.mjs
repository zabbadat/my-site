// Emulator check of the PFP picker rules (bppPics, config/bpp gate, bppReports). Needs @firebase/rules-unit-testing + firebase + Java:
// firebase emulators:exec --only firestore --project demo-zab "node <repo>/test/rules-emulator/pfp.rules.mjs" (port 8085)
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, serverTimestamp, addDoc, collection } from 'firebase/firestore';
import fs from 'fs';
const RULES = process.env.RULES_FILE || new URL('../../firestore.rules', import.meta.url);
const env = await initializeTestEnvironment({ projectId: 'demo-zab', firestore: { rules: fs.readFileSync(RULES, 'utf8'), host: '127.0.0.1', port: 8085 } });
const A = env.authenticatedContext('a').firestore(), B = env.authenticatedContext('b').firestore(), M = env.authenticatedContext('m').firestore(), U = env.unauthenticatedContext().firestore();
let ok = 0, bad = 0; const t = async (n, p) => { try { await p; ok++; console.log('PASS', n); } catch (e) { bad++; console.log('FAIL', n, String(e.message).slice(0, 200)); } };
const png = 'data:image/png;base64,' + 'A'.repeat(41836);
const pic = (o) => ({ data: 'data:image/png;base64,iVBORw0KGgo=', at: serverTimestamp(), ...o });
const admin = (fn) => env.withSecurityRulesDisabled((c) => fn(c.firestore()));
await admin((db) => setDoc(doc(db, 'members/m'), { active: true, status: 'active' }));
// open (no config doc)
await t('open: owner saves a picture', assertSucceeds(setDoc(doc(A, 'bppPics/a/pics/uabc1234'), pic())));
await t('open: picture at the byte cap ok', assertSucceeds(setDoc(doc(A, 'bppPics/a/pics/ucap12345'), pic({ data: png }))));
await t('open: picture over the byte cap denied', assertFails(setDoc(doc(A, 'bppPics/a/pics/ubig12345'), pic({ data: png + 'AAAA' }))));
await t('open: jpeg data URL denied (PNG only)', assertFails(setDoc(doc(A, 'bppPics/a/pics/ujpg12345'), pic({ data: 'data:image/jpeg;base64,AAAA' }))));
await t('open: svg data URL denied', assertFails(setDoc(doc(A, 'bppPics/a/pics/usvg12345'), pic({ data: 'data:image/svg+xml;base64,AAAA' }))));
await t('open: https URL denied', assertFails(setDoc(doc(A, 'bppPics/a/pics/uurl12345'), pic({ data: 'https://example.com/x.png' }))));
await t('open: extra field denied', assertFails(setDoc(doc(A, 'bppPics/a/pics/uext12345'), pic({ hidden: false }))));
await t('open: client timestamp denied', assertFails(setDoc(doc(A, 'bppPics/a/pics/uts123456'), pic({ at: new Date() }))));
await t('open: bad id denied', assertFails(setDoc(doc(A, 'bppPics/a/pics/../x'.replace('../', 'X')), pic())));
await t("open: writing someone else's path denied", assertFails(setDoc(doc(B, 'bppPics/a/pics/ub1234567'), pic())));
await t('open: signed out denied', assertFails(setDoc(doc(U, 'bppPics/a/pics/uu1234567'), pic())));
await t("open: reading someone else's pictures denied", assertFails(getDoc(doc(B, 'bppPics/a/pics/uabc1234'))));
await t('open: owner reads own picture', assertSucceeds(getDoc(doc(A, 'bppPics/a/pics/uabc1234'))));
await t('open: choose own upload', assertSucceeds(setDoc(doc(A, 'bppPics/a'), { choice: 'uabc1234', updatedAt: serverTimestamp() })));
await t('open: choose built-in', assertSucceeds(setDoc(doc(A, 'bppPics/a'), { choice: 'za-honey', updatedAt: serverTimestamp() })));
await t('open: junk choice denied', assertFails(setDoc(doc(A, 'bppPics/a'), { choice: '../evil', updatedAt: serverTimestamp() })));
await t('open: owner deletes own picture', assertSucceeds(deleteDoc(doc(A, 'bppPics/a/pics/ucap12345'))));
await t("open: deleting someone else's picture denied", assertFails(deleteDoc(doc(B, 'bppPics/a/pics/uabc1234'))));
await t('config/bpp readable signed in', assertSucceeds(getDoc(doc(A, 'config/bpp'))));
await t('config/bpp not readable signed out', assertFails(getDoc(doc(U, 'config/bpp'))));
await t('config/bpp not writable from the client', assertFails(setDoc(doc(A, 'config/bpp'), { membersOnly: false })));
// hidden (reported) picture can't be overwritten
await admin((db) => setDoc(doc(db, 'bppPics/a/pics/uhid12345'), { data: 'data:image/png;base64,AAAA', at: new Date(), hidden: true }));
await t('hidden picture cannot be replaced', assertFails(setDoc(doc(A, 'bppPics/a/pics/uhid12345'), pic())));
await t('hidden picture can be deleted by its owner', assertSucceeds(deleteDoc(doc(A, 'bppPics/a/pics/uhid12345'))));
// members only ON
await admin((db) => setDoc(doc(db, 'config/bpp'), { membersOnly: true }));
await t('members-only: non-member upload denied', assertFails(setDoc(doc(A, 'bppPics/a/pics/unm123456'), pic())));
await t('members-only: non-member custom choice denied', assertFails(setDoc(doc(A, 'bppPics/a'), { choice: 'uabc1234', updatedAt: serverTimestamp() })));
await t('members-only: non-member built-in choice ok', assertSucceeds(setDoc(doc(A, 'bppPics/a'), { choice: 'zd', updatedAt: serverTimestamp() })));
await t('members-only: non-member can still delete own picture', assertSucceeds(deleteDoc(doc(A, 'bppPics/a/pics/uabc1234'))));
await t('members-only: member upload ok', assertSucceeds(setDoc(doc(M, 'bppPics/m/pics/umem12345'), pic())));
await t('members-only: member custom choice ok', assertSucceeds(setDoc(doc(M, 'bppPics/m'), { choice: 'umem12345', updatedAt: serverTimestamp() })));
await admin((db) => setDoc(doc(db, 'members/m'), { active: false, status: 'canceled' }));
await t('members-only: lapsed member upload denied', assertFails(setDoc(doc(M, 'bppPics/m/pics/umem99999'), pic())));
await admin((db) => setDoc(doc(db, 'config/bpp'), { membersOnly: false }));
await t('flipped back off: non-member upload ok', assertSucceeds(setDoc(doc(A, 'bppPics/a/pics/uback1234'), pic())));
// reports
await t('report ok', assertSucceeds(addDoc(collection(A, 'bppReports'), { by: 'a', targetUid: 'b', picId: 'ux1234567', reason: 'not mine', at: serverTimestamp() })));
await t('report as someone else denied', assertFails(addDoc(collection(A, 'bppReports'), { by: 'b', targetUid: 'b', picId: 'ux1234567', reason: 'x', at: serverTimestamp() })));
await t('report signed out denied', assertFails(addDoc(collection(U, 'bppReports'), { by: 'a', targetUid: 'b', picId: 'ux', reason: 'x', at: serverTimestamp() })));
// neighbour unchanged
await t('members doc still not client-writable', assertFails(setDoc(doc(A, 'members/a'), { active: true, status: 'active' })));
console.log(`\n${ok} passed, ${bad} failed`); await env.cleanup(); process.exit(bad ? 1 : 0);
