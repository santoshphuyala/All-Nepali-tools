
(function(){
if(typeof window.bsCal2ad!=='function'||typeof window.ad2bsCal!=='function')return;
var BSM=['Baisakh','Jestha','Ashadh','Shrawan','Bhadra','Ashwin','Kartik','Mangsir','Poush','Magh','Falgun','Chaitra'];
var pop=null;
function E(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
function isoOf(y,m,d){var t=window.bsCal2ad(y,m,d);return t==null?'':new Date(t).toISOString().slice(0,10)}
function bsOfAd(v){var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v||'').trim());if(!m)return null;return window.ad2bsCal(Date.UTC(+m[1],+m[2]-1,+m[3]))}
function todayISO(){var d=new Date();return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2)}
function fire(inp){inp.dispatchEvent(new Event('input',{bubbles:true}));inp.dispatchEvent(new Event('change',{bubbles:true}))}
function close(){if(pop){pop.remove();pop=null}}
function docClick(e){if(pop&&!pop.contains(e.target))close()}
function attach(inp){
 if(!inp||inp.dataset.bsdp||inp.type!=='date'||inp.disabled||inp.readOnly)return;
 if(inp.hidden||inp.classList.contains('hide'))return;
 var p=inp.parentElement;if(p&&p.querySelector('.bs-btn'))return;
 var b=E('button','bsdp-btn','\u{1F4C5}');b.type='button';b.title='Pick BS date (\u092c\u093f.\u0938\u0902.)';
 b.onclick=function(ev){ev.preventDefault();ev.stopPropagation();if(pop&&pop._i===inp)close();else open(inp,b)};
 inp.dataset.bsdp='1';inp.after(b)
}
function open(inp,btn){
 close();
 var w=E('div','bsdp-pop');w._i=inp;
 w.appendChild(E('div','h','\u0935\u093f.\u0938\u0902. \u092e\u093f\u0924\u093f — BS date'));
 var r=E('div','r'),sy=E('select'),sm=E('select'),sd=E('select');
 for(var y=2000;y<=2199;y++){var o=E('option','',y);o.value=y;sy.appendChild(o)}
 BSM.forEach(function(n,i){var o=E('option','',n);o.value=i+1;sm.appendChild(o)});
 r.appendChild(sy);r.appendChild(sm);r.appendChild(sd);w.appendChild(r);
 var ad=E('div','ad');w.appendChild(ad);
 var br=E('div','b'),set=E('button','','Set'),clr=E('button','g','Clear'),xx=E('button','g','\u2715');
 set.type=clr.type=xx.type='button';br.appendChild(set);br.appendChild(clr);br.appendChild(xx);w.appendChild(br);
 (inp.closest('dialog')||document.body).appendChild(w);pop=w;
 function lens(){return (window.bsCalLens&&window.bsCalLens(+sy.value))||[]}
 function fillD(){var L=lens(),dm=L[+sm.value-1]||30,keep=+sd.value||1;sd.innerHTML='';for(var d=1;d<=dm;d++){var o=E('option','',d);o.value=d;sd.appendChild(o)}sd.value=Math.min(keep,dm);upd()}
 function upd(){var iso=isoOf(+sy.value,+sm.value,+sd.value);ad.textContent=iso?('AD \u2192 '+iso):'—'}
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
