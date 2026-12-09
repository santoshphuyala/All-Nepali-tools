
/* Download bridge: works inside Android WebView (Capacitor) and toasts everywhere */
(function(){
function toast(msg,type,ms){var w=document.getElementById('ntoasts');if(!w){w=document.createElement('div');w.id='ntoasts';w.style.cssText='position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:2147483647;display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none';document.body.appendChild(w)}
var t=document.createElement('div');t.textContent=msg;t.style.cssText='background:#222;color:#fff;border-radius:10px;padding:10px 18px;font:14px sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.4);max-width:88vw;text-align:center';
if(type==='err')t.style.border='1px solid #e05555';w.appendChild(t);setTimeout(function(){t.style.opacity='0';t.style.transition='opacity .3s';setTimeout(function(){t.remove()},320)},ms||3500)}
window.ntoast=toast;
var cap=window.Capacitor,native=!!(cap&&cap.isNativePlatform&&cap.isNativePlatform());
function saveNative(name,href){
 fetch(href).then(function(r){return r.blob()}).then(function(b){
  var fr=new FileReader();
  fr.onload=function(){var b64=String(fr.result).split(',')[1]||'';
   cap.Plugins.Filesystem.writeFile({path:name,data:b64,directory:'DOCUMENTS',recursive:true}).then(function(){
    toast('Saved '+name+' (Documents)','ok');
    try{cap.Plugins.Filesystem.getUri({path:name,directory:'DOCUMENTS'}).then(function(u){return cap.Plugins.Share.share({files:[u.uri||u.path],dialogTitle:'Save '+name})}).catch(function(){})}catch(e){}
   }).catch(function(){toast('Could not save '+name,'err')})};
  fr.onerror=function(){toast('Could not save '+name,'err')};fr.readAsDataURL(b);
 }).catch(function(){toast('Could not save '+name,'err')})}
document.addEventListener('click',function(e){
 var n=e.target&&e.target.closest?e.target.closest('a[download]'):null;if(!n)return;
 var href=n.href||n.getAttribute('href')||'';if(href.indexOf('blob:')!==0)return;
 var name=n.getAttribute('download')||'download';
 if(native){e.preventDefault();e.stopPropagation();saveNative(name,href)}
 else toast('Saved '+name,'ok');
},true);
})();
