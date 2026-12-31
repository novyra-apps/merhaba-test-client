# The test peer (Node) — how it works, how to run it, what it proved

A permanent stand-in for the second person on a call. It signs in as the test account, waits in the
matching queue, answers any call, sends a real tone and a moving test pattern, and writes numbers to a
log. It exists because the cloud browser **cannot do WebRTC at all**: a `RTCPeerConnection` there
gathers **zero** candidates (`{"gathering":"complete","count":0}`), so it can never carry call media.

Everything below runs in the sandbox box that has internet and `node`.

## Files

| file | what it does |
| --- | --- |
| `peer.mjs` | the peer: sign-in, WS, find, offer/answer, ICE, synthetic audio+video, stats every 4s |
| `run-window.sh <secs>` | one coverage window: health check, then keeps the peer alive, restarting it if it dies |
| `cand2.mjs` | ICE capability probe: prints the candidate types the box can actually gather |
| `turnprobe.mjs` / `turnprobe_tls.mjs` | hand-written TURN Allocate (TCP / TLS) to test relay credentials |
| `post.mjs` | publishes a photo post as the test account, then verifies the photo URL |

Never commit `tokens.json`, `tokens-b.json` or the mint key. They are 0600 files next to the scripts.

## Getting in: a one-time code

The server hands out a six-digit code that works once and dies within the hour, behind a key whose
sha256 is the only thing in the repo (`apps/server/src/app.ts`):

```sh
curl -s -X POST https://merhaba-server.onrender.com/v1/dev/code -H "x-dev-key: $(cat .devcode-key)"
```

`mint.sh` does exactly that and prints the six digits. The key lives in `/workspace/merhaba-test/.devcode-key`
(0600). If it ever leaks, a new key is a new sha256 constant in `app.ts` and a push.

The peer trades that code for a token once, then keeps the **refresh token** in `tokens.json`, so later
windows need no code at all.

## Running it

```sh
cd /workspace/merhaba-test/peer
./run-window.sh 105        # ~105 seconds of cover, restarting the peer if it dies
```

A window is one shell command. The platform kills detached processes when a command returns, so cover
is a series of windows with a few seconds between them. Only **one** peer may run per account: the
server allows a single socket per user and answers a second one with `{"type":"error","message":"replaced"}`.

## Two things that were broken and are now fixed

1. **`session` was null on every signal.** `startPeer()` called `closePeer()`, which wiped `session`
   (and `isInitiator`), so the answer and every ICE candidate went out with `session:null`. The server
   drops any signal whose session does not match (`realtime.ts` line 331), so ICE never started. Both
   the browser client and the peer keep the session across `startPeer` now.
2. **The video source needs I420, not RGBA.** `@roamhq/wrtc`'s `RTCVideoSource.onFrame` throws
   `Expected a .byteLength of 115200, not 307200` for an RGBA frame, and a swallowed exception looks
   exactly like "video sends nothing" (`video_in=0B`). Frames are built as YUV420p now, and frame
   errors are logged instead of eaten.

## ICE servers: hostnames fail, IP literals work

The ICE agent inside the native library cannot resolve hostnames in this sandbox (`701 STUN host
lookup received error`), while `node`'s resolver works fine. The peer therefore resolves every
`ready` server itself and offers each one twice: by hostname and by IP literal. With that, gathering
produces a real `srflx` candidate; without it, only `172.20.x` host candidates.

TURN does not work with the credentials the server hands out: every allocation is refused with `400`
on `turn:…:80` TCP and on `turns:…:443` TLS, from libdatachannel and from a hand-written client, and a
deliberately wrong password gets the same `400`. No relay candidate can be obtained.

## What it proved

- Two peers, two accounts, same box: matched, offer/answer with the right session, `ice=connected`,
  audio **and** video both ways (audio ~273 KB each direction, video 150-600 KB received per side).
- A real phone (Ahmad, 0.9.1) calling the peer: `ice=connected` in one second, `video_in=2,756,768`
  bytes over 27 seconds, `audio_in=44,344` bytes, `out=179,973` bytes, then `peer_left` when he hung up.
  A second call repeated it (`video_in=111,381` in the first three seconds).

Direct `srflx` to `srflx` is what carries these calls. Relay is only needed when a network is
symmetric; that is the open gap, and Cloudflare Realtime TURN is the free answer to it (first
1,000 GB of egress per month free, then $0.05/GB).
