const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const {Builds,validate}=require('../app/builds');
const storage=require('../app/storage');
const {decode}=require('../app/graphics');
const entry=(name,text)=>({path:name,sha256:crypto.createHash('sha256').update(text).digest('hex'),size:Buffer.byteLength(text)});
const files=['samp.exe','gta_sa.exe','samp.dll'].map(name=>entry(name,name));
const catalog={version:'1.0',files};
async function fixture(t) {
  const base=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'prime-build-')));
  t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const home=path.join(base,'launcher'),folder=path.join(base,'game'),source=path.join(base,'reference');
  for(const name of [home,folder,source]) await fs.mkdir(name);
  return {home,folder,source,builds:new Builds(home,()=>{},()=>0)};
}
test('reject unsafe inventory, insecure sources, aliases and incompatible CEF',()=>{
  for(const name of ['../samp.dll','data/../model.dat','data/a:b.dat','data/AUX.dat','data/COM1.dat','data/foo./bar.dat',
    'modloader/foo.img','C:/data/foo.ipl','saves/file.b','scripts/app.js','data/screenshots/test.img','SAMP.EXE','cef/data.pak','data\\x.dat'])
    assert.throws(()=>validate({...catalog,files:[...files,entry(name,'x')]}),name);
  for(const baseUrl of ['http://example.test/','file:///c:/','https://user@example.test/','https://example.test/?x=y'])
    assert.throws(()=>validate({...catalog,baseUrl}));
  assert.throws(()=>validate({...catalog,cef:{version:'2',requires:'1.2',files:[entry('cef/data.pak','x')]}}));
  assert.equal(decode(Buffer.alloc(2900)),null);
});
test('reject links and junctions outside root',async t=>{
  const {folder,home}=await fixture(t);
  await fs.symlink(home,path.join(folder,'data'),'junction');
  await assert.rejects(storage.child(folder,'data/nested/test.dat',true));
  assert.deepEqual(await fs.readdir(home),[]);
  await fs.writeFile(path.join(home,'data'),'external');
  await fs.link(path.join(home,'data'),path.join(folder,'samp.exe'));
  await assert.rejects(storage.child(folder,'samp.exe'));
});
test('HTTPS pipeline rejects corrupt bytes before any write, retries and verifies offline',async t=>{
  const {folder,source,builds}=await fixture(t);
  const file=path.join(source,'prime.json');
  await fs.writeFile(file,JSON.stringify({...catalog,baseUrl:'https://example.test/files/'}));
  const ok=async()=>true;
  await builds.run(folder,'bind',{json:true,file},ok);
  let broken=true;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url.origin,'https://example.test');
    assert.equal(options.redirect,'error');
    return new Response(broken?'bogus':path.basename(url.pathname));
  });
  await assert.rejects(builds.run(folder,'repair',null,ok));
  assert.deepEqual(await fs.readdir(folder),[]);
  broken=false;
  await builds.run(folder,'repair',null,ok);
  await fs.unlink(file);
  await builds.run(folder,'verify',null,ok);
  assert.equal((await builds.state(folder)).errors,0);
  assert.deepEqual((await fs.readdir(folder)).sort(),files.map(f=>f.path).sort());
});
test('local source edits cannot replace the approved inventory silently',async t=>{
  const {folder,source,builds}=await fixture(t);
  for(const f of files) await fs.writeFile(path.join(source,f.path),f.path);
  const ok=async()=>true;
  await builds.run(folder,'bind',{json:false,file:source},ok);
  await fs.writeFile(path.join(source,'samp.dll'),'modified');
  await assert.rejects(builds.run(folder,'repair',null,ok));
  assert.deepEqual(await fs.readdir(folder),[]);
  const digest=(await builds.state(folder)).id;
  await builds.run(folder,'check',null,async()=>false);
  assert.equal(digest,(await builds.state(folder)).id);
  await builds.run(folder,'check',null,ok);
  assert.notEqual(digest,(await builds.state(folder)).id);
});
