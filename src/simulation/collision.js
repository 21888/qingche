import { TAU, clamp } from '../math.js';
import { stanceHeight, torsoHeight } from '../model/anatomy.js';

// Project against the posed skin radius at the vertex height. A node entering the
// opposite leg keeps its entry-side normal even when the desired pin is beyond it.
function clearLegSurface(pos, i, leg, fromX, fromZ, peer) {
  const x = pos[i],
    y = pos[i + 1],
    z = pos[i + 2];
  const shift = stanceHeight(y, leg.side);
  const h = clamp(((y - shift) / torsoHeight) * 256, 0, 255.99999);
  const j = Math.floor(h),
    v = h - j,
    lo = leg.colliders[j],
    hi = leg.colliders[j + 1];
  const cx = lo.cx + (hi.cx - lo.cx) * v,
    cz = lo.cz + (hi.cz - lo.cz) * v;
  let dx = x - cx,
    dz = z - cz,
    d = Math.hypot(dx, dz);
  if (d > Math.max(lo.bound, hi.bound)) return false;
  function radius(dx, dz) {
    const angle = (Math.atan2(dx, dz) / TAU + 0.5) * 128,
      k = Math.min(127, Math.floor(angle)),
      t = angle - k;
    const r = lo.radial[k] + (lo.radial[k + 1] - lo.radial[k]) * t;
    const s = hi.radial[k] + (hi.radial[k + 1] - hi.radial[k]) * t;
    return r + (s - r) * v + (peer ? 0.01 : 0.005);
  }
  let surface = radius(dx, dz);
  if (d >= surface) return false;
  if (peer && (d < 0.0001 || (fromX - cx) * dx + (fromZ - cz) * dz <= 0)) {
    dx = fromX - cx;
    dz = fromZ - cz;
    d = Math.hypot(dx, dz);
    surface = radius(dx, dz);
  }
  if (d < 1e-7) {
    dx = -leg.side;
    dz = 0;
    d = 1;
  }
  pos[i] = cx + (dx * surface) / d;
  pos[i + 2] = cz + (dz * surface) / d;
  return true;
}
const contactSample = new Float64Array(3);
function clearPatchFaces(patch, peer, positions) {
  const faces = patch.contactFaces;
  function separate(a, b, c) {
    const isEdge = c < 0,
      n = isEdge ? 2 : 3;
    const x = (positions[a] + positions[b] + (isEdge ? 0 : positions[c])) / n;
    const y = (positions[a + 1] + positions[b + 1] + (isEdge ? 0 : positions[c + 1])) / n;
    const z = (positions[a + 2] + positions[b + 2] + (isEdge ? 0 : positions[c + 2])) / n;
    contactSample[0] = x;
    contactSample[1] = y;
    contactSample[2] = z;
    if (!clearLegSurface(contactSample, 0, peer, x, z, true)) return false;
    const dx = contactSample[0] - x,
      dz = contactSample[2] - z;
    positions[a] += dx;
    positions[a + 2] += dz;
    positions[b] += dx;
    positions[b + 2] += dz;
    if (!isEdge) {
      positions[c] += dx;
      positions[c + 2] += dz;
    }
    return true;
  }
  for (let pass = 0; pass < 3; pass++) {
    let touched = false;
    for (let q = 0; q < faces.length; q += 4) {
      const a = faces[q],
        b = faces[q + 1],
        c = faces[q + 2],
        d = faces[q + 3];
      const y = positions[a + 1];
      if (y > 3.23) continue;
      const row = peer.colliders[clamp(Math.round((y / torsoHeight) * 256), 0, 256)];
      const margin = row.bound + 0.13;
      if (Math.abs(positions[a] - row.cx) > margin || Math.abs(positions[a + 2] - row.cz) > margin)
        continue;
      if (separate(a, b, -1)) touched = true;
      if (separate(a, c, -1)) touched = true;
      if (separate(a, d, -1)) touched = true;
      if (separate(a, b, d)) touched = true;
      if (separate(a, c, d)) touched = true;
    }
    if (!touched) break;
    for (const node of patch.nodes) {
      const i = node.index * 3;
      clearLegSurface(positions, i, patch.leg, positions[i], positions[i + 2], false);
      if (positions[i + 1] < 3.23)
        clearLegSurface(positions, i, peer, positions[i], positions[i + 2], true);
    }
  }
}

export { clearLegSurface, clearPatchFaces };
