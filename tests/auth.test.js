const {test} = require('node:test');
const assert = require('node:assert/strict');
const {apiBase, authenticate} = require('../app/auth');
const login = (nick=' QA_User ', pass=' 0 ') => authenticate('https://api.invalid', nick, pass, new AbortController().signal);

test('only HTTPS API endpoints without embedded credentials or a query', () => {
  assert.equal(apiBase('https://api.invalid/base/'), 'https://api.invalid/base');
  for (const url of ['http://api.invalid','https://user@api.invalid','https://api.invalid/?key=test']) assert.throws(()=>apiBase(url));
});
test('invalid fields rejected before network access', async t => {
  const fetch = t.mock.method(global,'fetch');
  for (const [nick, pass] of [['  ','x'],['x',''],['x','x'.repeat(129)]]) assert.ok((await login(nick,pass)).error);
  assert.equal(fetch.mock.callCount(),0);
});
test('preserves password, trims nick and accepts canonical name only', async t => {
  t.mock.method(global,'fetch',async (url,options)=>{
    assert.equal(url,'https://api.invalid/login');
    assert.equal(options.redirect,'error');
    assert.deepEqual(JSON.parse(options.body),{nick:'QA_User',password:' 0 '});
    return Response.json({nickname:'QA_User',extra:1});
  });
  assert.deepEqual(await login(),{nickname:'QA_User'});
});
test('distinct credential, verification and rate limit errors', async t => {
  let status;
  t.mock.method(global,'fetch',async()=>new Response(null,{status}));
  const errors = new Set();
  for (status of [400,401,403,429]) errors.add((await login()).error);
  assert.equal(errors.size,4);
  status=503;
  await assert.rejects(login());
});
test('rejects malformed success payloads and network failures', async t => {
  let response;
  t.mock.method(global,'fetch',async()=>{ if (!response) throw Error(); return response; });
  await assert.rejects(login());
  for (response of [new Response('oops'),Response.json({nickname:'  '}),Response.json(null)]) await assert.rejects(login());
});
