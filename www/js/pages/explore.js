import { h, avatar, badge, verifiedBadge } from '../lib/dom.js';
import { reelsView } from './reels.js';

// Shared compact user row used by the messages search UI.
// Kept as a utility export; it does not add people discovery to the Reels screen.
export function userRow(p, extra) {
  return h('a', { class: 'user-row', href: `#/u/${p.username}` }, avatar(p, 46),
    h('div', { class: 'grow' }, h('div', { class: 'p-name' }, p.display_name || p.username, badge(p.role), verifiedBadge(p.is_verified)), h('div', { class: 'muted small' }, '@' + p.username, p.is_private ? ' · 🔒' : '')), extra);
}

// Reels-only screen: no people discovery, user lists, or live-room directory.
export function explorePage(root) {
  document.body.classList.add('reels-on');
  const stop = reelsView(root);
  return () => {
    stop?.();
    document.body.classList.remove('reels-on');
  };
}
