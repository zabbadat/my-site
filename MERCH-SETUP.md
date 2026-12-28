# Zabbadat Custom Shirt Studio setup

The studio lives at `/merch` and stays unlinked from the homepage until you are ready. Checkout and Gelato fulfillment stay in preview-only mode until these Netlify env vars exist. The functions never invent a Checkout URL, payment, or placed Gelato order.

## Netlify env vars

| Var | Purpose |
|---|---|
| `STRIPE_SECRET_KEY` | Stripe secret key (`sk_test_...` or `sk_live_...`). Used by `create-merch-checkout` to open Checkout. |
| `STRIPE_WEBHOOK_SECRET` | Signing secret (`whsec_...`) for the merch webhook. |
| `GELATO_API_KEY` | Gelato API key. Used after payment to submit the Order API v4 payload. |

Optional: `GELATO_ORDER_TYPE=draft` (default) or `GELATO_ORDER_TYPE=order`. Leave `draft` until you are ready for live printing. `SITE_URL` defaults to `https://www.zabbadat.com`.

## Stripe webhook

Developers → Webhooks → Add endpoint:

- URL: `https://www.zabbadat.com/.netlify/functions/stripe-merch-webhook`
- Event: `checkout.session.completed`

Copy the signing secret into `STRIPE_WEBHOOK_SECRET`.

Checkout success returns to `/merch?checkout=success&session_id={CHECKOUT_SESSION_ID}`. Cancel returns to `/merch?checkout=canceled`.

## Pricing

The server charges **$29.99** per Bella+Canvas 3001 shirt plus US shipping of **$4.99** for the first shirt and **$0.99** for each extra shirt. Quantity is 1–25. A client-supplied retail price that is not $29.99 is rejected.

## Gelato draft vs live order

Paid sessions build a Gelato Order API v4 payload with `orderReferenceId` set to the Stripe Checkout session id. Default `orderType` is `draft`, so Gelato saves the order without printing. When you are ready for live printing, set `GELATO_ORDER_TYPE=order` and redeploy. Public PNG URLs for every active print spot are required before Gelato is called.

## Flip-on checklist

1. Add the three env vars in Netlify.
2. Point the Stripe webhook at the URL above.
3. Host print-ready PNGs and pass those public URLs with the design.
4. Keep `GELATO_ORDER_TYPE=draft` until a test order looks right, then switch to `order`.
