// NEXORA button micro-interactions.
// TweenJS powers the spring press; UI Moments concepts inspire the ripple/like/send feedback.
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const proxies = new WeakMap();
let raf = 0, lastFrame = 0, tickUntil = 0;

function runTweenTicker(until = 420) {
  tickUntil = Math.max(tickUntil, performance.now() + until);
  if (raf) return;
  const frame = (now) => {
    const delta = lastFrame ? Math.min(48, now - lastFrame) : 16;
    lastFrame = now;
    window.createjs?.Tween?.tick(delta, false);
    if (now < tickUntil) raf = requestAnimationFrame(frame);
    else { raf = 0; lastFrame = 0; }
  };
  raf = requestAnimationFrame(frame);
}

function springPress(element) {
  const tween = window.createjs?.Tween;
  if (!tween || !window.createjs?.Ease) return;
  const previous = proxies.get(element);
  if (previous) tween.removeTweens(previous);
  const target = {};
  Object.defineProperty(target, 'scale', {
    configurable: true,
    get: () => 1,
    set: (value) => { element.style.scale = String(value); }
  });
  proxies.set(element, target);
  tween.get(target).to({ scale: .955 }, 75).to({ scale: 1 }, 265, window.createjs.Ease.backOut).call(() => {
    if (proxies.get(element) === target) element.style.removeProperty('scale');
  });
  runTweenTicker(390);
}

function findControl(node) {
  return node instanceof Element ? node.closest('button, a.btn, a.icon-btn, a.tab, a.tab-fab, [role="button"]') : null;
}

export function initButtonMotion() {
  if (window.__nexoraButtonMotionInstalled) return;
  window.__nexoraButtonMotionInstalled = true;

  document.addEventListener('pointerdown', (event) => {
    const element = findControl(event.target);
    if (!element || element.matches(':disabled,[aria-disabled="true"],[data-motion="off"],.no-motion')) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (reducedMotion()) return;

    element.classList.add('nexora-motion-target');
    const rect = element.getBoundingClientRect();
    element.style.setProperty('--nexora-ripple-x', Math.max(0, Math.min(rect.width, event.clientX - rect.left)) + 'px');
    element.style.setProperty('--nexora-ripple-y', Math.max(0, Math.min(rect.height, event.clientY - rect.top)) + 'px');
    element.classList.remove('nexora-ripple-active');
    void element.offsetWidth;
    element.classList.add('nexora-ripple-active');
    springPress(element);
  }, { passive: true });

  document.addEventListener('animationend', (event) => {
    if (event.animationName === 'nexora-ripple') event.target.classList.remove('nexora-ripple-active');
    if (event.animationName === 'nexora-send') event.target.classList.remove('nexora-send-feedback');
    if (event.animationName === 'nexora-like-pop') event.target.remove();
  });

  document.addEventListener('click', (event) => {
    const element = findControl(event.target);
    if (!element || reducedMotion()) return;
    const label = (element.getAttribute('aria-label') || '').toLowerCase();
    const action = (element.dataset.action || '').toLowerCase();
    if (element.classList.contains('like-btn') || action === 'like' || label.includes('إعجاب') || label.includes('like')) {
      const pop = document.createElement('span');
      pop.className = 'nexora-like-pop';
      pop.setAttribute('aria-hidden', 'true');
      pop.textContent = '♥';
      element.append(pop);
    }
    if (element.classList.contains('send-btn') || action === 'send' || label.includes('إرسال') || label.includes('send')) {
      element.classList.add('nexora-send-feedback');
    }
  });
}
