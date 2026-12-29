const {test} = require('node:test');
const assert = require('node:assert/strict');
const {mkdtemp, mkdir, writeFile, rm} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const path = require('node:path');
const game = require('../app/game');

async function fixture(t) {
  const root = await require('node:fs/promises').realpath(await mkdtemp(path.join(tmpdir(),'prime-game-')));
  t.after(() => rm(root,{recursive:true,force:true}));
  const folder = path.join(root,'Игра с пробелами');
  await mkdir(folder);
  for (const file of ['gta_sa.exe','samp.dll']) await writeFile(path.join(folder,file),'fixture');
  return {root,folder,settings:path.join(root,'game.json')};
}

test('folder picker accepts a game or an empty directory, rejects unrelated files',async t=>{
  const {folder,settings,root} = await fixture(t);
  await writeFile(settings,'bad-json');
  assert.equal(await game.readFolder(settings),'');
  await game.saveFolder(settings,folder);
  assert.match((await game.saveFolder(settings,root)).error,/отсутствуют основные/);
  assert.equal(await game.readFolder(settings),folder);
  const empty=path.join(root,'Пустая папка');
  await mkdir(empty);
  assert.equal((await game.saveFolder(settings,empty)).empty,true);
  assert.equal(await game.readFolder(settings),empty);
  assert.ok((await game.saveFolder(settings,folder,true)).error);
  assert.equal(await game.readFolder(settings),empty);
  await writeFile(path.join(folder,'samp.dll'),'');
  assert.deepEqual((await game.inspect(folder)).missing,['samp.dll']);
});

test('server info checks the address, opcode, length and player count',()=>{
  const packet = Buffer.from([83,65,77,80,185,207,214,14,121,14,105,0,17,0,244,1]);
  assert.deepEqual(game.parseInfo(packet),{players:17,capacity:500});
  assert.equal(game.parseInfo(packet.subarray(0,15)),null);
  for (const [index,n] of [[4,1],[10,0],[13,3]]) {
    const bad = Buffer.from(packet);
    bad[index] = n;
    assert.equal(game.parseInfo(bad),null);
  }
});

test('direct join takes the nickname and game folder from PRIME, without samp.exe',async t=>{
  const {folder} = await fixture(t);
  const start = t.mock.fn(async()=>{});
  const result = await game.play(folder,' [RP]Player_1 ',()=>true,undefined,start);
  assert.deepEqual(result,{started:true});
  const cli=path.resolve(__dirname,'../vendor/openmp/omp-launcher.exe');
  assert.deepEqual(start.mock.calls[0].arguments,[cli,['--no-omp','-h','185.207.214.14','-p','3705','-n','[RP]Player_1','-g',folder],
    {cwd:path.dirname(cli),windowsHide:true,shell:false,timeout:30000}]);
});

test('stale sessions, missing files and invalid launch arguments stop launch',async t=>{
  const {folder,root} = await fixture(t);
  const start = t.mock.fn();
  assert.ok((await game.play(root,'Test',()=>true,undefined,start)).error);
  assert.ok((await game.play(folder,'Test',()=>false,undefined,start)).error);
  for(const name of ['bad nick','A.B','--help','QA','x'.repeat(25)])
    assert.ok((await game.play(folder,name,()=>true,undefined,start)).invalidNick);
  for(const server of [{host:'--help',port:7777},{host:'127.0.0.1',port:65536}])
    assert.ok((await game.play(folder,'Test',()=>true,server,start)).error);
  assert.equal(start.mock.callCount(),0);
});

test('a failed CLI does not mark the game started',async t=>{
  const {folder}=await fixture(t);
  const result=await game.play(folder,'Test',()=>true,undefined,async()=>{throw Error('private command line')});
  assert.ok(result.error && !result.started);
  assert.doesNotMatch(result.error,/private/);
});
test('SA-MP query and launch use the selected endpoint',async t=>{
  const {folder} = await fixture(t);
  const target = {host:'192.0.2.1',port:7777,address:'192.0.2.1:7777'};
  const packet = Buffer.from([83,65,77,80,192,0,2,1,97,30,105,0,10,0,20,0]);
  assert.equal(game.parseInfo(packet),null);
  assert.deepEqual(game.parseInfo(packet,target),{players:10,capacity:20});
  const start = t.mock.fn(async()=>{});
  const result = await game.play(folder,'QA_Player',()=>true,target,start);
  assert.equal(result.started,true);
  assert.deepEqual(start.mock.calls[0].arguments[1],['--no-omp','-h',target.host,'-p','7777','-n','QA_Player','-g',folder]);
});
