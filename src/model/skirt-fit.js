import * as THREE from 'three';
import { TAU, clamp, curveSlopes, sampleCurve, smooth } from '../math.js';
import {
  dressCenterZ,
  legSectionPoint,
  pelvicSurface,
  skirtFrontWaist,
  skirtSeamY,
  torsoHeight,
  torsoSection,
} from './anatomy.js';
import { modalBriefs } from './briefs.js';
import { legs, tightsTop } from './stockings.js';

const folds = [
  [0, 0, 0.035],
  [0.065, 0.061, 0.027],
  [0.14, 0.108, 0.002],
  [0.24, 0.151, -0.095],
  [0.3, 0.196, -0.109],
  [0.4, 0.29, -0.045],
  [0.5, 0.4, -0.012],
  [0.67, 0.56, 0.008],
  [0.86, 0.82, 0.021],
  [1, 1, 0.035],
];
const foldSlopes = curveSlopes(folds);
function foldDepth(phase) {
  return (sampleCurve(folds, foldSlopes, phase, 2) + 0.109) / 0.144;
}
function pleating(v) {
  return (0.99 - 0.42 * smooth(0.36, 1, v)) * (1 - smooth(0.82, 1, v));
}
// A closed horizontal collision envelope includes both thighs and their stockings.
// Support planes enclose the space between the legs, so a pleat cannot slip between them.
const skirtColumns = 18 * 32,
  skirtRows = 36,
  seamThickness = 0.006;
