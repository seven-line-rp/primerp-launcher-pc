import mysql from 'mysql2/promise';
import {createHash,timingSafeEqual} from 'node:crypto';

const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const validAsset=/^(?:latest\.yml|PrimeRP-Setup-\d+\.\d+\.\d+\.exe(?:\.blockmap)?)$/;
const audience='prime-rp-launcher-distribution';
const issuer='https://token.actions.githubusercontent.com';
function decode(s){return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));}
async function canPublish(request){
  const token=(request.headers.get('Authorization')||'').replace(/^Bearer /,'').split('.');
  if(token.length!==3)return false;
  const read=s=>JSON.parse(new TextDecoder().decode(decode(s)));
  const header=read(token[0]), claims=read(token[1]), now=Date.now()/1000;
  if(header.alg!=='RS256'||claims.iss!==issuer||claims.aud!==audience||!(claims.exp>now)||claims.nbf>now||
    claims.repository_id!=='1476624706'||claims.ref!=='refs/heads/main'||
    claims.workflow_ref!=='seven-line-rp/primerp-launcher-pc/.github/workflows/distribution.yml@refs/heads/main')return false;
  const keys=await (await fetch(issuer+'/.well-known/jwks')).json();
  const jwk=keys.keys.find(x=>x.kid===header.kid);
  if(!jwk)return false;
  const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  return crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(token[2]),new TextEncoder().encode(token[0]+'.'+token[1]));
}
async function login(request,env){
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return json({},415);
  const reader=request.body?.getReader();
  if (!reader) return json({},400);
  const decoder=new TextDecoder();
  let size=0, raw='';
  for (;;) {
    const {done,value}=await reader.read();
    if (done) break;
    size+=value.byteLength;
    if (size>2048) { await reader.cancel(); return json({},413); }
    raw+=decoder.decode(value,{stream:true});
  }
  raw+=decoder.decode();
  let input;try {input=JSON.parse(raw);}catch{return json({},400);}
  const nick=typeof input?.nick==='string' ? input.nick.trim() : '';
  const password=input?.password;
  if(typeof nick!=='string'||!nick||nick.length>24||typeof password!=='string'||!password||password.length>128)return json({},400);
  const bucket=Math.floor(Date.now()/600000);
  const ip=request.headers.get('CF-Connecting-IP')||'unknown';
  const keys=[ip,nick.toLowerCase()].map((x,i)=>i+'-'+createHash('sha256').update(x).digest('hex'));
  const results=await env.DB.batch(keys.map(key=>env.DB.prepare('INSERT INTO attempts(bucket, k, n) VALUES (?, ?, 1) ON CONFLICT(bucket,k) DO UPDATE SET n=n+1 RETURNING n').bind(bucket,key)));
  if(results.some(r=>r.results[0].n>20))return json({},429);
  if(env.LOGIN_BRIDGE_URL || env.LAUNCHER_BRIDGE_KEY){
    if (!env.LOGIN_BRIDGE_URL || !env.LAUNCHER_BRIDGE_KEY) return json({},503);
    const url=new URL(env.LOGIN_BRIDGE_URL);
    if(url.protocol!=='https:')return json({},503);
    const response=await fetch(url,{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json','X-Launcher-Key':env.LAUNCHER_BRIDGE_KEY},body:JSON.stringify({nick,password}),signal:AbortSignal.timeout(7000)});
    if([401,403,429].includes(response.status))return json({},response.status);
    if(!response.ok)return json({},503);
    const player=await response.json();
    return typeof player?.nickname==='string' && player.nickname.trim() && player.nickname.length<=24?json({nickname:player.nickname}):json({},503);
  }
  const db=await mysql.createConnection({host:env.DB_HOST,user:env.DB_USER,password:env.DB_PASSWORD,database:env.DB_DATABASE,ssl:{rejectUnauthorized:true},disableEval:true,connectTimeout:5000});
  try{
    let rows;
    try {
      [rows]=await db.execute('SELECT u_name, u_password, u_googleauth_status, u_graph_code_status, u_vk_id_status FROM users WHERE u_name=? LIMIT 1',[nick]);
    } catch (error) {
      if (error.code!=='ER_BAD_FIELD_ERROR') throw error;
      // Older schemas can lack individual protection flags. Check every flag present.
      [rows]=await db.execute('SELECT * FROM users WHERE u_name=? LIMIT 1',[nick]);
    }
    const row=rows[0];
    const hash=createHash('md5').update(password,'utf8').digest();
    if (!/^[a-f0-9]{32}$/i.test(row?.u_password || '')) return json({},401);
    const saved=Buffer.from(row.u_password.toString(),'hex');
    if(saved.length!==hash.length||!timingSafeEqual(hash,saved))return json({},401);
    if([row.u_googleauth_status,row.u_graph_code_status,row.u_vk_id_status].some(value=>value!=null && String(value)!=='0' && String(value)!==''))return json({},403);
    return json({nickname:row.u_name});
  }finally{db.destroy();}
}
export default {async fetch(request,env,ctx){
  const {pathname}=new URL(request.url);
  try{
    if(pathname==='/login'&&request.method==='POST'){
      ctx.waitUntil(env.DB.prepare('DELETE FROM attempts WHERE bucket < ?').bind(Math.floor(Date.now()/600000)-1).run());
      return await login(request,env);
    }
    const name=pathname.split('/')[2];
    if(pathname==='/updates/'+name && validAsset.test(name)&&['HEAD','GET'].includes(request.method)){
      const item=request.method==='HEAD'?await env.BUCKET.head(name):await env.BUCKET.get(name);
      if(!item)return json({},404);
      return new Response(item.body||null,{headers:{'Content-Type':name==='latest.yml'?'text/yaml':'application/octet-stream','Content-Length':String(item.size),'Cache-Control':name==='latest.yml'?'no-cache':'public, max-age=86400','Content-Disposition':'attachment; filename="'+name+'"'}});
    }
    if(pathname==='/publish/'+name&&validAsset.test(name)&&request.method==='POST'){
      if(!await canPublish(request))return json({},403);
      const {url}=await request.json();const src=new URL(url);
      if(src.protocol!=='https:'||src.hostname!=='release-assets.githubusercontent.com')return json({},400);
      const res=await fetch(src,{redirect:'manual'});
      if(!res.ok||!res.body)return json({},502);
      await env.BUCKET.put(name,res.body);
      return json({saved:name});
    }
    return json({},404);
  }catch{
    const service=pathname.startsWith('/publish/')?'distribution':pathname.startsWith('/updates/')?'updates':'login';
    try {
      await env.DB.prepare('INSERT OR REPLACE INTO service_health(service,code,detail) VALUES(?,?,?)')
        .bind(service,'unavailable','').run();
    } catch { /* Health storage can be the failing dependency. */ }
    return json({error:'temporarily_unavailable'},503);
  }
}};
