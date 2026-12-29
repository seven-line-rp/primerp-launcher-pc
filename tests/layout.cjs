// Run with node --test tests/layout.cjs. Synthetic rows exist only in this isolated renderer.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {_electron} = require('playwright-core');

for (const scale of [1,1.25,1.5]) test('Windows layout at '+scale, {timeout:60000},async t=>{
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'prime-layout-'));
  const app = await _electron.launch({executablePath:require('electron'),
    args:['.','--user-data-dir='+dir,'--force-device-scale-factor='+scale]});
  t.after(async()=>{
    await app.close().catch(()=>{});
    await fs.rm(dir,{recursive:true,force:true,maxRetries:4});
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(6000);
  const capture = async name=>{
    if (process.env.PRIME_SCREENSHOTS) await page.waitForTimeout(170);
    if (process.env.PRIME_SCREENSHOTS) await page.screenshot({path:path.join(process.env.PRIME_SCREENSHOTS,name+'.png')});
  };
  await page.waitForSelector('#nick');
  assert.ok(await app.evaluate(({BrowserWindow})=>{
    const w=BrowserWindow.getAllWindows()[0];
    return !w.isResizable() && !w.isMaximizable() && !w.isFullScreenable();
  }));
  // A ready home can be revealed immediately, without a startup timer.
  if (scale === 1) {
    await page.click('#splash',{position:{x:120,y:180},timeout:1200});
  } else {
    await page.keyboard.press('Escape');
  }
  await page.locator('#splash').waitFor({state:'hidden',timeout:800});
  await page.fill('#nick','Prime_Player');
  await page.waitForSelector('#servers button');
  await page.waitForFunction(()=>!document.querySelector('#refresh').disabled);
  assert.ok(await page.evaluate(()=>innerHeight>=599 && innerWidth>=799));
  if (scale===1.5) await capture('small-work-area');
  assert.ok(await page.evaluate(async()=>Boolean((await launcher.game('server','unknown')).error)));
  await page.click('#homeTab');
  await page.click('#next');
  await page.click('#feature');
  await page.waitForSelector('#postText');
  await page.click('#dismiss');
  await page.click('#prev');
  for (const [width,height] of [[800,600],[1100,720],[1280,800]]) {
    await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setBounds({x:0,y:0,width:size[0],height:size[1]}),[width,height]);
    await page.waitForFunction(([w,h])=>Math.abs(innerWidth-w)<=(devicePixelRatio===1?0:8) && Math.abs(innerHeight-h)<=(devicePixelRatio===1?0:8),[width,height]);
    assert.equal(await page.evaluate(()=>devicePixelRatio),scale);
    // CDP clicks alone ignore Windows caption hit testing. Keep all drag
    // surfaces outside both window buttons at every supported zoom.
    assert.ok(await page.evaluate(()=>{
      const right=document.querySelector('.toolbar').getBoundingClientRect().right;
      return ['min','close'].every(id=>document.getElementById(id).getBoundingClientRect().left>=right);
    }));
    await page.click('#menuToggle');
    await page.locator('#mods span').waitFor();
    assert.equal(await page.getAttribute('#menuToggle','aria-expanded'),'true');
    if(width===800 && scale===1) await capture('drawer');
    await page.click('#mods');
    assert.equal(await page.getAttribute('#menuToggle','aria-expanded'),String(width>980));
    await page.locator('#modCatalog img').evaluate(img=>img.decode());
    await page.click('#installedTab');
    await page.locator('#configure').waitFor();
    await page.click('#catalogTab');
    if(width>980) await page.click('#menuToggle');
    await page.click('#dismiss');
    assert.equal(await page.getAttribute('#menuToggle','aria-expanded'),'false');
    for (const count of [1,5,20]) {
      await page.evaluate(async count=>{
        const {mountServers,pollServers} = await import('./servers.js');
        const fixture = Array.from({length:count},(_,i)=>({id:String(i),name:'Тест '+(i+1),address:'192.0.2.'+(i+1)+':7777'}));
        fixture[0].name='Тест с очень длинным названием сервера';
        mountServers(fixture);
        await pollServers({game:async(_,id)=>id==='1'?null:{players:id==='2'?100:Number(id)+12,capacity:100}});
      },count);
      assert.equal(await page.locator('#servers button').count(),count);
      if (count===5) {
        const rows=page.locator('#servers button');
        assert.deepEqual(await rows.evaluateAll(items=>items.map(b=>b.dataset.state)),['online','offline','full','online','online']);
        assert.equal(await page.textContent('#total'),'≥ 143');
      }
      await page.locator('#servers button').last().click();
      if(count===5) assert.ok(await page.locator('#servers').evaluate(list=>list.scrollHeight<=list.clientHeight+1));
      assert.equal(await page.locator('#selectedName').textContent(),count===1?'Тест с очень длинным названием сервера':'Тест '+count);
      await page.evaluate(async count=>{
        const {mountServers,selected,pollServers} = await import('./servers.js');
        if (count!==20) return;
        const fixture = Array.from({length:count},(_,i)=>({id:String(i),name:'Тест '+(i+1),address:'192.0.2.'+(i+1)+':7777'}));
        mountServers(fixture);
        if (selected().id!=='19') throw Error('Selection was lost');
        await pollServers({game:async(_,id)=>id==='1'?null:{players:id==='2'?100:Number(id)+12,capacity:100}});
      },count);
      await page.click('#server');
      await page.waitForSelector(count===1?'#manualJoin':'#directory');
      assert.equal(await page.locator('#servers button:visible,#directory button:visible').count(),count);
      if (count>1) {
        await page.fill('#filter','Тест '+count);
        assert.equal(await page.locator('#directory button:visible').count(),1);
        await page.fill('#filter','');
        assert.equal(await page.locator('#directory button').nth(1).locator('small').textContent(),'Нет ответа');
        await page.waitForFunction(()=>{
          const list=document.getElementById('directory');
          const rect=list.querySelector('[aria-pressed=true]').getBoundingClientRect();
          return rect.top>=list.getBoundingClientRect().top-1 && rect.bottom<=list.getBoundingClientRect().bottom+1;
        });
      }
      if (count===20 && width===1100 && scale===1) await capture('servers-20');
      await page.click('#dismiss');
      await page.mouse.move(2,2);
      const issues = await page.evaluate(()=>{
        const ids=['#close','#min','#play','#settings','#homeTab','#nick','#servers button[aria-pressed=true]','#recent button[aria-current=true]','.total'];
        return ids.filter(id=>{
          const el=document.querySelector(id);
          const {left,right,top,bottom,width,height}=el.getBoundingClientRect();
          return !width || !height || left<0 || right>innerWidth+1 || top<0 || bottom>innerHeight+1 ||
            !el.contains(document.elementFromPoint(left+width/2,top+height/2));
        });
      });
      assert.deepEqual(issues,[],width+' / '+count);
      if (count===5 && width===800) await capture('compact-'+scale);
      if (count===20 && width===1280 && scale===1) await capture('list-20');
      if (count===20 && width===1100 && scale===1) {
        await page.locator('#recent button').nth(5).click();
        await page.mouse.move(2,2);
        await capture('multi');
      }
    }
  }
  const states=await page.evaluate(async()=>{
    const {mountServers,pollServers}=await import('./servers.js');
    mountServers([{name:'Test',id:'local',address:'192.0.2.1:7777'}]);
    const read=()=>[document.querySelector('#servers small').textContent,document.querySelector('#total').textContent];
    const values=[read()];
    await pollServers({game:async()=>({players:0,capacity:50})});
    values.push(read());
    const request=pollServers({game:async()=>{throw Error('offline')}},true);
    values.push(read());
    await request;
    values.push(read());
    return values;
  });
  assert.deepEqual(states,[['Проверяем…','…'],['В сети','0'],['Проверяем…','…'],['Нет ответа','—']]);
  assert.deepEqual(await page.pageErrors(),[]);
  await page.click('#min');
  await app.evaluate(async({BrowserWindow})=>{
    const win=BrowserWindow.getAllWindows()[0];
    if (!win.isMinimized()) await new Promise(resolve=>win.once('minimize',resolve));
    win.restore();
  });
  await page.bringToFront();
  await Promise.all([page.waitForEvent('close'),page.click('#close').catch(error=>{if (!page.isClosed()) throw error;})]);
});



