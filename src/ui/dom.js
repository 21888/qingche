const $ = (s) => document.querySelector(s);

const stage = $('#stage'),
  zoomSlider = $('#magnification');

// Handle an intentional tap immediately after a swipe, when the browser may suppress click.
// Native clicks also cover mouse, assistive technology and keyboard activation.
function onTap(button, action) {
  let start = null;
  button.addEventListener('click', action);
  button.addEventListener(
    'touchstart',
    (e) => {
      const p = e.touches[0];
      start = e.touches.length === 1 ? [p.clientX, p.clientY] : null;
    },
    { passive: true },
  );
  button.addEventListener('touchcancel', () => {
    start = null;
  });
  button.addEventListener(
    'touchend',
    (e) => {
      const p = e.changedTouches[0],
        origin = start;
      start = null;
      if (!origin || Math.hypot(p.clientX - origin[0], p.clientY - origin[1]) > 8) return;
      e.preventDefault();
      action();
    },
    { passive: false },
  );
}

export { $, onTap, stage, zoomSlider };
