import fs from 'node:fs';
import dns from 'node:dns/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const wrtc = require('@roamhq/wrtc');
const WebSocket = require('ws');
const { RTCPeerConnection } = wrtc;
const API = 'https://merhaba-server.onrender.com';

const t = JSON.parse(fs.readFileSync('tokens.json', 'utf8'));
const rr = await fetch(API + '/v1/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: t.refreshToken }) });
const j = await rr.json();
fs.writeFileSync('tokens.json', JSON.stringify({ refreshToken: j.data.refreshToken, at: Date.now() }, { mode: 0o600 }));

const ice = await new Promise((res) => {
  const ws = new WebSocket('wss://merhaba-server.onrender.com/ws');
  ws.on('open', () => ws.send(JSON.stringify({ type: 'hello', token: j.data.accessToken })));
  ws.on('message', (b) => { const m = JSON.parse(b.toString()); if (m.type === 'ready') { ws.close(); res(m.iceServers || []); } });
  setTimeout(() => res([]), 15000);
});
console.log('servers from ready:', ice.length);

// Turn every URL into an IP literal: the ICE agent's own resolver is the thing that failed.
const out = [];
for (const s of ice) {
  const urls = Array.isArray(s.urls) ? s.urls : [s.urls];
  for (const u of urls) {
    out.push({ urls: u, username: s.username, credential: s.credential });
    const m = /^(stuns?|turns?):([^:?]+):(\d+)(\?transport=\w+)?$/.exec(u);
    if (!m) continue;
    try {
      const { address } = await dns.lookup(m[2], { family: 4 });
      out.push({ urls: `${m[1]}:${address}:${m[3]}${m[4] || ''}`, username: s.username, credential: s.credential });
      console.log('resolved', m[2], '->', address, m[1]);
    } catch (e) { console.log('resolve failed', m[2], e.message); }
  }
}

const pc = new RTCPeerConnection({ iceServers: out });
const cands = [];
const errs = [];
pc.onicecandidate = (e) => { if (e.candidate) cands.push(e.candidate.candidate); };
pc.onicecandidateerror = (e) => errs.push(`code=${e.errorCode} text=${e.errorText} url=${e.url}`);
pc.createDataChannel('probe');
await pc.setLocalDescription(await pc.createOffer());
await new Promise((r) => setTimeout(r, 12000));
const types = cands.map((c) => (/(\w+) typ (\w+)/.exec(c) || [])[2] || '?');
console.log('gathering', pc.iceGatheringState, 'candidates', cands.length);
console.log('types', JSON.stringify(types));
for (const c of cands) console.log('  ', c.replace(/\/\/\/.*/, ''));
console.log('errors', errs.length ? JSON.stringify(errs) : 'none');
pc.close();
process.exit(0);
