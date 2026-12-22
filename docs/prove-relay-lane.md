# Prove non-AI: relay lane

The prove Go Live screen has a squared-off broadcast toggle: **Built-in (Zabbadat link)** or **YouTube (via relay)**.
Both modes keep the Brand Profile Picture face cover and the Proof Time clock, and both send only the covered `#proofOut` canvas.

Built-in viewing stays peer to peer (Firebase signaling, Cloudflare TURN). YouTube mode publishes the same covered canvas
over WHIP through the `youtube-whip` Netlify function with `?lane=prove`. If `live.zabbadat.com` is unreachable at start,
the page falls back at once to Built-in. A mid-stream drop reconnects with bounded backoff, then falls back. The camera
and the face cover stay up through reconnect and fallback. The YouTube stream credential stays on the droplet; the page
never asks for it, logs it, or stores it.

- Relay: DigitalOcean droplet zabba-relay-nyc (live.zabbadat.com, MediaMTX). Its own path `prove`:
  `http://live.zabbadat.com:8889/prove/whip`, its own publish user and password (root-only on the droplet).
- Netlify env (production, functions): `LIVE_WHIP_URL_PROVE`, `LIVE_WHIP_USER_PROVE`, `LIVE_WHIP_PASSWORD_PROVE` (secret).
  The prove lane never falls back to the washers variables and refuses any URL whose path is not `/prove/...`.
  Lanes allowed by the function: washers (default, unchanged) and prove. Anything else gets a 400.
- YouTube forward: OFF by default. It exists only if `/etc/zabba-relay/youtube-prove.env` exists on the droplet, written by
  `sudo set-key-prove.sh` (hidden prompt). The key never goes in chat, git or Netlify. `sudo set-key-prove.sh --remove` turns it off.
- Never reuse the washers channel or key; the lanes are never linked.

