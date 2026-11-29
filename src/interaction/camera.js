import * as THREE from 'three';
import { inspectables } from './picking.js';
import { TAU, clamp } from '../math.js';
import { legPoint, torsoFrameTop, torsoMeshTop } from '../model/anatomy.js';
import { legs } from '../model/stockings.js';
import { body, camera, canvas, renderer } from '../scene/renderer.js';
import { $, stage, zoomSlider } from '../ui/dom.js';

const hint = $('#grabHint'),
  projectPoint = new THREE.Vector3();
let interacted = false,
  angle = 0,
  view = 0,
  camHeight = 2.78;
let goalAngle = 0,
  pitch = 0.01,
  goalPitch = 0.01,
  orbit = null;

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const cameraFocus = new THREE.Vector3();
let overviewHeight = 4.0,
  zoomFactor = 1;

function positionCamera() {
  // Keep the upper opening beyond the frame, including a pitched inspection
  // from the side or a pan whose focus lies in front of the body.
  const along = cameraFocus.x * Math.sin(angle) + cameraFocus.z * Math.cos(angle),
    s = Math.sin(pitch);
  const top = torsoMeshTop - 0.032 - (camHeight * 0.5 + 0.6 * Math.abs(s) - along * s) / Math.cos(pitch);
  cameraFocus.y = Math.min(cameraFocus.y, torsoFrameTop - camHeight * 0.5, top);
  camera.position
    .set(
      Math.sin(angle) * 7 * Math.cos(pitch),
      7 * Math.sin(pitch),
      Math.cos(angle) * 7 * Math.cos(pitch),
    )
    .add(cameraFocus);
  camera.lookAt(cameraFocus);
  camera.updateMatrixWorld();
  const rightIsNear = 0.78 * Math.sin(angle) + 0.1 * Math.cos(angle) > 0;
  legs[0].cloth.renderOrder = rightIsNear ? 1 : 2;
  legs[1].cloth.renderOrder = rightIsNear ? 2 : 1;
  if (!interacted) {
    const p = body.localToWorld(projectPoint.copy(legPoint(0.59, 0.565, 1, 0.01))).project(camera);
    hint.style.left = ((p.x + 1) * stage.clientWidth) / 2 + 'px';
    hint.style.top = ((1 - p.y) * stage.clientHeight) / 2 + 'px';
  }
}
function constrainFocus() {
  const restY = torsoFrameTop - overviewHeight * 0.5;
  if (zoomFactor === 1) {
    cameraFocus.set(0, restY, 0);
    return;
  }
  const travel = (overviewHeight - camHeight) * 0.5;
  cameraFocus.y = clamp(
    cameraFocus.y,
    Math.max(0.13 + camHeight * 0.5, restY - travel * 1.35),
    Math.min(torsoFrameTop - camHeight * 0.5, restY + travel * 1.35),
  );
  const lateral = Math.hypot(cameraFocus.x, cameraFocus.z);
  if (lateral > 1.36) {
    cameraFocus.x *= 1.36 / lateral;
    cameraFocus.z *= 1.36 / lateral;
  }
}
function updateLens() {
  const aspect = stage.clientWidth / Math.max(1, stage.clientHeight);
  camHeight = overviewHeight / zoomFactor;
  constrainFocus();
  camera.left = (-camHeight * aspect) / 2;
  camera.right = -camera.left;
  camera.top = camHeight / 2;
  camera.bottom = -camera.top;
  camera.updateProjectionMatrix();
  positionCamera();
}
function resize() {
  const w = stage.clientWidth,
    h = stage.clientHeight;
  overviewHeight = clamp(2.28 / (w / Math.max(1, h)), 3.96, torsoFrameTop - 0.16);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  updateLens();
}

function initCamera() {
  new ResizeObserver(resize).observe(stage);
  resize();
}

function dismissGrabHint() {
  interacted = true;
  hint.classList.add('gone');
}

const inspectRay = new THREE.Raycaster(),
  inspectPlane = new THREE.Plane(),
  screenRight = new THREE.Vector3(),
  screenUp = new THREE.Vector3();

