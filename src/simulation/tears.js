import * as THREE from 'three';
import { fabric } from '../materials/wardrobe.js';
import { TAU, clamp, smooth } from '../math.js';
import {
  courseHeight,
  courseOffset,
  legAzimuth,
  legPoint,
  sampleProfile,
  torsoHeight,
} from '../model/anatomy.js';
import { legs } from '../model/stockings.js';
import { body } from '../scene/renderer.js';
import { updateTearRelief } from './tear-relief.js';

let lastTear = null;

// A new tear can only remove yarn. Composite its coverage into the persistent mask
// after drawing the few fibres that survive this particular pull.
const tearStamp = document.createElement('canvas');
tearStamp.width = 1024;
tearStamp.height = 1536;
const stampPen = tearStamp.getContext('2d', { willReadFrequently: true });
// R is surviving yarn, G is the structural opening, and B identifies the gathered
// yarn at a ladder's sides. Undropped cross-threads remain between successive cells.
function drawLadders(pen, rx, ry, rand, verticalPull) {
  const count = clamp(Math.round(rx * 0.36), 12, 22),
    span = rx * (0.76 + 0.12 * rand(40)),
    lean = (rand(61) - 0.5) * 0.19;
  const tensionSide = (rand(43) - 0.5) * 0.86,
    lowerLong = verticalPull < 0.23;
  for (const sign of [-1, 1]) {
    const long = sign > 0 === lowerLong,
      offset = sign > 0 ? tensionSide : -tensionSide;
    const course = clamp(ry * 0.12, 3.2, 6.2);
    function track(x, y) {
      const t = Math.min(1, Math.abs(y) / (ry * 6));
      return x * (1 - 0.24 * t) + rx * (((lean * y) / ry) * 0.36 + 0.034 * Math.sin((y / ry) * 2.4) * t);
    }
    for (let lane = 0; lane < count; lane++) {
      const left = span * (((lane + 0.2 * Math.sin(2.43 * lane)) * 2) / count - 1);
      const right = span * (((lane + 1 + 0.2 * Math.sin(2.43 * (lane + 1))) * 2) / count - 1);
      const mid = (left + right) / 2,
        u = mid / span;
      const envelope = Math.exp(-((u - offset) ** 2) / 0.51);
      const root = ry * 0.78 * Math.sqrt(Math.max(0.04, 1 - (mid / rx) ** 2));
      const length =
        ry *
        (0.68 + (long ? 4.75 : 2.85) * envelope) *
        (0.73 + 0.23 * rand(lane + sign * 20) + 0.26 * Math.sin(lane * 1.43 + offset) ** 2);
      const skew = (rand(92 + lane) - 0.5) * 3;
      for (let j = 0, d = 0; d < length; j++) {
        const t = d / length,
          step = course * (0.75 + 0.65 * rand(150 + j + lane * 35));
        const y = sign * (root + d),
          end = sign * (root + Math.min(length, d + step));
        const bar = (j % 5 === 1 ? 0.96 : 0.18) + 0.35 * rand(309 + j + lane);
        const inset = (right - left) * (0.085 + 0.11 * rand(lane + 200) + 0.26 * smooth(0.54, 1, t));
        const x0 = left + inset,
          x1 = right - inset;
        const tone = Math.round(
          26 + 75 * rand(241 + lane) + (143 + 12 * Math.sin(lane * 1.43)) * smooth(0.39, 1, t),
        );
        pen.fillStyle = 'rgb(' + tone + ',255,255)';
        pen.beginPath();
        pen.moveTo(track(x0, y), y);
        pen.lineTo(track(x1, y), y + skew);
        pen.lineTo(track(x1, end), end + skew);
        pen.lineTo(track(x0, end), end);
        pen.closePath();
        pen.fill();
        // Highlight a surviving lengthwise thread on the thin side. Its brightness
        // is shaded on the 3D surface by the same moving lamp as the intact nylon.
        pen.strokeStyle = 'rgb(239,255,' + Math.round(77 + 174 * t) + ')';
        pen.lineWidth = 0.62;
        pen.beginPath();
        pen.moveTo(track(left, y), y);
        pen.lineTo(track(left, end), end);
        pen.stroke();
        d += step + bar;
      }
    }
    // A few unbroken courses bridge several missing loops and sag between the rails.
    pen.save();
    pen.globalCompositeOperation = 'source-over';
    for (let k = 0; k < (long ? 11 : 6); k++) {
      const dist = sign * ry * (1.04 + k * 0.15 + 0.09 * rand(604 + k));
      const mid = span * (offset + 0.42 * (rand(630 + k) - 0.5)),
        half = span * (0.12 + 0.21 * rand(652 + k));
      const left = track(mid - half, dist),
        right = track(mid + half, dist);
      pen.strokeStyle = 'rgba(183,255,84,.67)';
      pen.lineWidth = 0.75 + 0.65 * rand(672 + k);
      pen.beginPath();
      pen.moveTo(left, dist);
      pen.quadraticCurveTo((left + right) / 2, dist + 2.4, right, dist - 0.9);
      pen.stroke();
    }
    pen.restore();
  }
}
// Stamp one physical opening into every UV island it touches. Projection
// onto the resting knit prevents a tear from ending at the texture seam.
function projectRiseTear(patch, stamp, scaleX, scaleY) {
  const { leg, triangle, bary } = patch;
  const corners = triangle.map((i) => new THREE.Vector3().fromArray(leg.rest, 3 * i));
  const origin = new THREE.Vector3();
  corners.forEach((p, k) => origin.addScaledVector(p, bary.getComponent(k)));
  const normal = THREE.Triangle.getNormal(...corners, new THREE.Vector3());
  const across = new THREE.Vector3(0, 1, 0).cross(normal);
  if (across.lengthSq() < 0.012) across.set(1, 0, 0).addScaledVector(normal, -normal.x);
  across.normalize();
  const along = normal.clone().cross(across).normalize();
  const ids = new Set(patch.nodes.map((n) => n.id));
  const w = stamp.width,
    h = stamp.height;
  const hw = Math.min(w / 2, Math.ceil(0.18 * scaleX)),
    hh = Math.min(h / 2, Math.ceil(0.84 * scaleY));
  const ink = stamp.getContext('2d').getImageData(w / 2 - hw, h / 2 - hh, 2 * hw, 2 * hh);
  for (const owner of patch.meshLegs) {
    const g = owner.cloth.geometry,
      indices = g.index.array,
      uv = g.attributes.uv,
      vertices = new Map();
    const pixels = owner.pen.getImageData(0, 0, w, h);
    function vertex(i) {
      let v = vertices.get(i);
      if (!v) {
        const p = new THREE.Vector3().fromArray(owner.rest, i * 3).sub(origin);
        v = {
          u: uv.getX(i) * w,
          v: (1 - uv.getY(i)) * h,
          x: hw + p.dot(across) * scaleX,
          y: hh - p.dot(along) * scaleY,
          depth: p.dot(normal),
        };
        vertices.set(i, v);
      }
      return v;
    }
    for (let f = 0; f < indices.length; f += 3) {
      const ia = indices[f],
        ib = indices[f + 1],
        ic = indices[f + 2];
      if (!ids.has(owner.riseIds[ia]) || !ids.has(owner.riseIds[ib]) || !ids.has(owner.riseIds[ic]))
        continue;
      const a = vertex(ia),
        b = vertex(ib),
        c = vertex(ic);
      if (
        Math.max(a.x, b.x, c.x) < 0 ||
        Math.min(a.x, b.x, c.x) >= ink.width ||
        Math.max(a.y, b.y, c.y) < 0 ||
        Math.min(a.y, b.y, c.y) >= ink.height
      )
        continue;
      if ((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y) >= 0) continue;
      const bu = b.u - a.u,
        bv = b.v - a.v,
        cu = c.u - a.u,
        cv = c.v - a.v,
        det = bu * cv - bv * cu;
      if (Math.abs(det) < 1e-7) continue;
      const left = Math.max(0, Math.floor(Math.min(a.u, b.u, c.u))),
        right = Math.min(w - 1, Math.ceil(Math.max(a.u, b.u, c.u)));
      const top = Math.max(0, Math.floor(Math.min(a.v, b.v, c.v))),
        bottom = Math.min(h - 1, Math.ceil(Math.max(a.v, b.v, c.v)));
      for (let y = top; y <= bottom; y++)
        for (let x = left; x <= right; x++) {
          const u = x + 0.5 - a.u,
            v = y + 0.5 - a.v,
            s = (u * cv - v * cu) / det,
            t = (bu * v - bv * u) / det;
          if (
            s < 0 ||
            t < 0 ||
            s + t > 1 ||
            Math.abs(a.depth + s * (b.depth - a.depth) + t * (c.depth - a.depth)) > 0.22
          )
            continue;
          const sx = Math.floor(a.x + s * (b.x - a.x) + t * (c.x - a.x)),
            sy = Math.floor(a.y + s * (b.y - a.y) + t * (c.y - a.y));
          if (sx < 0 || sy < 0 || sx >= ink.width || sy >= ink.height) continue;
          const from = (sy * ink.width + sx) * 4,
            to = (y * w + x) * 4;
          for (let k = 0; k < 3; k++)
            pixels.data[to + k] = Math.min(pixels.data[to + k], ink.data[from + k]);
        }
    }
    owner.pen.putImageData(pixels, 0, 0);
    owner.texture.needsUpdate = true;
  }
}
function tear(leg, uv, delta, patch) {
  lastTear = (patch?.rise ? legs : [leg]).map((owner) => ({
    owner,
    holes: owner.holes.slice(),
    pixels: owner.pen.getImageData(0, 0, owner.mask.width, owner.mask.height),
  }));
  const mask = tearStamp,
    pen = stampPen;
  pen.fillStyle = 'white';
  pen.fillRect(0, 0, mask.width, mask.height);
  const projected = !!patch?.rise;
  const cx = mask.width / 2,
    cy = projected ? mask.height / 2 : (1 - uv.y) * mask.height;
  const seed = uv.x * 198 + uv.y * 353 + leg.holes.length * 42;
  const rand = (n) => {
    const x = Math.sin(n * 78.23 + seed * 41.5) * 43758.5;
    return x - Math.floor(x);
  };
  const scaleX = mask.width / (TAU * sampleProfile(uv.y * torsoHeight, 1));
  const rx =
    (0.064 + 0.016 * (1 - Math.min(1, Math.abs(delta.y)))) *
    (0.79 + 0.35 * rand(390)) *
    clamp(1.08 - fabric.denier * 0.003, 0.8, 1.06) *
    scaleX;
  const ry =
    (((0.109 + Math.min(0.06, Math.abs(delta.y) * 0.12)) * (0.84 + 0.3 * rand(493))) / torsoHeight) *
    mask.height;
  const onCourse = (u) =>
    legPoint(
      u,
      courseHeight(uv.y * torsoHeight, courseOffset(legAzimuth(u, leg.side))) / torsoHeight,
      leg.side,
    );
  const courseAxis = onCourse(uv.x + 0.002)
    .sub(onCourse(uv.x - 0.002))
    .transformDirection(body.matrixWorld);
  pen.save();
  pen.translate(cx, cy);
  pen.rotate(clamp(-delta.dot(courseAxis) * 0.06, -0.075, 0.075));
  pen.globalCompositeOperation = 'darken';
  drawLadders(pen, rx, ry, rand, delta.y);
  pen.beginPath();
  for (let k = 0; k <= 110; k++) {
    const a = (k / 110) * TAU,
      ruffle =
        1 +
        0.072 * Math.sin(3 * a + seed) +
        0.036 * Math.cos(5 * a - seed * 0.2) +
        0.022 * Math.cos(9 * a + seed * 0.3) +
        0.014 * Math.sin(19 * a + seed);
    const x = (Math.cos(a) * ruffle + 0.12 * Math.sin(a) * Math.sin(seed)) * rx,
      y = Math.sin(a) * ry * ruffle + x * 0.065;
    if (k === 0) pen.moveTo(x, y);
    else pen.lineTo(x, y);
  }
  pen.closePath();
  pen.fillStyle = '#000';
  pen.fill();
  pen.globalCompositeOperation = 'source-over';
  const end = rand(42) > 0.5 ? 1 : -1;
  const bridges = 2 + Math.floor(rand(52) * 4);
  for (let k = 0; k < bridges; k++) {
    const frac = (k === bridges - 1 ? -end : end) * (0.45 + 0.48 * rand(k + 425));
    const w = rx * Math.sqrt(1 - frac * frac),
      y = ry * frac,
      slant = (rand(k + 73) - 0.5) * 6;
    pen.strokeStyle = 'rgba(177,0,63,.96)';
    pen.lineWidth = 1.15 + 1.05 * rand(k + 63);
    pen.beginPath();
    pen.moveTo(-1.02 * w, y);
    pen.bezierCurveTo(-0.43 * w, y + slant, 0.26 * w, y + 1.8 + slant, w * 1.02, y + slant * 0.72);
    pen.stroke();
  }
  pen.restore();
  if (projected) {
    projectRiseTear(patch, mask, scaleX, mask.height / torsoHeight);
    leg.holes.push(uv.clone());
    updateTearRelief(leg);
    return;
  }
  // Two failures on the same wale draw out the stitches between the openings.
  for (const old of leg.holes) {
    const du = uv.x - old.x - Math.round(uv.x - old.x),
      dv = uv.y - old.y;
    if (Math.abs(du) > 0.022 || Math.abs(dv) > 0.15 || Math.abs(dv) < 0.018) continue;
    const ox = cx - du * mask.width,
      oy = (1 - old.y) * mask.height;
    pen.save();
    pen.globalCompositeOperation = 'darken';
    for (let i = 0; i < 64; i++) {
      const side = ((i / 63) * 2 - 1) * rx * 0.8,
        center = 1 - Math.abs(i / 32 - 1);
      pen.lineWidth = 0.7 + rand(i + 53) * 1.6;
      const tone = Math.round(195 - center * 120 + rand(i + 82) * 37);
      pen.strokeStyle = 'rgb(' + tone + ',255,229)';
      pen.beginPath();
      pen.moveTo(ox + side, oy);
      pen.bezierCurveTo(
        ox + side * 0.77,
        oy + (cy - oy) * 0.35,
        cx + side * 0.7,
        oy + (cy - oy) * 0.65,
        cx + side,
        cy,
      );
      pen.stroke();
    }
    pen.restore();
  }
  // Stamp in periodic UV space, including holes and existing runs across the back seam.
  const dx = uv.x * mask.width - cx;
  leg.pen.save();
  leg.pen.globalCompositeOperation = 'darken';
  leg.pen.drawImage(mask, dx, 0);
  if (dx !== 0) leg.pen.drawImage(mask, dx - Math.sign(dx) * mask.width, 0);
  leg.pen.restore();
  leg.texture.needsUpdate = true;
  leg.holes.push(uv.clone());
  updateTearRelief(leg);
}

function restoreLastTear() {
  for (const { owner, holes, pixels } of lastTear) {
    owner.pen.putImageData(pixels, 0, 0);
    owner.holes = holes;
    owner.texture.needsUpdate = true;
    updateTearRelief(owner);
  }
  lastTear = null;
}

function clearTears() {
  lastTear = null;
  for (const l of legs) {
    l.pen.fillStyle = 'white';
    l.pen.fillRect(0, 0, l.mask.width, l.mask.height);
    l.texture.needsUpdate = true;
    l.holes = [];
    updateTearRelief(l);
  }
}

export { clearTears, lastTear, restoreLastTear, tear };
