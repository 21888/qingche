import * as THREE from 'three';
import { TAU, clamp } from '../math.js';

// Encode the current hanging edge by azimuth for a soft contact shadow on both legs.
const edgeBins = 192,
  edgePixels = new Uint8Array(edgeBins * 4);
const edgeTexture = new THREE.DataTexture(edgePixels, edgeBins, 1, THREE.RGBAFormat);
edgeTexture.wrapS = THREE.RepeatWrapping;
edgeTexture.minFilter = THREE.LinearFilter;
edgeTexture.magFilter = THREE.LinearFilter;
const edgeHeight = new Float32Array(edgeBins),
  edgeRadius = new Float32Array(edgeBins);
function updateEdgeShadow(attribute, segments) {
  edgeHeight.fill(Infinity);
  const sectorAngle = (x, z) => (Math.atan2(x, z + 0.048) / TAU) * edgeBins;
  for (let i = 0; i < segments; i++) {
    const x = attribute.getX(i),
      z = attribute.getZ(i),
      x1 = attribute.getX(i + 1),
      z1 = attribute.getZ(i + 1);
    const a = sectorAngle(x, z);
    let b = sectorAngle(x1, z1);
    if (b - a > edgeBins / 2) b -= edgeBins;
    if (b - a < -edgeBins / 2) b += edgeBins;
    const y = attribute.getY(i),
      y1 = attribute.getY(i + 1);
    for (let k = Math.ceil(Math.min(a, b) - 0.5); k <= Math.floor(Math.max(a, b) - 0.5); k++) {
      const t = (k + 0.5 - a) / (b - a || 1),
        bin = (k + edgeBins) % edgeBins,
        h = y + (y1 - y) * t;
      if (h < edgeHeight[bin]) {
        edgeHeight[bin] = h;
        edgeRadius[bin] = Math.hypot(x + (x1 - x) * t, z + (z1 - z) * t + 0.048);
      }
    }
  }
  for (let k = 0; k < edgeBins; k++) {
    const i = 4 * k;
    edgePixels[i] = 255 * clamp((edgeHeight[k] - 2.1) / 1.9, 0, 1);
    edgePixels[i + 1] = 255 * clamp(edgeRadius[k] / 1.95, 0, 1);
    edgePixels[i + 3] = 255;
  }
  edgeTexture.needsUpdate = true;
}

export { edgeTexture, updateEdgeShadow };
