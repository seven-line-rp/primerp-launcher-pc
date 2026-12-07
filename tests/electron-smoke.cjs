const {test} = require('node:test');
const assert = require('node:assert/strict');
const {mkdtemp, rm} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const path = require('node:path');
const {_electron} = require('playwright-core');

test('Electron sign-in, retry, logout and reload during a pending request', {timeout:60000}, async t => {
  const profile = await mkdtemp(path.join(tmpdir(),'prime-smoke-'));
  const executablePath = process.env.PRIME_TEST_EXECUTABLE || require('electron');
  const args = ['--user-data-dir='+profile];
  if (!process.env.PRIME_TEST_EXECUTABLE) args.unshift('.');
  if (process.platform==='linux' && !process.env.DISPLAY) args.push('--ozone-platform=headless','--disable-gpu');
  const app = await _electron.launch({executablePath,args});
  t.after(async()=>{await app.close(); await rm(profile,{recursive:true,force:true,maxRetries:3});});
  const page = await app.firstWindow();
  page.setDefaultTimeout(7000);
  if (args.includes('--ozone-platform=headless')) {
    await app.evaluate(({screen,BrowserWindow})=>{
      // Ozone headless reports a 1×1 display. Supply a desktop work area for layout.
      screen.getDisplayMatching=()=>({workArea:{x:0,y:0,width:1280,height:800}});
      BrowserWindow.getAllWindows()[0].setBounds({x:0,y:0,width:450,height:530});
    });
  }
  await app.evaluate(()=>{
    // Replace only the main process HTTP transport. Exercise real preload, IPC and DOM.
    global.pendingStarted=new Promise(resolve=>{global.markPending=resolve;});
    global.fetch=async (_url, options)=>{
      const {password}=JSON.parse(options.body);
      if (password==='pending') {
        global.markPending();
        return new Promise(resolve=>{global.finishTestLogin=()=>resolve(Response.json({nickname:'Late'}));});
      }
      if (password==='bad') return new Response(null,{status:401});
      return Response.json({nickname:'QA_Player'});
    };
  });
  async function submit(password) {
    await page.fill('#nick','QA_Player');
    await page.fill('#pass',password);
    await page.click('#submit');
  }
  await page.locator('#login').waitFor({timeout:35000});
  await submit('bad');
  await page.getByText('Неверный ник или пароль').waitFor();
  await page.click('#eye');
  await submit('good');
  await page.locator('#home').waitFor();
  assert.equal(await page.locator('#player').textContent(),'QA_Player');
  await app.evaluate(({ipcMain,BrowserWindow})=>{
    const sender=BrowserWindow.getAllWindows()[0].webContents;
    ipcMain.emit('logout',{sender,senderFrame:null});
  });
  assert.ok(await page.locator('#home').isVisible());
  assert.equal(await page.locator('#pass').inputValue(),'');
  await page.click('#logout');
  await page.locator('#login').waitFor();
  assert.equal(await page.locator('#pass').getAttribute('type'),'password');
  assert.equal(await page.locator('#player').textContent(),'');
  await submit('pending');
  assert.ok(await page.locator('#submit').isDisabled());
  await app.evaluate(()=>global.pendingStarted);
  await page.reload();
  await app.evaluate(()=>global.finishTestLogin());
  await page.locator('#login').waitFor();
  await submit('good');
  await page.locator('#home').waitFor();
  await page.reload();
  await page.locator('#login').waitFor();
  assert.equal(await page.locator('#player').textContent(),'');
});
