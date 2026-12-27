// Neon-style glyphs for the group chat (header, composer, date chips, ticks, shared-post card).
// Own module so the shared dom.js icon set stays untouched.
const NS = 'http://www.w3.org/2000/svg';

const G = {
  // outline icons on a 24x24 grid
  video: { box: '0 0 24 24', body: '<rect x="2.2" y="5.8" width="13.6" height="12.4" rx="2.4"/><path d="m15.8 10.3 5.2-3.3v10l-5.2-3.3z"/>', sw: 2.1 },
  phone: { box: '0 0 24 24', body: '<path fill="currentColor" stroke="none" d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02z"/>', sw: 0 },
  search: { box: '0 0 24 24', body: '<circle cx="10.2" cy="10.2" r="6.6"/><path d="m15.2 15.2 5.6 5.6"/>', sw: 2.1 },
  dots: { box: '0 0 24 24', body: '<circle cx="4.8" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="19.2" cy="12" r="2" fill="currentColor" stroke="none"/>', sw: 0 },
  mic: { box: '0 0 24 24', body: '<rect x="8.8" y="2.8" width="6.4" height="11.4" rx="3.2"/><path d="M5.2 11.2a6.8 6.8 0 0 0 13.6 0M12 18v3.2M8.4 21.2h7.2"/>', sw: 2 },
  smile: { box: '0 0 24 24', body: '<circle cx="12" cy="12" r="9.4"/><circle cx="8.8" cy="9.6" r="1.1" fill="currentColor" stroke="none"/><circle cx="15.2" cy="9.6" r="1.1" fill="currentColor" stroke="none"/><path d="M7.6 13.8c.9 2.2 2.5 3.3 4.4 3.3s3.5-1.1 4.4-3.3"/>', sw: 2 },
  image: { box: '0 0 24 24', body: '<rect x="3" y="3" width="18" height="18" rx="4.6"/><circle cx="16.3" cy="8" r="1.6" fill="currentColor" stroke="none"/><path d="m3.6 16.4 4.9-4.9 4.4 4.4 2.6-2.6 5 5"/>', sw: 2 },
  send: { box: '0 0 24 24', body: '<path d="M21.2 3.2 3.4 10.4l6.6 2.7 2.7 6.6z"/><path d="m10 13.1 5.2-5.2"/>', sw: 2 },
  play: { box: '0 0 24 24', body: '<path fill="currentColor" stroke="none" d="M8 5.2v13.6c0 .8.9 1.3 1.6.9l10.4-6.8c.6-.4.6-1.3 0-1.7L9.6 4.3C8.9 3.9 8 4.4 8 5.2z"/>', sw: 0 },
  close: { box: '0 0 24 24', body: '<path d="m5.5 5.5 13 13M18.5 5.5l-13 13"/>', sw: 2.2 },
  // message ticks (sent / seen)
  tick: { box: '0 0 24 16', body: '<path d="m7 8.4 4.6 4.6L21.4 2.6"/>', sw: 2.2 },
  ticks: { box: '0 0 24 16', body: '<path d="m1.6 8.4 4.6 4.6L16 2.6"/><path d="m9.4 12.4.6.6 11.4-10.4"/>', sw: 2.2 },
  // little blue calendar used by the date chips
  calendar: { box: '0 0 24 24', body: '<rect x="2.6" y="4.4" width="18.8" height="17" rx="3.6" fill="#3fb0ff" stroke="none"/><rect x="7" y="2" width="2.2" height="5" rx="1.1" fill="#9be6ff" stroke="none"/><rect x="14.8" y="2" width="2.2" height="5" rx="1.1" fill="#9be6ff" stroke="none"/><g fill="#06163d" stroke="none"><rect x="5.7" y="10.4" width="3.2" height="3" rx=".8"/><rect x="10.4" y="10.4" width="3.2" height="3" rx=".8"/><rect x="15.1" y="10.4" width="3.2" height="3" rx=".8"/><rect x="5.7" y="15.2" width="3.2" height="3" rx=".8"/><rect x="10.4" y="15.2" width="3.2" height="3" rx=".8"/><rect x="15.1" y="15.2" width="3.2" height="3" rx=".8"/></g>', sw: 0 },
  // crown that sits on top of the header
  crown: { box: '0 0 64 36', body: '<defs><linearGradient id="gxcrown" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8ffff"/><stop offset=".45" stop-color="#53dcff"/><stop offset="1" stop-color="#0a8fff"/></linearGradient></defs><path d="M5 33 2.6 11.2l15.1 10.6L32 3.2l14.3 18.6L61.4 11.2 59 33z" fill="url(#gxcrown)" stroke="#bff6ff" stroke-width="1.6"/><circle cx="2.8" cy="10" r="2.6" fill="#d8fbff" stroke="none"/><circle cx="32" cy="3.4" r="2.8" fill="#f0ffff" stroke="none"/><circle cx="61.2" cy="10" r="2.6" fill="#d8fbff" stroke="none"/>', sw: 1.6 },
};

export function gx(name, w = 24, h = w, extra = '') {
  const def = G[name];
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', def.box); s.setAttribute('width', w); s.setAttribute('height', h);
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', def.sw); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('class', 'gx-ic ' + extra); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = def.body;
  return s;
}
