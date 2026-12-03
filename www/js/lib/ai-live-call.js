import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';

const MODEL = 'models/gemini-3.8-live';
const SYSTEM = 'أنت NEXCHAT AI، مساعد صوتي ودود داخل تطبيق NEXCHAT. تحدث بالعربية الواضحة وافهم اللهجة السورية. أجب بشكل طبيعي ومختصر كأنك في مكالمة هاتفية. لا تطلب كلمات المرور أو رموز التحقق.';

async function parseLiveMessage(data) {
  if (typeof data === 'string') return JSON.parse(data);
  if (data instanceof Blob) return JSON.parse(await data.text());
  if (data instanceof ArrayBuffer) return JSON.parse(new TextDecoder().decode(data));
  return JSON.parse(String(data));
}

function toBase64(bytes) {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) binary += String.fromCharCode(...bytes.subarray(i, i + step));
  return btoa(binary);
}
function downsampleTo16k(float32, rate) {
  if (rate === 16000) {
    const out = new Int16Array(float32.length);
    for (let i = 0; i < float32.length; i++) out[i] = Math.max(-1, Math.min(1, float32[i])) * 32767;
    return out;
  }
  const ratio = rate / 16000;
  const length = Math.floor(float32.length / ratio);
  const out = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    const start = Math.floor(i * ratio), end = Math.min(float32.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += float32[j];
    const sample = sum / Math.max(1, end - start);
    out[i] = Math.max(-1, Math.min(1, sample)) * 32767;
  }
  return out;
}

export async function startNexoraLiveCall({ accessToken, onStatus = () => {}, onText = () => {} }) {
  if (!navigator.mediaDevices?.getUserMedia || !window.WebSocket || !window.AudioContext) {
    throw new Error('جهازك لا يدعم المكالمة الصوتية المباشرة');
  }
  onStatus('نطلب إذن المايك…');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
  });
  let socket, audioContext, source, processor, muted = false, closed = false;
  let nextPlayAt = 0;
  const playing = new Set();

  const cleanup = () => {
    if (closed) return;
    closed = true;
    try { processor?.disconnect(); source?.disconnect(); } catch {}
    try { stream.getTracks().forEach(t => t.stop()); } catch {}
    for (const node of playing) { try { node.stop(); } catch {} }
    playing.clear();
    try { socket?.close(); } catch {}
    try { audioContext?.close(); } catch {}
  };

  try {
    onStatus('نجهّز الاتصال الآمن…');
    const tokenRes = await fetch(SUPABASE_URL + '/functions/v1/nexora-live-token', {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
      body: '{}'
    });
    const tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData.token) throw new Error(tokenData.error || 'تعذر تجهيز الاتصال الصوتي');

    audioContext = new AudioContext();
    await audioContext.resume();
    socket = new WebSocket('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained?access_token=' + tokenData.token);

    await new Promise((resolve, reject) => {
      let settled = false;
      let receivedServerMessage = false;
      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error('انتهت مهلة تهيئة Gemini Live — لم يصل تأكيد بدء المكالمة'));
      }, 20000);
      const fail = (message) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        reject(new Error(message));
      };
      socket.onopen = () => {
        onStatus('تم فتح القناة الآمنة — نرسل إعداد المكالمة إلى Gemini…');
        try {
          socket.send(JSON.stringify({ setup: {
            model: MODEL,
            generationConfig: { responseModalities: ['AUDIO'] },
            systemInstruction: { parts: [{ text: SYSTEM }] },
            inputAudioTranscription: {},
            outputAudioTranscription: {}
          }}));
        } catch {
          fail('تعذر إرسال إعدادات المكالمة إلى Gemini');
        }
      };
      socket.onerror = () => fail('فشل اتصال WebSocket مع Gemini Live');
      socket.onclose = (e) => {
        if (!closed && e.code !== 1000) onStatus('انقطع الاتصال');
        fail(e.reason ? 'رفض Gemini الاتصال: ' + e.reason : 'أُغلق اتصال Gemini قبل تهيئة المكالمة (رمز ' + e.code + ')');
      };
      socket.onmessage = async (event) => {
        let msg;
        try { msg = await parseLiveMessage(event.data); } catch { return; }
        receivedServerMessage = true;
        onStatus('وصل رد من Gemini: ' + Object.keys(msg).join(', '));
        if (msg.error || msg.serverError) {
          fail(msg.error?.message || msg.serverError?.message || 'رفض Gemini إعداد المكالمة');
          return;
        }
        if (msg.setupComplete && !settled) {
          settled = true;
          clearTimeout(timeout);
          resolve();
        }
      };
    });

    socket.onmessage = async (event) => {
      let msg;
      try { msg = await parseLiveMessage(event.data); } catch { return; }
      const server = msg.serverContent;
      if (!server) return;
      if (server.interrupted) {
        for (const node of playing) { try { node.stop(); } catch {} }
        playing.clear();
        nextPlayAt = audioContext.currentTime;
        onStatus('عم تسمعك…');
      }
      const inputText = server.inputTranscription?.text;
      const outputText = server.outputTranscription?.text;
      if (inputText) onText('user', inputText);
      if (outputText) onText('assistant', outputText);
      const parts = server.modelTurn?.parts || [];
      for (const part of parts) {
        const encoded = part.inlineData?.data;
        if (!encoded) continue;
        const binary = atob(encoded);
        const pcm = new Int16Array(binary.length / 2);
        for (let i = 0; i < pcm.length; i++) pcm[i] = (binary.charCodeAt(i * 2) | (binary.charCodeAt(i * 2 + 1) << 8));
        const buffer = audioContext.createBuffer(1, pcm.length, 24000);
        const channel = buffer.getChannelData(0);
        for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768;
        const node = audioContext.createBufferSource();
        node.buffer = buffer; node.connect(audioContext.destination);
        const startAt = Math.max(audioContext.currentTime + 0.025, nextPlayAt);
        nextPlayAt = startAt + buffer.duration;
        playing.add(node);
        node.onended = () => playing.delete(node);
        node.start(startAt);
        onStatus('NEXCHAT عم يرد عليك…');
      }
      if (server.turnComplete) onStatus('عم تسمعك…');
    };

    source = audioContext.createMediaStreamSource(stream);
    processor = audioContext.createScriptProcessor(4096, 1, 1);
    processor.onaudioprocess = (event) => {
      if (closed || muted || socket?.readyState !== WebSocket.OPEN) return;
      const pcm = downsampleTo16k(event.inputBuffer.getChannelData(0), audioContext.sampleRate);
      socket.send(JSON.stringify({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: toBase64(new Uint8Array(pcm.buffer)) } } }));
    };
    source.connect(processor);
    processor.connect(audioContext.destination);
    onStatus('المكالمة متصلة — احكي الآن');
  } catch (error) {
    cleanup();
    throw error;
  }

  return {
    setMuted(value) { muted = !!value; onStatus(muted ? 'المايك مكتوم' : 'المكالمة متصلة — احكي الآن'); },
    close() { cleanup(); onStatus('انتهت المكالمة'); }
  };
}
