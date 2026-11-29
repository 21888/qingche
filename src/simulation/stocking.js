import * as THREE from 'three';
import { clothSound } from '../audio/cloth.js';
import { fabric } from '../materials/wardrobe.js';
import { clamp, smooth } from '../math.js';
import { closeNormalSeam } from '../model/geometry.js';
import { dressHull } from '../model/skirt-fit.js';
import { joinKnitNormals, joinedStitches, legs } from '../model/stockings.js';
import { body } from '../scene/renderer.js';
import { clearLegSurface, clearPatchFaces } from './collision.js';
import { legPatch, risePatch } from './patch.js';
import { drape } from './skirt.js';

let grab = null,
  tension = 0;

const swing = { x: 0, y: 0, vx: 0, vy: 0 };

function parkPatch() {
  if (!grab) return;
  for (const leg of grab.meshLegs) {
    const g = leg.cloth.geometry;
    g.attributes.stretch.array.fill(0);
    g.attributes.stretch.needsUpdate = true;
    g.attributes.position.array.set(leg.rest);
    g.attributes.position.needsUpdate = true;
    g.computeVertexNormals();
    closeNormalSeam(g, leg.U, leg.V);
  }
  joinKnitNormals(joinedStitches);
  if (!grab.rise && grab.leg.holes.length) {
    const leg = grab.leg,
      skin = leg.skin.geometry,
      p = skin.attributes.position.array;
    for (const n of grab.nodes) {
      const i = n.index * 3,
        d = leg.poseRows[n.row];
      p[i] = leg.calmSkin[i] + d[0] * leg.poseAmount;
      p[i + 2] = leg.calmSkin[i + 2] + d[1] * leg.poseAmount;
      if (n.index % (leg.U + 1) === 0) {
        p[i + leg.U * 3] = p[i];
        p[i + leg.U * 3 + 2] = p[i + 2];
      }
    }
    skin.attributes.position.needsUpdate = true;
    skin.computeVertexNormals();
    closeNormalSeam(skin, leg.U, leg.V);
  }
  grab = null;
}

function attachPatch(leg, uv, point, face) {
  const contact = body.worldToLocal(point.clone()),
    triangle = [face.a, face.b, face.c];
  const corners = triangle.map((id) =>
    new THREE.Vector3().fromBufferAttribute(leg.cloth.geometry.attributes.position, id),
  );
  const bary = new THREE.Vector3();
  THREE.Triangle.getBarycoord(contact, ...corners, bary);
  parkPatch();
  const patch = contact.y > 2.72 ? risePatch(leg, triangle, bary, contact) : legPatch(leg, uv);
  grab = {
    ...patch,
    leg,
    triangle,
    bary,
    uv: uv.clone(),
    worldAnchor: point.clone(),
    origin: contact,
    target: new THREE.Vector3(),
    held: true,
    age: 0,
  };
  grab.contactNode = grab.nodes.reduce((best, n) => (n.weight > best.weight ? n : best), grab.nodes[0]);
  grab.anchorRest = new THREE.Vector3().fromArray(leg.rest, grab.anchorIndex);
}

function stretchStocking(delta, planeNormal) {
  const length = delta.length(),
    limit = 0.29 + 0.56 * (fabric.elastic / 100) + fabric.denier * 0.0022;
  const depth = 0.016 + Math.min(0.4, length * 0.57);
  grab.target
    .copy(delta)
    .addScaledVector(planeNormal, -depth)
    .applyQuaternion(body.quaternion.clone().invert());
  tension = length / limit;
  clothSound.drag(grab.target, tension, fabric);
  return tension >= 1;
}

function stretchSkirt(delta, planeNormal) {
  const pin = drape.pinch,
    limit = 0.78,
    dist = delta.length();
  tension = Math.min(0.99, dist / limit);
  pin.delta
    .copy(delta)
    .clampLength(0, limit)
    .addScaledVector(planeNormal, -Math.min(0.3, dist * 0.48))
    .applyQuaternion(body.quaternion.clone().invert());
  clothSound.drag(pin.delta, tension, fabric, true);
}

