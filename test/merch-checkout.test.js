// Stripe Checkout + Gelato fulfillment for the standalone Custom Shirt Studio.
const crypto = require("crypto");
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const S = require("../merch-studio.js");
const G = require("../gelato-order.js");
const C = require("../merch-checkout.js");
const Checkout = require("../netlify/functions/create-merch-checkout.js");
const Webhook = require("../netlify/functions/stripe-merch-webhook.js");
const R = []; const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };
const rd = (f) => fs.readFileSync(path.join(root, f), "utf8");

const design = S.applyPreset("drop-your-tuts");
design.quantity = 2;

check("setup guide, checkout helper, and both merch functions exist",
  ["MERCH-SETUP.md", "merch-checkout.js", "netlify/functions/create-merch-checkout.js", "netlify/functions/stripe-merch-webhook.js"].every((f) => fs.existsSync(path.join(root, f))));
check("homepage still has no /merch link", !/href="\/merch"/.test(rd("index.html")));
check("studio page has quantity 1-25, $29.99 retail, Checkout with Stripe, and checkout query handling",
  /max="25"/.test(rd("merch.html")) && /\$29\.99/.test(rd("merch.html")) && /Checkout with Stripe/.test(rd("merch.html"))
  && /checkout=success/.test(rd("merch-app.js") + rd("merch-checkout.js")) && /checkout=canceled/.test(rd("merch-app.js") + rd("merch-checkout.js")));
check("setup guide lists the three env vars, webhook URL, and draft-to-order switch",
  /STRIPE_SECRET_KEY/.test(rd("MERCH-SETUP.md")) && /STRIPE_WEBHOOK_SECRET/.test(rd("MERCH-SETUP.md")) && /GELATO_API_KEY/.test(rd("MERCH-SETUP.md"))
  && /https:\/\/www\.zabbadat\.com\/\.netlify\/functions\/stripe-merch-webhook/.test(rd("MERCH-SETUP.md"))
  && /checkout\.session\.completed/.test(rd("MERCH-SETUP.md")) && /GELATO_ORDER_TYPE=order/.test(rd("MERCH-SETUP.md")));

const q1 = C.priceQuote(1), q2 = C.priceQuote(2), q25 = C.priceQuote(25), q0 = C.priceQuote(0), q99 = C.priceQuote(99);
check("server price is $29.99 and shipping is $4.99 + $0.99 extra",
  q1.unitAmount === 2999 && q1.shippingCents === 499 && q1.totalCents === 3498
  && q2.shippingCents === 598 && q2.merchCents === 5998
  && q25.quantity === 25 && q0.quantity === 1 && q99.quantity === 25);

const session = C.buildStripeSessionPayload(design, { fileUrls: { front: "https://cdn.zabbadat.com/front.png" } });
check("Stripe session payload is payment mode with US shipping and merch success/cancel URLs",
  session.mode === "payment"
  && session.success_url === "https://www.zabbadat.com/merch?checkout=success&session_id={CHECKOUT_SESSION_ID}"
  && session.cancel_url === "https://www.zabbadat.com/merch?checkout=canceled"
  && session.shipping_address_collection.allowed_countries[0] === "US"
  && session.line_items[0].price_data.unit_amount === 2999
  && session.line_items[0].quantity === 2
  && session.line_items[1].price_data.unit_amount === 598
  && session.metadata.kind === "zabbadat-merch"
  && C.designFromMetadata(session.metadata).spots.front.logoId === "official");
check("encoded Stripe body keeps nested line items and metadata",
  /line_items%5B0%5D%5Bprice_data%5D%5Bunit_amount%5D=2999/.test(C.encodeStripe(session).toString())
  && /mode=payment/.test(C.encodeStripe(session).toString()));

const secret = "whsec_test_merch";
const raw = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
const ts = Math.floor(Date.now() / 1000);
const goodSig = crypto.createHmac("sha256", secret).update(ts + "." + raw, "utf8").digest("hex");
check("Stripe-Signature HMAC accepts a valid header",
  C.verifyStripeSignature(raw, "t=" + ts + ",v1=" + goodSig, secret, ts).ok === true);
check("Stripe-Signature HMAC rejects an invalid signature",
  C.verifyStripeSignature(raw, "t=" + ts + ",v1=" + "00".repeat(32), secret, ts).ok === false);
check("Stripe-Signature HMAC rejects an expired timestamp",
  C.verifyStripeSignature(raw, "t=" + (ts - 1000) + ",v1=" + goodSig, secret, ts).error === "expired timestamp");

const paid = {
  id: "cs_test_123",
  mode: "payment",
  customer: "cus_123",
  customer_details: { email: "buyer@example.com", name: "Ada Hive", phone: "5125550199" },
  shipping_details: { name: "Ada Hive", address: { line1: "100 Congress Ave", city: "Austin", state: "TX", postal_code: "78701", country: "US" } },
  metadata: session.metadata
};
const mapped = G.mapStripeShipping(paid);
check("checkout.session.completed maps Stripe shipping onto Gelato address fields",
  mapped.firstName === "Ada" && mapped.lastName === "Hive" && mapped.addressLine1 === "100 Congress Ave"
  && mapped.postCode === "78701" && mapped.country === "US" && mapped.email === "buyer@example.com");
const gelato = G.buildDraftPayload(C.designFromMetadata(paid.metadata), C.filesFromMetadata(paid.metadata), {
  orderReferenceId: paid.id,
  customerReferenceId: paid.customer,
  shippingAddress: mapped
});
check("Gelato payload uses the Stripe session id for idempotency and keeps draft by default",
  gelato.orderReferenceId === "cs_test_123" && gelato.orderType === "draft"
  && gelato.items[0].quantity === 2 && gelato.shippingAddress.city === "Austin");

