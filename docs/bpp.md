# Brand Profile Picker (BPP) — member perk (staged Dec 6, 2026)

Where: its own band (`#bppSection`, card `#bpp`) right under the whole hero block (title, "Move. Breathe. Play." mission lines) and directly above
the free-starter-pack "Pitch washers, walk your steps" section (`#claim`). Membership section is unchanged.
Shown only when signed in (signed out: the band is hidden, no gap). Nav link "BPP" and footer link "Open BPP" go to `#bpp`, signed in only.

## Name (one spot)
`bpp.js` → `BPP_NAME = { label: "Brand Profile Picture", acronym: "BPP", full: "Brand Profile Picker" }`.
Visible title is "Brand Profile Picture" (an h2, same size as other major section headings). Alternatives kept in the comment: "Brand Profile Picker", "Brand Picker", "Brand Maker".
Every heading, badge, nav/footer link text and aria label is filled from it at load (`[data-bpp-*]` hooks).

## The gate (members-only switch)
- Client default: `BPP_MEMBERS_ONLY = false` in `bpp.js` (used only while the config doc is missing/unread).
- Live switch, no redeploy: Firestore doc `config/bpp` → `{ membersOnly: true }` (Firebase console). Delete it or set false to reopen.
- Server-side: `firestore.rules` `bppAllowed(uid)` — with membersOnly on, only `members/{uid}` with `active == true` and status
  active/trialing may save pictures or pick one of their own. Built-in picks stay open. Non-members' custom pick reverts to a built-in.
- NOTE: rules ship with `firebase deploy --only firestore:rules`, not with Netlify. Until the rules are deployed, the
  live site's catch-all rule denies the bpp writes (the picker still works on that device from its local cache).

## Pictures
- Built-ins: /zd-square.png (Zabbadat logo, default), /zd-v2-icon-512.png (v2 mark), /za-honey-tile.png (Za Honey).
- Uploads / Take photo: conformed to the current face-cover PFP `/zd-square.png` = 512 x 512, PNG colour type 2 (RGB 8-bit,
  no alpha), <= 31,377 bytes. Transparency flattened onto the cover backing #0b0d1a. Detail/colours step down silently
  until it fits (flat colour last, so it always fits). HEIC: native decode, else heic2any (jsdelivr) loaded on demand.
  GIF = first frame. EXIF rotation applied. SVG / empty / non-image refused with one line + "Try another file".
- Storage: `bppPics/{uid}` {choice, updatedAt, n} and `bppPics/{uid}/pics/{id}` {data (PNG data URL), at}; owner only; parent `n` is the picture count, capped at 6 (enforced in rules and the client transaction). Hidden (reported) pictures cannot be deleted, so the id cannot be reused.
  (oldest unselected dropped). Cached per uid in localStorage `zabBpp:{uid}` for instant load.
- Report hook: `ZabBpp.report(uid, picId, reason)` → `bppReports` (create-only). An admin can set `hidden: true` on a
  picture doc; it then stops showing (built-in fallback) and can't be overwritten. No review workflow.
- Account deletion: delete `bppPics/{uid}` and its `pics` subcollection with the rest of the user's data.

## Tests
`node test/bpp.test.js`; rules: `firebase emulators:exec --only firestore --project demo-zab "node test/rules-emulator/bpp.rules.mjs"`.


Caption (verbatim): "Only upload pictures you have the rights to. No one else's face without their consent. Pictures are resized to match the format to cover your face and to keep you undoxed."

heic2any is self-hosted at `/vendor/heic2any.min.js` (not a CDN).

The live webcam Snap preview is CSS-mirrored (a selfie view). The saved picture is taken from the raw, unmirrored camera frame, same orientation as a library upload.

A non-member can delete their own existing pictures while members-only is on (the pick falls back to a built-in if that picture was selected). They cannot upload or replace.

The parent `n` cap is enforced against the app's own writes. A modified client can still rewrite `n` directly (fixed slot ids would close that); left as a note, not changed in this revision.
