# Multiplayer: prior art and the design we chose

Status: built and tested on one machine (two tabs, and two tabs through a local relay). Nothing is hosted.
Date: 2026-12-21.

## What small browser games do

- **Snapshot interpolation.** Each client sends its state at a fixed rate; receivers hold a short buffer and
  draw remote entities a little in the past, interpolating between two snapshots. Source plays back 100 ms
  late by default (`cl_interp 0.1`, 20 updates a second) so one lost packet still leaves a pair to blend
  ([Valve, Source Multiplayer Networking](https://developer.valvesoftware.com/wiki/Source_Multiplayer_Networking),
  [Valve, Interpolation](https://developer.valvesoftware.com/wiki/Interpolation)). Fiedler sizes the buffer to
  survive two lost packets in a row and interpolates with Hermite splines on position and velocity
  ([Gaffer On Games, Snapshot Interpolation](https://gafferongames.com/post/snapshot_interpolation)).
- **Trystero**: serverless WebRTC rooms that use public networks (Nostr, BitTorrent trackers, MQTT) for
  signaling ([Trystero on GitHub](https://github.com/dmotz/trystero)).
- **PeerJS**: WebRTC with a broker; the free cloud broker is shared, and busy apps are told to run their own
  PeerServer ([PeerJS](https://peerjs.com/)).
- **Colyseus**: an authoritative Node room server with state sync, a full framework
  ([Colyseus docs](https://docs.colyseus.io/)).
- **geckos.io**: client/server UDP-like channels over WebRTC with a Node server
  ([geckos.io](https://github.com/geckosio/geckos.io)).
- **A plain WebSocket relay**: the server forwards room messages and knows nothing about the game. The
  [`ws`](https://github.com/websockets/ws) package is the usual Node choice.
- **BroadcastChannel**: same-origin tabs in one browser can message each other with no server
  ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel)).

## What we adopted

- **Snapshot interpolation, 20 Hz, 100 ms buffer, Hermite position**, as Valve and Fiedler describe. Past the
  newest snapshot we extrapolate along the velocity (with gravity in the air) for at most 200 ms, then hold. A
  jump larger than the motion explains snaps instead of sweeping. Spin and flip blend within a trick and snap
  across the reset at takeoff and landing.
- **No clock sync.** Each buffer keeps `sender time - receive time` of the fastest recent snapshot and relaxes
  it by 10 ms a second, so playback follows a route that gets slower. This is the min-latency trick from the
  same articles, and it means the relay never has to stamp anything.
- **Every rider is authoritative over itself.** There is no shared world state to agree on: the mountain is
  deterministic, so each copy already matches. "Host" only makes up a room code.
- **Two transports behind one interface** (`game/src/net/transport.js`): BroadcastChannel for two tabs on one
  computer (tonight's tests, nothing leaves the machine) and a WebSocket relay (`server/relay.mjs`) for play
  across machines.
- **The relay** is about 200 lines on `ws` 8.23.4, pinned exactly: that release fixes every advisory in
  [websockets/ws security advisories](https://github.com/websockets/ws/security/advisories) as of
  2026-12-18 (the two newest highs were patched in 8.23.4). Rooms by code, 8 riders a room, 8 KB messages,
  60 messages a second per socket with a burst of 120, `id` spoofing dropped, `leave` sent on close, a ping
  every 15 s, `/health` for monitoring. It binds to 127.0.0.1 unless given `--host`, and `--origin` limits
  which site may connect.

## What we rejected, and why

- **Trystero and the PeerJS cloud**: both depend on public third-party signaling. We will not put riders on
  infrastructure we do not run, and the owner has not approved any external service.
- **WebRTC data channels (for now)**: unreliable, unordered channels would suit 20 Hz snapshots better than
  TCP, but across the internet they need STUN, often TURN, and still a signaling server. The relay is the
  signaling server we would need anyway; adding WebRTC on top of it is the natural next step once the relay
  is hosted (see below). On one machine it buys nothing.
- **Colyseus and geckos.io**: an authoritative server simulation is the right call for a competitive race with
  collisions, but rider physics live in the browser today, and porting the controller to a server is a large
  job for a feature that does not need authority yet.
- **Lockstep**: needs every client's input every tick and stalls on the slowest; wrong for a drop-in hill.

## Protocol

JSON objects, each with a type `t` and the sender's `id` (see `game/src/net/protocol.js`):
`hello` (name, outfit color; everyone answers a newcomer), `s` (state snapshot, 20 Hz, about 300 bytes:
position, velocity, facing, body yaw, board normal, grounded, air, spin, flip, grab, crouch, lean, edge, press,
bail, rail, switch, and the last trick's name for 2.5 s), `trick` (landed trick, bail), `bye`. The relay adds
`welcome`, `leave` and `error`. A background tab sends a keep-alive snapshot every 250 ms (throttled to about
1 s by the browser) so it is not timed out; silence for 12 s removes a rider.

## Measured on this machine (2026-12-21)

Two tabs, one Chromium; the sender also streamed its position every frame so the receiver could compare.
BroadcastChannel: 20 Hz received, 0 late, 0.3% of frames extrapolated, interpolation error mean 0.8-2 cm,
p95 4.3-4.6 cm. Relay on localhost: 20.0 Hz, 0 extrapolated, mean 0.6 cm, p95 3.6 cm, max 15 cm. The rare
larger errors (8 of 730 samples over 10 cm) line up with the sender's frame stalls in a background tab.

## Still to do for internet play

1. Host `server/relay.mjs` behind TLS (`wss://`), with `--host` and `--origin` set; that is a deploy and waits
   for the owner. Our edge is Cloudflare Tunnel, which proxies WebSockets.
2. Put the default relay address in the game once there is one.
3. Then, optionally, WebRTC data channels signaled through the relay, with the relay as the fallback.
4. Rider-to-rider collisions, a race start everyone sees, and room chat are out of scope so far.