function releasePatch(broken) {
  if (grab?.held) {
    const n = grab.contactNode;
    grab.releaseLift = n ? Math.max(0, n.dx * n.nx + n.dy * n.ny + n.dz * n.nz) : 0;
    grab.pinned = false;
    grab.held = false;
    grab.age = 0;
    grab.target.set(0, 0, 0);
    if (broken) swing.vx += 0.11;
  }
}

function resetPull() {
  tension = 0;
  swing.vx = 0;
  swing.vy = 0;
  swing.x = 0;
  swing.y = 0;
}

function stepStocking(dt) {
  const held = grab?.held;
  if (!held && !drape.pinch) tension *= Math.exp(-dt * 9);
  const elastic = fabric.elastic / 100;
  const forcing = held ? grab.target : drape.pinch?.delta;
  const swayX = forcing ? forcing.x * 0.065 : 0,
    swayY = forcing ? forcing.y * 0.05 : 0;
  swing.vx += ((swayX - swing.x) * 62 - 6 * swing.vx) * dt;
  swing.vy += ((swayY - swing.y) * 62 - 6 * swing.vy) * dt;
  swing.x += swing.vx * dt;
  swing.y += swing.vy * dt;
  if (!grab) return;
  const { nodes, target, leg } = grab;
  const anchor = grab.anchorIndex;
  const tx = held ? target.x - (leg.rest[anchor] - grab.anchorRest.x) : 0;
  const tz = held ? target.z - (leg.rest[anchor + 2] - grab.anchorRest.z) : 0;
  const spring = held ? 760 : 180 + 100 * elastic,
    coupling = held ? 70 : 110;
  const damping = held ? 34 : grab.rise ? 2 * Math.sqrt(spring) : 11.5 + 3 * (1 - elastic);
  const drag = Math.exp(-damping * dt);
  for (const n of nodes) {
    let ax = 0,
      ay = 0,
      az = 0;
    for (const id of n.nb) {
      const q = nodes[id];
      ax += q.dx - n.dx;
      ay += q.dy - n.dy;
      az += q.dz - n.dz;
    }
    let fx = tx,
      fy = target.y,
      fz = tz;
    if (grab.rise) {
      // The continuous hip panel is supported by both thighs and the briefs.
      // Friction limits sliding until the local sheet is lifted off its support.
      const normalLoad = fx * n.nx + fy * n.ny + fz * n.nz,
        lift = Math.max(0, normalLoad);
      const slide = 0.08 + 0.6 * smooth(0.09, 0.44, lift);
      const shear = Math.hypot(fx - normalLoad * n.nx, fy - normalLoad * n.ny, fz - normalLoad * n.nz);
      const outward = (1 - slide) * lift + 0.25 * shear;
      fx = slide * fx + outward * n.nx;
      fy = slide * fy + outward * n.ny;
      fz = slide * fz + outward * n.nz;
    }
    n.vx = (n.vx + ((fx * n.weight - n.dx) * spring + ax * coupling) * dt) * drag;
    n.vy = (n.vy + ((fy * n.weight - n.dy) * spring + ay * coupling) * dt) * drag;
    n.vz = (n.vz + ((fz * n.weight - n.dz) * spring + az * coupling) * dt) * drag;
  }
  const active = leg.cloth.geometry.attributes.position.array,
    peer = legs[leg.side < 0 ? 1 : 0];
  for (const n of nodes) {
    n.dx += n.vx * dt;
    n.dy += n.vy * dt;
    n.dz += n.vz * dt;
    const owner = n.leg || leg,
      pos = owner.cloth.geometry.attributes.position.array,
      idx = n.index * 3;
    // A stitch can slide or lift from its contact patch. Keep it on the
    // original side even when the requested pinch lies beyond a narrow calf.
    const inside = Math.min(0, n.dx * n.nx + n.dy * n.ny + n.dz * n.nz);
    n.dx -= inside * n.nx;
    n.dy -= inside * n.ny;
    n.dz -= inside * n.nz;
    const x = owner.rest[idx] + n.dx,
      y = owner.rest[idx + 1] + n.dy,
      z = owner.rest[idx + 2] + n.dz;
    const px = pos[idx],
      pz = pos[idx + 2];
    n.previousX = px;
    n.previousZ = pz;
    pos[idx] = x;
    pos[idx + 1] = y;
    pos[idx + 2] = z;
    if (!grab.rise || owner.rest[idx + 1] <= 3.0) {
      clearLegSurface(pos, idx, owner, px, pz, false);
      if (y < 3.23) clearLegSurface(pos, idx, owner === leg ? peer : leg, px, pz, true);
    }
  }
  if (!grab.rise) clearPatchFaces(grab, peer, active);
  for (const n of nodes) {
    const owner = n.leg || leg,
      pos = owner.cloth.geometry.attributes.position.array,
      i = n.index * 3;
    if (
      Math.abs(owner.rest[i] + n.dx - pos[i]) + Math.abs(owner.rest[i + 2] + n.dz - pos[i + 2]) >
      0.00001
    ) {
      n.dx = pos[i] - owner.rest[i];
      n.dz = pos[i + 2] - owner.rest[i + 2];
      n.vx = clamp((pos[i] - n.previousX) / dt, -4, 4);
      n.vz = clamp((pos[i + 2] - n.previousZ) / dt, -4, 4);
    }
    if (grab.rise) {
      for (let k = 1; k < n.copies.length; k++) {
        const copy = n.copies[k],
          p = copy.leg.cloth.geometry.attributes.position.array,
          j = copy.index * 3;
        p[j] = pos[i];
        p[j + 1] = pos[i + 1];
        p[j + 2] = pos[i + 2];
      }
    } else if (n.index % (leg.U + 1) === 0) {
      const seam = i + 3 * leg.U;
      pos[seam] = pos[i];
      pos[seam + 1] = pos[i + 1];
      pos[seam + 2] = pos[i + 2];
    }
    if (pos[i + 1] > 2.54) dressHull.deposit(pos[i], pos[i + 1], pos[i + 2]);
  }
  for (const meshLeg of grab.meshLegs) meshLeg.cloth.geometry.attributes.position.needsUpdate = true;
  if (!held) {
    const n = grab.contactNode;
    if (n && grab.releaseLift > 0.014) {
      const gap = n.dx * n.nx + n.dy * n.ny + n.dz * n.nz;
      if (gap < Math.max(0.009, grab.releaseLift * 0.1)) {
        clothSound.contact(
          Math.min(1, grab.releaseLift * 2.2),
          Math.max(0, -(n.vx * n.nx + n.vy * n.ny + n.vz * n.nz)),
        );
        grab.releaseLift = 0;
      }
    }
    grab.age += dt;
    if (grab.age > 0.98) parkPatch();
  }
}

