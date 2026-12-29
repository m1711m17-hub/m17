import { h, icon, clear, toast, actionSheet } from '../lib/dom.js';
import { sb, state } from '../api.js';
import { SUPABASE_URL } from '../config.js';
import { openStickerMaker } from './sticker-maker.js';
import { nx } from '../lib/nx-icons.js';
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
// «الأكثر استخداماً» (flame tab): how many times this device's user sent each sticker / emoji. Local only.
const USAGE_KEY = () => 'nexora_sticker_usage_' + (state.me?.id || 'guest');
const usageId = (item) => item.kind + '\u0001' + item.value;
const readUsage = () => { try { const v = JSON.parse(localStorage.getItem(USAGE_KEY()) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const bumpUsage = (item) => {
  try {
    const u = readUsage(); const id = usageId(item); u[id] = (u[id] || 0) + 1;
    const keep = {};
    Object.entries(u).sort((a, b) => b[1] - a[1]).slice(0, 120).forEach(([k, n]) => { keep[k] = n; });
    localStorage.setItem(USAGE_KEY(), JSON.stringify(keep));
  } catch {}
};
const topUsed = (limit = 60) => Object.entries(readUsage()).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => { const [kind, value] = id.split('\u0001'); return { kind, value }; }).filter((x) => x.kind && x.value);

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
  // tab (stickers): all | fav | recent | top | mine — gif: all | recent — emoji: category | recent
  let mode = 'stickers', tab = 'all', emojiCategory = 'الكل', data = null, loaded = false, query = '';
  // Tiles are art-only like the reference; the sticker names come back with the toggle in the gear tab.
  let settings = { labels: false, motion: true };
  try { settings = { ...settings, ...JSON.parse(localStorage.getItem('nexora_sticker_settings') || '{}') }; } catch {}
  const recent = () => readRecent();
  const remember = (item) => { bumpUsage(item); writeRecent([item, ...recent().filter((x) => !(x.kind === item.kind && x.value === item.value))]); };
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
      mode = 'gif'; tab = 'all'; paint();
    } catch (e) { toast(e.message || 'تعذر رفع الملف', 'err'); }
  });
  function paintTabs() {
    clear(tabs);
    const go = (m, t) => () => { mode = m; tab = t; query = ''; search.value = ''; if (m === 'emoji') emojiCategory = 'الكل'; paint(); };
    // left → right (the strip is forced LTR in CSS): clock · الملصقات · الايموجي · GIF · gear
    tabs.append(h('button', { class: 'sp-main-tab sp-main-recent' + (mode === 'stickers' && tab === 'recent' ? ' on' : ''), type: 'button', 'aria-label': 'الأخيرة', title: 'الأخيرة', onclick: go('stickers', 'recent') }, nx('clock', 24)));
    [['stickers', 'الملصقات', 'all'], ['emoji', 'الايموجي', 'category'], ['gif', 'GIF', 'all']].forEach(([id, label, first]) => tabs.append(h('button', { class: 'sp-main-tab sp-main-label' + (mode === id ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': mode === id ? 'true' : 'false', onclick: go(id, first) }, h('span', null, label))));
    tabs.append(h('button', { class: 'sp-main-tab sp-main-gear' + (mode === 'settings' ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': mode === 'settings' ? 'true' : 'false', 'aria-label': 'الإعدادات', title: 'الإعدادات', onclick: go('settings', 'settings') }, nx('gear', 24)));
    head.classList.toggle('settings-mode', mode === 'settings');
    searchWrap.hidden = mode === 'settings';
  }
  function paintBottom() {
    clear(bottom);
    const item = (id, label, ico, run, on) => h('button', { class: 'sp-bottom-item' + (on ? ' on' : ''), type: 'button', 'aria-label': label, title: label, onclick: run }, nx(ico, 24));
    const addBtn = (label, run, ico = 'plus') => h('button', { class: 'sp-bottom-item sp-add-bottom', type: 'button', 'aria-label': label, title: label, onclick: run }, nx(ico, 24));
    if (mode === 'stickers') {
      [['all', 'كل الملصقات', 'sticker'], ['fav', 'المفضلة', 'star'], ['recent', 'الأخيرة', 'clock'], ['top', 'الأكثر استخداماً', 'flame'], ['mine', 'حزمتي', 'cat']]
        .forEach(([id, label, ico]) => bottom.append(item(id, label, ico, () => { tab = id; paint(); }, tab === id)));
      bottom.append(addBtn('إنشاء ملصق', createSticker));
    } else if (mode === 'gif') {
      [['all', 'كل ملفات GIF', 'images'], ['recent', 'الأخيرة', 'clock']]
        .forEach(([id, label, ico]) => bottom.append(item(id, label, ico, () => { tab = id; paint(); }, tab === id)));
      bottom.append(addBtn('استيراد ملف GIF', importGif));
    } else if (mode === 'emoji') {
      bottom.append(h('button', { class: 'sp-bottom-item' + (tab === 'recent' ? ' on' : ''), type: 'button', 'aria-label': 'الأخيرة', onclick: () => { tab = 'recent'; paint(); } }, nx('clock', 22)));
      PICKER_EMOJI.forEach(([label]) => bottom.append(h('button', { class: 'sp-bottom-item' + (tab === 'category' && emojiCategory === label ? ' on' : ''), type: 'button', 'aria-label': label, onclick: () => { tab = 'category'; emojiCategory = label; paint(); } }, h('span', null, label))));
    }
    if (mode !== 'settings') bottom.append(h('button', { class: 'sp-bottom-item sp-keyboard-item', type: 'button', 'aria-label': 'العودة إلى لوحة المفاتيح', onpointerdown: (e) => { e.preventDefault(); if (typeof onKeyboard === 'function') onKeyboard(); } }, nx('keyboard', 22)));
    bottom.hidden = mode === 'settings';
  }
  function tile(url, label = '') {
    return h('button', { class: 'sticker-tile neon-sticker-tile', type: 'button', 'aria-label': label || 'إرسال الملصق', onclick: () => choose({ kind: 'url', value: url }) },
      stickerImg(url), settings.labels && label ? h('span', { class: 'sl' }, label) : null);
  }
  function paintStickers() {
    clear(grid);
    const packs = data.packs || [], stickers = data.stickers || [], customs = data.customs || [];
    const packOf = new Map(packs.map((p) => [p.id, p]));
    const packIndex = new Map(packs.map((p, i) => [p.id, i]));
    const q = query.toLocaleLowerCase();
    const stickerItem = (s) => ({ kind: 'emoji', value: s.emoji, label: s.label || '', id: s.id, pack_id: s.pack_id });
    const customItem = (c) => ({ kind: 'url', value: c.url, label: '', custom: true });
    let list = [], emptyText = '';
    if (mode === 'gif') {
      if (tab === 'recent') {
        list = recent().filter((x) => x.kind === 'url' && isAnimated(x.value)).map((x) => ({ ...x, label: 'GIF' }));
        emptyText = 'ستظهر هنا ملفات GIF التي أرسلتها مؤخراً.';
      } else {
        list = customs.filter((c) => c.animated || isAnimated(c.url)).map((c) => ({ kind: 'url', value: c.url, label: 'GIF' }));
        emptyText = 'لا توجد ملفات GIF بعد. استورد ملف GIF من جهازك لإرساله.';
      }
    } else if (tab === 'fav') {
      list = [...customs.map(customItem), ...stickers.filter((s) => data.favs.has(s.id) && packOf.has(s.pack_id)).map(stickerItem)];
      emptyText = 'اضغط النجمة على أي ملصق ليظهر هنا.';
    } else if (tab === 'recent') {
      list = recent().map((x) => ({ ...x, label: '' }));
      emptyText = 'ستظهر هنا الملصقات والإيموجي التي استخدمتها مؤخراً.';
    } else if (tab === 'top') {
      list = topUsed();
      emptyText = 'ستظهر هنا الملصقات والإيموجي الأكثر استخداماً عندك.';
    } else if (tab === 'mine') {
      grid.append(h('div', { class: 'sp-pack-actions' },
        h('button', { class: 'sp-add-pack', type: 'button', onclick: createSticker }, nx('plus', 18), 'إضافة ملصق إلى حزمتك'),
        h('button', { class: 'sp-add-pack secondary', type: 'button', onclick: importGif }, nx('upload', 18), 'استيراد GIF')));
      list = customs.filter((c) => c.made_by_me).map(customItem);
      emptyText = 'لم تنشئ ملصقات بعد. اضغط + لإنشاء ملصقك الأول.';
    } else {
      // every sticker of every active pack, pack by pack (the reference shows one continuous grid)
      list = stickers.map((s, i) => ({ s, i })).filter(({ s }) => packOf.has(s.pack_id))
        .sort((x, y) => (packIndex.get(x.s.pack_id) - packIndex.get(y.s.pack_id)) || (x.i - y.i)).map(({ s }) => stickerItem(s));
      emptyText = 'لا توجد ملصقات متاحة حالياً.';
    }
    if (q) list = list.filter((x) => (x.label || '').toLocaleLowerCase().includes(q) || (x.value || '').toLocaleLowerCase().includes(q));
    if (!list.length) {
      grid.append(h('div', { class: 'empty small' }, q ? 'لا توجد نتائج. جرّب كلمة بحث أخرى.' : emptyText));
      if (mode === 'gif') grid.append(h('button', { class: 'sp-add-pack', type: 'button', onclick: importGif }, nx('upload', 18), 'استيراد ملف GIF'));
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
      }},nx('star',13));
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
