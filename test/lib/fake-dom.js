// Minimal fake DOM shared by the sign-in tests (Dec 14). mkDoc() -> doc with createElement/appendChild/find(id)/findAll(pred).
function mkEl(id, doc) {
  const e = { id, tag: "x", hidden: false, textContent: "", style: {}, dataset: {}, children: [], parentNode: null, className: "", value: "", attrs: {}, __doc: doc,
    setAttribute(k, v) { e.attrs[k] = String(v); if (k === "src") e.src = String(v); }, getAttribute(k) { return k in e.attrs ? e.attrs[k] : null; },
    addEventListener() {}, removeEventListener() {}, focus() { if (doc) doc.activeElement = e; },
    appendChild(c) { c.parentNode = e; e.children.push(c); return c; }, removeChild(c) { e.children = e.children.filter((x) => x !== c); c.parentNode = null; return c; } };
  return e;
}
function mkDoc() {
  const doc = { activeElement: null, defaultView: null, createElement(t) { const e = mkEl("", doc); e.tag = t; return e; }, addEventListener() {}, removeEventListener() {} };
  doc.body = mkEl("body", doc);
  const walk = (e, pred, out) => { if (pred(e)) out.push(e); e.children.forEach((c) => walk(c, pred, out)); return out; };
  doc.find = (id) => walk(doc.body, (e) => e.id === id, [])[0] || null;
  doc.findAll = (pred) => walk(doc.body, pred, []);
  return doc;
}
module.exports = { mkEl, mkDoc };
