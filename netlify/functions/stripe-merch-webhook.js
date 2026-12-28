// POST /.netlify/functions/stripe-merch-webhook
// Verifies Stripe-Signature with HMAC SHA-256, then on checkout.session.completed
// builds a Gelato Order API v4 payload (orderReferenceId = session.id).
// Submits to Gelato only when GELATO_API_KEY is set and public print-file URLs exist.
// Never fabricates a placed Gelato order.
const { json } = require("../lib/common");
const { rawBody } = require("../lib/status");
const G = require("../../gelato-order.js");
const C = require("../../merch-checkout.js");

function header(event, name) {
  const h = event.headers || {};
  const found = Object.keys(h).find((k) => k.toLowerCase() === name.toLowerCase());
  return found ? String(h[found] || "") : "";
}

async function fulfill(session) {
  const design = C.designFromMetadata(session.metadata || {});
  const fileUrls = C.filesFromMetadata(session.metadata || {});
  if (!design) return { statusCode: 400, body: { error: "Checkout metadata is missing the shirt design" } };
  design.quantity = C.clampQty((session.metadata && session.metadata.quantity) || design.quantity);
  const checked = G.validateDesign(design);
  if (!checked.ok) return { statusCode: 400, body: { error: "Design is not print-ready", errors: checked.errors } };

  const shippingAddress = G.mapStripeShipping(session);
  const orderType = String(process.env.GELATO_ORDER_TYPE || "draft").trim() === "order" ? "order" : "draft";
  const payload = G.buildDraftPayload(design, fileUrls, {
    orderType: orderType,
    orderReferenceId: session.id,
    customerReferenceId: session.customer || session.client_reference_id || session.id,
    shippingAddress: shippingAddress
  });

  const key = String(process.env.GELATO_API_KEY || "").trim();
  if (!key) {
    return {
      statusCode: 200,
      body: {
        ok: true,
        mode: "preview-only",
        missingEnv: ["GELATO_API_KEY"],
        message: "GELATO_API_KEY needs to be set in Netlify env vars before fulfillment. This is the ready Gelato Order API v4 payload, not a placed order.",
        payload: payload
      }
    };
  }
  if (!G.publicFileUrlsReady(fileUrls, design)) {
    return {
      statusCode: 200,
      body: {
        ok: true,
        mode: "preview-only",
        configured: true,
        message: "GELATO_API_KEY is set, but fulfillment needs public PNG URLs for every active print spot. This is not a placed order.",
        payload: payload
      }
    };
  }
  if (!shippingAddress.addressLine1 || !shippingAddress.postCode) {
    return { statusCode: 400, body: { error: "Checkout session is missing a US shipping address", payload: payload } };
  }

  const res = await fetch(G.GELATO_ORDERS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-KEY": key },
    body: JSON.stringify(payload)
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch (e) { data = { raw: text }; }
  if (!res.ok) return { statusCode: res.status, body: { ok: false, mode: "gelato-error", gelato: data, payload: payload } };
  return { statusCode: 200, body: { ok: true, mode: orderType === "order" ? "gelato-order" : "gelato-draft", gelato: data, payload: payload } };
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "POST only" });
  const secret = String(process.env.STRIPE_WEBHOOK_SECRET || "").trim();
  if (!secret) {
    return json(200, {
      ok: true,
      mode: "preview-only",
      missingEnv: ["STRIPE_WEBHOOK_SECRET"],
      message: "STRIPE_WEBHOOK_SECRET needs to be set in Netlify env vars before webhook events are accepted. No payment or Gelato order was processed."
    });
  }

  const raw = rawBody(event).toString("utf8");
  const verified = C.verifyStripeSignature(raw, header(event, "stripe-signature"), secret);
  if (!verified.ok) return json(400, { error: "Bad signature", reason: verified.error });

  let evt;
  try { evt = JSON.parse(raw || "{}"); } catch (e) { return json(400, { error: "Bad JSON" }); }
  if (evt.type !== "checkout.session.completed") return json(200, { received: true, ignored: true });
  const session = evt.data && evt.data.object;
  if (!session || session.mode !== "payment") return json(200, { received: true, ignored: true });
  if (session.metadata && session.metadata.kind && session.metadata.kind !== "zabbadat-merch") {
    return json(200, { received: true, ignored: true });
  }

  try {
    const result = await fulfill(session);
    return json(result.statusCode, result.body);
  } catch (e) {
    return json(500, { error: "Webhook fulfillment failed" });
  }
};

exports.fulfill = fulfill;
