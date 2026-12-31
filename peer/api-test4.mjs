import fs from 'node:fs';
const API='https://merhaba-server.onrender.com'; const out=[];
async function tokens(f){const t=JSON.parse(fs.readFileSync(f,'utf8'));const r=await fetch(API+'/v1/auth/refresh',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({refreshToken:t.refreshToken})});const j=await r.json();fs.writeFileSync(f,JSON.stringify({refreshToken:j.data.refreshToken,at:Date.now()},{mode:0o600}));return j.data.accessToken;}
const A=await tokens('tokens.json'),B=await tokens('tokens-b.json');
const j=async(m,p,{token,body,headers={}}={})=>{const t0=Date.now();const h={...headers};if(token)h.authorization='Bearer '+token;const r=await fetch(API+p,{method:m,headers:h,body});const ms=Date.now()-t0;let b=null;try{b=await r.json()}catch{}return{status:r.status,ms,b};};
const idA=(await j('GET','/v1/me',{token:A})).b.data.id, idB=(await j('GET','/v1/me',{token:B})).b.data.id;
// create a post and delete it
let r=await j('POST','/v1/posts',{token:A,body:fs.readFileSync('/workspace/merhaba-test/img/post.jpg'),headers:{'content-type':'application/octet-stream','x-caption':encodeURIComponent('للحذف')}});
const pid=r.b?.data?.id;
r=await j('DELETE','/v1/posts/'+pid,{token:A}); out.push(['delete own post',r.status,r.ms]);
r=await j('GET','/v1/posts',{token:B}); out.push(['deleted post gone from feed',(r.b?.data?.posts??[]).some(p=>p.id===pid)?'STILL THERE':'gone',r.ms]);
// friend request cancel
await j('DELETE','/v1/friends/'+idB,{token:A});
r=await j('POST','/v1/friends/'+idA,{token:B}); out.push(['B requests',r.status,r.ms]);
r=await j('DELETE','/v1/friends/'+idA,{token:B}); out.push(['B cancels own request',r.status,r.ms]);
r=await j('POST','/v1/friends/'+idA+'/accept',{token:A}); out.push(['A accepts after cancel',r.status,JSON.stringify(r.b?.error??r.b?.data).slice(0,60)]);
// re-friend for later
await j('POST','/v1/friends/'+idA,{token:B}); await j('POST','/v1/friends/'+idB+'/accept',{token:A});
// invite flow timing
r=await j('POST','/v1/calls/invite',{token:A,body:JSON.stringify({toId:idB}),headers:{'content-type':'application/json'}}); out.push(['invite (timing)',r.status,r.ms]);
// pagination + filters
r=await j('GET','/v1/posts?gender=female',{token:B}); out.push(['feed filter gender=female',r.status,`count=${(r.b?.data?.posts??[]).length}`]);
r=await j('GET','/v1/posts?country=TR',{token:B}); out.push(['feed filter country=TR',r.status,`count=${(r.b?.data?.posts??[]).length}`]);
r=await j('GET','/v1/posts?before=2026-12-31T00:00:00.000Z',{token:B}); out.push(['feed pagination before',r.status,`count=${(r.b?.data?.posts??[]).length}`]);
r=await j('GET','/v1/posts',{token:B}); const first=(r.b?.data?.posts??[])[0]; out.push(['feed page size',r.status,`count=${(r.b?.data?.posts??[]).length}`]);
// comments pagination
if(first){ r=await j('GET','/v1/posts/'+first.id+'/comments',{token:B}); out.push(['comments of newest',r.status,`count=${(r.b?.data?.comments??[]).length}`]); }
console.log(JSON.stringify(out));
