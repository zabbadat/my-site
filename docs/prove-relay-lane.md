# Prove non-AI: relay lane

The prove stream publishes the covered canvas (camera with the brand profile picture burned in) over WHIP through the
`youtube-whip` Netlify function with `?lane=prove`. Viewing stays peer to peer (Firebase signaling, Cloudflare TURN).

- Relay: DigitalOcean droplet zabba-relay-nyc (live.zabbadat.com, MediaMTX). Its own path `prove`:
  `http://live.zabbadat.com:8889/prove/whip`, its own publish user and password (root-only on the droplet).
- Netlify env (production, functions): `LIVE_WHIP_URL_PROVE`, `LIVE_WHIP_USER_PROVE`, `LIVE_WHIP_PASSWORD_PROVE` (secret).
  The prove lane never falls back to the washers variables and refuses any URL whose path is not `/prove/...`.
  Lanes allowed by the function: washers (default, unchanged) and prove. Anything else gets a 400.
- YouTube forward: OFF by default. It exists only if `/etc/zabba-relay/youtube-prove.env` exists on the droplet, written by
  `sudo set-key-prove.sh` (hidden prompt). The key never goes in chat, git or Netlify. `sudo set-key-prove.sh --remove` turns it off.
- Never reuse the washers channel or key; the lanes are never linked.

