// Shared sign-in gate for every Start button. requireSignIn(feature, startFn, { practice, camera }) returns true when the
// caller may start right now (signed in, or a remembered Practice choice for a non-camera feature). Otherwise it shows the
// "Please sign in" dialog and returns false; the caller must not start.
// CAMERA features ({ camera: true }, Dec 14 owner): a hard gate. Signing in (Google or email) is the minimum to be on camera, so
// there is never a Practice button and a remembered practice choice (sessionStorage "zd-practice:<feature>") is ignored, even a stale one.
// Practice memory (non-camera features only, i.e. the live walk and the Washers game): per feature, in sessionStorage
// ("zd-practice:<feature>"), so a signed-out solo player is asked once per feature per tab session. Battles never get a Practice option.
// Practice runs startFn synchronously inside the Practice click, so it is a fresh user gesture (wake lock, iOS
// motion permission).
// Direct sign-in choices (Dec 14): when the page passes providers ["google","apple"] and onProvider(name, feature), the dialog shows a matched
// "Sign in with Google" / "Sign in with Apple" pair (auth-buttons.css) and the old Sign in button becomes "More ways to sign in" (goes to
// the sign-in box for X, email and the email link). The provider call runs synchronously inside the click, so a popup is still a user gesture.
(function (root) {
  const KEY = "zd-practice:";
  const CAMERA_FEATURES = ["prove", "pushups", "plank", "squats", "limbo", "sitkari", "mirror21"];
  function createSignInGate(o) {
    const doc = o.document, store = o.storage || null;
    let open = null; // { feature, el, prevFocus }
    const remembered = (f) => { try { return !!store && store.getItem(KEY + f) === "1"; } catch (e) { return false; } };
    // Stale remembered practice for a camera feature (set before the hard gate existed) is dropped, never honoured.
    CAMERA_FEATURES.forEach((f) => { try { if (store && store.removeItem) store.removeItem(KEY + f); } catch (e) {} });
    const remember = (f) => { try { if (store) store.setItem(KEY + f, "1"); } catch (e) {} };
    function close() {
      if (!open) return;
      const { el, prevFocus, onKey } = open; open = null;
      if (doc.removeEventListener) doc.removeEventListener("keydown", onKey);
      if (el.parentNode) el.parentNode.removeChild(el);
      if (prevFocus && prevFocus.focus) try { prevFocus.focus(); } catch (e) {}
    }
    function btn(cls, id, text, fn) {
      const b = doc.createElement("button"); b.type = "button"; b.className = cls; b.id = id; b.textContent = text;
      b.onclick = fn; return b;
    }
    const PROVIDERS = { google: "Sign in with Google", apple: "Sign in with Apple" };
    const wanted = (o.providers || []).filter((n) => PROVIDERS[n]);
    const direct = wanted.length > 0 && typeof o.onProvider === "function";
    function providerBtn(name, feature) {
      const b = doc.createElement("button"); b.type = "button"; b.id = name === "apple" ? "signGateApple" : "signGateGoogle";
      b.className = "btn zd-sso" + (name === "apple" ? " zd-apple" : "");
      if (name === "apple") {
        const img = doc.createElement("img"); img.className = "zd-apple-logo"; img.src = "/apple-logo-white.svg"; img.alt = ""; img.setAttribute("aria-hidden", "true");
        img.setAttribute("width", "12"); img.setAttribute("height", "15");
        b.appendChild(img);
        const t = doc.createElement("span"); t.textContent = PROVIDERS.apple; b.appendChild(t);
        b.setAttribute("aria-label", PROVIDERS.apple);
      } else b.textContent = PROVIDERS[name];
      b.onclick = () => { close(); o.onProvider(name, feature); };
      return b;
    }
    function show(feature, startFn, practice, camera) {
      close();
      const back = doc.createElement("div"); back.id = "signGate"; back.className = "sign-gate";
      const box = doc.createElement("div"); box.className = "sign-gate-box";
      box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true");
      box.setAttribute("aria-labelledby", "signGateTitle"); box.setAttribute("aria-describedby", "signGateText");
      const h = doc.createElement("h2"); h.id = "signGateTitle"; h.textContent = "Please sign in";
      const p = doc.createElement("p"); p.id = "signGateText";
      p.textContent = practice || camera ? "Sign in to save your sets, steps and ZAB." : "Sign in to play a battle. Battles need an account so both players see each other.";
      if (doc.defaultView && doc.defaultView.ZabCurrency) doc.defaultView.ZabCurrency.ring(p);
      const row = doc.createElement("div"); row.className = "row";
      const sign = btn(direct ? "btn ghost zd-more" : "btn", "signGateSignIn", direct ? "More ways to sign in" : "Sign in", () => { close(); if (o.onSignIn) o.onSignIn(feature); });
      row.appendChild(sign);
      if (practice) row.appendChild(btn("btn ghost", "signGatePractice", "Practice without signing in", () => { remember(feature); close(); startFn(); }));
      row.appendChild(btn("btn ghost", "signGateCancel", "Cancel", close));
      box.appendChild(h); box.appendChild(p);
      let first = null;
      if (direct) { const stack = doc.createElement("div"); stack.className = "zd-sso-stack"; wanted.forEach((n) => { const b = providerBtn(n, feature); if (!first) first = b; stack.appendChild(b); }); box.appendChild(stack); }
      box.appendChild(row); back.appendChild(box);
      back.onclick = (ev) => { if (ev && ev.target === back) close(); };
      const onKey = (ev) => { if (ev && (ev.key === "Escape" || ev.key === "Esc")) close(); };
      if (doc.addEventListener) doc.addEventListener("keydown", onKey);
      open = { feature, el: back, prevFocus: doc.activeElement, onKey };
      doc.body.appendChild(back);
      const f = first || sign; if (f.focus) try { f.focus(); } catch (e) {}
    }
    function requireSignIn(feature, startFn, opts) {
      const camera = !!(opts && opts.camera);
      const practice = !camera && !!(opts && opts.practice) && typeof startFn === "function"; // camera: never a Practice option
      if (o.isSignedIn()) return true;
      if (practice && remembered(feature)) return true;
      show(feature, startFn, practice, camera);
      return false;
    }
    return { requireSignIn, close, isOpen: () => !!open, openFeature: () => (open ? open.feature : null), remembered };
  }
  const api = { createSignInGate, KEY, CAMERA_FEATURES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.SignInGate = api;
})(typeof window !== "undefined" ? window : null);
