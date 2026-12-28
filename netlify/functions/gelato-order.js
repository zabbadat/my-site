// POST /.netlify/functions/gelato-order
// Builds a Gelato Order API v4 draft payload for the Zabbadat Custom Shirt Studio.
// If GELATO_API_KEY is set and every active spot has a public PNG URL, submits
// POST https://order.gelatoapis.com/v4/orders with orderType "draft" and returns Gelato's response.
// If GELATO_API_KEY is missing, returns mode "preview-only" with the exact payload.
// Never fabricates a placed order or a Gelato order id.
const { json } = require("../lib/common");
const G = require("../../gelato-order.js");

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

  const design = body.design || body;
  const fileUrls = body.fileUrls || {};
  const checked = G.validateDesign(design);
  if (!checked.ok) return json(400, { error: "Design is not print-ready", errors: checked.errors, mode: "invalid" });

  const payload = G.buildDraftPayload(design, fileUrls, {
    orderReferenceId: body.orderReferenceId,
    customerReferenceId: body.customerReferenceId,
    shippingAddress: body.shippingAddress || design.shippingAddress
  });
  const payloadCheck = G.validatePayload(payload);
  if (!payloadCheck.ok) return json(400, { error: "Gelato payload is incomplete", errors: payloadCheck.errors, payload: payload, mode: "invalid" });

  const key = String(process.env.GELATO_API_KEY || "").trim();
  if (!key) {
    return json(200, {
      mode: "preview-only",
      configured: false,
      message: "GELATO_API_KEY needs to be set in Netlify env vars before a draft order can be submitted. This response is the exact Gelato Order API v4 JSON payload, not a placed order.",
      payload: payload
    });
  }

  if (!G.publicFileUrlsReady(fileUrls, design)) {
    return json(200, {
      mode: "preview-only",
      configured: true,
      message: "GELATO_API_KEY is set, but live Gelato submission needs public PNG URLs for every active print spot. Download the print-ready files, host them, then send those URLs. This is not a placed order.",
      payload: payload
    });
  }

  try {
    const res = await fetch(G.GELATO_ORDERS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-KEY": key },
      body: JSON.stringify(payload)
    });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) { data = { raw: text }; }
    if (!res.ok) {
      return json(res.status, { mode: "gelato-error", configured: true, error: "Gelato rejected the draft order", gelato: data, payload: payload });
    }
    return json(200, { mode: "gelato-draft", configured: true, gelato: data, payload: payload });
  } catch (e) {
    return json(502, { mode: "gelato-error", configured: true, error: "Could not reach Gelato Order API v4", payload: payload });
  }
};
