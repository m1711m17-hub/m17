(()=>{
"use strict";
const endpoint="https://zjxpsjgqtfoianxafsue.supabase.co/functions/v1/nexora-admin-auth";
const publicKey="sb_publishable_gc1eKYFLfgbPBSeSYrBKQw_kJhsfywp";
const $=id=>document.getElementById(id);
const fmt=n=>Number(n||0).toLocaleString("ar");
const token=()=>sessionStorage.getItem("nexora_site_admin_token")||"";
async function api(data){
 const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json","apikey":publicKey},body:JSON.stringify({...data,token:token()})});
 const result=await response.json().catch(()=>({}));
 if(!response.ok||result.ok===false)throw new Error(result.error||"تعذر إكمال الطلب");
 return result;
}
const defs=[
 ["مرصد الحسابات","users","الحسابات","مصدر الملفات الشخصية","تسجيل الحسابات","توفر الاستعلام","ملخص الحسابات"],
 ["نبض المنشورات","content","المنشورات","عينات المحتوى","حالة القراءة","المحتوى المخفي","ملخص النشر"],
 ["رادار القصص","content","القصص","أحدث القصص","حالة انتهاء القصص","مصدر القصص","ملخص القصص"],
 ["رادار البلاغات","moderation","البلاغات","أحدث البلاغات","مصدر البلاغات","المراجعات","ملخص الإشراف"],
 ["مراقبة الحظر","blocks","سجلات الحظر","مصدر الحظر","مؤشر التغييرات","سلامة القراءة","ملخص الحظر"],
 ["مراقبة الرسائل","messages","سجلات الرسائل","مصدر الرسائل","مؤشر القراءة","حالة الاستعلام","ملخص الرسائل"],
 ["مراقبة البث المباشر","lives","جلسات البث","أحدث الجلسات","مصدر البث","مؤشر الجلسات","ملخص البث"],
 ["رادار الحضور","engagement","المتصلون","مصدر الحضور","حالة الاتصال","مؤشر النشاط","ملخص الحضور"],
 ["تحليلات الزيارات","engagement","زيارات الملفات","مصدر الزيارات","مؤشر التفاعل","حالة القراءة","ملخص الزيارات"],
 ["سجل الميزات","features","مفاتيح الميزات","المفعّل منها","المتوقف منها","مصدر الإعدادات","ملخص الميزات"],
 ["إعدادات الموقع","announcements","إعدادات المحتوى","آخر تحديث","مصدر الموقع","حالة القراءة","ملخص الإعدادات"],
 ["تدقيق الإدارة","activity","عمليات الإدارة","أحدث العمليات","مصدر السجل","مؤشر النشاط","ملخص التدقيق"],
 ["مراقبة الأمان","sentinel","الأحداث الأمنية","أحدث الأحداث","مصدر الأمان","مؤشر الحماية","ملخص الأمان"],
 ["مكتب أخطاء الواجهة","core","أخطاء الواجهة","آخر الأخطاء","مصدر الأخطاء","مؤشر الواجهة","ملخص الأخطاء"],
 ["مراقب صحة النظام","dataGuard","عدد الفحوص","آخر فحص","اتصال قاعدة البيانات","سجل الفحوص","ملخص الصحة"],
 ["مراجعة البلاغات","reportReviews","عدد المراجعات","نتائج المراجعة","متوسط الثقة","مصدر المراجعات","ملخص المراجعة"],
 ["مركز الإشعارات","notifications","الإشعارات","أحدث الإشعارات","مصدر الإشعارات","مؤشر النظام","ملخص الإشعارات"],
 ["مكتب الدعم","support","طلبات الدعم","أحدث الطلبات","مصدر الدعم","مؤشر الطلبات","ملخص الدعم"],
 ["شبكة صحة الخدمات","serviceHealth","فحص الحسابات والمنشورات","فحص الرسائل والبث","فحص البلاغات","فحص السجلات الإدارية","ملخص الخدمات"],
 ["النسخ الاحتياطي","recovery","تصدير بيانات الإدارة","تنزيل ملف JSON","بصمة SHA-256","فحص سلامة النسخة","حدود النسخة"]
];
function dataFor(o,key){
 const x=o[key]||{};
 const value={
 users:fmt(x.count)+" حساب",
 content:fmt(x.count)+" منشور · "+fmt(x.stories)+" قصة",
 moderation:fmt(x.count)+" بلاغ",
 blocks:fmt(x.count)+" سجل",
 messages:fmt(x.count)+" سجل",
 lives:fmt(x.count)+" بث",
 engagement:fmt(x.online)+" متصل · "+fmt(x.visits)+" زيارة",
 features:fmt(x.count)+" مفتاح",
 announcements:fmt(x.count)+" إعداد",
 activity:fmt(x.count)+" عملية",
 sentinel:fmt(x.count)+" حدث",
 core:fmt(x.errors)+" خطأ",
 dataGuard:fmt(x.tablesChecked)+" فحص",
 reportReviews:fmt(x.count)+" مراجعة",
 notifications:fmt(x.count)+" إشعار",
 support:fmt(x.count)+" طلب",
 serviceHealth:(x.passed||0)+" / "+(x.count||0)+" خدمة سليمة",
 recovery:x.configured?"تصدير وفحص النسخة متاح":"غير متاح"
 }[key]||"غير متاح";
 const ok=key==="recovery"?!!x.configured:!!x.ok;
 return {value,ok};
}
function renderTwenty(o){
 const grid=$("nexoraTwentySystemsGrid");if(!grid)return;
 const mapped={...o,serviceHealth:{count:(o.serviceHealth||[]).length,passed:(o.serviceHealth||[]).filter(x=>x.ok).length,ok:(o.serviceHealth||[]).length>0&&(o.serviceHealth||[]).every(x=>x.ok)}};
 grid.replaceChildren();
 defs.forEach((d,i)=>{
  const m=dataFor(mapped,d[1]),card=document.createElement("article");card.className="panel glass";card.style.cssText="display:grid;gap:10px;padding:14px";
  const head=document.createElement("div");head.className="panel-head";
  const title=document.createElement("h3");title.textContent=String(i+1).padStart(2,"0")+" · "+d[0];
  const badge=document.createElement("span");badge.className="pill"+(m.ok?"":" off");badge.textContent=m.ok?"متصل / متاح":"يحتاج مراجعة";head.append(title,badge);
  const value=document.createElement("strong");value.textContent=m.value;value.style.fontSize="16px";
  const items=document.createElement("div");items.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:7px";
  d.slice(2).forEach((label,j)=>{const item=document.createElement("div");item.className="stat";item.style.padding="9px";const t=document.createElement("small");t.className="muted";t.textContent=String(j+1).padStart(2,"0")+" · "+label;item.append(t);items.append(item)});
  card.append(head,value,items);grid.append(card);
 });
 const q=($("nexoraSystemsSearch")?.value||"").trim().toLowerCase();
 Array.from(grid.children).forEach((card,i)=>{card.hidden=!!q&&!defs[i].join(" ").toLowerCase().includes(q)});
 if($("nexoraSystemsCount"))$("nexoraSystemsCount").textContent="20 منظومة";
}
async function loadTwenty(){
 const button=$("refreshTwentySystems"),count=$("nexoraSystemsCount");
 if(button){button.disabled=true;button.textContent="جارٍ الفحص…";}
 try{const d=await api({action:"operations_overview"});renderTwenty(d.overview||{});if(count)count.textContent="20 منظومة · تم التحديث "+new Date().toLocaleTimeString("ar");}
 catch(e){if(count)count.textContent=e.message||"تعذر تحميل المنظومات";}
 finally{if(button){button.disabled=false;button.textContent="تحديث المنظومات العشرين";}}
}
$("refreshTwentySystems")?.addEventListener("click",loadTwenty);
$("nexoraSystemsSearch")?.addEventListener("input",()=>{const q=$("nexoraSystemsSearch").value.trim().toLowerCase();const grid=$("nexoraTwentySystemsGrid");if(!grid)return;Array.from(grid.children).forEach((card,i)=>card.hidden=!!q&&!defs[i].join(" ").toLowerCase().includes(q));});
async function createBackup(){
 const b=$("createBackupButton"),status=$("backupStatus"),state=$("backupState"),details=$("backupDetails");if(!b||b.disabled)return;
 b.disabled=true;b.textContent="جارٍ إنشاء النسخة…";state.textContent="قيد الإنشاء";status.textContent="قراءة جداول لوحة الإدارة وتكوين بصمة التحقق…";
 try{
  const d=await api({action:"create_backup"}),backup=d.backup;
  if(!backup||backup.format!=="NEXORA_CONTROL_BACKUP"||!backup.payload)throw new Error("استجابة النسخ الاحتياطي غير مكتملة.");
  const blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download="NEXORA-control-backup-"+new Date(backup.payload.createdAt).toISOString().replace(/[:.]/g,"-")+".json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  const names=Object.keys(backup.payload.tables||{});state.textContent=backup.payload.partial?"نسخة جزئية":"تم الإنشاء";status.textContent="تم إنشاء الملف: "+names.length+" جدول · "+fmt(backup.payload.totalRows)+" سجل.";
  details.textContent="SHA-256: "+backup.checksum+" · "+(backup.payload.partial?"بعض الجداول تجاوزت حد 2000 سجل.":"كل الجداول المدرجة صدّرت ضمن الحدود المحددة.")+" احتفظ بالملف في مكان آمن.";
 }catch(e){state.textContent="فشل";status.textContent=e.message||"تعذر إنشاء النسخة.";}
 finally{b.disabled=false;b.textContent="إنشاء وتنزيل نسخة احتياطية";}
}
$("createBackupButton")?.addEventListener("click",createBackup);
$("backupValidateFile")?.addEventListener("change",async ev=>{
 const file=ev.target.files?.[0];if(!file)return;const status=$("backupStatus"),state=$("backupState"),details=$("backupDetails");state.textContent="جارٍ الفحص";status.textContent="فحص الملف والبصمة…";
 try{
  if(file.size>15*1024*1024)throw new Error("حجم الملف أكبر من 15 ميغابايت.");
  const backup=JSON.parse(await file.text());
  if(backup.format!=="NEXORA_CONTROL_BACKUP"||backup.version!==1||backup.payload?.schemaVersion!==1||backup.payload?.projectRef!=="zjxpsjgqtfoianxafsue"||!backup.payload?.tables)throw new Error("الملف ليس نسخة NEXORA متوافقة.");
  const bytes=new TextEncoder().encode(JSON.stringify(backup.payload)),digest=await crypto.subtle.digest("SHA-256",bytes),sum=Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");
  if(sum!==backup.checksum)throw new Error("فشل التحقق: بصمة الملف لا تطابق محتواه.");
  const names=Object.keys(backup.payload.tables),rows=names.reduce((n,k)=>n+Number(backup.payload.tables[k]?.exported||0),0);
  state.textContent="النسخة سليمة";status.textContent="نجح الفحص: "+names.length+" جدول · "+fmt(rows)+" سجل · "+new Date(backup.payload.createdAt).toLocaleString("ar");
  details.textContent="البصمة صحيحة. هذا فحص سلامة فقط؛ لا يكتب بيانات إلى قاعدة الإنتاج ولا ينفذ استعادة تلقائية.";
 }catch(e){state.textContent="غير صالح";status.textContent=e.message||"تعذر فحص الملف.";}
 finally{ev.target.value="";}
});
async function liveTest(){
 const b=$("nexoraLiveTestButton"),status=$("backupStatus"),results=$("nexoraLiveResults");if(!b||b.disabled)return;b.disabled=true;b.textContent="جارٍ الاختبار…";status.textContent="اختبار API الفعلي وقاعدة البيانات والخدمات…";results.replaceChildren();
 const add=(name,ok,detail)=>{const c=document.createElement("article");c.className="stat";const l=document.createElement("label");l.textContent=name;const v=document.createElement("strong");v.textContent=ok?"سليم":"فشل";v.style.color=ok?"#15966f":"#c34461";const d=document.createElement("small");d.textContent=detail;c.append(l,v,d);results.append(c);};
 let apiOk=false,dbOk=false,apiMs=0,dbMs=0,apiDetail="",dbDetail="",overview=null;
 try{const t=performance.now(),probe=await api({action:"health_probe"});apiMs=Math.round(performance.now()-t);apiOk=probe.ok===true;dbOk=apiOk;dbMs=Number(probe.db_ms)||0;apiDetail="طلب POST موثق إلى Edge Function · "+apiMs+" ms";dbDetail=(probe.db_detail||"قراءة جدول profiles")+" · "+dbMs+" ms";}catch(e){apiDetail=e.message||"تعذر الوصول إلى API";dbDetail="لم يكتمل فحص قاعدة البيانات.";}
 add("API الفعلي",apiOk,apiDetail);add("قاعدة البيانات",dbOk,dbDetail);
 let serviceOk=false,serviceDetail="يتطلب صلاحية المالك الأساسي.";
 if(apiOk&&sessionStorage.getItem("nexora_admin_role")==="owner"){
  try{const t=performance.now(),d=await api({action:"operations_overview"});overview=d.overview||{};const health=overview.serviceHealth||[],passed=health.filter(x=>x.ok).length;serviceOk=health.length>0&&passed===health.length;serviceDetail=passed+" من "+health.length+" خدمة نجحت في اختبار القراءة · "+Math.round(performance.now()-t)+" ms";add("الخدمات المرتبطة",serviceOk,serviceDetail);renderTwenty(overview);}
  catch(e){serviceDetail=e.message||"فشل فحص الخدمات";add("الخدمات المرتبطة",false,serviceDetail);}
 }else add("الخدمات المرتبطة",false,serviceDetail);
 try{await api({action:"save_system_check",api_ok:apiOk,db_ok:dbOk,api_ms:apiMs,db_ms:dbMs,api_detail:apiDetail,db_detail:dbDetail+" · "+serviceDetail});status.textContent="اكتمل الاختبار المباشر وتم حفظ نتيجته."; }catch(e){status.textContent="انتهى الاختبار؛ تعذر حفظ سجل النتيجة: "+(e.message||"خطأ");}
 b.disabled=false;b.textContent="اختبار التشغيل المباشر";
}
$("nexoraLiveTestButton")?.addEventListener("click",liveTest);
const view=$("advancedSystemsView");
if(view&&"MutationObserver" in window){const observer=new MutationObserver(()=>{if(view.classList.contains("active")&&token())loadTwenty();});observer.observe(view,{attributes:true,attributeFilter:["class"]});}
if(view?.classList.contains("active")&&token())loadTwenty();
})();