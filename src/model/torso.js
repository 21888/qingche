import * as THREE from 'three';
import { common, skinLayers, surfaceMaterial, torsoLight, vertexShader } from '../materials/shaders.js';
import { skinUniforms } from '../materials/skin.js';
import { TAU, gauss, smooth } from '../math.js';
import { abdomenAzimuth, lowerAbdomenY, navelHeight, torsoMeshTop, torsoSection } from './anatomy.js';
import { grid } from './geometry.js';
import { dressHull, waistbandTop } from './skirt-fit.js';
import { edgeTexture } from '../scene/hem-shadow.js';
import { body } from '../scene/renderer.js';

// Concentrate the front topology around the navel within the cropped torso.
function abdomenChart(u, v) {
  const az = abdomenAzimuth(u);
  const below = navelHeight - 0.095,
    above = navelHeight + 0.115;
  let y;
  if (v < 0.23) y = THREE.MathUtils.lerp(lowerAbdomenY, below, v / 0.23);
  else if (v < 0.64) y = THREE.MathUtils.lerp(below, above, (v - 0.23) / 0.41);
  else y = THREE.MathUtils.lerp(above, torsoMeshTop, (v - 0.64) / 0.36);
  return [az, y];
}
const abdomenColumns = 168,
  abdomenRows = 100;
const abdomenGeometry = grid(abdomenColumns, abdomenRows, (u, v) => {
  const [a, y] = abdomenChart(u, v),
    sn = Math.sin(a),
    cs = Math.cos(a);
  const { width, front: anterior, back } = torsoSection(y);
  const x = width * sn,
    pz = 0.5 * (anterior + back + (anterior - back) * cs),
    dy = y - navelHeight,
    dx = x - 0.085 * dy;
  const front = smooth(0.06, 0.89, cs),
    relief = smooth(lowerAbdomenY, navelHeight + 0.06, y);
  const ax = Math.abs(x),
    rise = smooth(-0.115, 0.755, dy),
    belly = gauss(dy, 0.315, 0.48);
  const rectus = 0.025 * gauss(ax, 0.12 + 0.052 * rise, 0.125 + 0.03 * rise) * belly;
  const midline = 0.0065 * gauss(x, 0.004 * Math.sin(5 * y), 0.043) * gauss(dy, 0.365, 0.37);
  const tendinous = 0.007 * gauss(dy, 0.475 + 0.13 * ax, 0.04) * gauss(ax, 0.16, 0.12);
  const oblique = 0.021 * gauss(ax, 0.34 + 0.12 * rise, 0.128) * gauss(dy, 0.275, 0.39);
  const furrow = 0.009 * gauss(ax, 0.265 + 0.074 * rise, 0.06) * gauss(dy, 0.325, 0.35);
  const abdominalPlane =
    0.016 * gauss(dy, 0.025, 0.29) * gauss(x, 0, 0.28) + rectus - midline - tendinous + oblique - furrow;
  const pocketWidth = 0.015 + 0.008 * smooth(-0.026, 0.021, dy);
  const hollow =
    0.026 * gauss(dx, 0, 0.032) * gauss(dy, 0, 0.049) +
    0.023 * gauss(dx, 0, pocketWidth) * Math.exp(-Math.pow((dy - 0.005) / 0.029, 4));
  const lidY = 0.026 - 0.009 * (dx / 0.03) ** 2 + 0.07 * dx;
  const hood = 0.01 * gauss(dx, 0.001, 0.031) * gauss(dy, lidY, 0.0085);
  const lowerFold = 0.01 * gauss(dx, -0.002, 0.012) * gauss(dy, -0.014, 0.014);
  return new THREE.Vector3(x, y, pz + front * (relief * abdominalPlane - hollow + hood + lowerFold));
});
// Retain metric texture density through the locally refined navel topology.
const bellyUv = abdomenGeometry.attributes.uv,
  bellyPosition = abdomenGeometry.attributes.position;
const contactDistance = new Float32Array(bellyUv.count);
for (let j = 0; j <= abdomenRows; j++)
  for (let i = 0; i <= abdomenColumns; i++) {
    const [az, y] = abdomenChart(i / abdomenColumns, j / abdomenRows);
    const id = j * (abdomenColumns + 1) + i,
      x = bellyPosition.getX(id),
      z = bellyPosition.getZ(id) - dressHull.centerZ;
    const radius = Math.hypot(x, z),
      nx = x / radius,
      nz = z / radius,
      top = waistbandTop(nx, nz);
    contactDistance[id] = bellyPosition.getY(id) - top;
    bellyUv.setXY(id, 0.5 + az / TAU, (y - lowerAbdomenY) / 1.72);
  }
abdomenGeometry.setAttribute('heightAboveBand', new THREE.BufferAttribute(contactDistance, 1));
const upperBody = new THREE.Mesh(
  abdomenGeometry,
  surfaceMaterial(
    common +
      skinLayers +
      torsoLight +
      `
uniform float navelY;
varying float beltDistance;
void main(){
 vec3 N=normalize(vNormal);
 float angle=(vUv.x-.5)*tau,front=smoothstep(.20,.90,cos(angle));
 float dy=vLocal.y-navelY,dx=vLocal.x-.085*dy;
 float hollow=bell(dx,0.,.021)*bell(dy,.004,.031)*front;
 float lidY=.026-.009*(dx/.030)*(dx/.030)+.07*dx;
 float innerFold=bell(dx,.001,.022)*bell(dy,lidY-.010,.0065)*front;
 float warmth=.13*front*bell(dy,.005,.27)+.26*hollow-.15*(1.-front);
 float golden=.15+.32*abs(sin(angle))+.16*bell(dy,-.115,.12);
 SkinLayer skin=sampleSkin(N,warmth,golden,-.016);
 skin.color-=vec3(.034,.056,.049)*hollow;
 vec3 color=illuminateSkin(skin,0.,1.-.26*hollow-.18*innerFold);
 float underCloth=mix(hemLight(vLocal),1.,smoothstep(-.072,-.008,beltDistance));
 gl_FragColor=vec4(lightTorso(color,skin.normal)*underCloth,1.);
}`,
    {
      ...skinUniforms(5, 0.51, 0.31),
      edgeTexture: { value: edgeTexture },
      navelY: { value: navelHeight },
    },
  ),
);
upperBody.material.vertexShader =
  'attribute float heightAboveBand; varying float beltDistance;\n' +
  vertexShader.replace('vUv=uv;', 'vUv=uv; beltDistance=heightAboveBand;');
body.add(upperBody);

export { upperBody };
