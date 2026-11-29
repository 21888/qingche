import * as THREE from 'three';

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-2, 2, 1.4, -1.4, 0.03, 25);
const canvas = document.querySelector('#scene');
const renderer = (() => {
  try {
    return new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      stencil: true,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
  } catch (e) {
    const error = document.querySelector('#error');
    error.hidden = false;
    error.textContent = '当前浏览器未能启动 3D 视窗。请启用硬件加速，再用 Chrome 或 Edge 打开此页。';
    throw e;
  }
})();
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const body = new THREE.Group();
scene.add(body);

export { body, camera, canvas, renderer, scene };
