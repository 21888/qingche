import * as THREE from 'three';
import {
  common,
  skirtFabric,
  skirtFragment,
  surfaceMaterial,
  vertexShader,
} from '../materials/shaders.js';
import { skirtUniforms } from '../materials/wardrobe.js';
import { clamp, smooth } from '../math.js';
import { dressCenterZ } from './anatomy.js';
import { closeNormalSeam, grid } from './geometry.js';
import {
  dressHull,
  fittedPleat,
  fittedWaistRadius,
  seamThickness,
  skirtColumns,
  skirtRows,
  waistSupport,
  waistbandEase,
  waistbandTop,
} from './skirt-fit.js';
import { body } from '../scene/renderer.js';

const skirt = new THREE.Mesh(
  grid(skirtColumns, skirtRows, fittedPleat),
  new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: skirtFragment,
    uniforms: skirtUniforms,
    side: THREE.FrontSide,
  }),
);
body.add(skirt);
// A sparse raised layer follows the live pleat positions and normals. At
// grazing angles the tallest fibre tips can break the silhouette of the hem.
const skirtPile = new THREE.Mesh(
  skirt.geometry,
  new THREE.ShaderMaterial({
    uniforms: skirtUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: vertexShader.replace('vec4(position,1.)', 'vec4(position+.0048*normal,1.)'),
    fragmentShader:
      common +
      skirtFabric +
      `
 void main(){
  vec2 uv=pileUV(vUv);
  vec3 fibre=texture2D(woolTile,uv).rgb;
  float width=max(fwidth(uv.x),fwidth(uv.y))*512.;
  float edge=1.-abs(dot(normalize(vNormal),sightLine()));
  float alpha=napAmount*smoothstep(.10,.72,fibre.b)*(.23+.65*edge*edge)*(1.-smoothstep(2.0,5.5,width));
  if(alpha<.015)discard;
  float d=vUv.y*1.36;
  float ribbon=step(.034,d)*(1.-step(.058,d))+step(.078,d)*(1.-step(.111,d));
  vec3 dye=tailoredDye(vUv*vec2(12.,3.3),mix(vec3(.163,.170,.189),vec3(.75,.735,.70),ribbon));
  float diffuse=.62+.34*max(dot(normalize(vNormal),keyLight()),0.);
  gl_FragColor=vec4(dye*diffuse+vec3(.070,.068,.064)*(.35+fibre.r),alpha);
 }`,
  }),
);
// Composite the translucent fibres over the finished under-skirt color.
skirtPile.renderOrder = 101;
skirt.add(skirtPile);
// A closed shell, from the outer lip around the rolled hem, up the reverse
// of every pleat and back to the waist seam. Offsets are measured normal to
// the moving fabric, so the thickness is visible even on a lifted panel.
const hemTurn = [
  [0, 0, 0],
  [0, 0.003, 0.0055],
  [0, 0.009, 0.0095],
  [0, 0.016, 0.0105],
  [0, 0.023, 0.0078],
  [0, 0.026, 0.002],
  [0.009, 0.025, 0],
  [0.034, 0.023, 0],
  [0.057, 0.021, 0],
  [0.069, 0.012, 0],
];
for (let row = Math.ceil(0.07 * skirtRows); row <= skirtRows; row++) {
  const v = row / skirtRows;
  hemTurn.push([v, 0.009 - 0.0065 * smooth(0.68, 1, v), 0]);
}
hemTurn.push([1, 0, 0]);
const hemGeometry = grid(skirtColumns, hemTurn.length - 1, (u, v) => new THREE.Vector3(u, v, 0));
const hemPositions = hemGeometry.attributes.position,
  hemUvs = hemGeometry.attributes.uv;
const hemRows = hemTurn.length;
for (let j = 0; j < hemRows; j++)
  for (let i = 0; i <= skirtColumns; i++) {
    hemUvs.setXY(j * (skirtColumns + 1) + i, i / skirtColumns, hemTurn[j][0]);
  }
