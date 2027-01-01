import { h, icon, clear, toast } from './lib/dom.js';
import { sb, state, loadMe, refreshBadges, bus, emit, rt, startRealtime, stopRealtime, touchPresence, goOffline, PROFILE_MINI } from './api.js';
import { POLL_BADGE_MS } from './config.js';
import { authPage } from './pages/auth.js';
import { homePage } from './pages/home.js';




import { messagesPage } from './pages/messages.js';







import { initCalls, stopCalls, inCall } from './pages/calls.js';
import { openLive, endLiveOnExit, initInvites, liveLinkPage } from './pages/live.js';
import { checkForUpdates } from './update.js';
import { maybeShowDailyRecoveryReminder } from './pages/recovery.js';
import { friendlyBody } from './lib/postlink.js';




import { installGallery } from './lib/gallery.js';
installGallery(); // WhatsApp-style in-app gallery instead of the system file picker (Android app only)

const root = document.getElementById('root');
const ROUTES = [
  [/^\/home$/, 'home', homePage],
  [/^\/reels$/, 'reels', async (root, args, ctx) => (await import('./pages/reels.js')).reelsPage(root, args, ctx)],
  [/^\/explore$/, 'reels', async (root, args, ctx) => (await import('./pages/explore.js')).explorePage(root, args, ctx)],
  [/^\/people-search$/, 'none', async (root, args, ctx) => (await import('./pages/people-search.js')).peopleSearchPage(root, args, ctx)],
  [/^\/ai$/, 'none', async (root, args, ctx) => (await import('./pages/ai.js')).aiPage(root, args, ctx)],
  [/^\/messages$/, 'messages', messagesPage],
  [/^\/groups$/, 'messages', async (root, args, ctx) => (await import('./pages/groups.js')).groupsPage(root, args, ctx)],
  [/^\/group\/([0-9a-f-]{36})$/, 'messages', async (root, args, ctx) => (await import('./pages/groups.js')).groupChatPage(root, args, ctx), ['id']],
  [/^\/group\/([0-9a-f-]{36})\/info$/, 'messages', async (root, args, ctx) => (await import('./pages/group-info.js')).groupInfoPage(root, args, ctx), ['id']],
  [/^\/join\/([a-z0-9]{6,20})$/, 'messages', async (root, args, ctx) => (await import('./pages/groups.js')).joinRoute(root, args, ctx), ['code']],
  [/^\/chat\/([a-z0-9_]+)$/, 'messages', async (root, args, ctx) => (await import('./pages/messages.js')).chatPage(root, args, ctx), ['username']],
  [/^\/notifications$/, 'none', async (root, args, ctx) => (await import('./pages/notifications.js')).notificationsPage(root, args, ctx)],
  [/^\/followers$/, 'none', async (root, args, ctx) => (await import('./pages/notifications.js')).followersPage(root, args, ctx)],
  [/^\/activity$/, 'none', async (root, args, ctx) => (await import('./pages/notifications.js')).activityPage(root, args, ctx)],
  [/^\/system-notifications$/, 'none', async (root, args, ctx) => (await import('./pages/notifications.js')).systemNotificationsPage(root, args, ctx)],
  [/^\/profile$/, 'profile', async (root, args, ctx) => (await import('./pages/profile.js')).profilePage(root, args, ctx)],
  [/^\/visits$/, 'profile', async (root, args, ctx) => (await import('./pages/visits.js')).visitsPage(root, args, ctx)],
  [/^\/dashboard$/, 'profile', async (root, args, ctx) => (await import('./pages/dashboard.js')).dashboardPage(root, args, ctx)],
  [/^\/u\/([a-z0-9_]+)$/, 'profile', async (root, args, ctx) => (await import('./pages/profile.js')).profilePage(root, args, ctx), ['username']],
  [/^\/settings$/, 'profile', async (root, args, ctx) => (await import('./pages/settings.js')).settingsPage(root, args, ctx)],
  [/^\/admin$/, 'profile', async (root, args, ctx) => (await import('./pages/admin.js')).adminPage(root, args, ctx)],
  [/^\/story-create$/, 'none', async (root, args, ctx) => (await import('./pages/compose.js')).composePage(root, { ...args, story: true }, ctx)],
  [/^\/store$/, 'none', async (root, args, ctx) => (await import('./pages/store.js')).storePage(root, args, ctx)],
  [/^\/calls$/, 'messages', async (root, args, ctx) => (await import('./pages/calls.js')).callsPage(root, args, ctx)],
  [/^\/post\/([0-9a-f-]{36})$/, 'none', async (root, args, ctx) => (await import('./pages/postpage.js')).postPage(root, args, ctx), ['id']],
  [/^\/live\/([0-9a-f-]{36})$/, 'none', liveLinkPage, ['id']],
];
let view = null, cleanup = null, nav = 0, tabbar = null, badgeTimer = null;
const ctx = { rerender: () => boot() };

