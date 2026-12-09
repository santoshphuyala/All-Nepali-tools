const fs=require('fs');
const F='Bills_Renewals_Tracker.html';
let s=fs.readFileSync(F,'utf8');
if(s.includes('_qa.js')){console.log('already');process.exit(0)}
const add=`<script src="_qa.js"></script>
<script>
(function(){
function iso(d){return d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2)}
function when2iso(w){var t=new Date();if(!w)return null;if(w==="today")return iso(t);if(w==="yesterday"){t.setDate(t.getDate()-1);return iso(t)}if(w==="tomorrow"){t.setDate(t.getDate()+1);return iso(t)}var m=w.match(/^([+-])(\\d+)d$/);if(m){t.setDate(t.getDate()+(+m[2])*(m[1]==="-"?-1:1));return iso(t)}return null}
QA.wire({
 datalists:{"#f_n":"bills:name","#f_r":"bills:ref","#e_t":"bills:exptitle"},
 remember:{"#f_n":"bills:name","#f_c":"bills:cat","#f_a":"bills:amt","#f_y":"bills:freq","#e_t":"bills:exptitle","#e_c":"bills:expcat","#e_a":"bills:expamt"},
 quick:{
  label:"Quick add: Netflix 1290 monthly +7d",
  fill:function(p,host){
   var n=host.querySelector("#f_n"),a=host.querySelector("#f_a"),y=host.querySelector("#f_y"),c=host.querySelector("#f_c"),d=host.querySelector("#f_d"),rf=host.querySelector("#f_r"),t=host.querySelector("#e_t"),ea=host.querySelector("#e_a"),ed=host.querySelector("#e_d"),ec=host.querySelector("#e_c");
   if(n){QA.setVal(n,p.text);if(a&&p.amount!=null)QA.setVal(a,p.amount);if(y&&p.freq)QA.setVal(y,p.freq);var di=when2iso(p.when);if(d&&di)QA.setVal(d,di);
    var hit=(window.D&&D.reminders||[]).find(function(r){return r.name.toLowerCase()===p.text.toLowerCase()})||(window.D&&D.reminders||[]).find(function(r){return r.name.toLowerCase().indexOf(p.text.toLowerCase())>=0||p.text.toLowerCase().indexOf(r.name.toLowerCase())>=0});
    if(hit){if(c)QA.setVal(c,hit.cat);if(y&&!p.freq)QA.setVal(y,hit.cycle);if(d&&!di&&hit.due)QA.setVal(d,hit.due);if(rf&&hit.ref)QA.setVal(rf,hit.ref)}}
   if(t){QA.setVal(t,p.text);if(ea&&p.amount!=null)QA.setVal(ea,p.amount);var edi=when2iso(p.when);if(ed&&edi)QA.setVal(ed,edi);var eh=(window.D&&D.expenses||[]).find(function(e){return e.title.toLowerCase()===p.text.toLowerCase()});if(eh&&ec)QA.setVal(ec,eh.cat)}
  },
  last:function(){var R=(window.D&&D.reminders)||[],E=(window.D&&D.expenses)||[];if(R.length)return R[R.length-1];if(E.length){var e=E[E.length-1];return{__exp:1,title:e.title,amt:e.amt,cat:e.cat,date:e.date}}return null},
  fillLast:function(r,host){
   if(r.__exp){var t=host.querySelector("#e_t");if(t)QA.setVal(t,r.title);var ea=host.querySelector("#e_a");if(ea)QA.setVal(ea,r.amt);var ed=host.querySelector("#e_d");if(ed&&r.date)QA.setVal(ed,r.date);var ec=host.querySelector("#e_c");if(ec&&r.cat)QA.setVal(ec,r.cat)}
   else{var n=host.querySelector("#f_n");if(n)QA.setVal(n,r.name);var a=host.querySelector("#f_a");if(a)QA.setVal(a,r.amt);var c=host.querySelector("#f_c");if(c)QA.setVal(c,r.cat);var y=host.querySelector("#f_y");if(y)QA.setVal(y,r.cycle);var d=host.querySelector("#f_d");if(d&&r.due)QA.setVal(d,r.due);var rf=host.querySelector("#f_r");if(rf&&r.ref)QA.setVal(rf,r.ref)}
  }
 }
});
})();
</script>
</body></html>`;
s=s.replace('</body></html>',add);
fs.writeFileSync(F,s);
console.log('done',s.length);