// The lining faces the inside of the skirt.
const hemIndex = hemGeometry.index.array;
for (let i = 0; i < hemIndex.length; i += 3) {
  const b = hemIndex[i + 1];
  hemIndex[i + 1] = hemIndex[i + 2];
  hemIndex[i + 2] = b;
}
hemPositions.setUsage(THREE.DynamicDrawUsage);
const hemFacing = new THREE.Mesh(
  hemGeometry,
  surfaceMaterial(
    common +
      skirtFabric +
      `
void main(){
 vec3 N=normalize(vNormal);if(!gl_FrontFacing)N=-N;
 vec3 dye=tailoredDye(vUv*vec2(12.,3.3),vec3(.147,.155,.181));
 float bound=bell(vUv.y,.056,.0023)*(.63+.37*band(vUv.x*340.));
 float turn=1.-smoothstep(.008,.074,vUv.y);
 vec3 color=shadeSkirt(dye,vUv,N,.55,.78+.13*turn)+.022*bound;
 gl_FragColor=vec4(color,1.);
}`,
    skirtUniforms,
    { side: THREE.FrontSide },
  ),
);
body.add(hemFacing);
function updateHemFacing(shell) {
  const stride = skirtColumns + 1,
    normal = skirt.geometry.attributes.normal;
  for (let j = 0; j < hemRows; j++) {
    const [v, inset, drop] = hemTurn[j],
      row = v * skirtRows,
      lo = Math.min(skirtRows - 1, Math.floor(row)),
      f = row - lo;
    for (let i = 0; i < stride; i++) {
      const a = lo * stride + i,
        b = a + stride,
        dx = shell.getX(b) - shell.getX(a),
        dy = shell.getY(b) - shell.getY(a),
        dz = shell.getZ(b) - shell.getZ(a);
      const x = shell.getX(a) + f * dx,
        y = shell.getY(a) + f * dy,
        z = shell.getZ(a) + f * dz;
      let nx = THREE.MathUtils.lerp(normal.getX(a), normal.getX(b), f),
        ny = THREE.MathUtils.lerp(normal.getY(a), normal.getY(b), f),
        nz = THREE.MathUtils.lerp(normal.getZ(a), normal.getZ(b), f);
      // At a pressed crease the two sides share a narrow bend. Limit lateral
      // offsets there to keep the reverse weave inside its own outer fold.
      const rz = z - dressCenterZ,
        r = Math.hypot(x, rz) || 1,
        rx = x / r,
        radialZ = rz / r;
      const turn = 0.72 * (1 - smooth(0.08, 0.68, nx * rx + nz * radialZ));
      nx += (rx - nx) * turn;
      ny *= 1 - turn;
      nz += (radialZ - nz) * turn;
      const depth = inset / (Math.hypot(nx, ny, nz) || 1),
        down = drop / (Math.hypot(dx, dy, dz) || 1);
      hemPositions.setXYZ(
        j * stride + i,
        x - depth * nx - down * dx,
        y - depth * ny - down * dy,
        z - depth * nz - down * dz,
      );
    }
  }
  hemPositions.needsUpdate = true;
  hemGeometry.computeVertexNormals();
  closeNormalSeam(hemGeometry, skirtColumns, hemRows - 1);
  hemGeometry.computeBoundingSphere();
}
// Map a pinch on the folded return to the driving triangle of the outer fabric.
function hemAttachment(hit) {
  const u = clamp(hit.uv.x, 0, 1) * skirtColumns,
    v = clamp(hit.uv.y, 0, 1) * skirtRows;
  const col = Math.min(skirtColumns - 1, Math.floor(u)),
    row = Math.min(skirtRows - 1, Math.floor(v));
  const fx = u - col,
    fy = v - row,
    stride = skirtColumns + 1,
    a = row * stride + col,
    b = a + stride;
  const ids = fx >= fy ? [a, a + 1, b + 1] : [a, b + 1, b],
    weights = fx >= fy ? [1 - fx, fx - fy, fy] : [1 - fy, fx, fy - fx];
  const point = new THREE.Vector3(),
    vertex = new THREE.Vector3(),
    positions = skirt.geometry.attributes.position;
  for (let k = 0; k < 3; k++)
    point.addScaledVector(vertex.fromBufferAttribute(positions, ids[k]), weights[k]);
  return {
    ...hit,
    object: skirt,
    point: skirt.localToWorld(point),
    face: { a: ids[0], b: ids[1], c: ids[2] },
  };
}
// Both panels use the exact same cut edge; no overlapping skirt or projecting lip.
const waistband = new THREE.Mesh(
  grid(skirtColumns, 16, (u, row) => {
    const panel = skirt.geometry.attributes.position,
      index = panel.count - 1 - skirtColumns + Math.round(u * skirtColumns);
    const p = new THREE.Vector3().fromBufferAttribute(panel, index);
    if (row === 0) return p;
    const t = row * 16,
      v = Math.min(1, t / 13),
      turn = Math.min(1, Math.max(0, t - 13));
    const inside = Math.max(0, (t - 14) / 2);
    const z = p.z - dressHull.centerZ,
      r = Math.hypot(p.x, z),
      nx = p.x / r,
      nz = z / r;
    const y = THREE.MathUtils.lerp(p.y, waistbandTop(nx, nz), v) + 0.0025 * turn;
    // The stitched band leaves the last course of the pleat on its tangent.
    // It then curves over the hip and gradually takes up its wearing ease.
    const cut = r - seamThickness,
      below = fittedWaistRadius(p.y - 0.026, nx, nz);
    const continued = cut + ((cut - below) * (y - p.y)) / 0.026;
    const support = fittedWaistRadius(y, nx, nz);
    const alongSeam = THREE.MathUtils.lerp(
      Math.max(waistSupport(y, nx, nz) - 0.003, continued),
      support,
      smooth(0.01, 0.051, y - p.y),
    );
    // The bound top rolls back into its own facing. Keep the air gap where the cut stands off the skin.
    const ease = waistbandEase(nx, nz) * smooth(0, 1, v);
    const thickness = seamThickness + 0.005 * Math.sin(Math.PI * v) ** 2;
    const outer = alongSeam + ease + thickness - 0.006 * turn;
    return new THREE.Vector3(nx * outer, y - 0.032 * inside, dressHull.centerZ + nz * outer);
  }),
  surfaceMaterial(
    common +
      skirtFabric +
      `
void main(){
 float y=min(1.,vUv.y*16./13.);
 float stitch=bell(y,.09,.013)+.58*bell(y,.92,.014);
 vec3 N=normalize(vNormal);
 vec3 dye=tailoredDye(vec2(vUv.x*12.,3.3+y*.38),vec3(.139,.145,.162));
 vec3 cloth=shadeSkirt(dye,vec2(vUv.x,1.+y*.15),N,.69,1.);
 cloth+=.018*stitch*(.65+.35*band(vUv.x*420.));
 cloth*=1.-.18*smoothstep(14./16.,1.,vUv.y);
 gl_FragColor=vec4(cloth,1.);
}`,
    skirtUniforms,
    { side: THREE.DoubleSide },
  ),
);
body.add(waistband);

export { hemAttachment, hemFacing, skirt, updateHemFacing, waistband };
