/* Stripe Checkout + merch pricing helpers for the Zabbadat Custom Shirt Studio.
 * Pure Node/browser helpers. Never invents a Checkout URL, payment, or Gelato order.
 */
(function (root) {
  "use strict";

  var crypto = typeof require === "function" ? require("crypto") : null;
  var RETAIL_CENTS = 2999;
  var SHIP_FIRST_CENTS = 499;
  var SHIP_EXTRA_CENTS = 99;
  var QTY_MIN = 1;
  var QTY_MAX = 25;
  var SIG_TOLERANCE_SEC = 300;
  var SITE = "https://www.zabbadat.com";

  function clampQty(n) {
    var q = parseInt(n, 10);
    if (!Number.isFinite(q)) q = 1;
    return Math.max(QTY_MIN, Math.min(QTY_MAX, q));
  }

  function priceQuote(quantity) {
    var qty = clampQty(quantity);
    var merch = RETAIL_CENTS * qty;
    var shipping = SHIP_FIRST_CENTS + Math.max(0, qty - 1) * SHIP_EXTRA_CENTS;
    return {
      quantity: qty,
      unitAmount: RETAIL_CENTS,
      merchCents: merch,
      shippingCents: shipping,
      totalCents: merch + shipping,
      retailUsd: (RETAIL_CENTS / 100).toFixed(2),
      shippingUsd: (shipping / 100).toFixed(2),
      totalUsd: ((merch + shipping) / 100).toFixed(2)
    };
  }

  function compactDesign(design) {
    design = design || {};
    var spots = {};
    ["front", "back", "sleeveLeft", "sleeveRight"].forEach(function (id) {
      var s = (design.spots && design.spots[id]) || {};
      spots[id] = {
        layout: s.layout || "none",
        logoId: s.logoId || "",
        phraseId: s.phraseId || "",
        customPhrase: String(s.customPhrase || "").slice(0, 60),
        ink: s.ink || "honey-gold",
        type: s.type || "bold-sans",
        scale: s.scale || "medium",
        placement: s.placement || "",
        embroidery: !!s.embroidery
      };
    });
    return {
      colorId: design.colorId,
      size: design.size,
      quantity: clampQty(design.quantity),
      spots: spots
    };
  }

  function splitMetadata(prefix, value) {
    var raw = String(value || "");
    var out = {};
    var i = 0;
    while (raw.length) {
      out[prefix + (i ? String(i + 1) : "")] = raw.slice(0, 500);
      raw = raw.slice(500);
      i += 1;
      if (i > 8) break;
    }
    return out;
  }

  function joinMetadata(meta, prefix) {
    meta = meta || {};
    var raw = String(meta[prefix] || "");
    for (var i = 2; i <= 9; i++) raw += String(meta[prefix + i] || "");
    return raw;
  }

  function buildStripeSessionPayload(design, opts) {
    opts = opts || {};
    var quote = priceQuote(design && design.quantity);
    var site = String(opts.siteUrl || SITE).replace(/\/+$/, "");
    var summary = JSON.stringify(compactDesign(design));
    var files = JSON.stringify(opts.fileUrls || {});
    var metadata = Object.assign({
      kind: "zabbadat-merch",
      colorId: String((design && design.colorId) || ""),
      size: String((design && design.size) || ""),
      quantity: String(quote.quantity),
      unitAmount: String(quote.unitAmount),
      shippingCents: String(quote.shippingCents)
    }, splitMetadata("design", summary), splitMetadata("files", files));
    return {
      mode: "payment",
      success_url: site + "/merch?checkout=success&session_id={CHECKOUT_SESSION_ID}",
      cancel_url: site + "/merch?checkout=canceled",
      shipping_address_collection: { allowed_countries: ["US"] },
      line_items: [
        {
          quantity: quote.quantity,
          price_data: {
            currency: "usd",
            unit_amount: quote.unitAmount,
            product_data: { name: "Zabbadat Custom Shirt — Bella+Canvas 3001" }
          }
        },
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: quote.shippingCents,
            product_data: { name: "US shipping" }
          }
        }
      ],
      metadata: metadata
    };
  }

  function encodeStripe(obj, prefix, params) {
    params = params || new URLSearchParams();
    Object.keys(obj || {}).forEach(function (k) {
      var key = prefix ? prefix + "[" + k + "]" : k;
      var v = obj[k];
      if (v == null) return;
      if (Array.isArray(v)) {
        v.forEach(function (item, i) {
          if (item && typeof item === "object") encodeStripe(item, key + "[" + i + "]", params);
          else params.append(key + "[" + i + "]", String(item));
        });
      } else if (typeof v === "object") {
        encodeStripe(v, key, params);
      } else {
        params.append(key, String(v));
      }
    });
    return params;
  }

  function parseStripeSignature(header) {
    var out = { t: "", v1: [] };
    String(header || "").split(",").forEach(function (part) {
      var kv = part.split("=");
      var k = (kv[0] || "").trim();
      var v = (kv.slice(1).join("=") || "").trim();
      if (k === "t") out.t = v;
      if (k === "v1" && v) out.v1.push(v);
    });
    return out;
  }

  function verifyStripeSignature(rawBody, header, secret, nowSec) {
    if (!crypto) return { ok: false, error: "crypto unavailable" };
    if (!secret) return { ok: false, error: "missing secret" };
    var parsed = parseStripeSignature(header);
    if (!parsed.t || !parsed.v1.length) return { ok: false, error: "malformed signature" };
    var ts = parseInt(parsed.t, 10);
    if (!Number.isFinite(ts)) return { ok: false, error: "bad timestamp" };
    var now = typeof nowSec === "number" ? nowSec : Math.floor(Date.now() / 1000);
    if (Math.abs(now - ts) > SIG_TOLERANCE_SEC) return { ok: false, error: "expired timestamp" };
    var expected = crypto.createHmac("sha256", secret).update(parsed.t + "." + String(rawBody || ""), "utf8").digest("hex");
    var expectedBuf = Buffer.from(expected, "utf8");
    var match = parsed.v1.some(function (sig) {
      var got = Buffer.from(String(sig), "utf8");
      return got.length === expectedBuf.length && crypto.timingSafeEqual(got, expectedBuf);
    });
    return match ? { ok: true, timestamp: ts } : { ok: false, error: "invalid signature" };
  }

  function designFromMetadata(meta) {
    try { return JSON.parse(joinMetadata(meta, "design") || "{}"); }
    catch (e) { return null; }
  }

  function filesFromMetadata(meta) {
    try { return JSON.parse(joinMetadata(meta, "files") || "{}"); }
    catch (e) { return {}; }
  }

  var api = {
    RETAIL_CENTS: RETAIL_CENTS,
    SHIP_FIRST_CENTS: SHIP_FIRST_CENTS,
    SHIP_EXTRA_CENTS: SHIP_EXTRA_CENTS,
    QTY_MIN: QTY_MIN,
    QTY_MAX: QTY_MAX,
    SIG_TOLERANCE_SEC: SIG_TOLERANCE_SEC,
    clampQty: clampQty,
    priceQuote: priceQuote,
    compactDesign: compactDesign,
    splitMetadata: splitMetadata,
    joinMetadata: joinMetadata,
    buildStripeSessionPayload: buildStripeSessionPayload,
    encodeStripe: encodeStripe,
    parseStripeSignature: parseStripeSignature,
    verifyStripeSignature: verifyStripeSignature,
    designFromMetadata: designFromMetadata,
    filesFromMetadata: filesFromMetadata
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.ZabMerchCheckout = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
