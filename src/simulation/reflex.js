import { TAU, clamp, smooth } from '../math.js';
import {
  legCenter,
  legSectionPoint,
  sampleProfile,
  stanceHeight,
  torsoHeight,
} from '../model/anatomy.js';
import { closeNormalSeam } from '../model/geometry.js';
import { joinKnitNormals, joinedStitches, legs } from '../model/stockings.js';

// Cache the anatomical radius, including the kneecap and tibial crest, at each polar angle.
for (const leg of legs)
  leg.colliders = Array.from({ length: 257 }, (_, i) => {
    const v = i / 256,
      c = legCenter(v * torsoHeight, leg.side),
      radius = [],
      angles = [];
    // Rows are indexed in rest-pose leg height. Measure the skin at the
    // corresponding physical height, including this leg's standing offset.
    const skinY = v * torsoHeight + stanceHeight(v * torsoHeight, leg.side);
    // The top of each thigh becomes a D-shaped half pelvis. Its UV seam can move
    // relative to the polar collision grid, so unwrap the measured sample angles.
    for (let k = 0; k <= 128; k++) {
      const p = legSectionPoint(k / 128, skinY, leg.side),
        dx = p.x - c.x,
        dz = p.z - c.z;
      let angle = Math.atan2(dx, dz) / TAU + 0.5;
      if (k) while (angle < angles[k - 1] - 1e-7) angle += 1;
      angles.push(angle);
      radius.push(Math.hypot(dx, dz));
    }
    const radial = new Float32Array(129),
      u = new Float32Array(129);
    for (let j = 0; j <= 128; j++) {
      let target = j / 128;
      target += Math.ceil(angles[0] - target - 1e-8);
      let k = 0;
      while (k < 127 && angles[k + 1] < target) k++;
      const t = clamp((target - angles[k]) / Math.max(1e-7, angles[k + 1] - angles[k]), 0, 1);
      radial[j] = radius[k] + (radius[k + 1] - radius[k]) * t;
      u[j] = (k + t) / 128;
    }
    return { cx: c.x, cz: c.z, radial, u, bound: Math.max(...radial) + 0.032, base: radial.slice() };
  });
// The ankle and pelvis stay planted. Opposing upper- and lower-leg weights carry
// the knee inward and slightly forward while the local leg cross-section keeps its volume.
function poseTravel(y, leg) {
  const w = Math.pow(smooth(0.38, 1.61, y), 1.18) * (1 - smooth(1.66, 3.0, y));
  const available = Math.max(0, Math.abs(legCenter(y, leg.side).x) - sampleProfile(y, 1) - 0.023);
  return [Math.min(w * 0.162, available) * -leg.side, w * 0.055];
}
for (const leg of legs) {
  leg.calmRest = leg.rest.slice();
  leg.calmSkin = leg.baseSkin.slice();
  leg.poseRows = Array.from({ length: leg.V + 1 }, (_, j) => poseTravel((j * torsoHeight) / leg.V, leg));
  leg.poseAmount = 0;
  for (let j = 0; j < leg.colliders.length; j++) {
    const row = leg.colliders[j];
    row.bindX = row.cx;
    row.bindZ = row.cz;
    [row.travelX, row.travelZ] = poseTravel((j * torsoHeight) / (leg.colliders.length - 1), leg);
  }
}
const reflex = {
  value: 0,
  velocity: 0,
  onset: 0,
  pulse: 0,
  excitation: 0,
  lastLoad: 0,
  side: 1,
  following: 0,
  balance: 0,
};
function setLegPose(leg, value, grab = null) {
  if (Math.abs(leg.poseAmount - value) < 1e-6) return;
  const cloth = leg.cloth.geometry,
    skin = leg.skin.geometry,
    visible = cloth.attributes.position.array;
  const p = skin.attributes.position.array;
  const livePatch = grab?.meshLegs.includes(leg);
  for (let j = 0; j <= leg.V; j++) {
    const d = leg.poseRows[j],
      dx = d[0] * value,
      dz = d[1] * value;
    for (let i = j * (leg.U + 1) * 3, end = i + (leg.U + 1) * 3; i < end; i += 3) {
      const rx = leg.calmRest[i] + dx,
        rz = leg.calmRest[i + 2] + dz;
      if (livePatch) {
        visible[i] = rx + (visible[i] - leg.rest[i]);
        visible[i + 2] = rz + (visible[i + 2] - leg.rest[i + 2]);
      } else {
        visible[i] = rx;
        visible[i + 2] = rz;
      }
      leg.rest[i] = rx;
      leg.rest[i + 2] = rz;
      p[i] = leg.calmSkin[i] + dx;
      p[i + 2] = leg.calmSkin[i + 2] + dz;
    }
  }
  for (const row of leg.colliders) {
    row.cx = row.bindX + row.travelX * value;
    row.cz = row.bindZ + row.travelZ * value;
  }
  leg.poseAmount = value;
  for (const g of [cloth, skin]) {
    g.attributes.position.needsUpdate = true;
    g.computeVertexNormals();
    closeNormalSeam(g, leg.U, leg.V);
    g.computeBoundingSphere();
  }
  return true;
}
function tickReflex(dt, grab, tension) {
  const loaded = !!grab?.held && tension > 0.065;
  const elapsedBefore = reflex.onset;
  reflex.onset = loaded ? reflex.onset + dt : 0;
  const loadRate = loaded ? Math.max(0, (tension - reflex.lastLoad) / dt) : 0;
  reflex.lastLoad = loaded ? tension : 0;
  reflex.excitation = Math.max(reflex.excitation * Math.exp(-dt / 0.68), smooth(0.25, 1.6, loadRate));
  if (reflex.onset > 0.055 && elapsedBefore <= 0.055) reflex.excitation = 1;
  if (loaded) reflex.side = grab.leg.side;
  reflex.pulse = Math.max(0, reflex.pulse - dt);
  const load = loaded && reflex.onset > 0.055 ? smooth(0.065, 0.66, tension) : 0;
  const target = Math.max(load * (0.49 + 0.51 * reflex.excitation), reflex.pulse > 0 ? 0.98 : 0);
  const omega = target > reflex.value ? 18 : 8.7;
  const error = reflex.value - target,
    b = reflex.velocity + omega * error,
    e = Math.exp(-omega * dt);
  reflex.value = clamp(target + (error + b * dt) * e, 0, 1);
  reflex.velocity = (reflex.velocity - omega * b * dt) * e;
  if (!target && reflex.value < 0.0003 && Math.abs(reflex.velocity) < 0.005) {
    reflex.value = 0;
    reflex.velocity = 0;
  }
  reflex.following += (reflex.value * 0.88 - reflex.following) * (1 - Math.exp(-dt * 8.2));
  reflex.balance += (reflex.side * reflex.following - reflex.balance) * (1 - Math.exp(-dt * 6.5));
  if (!reflex.value && reflex.following < 0.0006) {
    reflex.following = 0;
    reflex.balance = 0;
  }
  let changed = false;
  for (const leg of legs)
    if (setLegPose(leg, leg.side === reflex.side ? reflex.value : reflex.following, grab))
      changed = true;
  if (changed) joinKnitNormals(joinedStitches);
}
function settleReflex() {
  reflex.balance =
    reflex.following =
    reflex.value =
    reflex.velocity =
    reflex.onset =
    reflex.pulse =
    reflex.excitation =
    reflex.lastLoad =
      0;
  for (const leg of legs) setLegPose(leg, 0);
  joinKnitNormals(joinedStitches);
}

export { reflex, settleReflex, tickReflex };
