import * as THREE from 'three';
import { clothSound } from '../audio/cloth.js';
import {
  angle,
  dismissGrabHint,
  finishOrbit,
  moveOrbit,
  nudgeCamera,
  orbit,
  placeZoom,
  selectView,
  startOrbit,
  stopCameraInertia,
  zoomAnchor,
  zoomAt,
  zoomFactor,
} from './camera.js';
import { hitCloth, ray, updateRay } from './picking.js';
import { clamp } from '../math.js';
import { dressHull } from '../model/skirt-fit.js';
import { skirt } from '../model/skirt.js';
import { legs } from '../model/stockings.js';
import { glove } from '../scene/glove.js';
import { camera, canvas } from '../scene/renderer.js';
import { reflex, settleReflex } from '../simulation/reflex.js';
import { drape } from '../simulation/skirt.js';
import {
  attachPatch,
  grab,
  parkPatch,
  releasePatch,
  resetPull,
  stretchSkirt,
  stretchStocking,
} from '../simulation/stocking.js';
import { clearTears, lastTear, restoreLastTear, tear } from '../simulation/tears.js';
import { $, onTap, stage } from '../ui/dom.js';
import { showStatus, toast } from '../ui/feedback.js';
import { materials } from '../ui/panels.js';

let activePointer = null,
  keyboard = false,
  handPull = false,
  cameraGesture = null,
  dressPinned = false;

const dragPlane = new THREE.Plane(),
  planeNormal = new THREE.Vector3(),
  onPlane = new THREE.Vector3();

const contacts = new Map();

const keys = new Set(),
  keyDelta = new THREE.Vector3();

function refreshStatus() {
  showStatus({
    pinned: grab?.pinned || dressPinned,
    pullingSkirt: Boolean(drape.pinch),
    pullingStocking: grab?.held,
    holes: legs.reduce((count, leg) => count + leg.holes.length, 0),
    canUndo: Boolean(lastTear),
  });
}

function prepareGrab(point) {
  camera.getWorldDirection(planeNormal);
  dragPlane.setFromNormalAndCoplanarPoint(planeNormal, point);
  glove.visible = true;
  canvas.style.cursor = 'grabbing';
  refreshStatus();
}

function beginGrab(leg, uv, point, face) {
  attachPatch(leg, uv, point, face);
  dismissGrabHint();
  clothSound.begin();
  prepareGrab(point);
}

function handTarget(point, pinch) {
  if (activePointer !== null || cameraGesture || contacts.size || grab?.held || drape.pinch) return false;
  updateRay(point);
  const hit = hitCloth();
  if (!hit?.object?.userData.leg) return false;
  if (pinch) {
    stopCameraInertia();
    beginGrab(hit.object.userData.leg, hit.uv, hit.point, hit.face);
    handPull = true;
  }
  return true;
}

function pullAlongRay() {
  if (ray.ray.intersectPlane(dragPlane, onPlane)) targetFromVector(onPlane.sub(grab.worldAnchor));
}

function moveHandPull(point) {
  if (handPull) {
    updateRay(point);
    pullAlongRay();
  }
  return handPull;
}

function endHandPull() {
  if (handPull) release();
}

function capturePointer(e) {
  if (activePointer !== null || keyboard || !(e.button === 0 || e.button === 2)) return;
  const rotate = e.button === 2 || e.shiftKey;
  if ((grab?.pinned || dressPinned) && !rotate) {
    release();
    return;
  }
  stopCameraInertia();
  updateRay(e);
  const hit = rotate ? null : hitCloth();
  if (hit?.blocked) {
    e.preventDefault();
    return;
  }
  if (!hit) {
    startOrbit(e);
  } else if (hit.object === skirt) {
    parkPatch();
    drape.begin(hit);
    clothSound.begin();
    prepareGrab(hit.point);
  } else {
    beginGrab(hit.object.userData.leg, hit.uv, hit.point, hit.face);
  }
  canvas.classList.add('pointer-focus');
  activePointer = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  canvas.focus({ preventScroll: true });
  e.preventDefault();
}

