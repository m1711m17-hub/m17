import { h, avatar, badge, verifiedBadge } from '../lib/dom.js';
import { reelsPage } from './reels.js';

// Shared compact user row used by the messages search UI.
// Kept as a utility export; it does not add people discovery to the Reels screen.
export function userRow(p, extra) {
  return h('a', { class: 'user-row', href: `#/u/${p.username}` }, avatar(p, 46),
    h('div', { class: 'grow' }, h('div', { class: 'p-name' }, p.display_name || p.username, badge(p.role), verifiedBadge(p.is_verified)), h('div', { class: 'muted small' }, '@' + p.username, p.is_private ? ' · 🔒' : '')), extra);
}

// Reels-only screen: no people discovery, user lists, or live-room directory.
// #/explore opens the same full-screen Reels page as #/reels (no bottom bar), so old links and saved routes look identical.
export function explorePage(root) {
  return reelsPage(root);
}
