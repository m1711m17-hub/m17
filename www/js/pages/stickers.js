import { h, icon, clear, toast, actionSheet } from '../lib/dom.js';
import { sb, state } from '../api.js';
import { SUPABASE_URL } from '../config.js';
import { openStickerMaker } from './sticker-maker.js';
// This app ships without a bundler (see audio-route.js / push.js): native plugins come from the Capacitor runtime
// injected into the WebView. A bare `import … from '@capacitor/keyboard'` cannot be resolved by the WebView and
// stops the whole module graph, so the app would never start.
const Keyboard = { hide: () => window.Capacitor?.Plugins?.Keyboard?.hide?.() };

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
const readRecent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY()) || '[]').slice(0, 36); } catch { return []; } };
const writeRecent = (v) => { try { localStorage.setItem(RECENT_KEY(), JSON.stringify(v.slice(0, 36))); } catch {} };

// One keyboard/picker controller shared by direct and group chats.
// Keep the largest viewport observed while the native keyboard is closed; Android
// WebView may resize either innerHeight or visualViewport (and not always both).
const chatViewportHeight = () => {
  const inner = window.innerHeight || 0;
  const visual = window.visualViewport?.height || 0;
  return inner && visual ? Math.min(inner, visual) : (inner || visual);
};
// screen.height remains stable when Android resizes the WebView for its IME.
const closedChatHeight = () => Math.max(
  chatViewportHeight(),
  document.documentElement.clientHeight || 0,
  window.screen?.height || 0,
  window.screen?.availHeight || 0
);
export function bindStickerKeyboard(input, button, panel) {
  let fullHeight = closedChatHeight();
  let openTimer = null, switchToken = 0, destroyed = false;
  const clearOpenTimer = () => { if (openTimer) clearTimeout(openTimer); openTimer = null; };
  const onViewportResize = () => {
    const height = chatViewportHeight();
    if (!input.matches(':focus') && height) fullHeight = Math.max(fullHeight, height, closedChatHeight());
  };
  const waitForKeyboardToHide = () => {
    const height = chatViewportHeight();
    if (!height || height >= fullHeight - 150) return Promise.resolve(true);
    return new Promise((resolve) => {
      let settled = false, poll = null, timeout = null;
      const viewport = window.visualViewport;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        if (poll) clearInterval(poll);
        if (timeout) clearTimeout(timeout);
        viewport?.removeEventListener('resize', check);
        window.removeEventListener('resize', check);
        resolve(ok);
      };
      const check = () => {
        const current = chatViewportHeight();
        if (current >= fullHeight - 150) finish(true);
      };
      viewport?.addEventListener('resize', check);
      window.addEventListener('resize', check);
      poll = setInterval(check, 50);
      timeout = setTimeout(() => finish(chatViewportHeight() >= fullHeight - 150), 3200);
      check();
    });
  };
  const showKeyboard = () => {
    ++switchToken;
    clearOpenTimer();
    if (panel.isOpen) panel.close();
    button.classList.remove('on');
    // Focus only after the picker has been removed from the chat layout.
    input.focus({ preventScroll: true });
  };
  const onButtonPointerDown = async (event) => {
    event.preventDefault();
    const token = ++switchToken;
    clearOpenTimer();
    if (panel.isOpen) { showKeyboard(); return; }
    input.blur();
    button.classList.add('on');
    openTimer = setTimeout(async () => {
      openTimer = null;
      // Ask Android's native InputMethodManager to dismiss the IME.
      // DOM blur alone is not reliable in some Android WebView/keyboard combinations.
      try { await Keyboard.hide(); } catch {}
      const hidden = await waitForKeyboardToHide();
      if (destroyed || token !== switchToken) return;
      if (hidden && !input.matches(':focus')) await panel.open();
      else button.classList.remove('on');
    }, 0);
  };
  const onInputPointerDown = () => {
    if (panel.isOpen || openTimer) showKeyboard();
  };
  const onInputFocus = () => {
    ++switchToken;
    clearOpenTimer();
    if (panel.isOpen) panel.close();
    button.classList.remove('on');
  };
  button.addEventListener('pointerdown', onButtonPointerDown);
  input.addEventListener('pointerdown', onInputPointerDown);
  input.addEventListener('focus', onInputFocus);
  window.addEventListener('resize', onViewportResize);
  window.visualViewport?.addEventListener('resize', onViewportResize);
  return {
    showKeyboard,
    destroy() {
      destroyed = true;
      ++switchToken;
      clearOpenTimer();
      button.removeEventListener('pointerdown', onButtonPointerDown);
      input.removeEventListener('pointerdown', onInputPointerDown);
      input.removeEventListener('focus', onInputFocus);
      window.removeEventListener('resize', onViewportResize);
      window.visualViewport?.removeEventListener('resize', onViewportResize);
      panel.close();
    }
  };
}

