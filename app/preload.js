const {contextBridge, ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('launcher',{
  close:()=>ipcRenderer.send('close'), minimize:()=>ipcRenderer.send('minimize'),
  logout:()=>ipcRenderer.send("logout"),
  login:(nick,password)=>ipcRenderer.invoke('login',nick,password),
  onStatus:fn=>ipcRenderer.on('status',(_,msg)=>fn(msg)),
  onPage:fn=>ipcRenderer.on('page',(_,page)=>fn(page))
});