(async () => {
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_WEBHOOK_SECRET;
  delete process.env.GELATO_API_KEY;
  delete process.env.GELATO_ORDER_TYPE;

  let r = await Checkout.handler({ httpMethod: "GET", body: "" });
  check("checkout GET is 405", r.statusCode === 405);
  r = await Checkout.handler({ httpMethod: "POST", body: JSON.stringify({ design: S.defaultState() }) });
  check("empty design cannot checkout", r.statusCode === 400);
  r = await Checkout.handler({ httpMethod: "POST", body: JSON.stringify({ design: design, retailPrice: 0.01 }) });
  check("client cannot spoof a $0.01 retail price", r.statusCode === 400);

  r = await Checkout.handler({ httpMethod: "POST", body: JSON.stringify({ design: design, quantity: 2 }) });
  let body = JSON.parse(r.body);
  check("missing STRIPE_SECRET_KEY returns preview-only with the Stripe payload and no checkout URL",
    r.statusCode === 200 && body.ok === true && body.mode === "preview-only"
    && body.missingEnv.indexOf("STRIPE_SECRET_KEY") >= 0
    && body.stripeSessionPayload.mode === "payment" && !body.url && !body.id);

  const origFetch = global.fetch;
  process.env.STRIPE_SECRET_KEY = "sk_test_merch";
  global.fetch = async (url, opts) => {
    check("live checkout posts to Stripe Checkout Sessions with the secret key",
      url === "https://api.stripe.com/v1/checkout/sessions" && /Bearer sk_test_merch/.test(opts.headers.Authorization)
      && /mode=payment/.test(opts.body));
    return { ok: true, status: 200, text: async () => JSON.stringify({ id: "cs_live_1", url: "https://checkout.stripe.com/c/pay/cs_live_1" }) };
  };
  r = await Checkout.handler({ httpMethod: "POST", body: JSON.stringify({ design: design }) });
  body = JSON.parse(r.body);
  check("configured Stripe key returns the real Checkout URL from Stripe",
    body.mode === "stripe-checkout" && body.url === "https://checkout.stripe.com/c/pay/cs_live_1" && body.id === "cs_live_1");
  delete process.env.STRIPE_SECRET_KEY;

  r = await Webhook.handler({ httpMethod: "POST", headers: {}, body: raw });
  body = JSON.parse(r.body);
  check("missing STRIPE_WEBHOOK_SECRET stays preview-only and does not fulfill",
    body.mode === "preview-only" && body.missingEnv.indexOf("STRIPE_WEBHOOK_SECRET") >= 0 && !body.gelato);

  process.env.STRIPE_WEBHOOK_SECRET = secret;
  r = await Webhook.handler({ httpMethod: "POST", headers: { "stripe-signature": "t=" + ts + ",v1=deadbeef" }, body: raw });
  check("webhook rejects a bad Stripe signature", r.statusCode === 400);

  const eventRaw = JSON.stringify({ type: "checkout.session.completed", data: { object: paid } });
  const eventTs = Math.floor(Date.now() / 1000);
  const eventSig = crypto.createHmac("sha256", secret).update(eventTs + "." + eventRaw, "utf8").digest("hex");
  r = await Webhook.handler({ httpMethod: "POST", headers: { "Stripe-Signature": "t=" + eventTs + ",v1=" + eventSig }, body: eventRaw });
  body = JSON.parse(r.body);
  check("paid session without GELATO_API_KEY returns preview-only Gelato payload, not a placed order",
    body.mode === "preview-only" && body.payload.orderReferenceId === "cs_test_123" && !body.gelato);

  process.env.GELATO_API_KEY = "gelato-test-key";
  global.fetch = async (url, opts) => {
    check("fulfillment posts the Gelato v4 order with the API key and session id",
      url === "https://order.gelatoapis.com/v4/orders" && opts.headers["X-API-KEY"] === "gelato-test-key"
      && JSON.parse(opts.body).orderReferenceId === "cs_test_123");
    return { ok: true, status: 200, text: async () => JSON.stringify({ id: "gelato-from-stripe", orderType: "draft" }) };
  };
  const paidWithFiles = JSON.parse(JSON.stringify(paid));
  paidWithFiles.metadata = C.buildStripeSessionPayload(design, {
    fileUrls: { front: "https://cdn.zabbadat.com/front.png", back: "https://cdn.zabbadat.com/back.png" }
  }).metadata;
  const fileRaw = JSON.stringify({ type: "checkout.session.completed", data: { object: paidWithFiles } });
  const fileTs = Math.floor(Date.now() / 1000);
  const fileSig = crypto.createHmac("sha256", secret).update(fileTs + "." + fileRaw, "utf8").digest("hex");
  r = await Webhook.handler({ httpMethod: "POST", headers: { "stripe-signature": "t=" + fileTs + ",v1=" + fileSig }, body: fileRaw });
  body = JSON.parse(r.body);
  check("configured Gelato key plus public PNG URLs returns the real Gelato draft response",
    body.mode === "gelato-draft" && body.gelato.id === "gelato-from-stripe");

  global.fetch = origFetch;
  delete process.env.STRIPE_WEBHOOK_SECRET;
  delete process.env.GELATO_API_KEY;

  const failed = R.filter((x) => !x).length;
  console.log("\n" + (R.length - failed) + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