export function stickerPanel({ onPick, onKeyboard }) {
  const tabs = h('div', { class: 'sp-main-tabs', role: 'tablist', 'aria-label': 'أنواع الملصقات' });
  const search = h('input', { class: 'sp-search-input', type: 'search', placeholder: 'ابحث عن ملصق أو إيموجي...', 'aria-label': 'بحث عن ملصق أو إيموجي', dir: 'rtl' });
  const searchWrap = h('div', { class: 'sp-search' }, icon('search', 18), search);
  const head = h('div', { class: 'sp-head' }, searchWrap);
  const grid = h('div', { class: 'sp-grid' });
  const bottom = h('div', { class: 'sp-bottom-nav', role: 'navigation', 'aria-label': 'التنقل داخل الملصقات' });
  const fileInput = h('input', { type: 'file', accept: 'image/gif,image/webp,image/png', hidden: true });
  const el = h('section', { class: 'sticker-panel neon-sticker-panel', hidden: true, 'aria-label': 'لوحة الملصقات والإيموجي' }, tabs, head, grid, bottom, fileInput);
  let renderToken = 0, openToken = 0;
  // Keep a stable mount point so a closed picker is physically detached from
  // the chat layout. This prevents Android WebView/IME from painting it above
  // the native keyboard even if CSS visibility state is stale.
  let mountParent = null, mountBefore = null;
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
    const recentTab = h('button', { class: 'sp-main-tab sp-main-recent' + (mode === 'stickers' && tab === 'recent' ? ' on' : ''), type: 'button', 'aria-label': 'الأخيرة', title: 'الأخيرة', onclick: () => { mode = 'stickers'; tab = 'recent'; query = ''; search.value = ''; paint(); } }, icon('clock', 25));
    tabs.append(recentTab);
    const defs = [['stickers','الملصقات','sticker'],['emoji','الإيموجي','smile'],['gif','GIF','images'],['settings','الإعدادات','settings']];
    defs.forEach(([id,label,ico]) => tabs.append(h('button', { class: 'sp-main-tab' + (mode === id ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': mode === id ? 'true' : 'false', onclick: () => { mode = id; tab = id === 'emoji' ? 'category' : 'fav'; if (id === 'emoji') emojiCategory = 'الكل'; query = ''; search.value = ''; paint(); } }, h('span', null, label))));
    head.classList.toggle('settings-mode', mode === 'settings');
    searchWrap.hidden = mode === 'settings';
  }
  function paintBottom() {
    clear(bottom);
    if (mode === 'stickers' || mode === 'gif') {
      const items = [
        ['packs','الملصقات','sticker',() => { mode = 'stickers'; tab = 'packs'; paint(); }],
        ['fav','المفضلة','star',() => { tab = 'fav'; paint(); }],
        ['recent','الأخيرة','clock',() => { tab = 'recent'; paint(); }],
        ['trending','الرائجة','flame',() => { mode = 'stickers'; tab = 'packs'; paint(); }],
        ['cats','حزمتي','cat',() => { mode = 'stickers'; tab = 'packs'; paint(); }]
      ];
      items.forEach(([id,label,ico,run]) => bottom.append(h('button', { class: 'sp-bottom-item' + ((id === 'packs' ? tab === 'packs' : tab === id) ? ' on' : ''), type: 'button', 'aria-label': label, title: label, onclick: run }, icon(ico,22))));
      bottom.append(h('button', { class: 'sp-bottom-item sp-add-bottom', type: 'button', 'aria-label': 'إنشاء ملصق', title: 'إنشاء ملصق', onclick: createSticker }, icon('plus',26)));
    } else if (mode === 'emoji') {
      bottom.append(h('button', { class: 'sp-bottom-item' + (tab === 'recent' ? ' on' : ''), type: 'button', 'aria-label': 'الأخيرة', onclick: () => { tab = 'recent'; paint(); } }, icon('clock',22)));
      PICKER_EMOJI.forEach(([label]) => bottom.append(h('button', { class: 'sp-bottom-item' + (tab === 'category' && emojiCategory === label ? ' on' : ''), type: 'button', 'aria-label': label, onclick: () => { tab = 'category'; emojiCategory = label; paint(); } }, h('span', null,label))));
    } else bottom.hidden = true;
    if (mode !== 'settings') bottom.append(h('button', { class: 'sp-bottom-item sp-keyboard-item', type: 'button', 'aria-label': 'العودة إلى لوحة المفاتيح', onpointerdown: (e) => { e.preventDefault(); if (typeof onKeyboard === 'function') onKeyboard(); } }, icon('keyboard', 22)));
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
    const recentEmoji = recent().filter(x=>x.kind==='emoji').map(x=>x.value);
    let items = tab === 'recent' ? recentEmoji.map(value=>({name:'الأخيرة',value})) : all;
    if (q) items = items.filter(x=>x.value.includes(q)||x.name.toLocaleLowerCase().includes(q));
    if (!items.length) return grid.append(h('div',{class:'empty small'},tab === 'recent' ? 'ستظهر هنا الإيموجيات التي استخدمتها مؤخراً.' : 'لا توجد نتائج مطابقة'));
    items.forEach(({value}) => {
      const pick = h('button',{class:'emoji-tile',type:'button','aria-label':'إرسال '+value,onclick:()=>choose({kind:'emoji',value})},value);
      grid.append(pick);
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
    ['stickers','emoji','gif','settings'].forEach((name) => el.classList.toggle('mode-' + name, mode === name));
    if (mode === 'settings') paintSettings();
    else if (mode === 'emoji') paintEmoji();
    else paintStickers();
  }
  search.addEventListener('input', () => { query = search.value.trim(); paint(); });
  Object.assign(el, {
    async open() {
      const token = ++openToken;
      if (!el.isConnected && mountParent) {
        const before = mountBefore && mountBefore.parentNode === mountParent ? mountBefore : null;
        mountParent.insertBefore(el, before);
      }
      // Clear the explicit closed state before exposing the picker.
      el.style.removeProperty('display');
      el.style.removeProperty('visibility');
      el.style.removeProperty('pointer-events');
      el.setAttribute('aria-hidden', 'false');
      el.hidden = false;
      const ready = await ensure();
      if (!ready || token !== openToken || el.hidden) return;
      paint();
    },
    close() {
      ++openToken;
      ++renderToken;
      // Force-hide inline so Android WebView cannot keep the flex panel
      // painted above the native IME due to stylesheet specificity/caching.
      el.hidden = true;
      el.setAttribute('aria-hidden', 'true');
      el.style.setProperty('display', 'none', 'important');
      el.style.setProperty('visibility', 'hidden', 'important');
      el.style.setProperty('pointer-events', 'none', 'important');
      if (el.parentNode) {
        mountParent = el.parentNode;
        mountBefore = el.nextSibling;
        el.remove();
      }
    },
    toggle() { if (el.hidden) this.open(); else this.close(); }
  });
  // `isOpen` has to stay a live getter. Inside Object.assign a getter is evaluated once and its value copied
  // (always false, the panel starts hidden), so the keyboard/picker controller never saw an open picker and
  // tapping the text field or the smiley again left the picker on screen.
  Object.defineProperty(el, 'isOpen', { get: () => !el.hidden, configurable: true });
  return el;
}
