// Run from the project root using npm run login-url -- https://your.site/login.php
const {app,net} = require('electron');
const {randomUUID} = require('node:crypto');
const {writeFile} = require('node:fs/promises');
const path = require('node:path');
const {validEndpoint} = require('../app/auth');

app.whenReady().then(async()=>{
  const url = process.argv[2];
  if (!validEndpoint(url)) throw Error('Укажите HTTPS-адрес файла login.php без логина, пароля и параметров.');
  const response = await net.fetch(url,{
    method:'POST', redirect:'error', credentials:'omit', cache:'no-store',
    headers:{'Content-Type':'application/json',Accept:'application/json'},
    body:JSON.stringify({nick:'QA_'+randomUUID().replaceAll('-','').slice(0,20),password:randomUUID()}),
    signal:AbortSignal.timeout(12000)
  });
  const result = await response.json().catch(()=>null);
  if (response.status !== 401 || !result || Object.keys(result).length !== 0 ||
      !/^application\/json\b/i.test(response.headers.get('content-type'))) {
    throw Error('Сайт вернул HTTP '+response.status+'. Ожидался отказ 401 в JSON для несуществующего игрока.');
  }
  await writeFile(path.join(__dirname,'../app/login.json'),JSON.stringify({url},null,2)+'\n');
  console.log('Адрес сохранён. Проверьте тестовый аккаунт через npm start, затем выполните npm run dist.');
  app.quit();
}).catch(error=>{
  console.error('Адрес не изменён.',error.message);
  app.exit(1);
});