function zoomAnchor(x, y) {
  const r = canvas.getBoundingClientRect(),
    ndc = new THREE.Vector2(((x - r.left) * 2) / r.width - 1, 1 - ((y - r.top) * 2) / r.height);
  inspectRay.setFromCamera(ndc, camera);
  const hit = inspectRay.intersectObjects(inspectables, false)[0];
  if (hit) return hit.point;
  inspectPlane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), cameraFocus);
  return inspectRay.ray.intersectPlane(inspectPlane, new THREE.Vector3()) || cameraFocus.clone();
}
function placeZoom(factor, anchor, x, y) {
  const r = canvas.getBoundingClientRect();
  zoomFactor = clamp(factor, 1, 8);
  const span = overviewHeight / zoomFactor;
  screenRight.setFromMatrixColumn(camera.matrixWorld, 0);
  screenUp.setFromMatrixColumn(camera.matrixWorld, 1);
  cameraFocus
    .copy(anchor)
    .addScaledVector(screenRight, (-(x - r.left - r.width / 2) * span) / r.height)
    .addScaledVector(screenUp, ((y - r.top - r.height / 2) * span) / r.height);
  updateLens();
  zoomSlider.value = String(zoomFactor);
  const label = zoomFactor.toFixed(2) + '×';
  $('#zoomValue').textContent = label;
  zoomSlider.setAttribute('aria-valuetext', label);
}
function zoomAt(factor, x, y) {
  const r = canvas.getBoundingClientRect();
  x ??= r.left + r.width / 2;
  y ??= r.top + r.height / 2;
  placeZoom(factor, zoomAnchor(x, y), x, y);
}

function syncViewButtons() {
  document
    .querySelectorAll('[data-view]')
    .forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.view === view)));
}
function startOrbit(e) {
  orbit = { x: e.clientX, y: e.clientY, angle, pitch };
  goalAngle = angle;
  goalPitch = pitch;
  view = -1;
  syncViewButtons();
  canvas.style.cursor = 'grabbing';
}

function finishOrbit() {
  if (!orbit) return;
  // Finish at the gesture's last pose, so the next contact ray uses the displayed view.
  angle = goalAngle;
  pitch = goalPitch;
  orbit = null;
  positionCamera();
  canvas.style.cursor = 'grab';
}

function stopCameraInertia() {
  goalAngle = angle;
  goalPitch = pitch;
}

function moveOrbit(e) {
  goalAngle = orbit.angle - ((e.clientX - orbit.x) * TAU) / Math.max(340, stage.clientWidth * 0.9);
  goalPitch = clamp(orbit.pitch + (e.clientY - orbit.y) * 0.0021, -0.13, 0.17);
  if (reduced) {
    angle = goalAngle;
    pitch = goalPitch;
    positionCamera();
  }
}

function selectView(index) {
  view = index;
  const yaw = (view * Math.PI) / 2;
  goalAngle = angle + Math.atan2(Math.sin(yaw - angle), Math.cos(yaw - angle));
  goalPitch = 0.01;
  syncViewButtons();
  if (reduced) {
    angle = goalAngle;
    pitch = goalPitch;
    positionCamera();
  }
}

function nudgeCamera(code) {
  view = -1;
  syncViewButtons();
  if (code === 'ArrowLeft') goalAngle -= Math.PI / 18;
  if (code === 'ArrowRight') goalAngle += Math.PI / 18;
  if (code === 'ArrowUp') goalPitch = clamp(goalPitch + 0.04, -0.13, 0.17);
  if (code === 'ArrowDown') goalPitch = clamp(goalPitch - 0.04, -0.13, 0.17);
}

function cameraMoving() {
  return orbit || Math.abs(goalPitch - pitch) >= 0.001 || Math.abs(goalAngle - angle) >= 0.001;
}

function advanceCamera(dt) {
  const smooth = reduced ? 1 : 1 - Math.exp(-dt * (orbit ? 28 : 12));
  angle += (goalAngle - angle) * smooth;
  pitch += (goalPitch - pitch) * smooth;
  positionCamera();
}

export {
  advanceCamera,
  angle,
  cameraMoving,
  dismissGrabHint,
  finishOrbit,
  initCamera,
  moveOrbit,
  nudgeCamera,
  orbit,
  placeZoom,
  reduced,
  selectView,
  startOrbit,
  stopCameraInertia,
  zoomAnchor,
  zoomAt,
  zoomFactor,
};
