'use strict';
const entry='luwen.research';
chrome.runtime.onInstalled.addListener(({reason})=>{
 if(reason==='install')chrome.tabs.create({url:chrome.runtime.getURL('index.html#installed')});
 chrome.contextMenus.removeAll(()=>{
  chrome.contextMenus.create({id:entry,title:'用鹭问研究所选内容',contexts:['selection']});
 });
});
const launch=()=>chrome.tabs.create({url:chrome.runtime.getURL('index.html')});
chrome.action.onClicked.addListener(launch);
async function openSelection(raw){
 const text=String(raw||'').trim().slice(0,12000);
 if(!text)return launch();
 const id='wish-'+crypto.randomUUID();
 const older=await chrome.storage.session.get(null);
 const expired=Object.keys(older).filter(key=>key.startsWith('wish-')&&Date.now()-older[key].time>60000);
 if(expired.length)await chrome.storage.session.remove(expired);
 await chrome.storage.session.set({[id]:{time:Date.now(),text}});
 try{
  return await chrome.tabs.create({url:chrome.runtime.getURL('index.html')+'#'+id});
 }catch(e){
  await chrome.storage.session.remove(id);
  throw e;
 }
}
chrome.contextMenus.onClicked.addListener(info=>{
 if(info.menuItemId===entry)openSelection(info.selectionText).catch(()=>launch());
});
