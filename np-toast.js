/* Shows toasts for offline/online changes and messages from sw.js. Add <script src="np-toast.js"></script> to every tool page. */
(()=>{
 let box;
 function npToast(msg,kind){
  if(!document.body)return;
  if(!box||!box.isConnected){box=document.createElement('div');box.setAttribute('role','status');box.setAttribute('aria-live','polite');box.style.cssText='position:fixed;left:50%;transform:translateX(-50%);top:calc(12px + env(safe-area-inset-top,0px));z-index:2147483000;display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none;width:min(92vw,420px)';document.body.appendChild(box)}
  const t=document.createElement('div');t.textContent=msg;
  t.style.cssText='padding:10px 14px;border-radius:10px;font:14px/1.4 system-ui,sans-serif;color:#fff;box-shadow:0 4px 16px #0004;background:'+(kind==='err'?'#b3261e':kind==='warn'?'#8a6100':'#222');
  box.appendChild(t);while(box.children.length>3)box.firstChild.remove();
  setTimeout(()=>t.remove(),kind==='err'?4500:3200);
 }
 window.npToast=npToast;
 addEventListener('online',()=>npToast('Back online'));
 addEventListener('offline',()=>npToast('You are offline. Your saved data still works.','warn'));
 if('serviceWorker' in navigator){
  navigator.serviceWorker.addEventListener('message',e=>{const d=e.data;if(d&&d.type==='np-toast')npToast(d.msg,d.kind)});
  addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>npToast('Offline mode could not start. The tool still works online.','warn')));
 }
})();
