const {test} = require('node:test');
const assert = require('node:assert/strict');
const {playerName} = require('../app/auth');

test('local nickname preserves spelling and strips surrounding spaces',()=>{
  assert.equal(playerName('  QA_Player  '),'QA_Player');
  assert.equal(playerName('A'.repeat(24)),'A'.repeat(24));
  assert.equal(playerName('[RP]Test.01'),'[RP]Test.01');
});
test('invalid names cannot be used as client settings',()=>{
  for (const name of [null,{},3,' ','AB','A'.repeat(25),'A B','bad"name','/test','abc\0def']) {
    assert.equal(playerName(name),'');
  }
});

const {authenticate, validEndpoint} = require('../app/auth');
const login = (fetch, nick='QA_Player', password=' abc ') =>
  authenticate(nick,password,fetch,new AbortController().signal);

test('only HTTPS login endpoints without credentials or URL parameters',()=>{
  assert.equal(validEndpoint('https://example.org/login.php'),true);
  for (const value of ['file:///login.php','http://example.org/login','https://user:pass@example.org/login',
    'https://example.org/login?password=x','https://example.org','not a URL']) assert.equal(validEndpoint(value),false);
});
test('account verification sends a single JSON request and uses server spelling',async()=>{
  let request;
  const result=await login(async (url,options)=>{
    request={url,options};
    return Response.json({nickname:'QA_Player',privateField:'ignore'});
  },' qa_player ');
  assert.deepEqual(result,{nickname:'QA_Player'});
  assert.equal(request.url,require('../app/login.json').url);
  assert.equal(request.options.method,'POST');
  assert.equal(request.options.redirect,'error');
  assert.equal(request.options.credentials,'omit');
  assert.equal(request.options.cache,'no-store');
  assert.deepEqual(JSON.parse(request.options.body),{nick:'qa_player',password:' abc '});
});
test('bad input stays local',async t=>{
  const fetch=t.mock.fn();
  for(const [nick,password] of [['QA_Player',''],['a','secret'],['QA_Player','a'.repeat(129)],['QA_Player',{}]])
    assert.ok((await login(fetch,nick,password)).error);
  assert.equal(fetch.mock.callCount(),0);
});
test('cannot enter on a wrong identity, malformed data, redirect or network failure',async()=>{
  for (const response of [Response.json({nickname:'Other_Player'}),Response.json({nickname:' QA_Player '}),
    Response.json(null),new Response('not json'),new Response('{"nickname":"QA_Player"}'),
    ...[301,400,401,403,429,500,503].map(status=>Response.json({nickname:'QA_Player'},{status}))]){
    const result=await login(async()=>response);
    assert.ok(result.error);
    assert.equal(result.nickname,undefined);
  }
  const offline=await login(async()=>{throw Error('private data')});
  assert.doesNotMatch(offline.error,/private data/);
});
