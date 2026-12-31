import fs from 'node:fs';
const API='https://merhaba-server.onrender.com';
const T='/workspace/merhaba-test/peer/tokens.json';
const t=JSON.parse(fs.readFileSync(T,'utf8'));
const r=await fetch(API+'/v1/auth/refresh',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({refreshToken:t.refreshToken})});
const j=await r.json();
if(!r.ok||!j.ok){console.log('refresh failed',JSON.stringify(j));process.exit(1);}
fs.writeFileSync(T,JSON.stringify({refreshToken:j.data.refreshToken,at:Date.now()},{mode:0o600}));
const token=j.data.accessToken;
const img=fs.readFileSync('/workspace/merhaba-test/img/post.jpg');
const caption='دفاتر على طاولة خشب — صباح الخير من مرحبا';
const p=await fetch(API+'/v1/posts',{method:'POST',headers:{'content-type':'application/octet-stream','x-caption':encodeURIComponent(caption),authorization:'Bearer '+token},body:img});
const pj=await p.json();
console.log('POST /v1/posts ->',p.status,JSON.stringify(pj));
const g=await fetch(API+'/v1/posts',{headers:{authorization:'Bearer '+token}});
const gj=await g.json();
console.log('GET /v1/posts ->',g.status,JSON.stringify(gj).slice(0,1200));
const first=(gj.data&&gj.data.items&&gj.data.items[0])||null;
if(first&&first.photoUrl){
  const abs=API+first.photoUrl;
  const ph=await fetch(abs);
  const buf=Buffer.from(await ph.arrayBuffer());
  console.log('PHOTO ->',ph.status,ph.headers.get('content-type'),buf.length,'bytes', 'magic',buf.slice(0,3).toString('hex'));
  console.log('PHOTO_URL',abs);
}
