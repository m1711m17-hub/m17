import { h, icon, avatar, clear, toast, badge, verifiedBadge } from '../lib/dom.js';
import { sb, state, PROFILE_MINI, POST_SELECT, enrichPosts } from '../api.js';

export function peopleSearchPage(root) {
  document.body.classList.add('people-search-on');
  const back = h('button', { class:'ps-back', type:'button', 'aria-label':'رجوع', onclick:()=>history.length>1?history.back():(location.hash='#/explore') }, icon('arrow-right',22));
  const input = h('input', { class:'ps-input', type:'search', placeholder:'ابحث عن الأشخاص بالاسم أو اسم المستخدم...', autocomplete:'off' });
  const people = h('div',{class:'ps-people-grid'});
  const videos = h('div',{class:'ps-video-grid'});
  const status = h('div',{class:'ps-status'},'اكتب اسم شخص للبحث');
  const box = h('section',{class:'people-search-page'},
    h('header',{class:'ps-header'},back,h('h2',null,'البحث عن الأشخاص')),
    h('label',{class:'ps-searchbox'},icon('search',21),input),
    h('div',{class:'ps-section-head'},h('b',null,'الأشخاص'),h('span',{class:'ps-muted'},'حتى 6 نتائج')),
    people,status,
    h('div',{class:'ps-section-head ps-video-title'},h('b',null,'فيديوهات عشوائية'),h('span',{class:'ps-muted'},'من منشورات المجتمع')),
    videos);
  root.append(box);
  let timer=0, stopped=false, generation=0;
  async function search(term) {
    const run=++generation;
    clear(people); clear(status); status.textContent=term?'جارٍ البحث...':'اكتب اسم شخص للبحث';
    if (!term) return;
    try {
      const safe=term.replace(/[,%()]/g,' ').trim();
      const rows=await sb.from('profiles').select(PROFILE_MINI).or('display_name.ilike.*'+safe+'*,username.ilike.*'+safe+'*').limit(6);
      if(stopped||run!==generation)return;
      clear(status);
      if(!rows?.length){status.textContent='لم نعثر على أشخاص بهذا الاسم';return;}
      rows.forEach(p=>{
        const link=h('a',{class:'ps-person',href:'#/u/'+p.username},avatar(p,58),
          h('b',null,p.display_name||p.username,badge(p.role),verifiedBadge(p.is_verified)),
          h('small',null,'@'+p.username));
        people.append(link);
      });
    } catch(e){if(run===generation){clear(status);status.textContent='تعذّر البحث: '+e.message;}}
  }
  input.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>search(input.value.trim()),260);});
  async function randomVideos(){
    try{
      const rows=await enrichPosts(await sb.from('posts').select(POST_SELECT).eq('media_type','video').order('created_at',{ascending:false}).limit(12));
      if(stopped)return;
      clear(videos);
      rows.sort(()=>Math.random()-.5).slice(0,8).forEach(p=>{
        const preview=h('video',{class:'ps-video-preview',src:p.media_url,muted:true,autoplay:true,loop:true,playsinline:true,preload:'auto'});
        const fallback=h('div',{class:'ps-video-fallback'},icon('video',30));
        fallback.hidden=true;
        const card=h('a',{class:'ps-video-card',href:'#/post/'+p.id},preview,fallback,
          h('span',null,p.author?.display_name||p.author?.username||'M17'));
        preview.addEventListener('error',()=>{preview.hidden=true;fallback.hidden=false;});
        preview.play().catch(()=>{});
        videos.append(card);
      });
      if(!rows.length)videos.append(h('div',{class:'ps-muted'},'لا توجد فيديوهات حالياً'));
    }catch(e){videos.append(h('div',{class:'ps-muted'},'تعذّر تحميل الفيديوهات'));}
  }
  randomVideos();
  return ()=>{stopped=true;clearTimeout(timer);document.body.classList.remove('people-search-on');box.remove();};
}
