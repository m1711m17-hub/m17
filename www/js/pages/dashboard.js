// "لوحة المعلومات" — rewards & challenges centre. Everything here is read from / written to the real backend;
// where the owner has not activated a feature yet (packages, challenges, memberships) the card says so honestly.
import { h, icon, clear, toast, sheet, actionSheet, avatar, compact } from '../lib/dom.js';
import { sb, state, compressImage } from '../api.js';
import { verificationSheet, verificationStatus } from '../lib/verify.js';
import { openExternal } from '../update.js';

// موقع شحن الماس (NEXORA PRO): يتحقق من الحساب ويدفع العميل ثم يُضاف الرصيد تلقائياً.
const RECHARGE_URL = 'https://m1711m17-hub.github.io/m17/recharge/';

// Artwork cut from the approved design (www/img). Decorative only, so empty alt.
const IMG = (name, cls = '') => h('img', { class: 'ds-img ' + cls, src: `img/${name}.png`, alt: '', draggable: 'false' });
const safe = (p, fallback) => Promise.resolve(p).catch(() => fallback);
const num = (n) => Number(n || 0).toLocaleString('en-US');
const CUR = { SYP: 'ل.س', USD: '$', TRY: '₺', EUR: '€' };
const price = (minor, cur) => `${num(minor)} ${CUR[cur] || cur || ''}`.trim();
const CADENCE = { daily: 'يومي', weekly: 'أسبوعي', monthly: 'شهري' };
const TOPUP_STATUS = { pending: 'قيد المراجعة', approved: 'تمت الموافقة', rejected: 'مرفوض' };
const ENTRY_STATUS = { joined: 'منضم', submitted: 'قيد المراجعة', approved: 'مكتمل', rejected: 'مرفوض' };
const dateFmt = (iso) => new Date(iso).toLocaleDateString('ar', { day: 'numeric', month: 'short', year: 'numeric' });

function endsLabel(iso) {
  if (!iso) return 'بدون موعد نهائي';
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'انتهى';
  const days = Math.ceil(ms / 86400000);
  if (ms < 86400000) return 'ينتهي اليوم';
  return days === 1 ? 'ينتهي غداً' : `ينتهي بعد ${days} أيام`;
}

