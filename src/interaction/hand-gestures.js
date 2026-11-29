import { clamp } from '../math.js';
import { $, stage } from '../ui/dom.js';
import { canvas } from '../scene/renderer.js';
import { endHandPull, handTarget, moveHandPull } from './controls.js';
import { createPreviewSkeleton } from '../ui/preview-skeleton.js';
import { startHandCamera } from './hand-camera.js';

export function initHandGestures() {
  const button = $('#gestureToggle');
  const hand = { visible: false, x: 0.5, y: 0.5, angle: 0, opening: 1 };
  const preview = $('#gesturePreview');
  const drawPreviewSkeleton = createPreviewSkeleton($('#previewSkeleton'));
  const speed = $('#handSpeed');
  const speedValue = $('#handSpeedValue');
  try {
    const saved = localStorage.getItem('qingche.handSpeed');
    if (saved !== null) speed.value = saved;
  } catch {}
  speedValue.value = speed.value + '%';
  speed.addEventListener('input', () => {
    speedValue.value = speed.value + '%';
    try { localStorage.setItem('qingche.handSpeed', speed.value); } catch {}
  });
  const status = $('#gestureStatus');
  let session = null;
  let previous = null;
  let armed = false;
  let holding = false;
  let closedFrames = 0;
  let lostTimer = 0;

  function message(text) {
    if (status.textContent !== text) status.textContent = text;
    status.hidden = !text;
  }

  function resetHand() {
    clearTimeout(lostTimer);
    lostTimer = 0;
    previous = null;
    armed = false;
    holding = false;
    closedFrames = 0;
    hand.visible = false;
    endHandPull();
  }

  function sampleHand(sample, timestamp) {
    drawPreviewSkeleton(sample?.landmarks);
    if ($('#guide').open || $('#materialPanel').open || !$('#zoomPanel').hidden) {
      resetHand();
      message('');
      return;
    }
    if (!sample) {
      closedFrames = 0;
      if (previous && !lostTimer) lostTimer = setTimeout(resetHand, 240);
      message('请把一只手放在镜头前');
      return;
    }
    // On a brief occlusion keep the last pull still. A distant reacquisition
    // must start a new pinch, otherwise the coordinate jump could tear the cloth.
    if (lostTimer && previous && Math.hypot(sample.x - previous.x, sample.y - previous.y) > 0.06) {
      resetHand();
    }
    clearTimeout(lostTimer);
    lostTimer = 0;
    // Anchor at the first sighting, then scale displacement (including pulls).
    // Filtering alone would only delay movement and still travel the full distance.
    const blend = previous ? 1 - Math.exp(-(timestamp - previous.time) / 60) : 1;
    const rawX = previous ? previous.x + (sample.x - previous.x) * blend : sample.x;
    const rawY = previous ? previous.y + (sample.y - previous.y) * blend : sample.y;
    const gain = speed.valueAsNumber / 100;
    hand.x = previous ? clamp(hand.x + (rawX - previous.x) * gain, 0, 1) : rawX;
    hand.y = previous ? clamp(hand.y + (rawY - previous.y) * gain, 0, 1) : rawY;
    previous = { x: rawX, y: rawY, time: timestamp };
    hand.angle = sample.wristAngle;
    hand.opening = clamp((sample.aperture - 0.27) / 0.55, 0, 1);
    hand.visible = true;
    const rect = canvas.getBoundingClientRect();
    const point = { clientX: rect.left + hand.x * rect.width, clientY: rect.top + hand.y * rect.height };

    if (sample.aperture > 0.48) {
      endHandPull();
      holding = false;
      armed = true;
    }
    closedFrames = sample.aperture < 0.27 ? closedFrames + 1 : 0;
    if (holding) holding = moveHandPull(point);
    let target = false;
    if (!holding && armed) {
      const pinch = closedFrames >= 2;
      if (document.elementFromPoint(point.clientX, point.clientY) === canvas) {
        target = handTarget(point, pinch);
      }
      if (pinch) {
        holding = target;
        armed = false;
      }
    }
    if (holding) message('保持捏合，向旁边拉动');
    else if (!armed) message('张开拇指和食指，再次瞄准');
    else message(target ? '捏合拇指和食指，抓住丝袜' : '将拇指和食指移到丝袜上');
  }

  function stop(reason = '') {
    session?.abort();
    session = null;
    drawPreviewSkeleton();
    resetHand();
    button.setAttribute('aria-pressed', 'false');
    button.querySelector('span').textContent = '手势模式';
    message(reason);
  }

  button.addEventListener('click', () => {
    if (session) {
      stop();
      return;
    }
    if (!window.isSecureContext) {
      message('摄像头需要 HTTPS 或 localhost，请更换访问地址');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.Worker || !window.createImageBitmap ||
        !window.OffscreenCanvas) {
      message('当前浏览器无法使用手势，可用鼠标或触摸拖动');
      return;
    }
    session = new AbortController();
    button.setAttribute('aria-pressed', 'true');
    button.querySelector('span').textContent = '关闭手势';
    message('请允许使用摄像头');
    startHandCamera(preview, session.signal, sampleHand, message, stop);
  });
  window.addEventListener('pagehide', () => stop());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && session) stop();
  });
  // Closing a dialog or changing the viewport must not resume a stale drag.
  new ResizeObserver(resetHand).observe(stage);

  return hand;
}
