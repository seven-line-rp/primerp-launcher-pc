import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import mysql from '../server/node_modules/mysql2/promise.js';
import worker from '../server/worker.js';
const player={u_name:'Test_Player',u_password:createHash('md5').update('0').digest('hex')};
function fixture(t,row=player,{legacy=false,count=1}={}) {
  const calls=[];
  let closed=0;
  t.mock.method(mysql,'createConnection',async()=>({
    execute:async(sql,args)=>{
      calls.push({sql,args});
      if (legacy && !sql.includes('SELECT *')) throw Object.assign(Error(),{code:'ER_BAD_FIELD_ERROR'});
      return [row?[row]:[]];
    },
    destroy:()=>closed++
  }));
  const env={DB:{
    prepare:()=>({bind:()=>({run:async()=>{}})}),
    batch:async()=>[{results:[{n:count}]}]
  }};
  async function post(input={nick:' Test_Player ',password:'0'}) {
    const req=new Request('https://api.invalid/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
    return worker.fetch(req,env,{waitUntil(){}});
  }
  return {post,env,calls,closed:()=>closed};
}
for (const legacy of [false,true]) {
  test('direct login and sanitized response, legacy='+legacy, async t=>{
    const f=fixture(t,player,{legacy});
    const res=await f.post();
    assert.equal(res.status,200);
    assert.deepEqual(await res.json(),{nickname:'Test_Player'});
    assert.equal(f.closed(),1);
    assert.equal(f.calls.length,legacy?2:1);
    assert.deepEqual(f.calls.at(-1).args,['Test_Player']);
  });
}
for (const flag of ['u_googleauth_status','u_graph_code_status','u_vk_id_status']) {
  test('partial schema enforces '+flag,async t=>{
    const f=fixture(t,{...player,[flag]:'1'},{legacy:true});
    assert.equal((await f.post()).status,403);
  });
}
test('rejects invalid password and missing player',async t=>{
  const f=fixture(t,null);
  assert.equal((await f.post()).status,401);
});
test('wrong password cannot enter a protected account',async t=>{
  const f=fixture(t,{...player,u_graph_code_status:1});
  assert.equal((await f.post({nick:'Test_Player',password:'wrong'})).status,401);
});
test('malformed stored hash rejected',async t=>{
  const f=fixture(t,{...player,u_password:player.u_password+'xx'});
  assert.equal((await f.post()).status,401);
});
test('bad input, oversized body and throttling checked before MySQL',async t=>{
  const f=fixture(t,player,{count:21});
  assert.equal((await f.post({nick:'  ',password:'0'})).status,400);
  assert.equal((await f.post({large:'x'.repeat(2048)})).status,413);
  assert.equal((await f.post()).status,429);
  assert.equal(f.calls.length,0);
});
test('bridge errors and successful response, partial config fails closed',async t=>{
  const f=fixture(t);
  f.env.LOGIN_BRIDGE_URL='https://bridge.invalid/login.php';
  assert.equal((await f.post()).status,503);
  f.env.LAUNCHER_BRIDGE_KEY='unit-test';
  let response;
  t.mock.method(global,'fetch',async()=>response);
  for (const status of [401,403,429,503]) {
    response=new Response(null,{status});
    assert.equal((await f.post()).status,status);
  }
  response=Response.json({nickname:''});
  assert.equal((await f.post()).status,503);
  response=Response.json({nickname:'Test_Player',privateField:1});
  assert.deepEqual(await (await f.post()).json(),{nickname:'Test_Player'});
  assert.equal(f.calls.length,0);
});
test('health storage failure still gives sanitized 503',async t=>{
  const f=fixture(t);
  f.env.DB.prepare=()=>{throw Error('test detail');};
  const res=await f.post();
  assert.equal(res.status,503);
  assert.deepEqual(await res.json(),{error:'temporarily_unavailable'});
});
