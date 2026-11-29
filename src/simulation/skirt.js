import * as THREE from 'three';
import { TAU, clamp, smooth } from '../math.js';
import { closeNormalSeam } from '../model/geometry.js';
import {
  dressHull,
  fittedPleat,
  foldDepth,
  folds,
  pleating,
  seamThickness,
  skirtColumns,
  skirtRows,
  waistFit,
} from '../model/skirt-fit.js';
import { skirt, updateHemFacing } from '../model/skirt.js';
import { privacyPanel } from '../scene/privacy-mask.js';
import { updateEdgeShadow } from '../scene/hem-shadow.js';
import { body } from '../scene/renderer.js';

// One simulation column per pleat landmark, joined across the back seam.
const phases = folds.slice(0, -1).map((row) => row[0]),
  N = phases.length * 18,
  M = 18,
  count = N * (M + 1);
const rest = new Float32Array(count * 3),
  pos = new Float32Array(rest.length),
  prev = new Float32Array(rest.length);
const mobility = new Float32Array(count),
  hem = new Float32Array(count),
  clearance = new Float32Array(count);
const airSpeed = new Float32Array(N),
  flowDelay = new Float32Array(N),
  exposure = new Float32Array(N);
const leftNode = new Uint16Array(count),
  rightNode = new Uint16Array(count),
  upNode = new Uint16Array(count),
  downNode = new Uint16Array(count);
const node = (i, j) => j * N + ((i + N) % N);
for (let j = 0; j <= M; j++)
  for (let i = 0; i < N; i++) {
    const id = node(i, j),
      u = (Math.floor(i / phases.length) + phases[i % phases.length]) / 18,
      v = j / M;
    fittedPleat(u, v).toArray(rest, 3 * id);
    mobility[id] = clamp((0.97 - v) * 7, 0, 1);
    hem[id] = Math.pow(1 - v, 1.27);
    clearance[id] = 0.016 * foldDepth(phases[i % phases.length]) * pleating(v);
    leftNode[id] = 3 * node(i - 1, j);
    rightNode[id] = 3 * node(i + 1, j);
    upNode[id] = 3 * node(i, Math.min(M, j + 1));
    downNode[id] = 3 * node(i, Math.max(0, j - 1));
  }
// Unequal panel widths carry different cloth masses. The folded, stitched hem
// carries extra weight per unit area, which also reduces its response to air pressure.
const area = new Float32Array(count),
  airResponse = new Float32Array(count);
let totalArea = 0;
for (let a = 0; a < count; a++) {
  const l = leftNode[a],
    r = rightNode[a],
    u = upNode[a],
    d = downNode[a];
  const tx = rest[r] - rest[l],
    ty = rest[r + 1] - rest[l + 1],
    tz = rest[r + 2] - rest[l + 2];
  const sx = rest[u] - rest[d],
    sy = rest[u + 1] - rest[d + 1],
    sz = rest[u + 2] - rest[d + 2];
  area[a] = 0.25 * Math.hypot(ty * sz - tz * sy, tz * sx - tx * sz, tx * sy - ty * sx);
  totalArea += area[a];
}
const meanArea = totalArea / count;
for (let a = 0; a < count; a++) {
  const row = Math.floor(a / N);
  airResponse[a] = 1 / (1.22 + 0.93 * Math.exp(-row / 1.35));
  mobility[a] *= clamp(meanArea / Math.max(0.00001, area[a]), 0.55, 1.32) * airResponse[a];
}
pos.set(rest);
prev.set(rest);
const pairs = [],
  lengths = [],
  strengths = [];
function link(a, b, strength) {
  pairs.push(a, b);
  strengths.push(strength);
  const i = 3 * a,
    j = 3 * b;
  lengths.push(Math.hypot(rest[i] - rest[j], rest[i + 1] - rest[j + 1], rest[i + 2] - rest[j + 2]));
}
for (let j = 0; j <= M; j++)
  for (let i = 0; i < N; i++) {
    const a = node(i, j);
    link(a, node(i + 1, j), 0.86);
    link(a, node(i + 2, j), 0.21);
    // Pleat-memory ties across a whole fold are deliberately softer than the yarn.
    link(a, node(i + phases.length, j), 0.042);
    if (j < M) {
      link(a, node(i, j + 1), 0.95);
      link(a, node(i + 1, j + 1), 0.38);
      link(a, node(i - 1, j + 1), 0.38);
    }
    if (j < M - 1) link(a, node(i, j + 2), 0.35);
  }