function touchFrame() {
  const [a, b] = contacts.values();
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    distance: Math.max(6, Math.hypot(a.x - b.x, a.y - b.y)),
  };
}
function startTwoFinger() {
  const frame = touchFrame();
  cameraGesture = {
    kind: 'touch',
    scale: zoomFactor,
    distance: frame.distance,
    anchor: zoomAnchor(frame.x, frame.y),
  };
}

function targetFromVector(delta) {
  if (!grab?.held || !stretchStocking(delta, planeNormal)) return;
  clothSound.tear();
  reflex.side = grab.leg.side;
  reflex.pulse = 0.19;
  tear(grab.leg, grab.uv, delta, grab);
  release(true);
}

function release(broken = false) {
  handPull = false;
  clothSound.stopStroke();
  finishOrbit();
  dressPinned = false;
  drape.release();
  $('#unpin').hidden = true;
  releasePatch(broken);
  const id = activePointer;
  activePointer = null;
  keyboard = false;
  if (id !== null && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  glove.visible = false;
  canvas.style.cursor = 'grab';
  refreshStatus();
}

function undoTear() {
  if (!lastTear) return;
  release();
  parkPatch();
  restoreLastTear();
  refreshStatus();
}

function repair() {
  release();
  parkPatch();
  settleReflex();
  dressHull.clear();
  drape.reset();
  resetPull();
  clearTears();
  refreshStatus();
  toast('织物已复原');
}

function advanceKeyboardPull(dt) {
  if (keyboard && grab?.held) {
    const horizontal = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
    const vertical = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
    keyDelta.x += horizontal * Math.cos(angle) * dt * 0.5;
    keyDelta.z -= horizontal * Math.sin(angle) * dt * 0.5;
    keyDelta.y += vertical * dt * 0.5;
    targetFromVector(keyDelta);
  }
}

function initControls() {
  // A physical input takes over from the current camera pinch.
  window.addEventListener('pointerdown', endHandPull, true);
  window.addEventListener('keydown', endHandPull, true);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (activePointer !== null || keyboard || cameraGesture || handPull) return;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? stage.clientHeight : 1;
      zoomAt(zoomFactor * Math.exp(-clamp(e.deltaY * unit, -500, 500) * 0.0019), e.clientX, e.clientY);
    },
    { passive: false },
  );
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // A two-finger inspection owns the contact stream until every finger lifts.
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'touch') {
        contacts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (contacts.size < 2 && !cameraGesture) return;
        if (contacts.size === 2) {
          if (activePointer !== null) release();
          startTwoFinger();
        }
        for (const id of contacts.keys()) canvas.setPointerCapture(id);
      } else if (
        (e.button === 1 || (e.button === 0 && e.altKey)) &&
        !cameraGesture &&
        activePointer === null &&
        !keyboard
      ) {
        cameraGesture = { kind: 'mouse', id: e.pointerId, anchor: zoomAnchor(e.clientX, e.clientY) };
        canvas.setPointerCapture(e.pointerId);
      } else return;
      e.stopImmediatePropagation();
      e.preventDefault();
    },
    { capture: true },
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (contacts.has(e.pointerId)) contacts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!cameraGesture) return;
      if (cameraGesture.kind === 'touch' && contacts.size >= 2) {
        const frame = touchFrame();
        placeZoom(
          (cameraGesture.scale * frame.distance) / cameraGesture.distance,
          cameraGesture.anchor,
          frame.x,
          frame.y,
        );
      } else if (cameraGesture.id === e.pointerId) {
        placeZoom(zoomFactor, cameraGesture.anchor, e.clientX, e.clientY);
      }
      e.stopImmediatePropagation();
      e.preventDefault();
    },
    { capture: true },
  );
  // Pointer capture can change when a stocking tears; the finger itself is still down.
  for (const event of ['pointerup', 'pointercancel'])
    window.addEventListener(
      event,
      (e) => {
        const tracked = contacts.delete(e.pointerId);
        if (!cameraGesture || (!tracked && cameraGesture.id !== e.pointerId)) return;
        if (cameraGesture.kind === 'touch' && contacts.size >= 2) startTwoFinger();
        if (!contacts.size || cameraGesture.id === e.pointerId) cameraGesture = null;
        e.stopImmediatePropagation();
      },
      { capture: true },
    );
  window.addEventListener('blur', () => {
    contacts.clear();
    cameraGesture = null;
  });
  canvas.addEventListener('pointerdown', capturePointer);
  canvas.addEventListener('pointermove', (e) => {
    if (activePointer !== null && activePointer !== e.pointerId) return;
    if (orbit) {
      moveOrbit(e);
      return;
    }
    updateRay(e);
    if (drape.pinch && !dressPinned && activePointer === e.pointerId) {
      const pin = drape.pinch;
      if (ray.ray.intersectPlane(dragPlane, onPlane)) {
        stretchSkirt(onPlane.sub(pin.world), planeNormal);
      }
      return;
    }
    if (grab?.held && !grab.pinned && activePointer === e.pointerId) {
      pullAlongRay();
    }
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(type, (e) => {
      if (e.pointerId !== activePointer) return;
      if (orbit && (grab?.pinned || dressPinned)) {
        finishOrbit();
        activePointer = null;
        if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      } else release();
    });
  window.addEventListener('blur', () => release());
  onTap($('#undoTear'), undoTear);
  window.addEventListener('keydown', (e) => {
    if (
      (e.ctrlKey || e.metaKey) &&
      !e.shiftKey &&
      e.code === 'KeyZ' &&
      lastTear &&
      !$('#guide').open &&
      !e.target.matches('input,textarea,[contenteditable=true]')
    ) {
      e.preventDefault();
      undoTear();
    }
  });
  onTap($('#repair'), repair);
  document.querySelectorAll('[data-view]').forEach((b) =>
    onTap(b, () => {
      if ($('#guide').open) $('#guide').close();
      release();
      selectView(+b.dataset.view);
    }),
  );
  canvas.addEventListener('keydown', (e) => {
    canvas.classList.remove('pointer-focus');
    if (!e.ctrlKey && !e.metaKey && activePointer === null && !keyboard && !cameraGesture) {
      if (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0') {
        e.preventDefault();
        zoomAt(e.key === '0' ? 1 : zoomFactor * (e.key === '-' ? 1 / 1.15 : 1.15));
        return;
      }
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (e.repeat || grab?.held || drape.pinch || activePointer !== null) return;
      // Pick a visible leg in screen space, including in rear and side views.
      let hit = null;
      for (const y of [-0.03, -0.21, -0.33]) {
        for (const x of [0.18, -0.18, 0, 0.3, -0.3]) {
          ray.setFromCamera(new THREE.Vector2(x, y), camera);
          const candidate = hitCloth();
          if (candidate?.object?.userData.leg) {
            hit = candidate;
            break;
          }
        }
        if (hit) break;
      }
      if (!hit) {
        toast('请先修复织物或切换视角');
        return;
      }
      beginGrab(hit.object.userData.leg, hit.uv, hit.point, hit.face);
      keyboard = true;
      keyDelta.set(0, 0, 0);
    } else if (e.code.startsWith('Arrow') && keyboard) {
      e.preventDefault();
      keys.add(e.code);
    } else if (e.code.startsWith('Arrow') && !grab?.held && !drape.pinch) {
      e.preventDefault();
      nudgeCamera(e.code);
    }
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'Space' && keyboard && !grab?.pinned) release();
  });
  window.addEventListener('blur', () => keys.clear());
  const guide = $('#guide');
  window.addEventListener('keydown', (e) => {
    if (guide.open || materials.contains(e.target) || e.ctrlKey || e.metaKey || e.altKey || e.repeat)
      return;
    if (e.code === 'KeyR' || e.code === 'Digit2') repair();
    if (e.code === 'Digit1' && (grab?.held || drape.pinch)) {
      if (grab?.pinned || dressPinned) {
        release();
        return;
      }
      if (drape.pinch) dressPinned = true;
      else grab.pinned = true;
      const id = activePointer;
      activePointer = null;
      keyboard = false;
      if (id !== null && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
      $('#unpin').hidden = false;
      refreshStatus();
    }
  });
  onTap($('#unpin'), () => release());
}

export { advanceKeyboardPull, endHandPull, handPull, handTarget, initControls, moveHandPull };
