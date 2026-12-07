const {test} = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {checkUpdates} = require('../app/updates');
function fixture(t) {
  t.mock.timers.enable({apis:['setTimeout']});
  const updater = Object.assign(new EventEmitter(),{
    setFeedURL:t.mock.fn(), checkForUpdates:async()=>({}), quitAndInstall:t.mock.fn()
  });
  const status=t.mock.fn(), login=t.mock.fn();
  const stop=checkUpdates(updater,'https://api.invalid',status,login);
  return {updater,status,login,stop};
}
test('timeout opens login once and ignores late updater events',t=>{
  const {updater,status,login}=fixture(t);
  t.mock.timers.tick(12000);
  updater.emit('download-progress',{percent:65});
  updater.emit('update-downloaded');
  updater.emit('error',Error());
  t.mock.timers.tick(900);
  assert.equal(status.mock.callCount(),1);
  assert.equal(login.mock.callCount(),1);
  assert.equal(updater.quitAndInstall.mock.callCount(),0);
});
test('active downloads refresh timeout; install failure returns to login',t=>{
  const {updater,login}=fixture(t);
  updater.emit('update-available');
  t.mock.timers.tick(110000);
  updater.emit('download-progress',{percent:75});
  t.mock.timers.tick(110000);
  updater.emit('update-downloaded');
  assert.equal(updater.quitAndInstall.mock.callCount(),1);
  assert.equal(login.mock.callCount(),0);
  updater.emit('error',Error());
  t.mock.timers.tick(900);
  assert.equal(login.mock.callCount(),1);
});
test('closing during transition cancels the pending login screen',t=>{
  const {updater,login,stop}=fixture(t);
  updater.emit('update-not-available');
  stop();
  t.mock.timers.tick(120000);
  assert.equal(login.mock.callCount(),0);
});
