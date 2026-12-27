// Optional group features that need the extra database columns (group_members.nickname, group_members.last_read_at for read ticks + the 'group' report type).
// They arrive together in one migration, so the nickname column doubles as the "migration applied" marker.
// Until it exists the UI simply does not show those rows; nothing here ever fails the page.
import { sb } from '../api.js';

export const features = { extras: null, checkedAt: 0 };
const RECHECK_MS = 5 * 60 * 1000;
const BASE = 'user_id,role,joined_at';

const missingColumn = (e) => e?.raw?.code === '42703' || /nickname|last_read_at/i.test(String(e?.raw?.message || '')) || /column .*(nickname|last_read_at)/i.test(String(e?.message || ''));

// All members of a group (oldest first). Adds `nickname` and `last_read_at` automatically once the columns exist.
export async function fetchMembers(groupId) {
  const q = (cols) => sb.from('group_members').select(cols).eq('group_id', groupId).order('joined_at', { ascending: true }).limit(1000);
  const recheck = features.extras === false && Date.now() - features.checkedAt > RECHECK_MS;
  if (features.extras !== false || recheck) {
    try { const rows = await q(BASE + ',nickname,last_read_at'); features.extras = true; features.checkedAt = Date.now(); return rows; }
    catch (e) { if (!missingColumn(e)) throw e; features.extras = false; features.checkedAt = Date.now(); }
  }
  return q(BASE);
}

export const nickOf = (row) => (row && typeof row.nickname === 'string' ? row.nickname.trim() : '');

// Light refresh of "who read up to when" (only meaningful once the extra columns exist).
export async function fetchReadMarks(groupId) {
  if (features.extras !== true) return null;
  try { return await sb.from('group_members').select('user_id,last_read_at').eq('group_id', groupId).limit(1000); } catch { return null; }
}
// Tell the other members that I have read the chat up to now (no-op until the columns exist).
export async function markGroupRead(groupId, userId) {
  if (features.extras !== true) return false;
  try { await sb.from('group_members').update({ last_read_at: new Date().toISOString() }).eq('group_id', groupId).eq('user_id', userId); return true; } catch { return false; }
}
