// NEXORA in-app gallery (WhatsApp-style): permission screen, album switcher, photo/video grid with
// durations, and multi-select with numbered badges. Resolves with File[] (chosen), null (closed)
// or 'system' (use the Android system picker instead).
import { h, icon, toast, clear } from '../lib/dom.js';
import { galleryPlugin, fileFromGallery } from '../lib/gallery.js';

const PAGE = 90;
const fmtDur = (ms) => {
  const s = Math.max(0, Math.round((ms || 0) / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};

function pickFromSystem({ image = true, video = true, multiple = false } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = [image ? 'image/*' : '', video ? 'video/*' : ''].filter(Boolean).join(',');
    input.multiple = !!multiple;
    input.hidden = true;
    document.body.append(input);
    let settled = false;
    const finish = (files) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('focus', onFocus);
      input.removeEventListener('change', onChange);
      input.removeEventListener('cancel', onCancel);
      input.remove();
      resolve(files);
    };
    const onChange = () => finish(input.files?.length ? Array.from(input.files) : null);
    const onCancel = () => finish(null);
    const onFocus = () => setTimeout(() => {
      // iOS may deliver the file-input change event shortly after the app regains focus.
      if (!settled && !input.files?.length) finish(null);
    }, 1500);
    input.addEventListener('change', onChange, { once: true });
    input.addEventListener('cancel', onCancel, { once: true });
    window.addEventListener('focus', onFocus, { once: true });
    input.click();
  });
}