const ext = (type) => (type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg');

/** Compress a picked photo and upload it to the private proofs bucket; returns the storage path. */
async function uploadProof(file) {
  if (!file || !file.type.startsWith('image/')) throw new Error('اختر صورة فقط');
  const body = await compressImage(file);
  if (!/^image\/(jpeg|png|webp)$/.test(body.type)) throw new Error('الصيغة غير مدعومة. استخدم JPG أو PNG أو WEBP');
  if (body.size > 5 * 1024 * 1024) throw new Error('حجم الصورة أكبر من 5 ميغابايت');
  const path = `${state.me.id}/${crypto.randomUUID()}.${ext(body.type)}`;
  await sb.storage.upload('store-proofs', path, body);
  return path;
}

export async function dashboardPage(root) {
  const me = state.me;
  const S = { d: null, tiers: [], challenges: [], entries: [], verif: 'none' };
  const body = h('div', { class: 'page ds-page' }, h('div', { class: 'skeleton post-sk' }), h('div', { class: 'skeleton post-sk' }));

  const copyId = async () => {
    try { await navigator.clipboard.writeText('@' + me.username); toast('تم نسخ المعرّف', 'ok'); } catch { toast('تعذّر النسخ', 'err'); }
  };
  const moreBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'المزيد', onclick: () => actionSheet('لوحة المعلومات', [
    { label: 'سجل الرصيد والمكافآت', icon: 'list', run: ledgerSheet },
    { label: 'نسخ المعرّف', icon: 'copy', run: copyId },
    { label: 'تحديث البيانات', icon: 'flip', run: () => reload(true) },
  ]) }, icon('more', 22));
  const back = h('button', { class: 'ds-back', type: 'button', 'aria-label': 'رجوع', onclick: () => (history.length > 1 ? history.back() : (location.hash = '#/home')) }, h('span', { class: 'ds-chev', 'aria-hidden': 'true' }));
  const header = h('header', { class: 'ds-top' }, back,
    h('div', { class: 'ds-title' }, h('b', null, 'لوحة المعلومات'), h('small', null, 'مركز الجوائز والتحديات')),
    h('img', { class: 'ds-logo', src: 'img/logo.png', alt: 'NEXORA' }), moreBtn);
  root.append(header, body);

  // ---------------- data ----------------
  async function loadEntries() {
    S.entries = await safe(sb.from('challenge_entries').select('*').eq('user_id', me.id), []);
  }
  async function load() {
    // The owner may have approved verification since the app was opened: refresh the flag first.
    const fresh = await safe(sb.from('profiles').select('is_verified').eq('id', me.id).one(), null);
    if (fresh && typeof fresh.is_verified === 'boolean') me.is_verified = fresh.is_verified;
    const [d, tiers, challenges, verif] = await Promise.all([
      safe(sb.rpc('my_dashboard'), null),
      safe(sb.from('membership_tiers').select('code,title,description,benefits,sort_order').order('sort_order'), []),
      safe(sb.from('nexora_challenges').select('*').eq('status', 'active').order('ends_at', { ascending: true }), []),
      safe(verificationStatus(me), 'none'),
    ]);
    S.d = d; S.tiers = tiers; S.verif = verif;
    S.challenges = challenges.filter((c) => new Date(c.starts_at) <= new Date() && (!c.ends_at || new Date(c.ends_at) > new Date()));
    await loadEntries();
  }
  async function reload(showToast) {
    await load(); paint();
    if (showToast) toast(S.d ? 'تم تحديث البيانات' : 'تعذّر تحديث البيانات', S.d ? 'ok' : 'err');
  }
  const entryOf = (c) => S.entries.find((e) => e.challenge_id === c.id);

  // ---------------- sheets ----------------
  function ledgerSheet() {
    sheet('سجل الرصيد والمكافآت', async (box) => {
      box.append(h('div', { class: 'skeleton row-sk' }));
      try {
        const rows = await sb.from('wallet_ledger').select('*').eq('user_id', me.id).order('created_at', { ascending: false }).limit(40);
        clear(box);
        if (!rows.length) return box.append(h('div', { class: 'empty small' }, 'لا توجد حركات بعد. استلم هديتك اليومية لتظهر هنا.'));
        rows.forEach((r) => {
          const sign = r.direction === 'debit' ? '−' : '+';
          const parts = [];
          if (r.diamonds) parts.push(`${sign}${num(r.diamonds)} ماسة`);
          if (r.points) parts.push(`${sign}${num(r.points)} نقطة`);
          box.append(h('div', { class: 'ds-led' + (r.direction === 'debit' ? ' out' : '') },
            h('div', { class: 'grow' }, h('b', null, r.description || 'حركة'), h('div', { class: 'muted small' }, dateFmt(r.created_at))),
            h('span', { class: 'ds-led-amt' }, parts.join(' · ') || '—')));
        });
      } catch (e) { clear(box).append(h('div', { class: 'empty small' }, e.message || 'تعذّر تحميل السجل')); }
    }, { full: true });
  }

  /** زرّا «شحن» و«شحن الآن»: يفتحان موقع الشحن في المتصفح مع تعبئة اسم المستخدم (التأكيد يبقى بيد المستخدم في الموقع). */
  function openRecharge() {
    const url = RECHARGE_URL + (me?.username ? '?u=' + encodeURIComponent(me.username) : '');
    openExternal(url).catch(() => toast('تعذّر فتح موقع الشحن', 'err'));
  }

  // النموذج القديم داخل التطبيق (طلب يدوي بإيصال) — لم يعد مربوطاً بأي زر؛ أُبقي للرجوع إليه.
  function topupSheet() {
    sheet('شحن رصيد الماس', async (box, close) => {
      box.append(h('div', { class: 'skeleton row-sk' }));
      const [pk, cfgRow, mine] = await Promise.all([
        safe(sb.from('diamond_packages').select('*').eq('is_active', true).order('sort_order'), []),
        safe(sb.from('app_settings').select('value').eq('key', 'store_config').one(), null),
        safe(sb.from('topup_requests').select('id,package_code,amount_minor,currency,diamonds_to_credit,status,admin_note,created_at').eq('user_id', me.id).order('created_at', { ascending: false }).limit(10), []),
      ]);
      clear(box);
      const cfg = cfgRow?.value || {};
      const packs = pk.filter((p) => Number(p.price_minor) > 0);
      const payReady = !!cfg.qr_url && cfg.enabled !== false;

      const historyBlock = () => (mine.length ? h('div', { class: 'ds-hist' }, h('h4', null, 'طلبات الشحن السابقة'), mine.map((r) =>
        h('div', { class: 'ds-led' }, h('div', { class: 'grow' }, h('b', null, `${num(r.diamonds_to_credit)} ماسة · ${price(r.amount_minor, r.currency)}`), h('div', { class: 'muted small' }, dateFmt(r.created_at) + (r.status === 'rejected' && r.admin_note ? ' · ' + r.admin_note : ''))),
          h('span', { class: 'ds-pill ' + r.status }, TOPUP_STATUS[r.status] || r.status)))) : null);

      if (!packs.length) {
        box.append(
          h('div', { class: 'ds-note' }, IMG('gems', 'ds-note-art'), h('div', null, h('b', null, 'الشحن غير مفعّل حالياً'), h('p', { class: 'muted small' }, 'لم تُضف إدارة NEXORA باقات الشحن وأسعارها بعد. سيظهر هنا اختيار الباقة وطريقة الدفع بمجرد تفعيلها.'))),
          historyBlock());
        return;
      }

      let chosen = packs[0], file = null;
      const list = h('div', { class: 'ds-packs' });
      const paintPacks = () => { clear(list); packs.forEach((p) => list.append(h('button', { class: 'ds-pack' + (p === chosen ? ' on' : ''), type: 'button', onclick: () => { chosen = p; paintPacks(); paintTotal(); } },
        IMG('gem', 'ds-pack-gem'), h('b', null, num(p.diamonds + (p.bonus_diamonds || 0)) + ' ماسة'), p.bonus_diamonds ? h('span', { class: 'ds-bonus' }, `${num(p.bonus_diamonds)} ماسة هدية`) : null, h('span', { class: 'muted small' }, price(p.price_minor, p.currency))))); };
      const total = h('div', { class: 'ds-total' });
      const paintTotal = () => { total.textContent = `المبلغ المطلوب: ${price(chosen.price_minor, chosen.currency)} · ستحصل على ${num(chosen.diamonds + (chosen.bonus_diamonds || 0))} ماسة`; };
      paintPacks(); paintTotal();

      const ref = h('input', { class: 'pf-input', maxlength: 80, placeholder: 'رقم العملية (اختياري)' });
      const picked = h('span', { class: 'muted small' }, 'لم تُرفق صورة بعد');
      const input = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' }, 'data-gallery-label': 'اختيار', onchange: () => { file = input.files[0] || null; picked.textContent = file ? file.name || 'تم اختيار صورة' : 'لم تُرفق صورة بعد'; } });
      const msg = h('div', { class: 'pf-lerr', role: 'alert' });
      const send = h('button', { class: 'btn primary block lg', type: 'button', disabled: !payReady || undefined, onclick: async () => {
        msg.textContent = '';
        if (!file) { msg.textContent = 'أرفق صورة إيصال التحويل أولاً.'; return; }
        send.disabled = true; send.textContent = 'جارٍ إرسال الطلب…';
        try {
          const path = await uploadProof(file);
          await sb.from('topup_requests').insert({
            user_id: me.id, package_code: chosen.code, amount_minor: chosen.price_minor, currency: chosen.currency,
            payment_method: 'qr', receipt_url: path, status: 'pending',
            diamonds_to_credit: chosen.diamonds + (chosen.bonus_diamonds || 0), payment_reference: ref.value.trim() || null,
          });
          toast('تم إرسال طلب الشحن للمراجعة', 'ok'); close();
        } catch (e) { msg.textContent = e.message || 'تعذّر إرسال الطلب'; send.disabled = false; send.textContent = 'إرسال طلب الشحن'; }
      } }, 'إرسال طلب الشحن');

      box.append(
        h('p', { class: 'muted small' }, 'اختر الباقة، حوّل المبلغ عبر طريقة الدفع الموضّحة، ثم أرفق صورة الإيصال. يضيف المالك الماس إلى رصيدك بعد التحقق من الدفع.'),
        list,
        total,
        payReady
          ? h('div', { class: 'ds-pay' }, h('b', null, 'طريقة الدفع'), h('img', { src: cfg.qr_url, alt: 'باركود الدفع', loading: 'lazy' }))
          : h('div', { class: 'ds-warn' }, 'لم يضف المالك طريقة الدفع بعد؛ لا تحوّل أي مبلغ الآن.'),
        h('label', { class: 'pf-field' }, h('span', { class: 'pf-flabel' }, 'رقم العملية'), ref),
        h('div', { class: 'pf-field ds-file' }, h('span', { class: 'pf-flabel' }, 'صورة الإيصال'), h('div', { class: 'row between' }, picked, h('button', { class: 'btn ghost sm', type: 'button', onclick: () => input.click() }, 'اختيار صورة')), input),
        msg, send, historyBlock());
    }, { full: true });
  }

  function challengeRow(c, onChange) {
    const e = entryOf(c);
    const st = e?.status;
    const target = Math.max(1, Number(c.target_value) || 1);
    const pct = st === 'approved' ? 100 : Math.min(100, Math.round(((e?.progress || 0) / target) * 100));
    const actions = h('div', { class: 'ds-chal-act' });
    const busy = (btn, fn) => async () => { btn.disabled = true; try { await fn(); } catch (er) { toast(er.message || 'تعذّر تنفيذ العملية', 'err'); btn.disabled = false; } };
    if (!e) {
      const b = h('button', { class: 'btn primary', type: 'button' }, 'انضم للتحدي');
      b.onclick = busy(b, async () => { await sb.from('challenge_entries').insert({ challenge_id: c.id, user_id: me.id, status: 'joined' }); toast('تم انضمامك للتحدي', 'ok'); await loadEntries(); onChange(); });
      actions.append(b);
    } else if (st === 'joined') {
      const input = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' }, 'data-gallery-label': 'إرسال' });
      const b = h('button', { class: 'btn primary', type: 'button', onclick: () => input.click() }, 'إرسال إثبات الإنجاز');
      input.onchange = busy(b, async () => {
        const f = input.files[0]; if (!f) { b.disabled = false; return; }
        b.textContent = 'جارٍ الرفع…';
        const path = await uploadProof(f);
        await sb.from('challenge_entries').update({ proof_url: path, status: 'submitted' }).eq('id', e.id);
        toast('تم إرسال الإثبات للمراجعة', 'ok'); await loadEntries(); onChange();
      });
      actions.append(b, input);
    } else {
      actions.append(h('span', { class: 'ds-pill ' + st }, st === 'approved' ? 'مكتمل ✓ — استلمت الجائزة' : (ENTRY_STATUS[st] || st)));
      if (st === 'rejected' && e.admin_note) actions.append(h('span', { class: 'muted small' }, e.admin_note));
    }
    return h('article', { class: 'ds-chal-row' },
      h('div', { class: 'row between' }, h('b', null, c.title), h('span', { class: 'ds-chip' }, (CADENCE[c.cadence] || 'خاص'))),
      c.description ? h('p', { class: 'muted small' }, c.description) : null,
      h('div', { class: 'ds-meta' }, h('span', null, endsLabel(c.ends_at)), h('span', null, `الجائزة: ${num(c.reward_diamonds)} ماسة` + (c.reward_points ? ` + ${num(c.reward_points)} نقطة` : ''))),
      h('div', { class: 'ds-bar', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: { width: pct + '%' } })),
      h('div', { class: 'muted small' }, e ? `التقدّم: ${num(e.progress)} / ${num(target)}` : `الهدف: ${num(target)}`),
      actions);
  }

  function challengesSheet() {
    sheet('التحديات والمسابقات', (box) => {
      const paintList = () => {
        clear(box);
        if (!S.challenges.length) return box.append(h('div', { class: 'empty small' }, 'لا توجد تحديات نشطة حالياً.'));
        S.challenges.forEach((c) => box.append(challengeRow(c, () => { paintList(); paint(); })));
      };
      paintList();
    }, { full: true });
  }

  function ladder() {
    const steps = [{ code: 'regular', title: 'عضو عادي', sort_order: 0, benefits: ['حساب مجاني بكل الميزات الأساسية'] }, ...S.tiers];
    return steps;
  }
  const currentOrder = () => S.d?.tier?.sort_order ?? 0;

  function ladderSheet() {
    sheet('مستويات العضوية', (box) => {
      const cur = currentOrder();
      ladder().forEach((t) => box.append(h('div', { class: 'ds-tier' + (t.sort_order === cur ? ' on' : '') },
        h('div', { class: 'row between' }, h('b', null, t.title), t.sort_order === cur ? h('span', { class: 'ds-chip gold' }, 'مستواك الحالي ★') : null),
        t.description ? h('p', { class: 'muted small' }, t.description) : null,
        Array.isArray(t.benefits) && t.benefits.length ? h('ul', null, t.benefits.map((b) => h('li', null, String(b)))) : null)));
      box.append(h('p', { class: 'muted small ds-tier-note' }, 'تُمنح مستويات العضوية من إدارة NEXORA، ولا توجد ترقية مدفوعة داخل التطبيق حالياً.'));
    }, { full: true });
  }

  async function claimDaily(btn) {
    btn.disabled = true;
    try {
      const r = await sb.rpc('claim_daily_gift');
      S.d.daily_claimed = true;
      if (r?.ok) {
        S.d.diamonds = Number(S.d.diamonds || 0) + Number(r.diamonds || 0);
        S.d.points = Number(S.d.points || 0) + Number(r.points || 0);
        toast(`حصلت على ${num(r.diamonds)} ماسة و${num(r.points)} نقطة`, 'ok');
      } else toast(r?.message || 'استلمت هديتك اليومية بالفعل');
      paint();
    } catch (e) { toast(e.message || 'تعذّر استلام الهدية', 'err'); btn.disabled = false; }
  }

  // ---------------- sections ----------------
  const card = (cls, ...kids) => h('section', { class: 'ds-card ' + cls }, ...kids);
  const gbtn = (kids, fn, cls = '') => h('button', { class: 'ds-btn ' + cls, type: 'button', onclick: fn }, ...[].concat(kids));
  const arrow = () => h('span', { class: 'ds-arr', 'aria-hidden': 'true' }, '←');

  function profileCard(d) {
    const tierTitle = d.tier?.title || 'عضو عادي';
    const tile = (ic, n, label, cls) => h('div', { class: 'ds-stat ' + cls }, IMG(ic, 'ds-stat-ic'), h('b', null, compact(Number(n || 0))), h('span', null, label));
    return card('ds-profile',
      h('div', { class: 'ds-pr-row' },
        h('div', { class: 'ds-wallet' },
          h('div', { class: 'ds-bal' }, IMG('gem', 'ds-gem'), h('div', { class: 'ds-bal-n' }, h('b', null, num(d.diamonds)), h('small', null, 'ماسة'))),
          gbtn([IMG('i-wallet', 'ds-btn-ic'), 'شحن'], openRecharge, 'blue')),
        h('div', { class: 'ds-id' },
          h('div', { class: 'ds-name' }, me.role === 'OWNER' ? IMG('crown', 'ds-crown') : null, h('b', null, me.display_name || me.username)),
          h('div', { class: 'ds-level' }, IMG('i-rs-star', 'ds-lv-ic'), tierTitle),
          h('button', { class: 'ds-idrow', type: 'button', 'aria-label': 'نسخ المعرّف', onclick: copyId }, icon('copy', 15), h('span', { dir: 'ltr' }, 'ID: @' + me.username))),
        h('div', { class: 'ds-av' }, h('span', { class: 'ds-av-ring' }, avatar(me, 78)), me.is_verified ? h('span', { class: 'pf-av-ver', 'aria-label': 'حساب موثّق' }, '✓') : null)),
      h('div', { class: 'ds-stats' },
        tile('i-giftt', d.gifts_received, 'هدايا', 't-gold'), tile('i-share', d.shares, 'مشاركة', 't-green'), tile('i-chat', d.comments, 'تعليق', 't-cyan'),
        tile('i-heart', d.likes, 'إعجاب', 't-pink'), tile('i-eye', d.visits, 'زيارات', 't-violet')));
  }

  function challengesCard() {
    const f = S.challenges[0];
    let box;
    if (!f) {
      box = h('div', { class: 'ds-ch-box empty' }, h('b', null, 'لا توجد تحديات نشطة حالياً'), h('span', { class: 'muted small' }, 'ستظهر هنا التحديات الجديدة عندما تعلنها إدارة NEXORA.'));
    } else {
      const e = entryOf(f);
      const target = Math.max(1, Number(f.target_value) || 1);
      const pct = e?.status === 'approved' ? 100 : Math.min(100, Math.round(((e?.progress || 0) / target) * 100));
      box = h('div', { class: 'ds-ch-box' },
        h('div', { class: 'ds-ch-row' }, h('span', { class: 'ds-chip', title: f.title }, f.title), h('span', { class: 'ds-ends' }, 'ينتهي: ' + endsLabel(f.ends_at).replace('ينتهي ', ''))),
        h('div', { class: 'ds-ch-row' },
          h('span', { class: 'ds-prize' }, 'الجائزة:', h('b', null, num(f.reward_diamonds)), IMG('gem', 'ds-prize-gem')),
          h('div', { class: 'ds-prog' }, h('span', null, e ? (e.status === 'submitted' ? 'قيد المراجعة' : e.status === 'approved' ? 'مكتمل' : `أكمل ${pct}%`) : 'لم تنضم بعد'), h('div', { class: 'ds-bar', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: { width: pct + '%' } })))));
    }
    return card('ds-chal',
      h('div', { class: 'ds-ch-head' }, IMG('trophy-s', 'ds-ico-s'), h('div', null, h('h3', null, 'التحديات والمسابقات'), h('p', { class: 'muted small' }, 'شارك في التحديات واربح جوائز مذهلة'))),
      h('div', { class: 'ds-ch-body' },
        box,
        h('div', { class: 'ds-ch-left' }, IMG('trophy', 'ds-trophy'), f ? gbtn(['عرض جميع التحديات', arrow()], challengesSheet, 'ghost') : null)));
  }

  /** Small card: title + icon on top, text and button on the right, artwork on the left. */
  function pair({ title, ic, sub, art, btn, badge, cls = '' }) {
    return card('ds-pair ' + cls,
      h('div', { class: 'ds-pair-head' }, IMG(ic, 'ds-ico-s'), h('h4', null, title)),
      h('div', { class: 'ds-pair-body' },
        h('div', { class: 'ds-pair-txt' }, h('p', { class: 'muted small' }, sub), btn),
        h('div', { class: 'ds-pair-art' }, IMG(art, 'ds-pair-img'), badge)));
  }

  function giftsCard(d) {
    const claimed = !!d.daily_claimed;
    return pair({ title: 'الهدايا والمكافآت', ic: 'i-giftc', sub: claimed ? 'استلمت هديتك اليوم' : 'احصل على هدايا ومكافآت يومية', art: 'gift',
      badge: claimed ? null : h('span', { class: 'ds-notif', 'aria-label': 'هدية جديدة' }, '1'),
      btn: claimed ? gbtn(['سجل المكافآت', arrow()], ledgerSheet, 'violet') : gbtn(['فتح الصندوق', arrow()], (e) => claimDaily(e.currentTarget), 'violet') });
  }
  function topupCard() {
    return pair({ title: 'شحن الرصيد', ic: 'i-wallet', sub: 'اشحن رصيدك واحصل على المزيد', art: 'gems', btn: gbtn(['شحن الآن', arrow()], openRecharge, 'blue') });
  }
  function verifyCard() {
    const v = S.verif;
    const btn = v === 'verified' ? h('span', { class: 'ds-state ok' }, icon('check', 15), 'حسابك موثّق')
      : gbtn([v === 'pending' ? 'قيد المراجعة' : v === 'rejected' ? 'إعادة الطلب' : 'طلب التوثيق', arrow()], () => verificationSheet(me, async () => { S.verif = await safe(verificationStatus(me), 'pending'); paint(); }), 'blue');
    return pair({ title: 'مركز التوثيق', ic: 'i-checkc', sub: v === 'verified' ? 'العلامة الزرقاء ظاهرة بجانب اسمك' : 'احصل على شارة التوثيق الرسمية', art: 'seal', btn });
  }
  function memberCard(d) {
    return pair({ title: 'مستويات العضوية', ic: 'i-crownc', sub: d.tier ? `مستواك: ${d.tier.title}` : 'ارتق بمستواك واحصل على مزايا أكبر', art: 'shield',
      btn: gbtn([IMG('i-rs-star', 'ds-btn-ic'), 'مستواي الحالي'], ladderSheet, 'gold') });
  }

  function ladderStrip() {
    const cur = currentOrder();
    const icons = ['i-l-person', 'i-l-star1', 'i-l-star2', 'i-l-star3', 'i-l-gem', 'i-l-crown'];
    return h('section', { class: 'ds-card ds-ladder' }, h('i', { class: 'ds-ladder-line', 'aria-hidden': 'true' }),
      ladder().map((t, i) => h('button', { class: 'ds-step' + (t.sort_order === cur ? ' on' : t.sort_order < cur ? ' done' : ''), type: 'button', onclick: ladderSheet },
        IMG(icons[i] || 'i-l-star1', 'ds-step-ic'), h('span', { class: 'ds-step-t' }, t.title))));
  }

  function rewardStats(d) {
    const c = (ic, n, label) => h('div', { class: 'ds-rs' }, IMG(ic, 'ds-rs-ic'), h('b', null, compact(Number(n || 0))), h('span', null, label));
    return card('ds-rstats',
      h('div', { class: 'ds-pair-head' }, IMG('i-bars', 'ds-ico-s'), h('h4', null, 'إحصائيات الجوائز')),
      h('div', { class: 'ds-rs-grid' }, c('i-rs-coins', d.points, 'نقاطك'), c('i-rs-star', d.challenges_done, 'تحديات مكتملة'), c('i-rs-gem', d.diamonds, 'ماسة'), c('i-rs-gift', d.gifts_received, 'هدايا مستلمة')));
  }

  function dailyBox(d) {
    const claimed = !!d.daily_claimed;
    return pair({ title: 'صندوق الهدايا اليومي', ic: 'i-giftd', sub: claimed ? 'عُد غداً لهدية جديدة' : 'هديتك اليومية بانتظارك', art: 'gift-daily', cls: 'ds-daily',
      btn: claimed ? h('span', { class: 'ds-state ok' }, icon('check', 15), 'تم الاستلام اليوم') : gbtn([IMG('i-giftd', 'ds-btn-ic'), 'استلام الهدية'], (e) => claimDaily(e.currentTarget), 'gold') });
  }

  function paint() {
    clear(body);
    const d = S.d;
    if (!d) {
      return body.append(h('div', { class: 'empty' }, icon('chart', 44), h('h3', null, 'تعذّر تحميل لوحة المعلومات'), h('p', { class: 'muted small' }, 'تحقق من الاتصال بالإنترنت ثم أعد المحاولة.'),
        h('button', { class: 'btn primary', type: 'button', onclick: () => { clear(body).append(h('div', { class: 'skeleton post-sk' })); reload(false); } }, 'إعادة المحاولة')));
    }
    body.append(
      profileCard(d), challengesCard(),
      h('div', { class: 'ds-grid2' }, giftsCard(d), topupCard()),
      h('div', { class: 'ds-grid2' }, memberCard(d), verifyCard()),
      ladderStrip(),
      h('div', { class: 'ds-grid2 ds-bottom' }, dailyBox(d), rewardStats(d)));
  }

  await load();
  paint();
}
