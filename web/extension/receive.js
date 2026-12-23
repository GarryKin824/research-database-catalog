(async()=>{
 const id=location.hash.slice(1);
 if(id==='installed'){
  history.replaceState(null,'',location.pathname);
  modelSession.settings();
  $('modalTitle').textContent='鹭问扩展已安装';
  $('connectModel').insertAdjacentHTML('afterbegin','<p class="installedNote">在这里接入模型，再粘贴原来的问题。下次从浏览器工具栏的「扩展」里打开鹭问。</p>');
  return;
 }
 if(!/^wish-[a-f0-9-]{36}$/.test(id))return;
 history.replaceState(null,'',location.pathname);
 try{
  const saved=(await chrome.storage.session.get(id))[id];
  await chrome.storage.session.remove(id);
  if(!saved||Date.now()-saved.time>60000||!saved.text){notice('所选内容已过期，请重新选择。');return}
  $('q').value=saved.text;
  await ask(saved.text,true);
 }catch{notice('所选内容读取失败。可以粘贴到输入框。')}
})();
