const {app, BrowserWindow, ipcMain, screen, dialog} = require('electron');
const {autoUpdater} = require('electron-updater');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {checkUpdates} = require('./updates');
const {apiBase, authenticate} = require('./auth');
const index = path.join(__dirname, 'index.html');
const indexURL = pathToFileURL(index).href;
let win;
let phase = 'splash';
let nickname = '';
let statusText = 'Проверяем версию…';
let attempt;
let stopUpdates = () => {};

function render() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('page', {page: phase, nickname, version: app.getVersion()});
  if (phase === 'splash') win.webContents.send('status', statusText);
}
function enter(page, player = '') {
  if (win.isDestroyed()) return;
  phase = page;
  nickname = player;
  const area = screen.getDisplayMatching(win.getBounds()).workArea;
  const width = Math.min(area.width, page === 'home' ? 1100 : 450);
  const height = Math.min(area.height, page === 'home' ? 710 : 530);
  win.setBounds({x:area.x + Math.floor((area.width-width)/2), y:area.y + Math.floor((area.height-height)/2), width, height});
  render();
}
function trusted(event) {
  return !win.isDestroyed() && event.sender === win.webContents &&
    event.senderFrame?.url === indexURL && event.senderFrame === win.webContents.mainFrame;
}
function cancelLogin() {
  attempt?.abort();
  attempt = undefined;
}

app.whenReady().then(async () => {
  const api = apiBase(require('./config.json').api);
  win = new BrowserWindow({width:450,height:530,frame:false,resizable:false,backgroundColor:'#100e0d',icon:path.join(__dirname,'assets/logo.png'),webPreferences:{preload:path.join(__dirname,'preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
  win.webContents.setWindowOpenHandler(() => ({action:'deny'}));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('did-start-navigation', ({isSameDocument, isMainFrame}) => {
    if (isMainFrame && !isSameDocument) {
      cancelLogin();
      if (phase === 'home') enter('login');
    }
  });
  win.webContents.on('did-finish-load', render);
  win.on('closed', () => { cancelLogin(); nickname = ''; stopUpdates(); });
  ipcMain.on('close', event => { if (trusted(event)) win.close(); });
  ipcMain.on('minimize', event => { if (trusted(event)) win.minimize(); });
  ipcMain.on('logout', event => { if (trusted(event) && phase === 'home') enter('login'); });
  ipcMain.handle('login', async (event, nick, password) => {
    if (!trusted(event) || phase !== 'login' || attempt) return 'Вход сейчас недоступен';
    const current = new AbortController();
    attempt = current;
    try {
      const player = await authenticate(api, nick, password, current.signal);
      if (current !== attempt || !trusted(event)) return 'Вход отменён';
      if (player.error) return player.error;
      enter('home', player.nickname);
      return '';
    } catch { return 'Сервис входа недоступен. Попробуйте ещё раз'; }
    finally { if (current === attempt) attempt = undefined; }
  });
  await win.loadFile(index);
  if (win.isDestroyed()) return;
  if (!app.isPackaged) return enter('login');
  stopUpdates = checkUpdates(autoUpdater, api, message => {
    statusText = message;
    if (!win.isDestroyed()) win.webContents.send('status', message);
  }, () => enter('login'));
}).catch(() => {
  if (win?.isDestroyed()) return;
  dialog.showErrorBox('PRIME RP', 'Не удалось запустить лаунчер. Проверьте установку и адрес API.');
  app.quit();
});
app.on('window-all-closed', () => app.quit());
