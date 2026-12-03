import { h, icon, clear, toast } from '../lib/dom.js';
import { sb, state } from '../api.js';
import { headerBar } from './home.js';

const SERVICES = [['likes','♥','لايكات','طلب ترويج لزيادة الإعجابات'],['followers','♟','متابعين','طلب حملة لزيادة المتابعين'],['views','▶','مشاهدات','طلب ترويج لزيادة المشاهدات']];
const STATUS = {pending:'بانتظار مراجعة الدفع',approved:'تم تأكيد الدفع',rejected:'مرفوض',completed:'مكتمل'};
const DEFAULT_CONFIG = {prices_per_1000:{likes:0,followers:0,views:0},qr_url:'',currency:'SYP',enabled:true};

export async function storePage(root) {
  const owner = state.me?.role === 'OWNER';
  let service = 'likes', config = {...DEFAULT_CONFIG};
  const page = h('div', { class:'page store-page' });
  const serviceGrid = h('div', { class:'store-services' });
  const form = h('div', { class:'card-list store-card' });
  const ordersBox = h('div', { class:'card-list store-card' });
  const adminBox = h('div', { class:'card-list store-card' });
  const username = h('input', { class:'input', value:state.me?.username || '', disabled:true, dir:'ltr' });
  const postUrl = h('input', { class:'input', placeholder:'رابط المنشور', dir:'ltr' });
  const quantity = h('input', { class:'input', type:'number', min:1, max:1000000, placeholder:'مثال: 1000' });
  const reference = h('input', { class:'input', placeholder:'رقم عملية شام كاش', dir:'ltr' });
  const proof = h('input', { class:'input', type:'file', accept:'image/jpeg,image/png,image/webp' });
  const msg = h('p', { class:'form-err' });
  const estimate = h('p',{class:'muted small'},'السعر يظهر بعد تحديد الكمية.');
  const submit = h('button', { class:'btn primary block lg', type:'button' }, 'إرسال طلب الترويج');
  const orderList = h('div',{class:'store-orders'});
  const adminList = h('div',{class:'store-orders'});
  const ownerSettings = h('div',{class:'card-list store-card'});
  const priceInputs = {};
  const qrInput = h('input',{class:'input',placeholder:'رابط صورة باركود شام كاش (اختياري)',dir:'ltr'});
  const enabledInput = h('input',{type:'checkbox',checked:true});
  const saveConfig = h('button',{class:'btn primary block',type:'button'},'حفظ إعدادات المتجر');
  const settingsMsg = h('p',{class:'muted small'});

  const priceFor = (key,qty) => Math.ceil(qty/1000) * Number(config.prices_per_1000?.[key] || 0);
  const paintEstimate = () => {
    const qty=Number(quantity.value), price=Number(config.prices_per_1000?.[service]||0);
    estimate.textContent = qty>0 && price>0 ? 'المبلغ المطلوب: '+priceFor(service,qty).toLocaleString('en-US')+' '+(config.currency||'SYP')+' (لكل 1000 وحدة أو جزء منها)' : 'حدد الكمية، وسيظهر السعر بعد ضبط أسعار الخدمة من المالك.';
    submit.disabled = !config.enabled || price<=0;
  };
  const paintServices = () => {
    clear(serviceGrid);
    SERVICES.forEach(([key,ic,title,desc]) => serviceGrid.append(h('button',{class:'store-service'+(service===key?' on':''),onclick:()=>{service=key;paintServices();paintEstimate();postUrl.parentElement.style.display=key==='followers'?'none':'';}},h('span',{class:'store-service-ic'},ic),h('b',null,title),h('small',null,desc))));
    postUrl.parentElement.style.display=service==='followers'?'none':'';
  };
  quantity.addEventListener?.('input',paintEstimate);
  form.append(h('h3',{class:'sec'},'طلب ترويج جديد'),
    h('label',{class:'lbl'},'حسابك في التطبيق'),username,
    h('label',{class:'lbl'},'رابط المنشور (للايكات والمشاهدات)'),postUrl,
    h('label',{class:'lbl'},'الكمية المطلوبة'),quantity,estimate,
    h('div',{class:'store-pay-placeholder'},h('b',null,'الدفع عبر شام كاش'),
      h('p',{class:'muted small'},'تحقق من المبلغ والباركود قبل التحويل.')),
    h('label',{class:'lbl'},'رقم عملية التحويل'),reference,
    h('label',{class:'lbl'},'صورة إيصال التحويل'),proof,
    h('p',{class:'muted small'},'لا ترسل كلمة مرورك أبداً. يتم تأكيد الدفع يدوياً، ويُحدّث تقدم الطلب بعد ترتيب خدمة الترويج.'),
    msg,submit);
  ordersBox.append(h('h3',{class:'sec'},'طلباتي'),orderList);
  adminBox.append(h('h3',{class:'sec'},'إدارة طلبات المتجر'),h('p',{class:'muted small'},'قبول الدفع لا يعني أن الترويج نُفّذ؛ غيّر الحالة إلى مكتمل بعد التسليم الفعلي فقط.'),adminList);
  if(owner){
    for(const [key,,title] of SERVICES){
      const input=h('input',{class:'input',type:'number',min:0,step:'any',placeholder:'السعر لكل 1000'});
      priceInputs[key]=input;
      ownerSettings.append(h('label',{class:'lbl'},title+' — السعر لكل 1000'),input);
    }
    ownerSettings.prepend(h('h3',{class:'sec'},'إعدادات المالك'));
    ownerSettings.append(h('label',{class:'lbl'},'رابط صورة باركود شام كاش'),qrInput,
      h('label',{class:'lbl'},'المتجر مفعّل'),enabledInput,
      h('p',{class:'muted small'},'ضع رابط صورة الباركود بعد رفعها إلى مكان آمن. الأسعار التي تكتبها هنا تظهر للزبائن.'),
      settingsMsg,saveConfig);
  }
  page.append(headerBar('متجر NEXCHAT',{back:true}),
    h('section',{class:'store-hero'},h('div',{class:'store-mark'},'N'),h('h2',null,'NEXCHAT STORE'),h('p',{class:'muted'},'طلبات الترويج والدفع عبر شام كاش'),h('span',{class:'store-owner-tag'},'متجر التطبيق الرسمي')),
    owner?ownerSettings:null,h('h3',{class:'sec'},'اختر الخدمة'),serviceGrid,form,ordersBox,owner?adminBox:null);
  root.append(page);

  async function loadConfig(){
    const row=await sb.from('app_settings').select('value').eq('key','store_config').one();
    config={...DEFAULT_CONFIG,...(row?.value||{}),prices_per_1000:{...DEFAULT_CONFIG.prices_per_1000,...(row?.value?.prices_per_1000||{})}};
    if(owner){
      for(const key of Object.keys(priceInputs)) priceInputs[key].value=config.prices_per_1000[key]||'';
      qrInput.value=config.qr_url||'';enabledInput.checked=config.enabled!==false;
    }
    const pay= form.querySelector('.store-pay-placeholder');
    if(pay){
      clear(pay);
      pay.append(h('b',null,'الدفع عبر شام كاش'));
      if(config.qr_url) pay.append(h('img',{src:config.qr_url,alt:'باركود شام كاش',class:'store-qr'}));
      else pay.append(h('p',{class:'muted small'},'باركود الدفع سيظهر هنا بعد إضافته من المالك.'));
      pay.append(h('p',{class:'muted small'},'حوّل المبلغ الظاهر فقط بعد التأكد من الباركود.'));
    }
    paintEstimate();
  }
  saveConfig.onclick=async()=>{
    settingsMsg.textContent='';
    const prices={};
    for(const key of Object.keys(priceInputs)){const n=Number(priceInputs[key].value);if(!Number.isFinite(n)||n<0){settingsMsg.textContent='تأكد من إدخال أسعار صحيحة.';return;}prices[key]=n;}
    saveConfig.disabled=true;
    try{
      config={...config,prices_per_1000:prices,qr_url:qrInput.value.trim(),enabled:enabledInput.checked,currency:'SYP'};
      await sb.from('app_settings').upsert({key:'store_config',value:config},'key');
      toast('تم حفظ إعدادات المتجر','ok');settingsMsg.textContent='تم الحفظ. الأسعار الجديدة ظاهرة للزبائن.';await loadConfig();
    }catch(e){settingsMsg.textContent=e.message||'تعذر حفظ الإعدادات.';}finally{saveConfig.disabled=false;}
  };
  submit.onclick=async()=>{
    const qty=Number(quantity.value), link=postUrl.value.trim(), file=proof.files?.[0];
    msg.textContent='';
    if(!config.enabled){msg.textContent='المتجر متوقف مؤقتاً.';return;}
    if(!Number.isInteger(qty)||qty<1||qty>1000000){msg.textContent='أدخل كمية صحيحة.';return;}
    if(Number(config.prices_per_1000?.[service]||0)<=0){msg.textContent='هذه الخدمة غير متاحة حالياً؛ راجع المالك.';return;}
    if(service!=='followers'&&!link){msg.textContent='أدخل رابط المنشور.';return;}
    if(service!=='followers'){try{const u=new URL(link);if(!['https:','http:'].includes(u.protocol))throw 0;}catch{msg.textContent='رابط المنشور غير صحيح.';return;}}
    if(file&&(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024)){msg.textContent='صورة الإيصال يجب أن تكون JPG أو PNG أو WEBP وأقل من 5 ميغابايت.';return;}
    if(!config.qr_url){msg.textContent='لم يضف المالك باركود شام كاش بعد؛ لا تحوّل أي مبلغ.';return;}
    submit.disabled=true;submit.textContent='جارٍ إرسال الطلب…';
    try{
      let path=null;
      if(file){path=state.me.id+'/'+crypto.randomUUID()+'.'+(file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg');await sb.storage.upload('store-proofs',path,file);}
      await sb.from('store_orders').insert({user_id:state.me.id,service,target_username:state.me.username,post_url:service==='followers'?null:link,quantity:qty,payment_reference:reference.value.trim()||null,proof_path:path});
      toast('تم إرسال الطلب للمراجعة','ok');quantity.value='';postUrl.value='';reference.value='';proof.value='';paintEstimate();await loadMine();if(owner)await loadAdmin();
    }catch(e){msg.textContent=e.message||'تعذّر إرسال الطلب.';}finally{submit.disabled=false;submit.textContent='إرسال طلب الترويج';paintEstimate();}
  };

  async function loadMine(){
    try{const rows=await sb.from('store_orders').select('id,service,quantity,status,created_at,amount,currency,payment_reference').eq('user_id',state.me.id).order('created_at',{ascending:false}).limit(30);clear(orderList);if(!rows.length){orderList.append(h('p',{class:'muted small'},'لا توجد طلبات حتى الآن.'));return;}rows.forEach(o=>orderList.append(h('article',{class:'store-order'},h('div',{class:'row between'},h('b',null,(SERVICES.find(s=>s[0]===o.service)||[])[2]||o.service),h('span',{class:'store-status '+o.status},STATUS[o.status]||o.status)),h('p',{class:'muted small'},'الكمية: '+o.quantity.toLocaleString('en-US')+(o.amount?' · '+Number(o.amount).toLocaleString('en-US')+' '+o.currency:'')),h('p',{class:'muted small'},new Date(o.created_at).toLocaleString('ar')))));}catch(e){clear(orderList).append(h('p',{class:'muted small'},e.message));}
  }
  async function signedProof(path){
    const r=await fetch(sb.url+'/storage/v1/object/sign/store-proofs/'+path,{method:'POST',headers:{apikey:(await import('../config.js')).SUPABASE_KEY,Authorization:'Bearer '+sb.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({expiresIn:300})});
    if(!r.ok)throw new Error('تعذر فتح الإيصال');const d=await r.json();return sb.url+'/storage/v1'+d.signedURL;
  }
  async function loadAdmin(){
    try{
      const rows=await sb.from('store_orders').select('id,user_id,service,target_username,post_url,quantity,amount,currency,payment_reference,proof_path,status,created_at').order('created_at',{ascending:false}).limit(60);clear(adminList);
      if(!rows.length){adminList.append(h('p',{class:'muted small'},'لا توجد طلبات.'));return;}
      for(const o of rows){
        const card=h('article',{class:'store-order'},h('div',{class:'row between'},h('b',null,(SERVICES.find(s=>s[0]===o.service)||[])[2]+' · '+o.quantity),h('span',{class:'store-status '+o.status},STATUS[o.status]||o.status)),h('p',{class:'muted small'},'الحساب: @'+o.target_username),h('p',{class:'muted small'},'المبلغ: '+(o.amount??'—')+' '+o.currency),h('p',{class:'muted small'},new Date(o.created_at).toLocaleString('ar')));
        if(o.payment_reference)card.append(h('p',{class:'muted small'},'رقم العملية: '+o.payment_reference));
        if(o.post_url)card.append(h('a',{class:'store-proof-link',href:o.post_url,target:'_blank',rel:'noopener'},'فتح المنشور'));
        if(o.proof_path){const proofLink=h('button',{class:'btn ghost sm',onclick:async()=>{proofLink.disabled=true;try{const u=await signedProof(o.proof_path);window.open(u,'_blank','noopener');}catch(e){toast(e.message,'err');}finally{proofLink.disabled=false;} }},'عرض إيصال الدفع');card.append(proofLink);}
        const actions=h('div',{class:'store-actions'});
        if(o.status==='pending')actions.append(h('button',{class:'btn primary sm',onclick:()=>review(o.id,'approved')},'تأكيد الدفع'),h('button',{class:'btn danger sm',onclick:()=>review(o.id,'rejected')},'رفض الطلب'));
        if(o.status==='approved')actions.append(h('button',{class:'btn primary sm',onclick:()=>review(o.id,'completed')},'تأكيد اكتمال الترويج'));
        if(actions.childNodes.length)card.append(actions);
        adminList.append(card);
      }
    }catch(e){clear(adminList).append(h('p',{class:'muted small'},e.message));}
  }
  async function review(id,status){
    try{await sb.from('store_orders').update({status,reviewed_at:new Date().toISOString()}).eq('id',id);toast(status==='approved'?'تم تأكيد الدفع':status==='completed'?'تم تسجيل اكتمال الطلب':'تم رفض الطلب','ok');await loadAdmin();await loadMine();}catch(e){toast(e.message,'err');}
  }
  try{await loadConfig();}catch(e){msg.textContent='تعذر تحميل إعدادات المتجر: '+(e.message||'');}
  paintServices();await loadMine();if(owner)await loadAdmin();
  return ()=>{};
}
