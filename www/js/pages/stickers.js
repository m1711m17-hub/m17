import { h, icon, clear, toast, actionSheet } from '../lib/dom.js';
import { sb, state } from '../api.js';
import { SUPABASE_URL } from '../config.js';
import { openStickerMaker } from './sticker-maker.js';

let cache = null;
export async function loadStickers(force = false) {
  if (cache && !force) return cache;
  const [packs, stickers, favs, customs] = await Promise.all([
    sb.from('sticker_packs').select('*').eq('is_active', true).order('sort'),
    sb.from('stickers').select('*').order('sort').limit(3000),
    sb.from('sticker_favorites').select('sticker_id').eq('user_id', state.me.id),
    sb.from('saved_stickers').select('*').eq('user_id', state.me.id).order('created_at', { ascending: false }).limit(300).catch(() => []),
  ]);
  cache = { packs, stickers, favs: new Set(favs.map((f) => f.sticker_id)), customs };
  return cache;
}
export const dropStickerCache = () => { cache = null; };

// ---------- custom (created / saved) stickers ----------
const BASE = SUPABASE_URL + '/storage/v1/object/public/stickers/';
// A chat message stores a custom sticker as "u:<public url>". Only our own storage bucket is trusted.
export const customStickerUrl = (s) => (typeof s === 'string' && s.startsWith('u:') && s.slice(2).startsWith(BASE) && s.length < 700 ? s.slice(2) : null);
const isAnimated = (u) => /\.(gif|webp)($|\?)/i.test(u);

