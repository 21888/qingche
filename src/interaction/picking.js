import * as THREE from 'three';
import { clamp } from '../math.js';
import { modalBriefs } from '../model/briefs.js';
import { pelvicSaddle, yoke } from '../model/pelvis.js';
import { hemAttachment, hemFacing, skirt, waistband } from '../model/skirt.js';
import { legs } from '../model/stockings.js';
import { upperBody } from '../model/torso.js';
import { camera, canvas } from '../scene/renderer.js';

const ray = new THREE.Raycaster(),
  screenPoint = new THREE.Vector2();

const clothMeshes = legs.map((l) => l.cloth);

const inspectables = [
  upperBody,
  yoke,
  pelvicSaddle,
  waistband,
  skirt,
  hemFacing,
  modalBriefs,
  ...clothMeshes,
];

function updateRay(e) {
  const rect = canvas.getBoundingClientRect();
  screenPoint.set(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    1 - ((e.clientY - rect.top) / rect.height) * 2,
  );
  ray.setFromCamera(screenPoint, camera);
}
function hitCloth() {
  const hits = ray.intersectObjects(pickTargets, false);
  if (!hits.length) return null;
  const nearest = hits[0];
  if (nearest.object === hemFacing) return hemAttachment(nearest);
  if (nearest.object === skirt) return nearest;
  const leg = nearest.object.userData.leg;
  if (!leg) return { blocked: true };
  if (nearest.point.y < 0.02) return null;
  const row = clamp(Math.floor((1 - nearest.uv.y) * leg.mask.height), 0, leg.mask.height - 1);
  const col = clamp(Math.floor((nearest.uv.x % 1) * leg.mask.width), 0, leg.mask.width - 1);
  if (leg.pen.getImageData(col, row, 1, 1).data[0] < 35) return { blocked: true };
  return nearest;
}

const pickTargets = [
  skirt,
  hemFacing,
  waistband,
  upperBody,
  yoke,
  pelvicSaddle,
  modalBriefs,
  ...clothMeshes,
];

export { hitCloth, inspectables, ray, updateRay };