// Only fabric that is still registered against the skin can leave a local pressure
// impression. Remove the old relief smoothly as that piece of fabric slides or lifts.
function updateContactSkin(patch) {
  const { leg, nodes } = patch,
    skin = leg.skin.geometry,
    p = skin.attributes.position.array;
  if (!leg.holes.length || patch.rise) return;
  const cloth = leg.cloth.geometry.attributes.position.array;
  let changed = false;
  for (const n of nodes) {
    const i = n.index * 3,
      row = leg.poseRows[n.row],
      dx = row[0] * leg.poseAmount,
      dz = row[1] * leg.poseAmount;
    const separation = Math.hypot(
      cloth[i] - leg.rest[i],
      cloth[i + 1] - leg.rest[i + 1],
      cloth[i + 2] - leg.rest[i + 2],
    );
    const attached = 1 - smooth(0.006, 0.045, separation);
    const x = leg.baseSkin[i] + dx + (leg.calmSkin[i] - leg.baseSkin[i]) * attached;
    const z = leg.baseSkin[i + 2] + dz + (leg.calmSkin[i + 2] - leg.baseSkin[i + 2]) * attached;
    if (Math.abs(x - p[i]) + Math.abs(z - p[i + 2]) > 0.000001) {
      p[i] = x;
      p[i + 2] = z;
      changed = true;
    }
    if (n.index % (leg.U + 1) === 0) {
      p[i + leg.U * 3] = x;
      p[i + leg.U * 3 + 2] = z;
    }
  }
  if (changed) {
    skin.attributes.position.needsUpdate = true;
    skin.computeVertexNormals();
    closeNormalSeam(skin, leg.U, leg.V);
  }
}

