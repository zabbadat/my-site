// An in-memory stand-in for the Firebase Auth web SDK (only what the Dec 14 sign-in tests need), with Firebase's default "one account per
// email address" rule: a second provider for an email that already has an account fails with auth/account-exists-with-different-credential
// instead of creating a second user, and linkWithCredential adds the provider to the SAME uid.
// What it cannot prove: Firebase's real servers, Apple/Google/X pages, or real email delivery (see the report).
function err(code, extra) { return Object.assign(new Error("Firebase: Error (" + code + ")."), { code, name: "FirebaseError" }, extra || {}); }
function createFirebase() {
  const users = []; let nextUid = 1; const links = {}; // links: oobCode -> email
  const calls = []; // every SDK call, in order
  const listeners = [];
  const auth = { currentUser: null, name: "fake-auth" };
  const idp = {}; // idp["google.com"] = { sub, email }: who the provider says is signing in next
  const lc = (e) => String(e || "").trim().toLowerCase();
  const byEmail = (e) => users.find((u) => lc(u.email) === lc(e)) || null;
  function view(u) {
    return u ? { uid: u.uid, email: u.email, displayName: u.displayName || null, photoURL: null, providerData: u.providers.map((p) => ({ providerId: p.providerId, uid: p.sub || u.email, email: u.email })), reload: async () => {} } : null;
  }
  function setUser(u) { auth.currentUser = view(u); listeners.slice().forEach((f) => f(auth.currentUser)); }
  function cred(providerId, o) {
    const c = Object.assign({ providerId, signInMethod: providerId === "password" ? (o.link ? "emailLink" : "password") : providerId }, o);
    c.toJSON = () => JSON.parse(JSON.stringify(Object.assign({ providerId: c.providerId, signInMethod: c.signInMethod }, c.oauth ? { sub: c.sub, email: c.email, oauth: true } : {})));
    return c;
  }
  const hasProvider = (u, c) => u.providers.some((p) => p.providerId === c.providerId);
  function owner(c) { // the user that already owns this credential's identity, if any
    if (c.oauth) return users.find((u) => u.providers.some((p) => p.providerId === c.providerId && p.sub === c.sub)) || null;
    return byEmail(c.email) && byEmail(c.email).providers.some((p) => p.providerId === "password") ? byEmail(c.email) : null;
  }
  function newUser(c) { const u = { uid: "uid" + nextUid++, email: lc(c.email), providers: [], displayName: c.name || null }; users.push(u); addProvider(u, c); return u; }
  function addProvider(u, c) { if (!hasProvider(u, c)) u.providers.push({ providerId: c.providerId, sub: c.sub }); if (c.password != null) u.password = c.password; }
  function collision(c) { return err("auth/account-exists-with-different-credential", { customData: { email: c.email, _resp: { providerId: c.providerId, sub: c.sub, email: c.email, oauth: true } } }); }
  // OAuth sign-in with an existing credential (signInWithCredential / the result of a popup)
  async function signInCred(c) {
    const own = owner(c);
    if (own) { setUser(own); return { user: auth.currentUser }; }
    const same = byEmail(c.email);
    if (same) throw collision(c); // a different provider already owns this email
    const u = newUser(c); setUser(u); return { user: auth.currentUser };
  }
  class OAuthProvider { constructor(id) { this.providerId = id; this.scopes = []; } addScope(s) { this.scopes.push(s); }
    static credentialFromError(e) { const t = e && e.customData && e.customData._resp; return t && t.oauth ? cred(t.providerId, { oauth: true, sub: t.sub, email: t.email }) : null; }
    static credentialFromJSON(j) { const o = typeof j === "string" ? JSON.parse(j) : j; return cred(o.providerId, { oauth: true, sub: o.sub, email: o.email }); } }
  class GoogleAuthProvider extends OAuthProvider { constructor() { super("google.com"); }
    static credential(sub) { const i = idp["google.com"] || {}; return cred("google.com", { oauth: true, sub: typeof sub === "string" && sub.indexOf("sub:") === 0 ? sub.slice(4) : i.sub, email: i.email }); } }
  class TwitterAuthProvider extends OAuthProvider { constructor() { super("twitter.com"); } }
  class AppleProvider extends OAuthProvider {}
  const EmailAuthProvider = {
    PROVIDER_ID: "password",
    credential: (email, password) => cred("password", { email, password, oauth: false }),
    credentialWithLink: (email, link) => cred("password", { email, link, oauth: false })
  };
  const flags = { strictEmailLink: false }; // true: signInWithEmailLink for an email that already has another provider fails like a project without automatic account joining
  const sdk = {
    OAuthProvider: class extends OAuthProvider { constructor(id) { super(id); } }, GoogleAuthProvider, TwitterAuthProvider, EmailAuthProvider,
    async signInWithPopup(a, p) { calls.push(["signInWithPopup", p.providerId]); const i = idp[p.providerId]; if (!i) throw err("auth/popup-closed-by-user"); return signInCred(cred(p.providerId, { oauth: true, sub: i.sub, email: i.email })); },
    async signInWithRedirect(a, p) { calls.push(["signInWithRedirect", p.providerId]); },
    async signInWithCredential(a, c) { calls.push(["signInWithCredential", c.providerId]); return signInCred(c); },
    async getRedirectResult() { return null; },
    async createUserWithEmailAndPassword(a, email, password) { calls.push(["createUserWithEmailAndPassword", email]); if (byEmail(email)) throw err("auth/email-already-in-use"); const u = newUser(EmailAuthProvider.credential(email, password)); setUser(u); return { user: auth.currentUser }; },
    async signInWithEmailAndPassword(a, email, password) { calls.push(["signInWithEmailAndPassword", email]); const u = byEmail(email); if (!u || u.password == null || u.password !== password) throw err("auth/invalid-credential"); setUser(u); return { user: auth.currentUser }; },
    async sendSignInLinkToEmail(a, email, settings) { calls.push(["sendSignInLinkToEmail", email, settings]); const code = "oob" + Object.keys(links).length; links[code] = lc(email); sdk.lastLink = "https://www.zabbadat.com/?apiKey=k&oobCode=" + code + "&mode=signIn&lang=en"; },
    isSignInWithEmailLink(a, href) { calls.push(["isSignInWithEmailLink"]); return /[?&]oobCode=/.test(href) && /[?&]mode=signIn/.test(href); },
    async signInWithEmailLink(a, email, href) { calls.push(["signInWithEmailLink", email]); const code = (href.match(/oobCode=([^&]+)/) || [])[1]; if (!(code in links)) throw err("auth/invalid-action-code"); if (links[code] !== lc(email)) throw err("auth/invalid-email");
      let u = byEmail(email); if (u && flags.strictEmailLink && !u.providers.some((p) => p.providerId === "password")) throw err("auth/account-exists-with-different-credential", { customData: { email: lc(email) } });
      delete links[code]; if (!u) u = newUser(EmailAuthProvider.credentialWithLink(email, href)); else addProvider(u, EmailAuthProvider.credentialWithLink(email, href)); setUser(u); return { user: auth.currentUser }; },
    async linkWithCredential(user, c) { calls.push(["linkWithCredential", c.providerId, user.uid]);
      const u = users.find((x) => x.uid === user.uid); if (!u) throw err("auth/requires-recent-login");
      if (hasProvider(u, c)) throw err("auth/provider-already-linked");
      const own = c.oauth ? owner(c) : (byEmail(c.email) && byEmail(c.email) !== u ? byEmail(c.email) : null);
      if (own && own !== u) throw err(c.oauth ? "auth/credential-already-in-use" : "auth/email-already-in-use");
      addProvider(u, c); setUser(u); return { user: auth.currentUser, providerId: c.providerId }; },
    async fetchSignInMethodsForEmail(a, email) { calls.push(["fetchSignInMethodsForEmail", email]); return []; }, // empty: email enumeration protection
    async signOut() { setUser(null); }
  };
  const onAuthStateChanged = (a, cb) => { listeners.push(cb); return () => { const i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); }; };
  return { auth, sdk, users, calls, idp, flags, onAuthStateChanged, setUser, byEmail, err,
    seedUser(email, providerId, o) { const u = { uid: "uid" + nextUid++, email, providers: [{ providerId, sub: (o && o.sub) || undefined }], displayName: (o && o.name) || null, password: o && o.password }; users.push(u); return u; } };
}
module.exports = { createFirebase, err };
