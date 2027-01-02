// Outline glyphs for the neon sticker picker and the story editor.
// dom.js `icon()` has no clock / flame / cat / sticker / keyboard / upload glyphs (they rendered as empty
// buttons), so these live in their own module and leave the shared icon set untouched.
const NS = 'http://www.w3.org/2000/svg';

// Scalloped "sun-gear" ring used by the story settings tool.
const scallop = (n, r1, r2) => {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n - Math.PI / 2;
    const r = i % 2 ? r1 : r2;
    pts.push((12 + r * Math.cos(a)).toFixed(2) + ' ' + (12 + r * Math.sin(a)).toFixed(2));
  }
  return 'M' + pts.join('L') + 'Z';
};

const G = {
  clock: { b: '<circle cx="12" cy="12" r="9.2"/><path d="M12 6.8V12l3.4 2.1"/>' },
  gear: { b: '<circle cx="12" cy="12" r="3.1"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33 1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82 1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>' },
  sun: { b: '<path d="' + scallop(9, 8.1, 9.7) + '"/>', sw: 2.3 },
  aa: { b: '<path d="m2.6 18.4 5-13.4 5 13.4M4.4 13.6h6.4"/><circle cx="17.6" cy="14.6" r="3.2"/><path d="M20.8 11.4v7"/>', sw: 2.1 },
  sticker: { b: '<path d="M20.4 12.3V7.2a3.7 3.7 0 0 0-3.7-3.7H7.2a3.7 3.7 0 0 0-3.7 3.7v9.6a3.7 3.7 0 0 0 3.7 3.7h5.1c.5 0 1-.2 1.3-.6l6.2-6.2c.5-.5.7-.9.7-1.4z"/><path d="M13 20.4v-3.6a3.1 3.1 0 0 1 3.1-3.1h4.2"/><circle cx="8.9" cy="9.4" r=".7" fill="currentColor"/><circle cx="14.3" cy="9.4" r=".7" fill="currentColor"/><path d="M8.2 12.6c1 1.2 2.7 1.6 4.2.7"/>', sw: 1.9 },
  note: { b: '<path d="M9 18.2V6.4l11-2v11.4M9 10.2l11-2"/><circle cx="6.2" cy="18.2" r="2.8"/><circle cx="17.2" cy="15.8" r="2.8"/>', sw: 2 },
  filters: { b: '<circle cx="12" cy="8" r="4.7"/><circle cx="7.7" cy="15.5" r="4.7"/><circle cx="16.3" cy="15.5" r="4.7"/>', sw: 2 },
  templates: { b: '<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="3.6"/><path d="M10.4 3.2v17.6M10.4 11.8h10.4"/>', sw: 2 },
  userplus: { b: '<circle cx="9.4" cy="8.2" r="3.7"/><path d="M2.8 20.4a6.6 6.6 0 0 1 13.2 0M19 8.4v6M16 11.4h6"/>', sw: 2 },
  download: { b: '<path d="M12 3.5v11.5m0 0-4.6-4.6M12 15l4.6-4.6M4 20.5h16"/>', sw: 2.1 },
  arrowr: { b: '<path d="M3.5 12h17M14 5.5l6.5 6.5-6.5 6.5"/>', sw: 2.2 },
  chevd: { b: '<path d="m5.5 9 6.5 6.5L18.5 9"/>', sw: 2.4 },
  chevu: { b: '<path d="m5.5 15 6.5-6.5 6.5 6.5"/>', sw: 2.4 },
  star: { b: '<path d="m12 3.2 2.7 5.5 6 .9-4.4 4.3 1 6-5.3-2.8-5.3 2.8 1-6L3.3 9.6l6-.9z"/>', sw: 1.9 },
  starfill: { b: '<path fill="currentColor" d="m12 2.8 2.9 5.9 6.5 1-4.7 4.6 1.1 6.5L12 17.7l-5.8 3.1 1.1-6.5L2.6 9.7l6.5-1z"/>', sw: 1.2 },
  flame: { b: '<path d="M12 21.2c4.1 0 6.7-2.8 6.7-6.4 0-2.7-1.6-4.6-3.1-6.2-.4 1.7-1.3 2.5-2.2 3C13.9 8.2 13.2 5 10.7 2.8c.2 3.2-2.7 5.1-4 8-1.3 2.8-.7 10.4 5.3 10.4z"/><path d="M12 21.2c-1.9 0-3.1-1.3-3.1-3 0-1.5 1.3-2.4 2.1-3.7.7 1.1 3.1 2 3.1 3.9 0 1.7-.9 2.8-2.1 2.8z"/>', sw: 1.9 },
  cat: { b: '<path d="M4.8 9.6V4.4l4.2 2.8a10.6 10.6 0 0 1 6 0l4.2-2.8v5.2c1 1.2 1.6 2.7 1.6 4.2 0 3.9-3.9 6.8-8.8 6.8s-8.8-2.9-8.8-6.8c0-1.5.6-3 1.6-4.2z"/><circle cx="9" cy="12.6" r=".9" fill="currentColor"/><circle cx="15" cy="12.6" r=".9" fill="currentColor"/><path d="M10.9 15.2h2.2l-1.1 1.2zM12 16.4v.8M9.6 17.6c1.5 1 3.3 1 4.8 0"/>', sw: 1.8 },
  plus: { b: '<path d="M12 4.6v14.8M4.6 12h14.8"/>', sw: 2.2 },
  minus: { b: '<path d="M5 12h14"/>', sw: 2.4 },
  close: { b: '<path d="m6 6 12 12M18 6 6 18"/>', sw: 2.4 },
  check: { b: '<path d="m5 12.6 4.6 4.6L19 7.6"/>', sw: 2.6 },
  keyboard: { b: '<rect x="2.5" y="6" width="19" height="12" rx="2.6"/><path d="M6.6 10h.01M10.2 10h.01M13.8 10h.01M17.4 10h.01M7.2 14h9.6"/>', sw: 2 },
  images: { b: '<rect x="3" y="5" width="18" height="14" rx="3.2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16.2-5-4.4L8 19"/>', sw: 1.9 },
  upload: { b: '<path d="M12 15.5V4m0 0L7.4 8.6M12 4l4.6 4.6M4 20.5h16"/>', sw: 2.1 },
  trash: { b: '<path d="M4 6.5h16M9 6.5V4.2h6v2.3M6.4 6.5l.9 13.3h9.4l.9-13.3M10 10.5v6M14 10.5v6"/>', sw: 1.9 },
  pause: { b: '<path fill="currentColor" stroke="none" d="M7 4.6h3.3v14.8H7zM13.7 4.6H17v14.8h-3.3z"/>', sw: 0 },
  play: { b: '<path fill="currentColor" stroke="none" d="M8 5.2v13.6c0 .8.9 1.3 1.6.9l10.4-6.8c.6-.4.6-1.3 0-1.7L9.6 4.3C8.9 3.9 8 4.4 8 5.2z"/>', sw: 0 },

  // ---- Reels page (filled action rail + bottom bar). Tight viewBoxes: `size` = css width. ----
  rvHeart: { vb: '2 3 20 18.35', b: '<path fill="currentColor" stroke="none" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>', sw: 0 },
  // round bubble with a small tail at the bottom-left and three holes (nonzero fill: bubble + tail clockwise, dots counter-clockwise)
  rvComment: { vb: '0 0 30 27', b: '<path fill="currentColor" stroke="none" d="M0 11.6A15 11.6 0 1 1 30 11.6A15 11.6 0 1 1 0 11.6ZM3.1 17.4L10.4 22.6C7.4 25.4 3.9 26.9 0.7 26.6C2.4 24.9 3.4 21.6 3.1 17.4ZM8.2 14.4A2.15 2.15 0 1 0 12.5 14.4A2.15 2.15 0 1 0 8.2 14.4ZM12.9 14.4A2.15 2.15 0 1 0 17.2 14.4A2.15 2.15 0 1 0 12.9 14.4ZM17.6 14.4A2.15 2.15 0 1 0 21.9 14.4A2.15 2.15 0 1 0 17.6 14.4Z"/>', sw: 0 },
  rvSave: { vb: '0 0 23 27.5', b: '<path fill="currentColor" stroke="none" d="M2.6 0H20.4Q23 0 23 2.6V25.4Q23 27.6 21.1 26.5L11.5 21L1.9 26.5Q0 27.6 0 25.4V2.6Q0 0 2.6 0Z"/>', sw: 0 },
  rvShare: { vb: '2.3 4.3 19.4 16.4', b: '<path fill="currentColor" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" d="M14 9V5l7 7-7 7v-4.1c-5 0-8.5 1.6-11 5.1 1-5 4-10 11-11z"/>', sw: 0 },
  // filled beamed note (white, on the record label)
  rvNote: { vb: '2.4 1 18.6 19', b: '<path fill="currentColor" stroke="none" d="M8.2 3.8L20.2 1.6V15H18V6.3L10.4 7.7V17H8.2Z"/><ellipse fill="currentColor" stroke="none" cx="6.6" cy="17.4" rx="3.5" ry="2.7" transform="rotate(-20 6.6 17.4)"/><ellipse fill="currentColor" stroke="none" cx="16.4" cy="15.4" rx="3.5" ry="2.7" transform="rotate(-20 16.4 15.4)"/>', sw: 0 },
  // broadcast "((•))"
  rvLive: { vb: '3.2 3.2 17.6 17.6', b: '<circle cx="12" cy="12" r="2.1" fill="currentColor" stroke="none"/><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8"/>', sw: 2.2 },
  rvSearch: { vb: '2.2 2.2 20 20', b: '<circle cx="10.7" cy="10.7" r="7"/><path d="m16.1 16.1 5 5"/>', sw: 2.4 },
  rvPlus: { b: '<path d="M12 5v14M5 12h14"/>', sw: 2.9 },
  rvCheck: { b: '<path d="m5 12.6 4.4 4.4L19 7.4"/>', sw: 3 },

  // ---- Sound page / sound picker ----
  sdScissors: { b: '<circle cx="6" cy="6.4" r="2.8"/><circle cx="6" cy="17.6" r="2.8"/><path d="M8.3 8 20.4 18.6M8.3 16 20.4 5.4"/>', sw: 2 },
  sdBookmark: { b: '<path d="M6.6 3.6h10.8a1 1 0 0 1 1 1v16.1l-6.4-4.5-6.4 4.5V4.6a1 1 0 0 1 1-1z"/>', sw: 2.1 },
  sdBookmarkOn: { b: '<path fill="currentColor" d="M6.6 3.6h10.8a1 1 0 0 1 1 1v16.1l-6.4-4.5-6.4 4.5V4.6a1 1 0 0 1 1-1z"/>', sw: 2.1 },
  sdShare: { b: '<path d="M14.4 4.4 21 10.9l-6.6 6.5v-3.5c-4.7 0-8 1.6-10.6 5.4.6-6.1 4-9.8 10.6-10.3z"/>', sw: 1.9 },
  sdPlay: { vb: '5 3 16 18', b: '<path fill="currentColor" stroke="none" d="M7.4 4.9v14.2c0 1 1.1 1.6 1.9 1l11-7.1c.7-.5.7-1.5 0-2L9.3 3.9c-.8-.6-1.9 0-1.9 1z"/>', sw: 0 },
  sdCover: { b: '<path d="M9 18.2V6.4l11-2v11.4M9 10.2l11-2"/><circle cx="6.2" cy="18.2" r="2.8"/><circle cx="17.2" cy="15.8" r="2.8"/>', sw: 1.7 },
  sdCamera: { b: '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M9.2 4.2 7.8 6.3H5.6A2.6 2.6 0 0 0 3 8.9v8.5A2.6 2.6 0 0 0 5.6 20h12.8a2.6 2.6 0 0 0 2.6-2.6V8.9a2.6 2.6 0 0 0-2.6-2.6h-2.2l-1.4-2.1zM12 9.6a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z"/>', sw: 0 },
};

export function nx(name, size = 24, extra = '') {
  const def = G[name] || { b: '' };
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', def.vb || '0 0 24 24');
  // glyphs with their own tight viewBox (def.vb) are sized by WIDTH so the artwork keeps its proportions; `size` = css width
  const vbp = (def.vb || '0 0 24 24').split(' ').map(Number);
  s.setAttribute('width', size); s.setAttribute('height', +(size * vbp[3] / vbp[2]).toFixed(2));
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', def.sw == null ? 1.9 : def.sw); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('class', 'nx-ic ' + extra); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = def.b;
  return s;
}
