// Injects a shared BS date picker next to every <input type="date"> that lacks one.
// Adds <script src="bs_cal_data.js"> first for files that don't load it yet.
const fs = require('fs');
const path = require('path');
const D = __dirname;

const NEED_CAL = ['Bank_Interest_Calculator.html', 'Bills_Renewals_Tracker.html', 'Trip_Expense_Splitter.html'];
const FILES = [
  'Agreement Renewal Tracker.html',
  'Kharcha_Tracker.html',
  'Office_Organiser.html',
  'FD_Manager_Nepal.html',
  'Bank_Interest_Calculator.html',
  'Bills_Renewals_Tracker.html',
  'Trip_Expense_Splitter.html'
];

const SNIP = `
<style>
.bsdp-btn{margin-left:5px;padding:3px 7px;font-size:13px;line-height:1.2;border-radius:7px;border:1px solid var(--line,#bbb);background:transparent;color:inherit;cursor:pointer;vertical-align:middle}
.bsdp-pop{position:fixed;z-index:2147483000;width:238px;padding:10px;border-radius:12px;background:#fff;color:#222;border:1px solid #c7cdd6;box-shadow:0 10px 34px rgba(0,0,0,.28);font-size:13px}
.bsdp-pop .h{font-weight:700;margin-bottom:7px}
.bsdp-pop .r{display:flex;gap:5px}
.bsdp-pop select{flex:1;min-width:0;padding:6px 4px;font-size:13px;border-radius:8px;border:1px solid #c7cdd6;background:#fff;color:#222}
.bsdp-pop .ad{margin:8px 2px 0;font-size:12px;color:#555;min-height:15px}
.bsdp-pop .b{display:flex;gap:6px;margin-top:9px}
.bsdp-pop button{flex:1;padding:7px 4px;font-size:12px;border:0;border-radius:8px;background:#2563eb;color:#fff;cursor:pointer}
.bsdp-pop button.g{background:#eef1f5;color:#222;border:1px solid #c7cdd6}
</style>
<script>
(function(){
if(typeof window.bsCal2ad!=='function'||typeof window.ad2bsCal!=='function')return;
var BSM=['Baisakh','Jestha','Ashadh','Shrawan','Bhadra','Ashwin','Kartik','Mangsir','Poush','Magh','Falgun','Chaitra'];
var pop=null;
function E(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
function isoOf(y,m,d){var t=window.bsCal2ad(y,m,d);return t==null?'':new Date(t).toISOString().slice(0,10)}
function bsOfAd(v){var m=/^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(String(v||'').trim());if(!m)return null;return window.ad2bsCal(Date.UTC(+m[1],+m[2]-1,+m[3]))}
function todayISO(){var d=new Date();return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2)}
function fire(inp){inp.dispatchEvent(new Event('input',{bubbles:true}));inp.dispatchEvent(new Event('change',{bubbles:true}))}
function close(){if(pop){pop.remove();pop=null}}
function docClick(e){if(pop&&!pop.contains(e.target))close()}
function attach(inp){
 if(!inp||inp.dataset.bsdp||inp.type!=='date'||inp.disabled||inp.readOnly)return;
 if(inp.hidden||inp.classList.contains('hide'))return;
 var p=inp.parentElement;if(p&&p.querySelector('.bs-btn'))return;
 var b=E('button','bsdp-btn','\\u{1F4C5}');b.type='button';b.title='Pick BS date (\\u092c\\u093f.\\u0938\\u0902.)';
 b.onclick=function(ev){ev.preventDefault();ev.stopPropagation();if(pop&&pop._i===inp)close();else open(inp,b)};
 inp.dataset.bsdp='1';inp.after(b)
}
function open(inp,btn){
 close();
 var w=E('div','bsdp-pop');w._i=inp;
 w.appendChild(E('div','h','\\u0935\\u093f.\\u0938\\u0902. \\u092e\\u093f\\u0924\\u093f — BS date'));
 var r=E('div','r'),sy=E('select'),sm=E('select'),sd=E('select');
 for(var y=2000;y<=2199;y++){var o=E('option','',y);o.value=y;sy.appendChild(o)}
 BSM.forEach(function(n,i){var o=E('option','',n);o.value=i+1;sm.appendChild(o)});
 r.appendChild(sy);r.appendChild(sm);r.appendChild(sd);w.appendChild(r);
 var ad=E('div','ad');w.appendChild(ad);
 var br=E('div','b'),set=E('button','','Set'),clr=E('button','g','Clear'),xx=E('button','g','\\u2715');
 set.type=clr.type=xx.type='button';br.appendChild(set);br.appendChild(clr);br.appendChild(xx);w.appendChild(br);
 (inp.closest('dialog')||document.body).appendChild(w);pop=w;
 function lens(){return (window.bsCalLens&&window.bsCalLens(+sy.value))||[]}
 function fillD(){var L=lens(),dm=L[+sm.value-1]||30,keep=+sd.value||1;sd.innerHTML='';for(var d=1;d<=dm;d++){var o=E('option','',d);o.value=d;sd.appendChild(o)}sd.value=Math.min(keep,dm);upd()}
 function upd(){var iso=isoOf(+sy.value,+sm.value,+sd.value);ad.textContent=iso?('AD \\u2192 '+iso):'—'}
 sy.onchange=fillD;sm.onchange=fillD;sd.onchange=upd;
 var b0=bsOfAd(inp.value)||bsOfAd(todayISO());
 if(b0){sy.value=b0.y;sm.value=b0.m;fillD();sd.value=Math.min(b0.d,sd.options.length);upd()}
 set.onclick=function(){var iso=isoOf(+sy.value,+sm.value,+sd.value);if(!iso){ad.textContent='Invalid date';return}inp.value=iso;fire(inp);close()};
 clr.onclick=function(){inp.value='';fire(inp);close()};
 xx.onclick=close;
 var rc=btn.getBoundingClientRect(),x=rc.left,y2=rc.bottom+6;
 x=Math.min(Math.max(6,x),Math.max(6,innerWidth-w.offsetWidth-6));
 if(y2+w.offsetHeight>innerHeight-6)y2=Math.max(6,rc.top-w.offsetHeight-6);
 w.style.left=x+'px';w.style.top=y2+'px';
 
}
function scan(root){(root||document).querySelectorAll('input[type=date]').forEach(attach)}
scan(document);
var pend=null;
if(window.MutationObserver)new MutationObserver(function(){clearTimeout(pend);pend=setTimeout(function(){scan(document.body)},200)}).observe(document.body,{childList:true,subtree:true});
document.addEventListener('keydown',function(e){if(e.key==='Escape')close()});
document.addEventListener('mousedown',docClick,true);
})();
</script>
`;

for (const f of FILES) {
  const fp = path.join(D, f);
  let s = fs.readFileSync(fp, 'utf8');
  if (s.includes('bsdp-pop') || s.includes('bsPicker:true')) { console.log('skip (already injected):', f); continue; }
  let add = '';
  if (NEED_CAL.includes(f) && !s.includes('bs_cal_data.js')) add += '<script src="bs_cal_data.js"></script>\n';
  add += SNIP;
  const i = s.lastIndexOf('</body>');
  if (i < 0) { console.log('NO </body> in', f); continue; }
  s = s.slice(0, i) + add + '\n' + s.slice(i);
  fs.writeFileSync(fp, s, 'utf8');
  console.log('injected:', f);
}
