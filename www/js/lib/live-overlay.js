// NEXORA LIVE — TikTok-style overlay shared by the host screen and the viewer screen.
// The caller owns every network/WebRTC detail: it passes onSend/onPin/onClose/onShare/... and feeds incoming messages to addComment().
// Message types: c = comment, h = heart, g = gift, p = pinned comment, j = someone joined.
// This file only reads public catalog / profile rows (gift list, wallet, live list, hourly ranking) for its sheets.
import { h, avatar, toast, confirmBox, clear, sheet } from './dom.js';
import { sb, state, PROFILE_MINI } from '../api.js';

const IMG = (n) => 'img/live/' + n;
const kfmt = (n) => { n = +n || 0; return n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : String(n); };
const svg = (inner, w = 24) => h('span', { class: 'tt-svg', html: `<svg viewBox="0 0 24 24" width="${w}" height="${w}" aria-hidden="true">${inner}</svg>` });
const S = {
  x: '<path d="M5 5l14 14M19 5L5 19" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" fill="none"/>',
  smile: '<circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8.6" cy="9.6" r="1.4" fill="currentColor"/><circle cx="15.4" cy="9.6" r="1.4" fill="currentColor"/><path d="M7.6 14c1 2 2.6 3 4.4 3s3.4-1 4.4-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  send: '<path d="M3.4 11.2 20.6 3.6l-6.9 17.2-2.6-7.2z" fill="currentColor"/>',
  share: '<path d="M14 4l7 7-7 7v-4.2C8.6 13.8 5.2 15.6 3 19.5c.6-6 3.9-9.7 11-10.3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  dots: '<circle cx="5" cy="12" r="2.1" fill="currentColor"/><circle cx="12" cy="12" r="2.1" fill="currentColor"/><circle cx="19" cy="12" r="2.1" fill="currentColor"/>',
  seal: '<path d="m12 1.5 2.6 1.9 3.2-.2 1 3 2.7 1.8-.9 3.1.9 3.1-2.7 1.8-1 3-3.2-.2L12 22.5l-2.6-1.9-3.2.2-1-3-2.7-1.8.9-3.1-.9-3.1 2.7-1.8 1-3 3.2.2z" fill="#2f8cff"/><path d="m8.2 12.2 2.6 2.6 5-5.4" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  diamond: '<path d="M7 4h10l4 5-9 11L3 9z" fill="#7fd3ff"/><path d="M3 9h18M9 4 7 9l5 11M15 4l2 5-5 11" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="1.1"/>',
  invite: '<circle cx="9" cy="8" r="3.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M2.6 20a6.4 6.4 0 0 1 12.8 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M19 7.5v6M16 10.5h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  planet: '<defs><radialGradient id="ttpl" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#ffa0f4"/><stop offset=".55" stop-color="#d63df0"/><stop offset="1" stop-color="#8a2be2"/></radialGradient></defs><g transform="rotate(-18 12 12.6)"><path d="M1.6 12.6A10.4 3.5 0 0 1 22.4 12.6" fill="none" stroke="#ff9be6" stroke-width="1.7" stroke-linecap="round"/></g><circle cx="12" cy="12.4" r="6.3" fill="url(#ttpl)"/><g transform="rotate(-18 12 12.6)"><path d="M1.6 12.6A10.4 3.5 0 0 0 22.4 12.6" fill="none" stroke="#ffb6ee" stroke-width="1.8" stroke-linecap="round"/></g>',
};
const HEART_PATH = 'M12 21.2 10.6 20C5.4 15.4 2 12.4 2 8.7 2 5.7 4.3 3.5 7.2 3.5c1.7 0 3.3.8 4.8 2.3 1.5-1.5 3.1-2.3 4.8-2.3 2.9 0 5.2 2.2 5.2 5.2 0 3.7-3.4 6.7-8.6 11.3z';
const heartSvg = (v) => `<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true"><defs><linearGradient id="tthg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b8cff"/><stop offset="1" stop-color="#c04bff"/></linearGradient></defs><path d="${HEART_PATH}" fill="${v === 2 ? 'url(#tthg)' : v === 1 ? '#ff4d7e' : v === 3 ? '#ff6b86' : '#ff2d4f'}"/><ellipse cx="8" cy="8" rx="2.6" ry="1.5" fill="#fff" opacity=".32" transform="rotate(-35 8 8)"/></svg>`;

