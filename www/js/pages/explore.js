import { reelsView } from './reels.js';

// Reels-only screen: no people discovery, user lists, or live-room directory.
export function explorePage(root) {
  document.body.classList.add('reels-on');
  const stop = reelsView(root);
  return () => {
    stop?.();
    document.body.classList.remove('reels-on');
  };
}
