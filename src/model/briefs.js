import * as THREE from 'three';
import { common, surfaceMaterial } from '../materials/shaders.js';
import { TAU, clamp, gauss, smooth } from '../math.js';
import {
  briefWaist,
  courseAtHeight,
  courseOffset,
  cutHeight,
  inguinalRecess,
  legOpening,
  legRows,
  pelvicSurface,
  saddleAngle,
  saddleEndRow,
  saddleFloor,
  saddleStartRow,
  torsoHeight,
  torsoSection,
} from './anatomy.js';
import { pelvicSaddle, saddleColumns, saddleIntervals, saddleRows, saddleSides } from './pelvis.js';
import { legs } from './stockings.js';
import { edgeTexture } from '../scene/hem-shadow.js';
import { body } from '../scene/renderer.js';

// Sew an opaque fitted brief from the two hip panels, centre joins and a curved gusset.
// Its lowest binding sits above the reflex joint weights. Both sides sample the same
// posed-neutral body surface used by the skin and stocking collision meshes.
const modalBriefs = (() => {
  const rows = 64,
    positions = [],
    uv = [],
    indices = [],
    sides = [],
    edgeLoops = [[], []];
  const edgeAngle = saddleAngle;
  // Equal azimuth steps leave very long diagonals in the narrow back panel.
  // Resolve each section in both angle and height along its curved boundary.
  const angles = [-edgeAngle],
    stations = legOpening.filter(([degrees]) => Math.abs(degrees) <= 135);
  for (let i = 1; i < stations.length; i++) {
    const [from, lo] = stations[i - 1],
      [to, hi] = stations[i];
    const steps = Math.ceil(Math.max((to - from) / 1.6, Math.abs(hi - lo) / 0.009));
    for (let k = 1; k <= steps; k++)
      angles.push(THREE.MathUtils.degToRad(THREE.MathUtils.lerp(from, to, k / steps)));
  }
  const columns = angles.length - 1;
  function vertex(point, course, binding) {
    const id = positions.length / 3;
    positions.push(point.x, point.y, point.z);
    uv.push(course, binding);
    return id;
  }
  function quad(a, b, c, d, flip) {
    if (flip) indices.push(a, d, b, a, c, d);
    else indices.push(a, b, d, a, d, c);
  }
  // Use the rendered triangles as the sewing form. Interpolate the two
  // triangles of each UV cell using exactly the same diagonal as grid().
  function fittedTriangle(geometry, U, V, u, v, ease, welded = false) {
    const col = Math.min(U - 1, Math.floor(u * U)),
      row = Math.min(V - 1, Math.floor(v * V));
    const du = u * U - col,
      dv = v * V - row,
      stride = U + 1,
      k = row * stride + col;
    const tri = du >= dv ? [k, k + 1, k + stride + 1] : [k, k + stride, k + stride + 1];
    const weights = [1 - Math.max(du, dv), Math.abs(du - dv), Math.min(du, dv)];
    const attrs = geometry.attributes,
      p = new THREE.Vector3(),
      n = new THREE.Vector3(),
      q = new THREE.Vector3();
    for (let i = 0; i < 3; i++) {
      p.addScaledVector(q.fromBufferAttribute(attrs.position, tri[i]), weights[i]);
      n.addScaledVector(q.fromBufferAttribute(attrs.normal, tri[i]), weights[i]);
    }
    // At a welded centre the two garment panels must share the sagittal plane.
    if (welded) n.x *= smooth(0.0001, 0.026, Math.abs(p.x));
    return p.addScaledVector(n.normalize(), ease);
  }
  function surface(theta, side, t) {
    const lower = cutHeight(theta),
      upper = briefWaist(theta);
    const y = lower + (upper - lower) * t,
      distance = Math.min(t, 1 - t) * (upper - lower);
    // Short tension folds radiate from the elastic. In the middle of the
    // panels the jersey takes its curvature directly from the sewing form.
    const arc = Math.abs(theta) / edgeAngle;
    const underBand = upper - y;
    const stress = gauss(arc, 0.73, 0.22) * smooth(0.015, 0.065, distance);
    const course = 0.036 + 0.235 * arc ** 2 + 0.013 * side + 0.013 * Math.sin(4.5 * arc + side);
    const ribs = gauss(underBand, course, 0.029) + 0.41 * gauss(underBand, course + 0.07, 0.031);
    const spine = gauss(1 - arc, 0, 0.039) * smooth(0.022, 0.08, distance);
    const backSeam =
      theta < 0
        ? spine * (0.0018 + 0.0009 * Math.cos(underBand * 66) * gauss(underBand, 0.17, 0.11))
        : 0;
    // The top return comes down onto bare skin above the last nylon course.
    const edgeEase = 0.009 + 0.0012 * gauss(distance, 0, 0.011) - 0.0062 * gauss(underBand, 0, 0.011);
    const ease = edgeEase + 0.0026 * (side > 0 ? 1 : 0.73) * stress * ribs + backSeam;
    if (y <= torsoHeight) {
      const u = 0.5 + Math.atan2(side * Math.cos(theta), Math.sin(theta)) / TAU;
      const signed = Math.atan2(Math.sin(theta), Math.cos(theta));
      const leg = legs[side < 0 ? 0 : 1];
      const p = fittedTriangle(
        leg.skin.geometry,
        leg.U,
        leg.V,
        u,
        courseAtHeight(y, courseOffset(signed)),
        ease,
        true,
      );
      // The stitch line stays in contact. Between the elastics, the stretched
      // jersey spans a small part of the underlying hollow.
      p.z += 0.105 * inguinalRecess(p.x, p.y) * smooth(0.02, 0.24, p.z) * smooth(0.006, 0.055, distance);
      return p;
    }
    const a = side * (Math.PI / 2 - (theta * 2) / 3);
    const sample = (az, h) => pelvicSurface(h, Math.sin(az), Math.cos(az), torsoSection(h));
    const p = sample(a, y),
      around = sample(a + 0.001, y).sub(sample(a - 0.001, y));
    const up = sample(a, y + 0.001).sub(sample(a, y - 0.001));
    return p.addScaledVector(around.cross(up).normalize(), ease);
  }
  const pos = (id) => new THREE.Vector3().fromArray(positions, id * 3);
  for (const side of [-1, 1]) {
    const panel = [];
    sides.push(panel);
    for (let j = 0; j <= rows; j++) {
      const row = [],
        t = j / rows;
      panel.push(row);
      for (let i = 0; i <= columns; i++) {
        const theta = angles[i],
          p = surface(theta, side, t);
        const h = briefWaist(theta) - cutHeight(theta);
        row.push(vertex(p, i / columns, Math.min(t, 1 - t) * h));
        if (j && i) quad(panel[j - 1][i - 1], panel[j - 1][i], row[i - 1], row[i], side > 0);
      }
    }
  }
  // Sew over the same transverse arch as the body. The seam allowance
  // follows its normal at the centre and blends into the two fitted rails.
  const across = saddleColumns;
  function saddleRow(l, r, theta, y, binding) {
    const a = pos(l),
      b = pos(r),
      width = a.distanceTo(b),
      row = [l];
    let station;
    if (theta > edgeAngle) {
      station = saddleSides + (saddleIntervals * (theta - edgeAngle)) / (TAU - 2 * edgeAngle);
    } else {
      const course = courseAtHeight(y, courseOffset(theta)) * legRows;
      station =
        theta > 0 ? saddleEndRow - course : saddleSides + saddleIntervals + course - saddleStartRow;
    }
    const v = clamp(station / saddleRows, 0, 1),
      active = smooth(0.0003, 0.022, width);
    const sample = (f) => fittedTriangle(pelvicSaddle.geometry, saddleColumns, saddleRows, f, v, 0.01);
    const left = a.clone().sub(sample(0)),
      right = b.clone().sub(sample(1));
    for (let k = 1; k < across; k++) {
      const f = k / across,
        p = a.clone().lerp(b, f);
      if (active) {
        const skin = sample(f)
          .addScaledVector(left, 1 - smooth(0, 0.32, f))
          .addScaledVector(right, smooth(0.68, 1, f));
        p.lerp(skin, active);
      }
      row.push(vertex(p, f, binding + Math.min(f, 1 - f) * width));
    }
    row.push(r);
    return row;
  }
  function sew(previous, row, flip) {
    for (let k = 0; k < across; k++) quad(previous[k], previous[k + 1], row[k], row[k + 1], flip);
  }
  const joins = [];
  for (const col of [columns, 0]) {
    const strip = [];
    joins.push(strip);
    for (let j = 0; j <= rows; j++) {
      const l = sides[0][j][col],
        r = sides[1][j][col];
      const theta = col ? edgeAngle : -edgeAngle;
      const y = THREE.MathUtils.lerp(cutHeight(theta), briefWaist(theta), j / rows);
      const row = saddleRow(l, r, theta, y, uv[2 * l + 1]);
      strip.push(row);
      if (j) sew(strip[j - 1], row, !col);
    }
  }
  let previous = joins[0][0];
  const underRows = 2 * saddleIntervals;
  for (let j = 1; j <= underRows; j++) {
    const f = j / underRows,
      theta = edgeAngle + (TAU - 2 * edgeAngle) * f;
    let row = joins[1][0];
    if (j < underRows) {
      const l = vertex(surface(theta, -1, 0), 0, 0),
        r = vertex(surface(theta, 1, 0), 1, 0);
      row = saddleRow(l, r, theta, saddleFloor(f), 0);
      edgeLoops[0].push([row[0], row[1]]);
      edgeLoops[1].push([row[across], row[across - 1]]);
    }
    sew(previous, row, true);
    previous = row;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  const normals = g.attributes.normal,
    nl = new THREE.Vector3(),
    nr = new THREE.Vector3();
  // At the bifurcation the centre strip tapers to zero. Transfer its
  // tangent frame from the two neighbouring panels to avoid a pinched normal
  // where triangles of very different areas share the stitch.
  const n = new THREE.Vector3();
  for (let k = 0; k < joins.length; k++)
    for (let j = 0; j <= rows; j++) {
      const row = joins[k][j],
        col = k ? 2 : columns - 2;
      nl.fromBufferAttribute(normals, sides[0][j][col]);
      nr.fromBufferAttribute(normals, sides[1][j][col]);
      const spread = smooth(0.0001, 0.072, pos(row[0]).distanceTo(pos(row[across])));
      for (let i = 0; i <= across; i++) {
        n.copy(nl)
          .lerp(nr, 0.5 + (i / across - 0.5) * spread)
          .normalize();
        const local = new THREE.Vector3().fromBufferAttribute(normals, row[i]);
        n.lerp(local, spread).normalize();
        normals.setXYZ(row[i], n.x, n.y, n.z);
      }
    }
  // The knit spans the join as one piece. Average triangle normals by
  // area over a physical neighbourhood, including across chart seams.
  // UV rows become very narrow here and would otherwise stamp a line across
  // the curved cloth where the two charts have different vertex densities.
  const cells = new Map(),
    radius = 0.054,
    faces = g.index.array;
  const key = (x, y, z) => (x + 22) * 65536 + (y + 12) * 256 + z + 32;
  const cell = (x) => Math.floor(x / radius);
  for (let i = 0; i < faces.length; i += 3) {
    const a = pos(faces[i]),
      b = pos(faces[i + 1]),
      c = pos(faces[i + 2]);
    const center = a
      .clone()
      .add(b)
      .add(c)
      .multiplyScalar(1 / 3);
    if (Math.abs(center.x) > 0.32 || center.y > 3.66) continue;
    const normal = b.sub(a).cross(c.sub(a));
    if (normal.lengthSq() < 1e-16) continue;
    const id = key(cell(center.x), cell(center.y), cell(center.z));
    if (!cells.has(id)) cells.set(id, []);
    cells.get(id).push({ center, normal });
  }
  for (let i = 0; i < normals.count; i++) {
    const p = pos(i),
      weight = (1 - smooth(0.19, 0.27, Math.abs(p.x))) * (1 - smooth(3.52, 3.6, p.y));
    if (!weight) continue;
    const x = cell(p.x),
      y = cell(p.y),
      z = cell(p.z),
      mean = new THREE.Vector3();
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const bin = cells.get(key(x + dx, y + dy, z + dz));
          if (!bin) continue;
          for (const face of bin) {
            const w = 1 - p.distanceToSquared(face.center) / (radius * radius);
            if (w > 0) mean.addScaledVector(face.normal, w * w);
          }
        }
    if (mean.lengthSq() > 1e-16) {
      n.fromBufferAttribute(normals, i).lerp(mean.normalize(), weight).normalize();
      normals.setXYZ(i, n.x, n.y, n.z);
    }
  }
  // Each opening has a turned edge with a rounded outside and an inset
  // return. The cross section is in model units, independent of panel width.
  function bind(route, width, legOpening = false) {
    const ring = [];
    for (const item of route) {
      if (!ring.length || pos(item[0]).distanceToSquared(pos(ring.at(-1)[0])) > 1e-7) ring.push(item);
    }
    if (pos(ring.at(-1)[0]).distanceToSquared(pos(ring[0][0])) < 1e-7) ring.pop();
    const profile = [
      [-0.1, -0.12],
      [-0.15, 0.03],
      [-0.05, 0.19],
      [0.14, 0.26],
      [0.57, 0.21],
      [0.89, 0.13],
      [1.03, -0.05],
    ];
    const first = positions.length / 3;
    // The entire turn follows one winding. Near a vertical leg opening the
    // next grid row is almost tangent to the edge and cannot define its side.
    let orientation = 0;
    const frames = ring.map(([id, inside], i) => {
      const p = pos(id),
        N = new THREE.Vector3().fromBufferAttribute(normals, id).normalize();
      const chord = pos(ring[(i + 1) % ring.length][0]).sub(
        pos(ring[(i + ring.length - 1) % ring.length][0]),
      );
      const inward = N.clone().cross(chord);
      orientation += inward.dot(pos(inside).sub(p).normalize());
      return { p, N, inward: inward.normalize() };
    });
    const flip = orientation < 0;
    for (let i = 0; i < ring.length; i++) {
      const id = ring[i][0],
        { p, N, inward } = frames[i];
      if (flip) inward.negate();
      const w = legOpening ? width * (0.35 + 0.65 * smooth(3.2, 3.46, p.y)) : width;
      for (let j = 0; j < profile.length; j++) {
        const [u, h] = profile[j];
        vertex(
          p
            .clone()
            .addScaledVector(inward, w * u)
            .addScaledVector(N, w * h),
          uv[id * 2],
          Math.max(0, u) * w,
        );
        if (j) {
          const k = first + i * profile.length + j - 1,
            next = first + ((i + 1) % ring.length) * profile.length + j - 1;
          quad(k, next, k + 1, next + 1, flip);
        }
      }
    }
  }
  const waistEdge = (panel) => panel[rows].map((id, i) => [id, panel[rows - 1][i]]);
  const centerTop = (strip) => strip[rows].map((id, i) => [id, strip[rows - 1][i]]);
  bind(
    [
      ...waistEdge(sides[0]),
      ...centerTop(joins[0]),
      ...waistEdge(sides[1]).reverse(),
      ...centerTop(joins[1]).reverse(),
    ],
    0.021,
  );
  for (let i = 0; i < sides.length; i++) {
    const panel = sides[i],
      legEdge = panel[0].map((id, k) => [id, panel[1][k]]);
    bind(legEdge.concat(edgeLoops[i]), 0.012, true);
  }
  const clothNormals = normals.array.slice();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  g.attributes.normal.array.set(clothNormals);
  return new THREE.Mesh(
    g,
    surfaceMaterial(
      common +
        `
 void main(){
  vec3 N=normalize(vNormal),V=sightLine();
  if(dot(N,V)<0.)N=-N;
  // Follow the knitting courses around the pelvis, including at the side
  // straps. Filter individual loops as soon as they shrink below a pixel.
  float az=atan(vLocal.x,vLocal.z+.052)/tau;
  vec2 yarn=vec2(az*708.,vLocal.y*297.);
  float wale=band(yarn.x+.19*cos(tau*yarn.y));
  float course=band(yarn.y+.23*cos(tau*yarn.x));
  float fiber=.60*wale+.40*course;
  vec2 tex=vec2(az*150.,vLocal.y*46.);
  float marl=.55*(noise(tex*vec2(2.,4.))-.5)+.45*(noise(tex*vec2(1.5,11.))-.5);
  vec3 T=normalize(vec3(N.z,0.,-N.x)+vec3(.0001)),B=normalize(cross(N,T));
  N=normalize(N+.048*wale*T+.030*course*B);
  float binding=1.-smoothstep(.010,.019,vUv.y);
  float stitch=bell(vUv.y,.0125,.0017)*(.5+.5*band(az*390.+vLocal.y*210.));
  // Dusty lilac sampled on the diffusely lit front panel of the reference.
  vec3 dye=vec3(.794,.676,.819)*(.98+.038*marl+.021*fiber-.031*binding);
  dye+=binding*vec3(.013,.010,.022);
  vec3 K=normalize(vec3(-.81,.70,.65)),S=normalize(vec3(.67,.58,-.84));
  float key=smoothstep(-.35,.90,dot(N,K));
  float fill=smoothstep(-.18,.94,dot(N,S));
  // Modal has a broad diffuse response. The leg openings turn into the
  // occluded underside over a longer arc than the small elastic highlight.
  vec3 color=dye*(.47+.54*key+.34*fill);
  float nv=clamp(dot(N,V),0.,1.);
  float silk=.60*pow(max(dot(N,normalize(K+V)),0.),18.)+.35*pow(max(dot(N,normalize(S+V)),0.),13.);
  color+=vec3(.116,.113,.109)*silk+.033*pow(1.-nv,2.5)*(.28+.72*max(key,fill));
  color+=(.023*fiber+.017*marl)*(.55+.45*key)+.032*stitch;
  float enclosure=bell(vLocal.x,0.,.16)*(1.-smoothstep(3.12,3.46,vLocal.y));
  color*=1.-.25*enclosure*(.33+.67*smoothstep(-.2,.87,-N.y));
  color*=1.-.30*seatCavity(vLocal);
  gl_FragColor=vec4(color*hemLight(vLocal),1.);
 }`,
      { edgeTexture: { value: edgeTexture } },
      { side: THREE.DoubleSide, transparent: false, depthWrite: true },
    ),
  );
})();
body.add(modalBriefs);

export { modalBriefs };
