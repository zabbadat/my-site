/* Gelato Order API v4 draft payload builder for the Zabbadat Custom Shirt Studio.
 * Pure helpers: Node tests and the Netlify function share this file. Browser: window.ZabGelatoOrder.
 * Never invents a placed order or a Gelato order id.
 */
(function (root) {
  "use strict";

  var GELATO_ORDERS_URL = "https://order.gelatoapis.com/v4/orders";
  var PRODUCT_UID_PREFIX = "apparel_product_gca_t-shirt_gsc_crewneck_gcu_unisex_gqa_prm_gsi_";
  var PRODUCT_UID_SUFFIX = "_gpr_4-0_bella-and-canvas_3001";

  var SIZE_SLUG = { S: "s", M: "m", L: "l", XL: "xl", "2XL": "2xl", "3XL": "3xl" };
  var COLOR_SLUG = {
    black: "black",
    white: "white",
    "dark-grey-heather": "dark-grey-heather",
    "athletic-heather": "athletic-heather",
    "honey-gold": "gold"
  };

  var SPOT_TO_GELATO = {
    front: "front",
    back: "back",
    sleeveLeft: "sleeve-left",
    sleeveRight: "sleeve-right"
  };

  function productUid(size, colorId) {
    var gsi = SIZE_SLUG[size];
    var gco = COLOR_SLUG[colorId];
    if (!gsi || !gco) return "";
    return PRODUCT_UID_PREFIX + gsi + "_gco_" + gco + PRODUCT_UID_SUFFIX;
  }

  function isPublicHttpUrl(url) {
    if (!url || typeof url !== "string") return false;
    try {
      var u = new URL(url);
      return (u.protocol === "https:" || u.protocol === "http:") && !!u.hostname && u.hostname !== "localhost" && u.hostname !== "127.0.0.1";
    } catch (e) {
      return false;
    }
  }

  function fileTypeForSpot(spotId, spot) {
    if (spotId === "front" && spot && spot.placement === "left-chest" && spot.embroidery) return "chest-left-embroidery";
    return SPOT_TO_GELATO[spotId] || "";
  }

  function activeSpotIds(design) {
    var spots = (design && design.spots) || {};
    return ["front", "back", "sleeveLeft", "sleeveRight"].filter(function (id) {
      var s = spots[id];
      return s && s.layout && s.layout !== "none";
    });
  }

  function defaultAddress(input) {
    var a = input || {};
    return {
      firstName: String(a.firstName || "Zabbadat").slice(0, 60),
      lastName: String(a.lastName || "Studio").slice(0, 60),
      addressLine1: String(a.addressLine1 || "1 Hive Street").slice(0, 120),
      addressLine2: String(a.addressLine2 || "").slice(0, 120),
      city: String(a.city || "Austin").slice(0, 80),
      state: String(a.state || "TX").slice(0, 40),
      postCode: String(a.postCode || "78701").slice(0, 20),
      country: "US",
      email: String(a.email || "studio@zabbadat.com").slice(0, 120),
      phone: String(a.phone || "5125550100").slice(0, 40)
    };
  }

  function buildDraftPayload(design, fileUrls, opts) {
    opts = opts || {};
    design = design || {};
    fileUrls = fileUrls || {};
    var files = [];
    activeSpotIds(design).forEach(function (id) {
      var type = fileTypeForSpot(id, design.spots[id]);
      var url = fileUrls[id] || fileUrls[type] || "";
      files.push({ type: type, url: url, fitMethod: "meet" });
    });
    var qty = Math.max(1, Math.min(25, parseInt(design.quantity, 10) || 1));
    var orderType = opts.orderType === "order" ? "order" : "draft";
    return {
      orderType: orderType,
      orderReferenceId: String(opts.orderReferenceId || design.orderReferenceId || "zabbadat-merch-draft"),
      customerReferenceId: String(opts.customerReferenceId || design.customerReferenceId || "zabbadat-studio"),
      currency: "USD",
      items: [
        {
          itemReferenceId: "zabbadat-bella-3001",
          productUid: productUid(design.size || "M", design.colorId || "black"),
          files: files,
          quantity: qty
        }
      ],
      shipmentMethodUid: "standard",
      shippingAddress: defaultAddress(opts.shippingAddress || design.shippingAddress)
    };
  }

  function validateDesign(design) {
    var errors = [];
    if (!design || typeof design !== "object") return { ok: false, errors: ["Design is missing."] };
    if (!SIZE_SLUG[design.size]) errors.push("Size must be S, M, L, XL, 2XL, or 3XL.");
    if (!COLOR_SLUG[design.colorId]) errors.push("Shirt color is not a studio color.");
    var spots = design.spots || {};
    ["front", "back", "sleeveLeft", "sleeveRight"].forEach(function (id) {
      var s = spots[id];
      if (!s) { errors.push("Missing print spot: " + id); return; }
      if (["none", "logo", "phrase", "logo-phrase"].indexOf(s.layout) < 0) errors.push(id + " layout is invalid.");
      if (s.layout === "logo" || s.layout === "logo-phrase") {
        if (!s.logoId) errors.push(id + " needs a logo.");
      }
      if (s.layout === "phrase" || s.layout === "logo-phrase") {
        var phrase = s.phraseId === "custom" ? String(s.customPhrase || "").trim() : s.phraseId;
        if (!phrase) errors.push(id + " needs a phrase.");
      }
    });
    if (spots.front) {
      if (["center-chest", "left-chest"].indexOf(spots.front.placement) < 0) errors.push("Front placement must be Center Chest or Left Chest.");
      if (spots.front.embroidery && spots.front.placement !== "left-chest") errors.push("Embroidery is only available with Left Chest.");
    }
    if (spots.back && ["upper-back", "center-back"].indexOf(spots.back.placement) < 0) errors.push("Back placement must be Upper Back or Center Back.");
    var qty = parseInt(design.quantity, 10);
    if (!(qty >= 1 && qty <= 25)) errors.push("Quantity must be between 1 and 25.");
    if (!activeSpotIds(design).length) errors.push("Choose at least one print spot.");
    var uid = productUid(design.size, design.colorId);
    if (!uid) errors.push("Could not map size and color to a Gelato productUid.");
    return { ok: errors.length === 0, errors: errors, productUid: uid };
  }

  function validatePayload(payload) {
    var errors = [];
    if (!payload || (payload.orderType !== "draft" && payload.orderType !== "order")) errors.push("orderType must be draft or order.");
    if (!payload || !payload.orderReferenceId) errors.push("orderReferenceId is required.");
    if (!payload || !payload.customerReferenceId) errors.push("customerReferenceId is required.");
    if (!payload || payload.currency !== "USD") errors.push("currency must be USD.");
    var item = payload && payload.items && payload.items[0];
    if (!item) errors.push("items[0] is required.");
    else {
      if (!item.productUid || item.productUid.indexOf("bella-and-canvas_3001") < 0) errors.push("productUid must be Bella+Canvas 3001.");
      if (!item.quantity || item.quantity < 1) errors.push("quantity must be at least 1.");
      if (!Array.isArray(item.files) || !item.files.length) errors.push("At least one print file is required.");
      (item.files || []).forEach(function (f, i) {
        var allowed = ["front", "back", "sleeve-left", "sleeve-right", "chest-left-embroidery"];
        if (allowed.indexOf(f.type) < 0) errors.push("files[" + i + "].type is not a Gelato print area.");
      });
    }
    if (!payload || !payload.shippingAddress || payload.shippingAddress.country !== "US") errors.push("US shippingAddress is required.");
    return { ok: errors.length === 0, errors: errors };
  }

  function mapStripeShipping(session) {
    var ship = (session && (session.shipping_details || session.collected_information && session.collected_information.shipping_details)) || {};
    var addr = ship.address || {};
    var cust = (session && session.customer_details) || {};
    var name = String(ship.name || cust.name || "Zabbadat Customer").trim();
    var parts = name.split(/\s+/);
    return {
      firstName: parts[0] || "Zabbadat",
      lastName: parts.slice(1).join(" ") || "Customer",
      addressLine1: String(addr.line1 || "").slice(0, 120),
      addressLine2: String(addr.line2 || "").slice(0, 120),
      city: String(addr.city || "").slice(0, 80),
      state: String(addr.state || "").slice(0, 40),
      postCode: String(addr.postal_code || "").slice(0, 20),
      country: String(addr.country || "US").slice(0, 2).toUpperCase() || "US",
      email: String(cust.email || session.customer_email || "").slice(0, 120),
      phone: String(cust.phone || ship.phone || "").slice(0, 40)
    };
  }

  function publicFileUrlsReady(fileUrls, design) {
    var ids = activeSpotIds(design);
    if (!ids.length) return false;
    return ids.every(function (id) { return isPublicHttpUrl((fileUrls || {})[id]); });
  }

  var api = {
    GELATO_ORDERS_URL: GELATO_ORDERS_URL,
    SIZE_SLUG: SIZE_SLUG,
    COLOR_SLUG: COLOR_SLUG,
    SPOT_TO_GELATO: SPOT_TO_GELATO,
    productUid: productUid,
    isPublicHttpUrl: isPublicHttpUrl,
    fileTypeForSpot: fileTypeForSpot,
    activeSpotIds: activeSpotIds,
    defaultAddress: defaultAddress,
    mapStripeShipping: mapStripeShipping,
    buildDraftPayload: buildDraftPayload,
    validateDesign: validateDesign,
    validatePayload: validatePayload,
    publicFileUrlsReady: publicFileUrlsReady
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.ZabGelatoOrder = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