const edges = new Uint16Array(pairs),
  restLength = new Float32Array(lengths),
  stiffness = new Float32Array(strengths);
const geom = skirt.geometry,
  attr = geom.attributes.position,
  renderRest = attr.array.slice(),
  uv = geom.attributes.uv;
const ids = new Uint16Array(attr.count * 4),
  weights = new Float32Array(ids.length),
  renderClearance = new Float32Array(attr.count);
for (let id = 0; id < attr.count; id++) {
  const across = uv.getX(id) * 18,
    sector = Math.min(17, Math.floor(across)),
    phase = across - sector;
  renderClearance[id] = 0.016 * foldDepth(phase) * pleating(uv.getY(id));
  let k = 0;
  while (k + 1 < phases.length && phases[k + 1] < phase) k++;
  const fx = (phase - phases[k]) / ((phases[k + 1] ?? 1) - phases[k]);
  const fy = uv.getY(id) * M,
    j = Math.min(M - 1, Math.floor(fy)),
    t = fy - j,
    col = sector * phases.length + k;
  ids.set([node(col, j), node(col + 1, j), node(col, j + 1), node(col + 1, j + 1)], id * 4);
  weights.set([(1 - fx) * (1 - t), fx * (1 - t), (1 - fx) * t, fx * t], id * 4);
}
attr.setUsage(THREE.DynamicDrawUsage);
let pinch = null,
  awake = 3.1,
  dirty = true,
  calmPose = null;
const gustPeriod = 2;
let windX = 0.91,
  windZ = 0.414,
  lastGust = -1;
