/* Offline cache: pages and CDN libraries are cached after the first online visit. Bump V when you change any tool file. */
const V='np-v11';
const PAGES=['./','index.html','Nepali_Font_Converter_v4.html','rupees-in-words.html','Trip_Expense_Splitter.html','Kharcha_Tracker.html','Bills_Renewals_Tracker.html','MedBox.html','vehicle-tracker.html','To-Do_Manager.html','Engineering_Unit_Converter.html','final_Nepali_Calendar__BS_AD_.html','FD_Manager_Nepal.html','Agreement_Renewal_Tracker.html','Insurance_Policy_Reminder.html','manifest.webmanifest','np-toast.js'];
const LIBS=['https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js','https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js','https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.5.31/jspdf.plugin.autotable.min.js','https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js'];
const EXT=/(^|\.)(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)$/;
const told=new Set();
/* Sends a message that np-toast.js shows as a toast in every open tool page. */
const say=async(msg,kind)=>{try{(await self.clients.matchAll({includeUncontrolled:true})).forEach(c=>c.postMessage({type:'np-toast',msg,kind}))}catch(e){}};
const changed=(a,b)=>{const e1=a.headers.get('etag'),e2=b.headers.get('etag');if(e1&&e2)return e1!==e2;const l1=a.headers.get('last-modified'),l2=b.headers.get('last-modified');return !!(l1&&l2&&l1!==l2)};
self.addEventListener('install',e=>{e.waitUntil((async()=>{
 const upd=!!self.registration.active,c=await caches.open(V);let bad=0;
 await Promise.all([...PAGES.map(u=>c.add(new Request(u,{cache:'reload'})).catch(()=>{bad++;console.warn('Not cached:',u)})),...LIBS.map(u=>fetch(u,{mode:'no-cors'}).then(r=>c.put(u,r)).catch(()=>{bad++;console.warn('Not cached:',u)}))]);
 self.skipWaiting();
 say(bad?'Offline copy saved, but '+bad+' file(s) could not be cached. Reload while online to retry.':upd?'Tools updated. Reload to use the newest version.':'All tools are saved for offline use.',bad?'warn':'');
})())});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);
 const ext=u.origin!==location.origin;
 if(ext&&!EXT.test(u.host))return;
 e.respondWith(caches.open(V).then(async c=>{const hit=await c.match(r,{ignoreSearch:true});
  const net=fetch(r).then(x=>{
   if(x&&(x.status===200||x.type==='opaque')){e.waitUntil(c.put(r,x.clone()).catch(()=>{}));
    if(hit&&!ext&&r.mode==='navigate'&&!told.has(r.url)&&changed(hit,x)){told.add(r.url);say('A newer version of this tool was downloaded. Reload to use it.')}}
   return x}).catch(async()=>hit||(r.mode==='navigate'&&await c.match(new URL('index.html',self.registration.scope)))||Response.error());
  if(hit){e.waitUntil(net);return hit}
  return net}))});
