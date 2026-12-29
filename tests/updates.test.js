const {test} = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {checkUpdates} = require('../app/updates');
function fixture(t) {
  t.mock.timers.enable({apis:['setTimeout']});
  const updater = Object.assign(new EventEmitter(),{
    setFeedURL:t.mock.fn(), checkForUpdates:async()=>({}), quitAndInstall:t.mock.fn()
  });
  const status=t.mock.fn(), home=t.mock.fn();
  const stop=checkUpdates(updater,status,home);
  return {updater,status,home,stop};
}
test('timeout opens home once and ignores late updater events',t=>{
  const {updater,status,home}=fixture(t);
  t.mock.timers.tick(12000);
  updater.emit('download-progress',{percent:65});
  updater.emit('update-downloaded');
  updater.emit('error',Error());
  t.mock.timers.tick(900);
  assert.equal(status.mock.callCount(),1);
  assert.equal(home.mock.callCount(),1);
  assert.equal(updater.quitAndInstall.mock.callCount(),0);
});
test('active downloads refresh timeout; install failure returns to home',t=>{
  const {updater,home,status}=fixture(t);
  updater.emit('update-available');
  t.mock.timers.tick(110000);
  updater.emit('download-progress',{percent:75});
  assert.match(status.mock.calls.at(-1).arguments[0],/75%/);
  t.mock.timers.tick(110000);
  updater.emit('update-downloaded');
  updater.emit('update-downloaded');
  updater.emit('download-progress',{percent:100});
  assert.equal(updater.quitAndInstall.mock.callCount(),1);
  assert.deepEqual(updater.quitAndInstall.mock.calls[0].arguments,[true,true]);
  assert.equal(status.mock.calls.at(-1).arguments[0],'Устанавливаем обновление…');
  assert.equal(home.mock.callCount(),0);
  updater.emit('error',Error());
  t.mock.timers.tick(900);
  assert.equal(home.mock.callCount(),1);
  assert.equal(status.mock.calls.at(-1).arguments[0],'Не удалось установить обновление');
});
test('closing during the check prevents a late home screen',t=>{
  const {updater,home,stop}=fixture(t);
  stop();
  updater.emit('update-not-available');
  t.mock.timers.tick(120000);
  assert.equal(home.mock.callCount(),0);
});
test('late checks never start a background download',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const updater = Object.assign(new EventEmitter(),{
    setFeedURL:t.mock.fn(), checkForUpdates:async()=>({isUpdateAvailable:true}), downloadUpdate:t.mock.fn()
  });
  const stop=checkUpdates(updater,()=>{},()=>{});
  t.mock.timers.tick(12000);
  await Promise.resolve();
  assert.equal(updater.autoDownload,false);
  assert.equal(updater.downloadUpdate.mock.callCount(),0);
  stop();
});

test('a stalled download is cancelled and home opens only once',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const token={cancel:t.mock.fn()};
  const updater = Object.assign(new EventEmitter(),{
    setFeedURL:t.mock.fn(),
    checkForUpdates:async()=>{
      updater.emit('update-available');
      return {isUpdateAvailable:true,cancellationToken:token};
    },
    downloadUpdate:t.mock.fn()
  });
  const home = t.mock.fn();
  const stop=checkUpdates(updater,()=>{},home);
  await Promise.resolve();
  assert.equal(updater.downloadUpdate.mock.calls[0].arguments[0],token);
  t.mock.timers.tick(120000);
  assert.equal(token.cancel.mock.callCount(),1);
  updater.emit('error',Error());
  t.mock.timers.tick(900);
  assert.equal(home.mock.callCount(),1);
  stop();
});

test('no timer holds back home once the update check finishes',t=>{
  const {updater,home}=fixture(t);
  updater.emit('update-not-available');
  assert.equal(home.mock.callCount(),1);
});