function updateMeshStrain(patch) {
  const { leg, nodes, anchorIndex } = patch,
    geometry = leg.cloth.geometry;
  const pos = geometry.attributes.position.array,
    rest = leg.rest,
    stretch = geometry.attributes.stretch;
  const load = Math.hypot(
    pos[anchorIndex] - rest[anchorIndex],
    pos[anchorIndex + 1] - rest[anchorIndex + 1],
    pos[anchorIndex + 2] - rest[anchorIndex + 2],
  );
  if (patch.rise) {
    for (const n of nodes) {
      const i = 3 * n.index,
        p = n.leg.rest;
      let extension = 0;
      for (const id of n.nb) {
        const q = nodes[id],
          j = 3 * q.index,
          r = q.leg.rest;
        const x = p[i] - r[j],
          y = p[i + 1] - r[j + 1],
          z = p[i + 2] - r[j + 2],
          len = Math.hypot(x, y, z);
        if (len > 0.002)
          extension = Math.max(
            extension,
            Math.hypot(x + n.dx - q.dx, y + n.dy - q.dy, z + n.dz - q.dz) / len - 1,
          );
      }
      for (const copy of n.copies)
        copy.leg.cloth.geometry.attributes.stretch.array[copy.index] =
          extension + 0.95 * load * n.loadWeight;
    }
    for (const owner of patch.meshLegs) owner.cloth.geometry.attributes.stretch.needsUpdate = true;
    return;
  }
  // Compare the two tangent frames about the vertex, in the current reflex pose.
  // Area measures loop opening and the longer axis also catches a sheared, narrow strip.
  const across = new THREE.Vector3(),
    up = new THREE.Vector3(),
    normal = new THREE.Vector3();
  function tangents(coords, left, right, below, above) {
    across.set(
      coords[right] - coords[left],
      coords[right + 1] - coords[left + 1],
      coords[right + 2] - coords[left + 2],
    );
    up.set(
      coords[above] - coords[below],
      coords[above + 1] - coords[below + 1],
      coords[above + 2] - coords[below + 2],
    );
    return normal.crossVectors(across, up).length();
  }
  const stride = leg.U + 1;
  for (const n of nodes) {
    const row = n.row * stride,
      col = n.index - row;
    const left = 3 * (row + ((col + leg.U - 1) % leg.U)),
      right = 3 * (row + ((col + 1) % leg.U));
    const below = 3 * (n.index - stride),
      above = 3 * (n.index + stride);
    const baseArea = tangents(rest, left, right, below, above),
      baseU = across.length(),
      baseV = up.length();
    const area = tangents(pos, left, right, below, above) / Math.max(0.000001, baseArea);
    const axial = Math.max(
      across.length() / Math.max(0.0001, baseU),
      up.length() / Math.max(0.0001, baseV),
    );
    const extension =
      0.74 * Math.max(0, area - 1) +
      0.42 * Math.max(0, axial - 1) +
      0.95 * load * n.loadWeight * smooth(0.5, 1, area);
    stretch.array[n.index] = extension;
    if (col === 0) stretch.array[n.index + leg.U] = extension;
  }
  stretch.needsUpdate = true;
}

function updateStockingSurface() {
  if (grab) {
    updateContactSkin(grab);
    updateMeshStrain(grab);
    for (const leg of grab.meshLegs) {
      const g = leg.cloth.geometry;
      g.computeVertexNormals();
      closeNormalSeam(g, leg.U, leg.V);
    }
    joinKnitNormals(joinedStitches);
  }
}

export {
  attachPatch,
  grab,
  parkPatch,
  stepStocking,
  releasePatch,
  resetPull,
  stretchSkirt,
  stretchStocking,
  swing,
  tension,
  updateStockingSurface,
};
