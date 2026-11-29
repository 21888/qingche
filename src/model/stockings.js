import * as THREE from 'three';
import { clothVertex, skinShader, stockingShader, surfaceMaterial } from '../materials/shaders.js';
import { photo, skinUniforms } from '../materials/skin.js';
import { fabric, silkLightPhase, wardrobe } from '../materials/wardrobe.js';
import { TAU, clamp, gauss, smooth } from '../math.js';
import {
  briefWaist,
  courseHeight,
  courseOffset,
  cutHeight,
  inguinalRecess,
  legAzimuth,
  legColumns,
  legPoint,
  legRows,
  pelvicSurface,
  saddleAngle,
  saddleEndRow,
  saddleNormal,
  saddleRail,
  saddleSection,
  saddleStartRow,
  skirtFrontWaist,
  torsoHeight,
  torsoSection,
  weldedHeight,
} from './anatomy.js';
import { closeNormalSeam, grid } from './geometry.js';
import { edgeTexture } from '../scene/hem-shadow.js';
import { body, renderer } from '../scene/renderer.js';

const tightsTop = skirtFrontWaist - 0.023;
function riseHeight(h) {
  return h + (tightsTop - torsoHeight) * smooth(3.49, torsoHeight, h);
}
function tightsForm(theta, side, y) {
  if (y <= torsoHeight) return saddleRail(theta, side, y);
  const phi = (clamp(theta, -saddleAngle, saddleAngle) * 2) / 3;
  return pelvicSurface(y, side * Math.cos(phi), Math.sin(phi), torsoSection(y));
}
function tightsSupport(theta, side, y) {
  const p = tightsForm(theta, side, y);
  const across = tightsForm(theta + 0.002, side, y).sub(tightsForm(theta - 0.002, side, y));
  const up = tightsForm(theta, side, y + 0.001).sub(tightsForm(theta, side, y - 0.001));
  const normal = across.cross(up).multiplyScalar(-side).normalize();
  // At the bifurcation the compressed legs turn away from one another,
  // whereas the elastic outer knit has a shared, rounded anterior/rear face.
  const medial = -Math.cos(theta),
    ax = Math.abs(p.x);
  const seam = smooth(0.48, Math.SQRT1_2, medial) * smooth(cutHeight(theta) - 0.1, cutHeight(theta), y);
  if (seam > 0 && y < weldedHeight + 0.05) {
    const [ny, nz] = saddleNormal(theta, y);
    normal.lerp(new THREE.Vector3(0, ny, nz), seam * 0.87).normalize();
  }
  normal.x *= smooth(0.0001, 0.073, ax);
  normal.normalize();
  const anterior = smooth(0.06, 0.29, p.z) * (1 - smooth(0.46, 0.68, ax)) * smooth(2.97, 3.17, p.y);
  // A stretched sheet bridges the diagonal hip crease on both sides of
  // the binding. Offsetting along the steep skin normal here folds the
  // sheet back towards itself when seen from the opposite three-quarter view.
  normal.lerp(new THREE.Vector3(0, 0, 1), 0.82 * anterior).normalize();
  const overBrief =
    smooth(-0.16, 0.012, y - cutHeight(theta)) * (1 - smooth(-0.02, 0.075, y - briefWaist(theta)));
  p.addScaledVector(normal, 0.004 + 0.019 * overBrief);
  // Allow the fine knit to span embroidery and the shallow depressions
  // beneath it without embossing every edge of the opaque inner garment.
  p.z +=
    anterior * inguinalRecess(p.x, p.y) -
    overBrief * 0.039 * gauss(p.x, 0, 0.13) * gauss(p.y, 3.48, 0.3) * smooth(0.17, 0.43, -p.z);
  return p;
}
// Knit a structured strip across each half of the rise. Every transverse
// course has a single station on the front-to-back arc; even where the
// arch narrows to zero, adjacent triangles cannot fold back over that arc.
function tightsGeometry(U, V, side) {
  const stride = U + 1;
  const g = grid(
    U,
    V,
    (u, v) => {
      const theta = legAzimuth(u, side),
        y = riseHeight(courseHeight(v * torsoHeight, courseOffset(theta)));
      if (y < 2.94) return legPoint(u, y / torsoHeight, side, 0.004);
      if (Math.abs(theta) > saddleAngle + 0.00001 && v * V > saddleStartRow + 0.001)
        return new THREE.Vector3();
      return tightsSupport(theta, side, y);
    },
    side,
  );
  const { position, uv } = g.attributes,
    indices = Array.from(g.index.array),
    stations = [];
  function station(theta, row) {
    const u = 0.5 + Math.atan2(side * Math.cos(theta), Math.sin(theta)) / TAU,
      col = Math.round(U * u);
    const h = courseHeight((row * torsoHeight) / V, courseOffset(legAzimuth(col / U, side)));
    stations.push({
      edge: row * stride + col,
      u: col / U,
      v: row / V,
      section: saddleSection(theta, riseHeight(h)),
    });
  }
  for (let j = saddleEndRow; j > saddleStartRow; j--) station(saddleAngle, j);
  for (let i = 0; i <= U / 4; i++)
    station(saddleAngle + ((TAU - 2 * saddleAngle) * i) / (U / 4), saddleStartRow);
  for (let j = saddleStartRow + 1; j <= saddleEndRow; j++) station(-saddleAngle, j);
  const bands = 8,
    spareColumns = U / 4 - 1,
    frontCol = Math.round(stations[0].u * U);
  let previous = stations.map((s) => s.edge),
    slot = 0;
  for (let k = 1; k <= bands; k++) {
    const f = k / bands,
      row = [];
    for (let j = 0; j < stations.length; j++) {
      const s = stations[j],
        col = frontCol - side * (1 + (slot % spareColumns));
      const id = (saddleStartRow + 1 + Math.floor(slot / spareColumns)) * stride + col;
      slot++;
      const p = new THREE.Vector3().fromBufferAttribute(position, s.edge);
      const bend = 0.2 * s.section.bow * f * (2 - f);
      p.x *= 1 - f;
      p.y += s.section.ny * bend;
      p.z += s.section.nz * bend;
      position.setXYZ(id, p.x, p.y, p.z);
      const seamU = THREE.MathUtils.lerp(stations[0].u, stations.at(-1).u, j / (stations.length - 1));
      uv.setXY(id, THREE.MathUtils.lerp(s.u, seamU, f), THREE.MathUtils.lerp(s.v, 1, f));
      row.push(id);
      if (j) {
        const a = previous[j - 1],
          b = previous[j],
          c = row[j - 1],
          d = id;
        if (side > 0) indices.push(a, c, b, b, c, d);
        else indices.push(a, b, c, b, d, c);
      }
    }
    previous = row;
  }
  g.setIndex(indices);
  g.computeVertexNormals();
  closeNormalSeam(g, U, V);
  g.computeBoundingSphere();
  return g;
}
function createLeg(side) {
  const U = legColumns,
    V = legRows;
  const offsets = Array.from({ length: U + 1 }, (_, i) => courseOffset(legAzimuth(i / U, side)));
  const at = (u, v) => courseHeight(v * torsoHeight, offsets[Math.round(u * U)]);
  const skin = new THREE.Mesh(
    grid(U, V, (u, v) => legPoint(u, at(u, v) / torsoHeight, side), side),
    surfaceMaterial(skinShader, {
      ...skinUniforms(3, side < 0 ? 0.23 : 0.78, side < 0 ? 0.64 : 0.17),
      edgeTexture: { value: edgeTexture },
      photo: { value: photo },
      side: { value: side < 0 ? 1 : -1 },
    }),
  );
  body.add(skin);
  const mask = document.createElement('canvas');
  mask.width = 1024;
  mask.height = 1536;
  const pen = mask.getContext('2d', { willReadFrequently: true });
  pen.fillStyle = 'white';
  pen.fillRect(0, 0, mask.width, mask.height);
  const texture = new THREE.CanvasTexture(mask);
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
  const uniforms = {
    edgeTexture: { value: edgeTexture },
    integrity: { value: texture },
    ivory: { value: 0 },
    yarnDye: { value: new THREE.Vector3() },
    yarnSheen: { value: 0 },
    silkPhase: silkLightPhase,
    patterned: { value: 0 },
    yarnTile: { value: wardrobe.stockings[2].map },
    yarnRepeat: { value: new THREE.Vector2(1, 1) },
    denier: { value: fabric.denier },
  };
  const mat = surfaceMaterial(stockingShader, uniforms, {
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: false,
  });
  const geometry = tightsGeometry(U, V, side);
  const restWale = new Float32Array(geometry.attributes.position.count * 3);
  const verts = geometry.attributes.position,
    lo = new THREE.Vector3(),
    hi = new THREE.Vector3();
  for (let j = 0; j <= V; j++)
    for (let i = 0; i <= U; i++) {
      lo.fromBufferAttribute(verts, Math.max(0, j - 1) * (U + 1) + i);
      hi.fromBufferAttribute(verts, Math.min(V, j + 1) * (U + 1) + i);
      hi.sub(lo)
        .normalize()
        .toArray(restWale, 3 * (j * (U + 1) + i));
    }
  geometry.setAttribute('restWale', new THREE.BufferAttribute(restWale, 3));
  mat.vertexShader = clothVertex;
  geometry.setAttribute('stretch', new THREE.BufferAttribute(new Float32Array((U + 1) * (V + 1)), 1));
  const cloth = new THREE.Mesh(geometry, mat);
  cloth.frustumCulled = false;
  cloth.renderOrder = side < 0 ? 1 : 2;
  body.add(cloth);
  const leg = {
    U,
    V,
    cloth,
    skin,
    side,
    uniforms,
    mask,
    pen,
    texture,
    rest: geometry.attributes.position.array.slice(),
    baseSkin: skin.geometry.attributes.position.array.slice(),
    baseCloth: geometry.attributes.position.array.slice(),
    holes: [],
  };
  cloth.userData.leg = leg;
  return leg;
}
const legs = [createLeg(-1), createLeg(1)];
// The rise is sewn from two UV charts. Coincident corners represent a single
// physical stitch, including the ends of the strip under the pelvis.
const riseStitches = (() => {
  const byPosition = new Map(),
    stitches = [];
  for (const leg of legs) {
    const g = leg.cloth.geometry,
      p = g.attributes.position,
      faces = g.index.array;
    const lookup = new Int32Array(p.count).fill(-1);
    leg.riseIds = lookup;
    function stitch(i) {
      if (p.getY(i) < 2.0) return -1;
      if (lookup[i] >= 0) return lookup[i];
      const key = [p.getX(i), p.getY(i), p.getZ(i)].map((x) => Math.round(x * 1e5)).join(',');
      let id = byPosition.get(key);
      if (id === undefined) {
        id = stitches.length;
        byPosition.set(key, id);
        stitches.push({ copies: [], adjacent: new Set() });
      }
      stitches[id].copies.push({ leg, index: i });
      lookup[i] = id;
      return id;
    }
    for (let f = 0; f < faces.length; f += 3) {
      if (p.getY(faces[f]) < 1.95) continue;
      const a = stitch(faces[f]),
        b = stitch(faces[f + 1]),
        c = stitch(faces[f + 2]);
      for (const [i, j] of [
        [a, b],
        [b, c],
        [c, a],
      ])
        if (i >= 0 && j >= 0 && i !== j) {
          stitches[i].adjacent.add(j);
          stitches[j].adjacent.add(i);
        }
    }
  }
  return stitches;
})();
const joinedStitches = riseStitches.filter((s) => s.copies.length > 1);
for (const stitch of joinedStitches) stitch.faces = [];
for (const leg of legs) {
  const g = leg.cloth.geometry,
    indices = g.index.array;
  for (let f = 0; f < indices.length; f += 3) {
    for (let k = 0; k < 3; k++) {
      const stitch = riseStitches[leg.riseIds[indices[f + k]]];
      if (stitch?.faces) stitch.faces.push({ geometry: g, face: f });
    }
  }
}
function joinKnitNormals(stitches) {
  for (const { copies, faces } of stitches) {
    let x = 0,
      y = 0,
      z = 0;
    for (const { geometry, face } of faces) {
      const p = geometry.attributes.position.array,
        ix = geometry.index.array,
        a = 3 * ix[face],
        b = 3 * ix[face + 1],
        c = 3 * ix[face + 2];
      const ux = p[b] - p[a],
        uy = p[b + 1] - p[a + 1],
        uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a],
        vy = p[c + 1] - p[a + 1],
        vz = p[c + 2] - p[a + 2];
      x += uy * vz - uz * vy;
      y += uz * vx - ux * vz;
      z += ux * vy - uy * vx;
    }
    const inv = 1 / (Math.hypot(x, y, z) || 1);
    for (const { leg, index } of copies)
      leg.cloth.geometry.attributes.normal.setXYZ(index, x * inv, y * inv, z * inv);
  }
  for (const leg of legs) leg.cloth.geometry.attributes.normal.needsUpdate = true;
}
joinKnitNormals(joinedStitches);
// Keep the yarn direction tangent to the continuous rise, including where
// the original cylindrical UV rows no longer follow the same piece of cloth.
for (const leg of legs) {
  const { position, normal, restWale } = leg.cloth.geometry.attributes;
  const chart = new Float32Array(position.count * 3);
  const bind = new THREE.Vector3(),
    axis = new THREE.Vector3(),
    n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const blend = smooth(2.96, 3.15, position.getY(i));
    if (!blend) continue;
    // A common material chart follows the sagittal arc across the underside.
    // It is independent of the UV islands used to store holes in each leg.
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    chart[3 * i] = 0.5 + 0.43 * x;
    chart[3 * i + 1] = 0.84 + 0.13 * Math.atan2(z + 0.055, 3.65 - y);
    chart[3 * i + 2] = blend * (1 - smooth(0.13, 0.31, Math.abs(x)));
    n.fromBufferAttribute(normal, i);
    bind.fromBufferAttribute(restWale, i);
    axis.set(0, n.z, -n.y);
    if (axis.lengthSq() < 0.05) axis.set(0, 1, 0).addScaledVector(n, -n.y);
    axis.normalize();
    if (axis.dot(bind) < 0) axis.negate();
    bind.lerp(axis, blend).normalize();
    restWale.setXYZ(i, bind.x, bind.y, bind.z);
  }
  leg.cloth.geometry.setAttribute('riseWeave', new THREE.BufferAttribute(chart, 3));
}

export { joinKnitNormals, joinedStitches, legs, riseStitches, tightsTop };
