const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const os=require('node:os');
const path=require('node:path');
const generate=require('../scripts/rar-manifest');
const {install,status,remote}=require('../app/distribution');
const {validate}=require('../app/rar');

test('RAR installation, interrupted HTTP, resume, repair, rollback and update',async t=>{
  const dir=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'prime-rar-')));
  const folder=path.join(dir,'game');
  await fs.mkdir(folder);
  t.after(()=>fs.rm(dir,{recursive:true,force:true,maxRetries:3}));
  const {runtime,personal}=require('../app/rar');
  assert.ok(runtime('cef/cache/Session Storage/LOG'));
  assert.ok(personal('moonloader/config/test/options.json'));
  assert.ok(!personal('data/handling.cfg'));
  const archive=n=>path.join(__dirname,'rar','v'+n+'.rar');
  let m=await generate(archive(1),'1.0.0');
  const bytes=[null,await fs.readFile(archive(1)),await fs.readFile(archive(2))];
  const ranges=[];
  let interrupt=true,ignore=false;
  const server=http.createServer((req,res)=>{
    if(req.url.endsWith('.json'))return res.end(JSON.stringify(m));
    const b=bytes[Number(req.url.match(/v(\d)/)[1])];
    const start=ignore?0:parseInt(req.headers.range?.slice(6))||0;
    ranges.push(start);
    if(start)res.writeHead(206,{'Content-Range':'bytes '+start+'-'+(b.length-1)+'/'+b.length});
    if(interrupt){
      interrupt=false;
      res.setHeader('content-length',b.length);
      res.write(b.subarray(0,100));
      return setTimeout(()=>res.destroy(),100);
    }
    res.end(b.subarray(start));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const get=(url,signal,offset)=>new Promise((resolve,reject)=>http.get({
    host:'127.0.0.1',port:server.address().port,path:new URL(url).pathname,signal,
    headers:offset?{Range:'bytes='+offset+'-'}:{}
  },resolve).on('error',reject));
  const steps=new Set();
  const opts={get,send:label=>steps.add(label),signal:new AbortController().signal};
  const sync=()=>install(dir,folder,m,opts);
  const check=()=>status(dir,folder,m,opts);
  assert.deepEqual(await remote(get),m);
  assert.equal((await check()).mode,'install');
  await assert.rejects(sync);
  await sync();
  assert.deepEqual(ranges,[0,100]);
  assert.ok(steps.has('Распаковка'));
  const cef=path.join(folder,'cef/page.html');
  const ini=path.join(folder,'default.ini');
  await fs.writeFile(ini,'personal');
  await fs.writeFile(path.join(folder,'screen.png'),'personal');
  await fs.unlink(cef);
  assert.equal((await check()).mode,'repair');
  ignore=true;
  const part=path.join(folder,'.prime-'+m.archive.sha256+'.part');
  await fs.writeFile(part,'junk');
  await sync();
  await fs.writeFile(cef,Buffer.alloc((await fs.stat(cef)).size));
  assert.equal((await check()).errors,1);
  await sync();
  assert.equal((await check()).mode,'play');
  m=await generate(archive(2),'1.0.1');
  assert.equal((await check()).mode,'update');
  const fake=structuredClone(m);
  fake.files[0].sha256='0'.repeat(64);
  await assert.rejects(install(dir,folder,fake,opts),/не прошли/);
  assert.match(await fs.readFile(cef,'utf8'),/page 1/);
  await assert.rejects(install(dir,folder,m,{...opts,send:(label,n)=>{if(label==='Установка'&&n)throw Error('fail');}}));
  assert.match(await fs.readFile(cef,'utf8'),/page 1/);
  await sync();
  assert.match(await fs.readFile(cef,'utf8'),/page 2/);
  assert.equal(await fs.readFile(ini,'utf8'),'personal');
  assert.equal((await check()).mode,'play');
  for(const name of ['../foo','C:/x','x:ads','/foo','CON','x\\..\\foo']){
    const bad=structuredClone(m);bad.files[0].path=name;
    assert.throws(()=>validate(bad));
  }
  await fs.unlink(cef);
  const controller=new AbortController();
  controller.abort();
  await assert.rejects(install(dir,folder,m,{...opts,signal:controller.signal}));
});
