const messages = {
  400: 'Проверьте ник и пароль',
  401: 'Неверный ник или пароль',
  403: 'Для этого аккаунта требуется дополнительная проверка',
  429: 'Слишком много попыток. Попробуйте позже'
};
function apiBase(configured) {
  const url = new URL(configured || 'https://prime-rp-launcher-api.springymetal8.chatgpt.site');
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw Error('Invalid API URL');
  return url.href.replace(/\/+$/, '');
}
async function authenticate(api, nick, password, signal) {
  if (typeof nick !== 'string' || !nick.trim() || nick.trim().length > 24 ||
      typeof password !== 'string' || !password || password.length > 128) return {error:messages[400]};
  const response = await fetch(api + '/login', {
    method:'POST', redirect:'error', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({nick:nick.trim(),password}),
    signal:AbortSignal.any([signal, AbortSignal.timeout(10000)])
  });
  if (messages[response.status]) return {error:messages[response.status]};
  if (response.status !== 200) throw Error('Login unavailable');
  const data = await response.json();
  if (typeof data?.nickname !== 'string' || !data.nickname.trim() || data.nickname.length > 24) throw Error('Invalid player');
  return {nickname:data.nickname};
}
module.exports = {apiBase, authenticate};
