// Live streaming: the host's phone sends one WebRTC stream to each viewer (peer-to-peer, signalling through Supabase `live_signals`).
// Comments / hearts / gifts travel over an RTCDataChannel (host <-> viewers), so no extra backend is needed.
// The host can stream the camera OR a still image picked from the gallery (cropped/edited, sent as a canvas video track + microphone).
// Target capacity: 100 viewers when the LiveKit SFU and backend admission limit are configured. P2P fallback remains capped at 6 to protect the host phone.
import { h, icon, avatar, toast, confirmBox, clear, sheet, verifiedBadge } from '../lib/dom.js';
import { sb, state, bus, rt, rtLive, beaconRpc, PROFILE_MINI } from '../api.js';
import { ICE_SERVERS, refreshIce } from '../config.js';
import { loadLK, lkToken, enc, dec } from '../lib/livekit.js';
import { buildLiveOverlay } from '../lib/live-overlay.js';
import { openRecorder } from './recorder.js';
import { requestCameraAccess } from './camera.js';

export const MAX_VIEWERS = 100;
// Direct peer-to-peer streaming is intentionally limited; scaling beyond this requires LiveKit SFU.
export const P2P_MAX_VIEWERS = 6;
let hostSession = null, watchSession = null;
const seen = new Set();
const fmt = (s) => { const m = Math.floor(s / 60), x = s % 60, hh = Math.floor(m / 60); return (hh ? hh + ':' + String(m % 60).padStart(2, '0') : String(m)) + ':' + String(x).padStart(2, '0'); };
const sendSig = (live_id, to_id, kind, payload) => sb.from('live_signals').insert({ live_id, from_id: state.me.id, to_id, kind, payload: payload ?? {} }).then(() => true).catch(() => false);
const badge = () => h('span', { class: 'live-badge' }, h('i'), 'LIVE');
const svg = (html, size = 22, fill = 'none') => h('span', { class: 'lx-svg', html: `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="${fill}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${html}</svg>` });
const SV = {
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M7.5 8a2.5 2.5 0 1 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 1 1 0 5"/>',
  crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14"/>',
  info: '<circle cx="12" cy="12" r="10" fill="currentColor" stroke="none"/><path d="M12 11v5M12 7.8h.01" stroke="#0a1230" stroke-width="2.2"/>',
  rotate: '<path d="M21 12a9 9 0 1 1-3-6.7M21 4v5h-5"/>',
  bars: '<path d="M5 20V11M12 20V4M19 20v-7" stroke-width="3.2"/>',
  pencil: '<path d="M4 17.5 3.6 21l3.5-.4L19 8.7a2.5 2.5 0 0 0-3.5-3.5zM14 6.7l3.3 3.3"/><path d="M10 22.5h11"/>',
  verified: '<path d="m12 1.5 2.6 1.9 3.2-.2 1 3 2.7 1.8-.9 3.1.9 3.1-2.7 1.8-1 3-3.2-.2L12 22.5l-2.6-1.9-3.2.2-1-3-2.7-1.8.9-3.1-.9-3.1 2.7-1.8 1-3 3.2.2z" fill="#2f8cff" stroke="none"/><path d="m8.2 12.2 2.6 2.6 5-5.4" stroke="#fff" stroke-width="2.4"/>',
  camera: '<rect x="1" y="1" width="22" height="22" rx="6" fill="#2f7cff" stroke="none"/><path d="M5.5 9h2.4l1.3-2h5.6l1.3 2h2.4a.8.8 0 0 1 .8.8v7.4a.8.8 0 0 1-.8.8H5.5a.8.8 0 0 1-.8-.8V9.8a.8.8 0 0 1 .8-.8z" fill="#fff" stroke="none"/><circle cx="12" cy="13.4" r="3" fill="#2f7cff" stroke="none"/><circle cx="12" cy="13.4" r="1.5" fill="#fff" stroke="none"/>',
  photo: '<circle cx="12" cy="12" r="11.5" fill="#2f7cff" stroke="none"/><circle cx="8.3" cy="8.6" r="1.6" fill="#fff" stroke="none"/><path d="M4.6 17.8 9 11.4l3.1 4.4 2.2-2.9 5.1 4.9z" fill="#fff" stroke="none"/>',
};
SV.x = '<path d="M18 6 6 18M6 6l12 12" stroke-width="2.4"/>';
SV.vdots = '<circle cx="12" cy="5" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="2" fill="currentColor" stroke="none"/>';
SV.eye = '<path d="M1.5 12S5.5 5 12 5s10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12z" stroke-width="2"/><circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/>';
SV.smile = '<circle cx="12" cy="12" r="10" stroke-width="2"/><path d="M8 14.2s1.6 2.6 4 2.6 4-2.6 4-2.6" stroke-width="2"/><circle cx="8.8" cy="9.6" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.2" cy="9.6" r="1.2" fill="currentColor" stroke="none"/>';
SV.fwd = '<path d="M21 11 14 4v4.5C8 9 4.5 12.5 3.5 19 6 15.5 9.5 14 14 14v4z" stroke-width="2"/>';
SV.giftw = '<path d="M3 8h18v4H3zM4.5 12h15v8a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1zM12 8v13" fill="currentColor" stroke="none"/><path d="M12 8c-1-3-2.5-4.5-4.2-4.5a2 2 0 0 0 0 4zM12 8c1-3 2.5-4.5 4.2-4.5a2 2 0 0 1 0 4z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 8v13" stroke="#232744" stroke-width="1.6"/>';
async function moderateLiveText(text, notify = true) {
  const allowed = await sb.rpc('moderate_comment_text', { p_text: text, p_notify: notify });
  if (!allowed && notify) toast('تم حظر تعليقك لمخالفته إرشادات المجتمع', 'err');
  return !!allowed;
}