function waistFit(y) {
  return smooth(skirtSeamY - 0.267, skirtSeamY - 0.018, y);
}
const dressHull = (() => {
  const Y = 144,
    A = 128,
    minY = 2.39,
    maxY = 4.39,
    centerZ = dressCenterZ;
  const radii = new Float32Array((Y + 1) * (A + 1)),
    contact = new Float32Array(radii.length);
  const sine = Array.from({ length: A }, (_, a) => Math.sin((a / A) * TAU)),
    cosine = Array.from({ length: A }, (_, a) => Math.cos((a / A) * TAU));
  // At the lowered waist the band crosses the outer knit and the bindings.
  // Measure their actual triangle sections in the same polar grid as the body.
  const liners = new Float32Array(radii.length);
  for (const mesh of [modalBriefs, ...legs.map((l) => l.cloth)]) {
    const g = mesh.geometry,
      p = g.attributes.position,
      ix = g.index.array;
    for (let k = 0; k < ix.length; k += 3) {
      const ids = [ix[k], ix[k + 1], ix[k + 2]],
        heights = ids.map((i) => p.getY(i));
      const low = Math.max(3.45, Math.min(...heights)),
        high = Math.max(...heights);
      for (
        let j = Math.ceil(((low - minY) * Y) / (maxY - minY));
        j <= Math.min(Y, ((high - minY) * Y) / (maxY - minY));
        j++
      ) {
        const y = minY + ((maxY - minY) * j) / Y,
          section = [];
        for (let e = 0; e < 3; e++) {
          const f = (e + 1) % 3;
          if (heights[e] > y === heights[f] > y) continue;
          const t = (y - heights[e]) / (heights[f] - heights[e]),
            a = ids[e],
            b = ids[f];
          section.push([
            THREE.MathUtils.lerp(p.getX(a), p.getX(b), t),
            THREE.MathUtils.lerp(p.getZ(a), p.getZ(b), t) - centerZ,
          ]);
        }
        if (section.length !== 2) continue;
        const [[x, z], [qx, qz]] = section,
          dx = qx - x,
          dz = qz - z,
          cross = x * dz - z * dx;
        const angle = (Math.atan2(x, z) * A) / TAU,
          end = angle + (Math.atan2(-cross, x * qx + z * qz) * A) / TAU;
        for (let c = Math.ceil(Math.min(angle, end)); c <= Math.floor(Math.max(angle, end)); c++) {
          const a = (c + A) % A,
            det = sine[a] * dz - cosine[a] * dx;
          if (Math.abs(det) < 1e-9) continue;
          const id = j * (A + 1) + a;
          liners[id] = Math.max(liners[id], cross / det);
        }
      }
    }
  }
  for (let j = 0; j <= Y; j++) {
    const y = minY + ((maxY - minY) * j) / Y;
    const rings =
      y <= torsoHeight
        ? [-1, 1].map((side) =>
            sine.map((sn, i) => {
              const p = legSectionPoint(i / A, y, side, 0.006);
              return [p.x, p.z - centerZ];
            }),
          )
        : [
            sine.map((sn, i) => {
              const p = pelvicSurface(y, sn, cosine[i], torsoSection(y));
              return [p.x, p.z - centerZ];
            }),
          ];
    const points = rings.flat();
    const support = sine.map((nx, k) =>
      points.reduce((m, p) => Math.max(m, nx * p[0] + cosine[k] * p[1]), 0),
    );
    for (let a = 0; a < A; a++) {
      const sx = sine[a],
        sz = cosine[a];
      let hull = Infinity,
        surface = 0;
      for (let k = 0; k < A; k++) {
        const dot = sx * sine[k] + sz * cosine[k];
        if (dot > 0.05) hull = Math.min(hull, support[k] / dot);
      }
      for (const ring of rings)
        for (let k = 0; k < ring.length; k++) {
          const p = ring[k],
            q = ring[(k + 1) % ring.length],
            dx = q[0] - p[0],
            dz = q[1] - p[1];
          const det = sx * dz - sz * dx;
          if (Math.abs(det) < 1e-8) continue;
          const t = (p[0] * sz - p[1] * sx) / det;
          if (t >= 0 && t <= 1) surface = Math.max(surface, (p[0] * dz - p[1] * dx) / det);
        }
      // Broadcloth bridges the central hollow, but can still curve over each hip.
      const bridge = 0.046 * Math.max(-sz, 0) * smooth(3.01, 3.31, y) * (1 - smooth(3.77, 4.18, y));
      const padding = 0.012 - 0.011 * waistFit(y);
      const id = j * (A + 1) + a;
      radii[id] = Math.max(surface, hull - bridge, liners[id]) + padding;
    }
    radii[j * (A + 1) + A] = radii[j * (A + 1)];
  }
  // A hanging panel clears the widest support above it. Continue its drop
  // below that contact instead of tracing the crease under the buttock.
  const hanging = radii.slice(),
    dy = (maxY - minY) / Y;
  for (let j = Y - 1; j >= 0; j--)
    for (let a = 0; a <= A; a++) {
      const k = j * (A + 1) + a;
      const slope = 0.052 + 0.036 * Math.abs(sine[a % A]);
      hanging[k] = Math.max(radii[k], hanging[k + A + 1] + slope * dy);
    }
  function sample(x, y, z, pattern = false) {
    const fy = clamp(((y - minY) / (maxY - minY)) * Y, 0, Y - 0.00001);
    const az = Math.atan2(x, z - centerZ) / TAU,
      fa = (az - Math.floor(az)) * A;
    const j = Math.floor(fy),
      i = Math.floor(fa),
      o = j * (A + 1) + i,
      k = o + A + 1;
    const u = fa - i,
      v = fy - j;
    if (pattern) {
      const lo = hanging[o] * (1 - u) + hanging[o + 1] * u,
        hi = hanging[k] * (1 - u) + hanging[k + 1] * u;
      return lo + (hi - lo) * v;
    }
    const r00 = Math.max(radii[o], contact[o]),
      r10 = Math.max(radii[o + 1], contact[o + 1]);
    const r01 = Math.max(radii[k], contact[k]),
      r11 = Math.max(radii[k + 1], contact[k + 1]);
    return (r00 + (r10 - r00) * u) * (1 - v) + (r01 + (r11 - r01) * u) * v;
  }
  function deposit(x, y, z) {
    if (y < minY || y > maxY) return;
    const r = Math.hypot(x, z - centerZ),
      az = Math.atan2(x, z - centerZ) / TAU;
    const ix = Math.round((az - Math.floor(az)) * A),
      jy = Math.round(((y - minY) / (maxY - minY)) * Y);
    const norm = jy * (A + 1) + (ix % A);
    if (r < radii[norm] - 0.015) return;
    for (let j = Math.max(0, jy - 2); j <= Math.min(Y, jy + 2); j++)
      for (let i = -2; i <= 2; i++) {
        const a = (ix + i + A) % A,
          k = j * (A + 1) + a;
        const radius =
          r + 0.013 - 0.01 * Math.max(0, Math.abs(i) - 1) - 0.012 * Math.max(0, Math.abs(j - jy) - 1);
        contact[k] = Math.max(contact[k], radius);
        if (a === 0) contact[k + A] = contact[k];
      }
  }
  return { centerZ, sample, deposit, clear: () => contact.fill(0) };
})();
// Trace the cut on the body ellipse, with a dipped front and a higher side waist.
function waistbandTop(nx, nz) {
  const front = nz / Math.hypot(0.55 * nx, nz);
  return skirtFrontWaist + 0.066 * (1 - front * front) + 0.023 * (1 - front);
}
function waistSeamHeight(nx, nz) {
  return skirtSeamY + 0.86 * (waistbandTop(nx, nz) - skirtFrontWaist);
}
function waistbandEase(nx, nz) {
  const front = Math.max(0, nz);
  return 0.003 + 0.008 * front * front + 0.004 * nx * nx;
}
function waistRadius(y, nx, nz) {
  const { width, front, back } = torsoSection(y),
    depth = (front - back) / 2,
    offset = dressCenterZ - (front + back) / 2;
  const a = (nx / width) ** 2 + (nz / depth) ** 2,
    b = (nz * offset) / (depth * depth);
  return (-b + Math.sqrt(b * b + a * (1 - (offset / depth) ** 2))) / a;
}
function waistSupport(y, nx, nz) {
  const skin = waistRadius(y, nx, nz);
  const layers = dressHull.sample(nx, y, dressCenterZ + nz);
  return skin + Math.max(0, layers - skin) * (1 - smooth(tightsTop + 0.006, tightsTop + 0.065, y));
}
function fittedWaistRadius(y, nx, nz) {
  // The sewn twill spans the abrupt change in slope at the knit binding.
  // Fair both sides of the join over the same short length of the pattern.
  const r = waistSupport(y, nx, nz),
    span = 0.021;
  const chord = (waistSupport(y - span, nx, nz) + waistSupport(y + span, nx, nz)) * 0.5;
  return r + clamp((chord - r) * 0.82, -0.001, 0.0028);
}
function fittedPleat(u, v) {
  const sector = Math.min(17, Math.floor(u * 18)),
    f = u * 18 - sector,
    amount = pleating(v);
  const phase = f + amount * (sampleCurve(folds, foldSlopes, f, 1) - f);
  const base = ((sector + phase) / 18) * TAU,
    drop = 1 - v,
    layer = foldDepth(f);
  const a =
    base +
    0.13 +
    0.05 * v +
    0.03 * drop * Math.sin(3 * base + 0.62) +
    0.017 * drop * Math.cos(5 * base + v);
  const sx = Math.sin(a),
    cz = Math.cos(a);
  const arc = 0.047 * Math.sin(3 * a + 0.45) + 0.024 * Math.sin(5 * a - 1.1) + 0.013 * Math.cos(8 * a);
  const panelSag = -0.032 * Math.pow(Math.sin(Math.PI * clamp((f - 0.29) / 0.71, 0, 1)), 2);
  // Shape the cut over the hips, then let the lower panel flare away from them.
  const hipCurve = Math.sin(Math.PI * v);
  const width = 1.123 - 0.353 * v - 0.077 * v * v + 0.032 * hipCurve;
  const depth = 0.7 - 0.272 * v - 0.071 * v * v + 0.053 * hipCurve;
  const radius = Math.hypot(width * sx, depth * cz),
    nx = (width * sx) / radius,
    nz = (depth * cz) / radius;
  const seamY = waistSeamHeight(nx, nz);
  // Balance the free hem around the seat while keeping the centre-front length.
  // The fitted waist and radial collision support still follow the hips.
  const hemBalance = -0.054 + 0.015 * (1 - cz) + 0.008 * sx * sx;
  const y =
    2.978 +
    (seamY - 2.978) * v +
    Math.pow(drop, 1.35) * (0.56 * arc + 0.68 * panelSag + 0.012 * (1 - layer) + hemBalance);
  const support = dressHull.sample(nx, y, dressHull.centerZ + nz, true) + 0.023;
  const lip = 0.128 * amount * (0.94 + 0.06 * Math.sin(base * 3 + 0.4));
  const gutter = radius - 0.099 * amount;
  const valley = 0.5 * (gutter + support + Math.hypot(gutter - support, 0.035));
  // Compress the stacked layers near a support, retaining their radial order.
  const available = radius + 0.023 * amount - valley;
  const separation = clamp(available, 0.034 * amount, lip);
  let r = valley + separation * layer;
  const fitted = waistFit(y);
  if (fitted > 0) r += (fittedWaistRadius(y, nx, nz) + seamThickness - r) * fitted;
  return new THREE.Vector3(nx * r, y, dressHull.centerZ + nz * r);
}

export {
  dressHull,
  fittedPleat,
  fittedWaistRadius,
  foldDepth,
  folds,
  pleating,
  seamThickness,
  skirtColumns,
  skirtRows,
  waistFit,
  waistSupport,
  waistbandEase,
  waistbandTop,
};