// Preload the most-used secondary page modules while the first screen is already visible.
// This removes the first-tap module fetch/parse delay without executing page code early.
let routeModulesPreloaded = false;
function preloadCommonRoutes() {
  if (routeModulesPreloaded) return;
  routeModulesPreloaded = true;
  for (const path of ['./pages/reels.js', './pages/profile.js', './pages/notifications.js', './pages/groups.js', './pages/settings.js']) {
    const href = new URL(path, import.meta.url).href;
    if (document.querySelector(`link[rel="modulepreload"][href="${href}"]`)) continue;
    const link = document.createElement('link');
    link.rel = 'modulepreload';
    link.href = href;
    link.crossOrigin = 'anonymous';
    document.head.append(link);
  }
}

function parseHash() {
  const raw = (location.hash || '#/home').slice(1);
  const [path, qs] = raw.split('?');
  return { path: path || '/home', q: Object.fromEntries(new URLSearchParams(qs || '')) };
}

function buildTabbar() {
  const tab = (key, ic, label, href) => h('a', { class: 'tab', 'data-tab': key, href }, h('span', { class: 'tab-ico' }, icon(ic, 24), h('span', { class: 'dot', 'data-badge': key })), h('span', null, label));
  return h('nav', { class: 'tabbar' },
    tab('home', 'home', 'الصفحة الرئيسية', '#/home'), tab('reels', 'video', 'ريلز', '#/reels'),
    h('a', { class: 'tab-fab tab-live', href: '#/home', 'aria-label': 'بث مباشر', onclick: (e) => { e.preventDefault(); openLive(); } }, h('i', { class: 'fab-dot' }), h('span', null, 'LIVE')),
    tab('messages', 'chat', 'صندوق الوارد', '#/messages'), tab('profile', 'user', 'الملف الشخصي', '#/profile'));
}
function paintBadges() {
  const set = (k, n) => { const d = tabbar?.querySelector(`[data-badge="${k}"]`); if (d) { d.style.display = n ? 'flex' : 'none'; d.textContent = n > 9 ? '9+' : n; } };
  set('messages', state.unreadChats);
}
document.addEventListener('m17:badges', paintBadges);

async function route() {
  if (!state.me || !root.querySelector('.shell')) return;
  const my = ++nav;
  const { path, q } = parseHash();
  try { localStorage.setItem('m17.route', JSON.stringify({ h: location.hash, t: Date.now() })); } catch {}
  let match = null;
  for (const [re, tab, fn, names] of ROUTES) { const m = path.match(re); if (m) { match = { tab, fn, params: Object.fromEntries((names || []).map((n, i) => [n, m[i + 1]])) }; break; } }
  if (!match) { location.replace('#/home'); return; }
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  view?.remove();
  view = h('main', { class: 'view enter' });
  root.querySelector('.shell').prepend(view);
  tabbar.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === match.tab));
  document.body.classList.toggle('in-chat', /^\/(chat|group)\//.test(path) || path === '/ai');
  window.scrollTo(0, 0);
  try {
    const c = await match.fn(view, { ...match.params, ...q }, ctx);
    if (my !== nav) { if (typeof c === 'function') c(); return; }
    cleanup = typeof c === 'function' ? c : null;
  } catch (e) {
    if (my !== nav) return;
    clear(view).append(h('div', { class: 'empty' }, icon('close', 44), h('h3', null, 'تعذر تحميل الصفحة'), h('p', null, e.message), h('button', { class: 'btn primary', onclick: route }, 'إعادة المحاولة')));
  }
}

