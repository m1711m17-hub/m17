import { h, icon, clear, toast } from '../lib/dom.js';
import { sb, state } from '../api.js';
import { headerBar } from './home.js';

// NEXORA MARKET — catalogue first. Real checkout is intentionally disabled until
// a verified payment provider and server-side fulfilment are configured.
const CATEGORIES = [
  ['frames','🖼️','إطارات'],
  ['badges','🏅','شارات'],
  ['live','🎁','هدايا البث'],
  ['effects','✨','تأثيرات'],
  ['vip','👑','VIP'],
];
const PRODUCTS = [
  {id:'frame-neon',category:'frames',name:'إطار نيون',desc:'إطار أزرق متوهج للصورة الشخصية',price:120,icon:'💠',tag:'الأكثر طلباً'},
  {id:'frame-royal',category:'frames',name:'إطار ملكي',desc:'لمسة ذهبية أنيقة حول صورتك',price:180,icon:'👑'},
  {id:'badge-star',category:'badges',name:'شارة النجم',desc:'شارة مميزة بجانب اسمك',price:250,icon:'🌟',tag:'حصري'},
  {id:'badge-verified',category:'badges',name:'شارة الداعم',desc:'تميّز ملفك بشارة داعم NEXORA',price:300,icon:'💎'},
  {id:'gift-rose',category:'live',name:'وردة مضيئة',desc:'هدية متحركة للبث المباشر',price:30,icon:'🌹'},
  {id:'gift-crown',category:'live',name:'تاج فاخر',desc:'هدية ملكية تلفت الانتباه في البث',price:500,icon:'👑',tag:'مميز'},
  {id:'effect-entry',category:'effects',name:'دخول خاطف',desc:'تأثير دخول لافت عند الانضمام للبث',price:400,icon:'⚡'},
  {id:'effect-spark',category:'effects',name:'وهج النجوم',desc:'تأثير بصري حول اسمك',price:220,icon:'✨'},
  {id:'vip-month',category:'vip',name:'NEXORA VIP',desc:'عضوية شهرية بمزايا حصرية — التفعيل لاحقاً',price:990,icon:'👑',tag:'عضوية'},
];
const money = n => Number(n).toLocaleString('en-US');

export async function storePage(root) {
  let category = 'all';
  let selected = null;
  const page = h('div',{class:'page store-page'});
  const grid = h('div',{class:'store-market-grid'});
  const filters = h('div',{class:'chips scroll store-market-filters'});
  const detail = h('div',{class:'store-market-detail'});
  const notice = h('div',{class:'store-market-notice'});
  const search = h('input',{class:'input',placeholder:'ابحث عن إطار أو هدية أو شارة…',type:'search'});
  const tabs = [['all','الكل'],...CATEGORIES.map(([id,,label])=>[id,label])];

  function drawFilters(){
    clear(filters);
    tabs.forEach(([id,label])=>filters.append(h('button',{class:'chip'+(category===id?' on':''),onclick:()=>{category=id;drawFilters();drawProducts();}},label)));
  }
  function drawProducts(){
    const q=search.value.trim().toLowerCase();
    const list=PRODUCTS.filter(p=>(category==='all'||p.category===category)&&(!q||(p.name+' '+p.desc).toLowerCase().includes(q)));
    clear(grid);
    if(!list.length){grid.append(h('div',{class:'empty small'},'ما لقينا منتجات مطابقة.'));return;}
    list.forEach(p=>{
      const card=h('article',{class:'store-product'+(selected?.id===p.id?' selected':'')},
        h('div',{class:'store-product-art'},h('span',null,p.icon),p.tag?h('small',{class:'store-product-tag'},p.tag):null),
        h('div',{class:'store-product-info'},h('b',null,p.name),h('p',{class:'muted small'},p.desc),
          h('div',{class:'row between store-product-bottom'},h('strong',{class:'store-product-price'},'◆ '+money(p.price)),h('button',{class:'btn ghost sm',onclick:()=>showDetail(p)},'التفاصيل'))));
      grid.append(card);
    });
  }
  function showDetail(p){
    selected=p;clear(detail);
    detail.append(
      h('div',{class:'row between'},h('h3',{class:'sec'},'تفاصيل المنتج'),h('button',{class:'icon-btn','aria-label':'إغلاق',onclick:()=>{selected=null;clear(detail);drawProducts();}},icon('x',18))),
      h('div',{class:'store-detail-art'},p.icon),
      h('h3',{class:'store-detail-title'},p.name),
      h('p',{class:'muted'},p.desc),
      h('div',{class:'store-detail-price'},'◆ '+money(p.price)+' عملة'),
      h('div',{class:'store-demo-warning'},icon('info',17),h('span',null,'المتجر قيد التجهيز. لا يتم خصم عملات أو تحصيل أموال في هذه المرحلة.')),
      h('button',{class:'btn primary block lg',disabled:true},'الشراء سيتاح بعد تجهيز الدفع والمحفظة')
    );
    detail.scrollIntoView?.({behavior:'smooth',block:'nearest'});
    drawProducts();
  }

  page.append(
    headerBar('NEXORA MARKET',{back:true}),
    h('section',{class:'store-market-hero'},
      h('div',{class:'store-market-logo'},'N'),
      h('div',{class:'store-market-kicker'},'THE OFFICIAL STORE'),
      h('h2',null,'NEXORA MARKET'),
      h('p',{class:'muted'},'تميّز بإطلالتك، وخلّي حضورك يلمع.'),
      h('div',{class:'store-market-pills'},h('span',null,'💎 منتجات حصرية'),h('span',null,'🎁 هدايا LIVE'),h('span',null,'👑 عضويات'))
    ),
    h('div',{class:'store-market-search'},search),
    filters,grid,detail,
    h('section',{class:'store-market-orders'},h('h3',{class:'sec'},'مشترياتي'),h('p',{class:'muted small'},'سيظهر سجل مشترياتك هنا بعد تفعيل نظام الدفع والتسليم الآمن.')),
    notice
  );
  root.append(page);
  search.addEventListener('input',drawProducts);
  drawFilters();drawProducts();
  return ()=>{};
}
