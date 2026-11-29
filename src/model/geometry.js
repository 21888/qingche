import * as THREE from 'three';
import { TAU } from '../math.js';
import { saddleEndRow, saddleStartRow } from './anatomy.js';

function closeNormalSeam(geometry, columns, rows) {
  const normals = geometry.attributes.normal;
  for (let j = 0; j <= rows; j++) {
    const i = j * (columns + 1),
      k = i + columns;
    const x = normals.getX(i) + normals.getX(k),
      y = normals.getY(i) + normals.getY(k),
      z = normals.getZ(i) + normals.getZ(k);
    const inv = 1 / Math.max(1e-8, Math.hypot(x, y, z));
    normals.setXYZ(i, x * inv, y * inv, z * inv);
    normals.setXYZ(k, x * inv, y * inv, z * inv);
  }
  if (geometry.userData.legSide) {
    const cols =
      geometry.userData.legSide > 0
        ? [columns / 8, (3 * columns) / 8]
        : [(5 * columns) / 8, (7 * columns) / 8];
    for (let j = saddleEndRow; j <= rows; j++)
      for (const col of cols) {
        const i = j * (columns + 1) + col,
          y = normals.getY(i),
          z = normals.getZ(i),
          n = Math.hypot(y, z) || 1;
        normals.setXYZ(i, 0, y / n, z / n);
      }
  }
  normals.needsUpdate = true;
}
function grid(U, V, point, side = 0) {
  const positions = [],
    uv = [],
    indices = [];
  for (let j = 0; j <= V; j++)
    for (let i = 0; i <= U; i++) {
      const p = point(i / U, j / V);
      positions.push(p.x, p.y, p.z);
      uv.push(i / U, j / V);
    }
  for (let j = 0; j < V; j++)
    for (let i = 0; i < U; i++) {
      const a = j * (U + 1) + i,
        b = a + U + 1;
      if (side && j >= saddleStartRow && side * Math.sin(((i + 0.5) / U - 0.5) * TAU) < -Math.SQRT1_2)
        continue;
      indices.push(a, a + 1, b + 1, a, b + 1, b);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.userData.legSide = side;
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  closeNormalSeam(geometry, U, V);
  geometry.computeBoundingSphere();
  return geometry;
}

export { closeNormalSeam, grid };
