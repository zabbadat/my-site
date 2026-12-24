// POST /.netlify/functions/create-merch-checkout
// Validates a Custom Shirt Studio design, prices it on the server, and starts
// Stripe Checkout when STRIPE_SECRET_KEY is set. If the key is missing, returns
// preview-only with the exact Stripe session payload. Never invents a Checkout URL.
const { json, SITE } = require("../lib/common");
const G = require("../../gelato-order.js");
const C = require("../../merch-checkout.js");

function parseBody(event) {
  try { return JSON.parse(event.body || "{}"); } catch (e) { return null; }
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "POST, OPTIONS" }, body: "" };
  }
  if (event.httpMethod !== "POST") return json(405, { error: "POST only" });
  const body = parseBody(event);
  if (!body) return json(400, { error: "Bad JSON" });

  const design = C.compactDesign(body.design || body);
  design.quantity = C.clampQty(body.quantity != null ? body.quantity : design.quantity);
  const checked = G.validateDesign(design);
  if (!checked.ok) return json(400, { ok: false, error: "Design is not checkout-ready", errors: checked.errors });

  if (body.retailPrice != null) {
    const asked = Math.round(Number(body.retailPrice) * 100);
    if (asked !== C.RETAIL_CENTS) {
      return json(400, { ok: false, error: "Retail price is set on the server.", unitAmount: C.RETAIL_CENTS });
    }
  }

  const quote = C.priceQuote(design.quantity);
  const stripeSessionPayload = C.buildStripeSessionPayload(design, {
    siteUrl: process.env.SITE_URL || SITE,
    fileUrls: body.fileUrls || {}
  });

  const key = String(process.env.STRIPE_SECRET_KEY || "").trim();
  if (!key) {
    return json(200, {
      ok: true,
      mode: "preview-only",
      missingEnv: ["STRIPE_SECRET_KEY"],
      quote: quote,
      stripeSessionPayload: stripeSessionPayload,
      message: "Checkout and Gelato fulfillment are wired and ready once STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, and GELATO_API_KEY are added in Netlify. This is not a Checkout session and no payment was created."
    });
  }

  try {
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: C.encodeStripe(stripeSessionPayload).toString()
    });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) { data = { raw: text }; }
    if (!res.ok || !data || !data.url) {
      return json(res.status || 502, { ok: false, mode: "stripe-error", error: "Stripe rejected the Checkout session", stripe: data });
    }
    return json(200, { ok: true, mode: "stripe-checkout", id: data.id, url: data.url, quote: quote });
  } catch (e) {
    return json(502, { ok: false, mode: "stripe-error", error: "Could not reach Stripe Checkout" });
  }
};
