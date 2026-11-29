import * as THREE from 'three';
import { openWeave } from '../materials/shaders.js';
import { fabric } from '../materials/wardrobe.js';
import { legs } from '../model/stockings.js';
import { body, renderer } from './renderer.js';

// Render the actual damaged yarn from the softbox's direction. Sampling the depth
// and coverage separately preserves partial transmission through fine surviving strands.

const size = 1024;
const makeTarget = () =>
  new THREE.WebGLRenderTarget(size, size, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedIntType),
    generateMipmaps: false,
  });
const maps = [];
const eye = new THREE.OrthographicCamera(-2.2, 2.2, 2.2, -2.2, 0.25, 9);
const matrix = new THREE.Matrix4(),
  direction = new THREE.Vector3(),
  last = new THREE.Vector3(0, 0, 0);
const inverseBody = new THREE.Quaternion(),
  focus = new THREE.Vector3(0, 2.05, 0);
const versions = legs.map(() => [-1, -1]);
for (const leg of legs) {
  const target = makeTarget(),
    casters = new THREE.Scene();
  maps.push({ target, casters });
  const { patterned, denier, yarnTile, yarnRepeat } = leg.uniforms;
  const m = new THREE.ShaderMaterial({
    uniforms: { coverage: { value: leg.texture }, patterned, denier, yarnTile, yarnRepeat },
    side: THREE.DoubleSide,
    vertexShader:
      'attribute float stretch; attribute vec3 riseWeave; varying float extension; varying vec3 riseChart; varying vec2 yarnUv; void main(){extension=stretch; riseChart=riseWeave; yarnUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:
      openWeave +
      `varying float extension; varying vec2 yarnUv; uniform sampler2D coverage;
   void main(){
    float a=texture2D(coverage,yarnUv).r;if(a<.018)discard;
    vec2 stepUv=vec2(5./1024.,5./1536.);
    float neighbor=min(min(texture2D(coverage,yarnUv+vec2(stepUv.x,0.)).g,texture2D(coverage,yarnUv-vec2(stepUv.x,0.)).g),
                       min(texture2D(coverage,yarnUv+vec2(0.,stepUv.y)).g,texture2D(coverage,yarnUv-vec2(0.,stepUv.y)).g));
    float frayed=a*(1.-smoothstep(.06,.76,neighbor));
    float retained=fiberRetention(extension);
    float fiber=patterned>.5?openCoverage(yarnUv):1.;
    gl_FragColor=vec4(vec2(a*fiber,frayed*mix(fiber,1.,.24))*mix(retained,sqrt(retained),patterned*.40),0.,1.);
   }`,
  });
  const caster = new THREE.Mesh(leg.cloth.geometry, m);
  caster.frustumCulled = false;
  casters.add(caster);
  Object.assign(leg.skin.material.uniforms, {
    yarnLightMatrix: { value: matrix },
    yarnDepth: { value: target.depthTexture },
    yarnCoverage: { value: target.texture },
  });
}
function renderYarnShadows() {
  direction
    .set(-0.73, 0.52, 0.87)
    .normalize()
    .applyQuaternion(inverseBody.copy(body.quaternion).invert());
  let changed = direction.distanceToSquared(last) > 0.000018;
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i],
      p = leg.cloth.geometry.attributes.position.version,
      t = leg.texture.version;
    if (
      versions[i][0] !== p ||
      versions[i][1] !== t ||
      versions[i][2] !== fabric.color ||
      versions[i][3] !== fabric.denier
    ) {
      changed = true;
      versions[i] = [p, t, fabric.color, fabric.denier];
    }
  }
  if (!changed) return;
  last.copy(direction);
  eye.position.copy(focus).addScaledVector(direction, 5);
  eye.lookAt(focus);
  eye.updateMatrixWorld();
  matrix.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
  for (const { target, casters } of maps) {
    renderer.setRenderTarget(target);
    renderer.render(casters, eye);
  }
  renderer.setRenderTarget(null);
}

export { renderYarnShadows };
