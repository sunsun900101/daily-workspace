import { animateElement } from './motion.js';

// Native modal behavior keeps background controls inert and restores focus on close.
export function initializeSignIn(dialog) {
  let generation = 0;
  let closing = null;
  let backdropPress = false;
  const offscreen = 'translateY(calc(50svh + 50%))';

  function open() {
    if (dialog.open || closing) return;
    generation += 1;
    backdropPress = false;
    dialog.querySelector('.sign-in__privacy').open = false;
    dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector('.sign-in__title').focus({ preventScroll: true });
    animateElement(dialog, [
      { opacity: 0, transform: offscreen },
      { opacity: 1, transform: 'translateY(0)' },
    ], { duration: 600 });
  }

  function close({ immediate = false, continueAsGuest = false } = {}) {
    if (immediate) {
      generation += 1;
      for (const animation of dialog.getAnimations()) animation.cancel();
      if (dialog.open) dialog.close();
      closing = null;
      return Promise.resolve();
    }
    if (!dialog.open) return Promise.resolve();
    if (closing) return closing;
    const request = generation;
    const { opacity, transform } = window.getComputedStyle(dialog);
    closing = animateElement(dialog, [
      { opacity, transform },
      { opacity: 0, transform: offscreen },
    ], { duration: 260, easing: 'cubic-bezier(.4, 0, 1, 1)' }).then(() => {
      // A route change can dismiss the dialog while its exit animation is running.
      if (request !== generation) return;
      dialog.close();
      closing = null;
      if (continueAsGuest) window.location.hash = 'home';
    });
    return closing;
  }

  function isBackdrop(event) {
    if (event.target !== dialog) return false;
    const bounds = dialog.getBoundingClientRect();
    return event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom;
  }

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener('pointerdown', (event) => { backdropPress = isBackdrop(event); });
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-close-sign-in]')) {
      close();
    } else if (event.target.closest('[data-continue-guest]')) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      close({ continueAsGuest: true });
    } else if (backdropPress && isBackdrop(event)) {
      close();
    }
    backdropPress = false;
  });
  window.addEventListener('hashchange', () => close({ immediate: true }));
  return { open };
}