const me = () => ({ u: state.me.id, n: state.me.display_name || state.me.username, a: state.me.avatar_url || null, v: !!state.me.is_verified });
const profCache = new Map();
async function profileOf(uid) {
  if (profCache.has(uid)) return profCache.get(uid);
  try { const p = await sb.from('profiles').select(PROFILE_MINI).eq('id', uid).one(); profCache.set(uid, p || null); return p || null; } catch { return null; }
}
let rankOk = true; // the hourly ranking RPC is optional: stop asking after the first failure
async function refreshRank(ov, hostId) {
  if (!rankOk || !ov) return;
  try { const rows = await sb.rpc('live_hour_rank'); if (!Array.isArray(rows)) throw new Error('x'); const r = rows.find((x) => x.host_id === hostId); ov.setRank(r ? r.rank : 0); } catch { rankOk = false; }
}
const shareLive = async (host, title, liveId) => {
  if (!liveId) return toast('ابدأ البث أولاً حتى تتمكن من مشاركة رابطه', 'err');
  const url = `https://m1711m17-hub.github.io/m17/live.html?id=${liveId}`;
  const text = `${host?.display_name || host?.username || 'مضيف'} في بث مباشر الآن على NEXORA${title ? ' — ' + title : ''}`;
  sheet('مشاركة البث المباشر', async (body, close) => {
    const external = h('button', { class: 'btn primary', type: 'button', style: 'width:100%;margin-bottom:12px', onclick: async () => {
      try { if (navigator.share) { await navigator.share({ title: 'بث مباشر على NEXORA', text, url }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
      try { await navigator.clipboard.writeText(text + '\n' + url); toast('تم نسخ رابط البث'); } catch { toast(url); }
    } }, icon('share', 18), ' مشاركة الرابط خارج NEXORA');
    const q = h('input', { class: 'lx-search', placeholder: 'ابحث عن شخص داخل NEXORA...' });
    const note = h('textarea', { class: 'input', rows: 2, placeholder: 'اكتب رسالة اختيارية مثل: فوت هون وشاهد البث...', style: 'width:100%;resize:vertical;margin:10px 0' });
    const list = h('div', { class: 'lx-plist lx-share-friends' });
    const send = h('button', { class: 'btn primary', type: 'button', disabled: true, style: 'width:100%;margin-top:12px' }, 'حدد الأصدقاء أولاً');
    const chosen = new Map(); let people = [];
    const paint = () => {
      const term = q.value.trim().toLowerCase();
      const shown = people.filter(p => !term || String(p.display_name || '').toLowerCase().includes(term) || String(p.username || '').toLowerCase().includes(term));
      clear(list);
      if (!shown.length) list.append(h('div', { class: 'muted lx-share-empty' }, people.length ? 'لا توجد نتائج مطابقة' : 'لا يوجد أصدقاء حالياً'));
      for (const p of shown) {
        const selected = chosen.has(p.id);
        list.append(h('button', { class: 'lx-share-friend' + (selected ? ' on' : ''), type: 'button', 'aria-label': p.display_name || p.username || 'صديق', onclick: () => { selected ? chosen.delete(p.id) : chosen.set(p.id, p); paint(); } },
          h('span', { class: 'lx-share-avatar' }, avatar(p, 48), selected ? h('i', { class: 'lx-share-check' }, icon('check', 12)) : null),
          h('b', null, p.display_name || p.username || 'صديق')));
      }
      send.disabled = !chosen.size;
      send.textContent = chosen.size ? `إرسال إلى ${chosen.size}` : 'حدد الأصدقاء أولاً';
    };
    q.addEventListener('input', paint);
    body.append(external, h('div', { class: 'muted', style: 'margin:4px 0 8px' }, 'أصدقاؤك على NEXORA'), q, list, note, send);
    try {
      const [following, followers] = await Promise.all([
        sb.from('follows').select('following_id').eq('follower_id', state.me.id).limit(500),
        sb.from('follows').select('follower_id').eq('following_id', state.me.id).limit(500)
      ]);
      const followerIds = new Set((followers || []).map(x => x.follower_id));
      const friendIds = [...new Set((following || []).map(x => x.following_id).filter(id => id && id !== state.me.id && followerIds.has(id)))];
      people = friendIds.length ? await sb.from('profiles').select(PROFILE_MINI).in('id', friendIds) : [];
      paint();
    } catch { clear(list).append(h('div', { class: 'muted' }, 'تعذّر تحميل الأصدقاء')); }
    send.onclick = async () => {
      if (!chosen.size) return;
      send.disabled = true; send.textContent = 'جارٍ الإرسال...';
      const hostId = host?.id || state.me.id;
      const hostName = host?.display_name || host?.username || state.me.display_name || state.me.username || 'مضيف';
      const hostAvatar = host?.avatar_url || state.me.avatar_url || '';
      const message = 'NEXORA_LIVE|' + liveId + '|' + hostId + '|' + encodeURIComponent(hostName) + '|' + encodeURIComponent(hostAvatar) + (note.value.trim() ? '\n' + note.value.trim() : '');
      let ok = 0, bad = 0;
      for (const p of chosen.values()) {
        try { await sb.from('messages').insert({ sender_id: state.me.id, receiver_id: p.id, body: message }); ok++; }
        catch { bad++; }
      }
      close();
      toast(bad ? `تم إرسال البث إلى ${ok} وفشل ${bad}` : `تم إرسال البث إلى ${ok} مستخدم`, bad ? 'err' : undefined);
    };
  }, { full: true });
  // Keep the share sheet compact: exactly 45% of the visible screen height.
  const shareSheet = document.querySelector('.sheet-back:last-child .sheet');
  if (shareSheet) { shareSheet.classList.add('lx-share-sheet'); shareSheet.style.height = '45dvh'; shareSheet.style.maxHeight = '45dvh'; shareSheet.style.minHeight = '45dvh'; }
};

// ============ image editor (crop / zoom / rotate / brightness) ============
const OW = 720, OH = 1280;
function renderImage(ctx, img, p, W, H) {
  ctx.save(); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const rot = p.rot % 2 === 1, iw = rot ? img.naturalHeight : img.naturalWidth, ih = rot ? img.naturalWidth : img.naturalHeight;
  const k = Math.max(W / iw, H / ih) * p.zoom, f = W / OW;
  ctx.translate(W / 2 + p.ox * f, H / 2 + p.oy * f); ctx.rotate(p.rot * Math.PI / 2); ctx.scale(k, k);
  ctx.filter = `brightness(${p.bright}) contrast(${p.contrast})`;
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2); ctx.restore();
}
function editImage(img, params) {
  return new Promise((resolve) => {
    const p = { ...params }; const vw = Math.min(Math.round(innerWidth * 0.78), 340), vh = Math.round(vw * OH / OW);
    const cv = h('canvas', { class: 'lx-ed-cv', width: vw, height: vh }); cv.style.width = vw + 'px'; cv.style.height = vh + 'px'; const ctx = cv.getContext('2d');
    const draw = () => renderImage(ctx, img, p, vw, vh);
    const ptrs = new Map(); let d0 = 0, z0 = 1;
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); z0 = p.zoom; } });
    cv.addEventListener('pointermove', (e) => {
      if (!ptrs.has(e.pointerId)) return; const old = ptrs.get(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 1) { p.ox += (e.clientX - old[0]) * OW / vw; p.oy += (e.clientY - old[1]) * OW / vw; }
      else if (ptrs.size === 2 && d0) { const [a, b] = [...ptrs.values()]; p.zoom = Math.min(5, Math.max(1, z0 * Math.hypot(a[0] - b[0], a[1] - b[1]) / d0)); zoom.value = p.zoom; }
      draw();
    });
    const up = (e) => { ptrs.delete(e.pointerId); d0 = 0; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    const slider = (label, key, min, max, step) => { const i = h('input', { type: 'range', min, max, step, value: p[key], oninput: () => { p[key] = +i.value; draw(); } }); return [h('label', { class: 'lx-ed-l' }, label, i), i]; };
    const [zl, zoom] = slider('التكبير', 'zoom', 1, 5, 0.01), [bl] = slider('السطوع', 'bright', 0.5, 1.6, 0.01), [cl] = slider('التباين', 'contrast', 0.6, 1.6, 0.01);
    const back = h('div', { class: 'lx-ed' }, h('div', { class: 'lx-ed-box' }, h('div', { class: 'lx-ed-h' }, h('b', null, 'تعديل الصورة'), h('span', { class: 'small' }, 'اسحب للتحريك · قرّب بإصبعين')), cv, zl, bl, cl,
      h('div', { class: 'lx-ed-btns' },
        h('button', { class: 'btn ghost', type: 'button', onclick: () => { p.rot = (p.rot + 1) % 4; p.ox = p.oy = 0; draw(); } }, svg(SV.rotate, 18), ' تدوير'),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => { Object.assign(p, { zoom: 1, ox: 0, oy: 0, bright: 1, contrast: 1 }); zoom.value = 1; back.querySelectorAll('input').forEach((i, n) => { i.value = [1, 1, 1][n]; }); draw(); } }, 'إعادة'),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => { back.remove(); resolve(null); } }, 'إلغاء'),
        h('button', { class: 'btn primary', type: 'button', onclick: () => { back.remove(); resolve(p); } }, 'تم'))));
    document.body.append(back); draw();
  });
}
const pickImage = () => new Promise((resolve) => {
  const inp = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' } }); document.body.append(inp);
  let done = false; const fin = (v) => { if (done) return; done = true; inp.remove(); resolve(v); };
  inp.addEventListener('change', async () => {
    const f = inp.files?.[0]; if (!f) return fin(null);
    const url = URL.createObjectURL(f); const img = new Image(); img.src = url;
    try { await img.decode(); fin({ img, url }); } catch { URL.revokeObjectURL(url); toast('تعذّر فتح الصورة', 'err'); fin(null); }
  });
  inp.addEventListener('cancel', () => fin(null)); inp.click();
});
let voiceAv = null, voiceAvUrl = null, voiceGuests = [];
const bmpCache = new Map();
async function loadBitmap(url) {
  if (!url) return null; if (bmpCache.has(url)) return bmpCache.get(url);
  try { const r = await fetch(url, { mode: 'cors' }); const b = await createImageBitmap(await r.blob()); bmpCache.set(url, b); return b; } catch { return null; }
}
async function loadVoiceAvatar(url) { voiceAvUrl = url; voiceAv = await loadBitmap(url); return !!voiceAv; }
// Voice room: a 3x3 grid of seats; the host sits in the first seat (top-right) with the profile photo, invited guests take the next seats.
function renderVoice(ctx, W, H) {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const d = W * 0.18, xs = [0.775, 0.5, 0.225];
  const initial = (n) => [...(n || '?')][0].toUpperCase();
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const i = r * 3 + c, x = xs[c] * W, y = H * 0.25 + r * W * 0.245;
    const who = i === 0 ? { bmp: voiceAv, n: state.me?.display_name || state.me?.username } : voiceGuests[i - 1];
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, d / 2, 0, 7); ctx.clip();
    if (who?.bmp) { const k = Math.max(d / who.bmp.width, d / who.bmp.height); ctx.drawImage(who.bmp, x - who.bmp.width * k / 2, y - who.bmp.height * k / 2, who.bmp.width * k, who.bmp.height * k); }
    else if (who) { const g = ctx.createLinearGradient(x - d / 2, y - d / 2, x + d / 2, y + d / 2); g.addColorStop(0, '#00c6ff'); g.addColorStop(1, '#7b5cff'); ctx.fillStyle = g; ctx.fillRect(x - d / 2, y - d / 2, d, d); ctx.fillStyle = '#fff'; ctx.font = `bold ${d * 0.45}px system-ui, 'Noto Sans Arabic', Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(initial(who.n), x, y + 2); }
    else { ctx.fillStyle = '#2a2a2a'; ctx.fillRect(x - d / 2, y - d / 2, d, d); ctx.fillStyle = '#4d4d4d'; ctx.beginPath(); ctx.arc(x, y - d * 0.1, d * 0.17, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(x, y + d * 0.42, d * 0.34, d * 0.3, 0, 0, 7); ctx.fill(); }
    ctx.restore();
  }
}

// ============ invites (broadcast on a per-user realtime channel; no DB changes) ============
let invOn = false; const seenInv = new Set();
export function initInvites() {
  if (invOn || !rt || !state.me) return; invOn = true;
  rt.channel('nx-live-' + state.me.id).onBroadcast('invite', onInvite).subscribe();
}
function sendInviteTo(p, liveId, title) {
  if (!rt || !state.me || !p?.id) return toast('تعذّر إرسال الدعوة (لا يوجد اتصال)', 'err');
  const payload = { liveId, hostId: state.me.id, n: state.me.display_name || state.me.username, a: state.me.avatar_url || null, title: title || '' };
  const ch = rt.channel('nx-live-' + p.id); const fire = () => { try { ch.broadcast('invite', payload); } catch {} };
  ch.onJoin(() => { fire(); setTimeout(fire, 1500); setTimeout(() => { try { ch.unsubscribe(); } catch {} }, 5000); }); ch.subscribe();
}
function onInvite(p) {
  if (!p?.hostId || p.hostId === state.me?.id || hostSession) return; const key = p.hostId + ':' + p.liveId; if (seenInv.has(key)) return; seenInv.add(key);
  if (watchSession && watchSession.hostId !== p.hostId) return;
  const close = () => back.remove();
  const back = h('div', { class: 'lx-inv-back' }, h('div', { class: 'lx-inv' }, avatar({ display_name: p.n, avatar_url: p.a }, 84), h('b', null, 'دعوة للانضمام للبث'), h('p', null, `${p.n || 'مضيف'} يدعوك للانضمام إلى بثه المباشر والتحدث معه بالصوت`),
    h('div', { class: 'lx-inv-btns' }, h('button', { class: 'btn primary', type: 'button', onclick: () => { close(); joinAsGuest(p); } }, 'انضمام'), h('button', { class: 'btn ghost', type: 'button', onclick: close }, 'رفض'))));
  document.body.append(back); setTimeout(close, 45000);
}
async function joinAsGuest(p) {
  if (watchSession) { if (watchSession.hostId === p.hostId) watchSession.sendAccept?.(); return; }
  try { const l = ((await sb.rpc('live_now')) || []).find((x) => x.host_id === p.hostId); if (!l) return toast('انتهى هذا البث', 'err'); const pr = await sb.from('profiles').select(PROFILE_MINI).eq('id', p.hostId).one(); openWatch(l, pr, { guest: true }); } catch (e) { toast(e.message, 'err'); }
}
// followers picker (only followers can watch/join, so they are the people you can invite)
function pickPeople(sent, onPick) {
  sheet('إرسال دعوة', async (body) => {
    const q = h('input', { class: 'lx-search', placeholder: 'ابحث بالاسم...' }); const list = h('div', { class: 'lx-plist' }, h('div', { class: 'muted' }, 'جارٍ التحميل...')); body.append(q, list);
    let rows = []; try { rows = (await sb.from('follows').select(`follower_id,p:profiles!follows_follower_id_fkey(${PROFILE_MINI})`).eq('following_id', state.me.id).limit(200)).map((r) => r.p).filter(Boolean); } catch {}
    const paint = () => { const t = q.value.trim().toLowerCase(); clear(list); const f = rows.filter((p) => !t || (p.display_name || '').toLowerCase().includes(t) || (p.username || '').toLowerCase().includes(t)); if (!f.length) list.append(h('div', { class: 'muted' }, rows.length ? 'لا نتائج' : 'لا يوجد متابعون لدعوتهم بعد'));
      for (const p of f) { const b = h('button', { class: 'btn ' + (sent.has(p.id) ? 'ghost' : 'primary') + ' lx-pb', type: 'button', onclick: () => { if (sent.has(p.id)) return; sent.add(p.id); onPick(p); paint(); } }, sent.has(p.id) ? 'تم ✓' : 'دعوة'); list.append(h('div', { class: 'lx-prow' }, avatar(p, 44), h('div', { class: 'lx-pn' }, h('b', null, p.display_name || p.username), h('span', null, '@' + p.username)), b)); } };
    q.addEventListener('input', paint); paint();
  });
}
const newParams = () => ({ zoom: 1, ox: 0, oy: 0, rot: 0, bright: 1, contrast: 1 });

// ============ HOST ============
function openLiveInner() {
  if (hostSession || watchSession) return toast('أنت داخل بث مباشر حالياً', 'err');
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) return toast('البث المباشر غير مدعوم على هذا الجهاز', 'err');
  const s = hostSession = { id: null, stream: null, facing: 'user', muted: false, peers: new Map(), timers: [], t0: 0, ended: false, lastSig: 0, mode: 'camera', opts: { comments: true, gifts: true }, audience: 'public', guests: new Map(), queue: [], sentInv: new Set(), actx: null, img: null, imgUrl: null, params: newParams(), canvas: null, ov: null };
  const preview = h('video', { class: 'lv-video', playsinline: true, autoplay: true }); preview.muted = true; preview.volume = 0;
  const msg = h('div', { class: 'lv-msg', hidden: true });
  const title = h('input', { class: 'lt-title', placeholder: 'اكتب عنوان البث...', maxlength: 60 });
  const startBtn = h('button', { class: 'lt-start', type: 'button', onclick: () => start() }, 'بدء LIVE');
  const bgc = h('canvas', { class: 'lv-video lt-bg', width: 360, height: 640 });
  const go = (hash) => { requestClose(true); location.hash = hash; };
  const tip = h('div', { class: 'lt-tip' }, h('button', { class: 'lt-tx', type: 'button', onclick: () => tip.remove() }, svg(SV.x, 14)), h('div', { class: 'lt-tip-t' }, h('b', null, 'انشر أحدث لحظاتك البارزة'), h('span', null, 'ساعد المشاهدين الجدد على اكتشافك..')), h('span', { class: 'lt-spark' }, svg('<path d="M12 2c.6 5 2.4 8 8 10-5.6 2-7.4 5-8 10-.6-5-2.4-8-8-10 5.6-2 7.4-5 8-10z" fill="currentColor" stroke="none"/>', 30)));
  const tools = h('div', { class: 'lt-tools' });
  const modes = h('div', { class: 'lt-modes' });
  const tabs = h('div', { class: 'lt-tabs' },
    h('button', { type: 'button', onclick: async () => {
      // Request Android camera/microphone permissions while the LIVE screen is still mounted.
      // Some Android WebViews can recreate the activity when the native permission dialog opens.
      try { await requestCameraAccess(); }
      catch (e) { toast(e?.message || 'تعذّر الحصول على صلاحية الكاميرا', 'err'); return; }
      if (s.id) {
        const ok = await confirmBox('سيتم إيقاف البث الحالي قبل فتح الكاميرا. هل تريد المتابعة؟', 'فتح الكاميرا', true);
        if (!ok) return;
        try { await sb.rpc('end_live', { p_id: s.id }); } catch {}
      }
      finish();
      // Release the LIVE camera before the recorder requests it again.
      await new Promise((resolve) => setTimeout(resolve, 350));
      try { openRecorder({ onLive: () => openLive() }); }
      catch (e) {
        toast(e?.message || 'تعذّر فتح شاشة التصوير', 'err');
        openLive();
      }
    } }, 'الكاميرا'),
    h('button', { class: 'on', type: 'button' }, 'LIVE'));
  const setup = h('div', { class: 'lt-setup' },
    h('div', { class: 'lt-top' }, h('button', { class: 'lt-c', type: 'button', 'aria-label': 'الرئيسية', onclick: () => go('#/home') }, icon('home', 20)), h('button', { class: 'lt-c', type: 'button', 'aria-label': 'إرشادات', onclick: () => toast('بث آمن: لا تبث محتوى مخالفاً للقواعد.') }, icon('shield', 20)), h('span', { class: 'lt-sp' }), h('button', { class: 'lt-xx', type: 'button', 'aria-label': 'إغلاق', onclick: () => requestClose(true) }, svg(SV.x, 28))),
    tip, h('span', { class: 'lt-grow' }), tools,
    h('div', { class: 'lt-card' }, h('div', { class: 'lt-row' }, h('span', { class: 'lt-av' }, avatar(state.me, 40)), title), startBtn),
    modes, tabs, h('i', { class: 'lt-home' }));
  const el = h('div', { class: 'live-screen lx-screen', role: 'dialog' }, preview, bgc, msg, setup);
  s.ui = { el, preview }; document.body.append(el); el.addEventListener('m17:back', () => requestClose());

  const mkTool = (ico, label, fn, on) => h('button', { class: 'lt-tool' + (on ? ' on' : ''), type: 'button', onclick: fn }, icon(ico, 26), h('span', null, label));
  function paintOpts() {
    clear(tools).append(
      s.mode === 'camera' ? mkTool('flip', 'قلب', () => flip()) : null,
      s.mode === 'image' ? mkTool('image', s.img ? 'تغيير الصورة' : 'اختيار صورة', () => chooseImage()) : null,
      s.mode === 'image' && s.img ? mkTool('edit', 'تعديل', () => editCurrent()) : null,
      mkTool(s.muted ? 'micoff' : 'mic', s.muted ? 'مكتوم' : 'الصوت', () => { s.muted = !s.muted; s.stream?.getAudioTracks().forEach((t) => (t.enabled = !s.muted)); paintOpts(); }, s.muted),
      mkTool('users', 'دعوة', () => openInvite()),
      mkTool('share', 'مشاركة', () => shareLive(state.me, title.value.trim(), s.id)),
      mkTool('settings', 'الإعدادات', () => sheet('إعدادات البث', (body) => {
        for (const [k, lbl] of [['comments', 'السماح بالتعليقات'], ['gifts', 'السماح بالهدايا']]) {
          const cb = h('input', { type: 'checkbox', checked: s.opts[k], onchange: () => { s.opts[k] = cb.checked; } });
          body.append(h('label', { class: 'lt-set' }, h('span', null, lbl), cb));
        }
        body.append(h('div', { class: 'lt-set' }, h('b', null, 'خصوصية البث')));
        for (const [v, lbl] of [['public', 'عام — يظهر للجميع'], ['followers', 'للمتابعين فقط']]) {
          body.append(h('button', { class: 'lx-menu-row' + (s.audience === v ? ' active' : ''), type: 'button', onclick: () => { s.audience = v; toast('خصوصية البث: ' + lbl); } }, (s.audience === v ? '✓ ' : '') + lbl));
        }
      })));
    const M = [['camera', 'الكاميرا', 'camera'], ['image', 'صورة من الاستديو', 'image'], ['voice', 'دردشة صوتية', 'phone']];
    clear(modes).append(...M.map(([k, t, ic]) => h('button', { class: 'lt-m' + (s.mode === k ? ' on' : ''), type: 'button', onclick: () => setMode(k) }, icon(ic, 16), ' ', t)));
  }
  function paintThumb() {
    const cam = s.mode === 'camera';
    preview.style.display = cam ? '' : 'none'; bgc.style.display = cam ? 'none' : '';
    if (cam) { if (s.stream) { preview.srcObject = s.stream; preview.classList.toggle('mirror', s.facing === 'user'); preview.play?.().catch(() => {}); } return; }
    const ctx = bgc.getContext('2d');
    if (s.mode === 'image' && s.img) renderImage(ctx, s.img, s.params, 360, 640); else renderVoice(ctx, 360, 640);
    if (s.mode === 'image') paintOpts();
  }
  function clearImage() { if (s.imgUrl) URL.revokeObjectURL(s.imgUrl); s.img = s.imgUrl = null; s.params = newParams(); paintThumb(); }
  async function chooseImage() {
    const r = await pickImage(); if (!r) return; if (s.imgUrl) URL.revokeObjectURL(s.imgUrl);
    s.img = r.img; s.imgUrl = r.url; s.params = newParams(); paintThumb();
  }
  async function editCurrent() { if (!s.img) return; const p = await editImage(s.img, s.params); if (p) { s.params = p; paintThumb(); redraw(); } }
  async function setMode(m) {
    s.mode = m; msg.hidden = true; startBtn.disabled = false;
    if (m === 'camera') { paintOpts(); await cam(); paintThumb(); }
    else { s.stream?.getTracks().forEach((t) => t.stop()); s.stream = null; preview.srcObject = null; paintOpts(); paintThumb(); if (m === 'image' && !s.img) chooseImage(); if (m === 'voice') loadVoiceAvatar(state.me?.avatar_url).then((ok) => { if (ok && s.mode === 'voice') paintThumb(); }); }
  }
  async function cam() {
    try {
      // Validate both Android runtime permissions before requesting camera + microphone.
      await requestCameraAccess({ audio: true });
      s.stream?.getTracks().forEach((t) => t.stop());
      s.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: s.facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } }, audio: { echoCancellation: true, noiseSuppression: true } });
      if (s.ended || s.mode !== 'camera') { s.stream.getTracks().forEach((t) => t.stop()); s.stream = null; return; }
      if (!s.stream.getVideoTracks().length) throw new Error('لم يتم العثور على مسار فيديو من الكاميرا.');
      s.stream.getAudioTracks().forEach((t) => (t.enabled = !s.muted));
    } catch (e) {
      s.stream?.getTracks().forEach((t) => t.stop());
      s.stream = null;
      startBtn.disabled = true;
      toast(e?.message || (e?.name === 'NotAllowedError'
        ? 'لم تُمنح صلاحية الكاميرا أو الميكروفون. فعّل الصلاحيات من إعدادات التطبيق.'
        : 'تعذّر تشغيل الكاميرا. تحقق من الصلاحيات وأغلق التطبيقات التي تستخدمها.'), 'err');
    }
  }
  async function flip() {
    if (s.mode !== 'camera' || !s.stream) return;
    const old = s.facing; s.facing = old === 'user' ? 'environment' : 'user';
    let ns = null;
    try {
      ns = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: s.facing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      const nt = ns.getVideoTracks()[0];
      if (!nt) throw new Error('لم يتم العثور على الكاميرا المطلوبة.');
      const ot = s.stream.getVideoTracks()[0];
      for (const p of s.peers.values()) {
        const snd = p.pc.getSenders().find((x) => x.track?.kind === 'video' || x.__v);
        if (snd) await snd.replaceTrack(nt);
      }
      if (ot) { s.stream.removeTrack(ot); ot.stop(); }
      s.stream.addTrack(nt);
      lkSwap('video', nt);
      preview.srcObject = s.stream;
      preview.classList.toggle('mirror', s.facing === 'user');
    } catch (e) {
      ns?.getTracks().forEach((t) => t.stop());
      s.facing = old;
      toast(e?.message || 'تعذّر تبديل الكاميرا. تحقق من صلاحية الكاميرا.', 'err');
    }
  }
  const redraw = () => { if (!s.canvas) return; if (s.mode === 'image' && s.img) renderImage(s.canvas.getContext('2d'), s.img, s.params, OW, OH); else renderVoice(s.canvas.getContext('2d'), OW, OH); };

  async function buildStream() {
    if (s.mode === 'camera') { if (!s.stream) await cam(); if (!s.stream) throw new Error('الكاميرا غير جاهزة'); return s.stream; }
    if (s.mode === 'image' && !s.img) { await chooseImage(); if (!s.img) throw new Error('اختر صورة للبث أولاً'); }
    if (s.mode === 'voice') await Promise.race([loadVoiceAvatar(state.me?.avatar_url), new Promise((r) => setTimeout(r, 2500))]);
    s.canvas = h('canvas', { width: OW, height: OH }); redraw();
    s.timers.push(setInterval(redraw, 200)); // keeps frames flowing for new viewers
    const out = new MediaStream(); out.addTrack(s.canvas.captureStream(15).getVideoTracks()[0]);
    try { const a = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); a.getAudioTracks().forEach((t) => { t.enabled = !s.muted; out.addTrack(t); }); }
    catch { toast('لا توجد صلاحية للميكروفون — سيكون البث بدون صوت', 'err'); }
    s.stream = out; return out;
  }
  async function start() {
    try { const AC0 = window.AudioContext || window.webkitAudioContext; s.preActx = new AC0(); s.preActx.resume?.(); } catch {} // created inside the tap so Android lets it run
    startBtn.disabled = true;
    await refreshIce(2500);
    try { await buildStream(); } catch (e) { startBtn.disabled = false; return toast(e.message || 'تعذّر تجهيز البث', 'err'); }
    try {
      const r = await sb.rpc('start_live', { p_title: title.value.trim(), p_audience: s.audience });
      if (!r?.ok) throw new Error('تعذّر بدء البث');
      s.id = r.id; s.t0 = Date.now(); s.title = title.value.trim();
    } catch (e) { startBtn.disabled = false; return toast(e.message, 'err'); }
    setupAudio(); lkHostStart();
    setup.hidden = true; bgc.style.display = 'none'; preview.style.display = ''; preview.srcObject = s.stream; preview.classList.toggle('mirror', s.mode === 'camera' && s.facing === 'user'); preview.classList.toggle('cover', true); preview.play?.().catch(() => {});
    const ov = s.ov = buildLiveOverlay({
      host: state.me, isHost: true, liveId: s.id, startedAt: s.t0, onClose: () => requestClose(), onShare: () => shareLive(state.me, s.title, s.id), onInvite: () => openInvite(),
      onSend: async (m) => { if (m.t === 'c' && !(await moderateLiveText(m.x, true))) return; if (m.t === 'h') sb.rpc('live_hearts', { p_id: s.id, p_n: 1 }).catch(() => {}); const full = { ...m, ...me() }; if (m.t === 'g') { try { if (!m.receiverId || m.receiverId === state.me.id) throw new Error('اختر مشاهداً من الموجودين في البث'); const tx = await sb.rpc('send_nexora_gift', { p_receiver_id: m.receiverId, p_gift_id: m.giftId, p_quantity: m.quantity || 1, p_live_id: s.id }); if (!tx?.ok) throw new Error(tx?.message || 'تعذّر إرسال الهدية'); full.giftTransactionId = tx.transaction_id; full.diamondsSpent = tx.diamonds_spent; full.receiverId = m.receiverId; full.recipientName = m.recipientName; ov.addComment(full); broadcast(full); toast('تم إرسال الهدية إلى ' + (m.recipientName || 'المشاهد')); return; } catch (e) { toast(e.message || 'تعذّر إرسال الهدية', 'err'); return; } } if (m.t === 'c') { try { full.commentId = await sb.rpc('live_comment', { p_id: s.id, p_body: m.x }); } catch (e) { return toast(e.message || 'تعذّر حفظ التعليق', 'err'); } } ov.addComment(full); broadcast(full); },
      onPin: async (m) => { try { await sb.rpc('pin_live_comment', { p_live_id: s.id, p_comment_id: m?.commentId ?? null }); const pin = { t: 'p', x: m?.x || '' }; ov.addComment(pin); broadcast(pin); toast(m ? 'تم تثبيت التعليق' : 'تم إلغاء التثبيت'); } catch (e) { toast(e.message || 'تعذّر تثبيت التعليق', 'err'); } },
      menuItems: () => [
        s.mode === 'camera' ? { label: 'تبديل الكاميرا', run: flip } : s.mode === 'voice' ? null : { label: 'تغيير الصورة', run: async () => { const r = await pickImage(); if (r) { s.img = r.img; s.params = newParams(); redraw(); const p = await editImage(s.img, s.params); if (p) { s.params = p; redraw(); } } } },
        s.mode === 'image' && s.img ? { label: 'تعديل الصورة', run: async () => { const p = await editImage(s.img, s.params); if (p) { s.params = p; redraw(); } } } : null,
        { label: 'إرسال دعوة', run: () => openInvite() },
        ...[...s.guests].map(([uid, g]) => ({ label: 'إنهاء حديث ' + g.prof.n, run: () => endGuest(uid) })),
        { label: s.muted ? 'تشغيل الميكروفون' : 'كتم الميكروفون', run: () => { s.muted = !s.muted; s.stream?.getAudioTracks().forEach((t) => (t.enabled = !s.muted)); toast(s.muted ? 'تم كتم الميكروفون' : 'تم تشغيل الميكروفون'); } },
      ].filter(Boolean),
    });
    el.append(ov.el); el.classList.add('live-on', 'tt-screen'); ov.setTitle(s.title);
    for (const p of s.queue.splice(0)) sendInviteTo(p, s.id, s.title);
    s.timers.push(setInterval(ping, 8000)); s.timers.push(setInterval(() => refreshRank(s.ov, state.me.id), 60000)); refreshRank(s.ov, state.me.id); s.timers.push(setInterval(pollSig, 2000)); ping(); toast('بدأ البث المباشر 🔴');
  }
  // ---- guests (invited people who talk with you): their mic is mixed into the broadcast audio ----
  // ---- SFU (LiveKit): the host publishes once; unlimited viewers subscribe. Falls back to P2P when unavailable. ----
  async function lkHostStart() {
    const LK = await loadLK();
    if (!LK) { toast('ميزة البث الموسّع غير جاهزة؛ البث الحالي محدود بـ6 مشاهدين.', 'err'); return; }
    try {
      const t = await lkToken(s.id, 'host');
      if (!t?.ok || s.ended) { if (!s.ended) toast('تعذّر تفعيل البث الموسّع؛ البث الحالي محدود بـ6 مشاهدين.', 'err'); return; }
      const room = new LK.Room({ dynacast: true });
      room.on(LK.RoomEvent.DataReceived, (payload, part) => { try { chatFrom(part?.identity, JSON.parse(dec(payload))); } catch {} });
      room.on(LK.RoomEvent.ParticipantConnected, (part) => { announceJoin(part?.identity); });
      await room.connect(t.url, t.token);
      if (s.ended) { room.disconnect(); return; }
      s.lk = { room, LK };
      const [v, a] = sendTracks();
      if (v) await room.localParticipant.publishTrack(v, { source: LK.Track.Source.Camera, videoEncoding: { maxBitrate: 1500000, maxFramerate: 30 } });
      if (a) await room.localParticipant.publishTrack(a, { source: LK.Track.Source.Microphone });
      await sb.rpc('set_live_lk', { p_id: s.id, p_on: true });
    } catch { try { s.lk?.room.disconnect(); } catch {} s.lk = null; if (!s.ended) toast('تعذّر اتصال LiveKit؛ البث الحالي محدود بـ6 مشاهدين.', 'err'); }
  }
  function lkSwap(kind, track) {
    try { const pub = [...s.lk.room.localParticipant.trackPublications.values()].find((x) => x.kind === kind); pub?.track?.replaceTrack(track); } catch {}
  }
  function useRawAudio() {
    s.mixTrack = null; try { s.actx?.close(); } catch {} s.actx = null;
    const raw = s.stream?.getAudioTracks()[0]; if (!raw) return;
    lkSwap('audio', raw);
    for (const p of s.peers.values()) { try { const snd = p.pc.getSenders().find((x) => x.track?.kind === 'audio' || x.__a); if (snd) snd.replaceTrack(raw); } catch {} }
  }
  function sendTracks() { const v = s.stream.getVideoTracks()[0], a = s.mixTrack || s.stream.getAudioTracks()[0]; return [v, a].filter(Boolean); }
  function setupAudio() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext; s.actx = s.preActx || new AC(); s.actx.resume?.(); s.mixDest = s.actx.createMediaStreamDestination(); s.mixTrack = s.mixDest.stream.getAudioTracks()[0];
      const at = s.stream.getAudioTracks(); s.hostSrc = at.length ? s.actx.createMediaStreamSource(new MediaStream([at[0]])) : null; rewire();
      // safety net: if the audio engine cannot run on this device, send the raw microphone track instead of silence
      setTimeout(() => { if (s.ended || !s.actx || s.actx.state === 'running' || s.guests.size) return; useRawAudio(); }, 1800);
    } catch { useRawAudio(); }
  }
  function rewire() {
    if (!s.actx) return; const hs = s.hostSrc;
    try { hs?.disconnect(); } catch {} for (const g of s.guests.values()) { try { g.src?.disconnect(); } catch {} }
    hs?.connect(s.mixDest);
    for (const g of s.guests.values()) { if (g.src) { g.src.connect(s.mixDest); g.src.connect(s.actx.destination); } }
    for (const [uid, g] of s.guests) { hs?.connect(g.dest); for (const [u2, g2] of s.guests) if (u2 !== uid && g2.src) g2.src.connect(g.dest); }
  }
  const seatsUpdate = () => { voiceGuests = [...s.guests.values()].map((g) => ({ bmp: g.bmp, n: g.prof.n })); redraw(); };
  async function renego(p) { const offer = await p.pc.createOffer(); await p.pc.setLocalDescription(offer); if (p.dc?.readyState === 'open') p.dc.send(JSON.stringify({ t: 'off', sdp: offer.sdp })); }
  async function startGuest(uid, m) {
    const p = s.peers.get(uid); if (!p || !s.actx || s.guests.has(uid)) return; if (s.guests.size >= 3) { try { p.dc.send(JSON.stringify({ t: 'full' })); } catch {} return; }
    const tr = p.pc.getTransceivers().find((t) => t.sender?.track?.kind === 'audio'); if (!tr) return;
    const prof = { n: String(m.n || 'ضيف').slice(0, 30), a: typeof m.a === 'string' && m.a.startsWith('http') ? m.a : null };
    const g = { tr, prof, src: null, dest: s.actx.createMediaStreamDestination(), bmp: null, el: null }; s.guests.set(uid, g);
    try { rewire(); await tr.sender.replaceTrack(g.dest.stream.getAudioTracks()[0]); tr.direction = 'sendrecv'; await renego(p); } catch { s.guests.delete(uid); return toast('تعذّر ضم الضيف', 'err'); }
    toast(prof.n + ' انضم للحديث 🎙️'); seatsUpdate(); loadBitmap(prof.a).then((b) => { g.bmp = b; seatsUpdate(); });
  }
  async function gotAnswer(uid, m) {
    const p = s.peers.get(uid), g = s.guests.get(uid); if (!p) return;
    try {
      await p.pc.setRemoteDescription({ type: 'answer', sdp: String(m.sdp || '') });
      if (g && !g.src && g.tr.currentDirection && g.tr.currentDirection.includes('recv')) {
        const ms = new MediaStream([g.tr.receiver.track]); g.el = new Audio(); g.el.srcObject = ms; g.el.muted = true; g.el.play?.().catch(() => {});
        g.src = s.actx.createMediaStreamSource(ms); rewire();
      }
    } catch {}
  }
  function dropGuest(uid) { const g = s.guests.get(uid); if (!g) return; s.guests.delete(uid); try { g.src?.disconnect(); } catch {} try { g.el?.pause(); } catch {} rewire(); seatsUpdate(); }
  async function endGuest(uid) {
    const g = s.guests.get(uid), p = s.peers.get(uid); if (!g) return; dropGuest(uid);
    if (p && s.mixTrack) { try { g.tr.direction = 'sendonly'; await g.tr.sender.replaceTrack(s.mixTrack); await renego(p); } catch {} }
  }
  function openInvite() { pickPeople(s.sentInv, (p) => { if (s.id) sendInviteTo(p, s.id, s.title); else { s.queue.push(p); toast('ستصله الدعوة عند بدء البث'); } }); }
  function broadcast(m, exceptUid) {
    const data = JSON.stringify(m); for (const [uid, p] of s.peers) if (uid !== exceptUid && p.dc?.readyState === 'open') { try { p.dc.send(data); } catch {} }
    try { s.lk?.room.localParticipant.publishData(enc(data), { reliable: true }); } catch {}
  }
  const lastChat = new Map();
  async function chatFrom(uid, m) {
    if (!uid || !m || !['c', 'h', 'g'].includes(m.t) || (m.t === 'c' && !s.opts.comments) || (m.t === 'g' && !s.opts.gifts)) return;
    const now = Date.now(); if (m.t === 'c' && now - (lastChat.get(uid) || 0) < 400) return;
    const clean = { t: m.t, u: uid, n: String(m.n || '').slice(0, 30), a: typeof m.a === 'string' && m.a.startsWith('http') ? m.a : null, x: String(m.x || '').slice(0, 160), g: String(m.g || '').slice(0, 40), giftName: String(m.giftName || '').slice(0, 40), giftIcon: String(m.giftIcon || '').slice(0, 12), giftTransactionId: m.giftTransactionId || null, receiverId: m.receiverId || null, recipientName: String(m.recipientName || '').slice(0, 30) };
    clean.v = !!(await profileOf(uid))?.is_verified;
    if (clean.t === 'c') { try { if (!(await moderateLiveText(clean.x, false))) return; clean.commentId = await sb.rpc('live_comment', { p_id: s.id, p_body: clean.x }); } catch { return; } }
    if (clean.t === 'g') { try { const valid = await sb.rpc('verify_live_gift', { p_transaction_id: clean.giftTransactionId, p_live_id: s.id, p_sender_id: uid }); if (valid !== true) return; } catch { return; } }
    if (clean.t === 'c') lastChat.set(uid, now); s.ov?.addComment(clean); broadcast(clean, uid);
  }
  async function ping() {
    try { const r = await sb.rpc('ping_live', { p_id: s.id }); if (r?.status === 'none' || r?.status === 'ended') return finish('انتهى البث'); s.ov?.setViewers(r?.viewers ?? 0); s.ov?.setHearts(r?.hearts ?? 0); } catch {}
    try { const vs = (await sb.rpc('live_viewer_list', { p_live_id: s.id })) || []; s.ov?.setFaces(vs.slice(0, 2).map((p) => ({ ...p, id: p.user_id || p.id }))); } catch {}
  }
  async function pollSig() {
    if (s.ended || !s.id) return;
    try { const rows = await sb.from('live_signals').select('*').eq('live_id', s.id).eq('to_id', state.me.id).gt('id', s.lastSig).order('id').limit(200); for (const r of rows) await onSig(r); } catch {}
  }
  async function onSig(sig) {
    if (!sig || seen.has('h' + sig.id) || s.ended || sig.live_id !== s.id) return; seen.add('h' + sig.id); s.lastSig = Math.max(s.lastSig, sig.id);
    const from = sig.from_id;
    try {
      if (sig.kind === 'join') { await addViewer(from); announceJoin(from); }
      else if (sig.kind === 'answer') { const p = s.peers.get(from); if (p && !p.remoteSet) { await p.pc.setRemoteDescription(sig.payload); p.remoteSet = true; for (const c of p.ice.splice(0)) { try { await p.pc.addIceCandidate(c); } catch {} } } }
      else if (sig.kind === 'ice') { const p = s.peers.get(from); if (p && p.remoteSet) { try { await p.pc.addIceCandidate(sig.payload); } catch {} } else if (p) p.ice.push(sig.payload); }
      else if (sig.kind === 'bye') dropViewer(from);
      else if (sig.kind === 'gift') await chatFrom(from, { ...sig.payload, t: 'g' });
    } catch { /* bad signal */ }
  }
  const joinedAt = new Map();
  async function announceJoin(uid) {
    if (!uid || uid === state.me.id || s.ended) return;
    const now = Date.now(); if (now - (joinedAt.get(uid) || 0) < 5 * 60 * 1000) return; joinedAt.set(uid, now);
    const p = await profileOf(uid); if (!p || s.ended) return;
    const m = { t: 'j', u: uid, n: String(p.display_name || p.username || '').slice(0, 30), a: typeof p.avatar_url === 'string' && p.avatar_url.startsWith('http') ? p.avatar_url : null, v: !!p.is_verified };
    s.ov?.addComment(m); broadcast(m, uid);
  }
  async function addViewer(uid) {
    dropViewer(uid); if (s.peers.size >= P2P_MAX_VIEWERS) return; // Never fan out 100 direct streams from the host phone.
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS, bundlePolicy: 'max-bundle' });
    const p = { pc, remoteSet: false, ice: [], dc: null }; s.peers.set(uid, p);
    const dc = p.dc = pc.createDataChannel('chat');
    dc.onmessage = (e) => {
      try {
        const m = JSON.parse(e.data); if (m && m.t === 'acc') return startGuest(uid, m); if (m && m.t === 'ans') return gotAnswer(uid, m); if (m && m.t === 'leave') return endGuest(uid);
        chatFrom(uid, m);
      } catch {}
    };
    pc.onicecandidate = (e) => { if (e.candidate) sendSig(s.id, uid, 'ice', e.candidate.toJSON()); };
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) dropViewer(uid, pc); };
    sendTracks().forEach((t) => { const snd = pc.addTrack(t, s.stream); if (t.kind === 'video') { snd.__v = true; try { const pr = snd.getParameters(); pr.encodings = pr.encodings?.length ? pr.encodings : [{}]; pr.encodings[0].maxBitrate = 900000; snd.setParameters(pr).catch(() => {}); } catch {} } });
    const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
    await sendSig(s.id, uid, 'offer', { type: offer.type, sdp: offer.sdp });
  }
  function dropViewer(uid, onlyPc) { const p = s.peers.get(uid); if (!p || (onlyPc && p.pc !== onlyPc)) return; dropGuest(uid); try { p.pc.close(); } catch {} s.peers.delete(uid); }
  const onRt = (e) => onSig(e.detail); bus.addEventListener('rt:live-signal', onRt);

  async function requestClose() {
    if (!s.id) return finish(); // still on the setup screen
    if (await confirmBox('هل تريد إنهاء البث؟ سيتوقف البث لجميع المشاهدين.', 'الإنهاء الآن', true)) { try { await sb.rpc('end_live', { p_id: s.id }); } catch {} finish('تم إنهاء البث' + (s.t0 ? ' · المدة ' + fmt(Math.floor((Date.now() - s.t0) / 1000)) : '')); }
  }
  function finish(text) {
    if (s.ended) return; s.ended = true; s.timers.forEach((t) => clearInterval(t)); bus.removeEventListener('rt:live-signal', onRt);
    for (const id of [...s.peers.keys()]) dropViewer(id); try { s.lk?.room.disconnect(); } catch {}
    s.stream?.getTracks().forEach((t) => t.stop()); try { s.actx?.close(); } catch {} voiceGuests = []; if (s.imgUrl) URL.revokeObjectURL(s.imgUrl); el.remove(); if (hostSession === s) hostSession = null;
    if (text) toast(text);
  }
  paintOpts(); paintThumb(); setMode('camera');
}
// never leave the user on a blank screen: any failure while opening/running the live screen is shown on screen
export function openLive() {
  const show = (e) => {
    const el = document.querySelector('.live-screen'); const txt = String(e?.message || e || 'خطأ غير معروف').slice(0, 300);
    const box = h('div', { class: 'lv-errbox' }, h('b', null, 'حدث خطأ في شاشة البث'), h('div', { dir: 'ltr' }, txt), h('button', { class: 'btn primary', type: 'button', onclick: () => { try { hostSession && (hostSession.ended = true); hostSession?.stream?.getTracks().forEach((t) => t.stop()); } catch {} hostSession = null; (el || box).remove(); box.remove(); } }, 'إغلاق'));
    (el || document.body).append(box);
  };
  const onErr = (ev) => { if (hostSession) show(ev.error || ev.reason || ev.message); };
  window.addEventListener('error', onErr); window.addEventListener('unhandledrejection', onErr);
  try { openLiveInner(); } catch (e) { show(e); }
}
export const isLiveHost = () => !!hostSession;
export function endLiveOnExit() { if (hostSession?.id && !hostSession.ended) beaconRpc('end_live', { p_id: hostSession.id }); }

export async function liveLinkPage(root, { id }) {
  root.replaceChildren(h('div', { class: 'empty' }, h('p', null, 'جارٍ فتح البث المباشر...')));
  try {
    const live = await sb.from('lives').select('*').eq('id', id).one();
    if (!live || live.status !== 'live' || Date.now() - new Date(live.last_ping || live.started_at).getTime() > 60000) throw new Error('انتهى هذا البث أو أن رابطه غير متاح');
    const host = await sb.from('profiles').select(PROFILE_MINI).eq('id', live.host_id).one();
    root.replaceChildren();
    openWatch(live, host);
  } catch (e) {
    root.replaceChildren(h('div', { class: 'empty' }, h('h3', null, 'تعذّر فتح البث'), h('p', null, e.message || 'قد يكون البث انتهى أو خاصاً بالمتابعين')));
  }
}

// ============ VIEWER ============
export async function openWatch(live, host, opts = {}) {
  if (hostSession || watchSession) return toast('أنت داخل بث مباشر حالياً', 'err');
  const w = watchSession = { id: live.id, pc: null, dc: null, timers: [], ended: false, offer: false, ice: [], remoteSet: false, lastSig: 0, hostId: live.host_id, mic: null, guest: false };
  const video = h('video', { class: 'lv-video', playsinline: true, autoplay: true });
  const status = h('div', { class: 'lv-msg' }, 'جارٍ الاتصال بالبث...');
  const ov = buildLiveOverlay({
    host: host || { id: live.host_id }, isHost: false, liveId: live.id, onClose: () => leave(), onShare: () => shareLive(host, live.title, live.id),
    onSwitch: (l, p) => { leave(true); openWatch(l, p); },
    menuItems: () => [
      { label: video.muted ? 'تشغيل صوت البث' : 'كتم صوت البث', run: () => { video.muted = !video.muted; toast(video.muted ? 'تم كتم صوت البث' : 'تم تشغيل صوت البث'); video.play?.().catch(() => {}); } },
      { label: 'الإبلاغ عن البث', run: () => sheet('الإبلاغ عن البث', (body, close) => {
        body.append(h('p', { class: 'muted' }, 'اختر سبب الإبلاغ عن صاحب البث:'));
        for (const reason of ['محتوى مخالف','إساءة أو تنمّر','انتحال شخصية','محتوى خطير','سبب آخر']) body.append(h('button', { class: 'lx-menu-row', type: 'button', onclick: async () => {
          try { await sb.from('reports').insert({ reporter_id: state.me.id, target_type: 'user', target_id: w.hostId, reason: 'بلاغ من بث مباشر: ' + reason }); close(); toast('تم إرسال البلاغ للمراجعة'); }
          catch (e) { toast(e.message || 'تعذّر إرسال البلاغ', 'err'); }
        } }, reason));
      }) },
      { label: 'حظر صاحب البث', run: async () => {
        if (!await confirmBox('حظر هذا المستخدم؟ لن تظهر لك بثوثه أو محتوياته.', 'حظر', true)) return;
        try { await sb.from('blocks').insert({ blocker_id: state.me.id, blocked_id: w.hostId }); toast('تم حظر المستخدم'); leave(true); }
        catch (e) { toast(e.message || 'تعذّر الحظر', 'err'); }
      } },
    ],
    onSend: async (m) => { if (m.t === 'c' && !(await moderateLiveText(m.x, true))) return; if (m.t === 'h') sb.rpc('live_hearts', { p_id: w.id, p_n: 1 }).catch(() => {}); let full = { ...m, ...me() }; if (m.t === 'g') { try { const tx = await sb.rpc('send_nexora_gift', { p_receiver_id: w.hostId, p_gift_id: m.giftId, p_quantity: m.quantity || 1, p_live_id: w.id }); if (!tx?.ok) throw new Error(tx?.message || 'تعذّر إرسال الهدية'); full = { ...full, receiverId: w.hostId, recipientName: host?.display_name || host?.username || 'المضيف', giftTransactionId: tx.transaction_id, diamondsSpent: tx.diamonds_spent }; const delivered = await sendSig(w.id, w.hostId, 'gift', full); ov.addComment(full); toast(delivered ? ('تم إرسال الهدية — وصل للمضيف ' + Number(tx.diamonds_received ?? tx.diamonds_spent).toLocaleString('ar') + ' ماسة، وعمولة نكسورا ' + Number(tx.platform_commission || 0).toLocaleString('ar')) : 'وصلت الهدية إلى رصيد المضيف، لكن تعذّر إظهارها على البث بسبب الاتصال', delivered ? undefined : 'err'); return; } catch (e) { toast(e.message || 'تعذّر إرسال الهدية', 'err'); return; } } ov.addComment(full); if (w.lk) { try { w.lk.localParticipant.publishData(enc(full), { reliable: true, destinationIdentities: [w.hostId] }); } catch { toast('تعذّر الإرسال', 'err'); } } else if (w.dc?.readyState === 'open') { try { w.dc.send(JSON.stringify(full)); } catch {} } else toast('التعليقات غير متاحة حالياً', 'err'); },
  });
  ov.setViewers(live.viewers ?? 0);
  async function receiveLiveMessage(m) { if (!m || !['c', 'h', 'g', 'p', 'j'].includes(m.t)) return; if (m.t === 'j' && m.u === state.me.id) return; if (m.t === 'g') { try { const ok = await sb.rpc('verify_live_gift', { p_transaction_id: m.giftTransactionId, p_live_id: w.id, p_sender_id: m.u }); if (ok !== true) return; } catch { return; } } ov.addComment(m); }
  const tap = h('button', { class: 'btn primary lv-tap', type: 'button', hidden: true, onclick: () => { video.play(); tap.hidden = true; } }, 'اضغط للتشغيل');
  const el = h('div', { class: 'live-screen watch lx-screen tt-screen', role: 'dialog' }, video, status, tap, ov.el);
  ov.setTitle(live.title);
  document.body.append(el); el.classList.add('live-on'); el.addEventListener('m17:back', () => leave());
  w.timers.push(setInterval(() => refreshRank(ov, w.hostId), 60000)); refreshRank(ov, w.hostId);

  let r; try { r = await sb.rpc('join_live', { p_id: live.id }); } catch (e) { r = { ok: false, error: 'x', msg: e.message }; }
  if (!r?.ok) { status.textContent = r.error === 'full' ? `البث ممتلئ حالياً (الحد الأقصى ${MAX_VIEWERS} مشاهدين). حاول لاحقاً.` : r.error === 'ended' ? 'انتهى هذا البث.' : r.error === 'forbidden' ? 'هذا البث لمتابعي المضيف فقط.' : (r.msg || 'تعذّر الانضمام للبث'); w.timers.push(setTimeout(() => leave(true), 2200)); return; }
  try {
    const liveRow = await sb.from('lives').select('pinned_comment_id').eq('id', w.id).one();
    if (liveRow?.pinned_comment_id) {
      const pinnedRow = await sb.from('live_comments').select('body').eq('id', liveRow.pinned_comment_id).one();
      if (pinnedRow?.body) ov.addComment({ t: 'p', x: pinnedRow.body });
    }
  } catch {}
  if (r.lk && !opts.guest && await lkWatch()) return;
  await refreshIce(2500);
  const pc = w.pc = new RTCPeerConnection({ iceServers: ICE_SERVERS, bundlePolicy: 'max-bundle' });
  pc.addTransceiver('video', { direction: 'recvonly' }); pc.addTransceiver('audio', { direction: 'recvonly' });
  w.sendAccept = () => { if (w.dc?.readyState === 'open') { try { w.dc.send(JSON.stringify({ t: 'acc', ...me() })); } catch {} } else toast('لم يكتمل الاتصال بعد، حاول بعد لحظات', 'err'); };
  async function handleOffer(sdp) {
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp });
      const tr = pc.getTransceivers().find((t) => t.mid != null && t.receiver?.track?.kind === 'audio');
      const sec = sdp.split(/\r?\nm=/).find((x) => x.startsWith('audio')) || ''; const dir = (sec.match(/a=(sendrecv|sendonly|recvonly|inactive)/) || [])[1];
      if (tr && dir === 'sendrecv') {
        if (!w.mic) w.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        tr.direction = 'sendrecv'; await tr.sender.replaceTrack(w.mic.getAudioTracks()[0]); guestUi(true);
      } else if (tr) { tr.direction = 'recvonly'; guestUi(false); }
      const ans = await pc.createAnswer(); await pc.setLocalDescription(ans); w.dc.send(JSON.stringify({ t: 'ans', sdp: ans.sdp }));
    } catch (e) { toast('تعذّر تشغيل الميكروفون للانضمام', 'err'); try { w.dc.send(JSON.stringify({ t: 'leave' })); } catch {} guestUi(false); }
  }
  function guestUi(on) {
    w.guest = on; w.guestBar?.remove(); w.guestBar = null;
    if (!on) { w.mic?.getTracks().forEach((t) => t.stop()); w.mic = null; return; }
    let muted = false; const mb = h('button', { type: 'button', onclick: () => { muted = !muted; w.mic?.getAudioTracks().forEach((t) => (t.enabled = !muted)); mb.replaceChildren(icon(muted ? 'micoff' : 'mic', 20), muted ? ' صامت' : ' ميكروفونك يعمل'); mb.classList.toggle('off', muted); } }, icon('mic', 20), ' ميكروفونك يعمل');
    w.guestBar = h('div', { class: 'lx-guestbar' }, mb, h('button', { type: 'button', onclick: () => { try { w.dc.send(JSON.stringify({ t: 'leave' })); } catch {} } }, 'إنهاء المشاركة'));
    el.append(w.guestBar); toast('أنت الآن تتحدث مع المضيف 🎙️');
  }
  pc.ondatachannel = (e) => { w.dc = e.channel; e.channel.onopen = () => { if (opts.guest) w.sendAccept(); }; e.channel.onmessage = (ev) => { try { const m = JSON.parse(ev.data); if (!m) return; if (m.t === 'off') handleOffer(String(m.sdp || '')); else if (m.t === 'full') toast('اكتمل عدد المتحدثين', 'err'); else if (['c', 'h', 'g', 'p', 'j'].includes(m.t)) receiveLiveMessage(m); } catch {} }; };
  const remote = new MediaStream();
  pc.ontrack = (e) => { remote.addTrack(e.track); if (video.srcObject !== remote) video.srcObject = remote; video.play?.().catch(() => { tap.hidden = false; }); };
  const cnt = { host: 0, srflx: 0, relay: 0 };
  pc.onicecandidate = (e) => { if (e.candidate) { if (e.candidate.type in cnt) cnt[e.candidate.type]++; sendSig(w.id, w.hostId, 'ice', e.candidate.toJSON()); } };
  pc.onconnectionstatechange = () => { if (pc.connectionState === 'connected') status.hidden = true; else if (pc.connectionState === 'failed') { status.hidden = false; status.textContent = 'تعذّر الاتصال بالبث (الشبكة لا تسمح بالاتصال المباشر).'; status.append(h('div', { style: 'font-size:12px;opacity:.7;direction:ltr;margin-top:6px' }, `relay ${cnt.relay} · srflx ${cnt.srflx} · host ${cnt.host}`)); try { pc.restartIce?.(); } catch {} } else if (pc.connectionState === 'disconnected') { status.hidden = false; status.textContent = 'الاتصال ضعيف...'; } };
  video.addEventListener('playing', () => { status.hidden = true; });
  const join = () => sendSig(w.id, w.hostId, 'join'); join();
  let tries = 0;
  w.timers.push(setInterval(() => { if (!w.offer && ++tries <= 3) join(); else if (!w.offer && tries > 3) { status.hidden = false; status.textContent = 'المضيف لا يستجيب حالياً...'; } }, 6000));
  w.timers.push(setInterval(pollSig, 2000));
  w.timers.push(setInterval(async () => { try { const v = await sb.rpc('view_ping', { p_id: w.id }); ov.setViewers(v?.viewers ?? 0); ov.setHearts(v?.hearts ?? 0); if (v?.status !== 'live') { status.hidden = false; status.textContent = 'انتهى البث'; w.timers.push(setTimeout(() => leave(true), 1800)); } else if (!v?.joined) { await sb.rpc('join_live', { p_id: w.id }); } } catch {} }, 8000));
  async function pollSig() { if (w.ended) return; try { const rows = await sb.from('live_signals').select('*').eq('live_id', w.id).eq('to_id', state.me.id).gt('id', w.lastSig).order('id').limit(200); for (const x of rows) await onSig(x); } catch {} }
  async function onSig(sig) {
    if (!sig || seen.has('w' + sig.id) || w.ended || sig.live_id !== w.id) return; seen.add('w' + sig.id); w.lastSig = Math.max(w.lastSig, sig.id);
    try {
      if (sig.kind === 'offer' && !w.remoteSet) { w.offer = true; await pc.setRemoteDescription(sig.payload); w.remoteSet = true; for (const c of w.ice.splice(0)) { try { await pc.addIceCandidate(c); } catch {} } const ans = await pc.createAnswer(); await pc.setLocalDescription(ans); await sendSig(w.id, w.hostId, 'answer', { type: ans.type, sdp: ans.sdp }); }
      else if (sig.kind === 'ice') { if (w.remoteSet) { try { await pc.addIceCandidate(sig.payload); } catch {} } else w.ice.push(sig.payload); }
      else if (sig.kind === 'bye') { status.hidden = false; status.textContent = 'انتهى البث'; w.timers.push(setTimeout(() => leave(true), 1500)); }
    } catch {}
  }
  w.onRt = (e) => onSig(e.detail); bus.addEventListener('rt:live-signal', w.onRt);
  function leave(silent) {
    if (w.ended) return; w.ended = true; w.timers.forEach((t) => { clearInterval(t); clearTimeout(t); }); if (w.onRt) bus.removeEventListener('rt:live-signal', w.onRt);
    if (r?.ok) { sendSig(w.id, w.hostId, 'bye'); sb.rpc('leave_live', { p_id: w.id }).catch(() => {}); }
    w.mic?.getTracks().forEach((t) => t.stop()); try { w.pc?.close(); } catch {} try { w.lk?.disconnect(); } catch {} el.remove(); if (watchSession === w) watchSession = null;
  }
  async function lkWatch() {
    const LK = await loadLK(); if (!LK) { toast('الاتصال الموسّع غير متاح؛ جارٍ تجربة الاتصال العادي.', 'err'); return false; }
    try {
      const t = await lkToken(w.id, 'viewer'); if (!t?.ok || w.ended) { if (!w.ended) toast('تعذّر الاتصال الموسّع؛ جارٍ تجربة الاتصال العادي.', 'err'); return false; }
      const room = new LK.Room({ adaptiveStream: true, dynacast: true }); const remote = new MediaStream();
      room.on(LK.RoomEvent.TrackSubscribed, (track) => { if (!track.mediaStreamTrack) return; remote.addTrack(track.mediaStreamTrack); if (video.srcObject !== remote) video.srcObject = remote; video.play?.().catch(() => { tap.hidden = false; }); });
      room.on(LK.RoomEvent.TrackUnsubscribed, (track) => { try { remote.removeTrack(track.mediaStreamTrack); } catch {} });
      room.on(LK.RoomEvent.DataReceived, (payload) => { try { const m = JSON.parse(dec(payload)); if (m && ['c', 'h', 'g', 'p', 'j'].includes(m.t) && m.u !== state.me.id) receiveLiveMessage(m); } catch {} });
      room.on(LK.RoomEvent.Reconnecting, () => { status.hidden = false; status.textContent = 'الاتصال ضعيف...'; });
      room.on(LK.RoomEvent.Reconnected, () => { status.hidden = true; });
      room.on(LK.RoomEvent.Disconnected, () => { if (!w.ended) { status.hidden = false; status.textContent = 'انقطع الاتصال بالبث'; } });
      video.addEventListener('playing', () => { status.hidden = true; });
      await room.connect(t.url, t.token); if (w.ended) { room.disconnect(); return true; }
      w.lk = room;
      w.timers.push(setInterval(async () => { try { const v = await sb.rpc('view_ping', { p_id: w.id }); ov.setViewers(v?.viewers ?? 0); ov.setHearts(v?.hearts ?? 0); if (v?.status !== 'live') { status.hidden = false; status.textContent = 'انتهى البث'; w.timers.push(setTimeout(() => leave(true), 1800)); } else if (!v?.joined) { await sb.rpc('join_live', { p_id: w.id }); } } catch {} }, 8000));
      return true;
    } catch { try { w.lk?.disconnect(); } catch {} w.lk = null; if (!w.ended) toast('فشل اتصال LiveKit؛ جارٍ تجربة الاتصال العادي.', 'err'); return false; }
  }
}

// ============ "LIVE now" strip on the home page ============
export function liveStrip() {
  const box = h('div', { class: 'live-strip', hidden: true });
  async function load() {
    try {
      const rows = (await sb.rpc('live_now')) || []; const list = rows.filter((l) => l.host_id !== state.me.id);
      if (!list.length) { box.hidden = true; return; }
      const ps = new Map((await sb.from('profiles').select(PROFILE_MINI).in('id', list.map((l) => l.host_id))).map((p) => [p.id, p]));
      clear(box).append(h('div', { class: 'ls-title' }, badge(), ' مباشر الآن'), h('div', { class: 'ls-row' }, ...list.map((l) => { const p = ps.get(l.host_id); return h('button', { class: 'ls-item', type: 'button', onclick: () => openWatch(l, p) }, h('span', { class: 'ls-ring' }, avatar(p || { id: l.host_id }, 56)), h('span', { class: 'ls-name' }, p?.display_name || p?.username || ''), h('span', { class: 'ls-n' }, icon('eye', 12), ' ' + l.viewers)); })));
      box.hidden = false;
    } catch { /* ignore */ }
  }
  const iv = setInterval(() => { if (!document.hidden) load(); }, 15000);
  const onRt = () => load(); bus.addEventListener('rt:live', onRt); bus.addEventListener('m17:resume', onRt); load();
  box.cleanup = () => { clearInterval(iv); bus.removeEventListener('rt:live', onRt); bus.removeEventListener('m17:resume', onRt); };
  return box;
}
export async function watchHost(hostId) {
  try { const l = ((await sb.rpc('live_now')) || []).find((x) => x.host_id === hostId); if (!l) return toast('انتهى هذا البث', 'err'); const p = await sb.from('profiles').select(PROFILE_MINI).eq('id', hostId).one(); openWatch(l, p); } catch (e) { toast(e.message, 'err'); }
}
