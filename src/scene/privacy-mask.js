import * as THREE from 'three';
import { body } from './renderer.js';

const mosaicFragment = `
  varying vec2 gridPosition;
  void main() {
    vec2 cell = floor(gridPosition / 0.21);
    vec2 seed = fract(cell * vec2(0.1031, 0.11369));
    seed += dot(seed, seed.yx + 19.19);
    float shade = fract((seed.x + seed.y) * seed.x);
    vec3 color = mix(vec3(0.34, 0.33, 0.36), vec3(0.65, 0.63, 0.66), shade);
    gl_FragColor = vec4(color, 1.0);
  }
`;

// Keep even a small glimpse through a resting fold opaque.
const mosaicMaterial = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: `
    varying vec2 gridPosition;
    void main() {
      gridPosition = (mat3(modelViewMatrix) * (position - vec3(0.0, 3.3, 0.0))).xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: mosaicFragment,
});

// A camera-facing rectangle covers both hips, the gap and the upper thighs as one area.
const privacyPanel = new THREE.Mesh(
  new THREE.PlaneGeometry(2.10, 1.68),
  new THREE.ShaderMaterial({
    vertexShader: `
      varying vec2 gridPosition;
      void main() {
        vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        gridPosition = position.xy;
        center.xy += position.xy;
        gl_Position = projectionMatrix * center;
      }
    `,
    fragmentShader: mosaicFragment,
    transparent: true,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.EqualStencilFunc,
    depthTest: false,
    depthWrite: false,
  }),
);
privacyPanel.position.set(0, 3.3, -0.048);
privacyPanel.renderOrder = 100;
privacyPanel.visible = false;
body.add(privacyPanel);

// Test the bridge at thigh depth: the front hem occludes it, while fabric
// behind the legs stays behind the continuous mosaic.
const thighGap = new THREE.Mesh(
  new THREE.PlaneGeometry(0.95, 1.10),
  new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false, depthWrite: false }),
);
thighGap.position.y = -0.39;
privacyPanel.add(thighGap);

function initPrivacyMask(surfaces) {
  for (const mesh of [...surfaces, thighGap]) {
    // Draw opaque contributors after the foreground geometry has populated depth.
    // Transparent stockings keep their existing far-leg / near-leg ordering.
    if (!mesh.material.transparent) mesh.renderOrder = 1;
    mesh.material.stencilWrite = true;
    mesh.material.stencilRef = 1;
    mesh.material.stencilZPass = THREE.ReplaceStencilOp;
  }
}

export { initPrivacyMask, mosaicMaterial, privacyPanel };
