// A permanent test peer: signs in with a one-time code, waits in the queue, answers any call,
// sends a real test pattern + tone, and records numbers (bytes, ICE states) to a log file.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const wrtc = require('@roamhq/wrtc');
const WebSocket = require('ws');
const dns = require('node:dns/promises');
const { RTCPeerConnection, RTCSessionDescription, RTCIceCandidate, nonstandard } = wrtc;

const API = 'https://merhaba-server.onrender.com';
const WS = 'wss://merhaba-server.onrender.com/ws';
const LOG = process.env.PEER_LOG || new URL('./peer.log', import.meta.url).pathname;
const code = process.argv[2] || process.env.DEV_CODE;
const TOKENS = process.env.TOKENS_FILE || new URL('./tokens.json', import.meta.url).pathname;
const saveTokens = () => { try { fs.writeFileSync(TOKENS, JSON.stringify({ refreshToken: refreshTok, at: Date.now() }), { mode: 0o600 }); } catch {} };
const loadTokens = () => { try { const t = JSON.parse(fs.readFileSync(TOKENS, 'utf8')); return t.refreshToken || null; } catch { return null; } };
const log = (m) => { const line = `[${new Date().toISOString().slice(11, 19)}] ${m}`; console.log(line); fs.appendFileSync(LOG, line + '\n'); };

let isInitiator = false, token = null, refreshTok = null, ws = null, pc = null, iceServers = [], session = null, attempt = 0, timer = null;

async function signIn() {
  const r = await fetch(API + '/v1/dev/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
  const j = await r.json();
  if (!r.ok || !j.ok) throw new Error('dev token: ' + JSON.stringify(j).slice(0, 200));
  token = j.data.accessToken;
  refreshTok = j.data.refreshToken || refreshTok;
  saveTokens();
  log('signed in, token ' + token.length + ' chars, ' + j.data.expiresIn + 's');
}

async function withIpLiterals(list) {
  const out = [];
  for (const s of list) {
    const urls = Array.isArray(s.urls) ? s.urls : [s.urls];
    for (const u of urls) {
      out.push({ urls: u, username: s.username, credential: s.credential });
      const m = /^(stuns?|turns?):([^:?]+):(\d+)(\?transport=\w+)?$/.exec(u);
      if (!m) continue;
      try {
        const { address } = await dns.lookup(m[2], { family: 4 });
        out.push({ urls: `${m[1]}:${address}:${m[3]}${m[4] || ''}`, username: s.username, credential: s.credential });
      } catch {}
    }
  }
  return out;
}

function send(obj) {
  if (!ws || ws.readyState !== 1) { log('WS closed, dropped: ' + obj.type); return; }
  ws.send(JSON.stringify(obj));
}

function media(pc) {
  const as = new nonstandard.RTCAudioSource();
  const at = as.createTrack();
  pc.addTrack(at);
  let n = 0;
  setInterval(() => {
    const samples = new Int16Array(480);
    for (let i = 0; i < 480; i++) samples[i] = Math.round(Math.sin((2 * Math.PI * 440 * (n * 480 + i)) / 48000) * 3000);
    n++;
    try { as.onData({ samples, sampleRate: 48000, bitsPerSample: 16, channelCount: 1, numberOfFrames: 480 }); } catch {}
  }, 10);
  const vs = new nonstandard.RTCVideoSource();
  const vt = vs.createTrack();
  pc.addTrack(vt);
  // This video source takes I420 (w*h*1.5), not RGBA: an RGBA frame throws and the encoder stays
  // silent, which is exactly what showed up as video_in=0B on both peers.
  const w = 320, h = 240;
  const yuv = (r, g, b) => [Math.round(0.299 * r + 0.587 * g + 0.114 * b), Math.round(-0.169 * r - 0.331 * g + 0.5 * b + 128), Math.round(0.5 * r - 0.419 * g - 0.081 * b + 128)];
  const barA = yuv(20, 200, 120), barB = yuv(30, 70, 110);
  let f = 0, frameErrors = 0;
  setInterval(() => {
    f++;
    const buf = new Uint8Array(w * h * 1.5);
    const shift = (f * 6) % 80;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const bar = Math.floor(((x + shift) % 80) / 40) % 2;
        buf[y * w + x] = bar ? barA[0] : barB[0];
      }
    }
    const cw = w / 2, ch = h / 2, off = w * h;
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const bar = Math.floor((((x * 2) + shift) % 80) / 40) % 2;
        buf[off + y * cw + x] = bar ? barA[1] : barB[1];
        buf[off + cw * ch + y * cw + x] = bar ? barA[2] : barB[2];
      }
    }
    try { vs.onFrame({ width: w, height: h, data: buf }); }
    catch (e) { if (frameErrors++ < 3) log('video frame failed: ' + e.message); }
  }, 100);
  log('synthetic audio (440Hz) + video (moving bars) attached');
}

