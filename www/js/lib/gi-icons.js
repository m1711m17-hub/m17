// Outline icons used by the group-info screen. Kept in their own module so the shared dom.js stays untouched.
// Names that are not defined here fall back to the app-wide icon() set.
import { icon } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
const G = {
  'arrow-left': '<path d="M20 12H4.5M10.5 5.5 4 12l6.5 6.5"/>',
  kebab: '<circle cx="12" cy="5" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.7" fill="currentColor" stroke="none"/>',
  'chev-l': '<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>',
  palette: '<path d="M12 3C6.8 3 2.7 6.9 2.7 11.8 2.7 16.9 6.7 21 11.8 21c1.7 0 2.4-.9 2.4-1.9 0-.9-.6-1.4-.6-2.2 0-1.2 1-2 2.3-2H18c2.2 0 3.4-1.4 3.4-3.3C21.4 6.5 17.3 3 12 3z"/><circle cx="7.3" cy="11.3" r="1.15" fill="currentColor" stroke="none"/><circle cx="9.6" cy="7.6" r="1.15" fill="currentColor" stroke="none"/><circle cx="14.2" cy="7.3" r="1.15" fill="currentColor" stroke="none"/>',
  roller: '<rect x="3.2" y="2.6" width="14.2" height="6" rx="1.9"/><path d="M17.4 5.6h1.6a1.6 1.6 0 0 1 1.6 1.6v2.1a1.6 1.6 0 0 1-1.6 1.6h-6.8a1 1 0 0 0-1 1V14"/><rect x="9.3" y="14" width="3.6" height="7.4" rx="1.6"/>',
  note: '<circle cx="7.4" cy="17.6" r="2.7"/><path d="M10.1 17.6V4.4c4.2-.1 7 .9 7 4.2"/><path d="M10.1 9.2c3 0 5.3.6 6.3 1.9"/><ellipse cx="17.3" cy="16" rx="1.5" ry="2" fill="currentColor" stroke="none" transform="rotate(18 17.3 16)"/>',
  'arrow-top': '<path d="M5 3.6h14M12 20.6V8.4M6.3 13.7 12 8l5.7 5.7"/>',
  'user-edit': '<circle cx="9.4" cy="7.6" r="3.7"/><path d="M2.9 21c.3-3.7 3-6.2 6.5-6.2 1 0 1.9.2 2.7.5"/><path d="m14.2 20.6.7-3 5.7-5.8a1.7 1.7 0 0 1 2.4 2.4l-5.8 5.7z"/>',
  bell: '<path d="M12 3.4a6 6 0 0 0-6 6c0 5.4-2 6.7-2 6.7h16s-2-1.3-2-6.7a6 6 0 0 0-6-6z"/><path d="M12 2v1.4M10.1 19.4a2 2 0 0 0 3.8 0"/>',
  flag: '<path d="M5 3.4V21"/><path d="M5 4.6c2.1-1.1 4-.6 5.7.5 1.9 1.2 4.1 1.7 7.8.4v8.3c-3.7 1.3-5.9.8-7.8-.4-1.7-1.1-3.6-1.6-5.7-.5"/>',
  exit: '<path d="M15.4 6.3V5.2A1.7 1.7 0 0 0 13.7 3.5H5.7A1.7 1.7 0 0 0 4 5.2v13.6a1.7 1.7 0 0 0 1.7 1.7h8a1.7 1.7 0 0 0 1.7-1.7v-1.1"/><path d="M9.4 12H20.6M16.6 8l4 4-4 4"/>',
  search: '<circle cx="10.8" cy="10.8" r="7.3"/><path d="m21 21-5-5"/>',
  link: '<path d="M10.2 13.8a4.3 4.3 0 0 0 6 0l3-3a4.3 4.3 0 0 0-6-6l-1 1"/><path d="M13.8 10.2a4.3 4.3 0 0 0-6 0l-3 3a4.3 4.3 0 0 0 6 6l1-1"/>',
  // solid person with a plus (the add-people circle)
  'user-plus-f': '<circle cx="10" cy="7.6" r="4" fill="currentColor" stroke="none"/><path d="M2.6 21c0-3.8 3.1-6.3 7.4-6.3 1.4 0 2.6.3 3.7.8l-.1 5.5z" fill="currentColor" stroke="none"/><path d="M19.2 13.9v7.4M15.5 17.6h7.4" stroke="#1b222b" stroke-width="4.4"/><path d="M19.2 14.2v6.8M15.8 17.6h6.8" stroke-width="2"/>',
  // solid pencil used by the blue «edit group info» link
  pencil: '<path d="M3 17.3V21h3.7L17.8 9.9l-3.7-3.7z" fill="currentColor" stroke="none"/><path d="m19.7 7.9-3.6-3.6 1.4-1.4a1 1 0 0 1 1.4 0l2.2 2.2a1 1 0 0 1 0 1.4z" fill="currentColor" stroke="none"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  image: '<rect x="3" y="3.5" width="18" height="17" rx="3"/><circle cx="9" cy="9.3" r="1.6"/><path d="m21 15.5-5-5L6 20.5"/>',
  trash: '<path d="M4 6.5h16M9 6.5V4.2h6v2.3M6.2 6.5l.9 13.3h9.8l.9-13.3M10 10.5v6M14 10.5v6"/>',
  shield: '<path d="M12 3 4.5 6v5.6c0 4.5 3.1 7.9 7.5 9.4 4.4-1.5 7.5-4.9 7.5-9.4V6z"/><path d="m9 12 2.2 2.2L15.2 10"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16.5 4.7a3.5 3.5 0 0 1 0 6.6M21.5 20a6.5 6.5 0 0 0-3.8-5.9"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2.2"/><path d="M5 15V6.2A2.2 2.2 0 0 1 7.2 4H16"/>',
};

export function gicon(name, size = 24, sw = 1.8) {
  if (!G[name]) return icon(name, size);
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size);
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', sw); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('class', 'ico gi2-svg'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = G[name];
  return s;
}
