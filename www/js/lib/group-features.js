// Optional group features that need the extra database columns (group_members.nickname + the 'group' report type).
// They arrive together in one migration, so the nickname column doubles as the "migration applied" marker.
// Until it exists the UI simply does not show those rows; nothing here ever fails the page.
import { sb } from '../api.js';

export const features = { extras: null, checkedAt: 0 };
const RECHECK_MS = 5 * 60 * 1000;
const BASE = 'user_id,role,joined_at';

const missingColumn = (e) => e?.raw?.code === '42703' || /nickname/i.test(String(e?.raw?.message || '')) || /column .*nickname/i.test(String(e?.message || ''));

// All members of a group (oldest first). Adds `nickname` automatically once the column exists.
export async function fetchMembers(groupId) {
  const q = (cols) => sb.from('group_members').select(cols).eq('group_id', groupId).order('joined_at', { ascending: true }).limit(1000);
  const recheck = features.extras === false && Date.now() - features.checkedAt > RECHECK_MS;
  if (features.extras !== false || recheck) {
    try { const rows = await q(BASE + ',nickname'); features.extras = true; features.checkedAt = Date.now(); return rows; }
    catch (e) { if (!missingColumn(e)) throw e; features.extras = false; features.checkedAt = Date.now(); }
  }
  return q(BASE);
}

export const nickOf = (row) => (row && typeof row.nickname === 'string' ? row.nickname.trim() : '');
