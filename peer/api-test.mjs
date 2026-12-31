import fs from 'node:fs';
const API = 'https://merhaba-server.onrender.com';
const rows = [];
const rec = (item, result, note) => { rows.push({ item, result, note: String(note ?? '').slice(0, 220) }); };

async function tokens(file) {
  const t = JSON.parse(fs.readFileSync(file, 'utf8'));
  const r = await fetch(API + '/v1/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: t.refreshToken }) });
  const j = await r.json();
  if (!r.ok || !j.ok) throw new Error('refresh failed ' + file + ' ' + JSON.stringify(j).slice(0, 200));
  fs.writeFileSync(file, JSON.stringify({ refreshToken: j.data.refreshToken, at: Date.now() }, { mode: 0o600 }));
  return j.data.accessToken;
}
async function call(method, path, { token, json, body, headers = {} } = {}) {
  const t0 = Date.now();
  const h = { ...headers };
  if (token) h.authorization = 'Bearer ' + token;
  if (json !== undefined) h['content-type'] = 'application/json';
  const r = await fetch(API + path, { method, headers: h, body: json !== undefined ? JSON.stringify(json) : body });
  const ms = Date.now() - t0;
  const text = await r.text();
  let parsed = null; try { parsed = JSON.parse(text); } catch {}
  return { status: r.status, ms, body: parsed ?? text.slice(0, 200) };
}

const A = await tokens('tokens.json');
const B = await tokens('tokens-b.json');
const meA = (await call('GET', '/v1/me', { token: A })).body?.data?.user ?? (await call('GET', '/v1/me', { token: A })).body?.data;
const meB = (await call('GET', '/v1/me', { token: B })).body?.data?.user ?? (await call('GET', '/v1/me', { token: B })).body?.data;
const idA = meA?.id, idB = meB?.id;
rec('who am I', 'ok', `A=${idA} (${meA?.displayName}) B=${idB} (${meB?.displayName})`);

// 1. account
let r = await call('GET', '/v1/me', { token: A }); rec('GET /v1/me', r.status, `${r.ms}ms fields=${Object.keys(r.body?.data?.user ?? r.body?.data ?? {}).join(',')}`);
r = await call('PATCH', '/v1/me', { token: A, json: { displayName: 'Test Peer', bio: 'peer A bio ' + new Date().toISOString().slice(11, 19) } }); rec('PATCH /v1/me name+bio', r.status, `${r.ms}ms ${JSON.stringify(r.body).slice(0, 100)}`);
r = await call('PATCH', '/v1/me', { token: A, json: { gender: 'male' } }); rec('PATCH /v1/me gender (locked?)', r.status, `${r.ms}ms ${JSON.stringify(r.body?.error ?? r.body).slice(0, 90)}`);
r = await call('PATCH', '/v1/me', { token: A, json: { displayName: '' } }); rec('PATCH /v1/me empty name', r.status, `${r.ms}ms ${JSON.stringify(r.body?.error ?? 'accepted').slice(0, 80)}`);

// 2. posts
const jpg = fs.readFileSync('/workspace/merhaba-test/img/post.jpg');
r = await call('POST', '/v1/posts', { token: A, body: jpg, headers: { 'content-type': 'application/octet-stream', 'x-caption': encodeURIComponent('اختبار A ' + new Date().toISOString().slice(11, 19)) } });
const postA = r.body?.data?.id; rec('POST photo post (JPEG)', r.status, `${r.ms}ms id=${postA}`);
r = await call('POST', '/v1/posts', { token: A, json: { caption: 'نص بلا صورة' } }); rec('POST text-only post', r.status, `${r.ms}ms ${JSON.stringify(r.body?.error ?? r.body).slice(0, 90)}`);
r = await call('POST', '/v1/posts', { token: A, body: Buffer.alloc(3_200_000, 1), headers: { 'content-type': 'application/octet-stream', 'x-caption': 'big' } }); rec('POST oversized image (3.2MB)', r.status, `${r.ms}ms ${JSON.stringify(r.body?.error ?? 'accepted').slice(0, 80)}`);
r = await call('POST', '/v1/posts', { token: A, body: Buffer.from('this is not an image'), headers: { 'content-type': 'application/octet-stream', 'x-caption': 'not image' } }); rec('POST non-image bytes', r.status, `${r.ms}ms ${JSON.stringify(r.body?.error ?? 'accepted').slice(0, 80)}`);
r = await call('GET', '/v1/posts', { token: B }); const feedB = r.body?.data?.posts ?? []; rec('GET /v1/posts as B', r.status, `${r.ms}ms count=${feedB.length} seesA=${feedB.some((p) => p.id === postA)}`);
if (postA) {
  r = await call('POST', `/v1/posts/${postA}/like`, { token: B }); rec('B likes A post', r.status, `${r.ms}ms ${JSON.stringify(r.body?.data ?? r.body?.error).slice(0, 80)}`);
  r = await call('POST', `/v1/posts/${postA}/comments`, { token: B, json: { text: 'تعليق من B' } }); const cid = r.body?.data?.id; rec('B comments', r.status, `${r.ms}ms id=${cid}`);
  r = await call('GET', `/v1/posts/${postA}/comments`, { token: A }); rec('GET comments', r.status, `${r.ms}ms count=${(r.body?.data?.comments ?? []).length}`);
  r = await call('DELETE', `/v1/posts/${postA}/comments/${cid ?? 'x'}`, { token: B }); rec('DELETE own comment', r.status, `${r.ms}ms (route?)`);
  r = await call('POST', `/v1/posts/${postA}`, { token: A, json: { commentsOff: true } }); rec('comments off toggle', r.status, `${r.ms}ms (route?)`);
  r = await call('GET', `/v1/users/${idA}/posts`, { token: B }); rec('GET another user posts', r.status, `${r.ms}ms count=${(r.body?.data?.posts ?? []).length}`);
}

// 3. friends + blocks
r = await call('POST', `/v1/friends/${idA}`, { token: B }); rec('B friend-requests A', r.status, `${r.ms}ms ${JSON.stringify(r.body?.data ?? r.body?.error).slice(0, 80)}`);
r = await call('POST', `/v1/friends/${idB}/accept`, { token: A }); rec('A accepts B', r.status, `${r.ms}ms ${JSON.stringify(r.body?.data ?? r.body?.error).slice(0, 80)}`);
r = await call('GET', '/v1/friends', { token: A }); rec('GET friends A', r.status, `${r.ms}ms count=${(r.body?.data?.friends ?? r.body?.data ?? []).length ?? '?'}`);
r = await call('POST', `/v1/blocks/${idB}`, { token: A }); rec('A blocks B', r.status, `${r.ms}ms ${JSON.stringify(r.body?.data ?? r.body?.error).slice(0, 80)}`);
r = await call('GET', '/v1/posts', { token: A }); rec('feed after block (A)', r.status, `${r.ms}ms count=${(r.body?.data?.posts ?? []).length}`);
r = await call('POST', `/v1/chats/${idB}/messages`, { token: A, json: { text: 'بعد الحظر' } }); rec('message while blocked', r.status, `${r.ms}ms ${JSON.stringify(r.body?.error ?? 'accepted').slice(0, 80)}`);
r = await call('DELETE', `/v1/blocks/${idB}`, { token: A }); rec('A unblocks B', r.status, `${r.ms}ms`);

// 4. messages
r = await call('POST', `/v1/chats/${idB}/messages`, { token: A, json: { text: 'رسالة من A ' + Date.now() } }); rec('A sends text', r.status, `${r.ms}ms ${JSON.stringify(r.body?.data ?? r.body?.error).slice(0, 70)}`);
r = await call('GET', `/v1/chats/${idA}/messages`, { token: B }); rec('B reads thread', r.status, `${r.ms}ms count=${(r.body?.data?.messages ?? []).length}`);
r = await call('POST', `/v1/chats/${idA}/read`, { token: B, json: { lastId: 0 } }); rec('B marks read', r.status, `${r.ms}ms`);
r = await call('GET', '/v1/chats', { token: A }); rec('GET chats A', r.status, `${r.ms}ms count=${(r.body?.data?.chats ?? []).length}`);
r = await call('POST', `/v1/chats/${idB}/attachment`, { token: A, body: jpg, headers: { 'content-type': 'application/octet-stream' } }); rec('A sends image message', r.status, `${r.ms}ms ${JSON.stringify(r.body?.data ?? r.body?.error).slice(0, 70)}`);

// 5. calls
r = await call('POST', '/v1/calls/invite', { token: A, json: { toId: idB } }); const callId = r.body?.data?.id; rec('A invites B (offline socket)', r.status, `${r.ms}ms id=${callId} exp=${r.body?.data?.expiresAt}`);
if (callId) {
  r = await call('GET', `/v1/calls/${callId}`, { token: B }); rec('B reads invite', r.status, `${r.ms}ms status=${r.body?.data?.status}`);
  r = await call('POST', `/v1/calls/${callId}/accept`, { token: B }); rec('B accepts invite', r.status, `${r.ms}ms status=${r.body?.data?.status ?? JSON.stringify(r.body?.error)}`);
  r = await call('POST', `/v1/calls/${callId}/cancel`, { token: A }); rec('A cancels call', r.status, `${r.ms}ms`);
}
r = await call('POST', '/v1/calls/invite', { token: A, json: { toId: idB } }); const callId2 = r.body?.data?.id;
if (callId2) { r = await call('POST', `/v1/calls/${callId2}/decline`, { token: B }); rec('B declines invite', r.status, `${r.ms}ms status=${r.body?.data?.status ?? JSON.stringify(r.body?.error)}`); }
r = await call('POST', '/v1/calls/invite', { token: A, json: { toId: '00000000-0000-0000-0000-000000000000' } }); rec('invite a non-existent user', r.status, `${r.ms}ms ${JSON.stringify(r.body?.error ?? 'accepted').slice(0, 70)}`);

// 6. reports
r = await call('POST', '/v1/reports', { token: B, json: { category: 'harassment', description: 'test' } }); rec('report user without session', r.status, `${r.ms}ms ${JSON.stringify(r.body?.error ?? 'accepted').slice(0, 80)}`);
if (postA) { r = await call('POST', `/v1/posts/${postA}/report`, { token: B, json: { reason: 'test' } }); rec('report a post', r.status, `${r.ms}ms ${JSON.stringify(r.body?.data ?? r.body?.error).slice(0, 70)}`); }

// 7. security
r = await call('GET', '/v1/me', { token: 'not-a-token' }); rec('GET /v1/me with junk token', r.status, `${r.ms}ms`);
r = await call('GET', `/v1/chats/${idA}/messages`, { token: A }); rec('read own thread with own token', r.status, `${r.ms}ms`);
const rl = [];
for (let i = 0; i < 25; i++) { const x = await call('GET', '/v1/me', { token: B }); rl.push(x.status); }
rec('25 rapid requests (rate limit?)', rl.includes(429) ? '429 seen' : 'no 429', `statuses=${[...new Set(rl)].join(',')}`);

// 8. admin without auth
r = await call('GET', '/v1/admin/overview', { token: B }); rec('admin endpoint as normal user', r.status, `${r.ms}ms`);
r = await call('GET', '/v1/admin/users', {}); rec('admin endpoint with no token', r.status, `${r.ms}ms`);

console.log(JSON.stringify(rows, null, 0));
fs.writeFileSync('api-test-results.json', JSON.stringify(rows, null, 1));
