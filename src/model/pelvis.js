import * as THREE from 'three';
import { common, skinLayers, surfaceMaterial, torsoLight } from '../materials/shaders.js';
import { skinUniforms } from '../materials/skin.js';
import { TAU } from '../math.js';
import {
  abdomenAzimuth,
  acrossSaddle,
  courseHeight,
  courseOffset,
  legColumns,
  legRows,
  lowerAbdomenY,
  pelvicSurface,
  saddleAngle,
  saddleEndRow,
  saddleFloor,
  saddleSection,
  saddleStartRow,
  torsoHeight,
  torsoSection,
} from './anatomy.js';
import { grid } from './geometry.js';
import { edgeTexture } from '../scene/hem-shadow.js';
import { body } from '../scene/renderer.js';

// End on precisely the first abdominal ring, with a continuous material and no overlapping faces.
const yoke = new THREE.Mesh(
  grid(168, 22, (u, v) => {
    const y = torsoHeight + (lowerAbdomenY - torsoHeight) * v;
    const a = THREE.MathUtils.lerp((u - 0.5) * TAU, abdomenAzimuth(u), v);
    return pelvicSurface(y, Math.sin(a), Math.cos(a), torsoSection(y));
  }),
  surfaceMaterial(
    common +
      skinLayers +
      torsoLight +
      `
void main(){
 vec3 N=normalize(vNormal);
 SkinLayer skin=pelvicSkin(N);
 vec3 color=lightTorso(illuminateSkin(skin,0.,1.),skin.normal);
 if(vLocal.y>3.93){
  SkinLayer waist=sampleSkin(N,.04,.22,0.);
  color=mix(color,lightTorso(illuminateSkin(waist,0.,1.),waist.normal),smoothstep(3.93,4.00,vLocal.y));
 }
 gl_FragColor=vec4(color*hemLight(vLocal),1.);
}`,
    { ...skinUniforms(5, 0.51, 0.31), edgeTexture: { value: edgeTexture } },
  ),
);
for (let j = 0; j <= 22; j++)
  for (let i = 0; i <= 168; i++) {
    const u = i / 168,
      v = j / 22,
      a = THREE.MathUtils.lerp((u - 0.5) * TAU, abdomenAzimuth(u), v);
    yoke.geometry.attributes.uv.setX(j * 169 + i, 0.5 + a / TAU);
  }
body.add(yoke);

const saddleColumns = 16,
  saddleIntervals = legColumns / 4,
  saddleSides = saddleEndRow - saddleStartRow;
const saddleRows = saddleIntervals + 2 * saddleSides;
const pelvicSaddle = (() => {
  const sections = [];
  for (let j = saddleEndRow; j > saddleStartRow; j--) {
    sections.push(
      saddleSection(saddleAngle, courseHeight((j * torsoHeight) / legRows, courseOffset(saddleAngle))),
    );
  }
  for (let j = 0; j <= saddleIntervals; j++) {
    const f = j / saddleIntervals;
    sections.push(saddleSection(saddleAngle + (TAU - 2 * saddleAngle) * f, saddleFloor(f)));
  }
  for (let j = saddleStartRow + 1; j <= saddleEndRow; j++) {
    sections.push(
      saddleSection(-saddleAngle, courseHeight((j * torsoHeight) / legRows, courseOffset(-saddleAngle))),
    );
  }
  const g = grid(saddleColumns, saddleRows, (u, v) => {
    const s = sections[Math.round(v * (sections.length - 1))],
      p = s.a.clone().lerp(s.b, u),
      h = acrossSaddle(s, u);
    p.y += s.ny * h;
    p.z += s.nz * h;
    return p;
  });
  // Along this chart increasing v runs from the front towards the underside.
  const idx = g.index.array;
  for (let k = 0; k < idx.length; k += 3) {
    const i = idx[k + 1];
    idx[k + 1] = idx[k + 2];
    idx[k + 2] = i;
  }
  g.computeVertexNormals();
  return new THREE.Mesh(g, yoke.material);
})();
body.add(pelvicSaddle);

export { pelvicSaddle, saddleColumns, saddleIntervals, saddleRows, saddleSides, yoke };