const EMOJI = { heart: '❤️', rose: '🌹', star: '⭐', crown: '👑', rocket: '🚀', coffee: '☕', chocolate: '🍫', teddy: '🧸', cake: '🎂', bouquet: '💐', balloon: '🎈', music: '🎵', butterfly: '🦋', rainbow: '🌈', diamond: '💎', fireworks: '🎆', trophy: '🏆', car: '🏎️', lion: '🦁', whale: '🐳', plane: '✈️', castle: '🏰', dragon: '🐉', unicorn: '🦄', yacht: '🛥️', galaxy: '🌌', phoenix: '🔥', ring: '💍', love: '💌', sports_car: '🏎️', rocketship: '🚀' };
const PHOTO = { rose: IMG('rose.png'), lion: IMG('lion.png') };
const giftArt = (code, fallback) => PHOTO[code] ? h('img', { class: 'tt-gimg', src: PHOTO[code], alt: '', draggable: 'false' }) : h('span', { class: 'tt-gemo' }, fallback || EMOJI[code] || '🎁');
const EMOJIS = ['😍', '🔥', '👏', '❤️', '😂', '🇸🇾', '💙', '🙌'];
const mmss = (s) => { const m = Math.floor(s / 60), x = s % 60, hh = Math.floor(m / 60); return (hh ? hh + ':' + String(m % 60).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(x).padStart(2, '0'); };
const lvBadge = (n) => h('span', { class: 'tt-lv', title: 'عدد الهدايا في هذا البث' }, svg(S.diamond, 12), String(n));
const trim = (box, n) => { while (box.children.length > n) box.firstChild.remove(); };
const later = (fn, ms) => setTimeout(fn, ms);

export function buildLiveOverlay(o) {
  const { host, isHost, liveId, onSend, onPin, onClose, onShare, onInvite, onSwitch, menuItems, startedAt } = o;
  const meId = state.me?.id;
  const people = new Map(); // uid -> { id, n, a, last }  recent participants (comments / gifts / joins)
  const sup = new Map(); // uid -> number of gifts sent in this live (as seen by this device)
  let explicitFaces = false, hearts = 0, rankNo = 0;

  // ---------- top-left: host chip ----------
  const hostName = host?.display_name || host?.username || 'مضيف';
  const sub = h('span', { class: 'tt-sub', dir: 'auto' }, '0 إعجاب');
  const followTx = h('span', { class: 'tx', dir: 'auto' }, 'متابعة');
  const followBtn = h('button', { class: 'tt-follow', type: 'button', hidden: true, disabled: true }, h('span', { class: 'pl' }, '+'), followTx);
  if (!isHost && host?.id && host.id !== meId) {
    sb.from('follows').select('follower_id').eq('follower_id', meId).eq('following_id', host.id).one()
      .then((r) => { paintFollow(!!r); followBtn.disabled = false; followBtn.hidden = false; })
      .catch(() => { followBtn.hidden = true; });
    followBtn.onclick = async (e) => {
      e.preventDefault(); e.stopPropagation(); if (followBtn.disabled) return;
      followBtn.disabled = true; const was = followBtn.classList.contains('on');
      try {
        if (was) await sb.from('follows').delete().eq('follower_id', meId).eq('following_id', host.id);
        else await sb.from('follows').insert({ follower_id: meId, following_id: host.id });
        paintFollow(!was);
      } catch (err) { toast(err.message || 'تعذّرت المتابعة', 'err'); }
      finally { followBtn.disabled = false; }
    };
  }
  function paintFollow(on) { followBtn.classList.toggle('on', on); followTx.textContent = on ? 'متابَع' : 'متابعة'; }
  const chip = h('div', { class: 'tt-host' },
    h('span', { class: 'tt-hav' }, avatar(host || {}, 76)),
    h('div', { class: 'tt-hn' }, h('b', { dir: 'auto' }, hostName, host?.is_verified ? svg(S.seal, 15) : null), sub),
    followBtn);

  // ---------- top-right: faces, viewers, close ----------
  const faces = h('div', { class: 'tt-faces', hidden: true });
  const viewersEl = h('span', { class: 'tt-count' }, '0');
  const closeBtn = h('button', { class: 'tt-x', type: 'button', 'aria-label': isHost ? 'إنهاء البث' : 'خروج', onclick: () => onClose?.() }, svg(S.x, 28));
  const right = h('div', { class: 'tt-right' }, faces, viewersEl, closeBtn);
  const top = h('div', { class: 'tt-top' }, chip, right);

  // ---------- chips row ----------
  const rankTxt = h('span', { dir: 'auto' }, 'ترتيب الساعة');
  const rankChip = h('button', { class: 'tt-chip tt-rank', type: 'button', onclick: () => rankSheet() }, h('span', { class: 'tt-fire' }, '🔥'), rankTxt);
  let rightChip;
  if (isHost) {
    const t = h('span', null, '00:00'); const t0 = startedAt || Date.now();
    const iv = setInterval(() => { if (!el.isConnected) return clearInterval(iv); t.textContent = mmss(Math.floor((Date.now() - t0) / 1000)); }, 1000);
    rightChip = h('div', { class: 'tt-chip tt-timer', 'aria-label': 'مدة البث' }, h('i', { class: 'tt-rec' }), t);
  } else {
    rightChip = h('button', { class: 'tt-chip tt-explore', type: 'button', onclick: () => exploreSheet() }, svg(S.planet, 20), h('span', null, 'استكشف'));
  }
  const chips = h('div', { class: 'tt-chips' }, rankChip, rightChip);

  // ---------- title / pinned ----------
  const titleEl = h('div', { class: 'tt-title', dir: 'auto', hidden: true });
  const pinText = h('span', { class: 'tt-pin-t', dir: 'auto' });
  const pinned = h('div', { class: 'tt-pinned', hidden: true }, h('span', null, '📌'), pinText, isHost ? h('button', { type: 'button', 'aria-label': 'إلغاء تثبيت التعليق', onclick: () => onPin?.(null) }, '×') : null);
  const info = h('div', { class: 'tt-info' }, titleEl, pinned);

  // ---------- floating layers ----------
  const gifts = h('div', { class: 'tt-gifts', 'aria-live': 'polite' });
  const fx = h('div', { class: 'tt-fx' });
  const list = h('div', { class: 'tt-chat' });
  const heartsEl = h('div', { class: 'tt-hearts' });

  // ---------- bottom bar ----------
  const input = h('input', { class: 'tt-input', placeholder: 'إضافة تعليق...', maxlength: 160, enterkeyhint: 'send', 'aria-label': 'تعليق' });
  const emo = h('div', { class: 'tt-emojis', hidden: true }, ...EMOJIS.map((e) => h('button', { type: 'button', onclick: () => { input.value += e; input.focus(); sync(); } }, e)));
  const fbtn = h('button', { class: 'tt-fbtn', type: 'button', 'aria-label': 'رموز', onmousedown: (e) => e.preventDefault(), onclick: () => { if (input.value.trim()) send(); else emo.hidden = !emo.hidden; } }, svg(S.smile, 26));
  const field = h('div', { class: 'tt-field' }, fbtn, input);
  function sync() { const has = !!input.value.trim(); fbtn.replaceChildren(svg(has ? S.send : S.smile, 26)); fbtn.classList.toggle('go', has); fbtn.setAttribute('aria-label', has ? 'إرسال' : 'رموز'); }
  function send() { const x = input.value.trim(); if (!x) return; input.value = ''; sync(); emo.hidden = true; onSend({ t: 'c', x }); }
  input.addEventListener('input', sync);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
  input.addEventListener('focus', () => ui.classList.add('typing'));
  input.addEventListener('blur', () => later(() => { if (document.activeElement !== input) ui.classList.remove('typing'); }, 120));

  const act = (label, ic, fn, cls = '') => h('button', { class: 'tt-act ' + cls, type: 'button', 'aria-label': label, onclick: fn }, h('span', { class: 'ic' }, ic), h('span', { class: 'lb' }, label));
  const imgIc = (n) => h('img', { src: IMG(n), alt: '', draggable: 'false' });
  const acts = h('div', { class: 'tt-acts' },
    act('هدية', imgIc('giftbox.png'), () => giftSheet(), 'gift'),
    isHost ? act('دعوة', svg(S.invite, 28), () => onInvite?.()) : act('وردة', imgIc('rose.png'), () => quickRose(), 'rose'),
    act('مشاركة', svg(S.share, 28), () => onShare?.()),
    act('المزيد', svg(S.dots, 28), () => openMenu()));
  const bar = h('div', { class: 'tt-bar' }, field, acts);

  // tap the video = send a heart (viewers only), exactly like TikTok LIVE
  let lastTap = 0;
  const tapZone = isHost ? null : h('div', { class: 'tt-tap', 'aria-hidden': 'true', onpointerdown: () => { const n = Date.now(); if (n - lastTap < 140) return; lastTap = n; onSend({ t: 'h' }); } }); // the caller echoes it back through addComment()

  const ui = h('div', { class: 'tt-ui' + (isHost ? ' host' : ' viewer') }, tapZone, h('i', { class: 'tt-shade-t' }), h('i', { class: 'tt-shade-b' }), top, chips, info, gifts, fx, list, heartsEl, emo, bar);
  const el = ui;

  // ---------- sheets ----------
  function openMenu() {
    const rows = (typeof menuItems === 'function' ? menuItems() : []).filter(Boolean);
    if (!rows.length) return toast('لا توجد خيارات الآن');
    sheet('خيارات البث', (body, close) => { for (const m of rows) body.append(h('button', { class: 'lx-menu-row', type: 'button', onclick: () => { close(); m.run(); } }, m.label)); });
  }
  let roseGift, roseAt = 0;
  async function quickRose() {
    if (roseGift === undefined) {
      try { roseGift = (await sb.from('nexora_gifts').select('id,code,title,diamond_price,image_url').eq('code', 'rose').eq('is_active', true).one()) || null; } catch { roseGift = null; }
    }
    if (!roseGift) return toast('الوردة غير متاحة حالياً', 'err');
    const cost = Number(roseGift.diamond_price || 0);
    if (Date.now() - roseAt > 8000 && !await confirmBox('إرسال ' + roseGift.title + ' مقابل ' + cost.toLocaleString('ar') + ' ماسة؟', 'تأكيد الإرسال', true)) return;
    roseAt = Date.now();
    onSend({ t: 'g', g: roseGift.code, giftId: roseGift.id, giftName: roseGift.title, giftIcon: '🌹', giftPrice: cost, quantity: 1, receiverId: host?.id, recipientName: hostName });
  }
  async function giftSheet() {
    let catalog = [], wallet = null, recipients = [];
    try {
      [catalog, wallet] = await Promise.all([
        sb.from('nexora_gifts').select('id,code,title,diamond_price,image_url').eq('is_active', true).order('sort_order'),
        sb.from('wallets').select('diamonds,points').eq('user_id', meId).one(),
      ]);
      if (isHost) recipients = await sb.rpc('live_viewer_list', { p_live_id: liveId }) || [];
    } catch { return toast('تعذّر تحميل الهدايا أو رصيدك', 'err'); }
    if (!catalog?.length) return toast('لا توجد هدايا متاحة حالياً', 'err');
    let selected = isHost ? null : { user_id: host?.id, display_name: host?.display_name, username: host?.username };
    const groupFor = (g) => {
      const code = String(g.code || '').toLowerCase();
      if (['rose','heart','love','coffee','chocolate','teddy','cake','bouquet','balloon','music'].includes(code)) return 'popular';
      if (['butterfly','rainbow','star','rocket','unicorn'].includes(code)) return 'new';
      return Number(g.diamond_price || 0) >= 1000 ? 'special' : 'popular';
    };
    sheet('هدايا NEXORA', (body, close) => {
      body.closest('.sheet')?.classList.add('lx-gift-sheet');
      let activeTab = 'all';
      const render = () => {
        clear(body);
        body.append(h('p', { class: 'lx-gift-note' }, isHost ? 'اختر المشاهد الذي تريد إرسال الهدية إليه.' : 'اختر هدية لإرسالها إلى صاحب البث.'),
          h('div', { class: 'lx-wallet-mini' }, '💎 ' + Number(wallet?.diamonds || 0).toLocaleString('ar') + ' ماسة  ·  ⭐ ' + Number(wallet?.points || 0).toLocaleString('ar') + ' نقطة'));
        if (isHost && !selected) {
          if (recipients.length) {
            body.append(h('p', { class: 'lx-gift-note' }, 'اختر المشاهد الذي تريد إرسال الهدية إليه:'),
              h('div', { class: 'lx-gift-recipients' }, ...recipients.map((p) => h('button', { type: 'button', class: 'lx-menu-row', onclick: () => { selected = p; render(); } },
                h('span', { class: 'lx-cav' }, avatar(p, 42)), h('b', null, p.display_name || p.username || 'مشاهد'), h('small', null, '@' + (p.username || ''))))));
          } else body.append(h('p', { class: 'lx-gift-note' }, 'لا يوجد مشاهدون حالياً. يمكنك استعراض الهدايا، وستتمكن من إرسالها عند دخول مشاهد.'));
        }
        if (isHost && selected) body.append(h('button', { type: 'button', class: 'lx-menu-row', onclick: () => { selected = null; render(); } }, 'إرسال إلى: ' + (selected.display_name || selected.username || 'المشاهد') + '  · تغيير'));
        const tabs = [
          ['all','الكل'], ['popular','شعبية'], ['special','مميزة'], ['new','جديدة']
        ];
        body.append(h('div', { class: 'lx-gift-tabs', role: 'tablist', 'aria-label': 'تصنيفات الهدايا' },
          ...tabs.map(([id,label]) => h('button', { type: 'button', class: 'lx-gift-tab' + (activeTab === id ? ' active' : ''), 'aria-selected': activeTab === id ? 'true' : 'false', onclick: () => { activeTab = id; render(); } }, label))));
        const visible = catalog.filter((g) => activeTab === 'all' || groupFor(g) === activeTab);
        body.append(h('div', { class: 'lx-gifts' }, ...visible.map((g) => {
          const art = EMOJI[g.code] || '🎁';
          const cost = Number(g.diamond_price || 0);
          const premium = cost >= 1000;
          return h('button', { type: 'button', class: premium ? 'lx-gift-special' : '', onclick: async () => {
            if (isHost && !selected) return toast('لا يوجد مشاهد لإرسال الهدية إليه حالياً', 'err');
            if (!await confirmBox('إرسال ' + g.title + ' مقابل ' + cost.toLocaleString('ar') + ' ماسة؟', 'تأكيد الإرسال', true)) return;
            const rec = isHost ? selected : { user_id: host?.id, display_name: host?.display_name || host?.username };
            close();
            onSend({ t: 'g', g: g.code, giftId: g.id, giftName: g.title, giftIcon: art, giftPrice: cost, quantity: 1, receiverId: rec?.user_id, recipientName: rec?.display_name || rec?.username || 'المضيف' });
          } }, h('span', { class: 'lx-gift-art' }, g.image_url ? h('img', { src: g.image_url, alt: g.title }) : PHOTO[g.code] ? h('img', { src: PHOTO[g.code], alt: g.title, class: 'tt-gimg' }) : art),
          h('b', null, g.title), h('small', null, '💎 ' + cost.toLocaleString('ar')));
        })));
      };
      render();
    });
  }
  function rankSheet() {
    sheet('ترتيب البثوث في الساعة', async (body) => {
      body.append(h('p', { class: 'lx-gift-note' }, 'ترتيب البثوث المباشرة حسب الهدايا المستلمة خلال آخر ساعة.'));
      const box = h('div', { class: 'tt-sheet-list' }, h('div', { class: 'muted' }, 'جارٍ التحميل...')); body.append(box);
      let rows = null; try { rows = await sb.rpc('live_hour_rank'); } catch { rows = null; }
      clear(box);
      if (!Array.isArray(rows)) return box.append(h('div', { class: 'muted' }, 'الترتيب غير متاح حالياً.'));
      if (!rows.length) return box.append(h('div', { class: 'muted' }, 'لا توجد هدايا في البثوث خلال آخر ساعة بعد.'));
      for (const r of rows) box.append(h('div', { class: 'tt-sheet-row' + (r.host_id === host?.id ? ' me' : '') }, h('b', { class: 'n' }, '#' + r.rank), h('span', { class: 'av' }, avatar(r, 40)), h('span', { class: 'nm', dir: 'auto' }, r.display_name || r.username || 'مضيف')));
    });
  }
  function exploreSheet() {
    sheet('استكشف بثوثاً أخرى', async (body, close) => {
      const box = h('div', { class: 'tt-sheet-list' }, h('div', { class: 'muted' }, 'جارٍ التحميل...')); body.append(box);
      let rows = []; let ps = new Map();
      try {
        rows = ((await sb.rpc('live_now')) || []).filter((l) => l.id !== liveId && l.host_id !== meId);
        if (rows.length) ps = new Map((await sb.from('profiles').select(PROFILE_MINI).in('id', rows.map((l) => l.host_id))).map((p) => [p.id, p]));
      } catch { clear(box); return box.append(h('div', { class: 'muted' }, 'تعذّر تحميل البثوث.')); }
      clear(box);
      if (!rows.length) return box.append(h('div', { class: 'muted' }, 'لا توجد بثوث أخرى الآن.'));
      for (const l of rows) { const p = ps.get(l.host_id); box.append(h('button', { class: 'tt-sheet-row', type: 'button', onclick: () => { close(); onSwitch?.(l, p); } }, h('span', { class: 'av' }, avatar(p || { id: l.host_id }, 40)), h('span', { class: 'nm', dir: 'auto' }, (p?.display_name || p?.username || 'مضيف') + (l.title ? ' — ' + l.title : '')), h('span', { class: 'ct' }, '👁 ' + kfmt(l.viewers)))); }
    });
  }

  // ---------- state helpers ----------
  const paintSub = () => { sub.textContent = kfmt(hearts) + ' إعجاب'; };
  function bump() { hearts += 1; paintSub(); }
  function touch(p) { if (!p?.id || p.id === host?.id) return; people.set(p.id, { id: p.id, n: p.n, a: p.a, last: Date.now() }); }
  function refreshFaces() {
    if (explicitFaces) return;
    const top2 = [...people.values()].sort((a, b) => ((sup.get(b.id) || 0) - (sup.get(a.id) || 0)) || (b.last - a.last)).slice(0, 2);
    paintFaces(top2);
  }
  function paintFaces(arr) {
    clear(faces);
    for (const p of arr.slice(0, 2)) faces.append(h('span', { class: 'tt-face' }, avatar({ id: p.id, display_name: p.display_name || p.n, username: p.username, avatar_url: p.avatar_url || p.a }, 60)));
    faces.hidden = !faces.children.length;
  }
  function fade(node, ms) { later(() => node.classList.add('out'), ms); later(() => node.remove(), ms + 600); }

  // ---------- incoming messages ----------
  function addComment(m) {
    if (!m) return;
    if (m.t === 'p') { pinText.textContent = String(m.x || ''); pinned.hidden = !pinText.textContent; return; }
    if (m.t === 'h') { bump(); return heart(); }
    if (m.t === 'j') return joinNotice(m);
    if (m.t === 'g') return giftEvent(m);
    chatRow(m);
  }
  function chatRow(m) {
    touch({ id: m.u, n: m.n, a: m.a });
    const n = sup.get(m.u) || 0;
    const row = h('div', { class: 'tt-c' },
      h('span', { class: 'tt-cav' }, avatar({ id: m.u, display_name: m.n, avatar_url: m.a }, 66)),
      h('div', { class: 'tt-cb' },
        h('div', { class: 'tt-cn' }, h('span', { class: 'tt-nm', dir: 'auto' }, String(m.n || '').slice(0, 30)), m.v ? svg(S.seal, 14) : null, n ? lvBadge(n) : null),
        h('div', { class: 'tt-ct', dir: 'auto' }, String(m.x || '').slice(0, 160))),
      isHost && m.commentId ? h('button', { class: 'tt-pin', type: 'button', onclick: () => onPin?.(m) }, 'تثبيت') : null);
    list.append(row); trim(list, 6); fade(row, 12000); refreshFaces();
  }
  function joinNotice(m) {
    if (!m.n) return;
    touch({ id: m.u, n: m.n, a: m.a });
    const row = h('div', { class: 'tt-j' }, h('i', null, '👋'), h('span', { dir: 'auto' }, 'انضم ' + String(m.n).slice(0, 30)));
    list.append(row); trim(list, 6); fade(row, 6000); refreshFaces();
  }
  const combos = new Map();
  function giftEvent(m) {
    touch({ id: m.u, n: m.n, a: m.a });
    sup.set(m.u, (sup.get(m.u) || 0) + 1); refreshFaces();
    const key = m.u + ':' + m.g;
    const code = String(m.g || '');
    const c = combos.get(key);
    if (c && c.el.isConnected) {
      c.n += 1; c.x.textContent = 'x' + c.n; c.x.classList.remove('pop'); void c.x.offsetWidth; c.x.classList.add('pop');
      clearTimeout(c.t); c.t = later(() => dropBanner(key), 4200);
    } else {
      const to = m.receiverId && m.receiverId !== host?.id && m.recipientName ? ' إلى ' + String(m.recipientName).slice(0, 24) : '';
      const x = h('span', { class: 'tt-gb-x pop' }, 'x1');
      const bn = h('div', { class: 'tt-gb' },
        h('div', { class: 'tt-gb-cap' },
          h('span', { class: 'tt-gb-av' }, avatar({ id: m.u, display_name: m.n, avatar_url: m.a }, 72)),
          h('div', { class: 'tt-gb-tx' }, h('b', { dir: 'auto' }, String(m.n || 'مستخدم').slice(0, 24)), h('small', { dir: 'auto' }, 'أرسل ' + String(m.giftName || EMOJI[code] || 'هدية').slice(0, 30) + to)),
          h('span', { class: 'tt-gb-art' }, giftArt(code, m.giftIcon))),
        x);
      const rec = { el: bn, x, n: 1, t: later(() => dropBanner(key), 4200) };
      combos.set(key, rec); gifts.append(bn);
      while (gifts.children.length > 3) { const first = gifts.firstChild; for (const [k, v] of combos) if (v.el === first) { clearTimeout(v.t); combos.delete(k); } first.remove(); }
    }
    bigFx(m, code);
  }
  function dropBanner(key) { const c = combos.get(key); if (!c) return; combos.delete(key); c.el.classList.add('out'); later(() => c.el.remove(), 450); }
  function bigFx(m, code) {
    const ring = () => h('i', { class: 'tt-ring' });
    const sparks = () => Array.from({ length: 6 }, (_, i) => { const s = h('b', { class: 'tt-sp' }, '✦'); s.style.setProperty('--a', (i * 60 + Math.random() * 30) + 'deg'); s.style.setProperty('--d', (62 + Math.random() * 40).toFixed(0) + 'px'); s.style.animationDelay = (i * 0.07).toFixed(2) + 's'; return s; });
    const body = code === 'rose' ? [h('img', { class: 'tt-fx-img', src: IMG('rose-big.png'), alt: '', draggable: 'false' }), ...sparks()]
      : code === 'lion' ? [ring(), h('img', { class: 'tt-fx-img lion', src: IMG('lion.png'), alt: '', draggable: 'false' }), ...sparks()]
      : [ring(), h('span', { class: 'tt-fx-e' }, m.giftIcon || EMOJI[code] || '🎁'), ...sparks()];
    const node = h('div', { class: 'tt-fx-i' }, ...body);
    fx.append(node); trim(fx, 2); later(() => node.remove(), 3000);
  }
  let hc = 0;
  function heart(variant) {
    const v = variant ?? (hc++ % 4);
    const e = h('span', { class: 'tt-h', html: heartSvg(v) });
    e.style.setProperty('--dx', (Math.random() * 36 - 18).toFixed(0) + 'px');
    e.style.setProperty('--sz', (24 + Math.random() * 10).toFixed(0) + 'px');
    e.style.animationDuration = (2.6 + Math.random() * 1.2).toFixed(1) + 's';
    heartsEl.append(e); later(() => e.remove(), 4200); trim(heartsEl, 30);
  }

  return {
    el: ui, addComment, heart,
    setViewers: (n) => { viewersEl.textContent = kfmt(n); },
    setHearts: (n) => { hearts = Math.max(hearts, +n || 0); paintSub(); },
    setFaces: (arr) => { explicitFaces = true; paintFaces(arr || []); },
    setTitle: (t) => { titleEl.textContent = String(t || ''); titleEl.hidden = !titleEl.textContent; },
    setRank: (n) => { rankNo = +n || 0; rankTxt.textContent = rankNo ? 'المرتبة ' + rankNo + ' في الساعة' : 'ترتيب الساعة'; },
  };
}
