import { clamp, smooth } from '../math.js';
import { torsoHeight } from '../model/anatomy.js';
import { closeNormalSeam } from '../model/geometry.js';
import { joinKnitNormals, joinedStitches } from '../model/stockings.js';

// Unloaded skin relaxes a little inside an opening. The stretched stitches at its
// perimeter sit higher, on their own mesh, so a grazing view has real parallax.
const reliefWidth = 256,
  reliefHeight = 384;
const reliefCanvas = document.createElement('canvas');
reliefCanvas.width = reliefWidth;
reliefCanvas.height = reliefHeight;
const reliefContext = reliefCanvas.getContext('2d', { willReadFrequently: true });
function openingField(mask) {
  const W = reliefWidth,
    H = reliefHeight;
  reliefContext.drawImage(mask, 0, 0, W, H);
  const pixels = reliefContext.getImageData(0, 0, W, H).data,
    field = new Float32Array(W * H);
  for (let i = 0; i < field.length; i++) {
    const lost = 1 - pixels[4 * i + 1] / 255;
    field[i] = lost * lost;
  }
  // The stocking wraps at the rear seam. Filter horizontally with periodic boundaries.
  const temp = new Float32Array(field.length);
  for (const radius of [2, 3, 3]) {
    const n = 2 * radius + 1;
    for (let y = 0; y < H; y++) {
      const row = y * W;
      let sum = 0;
      for (let j = -radius; j <= radius; j++) sum += field[row + ((j + W) % W)];
      for (let x = 0; x < W; x++) {
        temp[row + x] = sum / n;
        sum += field[row + ((x + radius + 1) % W)] - field[row + ((x - radius + W) % W)];
      }
    }
    for (let x = 0; x < W; x++) {
      let sum = 0;
      for (let j = -radius; j <= radius; j++) sum += temp[Math.max(0, j) * W + x];
      for (let y = 0; y < H; y++) {
        field[y * W + x] = sum / n;
        sum += temp[Math.min(H - 1, y + radius + 1) * W + x] - temp[Math.max(0, y - radius) * W + x];
      }
    }
  }
  return field;
}
function openAt(field, u, v) {
  if (!field) return 0;
  const W = reliefWidth,
    H = reliefHeight;
  const x = (u - Math.floor(u)) * W - 0.5,
    y = clamp((1 - v) * H - 0.5, 0, H - 1);
  const col = Math.floor(x),
    row = Math.floor(y),
    i = (col + W) % W,
    k = (i + 1) % W;
  const fx = x - col,
    fy = y - row,
    a = row * W,
    b = Math.min(row + 1, H - 1) * W;
  const top = field[a + i] + (field[a + k] - field[a + i]) * fx;
  return clamp(top + (field[b + i] + (field[b + k] - field[b + i]) * fx - top) * fy, 0, 1);
}
function updateTearRelief(leg) {
  const field = leg.holes.length ? openingField(leg.mask) : null;
  const skin = leg.skin.geometry,
    cloth = leg.cloth.geometry,
    visible = cloth.attributes.position.array;
  const p = skin.attributes.position.array,
    uv = cloth.attributes.uv;
  for (let row = 0; row <= leg.V; row++) {
    const v = row / leg.V;
    for (let col = 0; col <= leg.U; col++) {
      const id = row * (leg.U + 1) + col,
        k = 3 * id;
      // Only the fitted leg has a matching skin vertex. The sewn rise spans
      // the briefs and must not emboss its damage into the inner garment.
      const contact = 1 - smooth(2.94, 3.1, v * torsoHeight);
      const open = contact * openAt(field, uv.getX(id), uv.getY(id));
      const rx = leg.baseCloth[k] - leg.baseSkin[k],
        rz = leg.baseCloth[k + 2] - leg.baseSkin[k + 2];
      const radius = Math.hypot(rx, rz) || 1,
        skinRise = 0.01 * open;
      const looseEdge = 0.012 * 4 * open * (1 - open);
      leg.calmSkin[k] = leg.baseSkin[k] + (skinRise * rx) / radius;
      leg.calmSkin[k + 2] = leg.baseSkin[k + 2] + (skinRise * rz) / radius;
      const travel = leg.poseRows[row],
        dx = travel[0] * leg.poseAmount,
        dz = travel[1] * leg.poseAmount;
      p[k] = leg.calmSkin[k] + dx;
      p[k + 2] = leg.calmSkin[k + 2] + dz;
      for (const offset of [0, 2]) {
        const d = (offset === 0 ? rx : rz) / radius;
        leg.calmRest[k + offset] = leg.baseCloth[k + offset] + d * (skinRise + looseEdge);
        const rest = leg.calmRest[k + offset] + (offset === 0 ? dx : dz);
        visible[k + offset] += rest - leg.rest[k + offset];
        leg.rest[k + offset] = rest;
      }
    }
  }
  for (const geom of [skin, cloth]) {
    geom.attributes.position.needsUpdate = true;
    geom.computeVertexNormals();
    closeNormalSeam(geom, leg.U, leg.V);
    geom.computeBoundingSphere();
  }
  for (let j = 0; j < leg.colliders.length; j++) {
    const row = leg.colliders[j],
      v = j / (leg.colliders.length - 1);
    const contact = 1 - smooth(2.94, 3.1, v * torsoHeight);
    for (let k = 0; k < row.radial.length; k++)
      row.radial[k] = row.base[k] + 0.01 * contact * openAt(field, row.u[k], v);
  }
  joinKnitNormals(joinedStitches);
}

export { updateTearRelief };