// Compact gust envelope. Its front reaches successive pleats at different times;
// outside this interval the only external force on free cloth is gravity.
function updateAir(time, strength) {
  const phase = time % gustPeriod;
  if (!strength || phase > 1.24) return false;
  const cycle = Math.floor(time / gustPeriod);
  if (cycle !== lastGust) {
    lastGust = cycle;
    const heading = 0.43 + 0.49 * Math.sin(cycle * 2.39) + 0.14 * Math.sin(cycle * 0.81);
    windX = Math.cos(heading);
    windZ = Math.sin(heading);
    for (let i = 0; i < N; i++) {
      const x = rest[i * 3],
        z = rest[i * 3 + 2] - dressHull.centerZ,
        along = windX * x + windZ * z;
      flowDelay[i] = 0.09 * (along + 1.25);
      exposure[i] = 0.81 - (0.19 * along) / Math.hypot(x, z);
    }
  }
  let peak = 0;
  for (let i = 0; i < N; i++) {
    const t = phase - flowDelay[i];
    const envelope = smooth(0, 0.2, t) * (1 - smooth(0.51, 0.94, t));
    const variation =
      1 +
      0.115 * Math.sin(4.9 * t + 0.65 * Math.cos((i / N) * TAU)) +
      0.055 * Math.sin(8.3 * t + (i / N) * TAU * 2);
    airSpeed[i] = (4.58 + 0.12 * Math.sin(cycle * 1.37)) * strength * envelope * variation * exposure[i];
    peak = Math.max(peak, airSpeed[i]);
  }
  return peak > 0.00001;
}
function begin(hit) {
  const point = body.worldToLocal(hit.point.clone());
  const anchor = new THREE.Vector3(),
    pins = [];
  const tri = [hit.face.a, hit.face.b, hit.face.c];
  const corners = tri.map((id) => new THREE.Vector3().fromBufferAttribute(attr, id));
  const bary = new THREE.Vector3();
  THREE.Triangle.getBarycoord(point, ...corners, bary);
  const attachment = new Map();
  tri.forEach((id, k) => {
    for (let q = 0; q < 4; q++) {
      const n = ids[4 * id + q],
        w = bary.getComponent(k) * weights[4 * id + q];
      attachment.set(n, (attachment.get(n) || 0) + w);
    }
  });
  for (const [a, w] of attachment) anchor.addScaledVector(new THREE.Vector3().fromArray(pos, 3 * a), w);
  let nearest = 0,
    best = Infinity;
  for (let a = 0; a < count; a++) {
    const k = a * 3,
      dx = pos[k] - anchor.x,
      dy = pos[k + 1] - anchor.y,
      dz = pos[k + 2] - anchor.z;
    const dist = dx * dx + dy * dy + dz * dz;
    if (dist < best) {
      best = dist;
      nearest = a;
    }
    if (dist < 0.11 * 0.11 && mobility[a] > 0)
      pins.push({ a, x: pos[k], y: pos[k + 1], z: pos[k + 2], w: 0.62 * Math.exp(-dist / 0.0048) });
  }
  if (!pins.length) {
    const a = nearest,
      k = a * 3;
    pins.push({ a, x: pos[k], y: pos[k + 1], z: pos[k + 2], w: 0.7 });
  }
  pinch = { tri, bary, point, pins, delta: new THREE.Vector3(), world: hit.point.clone() };
  awake = 2.5;
  return pinch;
}
function pinPosition(out) {
  out.set(0, 0, 0);
  for (let k = 0; k < 3; k++) {
    const i = pinch.tri[k],
      w = pinch.bary.getComponent(k);
    out.x += attr.getX(i) * w;
    out.y += attr.getY(i) * w;
    out.z += attr.getZ(i) * w;
  }
  return body.localToWorld(out);
}
function collide(buf, i, pad) {
  const x = buf[i],
    z = buf[i + 2] - dressHull.centerZ,
    r = Math.sqrt(x * x + z * z);
  const y = buf[i + 1],
    padding = pad + (seamThickness - pad) * waistFit(y);
  const radius = dressHull.sample(x, y, buf[i + 2]) + padding;
  if (r < radius && r > 1e-6) {
    const s = radius / r;
    buf[i] = x * s;
    buf[i + 2] = dressHull.centerZ + z * s;
  }
}
function step(dt, stocking, windTime, windStrength) {
  const windy = updateAir(windTime, windStrength),
    forced = windy || pinch || stocking;
  if (pinch || stocking) awake = 3.1;
  else if (windy) awake = Math.max(awake, 0.8);
  if (awake <= 0) return;
  awake -= dt;
  dirty = true;
  const damping = Math.exp(-dt * (pinch ? 4.3 : 3.85));
  for (let a = 0; a < count; a++) {
    if (!mobility[a]) continue;
    const i = a * 3,
      h = hem[a],
      memory = 3.8 + 12.2 * (1 - h) * (1 - h);
    let fx = 0,
      fy = -7.15,
      fz = 0;
    const speed = windy ? airSpeed[a % N] : 0;
    if (speed > 0.005) {
      const l = leftNode[a],
        r = rightNode[a],
        u = upNode[a],
        d = downNode[a];
      const tx = pos[r] - pos[l],
        ty = pos[r + 1] - pos[l + 1],
        tz = pos[r + 2] - pos[l + 2];
      const sx = pos[u] - pos[d],
        sy = pos[u + 1] - pos[d + 1],
        sz = pos[u + 2] - pos[d + 2];
      let nx = ty * sz - tz * sy,
        ny = tz * sx - tx * sz,
        nz = tx * sy - ty * sx;
      const inv = 1 / Math.max(0.00001, Math.hypot(nx, ny, nz));
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const ax = windX * speed - (pos[i] - prev[i]) / dt;
      const ay = (0.2 + 0.56 * h) * speed - (pos[i + 1] - prev[i + 1]) / dt;
      const az = windZ * speed - (pos[i + 2] - prev[i + 2]) / dt;
      const normalSpeed = ax * nx + ay * ny + az * nz;
      const pressure = clamp(1.85 * normalSpeed * Math.abs(normalSpeed), -60, 60);
      const drag = 0.49 * speed;
      const inverseDensity = airResponse[a];
      // Air entering the open hem exerts lift most strongly on the free lower panels.
      const lift = 0.73 * h * h * speed * speed;
      const rx = pos[i],
        rz = pos[i + 2] - dressHull.centerZ;
      const outward = (0.5 * lift) / Math.max(0.01, Math.hypot(rx, rz));
      fx = inverseDensity * (pressure * nx + drag * ax + outward * rx);
      fy += inverseDensity * (pressure * ny + drag * ay + lift);
      fz = inverseDensity * (pressure * nz + drag * az + outward * rz);
    }
    if (stocking?.held) {
      const d = stocking.target,
        o = stocking.origin,
        dx = rest[i] - o.x,
        dz = rest[i + 2] - o.z;
      const reach = smooth(2.08, Math.max(2.45, rest[i + 1] - 0.12), o.y);
      const influence = reach * h * Math.exp(-(dx * dx + dz * dz) / 0.52);
      fx += 40 * influence * d.x;
      fz += 40 * influence * d.z;
      fy += influence * (24 * d.y + 9 * Math.hypot(d.x, d.z));
    }
    for (let k = 0; k < 3; k++) {
      const index = i + k,
        current = pos[index],
        velocity = (current - prev[index]) * damping;
      const crease = calmPose ? (calmPose[index] - current) * (4.5 + 2.5 * (1 - h)) : 0;
      const accel = (rest[index] - current) * memory + crease + (k === 0 ? fx : k === 1 ? fy : fz);
      pos[index] = current + velocity + accel * dt * dt;
      prev[index] = current;
    }
  }
  // Position-based length, shear and bend solves. Reverse traversal to avoid a seam bias.
  for (let iteration = 0; iteration < 3; iteration++) {
    const reverse = iteration % 2 === 1;
    for (let q = 0; q < restLength.length; q++) {
      const e = reverse ? restLength.length - 1 - q : q,
        a = edges[2 * e],
        b = edges[2 * e + 1],
        w = mobility[a] + mobility[b];
      if (w === 0) continue;
      const i = 3 * a,
        k = 3 * b,
        dx = pos[k] - pos[i],
        dy = pos[k + 1] - pos[i + 1],
        dz = pos[k + 2] - pos[i + 2];
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len < 1e-6) continue;
      const corr = (((len - restLength[e]) / len) * stiffness[e]) / w,
        wa = corr * mobility[a],
        wb = corr * mobility[b];
      pos[i] += wa * dx;
      pos[i + 1] += wa * dy;
      pos[i + 2] += wa * dz;
      pos[k] -= wb * dx;
      pos[k + 1] -= wb * dy;
      pos[k + 2] -= wb * dz;
    }
    if (pinch) {
      const d = pinch.delta;
      for (const p of pinch.pins) {
        const i = 3 * p.a,
          w = p.w * mobility[p.a];
        pos[i] += (p.x + d.x - pos[i]) * w;
        pos[i + 1] += (p.y + d.y - pos[i + 1]) * w;
        pos[i + 2] += (p.z + d.z - pos[i + 2]) * w;
      }
    }
    for (let a = 0; a < count; a++) if (mobility[a]) collide(pos, a * 3, 0.021 + clearance[a]);
  }
  // In the quiet tail, the pressed pleats recover their gravity-loaded equilibrium.
  // Blend the previous positions as well, preserving the remaining swing velocity.
  if (calmPose && !forced && awake < 0.24) {
    const remaining = smooth(0, 0.24, awake),
      previous = smooth(0, 0.24, awake + dt);
    const mix = 1 - remaining / Math.max(1e-9, previous);
    for (let i = 0; i < pos.length; i++) {
      pos[i] += (calmPose[i] - pos[i]) * mix;
      prev[i] += (calmPose[i] - prev[i]) * mix;
    }
  }
}
// Keep successive pleat faces in circumferential order. A common height-dependent
// twist carries the hem motion up the panel without flipping its folded edges.
const hemSegments = skirtColumns,
  rowWidth = hemSegments + 1;
