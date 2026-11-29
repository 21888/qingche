import { TAU } from '../math.js';
import {
  legAzimuth,
  saddleAngle,
  saddleStartRow,
  sampleProfile,
  torsoHeight,
} from '../model/anatomy.js';
import { riseStitches, tightsTop } from '../model/stockings.js';

// Traverse the sewn surface from the picked triangle. The rise and its
// underside are not rectangular in either leg's damage texture.
function risePatch(leg, triangle, bary, contact) {
  const anchor = triangle[bary.x >= bary.y && bary.x >= bary.z ? 0 : bary.y >= bary.z ? 1 : 2];
  const queue = [leg.riseIds[anchor]],
    seen = new Set(queue),
    local = new Map(),
    nodes = [],
    meshLegs = new Set();
  for (let q = 0; q < queue.length; q++) {
    const id = queue[q],
      stitch = riseStitches[id],
      sample = stitch.copies[0];
    const p = sample.leg.rest,
      i = 3 * sample.index;
    const d = Math.hypot(
      (p[i] - contact.x) / 0.68,
      (p[i + 1] - contact.y) / 0.73,
      (p[i + 2] - contact.z) / 0.68,
    );
    if (d >= 1) continue;
    for (const other of stitch.adjacent)
      if (!seen.has(other)) {
        seen.add(other);
        queue.push(other);
      }
    if (p[i + 1] >= tightsTop - 0.012) continue;
    const n = sample.leg.cloth.geometry.attributes.normal;
    local.set(id, nodes.length);
    nodes.push({
      id,
      index: sample.index,
      leg: sample.leg,
      copies: stitch.copies,
      row: Math.floor(sample.index / (leg.U + 1)),
      weight: (1 - d) ** 2.35,
      loadWeight: (1 - d) ** 1.35,
      nx: n.getX(sample.index),
      ny: n.getY(sample.index),
      nz: n.getZ(sample.index),
      dx: 0,
      dy: 0,
      dz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
    });
    for (const copy of stitch.copies) meshLegs.add(copy.leg);
  }
  for (const n of nodes)
    n.nb = Array.from(riseStitches[n.id].adjacent, (id) => local.get(id)).filter((i) => i !== undefined);
  return { nodes, meshLegs: [...meshLegs], anchorIndex: anchor * 3, rise: true, contactFaces: [] };
}

function legPatch(leg, uv) {
  const { U, V } = leg,
    centerX = Math.round(uv.x * U),
    centerY = Math.round(uv.y * V);
  const normal = leg.cloth.geometry.attributes.normal,
    radius = sampleProfile(uv.y * torsoHeight, 1);
  const reach = Math.min(0.68, 2.6 * radius),
    cols = Math.ceil((U * reach) / (TAU * radius)),
    rows = Math.ceil((V * 0.73) / torsoHeight);
  const nodes = [],
    indexMap = new Map();
  for (let j = Math.max(1, centerY - rows); j <= Math.min(V - 1, centerY + rows); j++)
    for (let col = centerX - cols; col <= centerX + cols; col++) {
      const i = (col + U) % U,
        index = j * (U + 1) + i;
      if (j > saddleStartRow && Math.abs(legAzimuth(i / U, leg.side)) > saddleAngle + 0.00001) continue;
      const dx = (col / U - uv.x) * TAU * radius;
      const dy = (j / V - uv.y) * torsoHeight;
      const d = Math.hypot(dx / reach, dy / 0.73);
      if (d >= 1) continue;
      const weight = Math.pow(Math.max(0, 1 - d), 2.35);
      indexMap.set(index, nodes.length);
      nodes.push({
        index,
        weight,
        loadWeight: (1 - d) ** 1.35,
        nx: normal.getX(index),
        ny: normal.getY(index),
        nz: normal.getZ(index),
        dx: 0,
        dy: 0,
        dz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        nb: [],
        row: j,
      });
    }
  for (const n of nodes) {
    const i = n.index % (U + 1),
      start = n.index - i;
    n.nb = [start + ((i + U - 1) % U), start + ((i + 1) % U), n.index - U - 1, n.index + U + 1]
      .map((k) => indexMap.get(k))
      .filter((k) => k !== undefined);
  }
  // Samples on the live patch also constrain the interiors of long, stretched
  // triangles. Correcting only their corners would let chords cut through the knee.
  const contactFaces = [];
  for (const n of nodes) {
    const col = n.index % (U + 1),
      row = n.index - col;
    const right = row + ((col + 1) % U),
      top = n.index + U + 1,
      diagonal = right + U + 1;
    if (indexMap.has(right) && indexMap.has(top) && indexMap.has(diagonal))
      contactFaces.push(n.index * 3, right * 3, top * 3, diagonal * 3);
  }
  return {
    nodes,
    meshLegs: [leg],
    contactFaces: new Uint32Array(contactFaces),
    anchorIndex: 3 * (centerY * (U + 1) + centerX),
  };
}

export { legPatch, risePatch };