// After the Android WebView is recreated (memory pressure, returning from the camera/gallery...) come back to where the user was.
function restoreRoute() {
  try {
    const r = JSON.parse(localStorage.getItem('m17.route') || 'null');
    if (r && Date.now() - r.t < 6 * 3600e3 && /^#\/(chat\/|group\/|groups|u\/|post\/|live\/|messages|explore|reels|people-search|profile|notifications|settings|ai|store)/.test(r.h)) return r.h;
  } catch {}
  return null;
}

async function boot() {
  stopRealtime(); clearInterval(badgeTimer); cleanup?.(); cleanup = null; nav++;
  let err = '';
  let slow = false;
  try {
    if (sb.session) {
      let loadTimer;
      try {
        await Promise.race([
          loadMe(),
          new Promise((_, rej) => {
            loadTimer = setTimeout(() => {
              slow = true;
              rej(new Error('تعذّر الاتصال بالخادم. تحقق من الإنترنت.'));
            }, 12000);
          }),
        ]);
      } finally {
        clearTimeout(loadTimer);
      }
    }
  } catch (e) { err = e.message; state.me = null; }
  if (slow && sb.session) { // signed in but the network is down/slow: keep the session, offer a retry instead of throwing the user to the login page
    document.getElementById('splash')?.remove(); clear(root).append(h('div', { class: 'boot-retry' }, h('p', null, err), h('button', { class: 'btn primary', type: 'button', onclick: () => boot() }, 'إعادة المحاولة'))); return;
  }
  document.getElementById('splash')?.remove();
  document.body.classList.remove('in-chat');
  if (!state.me) {
    authPage(root, async () => { await loadMe(); location.hash = '#/home'; boot(); });
    if (err) root.querySelector('.form-err').textContent = err;
    return;
  }
  clear(root);
  tabbar = buildTabbar();
  root.append(h('div', { class: 'shell' }, tabbar));
  if (!location.hash || location.hash === '#/') location.hash = restoreRoute() || '#/home';
  // Recover an answered native incoming call before rendering the restored/home route.
  // The call overlay is mounted on document.body, so it stays above the app shell.
  startRealtime(); initCalls();
  await route();
  // Warm common destinations after the first screen is mounted so the first navigation feels immediate.
  setTimeout(preloadCommonRoutes, 150);
  // Daily, dismissible security reminder; it never blocks navigation or login.
  maybeShowDailyRecoveryReminder(state.me.id);
  // Let the home screen settle before background badge queries compete for the connection.
  setTimeout(() => { if (state.me && !document.hidden) refreshBadges(); }, 2000);
  // Defer push setup until the first screen is visible; it is not required to render the UI.
  setTimeout(() => import('./push.js').then((m) => m.initPush()).catch((e) => console.warn('Push setup failed', e)), 1200);
  import('./pages/groups.js').then((m) => m.initGroupAlerts()).catch((e) => console.warn(e)); try { initInvites(); } catch (e) { console.warn(e); } touchPresence();
  badgeTimer = setInterval(() => { if (!document.hidden) refreshBadges(); }, POLL_BADGE_MS);
}

window.addEventListener('hashchange', route);
sb.onAuth((s) => { if (!s && state.me) { stopCalls(); state.me = null; stopRealtime(); boot(); } });

// presence heartbeat + app resume
setInterval(() => { if ((!document.hidden || inCall()) && state.me) touchPresence(); }, 30000);
let offTimer = null;
document.addEventListener('visibilitychange', () => {
  clearTimeout(offTimer);
  if (document.hidden) { offTimer = setTimeout(() => { if (document.hidden && state.me && !inCall()) goOffline(); }, 3000); return; }
  if (!state.me) return;
  touchPresence(); refreshBadges(); emit('m17:resume'); rt?.reconnectNow();
});
window.addEventListener('pagehide', () => { endLiveOnExit(); if (state.me && !inCall()) goOffline(); });
window.addEventListener('online', () => { rt?.reconnectNow(); emit('m17:resume'); });

// in-app banner for new messages / notifications while not looking at that chat
const nameCache = new Map();
async function senderOf(id) { if (!nameCache.has(id)) { try { nameCache.set(id, await sb.from('profiles').select(PROFILE_MINI).eq('id', id).one()); } catch { return null; } } return nameCache.get(id); }
bus.addEventListener('rt:message', async (e) => {
  const m = e.detail; refreshBadges(); if (!m || document.hidden) return;
  const p = await senderOf(m.sender_id); if (!p) return;
  if (location.hash === '#/chat/' + p.username) return;
  const txt = m.audio_url ? '🎙️ رسالة صوتية' : m.sticker ? '🙂 ملصق' : m.media_url ? (m.media_type === 'video' ? '🎬 فيديو' : '🖼️ صورة') : friendlyBody(m.body || '').slice(0, 60);
  toast(`💬 ${p.display_name || p.username}: ${txt}`);
});
bus.addEventListener('rt:notification', () => refreshBadges());

// Android hardware back button: close overlays first, then navigate, never just kill the app
const CapApp = window.Capacitor?.Plugins?.App;
async function handleOAuthDeepLink(url) {
  const lm = /^com\.m17\.social:\/\/live\/([0-9a-f-]{36})/i.exec(url || '');
  if (lm) { location.hash = '#/live/' + lm[1]; return; }
  const pm = /^com\.m17\.social:\/\/post\/([0-9a-f-]{36})/i.exec(url || '');
  if (pm) { location.hash = '#/post/' + pm[1]; return; }
  const um = /^com\.m17\.social:\/\/u\/([a-z0-9_]{1,30})/i.exec(url || '');
  if (um) { location.hash = '#/u/' + um[1].toLowerCase(); return; }
  if (!url || !url.startsWith('com.m17.social://auth/callback')) return;
  try {
    const login = await sb.auth.handleOAuthCallback(url);
    try { await window.Capacitor?.Plugins?.Browser?.close?.(); } catch {}
    await loadMe();
    await boot();
  } catch (e) {
    try { await window.Capacitor?.Plugins?.Browser?.close?.(); } catch {}
    toast(e.message || 'تعذر إكمال تسجيل الدخول عبر Google');
  }
}
CapApp?.addListener?.('appUrlOpen', ({ url }) => handleOAuthDeepLink(url));
CapApp?.getLaunchUrl?.().then((launch) => {
  if (launch?.url) handleOAuthDeepLink(launch.url);
}).catch(() => {});
CapApp?.addListener?.('backButton', () => {
  const sv = document.querySelector('.story-view'); if (sv) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return; }
  const ov = [...document.querySelectorAll('.qr-scan,.cam-screen,.rc-screen,.pb-screen,.call-screen,.live-screen,.lightbox,.mv,.pv-overlay,.sm-overlay,.sheet-back,.gal-screen')].pop(); if (ov) { ov.dispatchEvent(new CustomEvent('m17:back', { bubbles: false })); if (ov.isConnected) ov.click(); return; }
  const path = parseHash().path;
  if (/^\/(chat\/|group\/|groups|join\/|u\/|post\/|settings|admin|compose|notifications|followers|activity|system-notifications|calls|ai|visits|dashboard)/.test(path)) { if (history.length > 1) history.back(); else location.hash = '#/home'; return; }
  if (path !== '/home') { location.hash = '#/home'; return; }
  CapApp.minimizeApp?.();
});
window.addEventListener('unhandledrejection', (e) => { if (e.reason && e.reason.message) console.warn(e.reason); });
async function startNexora() {
  // Complete Google OAuth PKCE in the browser before the normal session bootstrap.
  // Capacitor continues to use the native deep-link handler above.
  const isNative = !!window.Capacitor?.isNativePlatform?.();
  const params = new URLSearchParams(location.search);
  const hasOAuthResult = params.has('code') || params.has('error') || params.has('error_description');
  if (!isNative && hasOAuthResult && localStorage.getItem('nexora.google.pkce')) {
    try {
      await sb.auth.handleOAuthCallback(location.href);
      history.replaceState(null, '', location.pathname + location.hash);
    } catch (e) {
      history.replaceState(null, '', location.pathname + location.hash);
      toast(e.message || 'تعذر إكمال تسجيل الدخول باستخدام Google', 'err');
    }
  }
  await boot();
}
startNexora();
// Check for a newer NEXORA release after the first screen has had time to load.
setTimeout(() => checkForUpdates(), 6000);
window.addEventListener('m17:resume', () => checkForUpdates());
