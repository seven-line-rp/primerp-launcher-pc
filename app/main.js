const {app, BrowserWindow, ipcMain, screen} = require('electron');
const {autoUpdater} = require('electron-updater');
const path = require('node:path');
const config = require('./config.json');
const api = config.api || 'https://prime-rp-launcher-api.springymetal8.chatgpt.site';
let win;
let phase = 'splash';
let signingIn = false;
function status(text) { if (!win.isDestroyed()) win.webContents.send('status', text); }
function enter(page, nickname = '') {
  if (win.isDestroyed()) return;
  phase = page;
  const area = screen.getDisplayMatching(win.getBounds()).workArea;
  const w = Math.min(area.width, page === 'home' ? 1100 : 450);
  const h = Math.min(area.height, page === 'home' ? 710 : 530);
  win.setBounds({x:area.x + Math.floor((area.width-w)/2), y:area.y + Math.floor((area.height-h)/2),width:w,height:h});
  win.webContents.send('page', {page,nickname,version:app.getVersion()});
}
app.whenReady().then(async () => {
  win = new BrowserWindow({width:450,height:530,frame:false,resizable:false,backgroundColor:'#100e0d',icon:path.join(__dirname,'assets/logo.png'),webPreferences:{preload:path.join(__dirname,'preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
  win.webContents.setWindowOpenHandler(() => ({action:'deny'}));
  win.webContents.on('will-navigate', e => e.preventDefault());
  ipcMain.on('close', () => win.close());
  ipcMain.on('minimize', () => win.minimize());
  ipcMain.handle('login', async (_, nick, password) => {
    if (phase !== 'login' || signingIn || typeof nick !== 'string' || typeof password !== 'string' || !nick.trim() || nick.length > 24 || !password || password.length > 128) return 'Проверьте ник и пароль';
    signingIn = true;
    try {
      const response = await fetch(api+'/login',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({nick:nick.trim(),password}),signal:AbortSignal.timeout(10000)});
      if (response.status === 401) return 'Неверный ник или пароль';
      if (response.status === 403) return 'Для этого аккаунта требуется дополнительная проверка';
      if (response.status === 429) return 'Слишком много попыток. Попробуйте позже';
      if (!response.ok) throw new Error();
      const player = await response.json();
      if (!player.nickname || typeof player.nickname !== 'string') throw new Error();
      enter('home',player.nickname);
      return '';
    } catch { return 'Сервис входа недоступен. Попробуйте ещё раз'; }
    finally { signingIn = false; }
  });
  await win.loadFile(path.join(__dirname,'index.html'));
  let updateTimeout;
  function finish(message) {
    if (phase !== 'splash') return;
    clearTimeout(updateTimeout);
    status(message);
    phase = 'transition';
    setTimeout(() => enter('login'),900);
  }
  if (!app.isPackaged) return finish('Режим разработки');
  autoUpdater.setFeedURL({provider:'generic',url:api+'/updates/'});
  autoUpdater.disableDifferentialDownload = true;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on('error', () => finish('Проверка обновлений недоступна'));
  autoUpdater.on('update-not-available', () => finish('Установлена актуальная версия'));
  autoUpdater.on('update-available', () => {
    if (phase !== 'splash') return;
    clearTimeout(updateTimeout);
    updateTimeout = setTimeout(() => finish('Загрузка прервана'),120000);
    status('Загружаем обновление…');
  });
  autoUpdater.on('download-progress', p => status('Загрузка обновления · '+Math.round(p.percent)+'%'));
  autoUpdater.on('update-downloaded', () => {
    if (phase === 'splash') {clearTimeout(updateTimeout);autoUpdater.quitAndInstall(false,true);}
  });
  updateTimeout = setTimeout(() => finish('Сервер обновлений не ответил'),12000);
  autoUpdater.checkForUpdates().catch(() => finish('Проверка обновлений недоступна'));
});
app.on('window-all-closed', () => app.quit());
