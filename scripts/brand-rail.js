/** Fit the rotated label's visible first/last glyphs to the rail's height. */
export function fitBrandRail(rail) {
  const label = rail?.querySelector('.brand-rail__name');
  const context = document.createElement('canvas').getContext('2d');
  if (!label || !context) return;

  let frame = 0;
  const fit = () => {
    frame = 0;
    if (!rail.clientHeight) return;

    const style = getComputedStyle(label);
    const initialSize = parseFloat(style.fontSize);
    const tracking = (parseFloat(style.letterSpacing) || 0) / initialSize;
    const text = label.textContent.trim();
    if (!text || !initialSize) return;

    const measure = (size) => {
      context.font = `${style.fontStyle} ${style.fontWeight} ${size}px ${style.fontFamily}`;
      context.fontKerning = style.fontKerning;
      const metrics = context.measureText(text);
      return {
        left: metrics.actualBoundingBoxLeft,
        right: metrics.actualBoundingBoxRight + tracking * size * (Array.from(text).length - 1),
      };
    };

    const initialBounds = measure(initialSize);
    const inkHeight = initialBounds.left + initialBounds.right;
    if (!(inkHeight > 0)) return;

    // One physical pixel protects antialiased edge pixels without visible padding.
    const inset = 1 / (window.devicePixelRatio || 1);
    const size = initialSize * Math.max(1, rail.clientHeight - inset * 2) / inkHeight;
    label.style.fontSize = `${size}px`;

    const bounds = measure(size);
    const advance = label.getBoundingClientRect().height;
    // The 180-degree rotation places the final glyph at the top of the rail.
    label.style.setProperty('--brand-shift-y', `${(bounds.right - bounds.left - advance) / 2}px`);
  };

  const schedule = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fit);
  };

  new ResizeObserver(schedule).observe(rail);
  document.fonts.ready.then(schedule);
  document.fonts.addEventListener('loadingdone', schedule);
  schedule();
}
