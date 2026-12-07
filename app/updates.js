function checkUpdates(updater, api, status, login) {
  let active = true;
  let timer;
  const listeners = new Map();
  function listen(event, fn) {
    listeners.set(event, fn);
    updater.on(event, fn);
  }
  function stop() {
    active = false;
    clearTimeout(timer);
    for (const [event, fn] of listeners) updater.removeListener(event, fn);
    listeners.clear();
  }
  function finish(message) {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    status(message);
    timer = setTimeout(login, 900);
  }
  function deadline(ms, message) {
    clearTimeout(timer);
    timer = setTimeout(() => finish(message), ms);
  }
  try {
    updater.setFeedURL({provider:'generic',url:api+'/updates/'});
    updater.disableDifferentialDownload = true;
    updater.autoInstallOnAppQuit = false;
    listen('error', () => finish('Проверка обновлений недоступна'));
    listen('update-not-available', () => finish('Установлена актуальная версия'));
    listen('update-available', () => {
      if (!active) return;
      deadline(120000, 'Загрузка прервана');
      status('Загружаем обновление…');
    });
    listen('download-progress', progress => {
      if (!active) return;
      deadline(120000, 'Загрузка прервана');
      status('Загрузка обновления · '+Math.round(progress.percent)+'%');
    });
    listen('update-downloaded', () => {
      if (!active) return;
      deadline(15000, 'Не удалось установить обновление');
      try { updater.quitAndInstall(false,true); }
      catch { finish('Не удалось установить обновление'); }
    });
    deadline(12000, 'Сервер обновлений не ответил');
    updater.checkForUpdates().catch(() => finish('Проверка обновлений недоступна'));
  } catch { finish('Проверка обновлений недоступна'); }
  return stop;
}
module.exports = {checkUpdates};