const hemAngles = new Float64Array(rowWidth),
  waistAngles = new Float64Array(rowWidth);
const azimuth = (x, z) => Math.atan2(x, z - dressHull.centerZ);
function unwrap(value, near) {
  return value + TAU * Math.round((near - value) / TAU);
}
for (let col = 0; col <= hemSegments; col++) {
  const k = (attr.count - rowWidth + col) * 3;
  waistAngles[col] = unwrap(azimuth(renderRest[k], renderRest[k + 2]), (col / hemSegments) * TAU);
}
function separatePanels(arr) {
  for (let col = 0; col < hemSegments; col++) {
    const k = 3 * col;
    hemAngles[col] = unwrap(azimuth(arr[k], arr[k + 2]), waistAngles[col]);
  }
  // Pairwise contacts wrap across the back seam just like the yarn constraints.
  for (let pass = 0; pass < 6; pass++)
    for (let col = 0; col < hemSegments; col++) {
      const next = (col + 1) % hemSegments,
        turn = next === 0 ? TAU : 0;
      const space = 0.24 * (waistAngles[col + 1] - waistAngles[col]);
      const overlap = space - (hemAngles[next] + turn - hemAngles[col]);
      if (overlap > 0) {
        hemAngles[col] -= overlap * 0.5;
        hemAngles[next] += overlap * 0.5;
      }
    }
  const end = hemAngles[0] + TAU;
  for (let col = 1; col < hemSegments; col++)
    hemAngles[col] = clamp(
      hemAngles[col],
      hemAngles[col - 1] + 0.0007,
      end - (hemSegments - col) * 0.0007,
    );
  hemAngles[hemSegments] = end;
  for (let col = 0; col <= hemSegments; col++) {
    const seam = 3 * (attr.count - rowWidth + col);
    arr[seam] = renderRest[seam];
    arr[seam + 1] = renderRest[seam + 1];
    arr[seam + 2] = renderRest[seam + 2];
    const seamY = arr[seam + 1];
    let ceiling = seamY - 0.003;
    for (let k = seam - rowWidth * 3; k >= 0; k -= rowWidth * 3) {
      const y = Math.min(arr[k + 1], ceiling),
        w = smooth(2.96, seamY, y);
      const angle = hemAngles[col] + (waistAngles[col] - hemAngles[col]) * w;
      const radius = Math.hypot(arr[k], arr[k + 2] - dressHull.centerZ);
      arr[k] = Math.sin(angle) * radius;
      arr[k + 1] = y;
      arr[k + 2] = dressHull.centerZ + Math.cos(angle) * radius;
      collide(arr, k, 0.016 + renderClearance[k / 3]);
      ceiling = y - 0.003;
    }
  }
}
// Compare the rendered hem with its settled shape, including pinned and rebounding poses.
let settledHem;
function updatePrivacyPanel() {
  if (!settledHem) {
    settledHem = Float32Array.from({ length: hemSegments }, (_, i) => attr.getY(i));
  }
  // A deliberate pull needs coverage early. Routine wind moves individual pleats
  // much farther than that, so only an unusually high unassisted lift opens the panel.
  const pulled = pinch && pinch.delta.lengthSq() > 0.04 ** 2;
  const openAt = pulled ? 0.10 : 0.54;
  const threshold = privacyPanel.visible ? 0.07 : openAt;
  privacyPanel.visible = settledHem.some((y, i) => attr.getY(i) - y > threshold);
}
function flush() {
  if (!dirty) return;
  dirty = false;
  const arr = attr.array;
  for (let a = 0; a < attr.count; a++) {
    const i = 3 * a;
    let x = renderRest[i],
      y = renderRest[i + 1],
      z = renderRest[i + 2];
    for (let q = 0; q < 4; q++) {
      const j = ids[4 * a + q] * 3,
        w = weights[4 * a + q];
      x += (pos[j] - rest[j]) * w;
      y += (pos[j + 1] - rest[j + 1]) * w;
      z += (pos[j + 2] - rest[j + 2]) * w;
    }
    arr[i] = x;
    arr[i + 1] = y;
    arr[i + 2] = z;
  }
  separatePanels(arr);
  updatePrivacyPanel();
  attr.needsUpdate = true;
  geom.computeVertexNormals();
  closeNormalSeam(geom, skirtColumns, skirtRows);
  geom.computeBoundingSphere();
  updateHemFacing(attr);
  updateEdgeShadow(attr, skirtColumns);
}
// Pre-drape under gravity once. The first displayed frame and subsequent calm
// periods share that weighted shape, including the hem's sag between supports.
for (let i = 0; i < 208; i++) step(1 / 90, null, 0, 0);
calmPose = pos.slice();
awake = 0;
dirty = true;
function reset() {
  pinch = null;
  pos.set(calmPose);
  prev.set(calmPose);
  awake = 0;
  dirty = true;
}
flush();
const drape = {
  begin,
  step,
  flush,
  reset,
  pinPosition,
  get pinch() {
    return pinch;
  },
  get active() {
    return awake > 0;
  },
  release() {
    if (pinch) awake = 3.1;
    pinch = null;
  },
};

export { drape };