export async function saveCustomSticker(blob, animated) {
  const supported = ['image/gif', 'image/webp', 'image/png'];
  const mime = animated && supported.includes(blob?.type) ? blob.type : animated ? 'image/gif' : 'image/png';
  const ext = mime === 'image/webp' ? 'webp' : mime === 'image/gif' ? 'gif' : 'png';
  const path = `${state.me.id}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const url = await sb.storage.upload('stickers', path, new File([blob], 'sticker.' + ext, { type: mime }));
  await addCustom(url, animated, true);
  return url;
}
async function addCustom(url, animated, mine) {
  const d = await loadStickers();
  if (d.customs.some((c) => c.url === url)) return;
  const row = await sb.from('saved_stickers').insert({ user_id: state.me.id, url, animated: !!animated, made_by_me: !!mine }).select('*').one();
  d.customs.unshift(row || { url, animated, made_by_me: mine });
}
async function removeCustom(url) {
  const d = await loadStickers();
  await sb.from('saved_stickers').delete().eq('user_id', state.me.id).eq('url', url);
  d.customs = d.customs.filter((c) => c.url !== url);
}
export const stickerImg = (url, cls = '') => h('img', { class: 'sticker-img ' + cls, src: url, alt: 'ملصق', loading: 'lazy', draggable: false });

// Sticker bubble content inside a chat: tap to add it to (or remove it from) your favourites.
export function customStickerBubble(url) {
  return h('button', { class: 'sticker-img-msg', type: 'button', 'aria-label': 'ملصق', onclick: async () => {
    let saved = false;
    try { saved = (await loadStickers()).customs.some((c) => c.url === url); } catch {}
    actionSheet('ملصق', [saved
      ? { label: 'إزالة من المفضلة', icon: 'heartoff', run: async () => { try { await removeCustom(url); toast('تمت الإزالة من المفضلة', 'ok'); } catch (e) { toast(e.message, 'err'); } } }
      : { label: 'إضافة إلى المفضلة', icon: 'star', run: async () => { try { await addCustom(url, isAnimated(url), false); toast('تمت الإضافة إلى المفضلة', 'ok'); } catch (e) { toast(e.message, 'err'); } } }]);
  } }, stickerImg(url));
}


// Neon sticker / emoji / GIF picker. Keeps the existing message payload contract.
const PICKER_EMOJI = [
  ['الكل','😀 😃 😄 😁 😆 😅 😂 🤣 🥲 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😝 😜 🤪 🤨 🧐 🤓 😎 🥸 🤩 🥳'],
  ['الوجوه','😏 😒 😞 😔 😟 😕 🙁 ☹️ 😣 😖 😫 😩 🥺 😢 😭 😤 😠 😡 🤬 🤯 😳 🥵 🥶 😱 😨 😰 😥 🤗 🤔 🫣 🤭 🫢 🤫 🫠'],
  ['الأيدي','👋 🤚 🖐️ ✋ 🖖 👌 🤌 🤏 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 💪 🫶'],
  ['القلوب','❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟'],
  ['الطبيعة','🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐧 🐦 🦋 🌸 🌹 🌻 🌈 ⭐ ✨ 🔥 🌙 ☀️'],
  ['الطعام','🍎 🍓 🍒 🍉 🍇 🍑 🥑 🍕 🍔 🍟 🌮 🍿 🍩 🍪 🎂 🍫 ☕ 🧋'],
  ['الرموز','🎉 🎊 🎁 🏆 ⚽ 🎮 🚀 💯 ✅ ❌ 💎 👑 💬 📌']
];
const RECENT_KEY = () => 'nexora_sticker_recent_' + (state.me?.id || 'guest');
const EMOJI_FAV_KEY = () => 'nexora_emoji_favorites_' + (state.me?.id || 'guest');
const readEmojiFavorites = () => { try { return JSON.parse(localStorage.getItem(EMOJI_FAV_KEY()) || '[]').filter(x => typeof x === 'string').slice(0, 300); } catch { return []; } };
const writeEmojiFavorites = (v) => { try { localStorage.setItem(EMOJI_FAV_KEY(), JSON.stringify(v.slice(0, 300))); } catch {} };
const readRecent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY()) || '[]').slice(0, 36); } catch { return []; } };
const writeRecent = (v) => { try { localStorage.setItem(RECENT_KEY(), JSON.stringify(v.slice(0, 36))); } catch {} };

export function stickerPanel({ onPick }) {
  const tabs = h('div', { class: 'sp-main-tabs', role: 'tablist', 'aria-label': 'أنواع الملصقات' });
  const search = h('input', { class: 'sp-search-input', type: 'search', placeholder: 'ابحث عن ملصق أو إيموجي...', 'aria-label': 'بحث عن ملصق أو إيموجي', dir: 'rtl' });
  const searchWrap = h('div', { class: 'sp-search' }, icon('search', 18), search);
  const head = h('div', { class: 'sp-head' }, searchWrap);
  const grid = h('div', { class: 'sp-grid' });
  const bottom = h('div', { class: 'sp-bottom-nav', role: 'navigation', 'aria-label': 'التنقل داخل الملصقات' });
  const fileInput = h('input', { type: 'file', accept: 'image/gif,image/webp,image/png', hidden: true });
  const el = h('section', { class: 'sticker-panel neon-sticker-panel', hidden: true, 'aria-label': 'لوحة الملصقات والإيموجي' }, tabs, head, grid, bottom, fileInput);
  let renderToken = 0, openToken = 0;
  let mode = 'stickers', tab = 'fav', emojiCategory = 'الكل', data = null, loaded = false, query = '';
  let settings = { labels: true, motion: true };
  try { settings = { ...settings, ...JSON.parse(localStorage.getItem('nexora_sticker_settings') || '{}') }; } catch {}
  const recent = () => readRecent();
  const remember = (item) => writeRecent([item, ...recent().filter((x) => !(x.kind === item.kind && x.value === item.value))]);
  const choose = (item) => {
    remember(item);
    if (item.kind === 'url') onPick({ url: item.value });
    else onPick({ emoji: item.value, label: '', color: '#168cff' });
  };
  async function ensure() {
    if (loaded) return true;
    clear(grid).append(h('div', { class: 'empty small' }, 'جارٍ تحميل الملصقات...'));
    try { data = await loadStickers(); loaded = true; return true; }
    catch (e) { clear(grid).append(h('div', { class: 'empty small' }, e.message || 'تعذر تحميل الملصقات')); return false; }
  }
  function createSticker() {
    openStickerMaker({ onSave: async (blob, animated) => {
      try { await saveCustomSticker(blob, animated); toast('تمت إضافة الملصق إلى حزمتك', 'ok'); if (!el.hidden) paint(); }
      catch (e) { toast(e.message || 'تعذرت إضافة الملصق', 'err'); }
    } });
  }
  function importGif() { fileInput.value = ''; fileInput.click(); }
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0]; if (!file) return;
    if (!['image/gif','image/webp','image/png'].includes(file.type)) return toast('اختر ملف GIF أو WebP أو PNG', 'err');
    try {
      toast('جارٍ إضافة الملف...');
      const url = await saveCustomSticker(file, file.type !== 'image/png');
      remember({ kind: 'url', value: url });
      toast('تمت إضافة الملصق المتحرك إلى حزمتك. اضغط عليه لإرساله.', 'ok');
      mode = 'gif'; tab = 'fav'; paint();
    } catch (e) { toast(e.message || 'تعذر رفع الملف', 'err'); }
  });
  function paintTabs() {
    clear(tabs);
    const defs = [['stickers','الملصقات','sticker'],['emoji','الإيموجي','smile'],['gif','GIF','images'],['settings','الإعدادات','settings']];
    defs.forEach(([id,label,ico]) => tabs.append(h('button', { class: 'sp-main-tab' + (mode === id ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': mode === id ? 'true' : 'false', onclick: () => { mode = id; tab = id === 'emoji' ? 'category' : 'fav'; if (id === 'emoji') emojiCategory = 'الكل'; query = ''; search.value = ''; paint(); } }, icon(ico, 17), h('span', null, label))));
    head.classList.toggle('settings-mode', mode === 'settings');
    searchWrap.hidden = mode === 'settings';
  }
  function paintBottom() {
    clear(bottom);
    if (mode === 'stickers' || mode === 'gif') {
      [['fav','المفضلة','star'],['recent','الأخيرة','clock'],['packs','الفئات','grid-3x3']].forEach(([id,label,ico]) => bottom.append(h('button', { class: 'sp-bottom-item' + (tab === id ? ' on' : ''), type: 'button', onclick: () => { tab = id; paint(); } }, icon(ico,17), h('span', null,label))));
    } else if (mode === 'emoji') {
      bottom.append(h('button', { class: 'sp-bottom-item' + (tab === 'fav' ? ' on' : ''), type: 'button', onclick: () => { tab = 'fav'; paint(); } }, icon('star',17), h('span', null,'المفضلة')),
        h('button', { class: 'sp-bottom-item' + (tab === 'recent' ? ' on' : ''), type: 'button', onclick: () => { tab = 'recent'; paint(); } }, icon('clock',17), h('span', null,'الأخيرة')));
      PICKER_EMOJI.forEach(([label]) => bottom.append(h('button', { class: 'sp-bottom-item' + (tab === 'category' && emojiCategory === label ? ' on' : ''), type: 'button', onclick: () => { tab = 'category'; emojiCategory = label; paint(); } }, h('span', null,label))));
    } else bottom.hidden = true;
    bottom.hidden = mode === 'settings';
  }
  function tile(url, label = '') {
    return h('button', { class: 'sticker-tile neon-sticker-tile', type: 'button', 'aria-label': label || 'إرسال الملصق', onclick: () => choose({ kind: 'url', value: url }) },
      stickerImg(url), settings.labels && label ? h('span', { class: 'sl' }, label) : null);
  }
  function paintStickers() {
    clear(grid);
    const packs = data.packs || [], stickers = data.stickers || [], customs = data.customs || [];
    const packOf = new Map(packs.map((p) => [p.id,p]));
    const q = query.toLocaleLowerCase();
    let list = [];
    if (mode === 'gif') {
      list = customs.filter((c) => c.animated || isAnimated(c.url)).map((c) => ({ kind:'url', value:c.url, label:'GIF' }));
      if (tab === 'recent') list = recent().filter((x) => x.kind === 'url' && isAnimated(x.value)).map((x) => ({ ...x, label:'GIF' }));
    } else if (tab === 'fav') {
      list = stickers.filter((s) => data.favs.has(s.id) && packOf.has(s.pack_id)).map((s) => ({ kind:'emoji', value:s.emoji, label:s.label || '', id:s.id, pack_id:s.pack_id }));
    } else if (tab === 'recent') {
      list = recent().map((x) => ({ ...x, label:'' }));
    } else {
      const selected = tab === 'packs' ? null : tab;
      list = stickers.filter((s) => !selected || s.pack_id === selected).map((s) => ({ kind:'emoji', value:s.emoji, label:s.label || '', id:s.id, pack_id:s.pack_id }));
    }
    if (tab === 'packs' && mode === 'stickers') {
      grid.append(h('div', { class:'sp-pack-actions' },
        h('button', { class:'sp-add-pack', type:'button', onclick:createSticker }, icon('plus',18), 'إضافة ملصق إلى حزمتك'),
        h('button', { class:'sp-add-pack secondary', type:'button', onclick:importGif }, icon('upload',18), 'استيراد GIF')));
      packs.forEach((p) => grid.append(h('button', { class:'sp-pack-card', type:'button', onclick:() => { tab=p.id; paint(); } },
        h('span',{class:'sp-pack-icon'},p.icon || '✨'), h('span',{class:'sp-pack-name'},p.name || 'حزمة ملصقات'),
        h('span',{class:'sp-pack-count'}, stickers.filter(s=>s.pack_id===p.id).length + ' ملصق'))));
      grid.append(h('button', { class:'sp-pack-card my-pack', type:'button', onclick:() => { tab='fav'; paint(); } }, h('span',{class:'sp-pack-icon'},'💙'),h('span',{class:'sp-pack-name'},'حزمتي'),h('span',{class:'sp-pack-count'},customs.length+' ملصق')));
      return;
    }
    if (mode === 'stickers' && tab === 'fav') {
      list = [...customs.map(c=>({kind:'url',value:c.url,label:'',custom:true})), ...list];
      grid.append(h('div',{class:'sp-section-title'},'المفضلة'));
    }
    if (mode === 'gif' && tab === 'fav') list = customs.filter(c=>c.animated || isAnimated(c.url)).map(c=>({kind:'url',value:c.url,label:'GIF'}));
    if (q) list = list.filter(x => (x.label || '').toLocaleLowerCase().includes(q) || (x.value || '').toLocaleLowerCase().includes(q));
    if (!list.length) {
      grid.append(h('div',{class:'empty small'}, mode === 'gif' ? 'لا توجد ملفات GIF بعد. استورد ملف GIF من جهازك لإرساله.' : tab === 'recent' ? 'ستظهر هنا الملصقات والإيموجي التي استخدمتها مؤخراً.' : 'لا توجد نتائج. جرّب كلمة بحث أخرى.'));
      if (mode === 'gif') grid.append(h('button',{class:'sp-add-pack',type:'button',onclick:importGif},icon('upload',18),'استيراد ملف GIF'));
      return;
    }
    const stickerById = new Map(stickers.map((s) => [s.id, s]));
    const stickerByEmoji = new Map(stickers.map((s) => [s.emoji, s]));
    const makeItem = (item) => {
      if (item.kind === 'url') return tile(item.value, item.label);
      const s = item.id ? stickerById.get(item.id) : stickerByEmoji.get(item.value);
      const pack = s ? packOf.get(s.pack_id) : null;
      const pick = h('button',{class:'sticker-tile neon-sticker-tile',type:'button',style:{'--sc':pack?.color || '#168cff'},'aria-label':'إرسال '+(item.label || item.value),onclick:()=>choose({kind:'emoji',value:item.value})},
        h('span',{class:'se'},item.value), settings.labels && item.label ? h('span',{class:'sl'},item.label) : null);
      if (!item.id) return pick;
      const isFav = data.favs.has(item.id);
      const star = h('button',{class:'sp-star'+(isFav?' on':''),type:'button','aria-label':isFav?'إزالة من المفضلة':'إضافة للمفضلة',onclick:async(e)=>{
        e.stopPropagation(); const was=data.favs.has(item.id); was?data.favs.delete(item.id):data.favs.add(item.id); star.classList.toggle('on',!was);
        try { if(was) await sb.from('sticker_favorites').delete().eq('user_id',state.me.id).eq('sticker_id',item.id); else await sb.from('sticker_favorites').insert({user_id:state.me.id,sticker_id:item.id}); if(tab==='fav') paint(); }
        catch(er){ was?data.favs.add(item.id):data.favs.delete(item.id); star.classList.toggle('on',was); toast(er.message,'err'); }
      }},icon('star',14));
      return h('div',{class:'sp-sticker-cell'},pick,star);
    };
    const token = ++renderToken;
    let offset = 0;
    const renderBatch = () => {
      if (token !== renderToken) return;
      const stop = Math.min(offset + 48, list.length);
      for (; offset < stop; offset++) grid.append(makeItem(list[offset]));
      if (offset < list.length) requestAnimationFrame(renderBatch);
    };
    renderBatch();
  }
  function paintEmoji() {
    clear(grid);
    const q = query.toLocaleLowerCase();
    const cats = PICKER_EMOJI.filter(([name]) => emojiCategory === 'الكل' || name === emojiCategory);
    const all = cats.flatMap(([name,raw]) => raw.split(/\s+/).filter(Boolean).map(value=>({name,value})));
    const favs = new Set(readEmojiFavorites());
    const recentEmoji = recent().filter(x=>x.kind==='emoji').map(x=>x.value);
    let items = tab === 'fav' ? all.filter(x=>favs.has(x.value)) : tab === 'recent' ? recentEmoji.map(value=>({name:'الأخيرة',value})) : all;
    if (q) items = items.filter(x=>x.value.includes(q)||x.name.toLocaleLowerCase().includes(q));
    if (!items.length) return grid.append(h('div',{class:'empty small'},tab === 'fav' ? 'لم تضف إيموجي إلى المفضلة بعد' : 'لا توجد نتائج مطابقة'));
    items.forEach(({value}) => {
      const pick = h('button',{class:'emoji-tile',type:'button','aria-label':'إرسال '+value,onclick:()=>choose({kind:'emoji',value})},value);
      const isFav = favs.has(value);
      const star = h('button',{class:'sp-star'+(isFav?' on':''),type:'button','aria-label':isFav?'إزالة من المفضلة':'إضافة للمفضلة',onclick:(e)=>{
        e.stopPropagation();
        const next = new Set(readEmojiFavorites());
        if (next.has(value)) next.delete(value); else next.add(value);
        writeEmojiFavorites([...next]);
        if (tab === 'fav') paint(); else star.classList.toggle('on', next.has(value));
      }},icon('star',14));
      grid.append(h('div',{class:'sp-sticker-cell'},pick,star));
    });
  }
  function paintSettings() {
    clear(grid);
    const toggle = (key,title,desc) => h('button',{class:'sp-setting-row',type:'button',onclick:()=>{settings[key]=!settings[key];try{localStorage.setItem('nexora_sticker_settings',JSON.stringify(settings));}catch{}paint();}},
      h('span',{class:'sp-setting-copy'},h('b',null,title),h('small',null,desc)),
      h('span',{class:'sp-switch'+(settings[key]?' on':'')},h('i')));
    grid.append(h('div',{class:'sp-section-title'},'تفضيلات لوحة الملصقات'),
      toggle('motion','تشغيل معاينة الملصقات المتحركة','عرض ملفات GIF وWebP المتحركة داخل اللوحة'),
      toggle('labels','إظهار أسماء الملصقات','إظهار أو إخفاء أسماء الملصقات أسفلها'),
      h('div',{class:'sp-settings-note'},'يتم حفظ هذه التفضيلات على هذا الجهاز فقط.'));
  }
  function paint() {
    renderToken++;
    if (!data && mode !== 'settings') return;
    paintTabs(); paintBottom();
    el.classList.toggle('motion-off', settings.motion === false);
    if (mode === 'settings') paintSettings();
    else if (mode === 'emoji') paintEmoji();
    else paintStickers();
  }
  search.addEventListener('input', () => { query = search.value.trim(); paint(); });
  return Object.assign(el, {
    async open() {
      const token = ++openToken;
      el.hidden = false;
      const ready = await ensure();
      if (!ready || token !== openToken || el.hidden) return;
      paint();
    },
    close() {
      ++openToken;
      ++renderToken;
      el.hidden = true;
    },
    toggle() { if (el.hidden) this.open(); else this.close(); },
    get isOpen() { return !el.hidden; }
  });
}
