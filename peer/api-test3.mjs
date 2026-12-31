import fs from 'node:fs';
const API='https://merhaba-server.onrender.com'; const rows=[]; const rec=(i,r,n)=>rows.push({item:i,result:r,note:String(n??'').slice(0,200)});
async function tokens(f){const t=JSON.parse(fs.readFileSync(f,'utf8'));const r=await fetch(API+'/v1/auth/refresh',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({refreshToken:t.refreshToken})});const j=await r.json();fs.writeFileSync(f,JSON.stringify({refreshToken:j.data.refreshToken,at:Date.now()},{mode:0o600}));return j.data.accessToken;}
async function call(m,p,{token,json,body,headers={}}={}){const t0=Date.now();const h={...headers};if(token)h.authorization='Bearer '+token;if(json!==undefined)h['content-type']='application/json';const r=await fetch(API+p,{method:m,headers:h,body:json!==undefined?JSON.stringify(json):body});const ms=Date.now()-t0;const t=await r.text();let b=null;try{b=JSON.parse(t)}catch{}return{status:r.status,ms,body:b??t.slice(0,160)};}
const A=await tokens('tokens.json'),B=await tokens('tokens-b.json');
const idA=(await call('GET','/v1/me',{token:A})).body.data.id, idB=(await call('GET','/v1/me',{token:B})).body.data.id;
let r=await call('POST','/v1/posts',{token:A,body:fs.readFileSync('/workspace/merhaba-test/img/test.png'),headers:{'content-type':'application/octet-stream','x-caption':encodeURIComponent('PNG صحيح')}});
rec('POST valid PNG post',r.status,`${r.ms}ms ${JSON.stringify(r.body?.data??r.body?.error).slice(0,80)}`);
r=await call('POST','/v1/me/photo',{token:A,body:fs.readFileSync('/workspace/merhaba-test/img/post.jpg'),headers:{'content-type':'application/octet-stream'}});
rec('avatar upload',r.status,`${r.ms}ms ${JSON.stringify(r.body?.data??r.body?.error).slice(0,80)}`);
r=await call('GET','/v1/me',{token:A}); rec('avatar visible on /v1/me',r.status,`profileImage=${String(r.body?.data?.profileImage).slice(0,60)}`);
r=await call('POST','/v1/reports',{token:B,json:{targetUserId:idA,category:'harassment',description:'تقرير اختباري'}});
rec('report a user by targetUserId',r.status,`${r.ms}ms ${JSON.stringify(r.body?.data??r.body?.error).slice(0,80)}`);
r=await call('POST','/v1/reports',{token:B,json:{targetUserId:idA,category:'nonsense'}}); rec('report with bad category',r.status,`${r.ms}ms ${JSON.stringify(r.body?.error??'').slice(0,70)}`);
r=await call('DELETE',`/v1/friends/${idB}`,{token:A}); rec('unfriend',r.status,`${r.ms}ms`);
r=await call('POST',`/v1/friends/${idA}`,{token:B}); rec('B requests after unfriend',r.status,JSON.stringify(r.body?.data??r.body?.error));
r=await call('POST',`/v1/friends/${idB}/decline`,{token:A}); rec('A declines request',r.status,`${r.ms}ms ${JSON.stringify(r.body?.data??r.body?.error).slice(0,70)}`);
r=await call('GET','/v1/calls/ada13994-ff51-4489-a5f2-7472ba9b35fd',{token:A}); rec('call state after 60s (timeout?)',r.status,`status=${r.body?.data?.status}`);
r=await call('GET','/v1/me/sanctions',{token:B}); rec('own sanctions',r.status,`${r.ms}ms count=${(r.body?.data?.sanctions??[]).length}`);
r=await call('GET','/v1/me/notifications',{token:A}); rec('notifications',r.status,`${r.ms}ms count=${(r.body?.data?.notices??r.body?.data?.notifications??[]).length}`);
r=await call('GET','/v1/coins',{token:A}); rec('coins',r.status,`${r.ms}ms ${JSON.stringify(r.body?.data).slice(0,80)}`);
r=await call('GET','/v1/match-history',{token:A}); rec('match history',r.status,`${r.ms}ms count=${(r.body?.data?.items??r.body?.data?.matches??[]).length}`);
console.log(JSON.stringify(rows));
