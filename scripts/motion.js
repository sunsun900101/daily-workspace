const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const activeAnimations = new Map();

// Keep motion optional and release its styles as soon as it finishes.
export function animateElement(element, keyframes, options = {}) {
  if (!element) return Promise.resolve();
  activeAnimations.get(element)?.cancel();
  if (reducedMotion.matches || !element.animate) return Promise.resolve();
  const animation = element.animate(keyframes, {
    duration: 260,
    easing: 'cubic-bezier(.22, 1, .36, 1)',
    ...options,
  });
  activeAnimations.set(element, animation);
  return animation.finished.catch(() => {}).finally(() => {
    if (activeAnimations.get(element) === animation) activeAnimations.delete(element);
  });
}

reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches) {
    for (const animation of activeAnimations.values()) animation.finish();
  }
});