export function pickFromGallery({ image = true, video = true, multiple = false, max = 10, label = '' } = {}) {
  return new Promise((resolve) => {
    const isIOS = window.Capacitor?.getPlatform?.() === 'ios';
    if (isIOS) { pickFromSystem({ image, video, multiple }).then(resolve); return; }
    const P = galleryPlugin();
    if (!P) { toast('معرض NEXORA الداخلي غير متاح في هذه النسخة. حدّث التطبيق ثم جرّب مجدداً.', 'err'); resolve(null); return; }
    const baseType = image && video ? 'all' : image ? 'image' : 'video';
    const st = {
      perm: 'checking', tab: baseType, album: '', albumName: 'الأحدث', albums: [], total: 0,
      items: 0, offset: 0, more: true, loading: false, gen: 0, sel: [], busy: false, closed: false, albumsOpen: false, permanent: false,
    };
    const confirmLabel = label || 'تم';

    // ---------- thumbnails (small queue so the bridge is never flooded) ----------
    let active = 0;
    const queue = [];
    const pump = () => {
      while (active < 3 && queue.length) {
        const job = queue.shift();
        if (st.closed) return;
        if (!job.want || !job.el.isConnected) { job.state = 0; continue; }
        job.state = 2; active++;
        P.thumb({ id: String(job.id), type: job.type, size: job.size })
          .then((r) => { job.state = 3; job.img.src = r.data; job.el.classList.add('ready'); })
          .catch(() => { job.state = 3; job.el.classList.add('nothumb'); })
          .finally(() => { active--; pump(); });
      }
    };
    const request = (job) => { if (job.state === 0) { job.state = 1; queue.push(job); pump(); } };
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const job = e.target._job;
        if (!job) continue;
        job.want = e.isIntersecting;
        if (e.isIntersecting) request(job);
      }
    }, { root: null, rootMargin: '300px' });

    // ---------- DOM ----------
    const title = h('span', { class: 'gal-title' }, st.albumName);
    const chev = icon('chevd', 18);
    const albumBtn = h('button', { class: 'gal-album', type: 'button', 'aria-label': 'اختيار الألبوم', onclick: () => toggleAlbums() }, title, chev);
    const closeBtn = h('button', { class: 'gal-x', type: 'button', 'aria-label': 'إغلاق', onclick: () => done(null) }, icon('close', 22));
    const head = h('div', { class: 'gal-head' }, closeBtn, albumBtn);

    const tabBtns = {};
    const mkTab = (key, text) => { const b = h('button', { class: 'gal-tab', type: 'button', onclick: () => setTab(key) }, text); tabBtns[key] = b; return b; };
    const tabs = image && video ? h('div', { class: 'gal-tabs' }, mkTab('all', 'الكل'), mkTab('image', 'صور'), mkTab('video', 'فيديو')) : null;

    const banner = h('div', { class: 'gal-banner', hidden: true },
      h('span', null, 'سمحت بالوصول لبعض الصور فقط'),
      h('button', { type: 'button', onclick: () => askAccess() }, 'تعديل'));
    const grid = h('div', { class: 'gal-grid' });
    const note = h('div', { class: 'gal-note' });
    const sentinel = h('div', { class: 'gal-sentinel' });
    const scroller = h('div', { class: 'gal-scroll' }, banner, grid, note, sentinel);
    const permBox = h('div', { class: 'gal-perm', hidden: true });
    const albumsBox = h('div', { class: 'gal-albums', hidden: true });
    const busyBox = h('div', { class: 'gal-busy', hidden: true }, h('div', { class: 'gal-spin' }), h('div', null, 'جارٍ تجهيز الملفات...'));
    const countTxt = h('span', { class: 'gal-count' });
    const okBtn = h('button', { class: 'gal-ok', type: 'button', onclick: () => finish(st.sel.slice()) }, confirmLabel);
    const bar = multiple ? h('div', { class: 'gal-bar', hidden: true }, countTxt, okBtn) : null;
    const el = h('div', { class: 'gal-screen', role: 'dialog', 'aria-label': 'الاستوديو', dir: 'rtl' },
      head, tabs, scroller, permBox, albumsBox, bar, busyBox);

    const sentinelIO = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) loadMore(false); }, { root: null, rootMargin: '700px' });

    // ---------- finishing ----------
    function cleanup() {
      st.closed = true;
      io.disconnect(); sentinelIO.disconnect();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('hashchange', onHash);
      el.remove();
    }
    function done(result) { if (st.closed) return; cleanup(); resolve(result); }
    async function finish(items) {
      if (st.busy || !items.length) return;
      st.busy = true; busyBox.hidden = false;
      try {
        const files = [];
        for (const it of items) files.push(await fileFromGallery(P, it));
        done(files);
      } catch (e) {
        toast(e?.message || 'تعذر تجهيز الملف', 'err');
        st.busy = false; busyBox.hidden = true;
      }
    }
    const onHash = () => done(null);
    const onVisible = () => { if (!document.hidden && (st.perm === 'denied' || st.perm === 'need') && !st.closed) init(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('hashchange', onHash);
    el.addEventListener('m17:back', () => { if (st.albumsOpen) toggleAlbums(false); else done(null); });

    // ---------- selection ----------
    const selIndex = (id) => st.sel.findIndex((s) => s.id === id);
    function paintSelection() {
      if (!multiple) return;
      for (const t of grid.children) {
        const i = selIndex(t._item.id);
        t.classList.toggle('sel', i >= 0);
        t._chk.textContent = i >= 0 ? String(i + 1) : '';
      }
      bar.hidden = st.sel.length === 0;
      countTxt.textContent = st.sel.length + ' محدد';
    }
    function onTap(item) {
      if (!multiple) { finish([item]); return; }
      const i = selIndex(item.id);
      if (i >= 0) st.sel.splice(i, 1);
      else if (st.sel.length >= max) { toast('الحد الأقصى ' + max + ' ملفات', 'err'); return; }
      else st.sel.push(item);
      paintSelection();
    }

    // ---------- grid ----------
    function makeTile(item) {
      const img = h('img', { alt: '', draggable: 'false', decoding: 'async' });
      const chk = multiple ? h('span', { class: 'gal-chk' }) : null;
      const t = h('button', { class: 'gal-tile', type: 'button', 'aria-label': item.type === 'video' ? 'فيديو' : 'صورة', onclick: () => onTap(item) },
        img, h('span', { class: 'gal-ph' }, icon('image', 22)),
        item.type === 'video' ? h('span', { class: 'gal-vid' }, icon('video', 14), item.dur ? fmtDur(item.dur) : '') : null, chk);
      t._item = item; t._chk = chk;
      t._job = { id: item.id, type: item.type, size: 256, el: t, img, state: 0, want: false };
      io.observe(t);
      return t;
    }
    function paintNote() {
      if (st.loading) { note.textContent = st.items ? 'جارٍ التحميل...' : ''; note.classList.remove('empty'); return; }
      if (!st.items) { note.textContent = 'ما في صور أو فيديوهات هون'; note.classList.add('empty'); } else { note.textContent = ''; note.classList.remove('empty'); }
    }
    async function loadMore(reset) {
      if (st.closed || !(st.perm === 'granted' || st.perm === 'limited')) return;
      if (!reset && (st.loading || !st.more)) return;
      const gen = ++st.gen;
      if (reset) {
        for (const t of [...grid.children]) io.unobserve(t);
        clear(grid); st.items = 0; st.offset = 0; st.more = true; scroller.scrollTop = 0;
      }
      st.loading = true; paintNote();
      try {
        const r = await P.list({ type: st.tab, bucketId: st.album, offset: st.offset, limit: PAGE });
        if (gen !== st.gen || st.closed) return;
        const items = r.items || [];
        const frag = document.createDocumentFragment();
        for (const it of items) frag.append(makeTile(it));
        grid.append(frag);
        st.items += items.length; st.offset += items.length;
        st.more = !!r.hasMore && items.length > 0;
        paintSelection();
      } catch (e) {
        if (gen !== st.gen) return;
        st.more = false;
        toast('تعذر تحميل الصور', 'err');
      } finally {
        if (gen === st.gen) { st.loading = false; paintNote(); }
      }
    }
    function setTab(key) {
      if (st.tab === key) return;
      st.tab = key; paintTabs(); loadMore(true);
    }
    function paintTabs() { for (const k of Object.keys(tabBtns)) tabBtns[k].classList.toggle('on', st.tab === k); }

    // ---------- albums ----------
    async function loadAlbums() {
      try {
        const r = await P.albums({ type: baseType });
        st.albums = r.albums || []; st.total = r.total || 0;
      } catch { st.albums = []; st.total = 0; }
    }
    function toggleAlbums(force) {
      const open = typeof force === 'boolean' ? force : !st.albumsOpen;
      st.albumsOpen = open;
      albumsBox.hidden = !open;
      chev.style.transform = open ? 'rotate(180deg)' : '';
      if (!open) return;
      clear(albumsBox);
      const row = (name, count, cover, id) => {
        const img = h('img', { alt: '', draggable: 'false' });
        const th = h('span', { class: 'gal-athumb' }, img, h('span', { class: 'gal-ph' }, icon('image', 18)));
        const b = h('button', { class: 'gal-arow' + (st.album === id ? ' on' : ''), type: 'button', onclick: () => pickAlbum(id, name) },
          th, h('span', { class: 'gal-aname' }, name), h('span', { class: 'gal-acount' }, String(count)));
        if (cover) jobs.push({ id: cover.id, type: cover.type, size: 128, el: th, img, state: 0, want: true });
        return b;
      };
      const jobs = [];
      albumsBox.append(row('الأحدث', st.total, st.albums[0] ? { id: st.albums[0].coverId, type: st.albums[0].coverType } : null, ''));
      for (const a of st.albums) albumsBox.append(row(a.name || 'بدون اسم', a.count, { id: a.coverId, type: a.coverType }, a.id));
      jobs.forEach(request); // only now are the rows attached to the page
    }
    function pickAlbum(id, name) {
      st.album = id; st.albumName = name; title.textContent = name;
      toggleAlbums(false); loadMore(true);
    }

    // ---------- permission ----------
    function paintPerm() {
      const ok = st.perm === 'granted' || st.perm === 'limited';
      permBox.hidden = ok || st.perm === 'checking';
      scroller.hidden = !ok; head.classList.toggle('dim', !ok);
      if (tabs) tabs.hidden = !ok;
      albumBtn.hidden = !ok;
      banner.hidden = st.perm !== 'limited';
      clear(permBox);
      if (st.perm === 'need' || st.perm === 'denied') {
        const denied = st.perm === 'denied';
        permBox.append(
          h('div', { class: 'gal-perm-ic' }, icon('image', 44)),
          h('h3', null, denied ? 'الإذن غير مفعّل' : 'اسمح لـNEXORA بالوصول لصورك'),
          h('p', null, denied
            ? 'ما انسمح بالوصول للصور. فعّل «الصور والفيديو» من إعدادات التطبيق، وارجع هون.'
            : 'عشان تختار الصور والفيديوهات مباشرة من داخل التطبيق. ما بنشوف ولا بنرفع إلا اللي بتختاره.'),
          denied
            ? h('button', { class: 'gal-primary', type: 'button', onclick: () => { try { P.openSettings()?.catch?.(() => {}); } catch {} } }, 'فتح الإعدادات')
            : h('button', { class: 'gal-primary', type: 'button', onclick: () => askAccess() }, 'السماح بالوصول'),
          denied && !st.permanent ? h('button', { class: 'gal-link', type: 'button', onclick: () => askAccess() }, 'جرّب مرة ثانية') : null,
          null);
      }
    }
    async function askAccess() {
      let r;
      const t0 = Date.now();
      try { r = await P.requestAccess(); } catch { r = { status: 'denied' }; }
      if (st.closed) return;
      if (r.status === 'granted' || r.status === 'limited') await init();
      else {
        // Android answers instantly (no dialog) once the person has refused twice: only Settings can help then.
        if (Date.now() - t0 < 350 && st.perm === 'denied') st.permanent = true;
        st.perm = 'denied'; paintPerm();
      }
    }
    async function init() {
      let s;
      try { s = (await P.status()).status; } catch { toast('تعذّر تشغيل معرض NEXORA الداخلي. حدّث التطبيق ثم أعد المحاولة.', 'err'); done(null); return; }
      if (st.closed) return;
      try { P.cleanup?.().catch(() => {}); } catch {}
      if (s === 'granted' || s === 'limited') {
        const first = st.perm !== s;
        st.perm = s; paintPerm(); paintTabs();
        if (first || !st.items) { await loadAlbums(); await loadMore(true); }
      } else { st.perm = st.perm === 'denied' ? 'denied' : 'need'; paintPerm(); }
    }

    paintTabs(); paintPerm();
    document.body.append(el);
    sentinelIO.observe(sentinel);
    init();
  });
}
