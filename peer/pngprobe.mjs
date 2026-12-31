import fs from 'node:fs';
const API='https://merhaba-server.onrender.com';
async function tokens(f){const t=JSON.parse(fs.readFileSync(f,'utf8'));const r=await fetch(API+'/v1/auth/refresh',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({refreshToken:t.refreshToken})});const j=await r.json();fs.writeFileSync(f,JSON.stringify({refreshToken:j.data.refreshToken,at:Date.now()},{mode:0o600}));return j.data.accessToken;}
const A=await tokens('tokens.json'),B=await tokens('tokens-b.json');
const idA=(await (await fetch(API+'/v1/me',{headers:{authorization:'Bearer '+A}})).json()).data.id;
const idB=(await (await fetch(API+'/v1/me',{headers:{authorization:'Bearer '+B}})).json()).data.id;
await fetch(API+'/v1/friends/'+idB,{method:'POST',headers:{authorization:'Bearer '+A}});
await fetch(API+'/v1/friends/'+idA+'/accept',{method:'POST',headers:{authorization:'Bearer '+B}});
const png=fs.readFileSync('/workspace/merhaba-test/img/test.png');
const r=await fetch(API+'/v1/chats/'+idB+'/attachment',{method:'POST',headers:{authorization:'Bearer '+A,'content-type':'application/octet-stream'},body:png});
console.log('chat PNG ->',r.status,(await r.text()).slice(0,120));
const r2=await fetch(API+'/v1/posts',{method:'POST',headers:{authorization:'Bearer '+A,'content-type':'application/octet-stream','x-caption':'png again'},body:png});
console.log('post PNG ->',r2.status,(await r2.text()).slice(0,120));
const r3=await fetch(API+'/v1/me/photo',{method:'POST',headers:{authorization:'Bearer '+A,'content-type':'application/octet-stream'},body:png});
console.log('avatar PNG ->',r3.status,(await r3.text()).slice(0,120));
