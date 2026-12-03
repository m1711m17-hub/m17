import { h, icon, clear, toast } from '../lib/dom.js';
import { sb, state } from '../api.js';
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';
import { headerBar } from './home.js';
import { startNexoraLiveCall } from '../lib/ai-live-call.js';

const STARTER = 'أهلاً! أنا NEXORA 🤖\nكيف أقدر أساعدك اليوم؟';

export async function aiPage(root) {
  const messages = [{ role: 'assistant', content: STARTER }];
  const page = h('section', { class: 'page ai-page' });
  const feed = h('div', { class: 'ai-feed', 'aria-live': 'polite' });
  const input = h('textarea', { class: 'input ai-input', rows: 1, placeholder: 'اكتب سؤالك هنا...', maxlength: 4000 });
  const send = h('button', { class: 'ai-send', type: 'button', 'aria-label': 'إرسال' }, icon('send', 20));
  const callStart = h('button', { class: 'ai-call-start', type: 'button', 'aria-label': 'مكالمة صوتية مباشرة', title: 'اتصل بـ NEXORA' }, icon('phone', 20));
  const composer = h('div', { class: 'ai-composer' }, input, callStart, send);
  const callPanel = h('div', { class: 'ai-call-panel', hidden: true });
  const callState = h('span', { class: 'ai-call-state' }, 'المكالمة الصوتية');
  const muteBtn = h('button', { class: 'ai-call-control', type: 'button', 'aria-label': 'كتم المايك' }, icon('mic', 19));
  const endBtn = h('button', { class: 'ai-call-control ai-call-end', type: 'button', 'aria-label': 'إنهاء المكالمة' }, icon('phone-off', 19));
  callPanel.append(callState, muteBtn, endBtn);
  const status = h('div', { class: 'ai-status muted small' }, 'متصل بمساعد NEXORA الذكي');
  const quick = h('div', { class: 'ai-quick' });
  const suggestions = [
    ['✍️ اكتب منشوراً', 'ساعدني في كتابة منشور جذاب عن: '],
    ['🌍 ترجم نصاً', 'ترجم النص التالي إلى الإنجليزية مع الحفاظ على المعنى: '],
    ['💬 اقترح رداً', 'اقترح رداً لطيفاً ومناسباً على هذه الرسالة: '],
    ['📝 لخّص نصاً', 'لخّص النص التالي بنقاط واضحة: '],
  ];
  suggestions.forEach(([label, prompt]) => quick.append(h('button', { class: 'chip', type: 'button', onclick: () => { input.value = prompt; input.focus(); resize(); } }, label)));
  page.append(quick, callPanel, feed, status, composer);
  root.append(headerBar('NEXORA', { back: true }), page);

  // Give the AI screen a dedicated flex viewport so the composer and feed
  // resize together when Android/iOS opens the soft keyboard.
  root.classList.add('ai-view');
  const viewport = window.visualViewport;
  const syncKeyboard = () => {
    const visibleHeight = viewport?.height || window.innerHeight;
    const keyboardHeight = Math.max(0, window.innerHeight - visibleHeight - (viewport?.offsetTop || 0));
    root.style.height = visibleHeight + 'px';
    root.style.setProperty('--ai-bottom-space', keyboardHeight > 80
      ? 'calc(var(--safe-b) + 8px)'
      : 'calc(var(--tab) + var(--safe-b) + 20px)');
  };
  syncKeyboard();
  viewport?.addEventListener('resize', syncKeyboard);
  viewport?.addEventListener('scroll', syncKeyboard);
  window.addEventListener('resize', syncKeyboard);

  function resize() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 130) + 'px'; }
  function bubble(role, text) {
    const item = h('article', { class: 'ai-message ' + (role === 'user' ? 'mine' : 'bot') });
    item.append(h('div', { class: 'ai-message-label' }, role === 'user' ? 'أنت' : 'NEXORA'),
      h('div', { class: 'ai-message-text' }, text));
    return item;
  }
  function paint() {
    clear(feed);
    messages.forEach((m) => feed.append(bubble(m.role, m.content)));
    feed.scrollTop = feed.scrollHeight;
  }
  paint();

  let busy = false;\n  let liveCall = null;\n  let muted = false;\n  async function beginCall() {\n    if (liveCall) return;\n    if (!sb.session?.access_token || !state.me) return toast('سجّل الدخول أولاً لاستخدام المكالمة', 'err');\n    callStart.disabled = true; callState.textContent = 'جارٍ الاتصال…'; callPanel.hidden = false;\n    try {\n      liveCall = await startNexoraLiveCall({\n        accessToken: sb.session.access_token,\n        onStatus: (value) => { callState.textContent = value; status.textContent = value; },\n        onText: (role, value) => {\n          if (!value || !value.trim()) return;\n          messages.push({ role, content: value.trim() });\n          if (messages.length > 40) messages.splice(1, messages.length - 40);\n          paint();\n        }\n      });\n      muted = false; muteBtn.replaceChildren(icon('mic', 19));\n    } catch (e) {\n      callPanel.hidden = true;\n      toast(e.message || 'تعذر بدء المكالمة الصوتية', 'err');\n      status.textContent = 'تعذر بدء المكالمة';\n    } finally { callStart.disabled = false; }\n  }\n  function endCall() {\n    if (liveCall) liveCall.close();\n    liveCall = null; muted = false; callPanel.hidden = true;\n    muteBtn.replaceChildren(icon('mic', 19));\n  }
  async function submit() {
    const text = input.value.trim();
    if (!text || busy) return;
    if (!sb.session?.access_token || !state.me) return toast('سجّل الدخول أولاً لاستخدام NEXORA', 'err');
    messages.push({ role: 'user', content: text });
    input.value = ''; resize(); paint();
    busy = true; send.disabled = true; status.textContent = 'يفكر الآن…';
    const waiting = h('div', { class: 'ai-thinking' }, h('i'), h('i'), h('i'), ' NEXORA يكتب');
    feed.append(waiting); feed.scrollTop = feed.scrollHeight;
    try {
      const response = await fetch(SUPABASE_URL + '/functions/v1/nexora-ai', {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: 'Bearer ' + sb.session.access_token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messages: messages.slice(-12).map((m) => ({ role: m.role, content: m.content })) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || data.message || 'تعذر الاتصال بالمساعد الذكي');
      if (typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('وصل رد فارغ من المساعد');
      messages.push({ role: 'assistant', content: data.reply.trim() });
      if (messages.length > 13) messages.splice(1, messages.length - 13);
      paint();
      status.textContent = 'متصل بمساعد NEXORA الذكي';
    } catch (e) {
      messages.pop();
      paint();
      const message = e instanceof TypeError && /fetch/i.test(e.message)
        ? 'تعذّر الوصول إلى خادم NEXORA. قد تكون وظيفة المساعد غير منشورة أو أن إعدادات الاتصال تمنع الطلب.'
        : (e.message || 'حدث خطأ أثناء إرسال الرسالة');
      toast(message, 'err');
      status.textContent = 'تعذر الاتصال بالخادم — حاول مجدداً';
      input.value = text; resize();
    } finally {
      busy = false; send.disabled = false; input.focus();
    }
  }
  send.addEventListener('click', submit);\n  callStart.addEventListener('click', beginCall);\n  endBtn.addEventListener('click', endCall);\n  muteBtn.addEventListener('click', () => {\n    if (!liveCall) return;\n    muted = !muted; liveCall.setMuted(muted);\n    muteBtn.replaceChildren(icon(muted ? 'mic-off' : 'mic', 19));\n  });
  input.addEventListener('input', resize);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } });
  return () => {
    busy = false;
    viewport?.removeEventListener('resize', syncKeyboard);
    viewport?.removeEventListener('scroll', syncKeyboard);
    window.removeEventListener('resize', syncKeyboard);
    root.classList.remove('ai-view');
    root.style.removeProperty('height');
    root.style.removeProperty('--ai-bottom-space');
  };
}
