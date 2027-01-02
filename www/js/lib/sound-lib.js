// NEXORA sounds — data layer and small helpers shared by the sound page, the sound picker, the recorder and the reels.
// A "sound" is one row of public.sounds (see database/sounds_library.sql):
//   kind 'original' = the audio of a reel («الصوت الأصلي - اسم الناشر»), kind 'upload' = an audio file a user attached.
import { sb, state, uploadAudio } from '../api.js';
import { h, toast } from './dom.js';

export const SOUND_TABS = [['popular', 'المشهور'], ['foryou', 'اختارنا لك'], ['favorites', 'المفضلات'], ['new', 'الأحدث']];
export const ORIGINAL_TITLE = 'الصوت الأصلي';

// ---------- text helpers ----------
export function fmtSoundDur(ms) {
  const n = Number(ms);
  if (!n || !isFinite(n) || n < 0) return '';
  const s = Math.round(n / 1000);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
const one = (x) => String(Math.round(x * 10) / 10);
/** 11200 → «11.2 ألف», 2500000 → «2.5 مليون» */
export function arCount(n) {
  n = Number(n) || 0;
  if (n >= 1e6) return one(n / 1e6) + ' مليون';
  if (n >= 1e3) return one(n / 1e3) + ' ألف';
  return String(n);
}
export function postsLabel(n) {
  n = Number(n) || 0;
  if (n === 0) return 'لا منشورات';
  if (n === 1) return 'منشور واحد';
  if (n === 2) return 'منشوران';
  if (n <= 10) return n + ' منشورات';
  return arCount(n) + ' منشور';
}
/** the name of whoever made the sound (live profile name first, then the name stored with the sound) */
export function soundArtist(s) {
  if (!s) return '';
  if (s.kind === 'original') return s.creator_name || s.creator_username || s.artist || '';
  return s.artist || s.creator_name || s.creator_username || '';
}
/** the sound's own name: «الصوت الأصلي» for a reel's audio, the file/song title for an upload */
export function soundName(s) { return !s || s.kind === 'original' ? ORIGINAL_TITLE : (s.title || ORIGINAL_TITLE); }
/** «الصوت الأصلي - محمد» / «إجا الليل - Al Shami» (the line under a reel and the title of a picker row) */
export function soundLine(s) {
  const a = soundArtist(s), n = soundName(s);
  return a ? n + ' - ' + a : n;
}
export function soundRowTitle(s) { return s && s.kind === 'original' ? soundLine(s) : soundName(s); }
export const soundCleanTitle = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'صوت';

// A database without the sounds feature yet (the SQL file is not applied) answers with PostgREST "schema cache" / "does not exist" errors:
// say that plainly in Arabic instead of showing the raw English message.
export function soundsErrorText(e) {
  const raw = String((e && e.message) || '') + ' ' + String((e && e.raw && (e.raw.code + ' ' + e.raw.message)) || '');
  if (/PGRST20\d|schema cache|Could not find the function|42883|42P01|does not exist/i.test(raw)) return 'ميزة الأصوات غير مفعّلة على الخادم بعد';
  return (e && e.message) || 'خطأ غير معروف';
}

// ---------- api ----------
const isDuplicate = (e) => e && (e.status === 409 || (e.raw && e.raw.code === '23505'));
export async function listSounds({ tab = 'popular', q = '', limit = 30, offset = 0 } = {}) {
  const rows = await sb.rpc('list_sounds', { p_tab: tab, p_q: q ? String(q).trim() : null, p_limit: limit, p_offset: offset });
  return Array.isArray(rows) ? rows : [];
}
export async function getSound(id) {
  const rows = await sb.rpc('list_sounds', { p_id: id });
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}
/** the sound of a reel; a reel that has none yet (older than the library) gets its «الصوت الأصلي» created first */
export async function soundForPost(post) {
  let id = post && post.sound_id;
  if (!id && post && post.id) id = await sb.rpc('ensure_post_sound', { p_post_id: post.id });
  return id ? getSound(id) : null;
}
export async function setSoundSaved(soundId, on) {
  if (on) {
    try { await sb.from('saved_sounds').insert({ user_id: state.me.id, sound_id: soundId }); }
    catch (e) { if (!isDuplicate(e)) throw e; }
  } else {
    await sb.from('saved_sounds').delete().eq('sound_id', soundId).eq('user_id', state.me.id);
  }
}
/** uploads an audio file from the phone and adds it to the library; returns the new sound id */
export async function createUploadSound({ file, title, durationMs }) {
  if (!file || !/^audio\//.test(file.type || '')) throw new Error('اختر ملفاً صوتياً');
  const ext = ((file.type.split('/')[1] || 'mp3').replace('mpeg', 'mp3').replace('x-m4a', 'm4a').split(';')[0]) || 'mp3';
  const url = await uploadAudio('stories', file, ext);
  const made = await sb.from('sounds').insert({
    title: soundCleanTitle(title || String(file.name || '').replace(/\.[^.]+$/, '')),
    audio_url: url, duration_ms: durationMs > 0 ? Math.round(durationMs) : null, kind: 'upload', created_by: state.me.id,
  }).select('id');
  return made && made[0] && made[0].id;
}

// ---------- one shared preview player (only one sound plays at a time) ----------
const listeners = new Set();
let cur = null; // { audio, id }
const emit = () => { const st = { id: cur ? cur.id : null, playing: !!(cur && !cur.audio.paused) }; listeners.forEach((f) => { try { f(st); } catch { /* */ } }); };
export const soundPreview = {
  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  get id() { return cur ? cur.id : null; },
  get playing() { return !!(cur && !cur.audio.paused); },
  get audio() { return cur ? cur.audio : null; },
  play(sound) {
    if (!sound || !sound.audio_url) return;
    if (cur && cur.id === sound.id) { cur.audio.play().catch(() => {}); return; }
    this.stop();
    const a = new Audio(); a.preload = 'auto'; a.loop = true; a.src = sound.audio_url;
    const mine = { audio: a, id: sound.id }; cur = mine;
    a.addEventListener('play', emit); a.addEventListener('pause', emit);
    a.addEventListener('error', () => { if (cur === mine) { toast('تعذّر تشغيل هذا الصوت', 'err'); this.stop(); } });
    a.play().catch(() => { if (cur === mine) { toast('تعذّر تشغيل هذا الصوت', 'err'); this.stop(); } });
    emit();
  },
  pause() { if (cur) cur.audio.pause(); },
  toggle(sound) { if (cur && cur.id === sound.id && !cur.audio.paused) this.pause(); else this.play(sound); },
  stop() {
    if (!cur) return;
    const old = cur; cur = null;
    try { old.audio.pause(); old.audio.removeAttribute('src'); old.audio.load(); } catch { /* */ }
    emit();
  },
};

// a tiny animated equalizer (CSS in nexora-sounds.css)
export const eqBars = () => h('span', { class: 'sd-eq', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
