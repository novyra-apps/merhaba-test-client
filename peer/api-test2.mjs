import fs from 'node:fs';
const API = 'https://merhaba-server.onrender.com';
const rows = []; const rec = (i, r, n) => rows.push({ item: i, result: r, note: String(n ?? '').slice(0, 200) });
async function tokens(f) { const t = JSON.parse(fs.readFileSync(f, 'utf8')); const r = await fetch(API + '/v1/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: t.refreshToken }) }); const j = await r.json(); fs.writeFileSync(f, JSON.stringify({ refreshToken: j.data.refreshToken, at: Date.now() }, { mode: 0o600 })); return j.data.accessToken; }
async function call(method, path, { token, json, body, headers = {} } = {}) {
  const t0 = Date.now(); const h = { ...headers }; if (token) h.authorization = 'Bearer ' + token; if (json !== undefined) h['content-type'] = 'application/json';
  const r = await fetch(API + path, { method, headers: h, body: json !== undefined ? JSON.stringify(json) : body }); const ms = Date.now() - t0;
  const text = await r.text(); let p = null; try { p = JSON.parse(text); } catch {}
  return { status: r.status, ms, body: p ?? text.slice(0, 160) };
}
const A = await tokens('tokens.json'), B = await tokens('tokens-b.json');
const idA = (await call('GET', '/v1/me', { token: A })).body.data.id;
const idB = (await call('GET', '/v1/me', { token: B })).body.data.id;

// friendship again, clean
await call('DELETE', `/v1/friends/${idB}`, { token: A });
let r = await call('POST', `/v1/friends/${idA}`, { token: B }); rec('B re-requests A', r.status, JSON.stringify(r.body?.data ?? r.body?.error));
r = await call('POST', `/v1/friends/${idB}/accept`, { token: A }); rec('A accepts again', r.status, JSON.stringify(r.body?.data ?? r.body?.error));
r = await call('GET', '/v1/friends', { token: A }); rec('friends now', r.status, `count=${(r.body?.data?.friends ?? []).length}`);

// messages
const t = 'نص ' + Date.now();
r = await call('POST', `/v1/chats/${idB}/messages`, { token: A, json: { text: t } }); const mid = r.body?.data?.id; rec('A sends text (friends)', r.status, `${r.ms}ms id=${mid}`);
r = await call('GET', `/v1/chats/${idA}/messages`, { token: B }); rec('B reads (friends)', r.status, `${r.ms}ms count=${(r.body?.data?.messages ?? []).length}`);
r = await call('GET', '/v1/chats', { token: B }); const ch = (r.body?.data?.chats ?? [])[0]; rec('B chats + unread', r.status, `${r.ms}ms unread=${ch?.unread ?? '?'}`);
r = await call('POST', `/v1/chats/${idA}/read`, { token: B, json: { lastId: Number(mid) || 0 } }); rec('B marks read', r.status, `${r.ms}ms`);
r = await call('GET', '/v1/chats', { token: B }); rec('unread after read', r.status, `unread=${((r.body?.data?.chats ?? [])[0]?.unread ?? '?')}`);
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001' + '0d0a2db4', 'hex');
r = await call('POST', '/v1/posts', { token: A, body: png, headers: { 'content-type': 'application/octet-stream', 'x-caption': 'PNG test' } }); rec('POST PNG post', r.status, `${r.ms}ms ${JSON.stringify(r.body?.data ?? r.body?.error).slice(0, 60)}`);
r = await call('POST', `/v1/chats/${idB}/attachment`, { token: A, body: fs.readFileSync('/workspace/merhaba-test/img/post.jpg'), headers: { 'content-type': 'application/octet-stream' } }); rec('A sends image message', r.status, `${r.ms}ms ${JSON.stringify(r.body?.data ?? r.body?.error).slice(0, 70)}`);
r = await call('DELETE', `/v1/chats/${idB}/messages/${mid}`, { token: A }); rec('delete a message', r.status, `${r.ms}ms (route?)`);
r = await call('PATCH', `/v1/me`, { token: A, json: { profileImage: 'https://example.com/x.jpg' } }); rec('set profileImage by URL', r.status, `${r.ms}ms ${JSON.stringify(r.body?.error ?? 'accepted').slice(0, 70)}`);
r = await call('POST', '/v1/me/photo', { token: A, body: fs.readFileSync('/workspace/merhaba-test/img/post.jpg'), headers: { 'content-type': 'application/octet-stream' } }); rec('upload avatar (route?)', r.status, `${r.ms}ms`);

// calls
r = await call('POST', '/v1/calls/invite', { token: A, json: { toId: idB } }); const c1 = r.body?.data?.id; rec('A invites friend B (B socket offline)', r.status, `${r.ms}ms id=${c1} exp=${r.body?.data?.expiresAt}`);
if (c1) { r = await call('POST', `/v1/calls/${c1}/accept`, { token: B }); rec('B accepts (no socket)', r.status, `${r.ms}ms status=${r.body?.data?.status ?? JSON.stringify(r.body?.error)}`); r = await call('GET', `/v1/calls/${c1}`, { token: A }); rec('A reads call state', r.status, `${r.ms}ms status=${r.body?.data?.status}`); }
r = await call('POST', '/v1/calls/invite', { token: A, json: { toId: idB } }); const c2 = r.body?.data?.id; if (c2) { r = await call('POST', `/v1/calls/${c2}/decline`, { token: B }); rec('B declines', r.status, `${r.ms}ms status=${r.body?.data?.status ?? JSON.stringify(r.body?.error)}`); }
r = await call('POST', '/v1/calls/invite', { token: A, json: { toId: idB } }); const c3 = r.body?.data?.id; rec('invite #3 (timeout test)', r.status, `id=${c3}`);

// block → friendship effect
r = await call('POST', `/v1/blocks/${idB}`, { token: A }); rec('A blocks B (2nd time)', r.status, `${r.ms}ms`);
r = await call('GET', '/v1/friends', { token: A }); rec('friends while blocked', r.status, `count=${(r.body?.data?.friends ?? []).length}`);
r = await call('GET', '/v1/posts', { token: A }); const feed = r.body?.data?.posts ?? []; rec('feed while blocked', r.status, `count=${feed.length} anyFromB=${feed.some((p) => p.owner?.id === idB)}`);
r = await call('POST', '/v1/calls/invite', { token: A, json: { toId: idB } }); rec('invite while blocked', r.status, `${r.ms}ms ${JSON.stringify(r.body?.error ?? 'accepted').slice(0, 60)}`);
r = await call('DELETE', `/v1/blocks/${idB}`, { token: A }); rec('unblock', r.status, `${r.ms}ms`);
r = await call('GET', '/v1/friends', { token: A }); rec('friends after unblock', r.status, `count=${(r.body?.data?.friends ?? []).length}`);
r = await call('POST', `/v1/chats/${idB}/messages`, { token: A, json: { text: 'بعد فك الحظر' } }); rec('message after unblock', r.status, `${r.ms}ms ${JSON.stringify(r.body?.error ?? 'accepted').slice(0, 60)}`);
console.log(JSON.stringify(rows));
fs.writeFileSync('api-test2-results.json', JSON.stringify(rows, null, 1));
