import { h, icon, clear, toast } from '../lib/dom.js';
import { sb, state } from '../api.js';
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';
import { headerBar } from './home.js';
import { startNexoraLiveCall } from '../lib/ai-live-call.js';

const STARTER = 'أهلاً! أنا NEXCHAT 🤖\nكيف أقدر أساعدك اليوم؟';

export async function aiPage(root) {
  const messages = [{ role: 'assistant', content: STARTER }];
  const page = h('section', { class: 'page ai-page' });
  const feed = h('div', { class: 'ai-feed', 'aria-live': 'polite' });
  const input = h('textarea', { class: 'input ai-input', rows: 1, placeholder: 'اكتب سؤالك هنا...', maxlength: 4000 });
  const send = h('button', { class: 'ai-send', type: 'button', 'aria-label': 'إرسال' }, icon('send', 20));
  const imageMode = h('button', { class: 'ai-image-mode', type: 'button', 'aria-label': 'إنشاء صورة', title: 'إنشاء صورة' }, icon('image', 19));
  const editUpload = h('button', { class: 'ai-edit-upload', type: 'button', 'aria-label': 'اختيار صورة لتعديلها', title: 'اختيار صورة لتعديلها' }, icon('image-plus', 19));
  const editFile = h('input', { type: 'file', accept: 'image/*', hidden: true, 'aria-label': 'اختر صورة' });
  const imagePreview = h('div', { class: 'ai-edit-preview', hidden: true });
  const previewThumb = h('img', { alt: 'الصورة المختارة للتعديل' });
  const previewLabel = h('span', {}, 'الصورة مرفقة');
  const clearEditImage = h('button', { class: 'ai-edit-clear', type: 'button', 'aria-label': 'إزالة الصورة' }, icon('x', 16));
  imagePreview.append(previewThumb, previewLabel, clearEditImage);
  editUpload.replaceChildren(icon('plus', 21));
  const callStart = h('button', { class: 'ai-call-start', type: 'button', 'aria-label': 'مكالمة صوتية مباشرة', title: 'اتصل بـ NEXCHAT' }, icon('phone', 20));
  const composer = h('div', { class: 'ai-composer' }, imagePreview, editUpload, input, imageMode, send);
  const callPanel = h('div', { class: 'ai-call-panel', hidden: true });
  const callState = h('span', { class: 'ai-call-state' }, 'المكالمة الصوتية');
  const muteBtn = h('button', { class: 'ai-call-control', type: 'button', 'aria-label': 'كتم المايك' }, icon('mic', 19));
  const endBtn = h('button', { class: 'ai-call-control ai-call-end', type: 'button', 'aria-label': 'إنهاء المكالمة' }, icon('phone-off', 19));
  callPanel.append(callState, muteBtn, endBtn);
  const status = h('div', { class: 'ai-status muted small' }, 'متصل بمساعد NEXCHAT الذكي');
  const quick = h('div', { class: 'ai-quick' });
  const suggestions = [
    ['✍️ اكتب منشوراً', 'ساعدني في كتابة منشور جذاب عن: '],
    ['🌍 ترجم نصاً', 'ترجم النص التالي إلى الإنجليزية مع الحفاظ على المعنى: '],
    ['💬 اقترح رداً', 'اقترح رداً لطيفاً ومناسباً على هذه الرسالة: '],
    ['📝 لخّص نصاً', 'لخّص النص التالي بنقاط واضحة: '],
  ];
  suggestions.forEach(([label, prompt]) => quick.append(h('button', { class: 'chip', type: 'button', onclick: () => { input.value = prompt; input.focus(); resize(); } }, label)));
  page.append(quick, callPanel, feed, status, composer, editFile);
  const topbar = headerBar('NEXCHAT', { back: true });
  topbar.append(callStart);
  root.append(topbar, page);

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
    item.append(h('div', { class: 'ai-message-label' }, role === 'user' ? 'أنت' : 'NEXCHAT'),
      h('div', { class: 'ai-message-text' }, text));
    return item;
  }
  function paint() {
    clear(feed);
    messages.forEach((m) => {
      if (m.imageData) {
        const item = h('article', { class: 'ai-message bot ai-image-result' });
        item.append(h('div', { class: 'ai-message-label' }, 'NEXCHAT · صورة منشأة'));
        const preview = h('img', { class: 'ai-generated-image', src: 'data:image/png;base64,' + m.imageData, alt: m.prompt || 'صورة منشأة بواسطة NEXCHAT', title: 'اضغط لعرض الصورة كاملة' });
        preview.addEventListener('click', () => {
          const viewer = h('div', { class: 'ai-image-lightbox', role: 'button', 'aria-label': 'إغلاق الصورة' });
          const full = h('img', { src: preview.src, alt: preview.alt });
          viewer.append(full);
          viewer.addEventListener('click', () => viewer.remove());
          document.body.append(viewer);
        });
        item.append(preview);
        const save = h('button', { class: 'ai-image-save', type: 'button' }, icon('download', 17), ' حفظ الصورة');
        save.addEventListener('click', () => {
          const a = document.createElement('a'); a.href = 'data:image/png;base64,' + m.imageData;
          a.download = 'NEXCHAT-image.png'; document.body.append(a); a.click(); a.remove();
        });
        item.append(save); feed.append(item);
      } else feed.append(bubble(m.role, m.content));
    });
    feed.scrollTop = feed.scrollHeight;
  }
  paint();

  let busy = false;
  let imageModeOn = false;
  let editImageData = '';
  let editPreviewUrl = '';
  let liveCall = null;

  async function prepareEditImage(file) {
    if (!file || !file.type.startsWith('image/')) throw new Error('اختر ملف صورة صالحاً');
    if (file.size > 15 * 1024 * 1024) throw new Error('حجم الصورة كبير. اختر صورة أقل من 15 ميغابايت');
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(511 / bitmap.width, 511 / bitmap.height, 1);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('تعذر تجهيز الصورة للتعديل');
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    if (!blob) throw new Error('تعذر ضغط الصورة');
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
      reader.onerror = () => reject(new Error('تعذر قراءة الصورة'));
      reader.readAsDataURL(blob);
    });
  }

  function clearEditSelection() {
    editImageData = '';
    editFile.value = '';
    imagePreview.hidden = true;
    if (editPreviewUrl) URL.revokeObjectURL(editPreviewUrl);
    editPreviewUrl = '';
    previewThumb.removeAttribute('src');
    previewLabel.textContent = 'جاهزة للتعديل';
  }

  editUpload.addEventListener('click', () => editFile.click());
  editFile.addEventListener('change', async () => {
    const file = editFile.files?.[0];
    if (!file) return;
    editUpload.disabled = true;
    status.textContent = 'جارٍ تجهيز الصورة…';
    try {
      editImageData = await prepareEditImage(file);
      if (editPreviewUrl) URL.revokeObjectURL(editPreviewUrl);
      editPreviewUrl = URL.createObjectURL(file);
      previewThumb.src = editPreviewUrl;
      previewLabel.textContent = 'الصورة جاهزة — اكتب التعديل المطلوب';
      imagePreview.hidden = false;
      imageModeOn = false;
      imageMode.classList.remove('active');
      input.placeholder = 'اكتب كيف تريد تعديل الصورة…';
      status.textContent = 'تم اختيار الصورة. اكتب التعديل الذي تريده';
      input.focus();
    } catch (error) {
      toast(error.message || 'تعذر اختيار الصورة', 'err');
      status.textContent = 'تعذر تجهيز الصورة';
      clearEditSelection();
    } finally { editUpload.disabled = false; }
  });
  clearEditImage.addEventListener('click', clearEditSelection);
  imageMode.addEventListener('click', () => {
    imageModeOn = !imageModeOn;
    if (imageModeOn && editImageData) clearEditSelection();
    imageMode.classList.toggle('active', imageModeOn);
    input.placeholder = imageModeOn ? 'اكتب وصف الصورة التي تريدها...' : 'اكتب سؤالك هنا...';
    status.textContent = imageModeOn ? 'وضع إنشاء الصور مفعّل — اكتب وصف الصورة' : 'متصل بمساعد NEXCHAT الذكي';
    input.focus();
  });
  let muted = false;
  async function beginCall() {
    if (liveCall) return;
    if (!sb.session?.access_token || !state.me) return toast('سجّل الدخول أولاً لاستخدام المكالمة', 'err');
    callStart.disabled = true; callState.textContent = 'جارٍ الاتصال…'; callPanel.hidden = false;
    try {
      liveCall = await startNexoraLiveCall({
        accessToken: sb.session.access_token,
        onStatus: (value) => { callState.textContent = value; status.textContent = value; },
        onText: (role, value) => {
          if (!value || !value.trim()) return;
          messages.push({ role, content: value.trim() });
          if (messages.length > 40) messages.splice(1, messages.length - 40);
          paint();
        }
      });
      muted = false; muteBtn.replaceChildren(icon('mic', 19));
    } catch (e) {
      callPanel.hidden = true;
      toast(e.message || 'تعذر بدء المكالمة الصوتية', 'err');
      status.textContent = 'تعذر بدء المكالمة';
    } finally { callStart.disabled = false; }
  }
  function endCall() {
    if (liveCall) liveCall.close();
    liveCall = null; muted = false; callPanel.hidden = true;
    muteBtn.replaceChildren(icon('mic', 19));
  }
  async function submit() {
    const text = input.value.trim();
    if (!text || busy) return;
    if (!sb.session?.access_token || !state.me) return toast('سجّل الدخول أولاً لاستخدام NEXCHAT', 'err');
    const makeImage = imageModeOn || !!editImageData;
    const editingImage = !!editImageData;
    const selectedImage = editImageData;
    messages.push({ role: 'user', content: text });
    input.value = ''; resize(); paint();
    busy = true; send.disabled = true; imageMode.disabled = true; editUpload.disabled = true; status.textContent = makeImage ? 'جارٍ إنشاء صورتك…' : 'يفكر الآن…';
    const waiting = h('div', { class: 'ai-thinking' }, h('i'), h('i'), h('i'), ' NEXCHAT يكتب');
    feed.append(waiting); feed.scrollTop = feed.scrollHeight;
    try {
      if (makeImage) {
        const response = await fetch(SUPABASE_URL + '/functions/v1/nexora-image', {
          method: 'POST',
          headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + sb.session.access_token, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: editingImage
              ? 'Edit the provided image according to this instruction. Preserve the original person\'s identity, facial features, face shape, eyes, nose, mouth, and natural skin texture unless the user explicitly asks to change them. Keep all unrequested details unchanged and realistic. User instruction: ' + text
              : text,
            ...(editingImage ? { image: selectedImage } : {}),
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (data.quotaExceeded) {
            const minutes = Math.max(1, Math.ceil((Number(data.retryAfterSeconds) || 0) / 60));
            const hours = Math.floor(minutes / 60);
            const rest = minutes % 60;
            const waitText = hours > 0
              ? (rest > 0 ? `بعد ${hours} ساعة و${rest} دقيقة` : `بعد ${hours} ساعات`)
              : `بعد ${minutes} دقيقة`;
            throw new Error((data.error || 'انتهت الصور المجانية') + '\\nرصيدك المجاني يتجدد ' + waitText + '.');
          }
          throw new Error(data.error || 'تعذر إنشاء الصورة');
        }
        if (typeof data.image !== 'string' || !data.image) throw new Error('لم تصل الصورة من الخادم');
        messages.push({ role: 'assistant', imageData: data.image, prompt: text });
        status.textContent = `تم إنشاء الصورة — بقي لك ${Number(data.remaining) || 0} من 6 صور مجانية`;
        imageModeOn = false; imageMode.classList.remove('active'); input.placeholder = 'اكتب سؤالك هنا...';
        if (editingImage) clearEditSelection();
        paint();
        return;
      }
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
      status.textContent = 'متصل بمساعد NEXCHAT الذكي';
    } catch (e) {
      messages.pop();
      paint();
      const message = e instanceof TypeError && /fetch/i.test(e.message)
        ? 'تعذّر الوصول إلى خادم NEXCHAT. قد تكون وظيفة المساعد غير منشورة أو أن إعدادات الاتصال تمنع الطلب.'
        : (e.message || 'حدث خطأ أثناء إرسال الرسالة');
      toast(message, 'err');
      status.textContent = 'تعذر الاتصال بالخادم — حاول مجدداً';
      input.value = text; resize();
    } finally {
      busy = false; send.disabled = false; imageMode.disabled = false; editUpload.disabled = false; input.focus();
    }
  }
  send.addEventListener('click', submit);
  callStart.addEventListener('click', beginCall);
  endBtn.addEventListener('click', endCall);
  muteBtn.addEventListener('click', () => {
    if (!liveCall) return;
    muted = !muted; liveCall.setMuted(muted);
    muteBtn.replaceChildren(icon(muted ? 'mic-off' : 'mic', 19));
  });
  input.addEventListener('input', resize);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } });
  return () => {
    busy = false;
    endCall();
    clearEditSelection();
    viewport?.removeEventListener('resize', syncKeyboard);
    viewport?.removeEventListener('scroll', syncKeyboard);
    window.removeEventListener('resize', syncKeyboard);
    root.classList.remove('ai-view');
    root.style.removeProperty('height');
    root.style.removeProperty('--ai-bottom-space');
  };
}
