import tls from 'node:tls';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const WebSocket = require('ws');
const MAGIC = 0x2112a442;

const t = JSON.parse(fs.readFileSync('tokens.json', 'utf8'));
const rr = await fetch('https://merhaba-server.onrender.com/v1/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: t.refreshToken }) });
const jj = await rr.json();
fs.writeFileSync('tokens.json', JSON.stringify({ refreshToken: jj.data.refreshToken, at: Date.now() }, { mode: 0o600 }));

const servers = await new Promise((res) => {
  const ws = new WebSocket('wss://merhaba-server.onrender.com/ws');
  ws.on('open', () => ws.send(JSON.stringify({ type: 'hello', token: jj.data.accessToken })));
  ws.on('message', (b) => { const m = JSON.parse(b.toString()); if (m.type === 'ready') { ws.close(); res(m.iceServers); } });
  setTimeout(() => res([]), 15000);
});
const turn = servers.find((s) => String(s.urls).startsWith('turns:'));
const m2 = /^(turns?):([^:?]+):(\d+)/.exec(String(turn.urls)); const host = m2[2]; const port = m2[3];
console.log('trying', host + ':' + port, 'with credentials:', typeof turn.username === 'string', typeof turn.credential === 'string');

const pad = (n) => Buffer.alloc((4 - (n % 4)) % 4);
function attr(type, val) { const h = Buffer.alloc(4); h.writeUInt16BE(type, 0); h.writeUInt16BE(val.length, 2); return Buffer.concat([h, val, pad(val.length)]); }
function packet(type, attrs, tid) { const body = Buffer.concat(attrs); const h = Buffer.alloc(20); h.writeUInt16BE(type, 0); h.writeUInt16BE(body.length, 2); h.writeUInt32BE(MAGIC, 4); tid.copy(h, 8); return Buffer.concat([h, body]); }
function withIntegrity(type, attrs, tid, key) {
  const body = Buffer.concat(attrs);
  const h = Buffer.alloc(20); h.writeUInt16BE(type, 0); h.writeUInt16BE(body.length + 24, 2); h.writeUInt32BE(MAGIC, 4); tid.copy(h, 8);
  const hmac = crypto.createHmac('sha1', key).update(Buffer.concat([h, body])).digest();
  return Buffer.concat([h, body, attr(0x0008, hmac)]);
}
function parse(buf) {
  const type = buf.readUInt16BE(0), len = buf.readUInt16BE(2);
  const out = { type, attrs: [] };
  let off = 20;
  while (off < 20 + len) {
    const t = buf.readUInt16BE(off), l = buf.readUInt16BE(off + 2);
    out.attrs.push({ t, v: buf.subarray(off + 4, off + 4 + l) });
    off += 4 + l + ((4 - (l % 4)) % 4);
  }
  return out;
}
const errCode = (p) => { const a = p.attrs.find((x) => x.t === 0x0009); if (!a) return null; const cls = a.v[2] & 0x07; const num = a.v[3]; return { code: cls * 100 + num, reason: a.v.subarray(4).toString() }; };
const get = (p, t) => p.attrs.find((x) => x.t === t)?.v;

const sock = tls.connect({ host, port: Number(port), servername: host, rejectUnauthorized: false });
sock.setTimeout(8000);
let stage = 'first';
let tid = crypto.randomBytes(12);
sock.on('secureConnect', () => {
  console.log('tcp connected');
  sock.write(packet(0x0003, [attr(0x0019, Buffer.from([17, 0, 0, 0]))], tid));
});
let buf = Buffer.alloc(0);
sock.on('data', (d) => {
  buf = Buffer.concat([buf, d]);
  while (buf.length >= 20) {
    const len = buf.readUInt16BE(2);
    if (buf.length < 20 + len) break;
    const p = parse(buf.subarray(0, 20 + len));
    buf = buf.subarray(20 + len);
    const e = errCode(p);
    console.log(stage, 'response type=0x' + p.type.toString(16), 'error=' + JSON.stringify(e));
    if (stage === 'first' && p.type === 0x0113) {
      const realm = get(p, 0x0014), nonce = get(p, 0x0015);
      const key = crypto.createHash('md5').update(turn.username + ':' + realm.toString() + ':' + turn.credential).digest();
      tid = crypto.randomBytes(12);
      const attrs = [attr(0x0019, Buffer.from([17, 0, 0, 0])), attr(0x0017, Buffer.from([1, 0, 0, 0])), attr(0x8022, Buffer.from('instinct-probe')), attr(0x0006, Buffer.from(turn.username)), attr(0x0014, realm), attr(0x0015, nonce)];
      stage = 'authed';
      sock.write(withIntegrity(0x0003, attrs, tid, key));
    } else {
      const relay = get(p, 0x0016);
      if (relay) console.log('relay address', relay.subarray(4, 8).join('.') + ':' + relay.readUInt16BE(2));
      sock.end();
      process.exit(0);
    }
  }
});
sock.on('error', (e) => { console.log('tcp error', e.message); process.exit(1); });
sock.on('timeout', () => { console.log('timeout'); process.exit(1); });