function startPeer() {
  // closePeer() wipes the session, and every signal carries it: without this the answer goes out
  // with session:null and the server drops it. Same bug the browser client had.
  const keepSession = session;
  closePeer();
  session = keepSession;
  pc = new RTCPeerConnection({ iceServers });
  media(pc);
  const kinds = {};
  pc.onicecandidate = (e) => {
    if (!e.candidate) { log('gathering done, candidates: ' + JSON.stringify(kinds)); return; }
    const t = (/(\w+) typ (\w+)/.exec(e.candidate.candidate) || [])[2] || '?';
    kinds[t] = (kinds[t] || 0) + 1;
    send({ type: 'signal', session, room: session, data: { kind: 'ice', ...e.candidate.toJSON() } });
  };
  pc.ontrack = (e) => log('incoming track: ' + e.track.kind);
  pc.oniceconnectionstatechange = () => log('iceConnectionState=' + pc.iceConnectionState);
  pc.onconnectionstatechange = () => log('connectionState=' + pc.connectionState);
  pc.onicecandidateerror = (e) => log('icecandidateerror code=' + (e.errorCode ?? '') + ' text=' + (e.errorText || '') + ' url=' + (e.url || '') + ' ' + (e.address || '') + ':' + (e.port || ''));
  clearInterval(pc._stats);
  pc._stats = setInterval(async () => {
    if (!pc) return;
    try {
      const s = await pc.getStats();
      let aIn = 0, vIn = 0, out = 0, level = 0, pair = '';
      s.forEach((x) => {
        if (x.type === 'inbound-rtp' && x.kind === 'audio') { aIn = x.bytesReceived; level = x.audioLevel || 0; }
        if (x.type === 'inbound-rtp' && x.kind === 'video') vIn = x.bytesReceived;
        if (x.type === 'outbound-rtp') out += x.bytesSent || 0;
        if (x.type === 'candidate-pair' && x.state === 'succeeded') pair = (x.localCandidateId || '') + '->' + (x.remoteCandidateId || '');
      });
      log(`stats audio_in=${aIn}B (level ${Number(level).toFixed(4)}) video_in=${vIn}B out=${out}B ice=${pc.iceConnectionState} conn=${pc.connectionState}${pair ? ' pair=' + pair : ''}`);
    } catch (e) { log('stats failed: ' + e.message); }
  }, 4000);
  if (isInitiator) {
    (async () => {
      try {
        const o = await pc.createOffer();
        await pc.setLocalDescription(o);
        send({ type: 'signal', session, room: session, data: { kind: 'sdp', type: 'offer', sdp: pc.localDescription.sdp } });
        log('offer sent (session=' + session + ')');
      } catch (e) { log('createOffer failed: ' + e.message); }
    })();
  }
}

function closePeer() {
  if (pc) { clearInterval(pc._stats); try { pc.close(); } catch {} pc = null; }
  session = null;
}

