const {test} = require('node:test');
const assert = require('node:assert/strict');
const {mkdtemp, rm, mkdir, writeFile} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const path = require('node:path');
const {_electron} = require('playwright-core');

test('Electron local nickname, game settings, sections and reload', {timeout:60000}, async t => {
  const profile = await mkdtemp(path.join(tmpdir(),'prime-smoke-'));
  const executablePath = process.env.PRIME_TEST_EXECUTABLE || require('electron');
  const args = ['--user-data-dir='+profile];
  if (!process.env.PRIME_TEST_EXECUTABLE) args.unshift('.');
  else args.push('--host-resolver-rules=MAP github.com ~NOTFOUND'); // Never install releases during smoke tests.
  if (process.platform==='linux' && !process.env.DISPLAY) args.push('--ozone-platform=headless','--disable-gpu');
  const app = await _electron.launch({executablePath,args});
  t.after(async()=>{await app.close(); await rm(profile,{recursive:true,force:true,maxRetries:3});});
  const page = await app.firstWindow();
  const shots = process.env.PRIME_SCREENSHOTS;
  const capture = async name => {
    if (shots) await page.waitForTimeout(170);
    if (shots) await page.screenshot({path:path.join(shots,name+'.png')});
  };
  page.setDefaultTimeout(7000);
  if (args.includes('--ozone-platform=headless')) {
    await app.evaluate(({screen,BrowserWindow})=>{
      // Ozone headless reports a 1×1 display. Supply a desktop work area for layout.
      screen.getDisplayMatching=()=>({workArea:{x:0,y:0,width:1280,height:800}});
      BrowserWindow.getAllWindows()[0].setBounds({x:0,y:0,width:1040,height:650});
    });
  }
  await page.locator('#splash').waitFor();
  assert.equal(await page.locator('#download').evaluate(node=>node.clientWidth),240);
  await page.waitForFunction(()=>document.querySelector('#buildVersion').textContent.startsWith('v'));
  if (shots) {
    await page.mouse.move(2,2);
    await page.waitForTimeout(510);
    await capture('splash');
  }
  await page.locator('#home').waitFor({timeout:35000});
  const timeline = await page.evaluate(()=>document.querySelector('#splash').getAnimations()[0]?.effect.getComputedTiming().endTime);
  if (!process.env.PRIME_TEST_EXECUTABLE && !await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    assert.ok(timeline>=3000 && timeline<=3500);
  }
  await page.locator('#splash').waitFor({state:'hidden'});
  assert.equal(await page.locator('input[type=password],#login,#logout,#profile').count(),0);
  assert.ok(await page.evaluate(()=>!launcher.login && !launcher.logout));
  assert.ok(await page.evaluate(async()=> (await launcher.game('play',undefined,'bad name')).invalidNick));
  await page.waitForSelector('#nick');
  assert.equal(await page.inputValue('#nick'),'');
  await capture('initial');
  await page.fill('#nick','Prime_Player');
  await page.press('#nick','Enter');
  assert.equal(await page.locator('#ip').textContent(),'185.207.214.14:3705');
  await page.waitForFunction(()=>!document.getElementById('refresh').disabled);
  await page.waitForFunction(()=>document.getElementById('source').textContent.length>0,null,{timeout:13000});
  if (process.env.PRIME_LIVE_NEWS) assert.equal(await page.locator('#source').textContent(),'ВКонтакте');
  else assert.ok(['Сохранённые записи','ВКонтакте'].includes(await page.locator('#source').textContent()));
  assert.ok(await page.locator('#wall button').count()>0);
  await page.mouse.move(2,2);
  // A failed VK cover can change src during decode. Wait for the local fallback too.
  await page.waitForFunction(()=>[...document.images].every(img=>img.complete && img.naturalWidth>0),null,{timeout:30000});
  await page.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all([...document.images].map(image=>image.decode()));
    const hero = new Image();
    hero.src = 'assets/oregon.webp';
    await hero.decode();
  });
  await capture('home');
  const bounds = await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].getBounds());
  for (const [width,height] of [[1100,720],[1280,800],[800,600],[bounds.width,bounds.height]]) {
    await app.evaluate(({BrowserWindow},size)=>{ const win=BrowserWindow.getAllWindows()[0]; win.setResizable(true); win.setContentSize(...size); },[width,height]);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await capture('home-'+width+'x'+height);
    assert.ok(await page.evaluate(()=>{
      const {left,right,bottom,top} = document.getElementById('play').getBoundingClientRect();
      return left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight;
    }));
  }
  assert.equal(await page.locator('#playText').textContent(),'Установить');
  await page.click('#news');
  await capture('news');
  await page.fill('#search','noresult_123457890');
  await page.getByText('Нет подходящих публикаций').waitFor();
  await page.fill('#search','');
  await page.locator('#wall button').first().click();
  await page.locator('#postText').waitFor();
  await page.click('#backNews');
  await page.locator('#wall button').first().waitFor();
  await page.click('#dismiss');
  await page.click('#quick');
  await page.locator('#settingsView').waitFor();
  const folder = path.join(profile,'Тест GTA');
  await mkdir(path.join(folder,'modloader','Example'),{recursive:true});
  await app.evaluate(({dialog},folder)=>{
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[folder]});
  },folder);
  await page.click('#choose');
  await page.getByText(/В выбранной папке отсутствуют/).waitFor();
  for (const file of ['gta_sa.exe','samp.exe','samp.dll']) await writeFile(path.join(folder,file),'fixture');
  await page.click('#choose');
  await page.getByText('Основные файлы найдены').waitFor();
  assert.equal(await page.locator('#playText').textContent(),'Играть');
  await page.click('#verify');
  await page.keyboard.press('Escape');
  await page.mouse.move(2,2);
  await capture('ready');
  await page.fill('#nick','bad name');
  await page.click('#play');
  await page.getByText(/От 3 до 24/).waitFor();
  await capture('invalid-nick');
  await page.fill('#nick','');
  await page.click('#play');
  await page.getByText('Введите игровой ник для запуска.').waitFor();
  await page.fill('#nick','Prime_Player');
  await page.press('#nick','Enter');
  assert.ok(await page.locator('#nickError').isHidden());
  assert.ok(await page.evaluate(()=>document.fonts.check('450 14px Manrope','Игровой ник') && getComputedStyle(document.body).fontFamily.startsWith('Manrope')));
  const delivery = page.locator('#recent button').filter({hasText:'Доставка пиццы'});
  if (await delivery.count()) {
    await delivery.first().click();
    await page.mouse.move(2,2);
    await page.evaluate(()=>document.querySelector('#cover').decode());
    await capture('atlas');
    await page.click('#featureLink');
    await page.waitForSelector('#postText');
    await capture('article');
    await page.click('#dismiss');
  }
  for (const id of ['news','server','mods','faq','updates','settings']) {
    await page.click('#'+id);
    await page.locator('#'+id+'View').waitFor();
    if (id==='mods') {
      await page.getByText('Каталог пока пуст',{exact:true}).waitFor();
      await page.click('#installedTab');
      await page.getByText('Example',{exact:true}).waitFor();
      await page.fill('#modQuery','unknown');
      assert.equal(await page.locator('#modList li').count(),0);
      await page.fill('#modQuery','exa');
      assert.equal(await page.locator('#modList li').count(),1);
      await page.click('#catalogTab');
    }
    await page.mouse.move(2,2);
    await capture(id);
    await page.click('#dismiss');
  }
  await rm(path.join(folder,'samp.dll'));
  await page.click('#play');
  await page.locator('#panelError').waitFor();
  await page.click('#dismiss');
  await page.reload();
  await page.locator('#home').waitFor();
  assert.equal(await page.inputValue('#nick'),'Prime_Player');
  await page.click('#settings');
  await page.click('[data-tab=client]');
  await page.getByText('Отсутствуют основные файлы игры').waitFor();
  await page.fill('#nick','');
  await page.reload();
  await page.locator('#home').waitFor();
  assert.equal(await page.inputValue('#nick'),'');
  assert.deepEqual(await page.pageErrors(),[]);
});
