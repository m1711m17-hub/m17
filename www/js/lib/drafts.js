// مسودات النشر («المشاريع»): تُحفظ على الجهاز فقط داخل IndexedDB (الملف + الوصف)، لا تُرفع لأي سيرفر.
// كل مستخدم يرى مسوداته فقط (uid)، والحد الأقصى MAX_DRAFTS لكل مستخدم حتى لا تمتلئ ذاكرة الجهاز.
const DB = 'nexora-drafts', ST = 'drafts';
export const MAX_DRAFTS = 10;

function open() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error('التخزين المحلي غير مدعوم على هذا الجهاز'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(ST)) r.result.createObjectStore(ST, { keyPath: 'id' }); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error || new Error('تعذّر فتح التخزين المحلي'));
  });
}
function run(mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(ST, mode); let req;
    try { req = fn(t.objectStore(ST)); } catch (e) { db.close(); return reject(e); }
    t.oncomplete = () => { db.close(); resolve(req ? req.result : undefined); };
    t.onerror = () => { db.close(); reject(t.error || new Error('تعذّر الحفظ')); };
    t.onabort = () => { db.close(); reject(t.error || new Error('تعذّر الحفظ (المساحة ممتلئة؟)')); };
  }));
}

/** مسودات المستخدم، الأحدث أولاً. */
export async function listDrafts(uid) {
  const all = await run('readonly', (s) => s.getAll());
  return (all || []).filter((d) => d.uid === uid).sort((a, b) => b.updated - a.updated);
}
/** يحفظ مسودة: { id, uid, file(File), caption, durationMs, fromGallery }. يحدّث الموجودة إن تطابق id. */
export function putDraft(d) {
  return run('readwrite', (s) => s.put({ ...d, name: d.file.name, type: d.file.type, updated: Date.now(), created: d.created || Date.now() }));
}
export function deleteDraft(id) { return run('readwrite', (s) => s.delete(id)); }
/** يعيد ملف المسودة كـ File جاهز للنشر. */
export const draftFile = (d) => new File([d.file], d.name || 'draft', { type: d.type || d.file.type });