function connect() {
  ws = new WebSocket(WS);
  ws.on('open', () => { log('WS open, hello'); send({ type: 'hello', token }); });
  ws.on('message', async (buf) => {
    let m; try { m = JSON.parse(buf.toString()); } catch { return; }
    const brief = m.type === 'ready' ? `ready iceServers=${(m.iceServers || []).length}` : JSON.stringify(m).slice(0, 300);
    log('<- ' + brief);
    if (m.type === 'ready') {
      // The ICE agent's own resolver fails in this sandbox, so every server is also offered as an IP
      // literal next to its hostname. With only hostnames we gathered nothing but 172.20.x.
      iceServers = await withIpLiterals(m.iceServers || []);
      log('ice servers: ' + iceServers.length + ' entries');
      attempt = 0;
      send({ type: 'find', gender: 'any', countriesInclude: [], countriesExclude: [], languages: [] });
    } else if (m.type === 'queued') { log('in the queue'); }
    else if (m.type === 'no_match') { log('no match yet, still open'); }
    else if (m.type === 'matched') {
      session = m.session || m.room;
      isInitiator = !!m.initiator;
      log('MATCHED session=' + session + ' initiator=' + m.initiator + ' peer=' + JSON.stringify(m.peer || {}).slice(0, 200));
      startPeer();
    } else if (m.type === 'signal') {
      if (!session && (m.session || m.room)) session = m.session || m.room;
      const d = m.data || {};
      if (d.kind === 'sdp') {
        await pc.setRemoteDescription(new RTCSessionDescription({ type: d.type, sdp: d.sdp }));
        log('remote sdp: ' + d.type);
        if (d.type === 'offer') {
          const a = await pc.createAnswer();
          await pc.setLocalDescription(a);
          send({ type: 'signal', session, room: session, data: { kind: 'sdp', type: 'answer', sdp: pc.localDescription.sdp } });
          log('answer sent (session=' + session + ')');
        }
      } else if (d.kind === 'ice') {
        try { await pc.addIceCandidate(new RTCIceCandidate({ candidate: d.candidate, sdpMid: d.sdpMid, sdpMLineIndex: d.sdpMLineIndex })); } catch (e) { log('addIceCandidate: ' + e.message); }
      }
    } else if (m.type === 'call_invite') {
      // A friend call rings over the socket; it is accepted over HTTP and then joined here.
      log('CALL INVITE ' + m.callId + ' from ' + JSON.stringify(m.peer || {}).slice(0, 160));
      try {
        const r = await fetch(API + '/v1/calls/' + m.callId + '/accept', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: '{}' });
        const j = await r.json().catch(() => ({}));
        log('accept -> ' + r.status + ' ' + JSON.stringify(j).slice(0, 160));
        if (r.ok) { send({ type: 'join', callId: m.callId }); log('joined call ' + m.callId); }
      } catch (e) { log('accept failed: ' + e.message); }
    } else if (m.type === 'peer_left') { log('peer left'); closePeer(); send({ type: 'find', gender: 'any', countriesInclude: [], countriesExclude: [], languages: [] }); }
  });
  ws.on('close', (c, r) => {
    log('WS closed ' + c + ' ' + (r || ''));
    closePeer();
    const wait = [1000, 2000, 4000, 8000][attempt] || 10000; attempt++;
    clearTimeout(timer);
    timer = setTimeout(async () => { try { if (refreshTok) { const r = await fetch(API + '/v1/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: refreshTok }) }); const j = await r.json(); if (r.ok && j.ok) { token = j.data.accessToken; refreshTok = j.data.refreshToken || refreshTok; saveTokens(); log('token refreshed'); } else { await signIn(); } } else { await signIn(); } connect(); } catch (e) { log('reconnect failed: ' + e.message); setTimeout(connect, 5000); } }, wait);
  });
  ws.on('error', (e) => log('WS error ' + e.message));
}

// A saved refresh token keeps window after window alive without minting a new code each time.
refreshTok = loadTokens();
if (refreshTok) {
  try {
    const r = await fetch(API + '/v1/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: refreshTok }) });
    const j = await r.json();
    if (r.ok && j.ok) { token = j.data.accessToken; refreshTok = j.data.refreshToken || refreshTok; saveTokens(); log('signed in with the saved refresh token'); }
    else log('saved refresh token refused: ' + JSON.stringify(j).slice(0, 120));
  } catch (e) { log('refresh at start failed: ' + e.message); }
}
if (!token) {
  if (!code) { console.error('no token and no code'); process.exit(2); }
  await signIn();
}
connect();
