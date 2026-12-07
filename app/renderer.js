const el = id => document.getElementById(id);
el('close').onclick = window.launcher.close;
el('min').onclick = window.launcher.minimize;
el('logout').onclick = window.launcher.logout;
window.launcher.onStatus(msg => {el('status').textContent=msg;el('badge').textContent=msg;});
window.launcher.onPage(({page,nickname,version}) => {
  for (const id of ['splash','login','home']) el(id).hidden=id!==page;
  el('min').hidden=page!=='home';
  el('pass').value='';
  el('pass').type='password';
  el('eye').setAttribute('aria-label','Показать пароль');
  el('error').textContent='';
  if (page==='login') {
    el('player').textContent='';
    el('nick').value='';
    el('nick').focus();
  }
  if (page==='home') {el('player').textContent=nickname;el('version').textContent='Версия '+version;}
});
el('eye').onclick=()=>{
  const show=el('pass').type==='password';
  el('pass').type=show?'text':'password';
  el('eye').setAttribute('aria-label',show?'Скрыть пароль':'Показать пароль');
};
document.querySelector('form').onsubmit=async e=>{
  e.preventDefault();
  el('submit').disabled=true;el('submit').textContent='Проверяем…';el('error').textContent='';
  try {const msg=await window.launcher.login(el('nick').value,el('pass').value);
    el('error').textContent=msg;if (!msg) el('pass').value='';
  } catch {el('error').textContent='Попробуйте ещё раз';}
  finally {el('submit').disabled=false;el('submit').textContent='Войти в аккаунт ↪';}
};
