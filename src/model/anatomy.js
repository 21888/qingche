import * as THREE from 'three';
import { TAU, clamp, curveSlopes, gauss, sampleCurve, smooth } from '../math.js';

const torsoHeight = 3.92;

// Sagittal landmarks specify the complete anterior and posterior contours.
// The kneecap is already included in the front contour. All layers share this profile.
const profile = [
  // height, half width, front, horizontal centre, back
  [0, 0.15, 0.095, 0.54, -0.245],
  [0.22, 0.154, 0.101, 0.538, -0.258],
  [0.48, 0.184, 0.142, 0.528, -0.273],
  [0.69, 0.228, 0.195, 0.502, -0.307],
  [0.87, 0.253, 0.222, 0.466, -0.326],
  [1.08, 0.25, 0.241, 0.422, -0.313],
  [1.37, 0.227, 0.265, 0.375, -0.258],
  [1.5, 0.224, 0.291, 0.353, -0.22],
  [1.62, 0.232, 0.311, 0.343, -0.202],
  [1.71, 0.236, 0.313, 0.345, -0.202],
  [1.83, 0.241, 0.311, 0.35, -0.212],
  [2.0, 0.26, 0.328, 0.363, -0.234],
  [2.26, 0.298, 0.367, 0.382, -0.261],
  [2.54, 0.346, 0.396, 0.401, -0.315],
  [2.79, 0.389, 0.409, 0.421, -0.39],
  [3.03, 0.424, 0.413, 0.427, -0.453],
  [3.24, 0.435, 0.41, 0.425, -0.498],
  [3.42, 0.424, 0.401, 0.422, -0.508],
  [3.65, 0.405, 0.386, 0.414, -0.468],
  [3.92, 0.38, 0.35, 0.4, -0.45],
];

const slopes = curveSlopes(profile);
function sampleProfile(y, k) {
  return sampleCurve(profile, slopes, y, k);
}

// In the front reference the navel and the top of the thigh gap are
// 172 pixels apart at a hip width of 295 pixels. Fit the waist around that
// landmark, keeping the lower pelvis, thigh roots and knees in place.
const navelHeight = 4.187,
  lowerAbdomenY = 4.004,
  dressCenterZ = -0.048;
// The reference frame contains about one tenth of a hip width above the
// navel. The final ring provides a small allowance at tilted camera angles.
const torsoFrameTop = navelHeight + 0.17,
  torsoMeshTop = torsoFrameTop + 0.038;
const skirtFrontWaist = navelHeight - 0.149,
  skirtSeamY = skirtFrontWaist - 0.145;
// Continuous front and back contours from the gluteal fold to the abdomen.
// The skin, garment and collision fit share these landmarks and tangents.
const torsoSections = [
  [2.86, 0.852, 0.409, -0.45],
  [2.98, 0.867, 0.411, -0.507],
  [3.12, 0.878, 0.411, -0.567],
  [3.26, 0.876, 0.41, -0.612],
  [3.39, 0.861, 0.407, -0.633],
  [3.51, 0.839, 0.407, -0.632],
  [3.65, 0.798, 0.413, -0.597],
  [3.8, 0.745, 0.427, -0.545],
  [3.92, 0.7, 0.436, -0.456],
  [4.01, 0.652, 0.432, -0.365],
  [4.115, 0.602, 0.417, -0.308],
  [navelHeight, 0.566, 0.405, -0.291],
  [4.32, 0.521, 0.389, -0.286],
  [torsoMeshTop, 0.515, 0.385, -0.29],
];
const torsoSlopes = curveSlopes(torsoSections);
function torsoSection(y) {
  return {
    width: sampleCurve(torsoSections, torsoSlopes, y, 1),
    front: sampleCurve(torsoSections, torsoSlopes, y, 2),
    back: sampleCurve(torsoSections, torsoSlopes, y, 3),
  };
}
function glutealFold(ax) {
  return 3.008 + 0.72 * (ax - 0.275) ** 2 + 0.035 * gauss(ax, 0, 0.11);
}
function pelvicSurface(y, sn, cs, section) {
  const x = section.width * sn,
    ax = Math.abs(x),
    mid = 0.5 * (section.front + section.back);
  const depth = 0.5 * (section.front - section.back);
  const front = Math.max(0, cs),
    back = Math.max(0, -cs);
  const shaped = 1 - smooth(3.8, 3.975, y);
  // Two broad volumes flow down and out from the sacrum, then turn under
  // towards the hamstrings. Their medial border fades before the lumbar curve.
  const height = glutealFold(ax);
  const seat = gauss(y, 3.38, 0.52) * smooth(height - 0.18, height + 0.14, y);
  const cheek = 0.048 * gauss(ax, 0.34, 0.32) * seat;
  const groove =
    (0.148 * gauss(y, 3.31, 0.36) + 0.041 * gauss(y, 3.65, 0.33)) *
    gauss(x, 0, 0.096 + 0.055 * smooth(3.3, 3.87, y));
  const sacrum =
    0.023 * gauss(y, 3.99, 0.24) * gauss(x, 0, 0.091) +
    0.008 * gauss(y, 3.91, 0.18) * gauss(ax, 0.245, 0.11);
  const backArc = Math.pow(back, 1 - 0.27 * shaped);
  // A shallow lower belly meets the hip along two soft oblique planes.
  const belly =
    0.03 * gauss(x, 0, 0.39) * gauss(y, 3.86, 0.33) + 0.012 * gauss(x, 0, 0.3) * gauss(y, 3.54, 0.25);
  const iliac = 0.023 * gauss(ax, 0.55, 0.155) * gauss(y, 4.0, 0.25);

  return new THREE.Vector3(
    x,
    y,
    mid +
      depth * (front - backArc) +
      shaped * ((groove + sacrum - cheek) * back + (belly + iliac) * front),
  );
}
// Exterior thigh charts turn into the left and right halves of the pelvis.
// The interior sector of each tube ends at the seam of the common saddle.
const mergedPelvis = 3.68;
const legColumns = 128,
  legRows = 140;
const saddleStartRow = Math.round((3.18 / torsoHeight) * legRows),
  saddleEndRow = Math.ceil((3.42 / torsoHeight) * legRows);
const weldedHeight = (saddleEndRow * torsoHeight) / legRows;
function halfPelvis(y, side, s, c) {
  const section = torsoSection(y),
    theta = Math.atan2(c, side * s);
  if (Math.abs(theta) <= 0.75 * Math.PI + 1e-8) {
    const phi = (theta * 2) / 3;
    return pelvicSurface(y, side * Math.cos(phi), Math.sin(phi), section);
  }
  const z = pelvicSurface(y, 0, -1, section).z;
  const anterior = pelvicSurface(y, 0, 1, section).z;
  return new THREE.Vector3(0, y, z + (anterior - z) * clamp(0.5 + c / Math.SQRT2, 0, 1));
}

function stanceHeight(y, side) {
  return side < 0 ? 0.018 * (1 - smooth(2.76, 3.19, y)) : 0;
}
// Rest-space inguinal crease. Follow the curved junction from the inner
// thigh toward the iliac crest and die away before the lateral silhouette.
function inguinalRecess(x, y) {
  const ax = Math.abs(x),
    height = 3.14 + 1.34 * ax - 0.52 * ax * ax;
  const reach = smooth(0.042, 0.17, ax) * (1 - smooth(0.53, 0.76, ax));
  const width = 0.08 + 0.044 * ax;
  return 0.048 * reach * gauss(y, height, width) * (1 - smooth(3.83, 3.916, y));
}
// Inner-thigh sections from the front and rear views. The adductors
// come closest below the gusset. Behind it the seat wraps further inward.
const thighArch = [
  [2.48, 0.082, 0.177, 0.175],
  [2.7, 0.057, 0.153, 0.146],
  [2.87, 0.045, 0.137, 0.122],
  [2.99, 0.044, 0.124, 0.096],
  [3.09, 0.048, 0.111, 0.068],
  [3.145, 0.054, 0.103, 0.049],
  [3.185, 0.055, 0.091, 0.037],
  [3.23, 0.045, 0.078, 0.033],
  [3.27, 0.031, 0.066, 0.027],
  [3.32, 0.016, 0.049, 0.02],
  [3.37, 0.005, 0.029, 0.013],
  [3.42, 0, 0, 0],
];
const archSlopes = curveSlopes(thighArch);
function adductorWidth(y, medial, c) {
  const gap = sampleCurve(thighArch, archSlopes, y, 1);
  const rail = sampleCurve(thighArch, archSlopes, y, c >= 0 ? 2 : 3);
  const q = (1 - medial) / (1 - Math.SQRT1_2);
  return gap + (rail - gap) * q + 0.075 * Math.max(0, q - 1) ** 2;
}
function legCenter(y, side) {
  const bend = gauss(y, 1.6, 0.7);
  // In the unloaded pose the knee tracks over the foot, under its own hip.
  const support =
    0.407 +
    0.063 * (1 - smooth(0.32, 1.64, y)) -
    0.044 * gauss(y, 1.63, 0.56) +
    0.022 * smooth(2.1, 3.23, y);
  return {
    x: side * support + (side < 0 ? 0.009 * bend : 0),
    z:
      0.5 * (sampleProfile(y, 2) + sampleProfile(y, 4)) +
      (side < 0 ? -0.085 + 0.01 * bend : 0.018) * (1 - smooth(2.53, 3.09, y)),
  };
}
function halfDepth(y) {
  return 0.5 * (sampleProfile(y, 2) - sampleProfile(y, 4));
}
function thighSurface(u, v, side) {
  const y = v * torsoHeight,
    a = (u - 0.5) * TAU,
    s = Math.sin(a),
    c = Math.cos(a),
    medial = -s * side;
  const rx = sampleProfile(y, 1),
    rz = halfDepth(y),
    center = legCenter(y, side);
  // Shape the surfaces beside the patella, preserving the measured centre silhouette.
  const anterior = Math.max(0, c),
    posterior = Math.max(0, -c);
  const joint = side < 0 ? 1.59 : 1.63;
  // A broad superior face narrows to the inferior pole. Hollowing its flanks
  // defines the bone in three-quarter view with only a small silhouette change.
  const height = (y - joint) / 0.157;
  const halfFace = 0.28 + 0.29 * smooth(-0.95, 0.62, height);
  const capRadius = Math.hypot((medial - 0.055) / halfFace, height + 0.1 * medial);
  const facet = 0.027 * Math.exp(-Math.pow(capRadius, 2.4));
  const recess =
    0.018 * gauss(y, joint - 0.1, 0.115) * gauss(medial, -0.5, 0.31) +
    0.012 * gauss(y, joint - 0.05, 0.14) * gauss(medial, 0.56, 0.28);
  const quad = 0.036 * gauss(y, joint + 0.21 + 0.065 * medial, 0.19) * gauss(medial, 0.59, 0.41);
  const tibialRidge = 0.013 * gauss(y, joint - 0.25, 0.23) * gauss(medial, 0.065, 0.32);
  const thighPlane = 0.014 * gauss(y, 2.39, 0.39) * gauss(medial, -0.25, 0.44);
  const tendon = 0.01 * gauss(y, 1.44, 0.17) * s * s;
  // Carry each calf head around the flank at the same height as its posterior volume.
  // The planted leg has a firmer medial belly than the leg set back in the stance.
  const innerCalf = (side > 0 ? 0.039 : 0.030) * gauss(y, joint - 0.79, 0.32);
  const outerCalf = (side > 0 ? 0.024 : 0.021) * gauss(y, joint - 0.52, 0.27);
  const calfHeads = innerCalf * gauss(medial, 0.5, 0.45) + outerCalf * gauss(medial, -0.43, 0.43);
  const hamstrings =
    0.016 *
    gauss(y, joint + 0.1, 0.25) *
    (gauss(medial, -0.58, 0.21) + 0.78 * gauss(medial, 0.58, 0.19));
  const popliteal = 0.022 * gauss(y, joint - 0.025 + 0.038 * medial, 0.18) * gauss(medial, 0.03, 0.66);
  const calf = 0.8 * (innerCalf * Math.max(0, medial) + outerCalf * Math.max(0, -medial));
  const condyle = (0.014 + 0.01 * medial) * gauss(y, joint + 0.015 - 0.035 * medial, 0.15) * medial * medial;
  const point = new THREE.Vector3(
    center.x + (rx + calf + condyle) * s,
    y + stanceHeight(y, side),
    center.z +
      rz * c +
      (facet + quad + tibialRidge + thighPlane - recess - tendon) * anterior +
      (popliteal - hamstrings - calfHeads) * posterior,
  );
  if (y > 2.86) {
    const upper = halfPelvis(y, side, s, c);
    const blend = smooth(2.86, mergedPelvis, y);
    // The medial wall first joins at the saddle between the thighs. The
    // anterior and posterior ends of that join rise into the pelvis.
    const saddle =
      3.255 +
      0.016 * Math.min(1, Math.abs(c) / Math.SQRT1_2) -
      (0.036 + 0.033 * posterior) * smooth(0.5, 0.71, medial) * smooth(0.12, 0.65, Math.abs(c));
    const medialJoin = smooth(saddle - 0.139, saddle, y) * smooth(0.51, 0.705, medial);
    point.y += (y - point.y) * medialJoin;
    point.x += (upper.x - point.x) * blend;
    const toSeat = smooth(2.87, 3.44, y),
      toBelly = smooth(2.86, 3.57, y);
    const depthBlend = THREE.MathUtils.lerp(toBelly, toSeat, posterior);
    point.z += (upper.z - point.z) * (depthBlend + (1 - depthBlend) * medialJoin);
    // The underside turns forward into the back of the thigh, rounding off
    // laterally before the gluteal fold reaches the silhouette.
    point.z -= 0.023 * gauss(y, 3.16, 0.161) * posterior;
    // The upper quadriceps forms a single broad plane beneath the inguinal line.
    const upperVolume = smooth(2.74, 3.14, y) * (1 - smooth(3.31, 3.67, y));
    point.z += 0.009 * upperVolume * gauss(medial, 0.1, 0.82) * anterior;
    if (y < 3.918) {
      const front = smooth(0.015, 0.24, point.z);
      const apron = 0.018 * gauss(point.x, 0, 0.29) * gauss(y, 3.64, 0.21);
      const underturn = 0.029 * gauss(point.x, 0, 0.23) * gauss(y, 3.255, 0.119);
      point.z += front * (0.62 * apron - underturn) * (1 - smooth(3.81, 3.916, y));
    }
  }
  if (medial > 0.42 && y > 2.48 && y < mergedPelvis) {
    const influence = smooth(2.48, 2.71, y) * smooth(0.42, Math.SQRT1_2 - 1e-8, medial);
    const inner = side * adductorWidth(y, medial, c);
    const upperX = halfPelvis(y, side, s, c).x;
    const target = THREE.MathUtils.lerp(inner, upperX, smooth(3.27, weldedHeight, y));
    point.x += influence * (target - point.x);
  }

  if (y > 2.96 && y < 3.62) {
    // Recess the junction behind the adductors in front and the rounded seat
    // in back. The outer hip and the sagittal side silhouette stay on their rails.
    const turn = smooth(2.96, 3.13, y) * (1 - smooth(3.15, 3.61, y));
    const inner = gauss(point.x, 0, 0.19);
    point.z -= (point.z + 0.034) * turn * inner * 0.33;
  }

  return point;
}
const saddleAngle = 0.75 * Math.PI;
// The leg opening is a single periodic spline. Sharing the endpoint slopes
// lets the lower front roll under and up the back without a crease at either join.
const legOpening = [
  [-180, 3.154],
  [-163, 3.158],
  [-151, 3.168],
  [-142, 3.186],
  [-135, 3.211],
  [-132.5, 3.244],
  [-132.36, 3.32],
  [-131.75, 3.428],
  [-131.3, 3.485],
  [-130.25, 3.532],
  [-128.7, 3.57],
  [-125.3, 3.64],
  [-120.5, 3.7],
  [-114.5, 3.75],
  [-103.8, 3.8],
  [-90, 3.84],
  [-76.6, 3.86],
  [-48, 3.881],
  [-22, 3.887],
  [0, 3.879],
  [24, 3.862],
  [42.5, 3.838],
  [53.6, 3.8],
  [70.1, 3.75],
  [83, 3.7],
  [93.8, 3.64],
  [105.3, 3.55],
  [115, 3.44],
  [120.2, 3.345],
  [123.9, 3.29],
  [128, 3.245],
  [135, 3.211],
  [143, 3.178],
  [154, 3.162],
  [168, 3.155],
  [180, 3.154],
];
const openingSlopes = curveSlopes(legOpening);
openingSlopes[0][1] = openingSlopes.at(-1)[1] = 0;
function cutHeight(theta) {
  return sampleCurve(
    legOpening,
    openingSlopes,
    THREE.MathUtils.radToDeg(Math.atan2(Math.sin(theta), Math.cos(theta))),
    1,
  );
}
function saddleFloor(f) {
  return cutHeight(saddleAngle + (TAU - 2 * saddleAngle) * f);
}
// One grid course follows the actual U-shaped join. This allows the
// invisible medial faces above it to be removed with an exact shared edge.
const saddleCourse = (saddleStartRow * torsoHeight) / legRows;
function courseOffset(theta) {
  const angle = Math.abs(theta),
    end = Math.sign(theta) * saddleAngle;
  return (
    smooth(saddleAngle - 0.3, saddleAngle, angle) *
    (cutHeight(angle < saddleAngle ? end : theta) - saddleCourse)
  );
}
function courseHeight(h, offset) {
  return h + offset * (1 - smooth(0, 0.19, Math.abs(h - saddleCourse)));
}
function courseAtHeight(y, offset) {
  if (!offset || Math.abs(y - saddleCourse) >= 0.19) return y / torsoHeight;
  let h = y;
  for (let i = 0; i < 5; i++) h += y - courseHeight(h, offset);
  return h / torsoHeight;
}
function legAzimuth(u, side) {
  const a = (u - 0.5) * TAU;
  return Math.atan2(Math.cos(a), side * Math.sin(a));
}

// Fair the junction in sagittal sections. A ray from inside the pelvis
// meets the old construction rail once; its offset to an elliptic arc
// gives a shared displacement for the skin, hosiery and sewing surface.
// Carry it into neighbouring vertices so the flanks keep their volume.
const archCenterY = 3.55,
  archCenterZ = -0.035,
  archSamples = 256;
const archOffsets = (() => {
  const contour = [];
  function record(theta, y) {
    const u = 0.5 + Math.atan2(Math.cos(theta), Math.sin(theta)) / TAU;
    const p = thighSurface(u, y / torsoHeight, 1),
      z = p.z - archCenterZ,
      h = archCenterY - p.y;
    contour.push([Math.atan2(z, h), Math.hypot(z, h)]);
  }
  for (let i = 0; i <= 80; i++) record(-saddleAngle, THREE.MathUtils.lerp(3.63, saddleFloor(1), i / 80));
  for (let i = 1; i <= 160; i++) {
    const f = 1 - i / 160;
    record(saddleAngle + (TAU - 2 * saddleAngle) * f, saddleFloor(f));
  }
  for (let i = 1; i <= 80; i++) record(saddleAngle, THREE.MathUtils.lerp(saddleFloor(0), 3.63, i / 80));
  const offsets = new Float64Array(archSamples + 1);
  let k = 0;
  for (let i = 0; i <= archSamples; i++) {
    const a = Math.PI * (i / archSamples - 0.5);
    while (k < contour.length - 2 && a > contour[k + 1][0]) k++;
    const l = contour[k],
      r = contour[k + 1];
    const old = THREE.MathUtils.lerp(l[1], r[1], clamp((a - l[0]) / (r[0] - l[0]), 0, 1));
    const depth = a >= 0 ? 0.454 : 0.496;
    const radius = 1 / Math.hypot(Math.cos(a) / 0.396, Math.sin(a) / depth);
    offsets[i] = radius - old;
  }
  return offsets;
})();
// Posterior cross-sections registered to the waist, widest hip and thigh
// root in the reference. The first two depths describe the lateral seat
// and how far it turns in at the centre. All values are in model space.
const seatSections = [
  [2.94, 0.441, 0.214, 0.159],
  [3.0, 0.456, 0.236, 0.156],
  [3.065, 0.508, 0.267, 0.151],
  [3.16, 0.568, 0.279, 0.146],
  [3.28, 0.62, 0.242, 0.136],
  [3.4, 0.65, 0.202, 0.123],
  [3.47, 0.654, 0.18, 0.119],
  [3.56, 0.644, 0.152, 0.122],
  [3.68, 0.605, 0.112, 0.133],
  [3.81, 0.536, 0.078, 0.148],
  [3.92, 0.476, 0.052, 0.159],
];
const seatSlopes = curveSlopes(seatSections);
function legPoint(u, v, side, gap = 0) {
  const point = thighSurface(u, v, side),
    y = v * torsoHeight;
  if (Math.abs(point.x) < 0.33 && y > 2.96 && y < archCenterY) {
    const h = archCenterY - point.y,
      z = point.z - archCenterZ,
      r = Math.hypot(h, z);
    const coord = clamp((Math.atan2(z, h) / Math.PI + 0.5) * archSamples, 0, archSamples - 0.00001);
    const i = Math.floor(coord),
      offset = THREE.MathUtils.lerp(archOffsets[i], archOffsets[i + 1], coord - i);
    const influence =
      (1 - smooth(0.085, 0.33, Math.abs(point.x))) *
      smooth(2.96, 3.12, y) *
      (1 - smooth(3.43, archCenterY, y));
    point.y -= (offset * influence * h) / r;
    point.z += (offset * influence * z) / r;
  }
  if (y > 2.94 && y < torsoHeight) {
    const cosine = Math.cos((u - 0.5) * TAU),
      ax = Math.abs(point.x),
      h = point.y;
    // Fair the anterior junction between the gently convex lower abdomen
    // and the adductor belly before cutting the shallow oblique crease.
    const front =
      smooth(0.2, 0.68, cosine) *
      smooth(0.043, 0.12, ax) *
      (1 - smooth(0.34, 0.55, ax)) *
      smooth(3.04, 3.18, h) *
      (1 - smooth(3.38, 3.6, h));
    if (front > 0) {
      const center = legCenter(y, side),
        dx = (point.x - center.x) / sampleProfile(y, 1),
        dh = (h - archCenterY) / 0.396;
      const thigh = center.z + halfDepth(y) * Math.sqrt(Math.max(0, 1 - dx * dx));
      const belly = archCenterZ + 0.454 * Math.sqrt(Math.max(0, 1 - dh * dh)) - 0.13 * ax * ax;
      const overlap = Math.max(0, 0.072 - Math.abs(thigh - belly));
      const skin = Math.max(thigh, belly) + (overlap * overlap) / (4 * 0.072);
      point.z += 0.82 * front * (skin - point.z);
    }
    point.z -= smooth(0.045, 0.27, point.z) * inguinalRecess(point.x, h);
    // The rounded medial saddle already describes the turn underneath.
    // Introduce the posterior volume towards its flanks and above that turn.
    const underSeam = (1 - smooth(0.06, 0.205, ax)) * (1 - smooth(3.28, 3.5, h));
    const rear =
      (1 - underSeam) *
      smooth(0.23, 0.68, -cosine) *
      smooth(2.99, 3.19, h) *
      (1 - smooth(3.79, torsoHeight, h)) *
      (1 - smooth(0.47, 0.69, ax));
    if (rear > 0) {
      const sectionY = h - (glutealFold(ax) - 3.008) * (1 - smooth(3.18, 3.49, h));
      const peak = sampleCurve(seatSections, seatSlopes, sectionY, 1),
        inset = sampleCurve(seatSections, seatSlopes, sectionY, 2);
      const breadth = sampleCurve(seatSections, seatSlopes, sectionY, 3);
      const medial =
        0.6 * Math.exp(-Math.pow(ax / (0.64 * breadth), 1.55)) + 0.4 * Math.max(0, 1 - ax / 0.33) ** 2;
      const target = -peak + inset * medial + 0.91 * Math.max(0, ax - 0.3) ** 2;
      point.z += rear * (target - point.z);
    }
  }
  if (y > 2.84 && y < 3.42 && point.z < -0.12) {
    // The lower border of each rounded seat is lowest over the upper
    // hamstring. It rises towards the inner crease and fades at the outer hip.
    const ax = Math.abs(point.x),
      foldY = glutealFold(ax);
    const span = smooth(0.004, 0.08, ax) * (1 - smooth(0.44, 0.72, ax));
    const back = smooth(0.18, 0.76, -Math.cos((u - 0.5) * TAU));
    const turn =
      0.016 * gauss(point.y, foldY - 0.007, 0.05) - 0.009 * gauss(point.y, foldY + 0.095, 0.112);
    point.z += span * back * turn * smooth(2.84, 2.96, y) * (1 - smooth(3.23, 3.42, y));
  }
  if (gap) {
    const center = legCenter(y, side),
      medial = -Math.sin((u - 0.5) * TAU) * side;
    const sewn = Math.max(
      smooth(3.18, mergedPelvis, y),
      smooth(3.03, 3.31, y) * smooth(0.7, 0.96, medial),
    );
    const dx = point.x - center.x * (1 - sewn),
      dz = point.z - center.z,
      r = Math.hypot(dx, dz) || 1;
    point.x += (gap * dx) / r;
    point.z += (gap * dz) / r;
  }
  return point;
}
// Collisions are queried at a world-height slice; the curved sewn courses
// cross that plane at slightly different parameter heights on each flank.
function legSectionPoint(u, y, side, gap = 0) {
  let h = clamp(y - stanceHeight(y, side), 0, torsoHeight),
    p = legPoint(u, h / torsoHeight, side, gap);
  for (let i = 0; i < 6 && Math.abs(y - p.y) > 0.0001; i++) {
    const next = clamp(h + y - p.y, 0, torsoHeight);
    if (next === h) break;
    h = next;
    p = legPoint(u, h / torsoHeight, side, gap);
  }
  return p;
}

function briefWaist(theta) {
  const f = Math.sin((clamp(theta, -0.75 * Math.PI, 0.75 * Math.PI) * 2) / 3);
  const front = Math.max(f, 0),
    back = Math.max(-f, 0);
  return (
    3.914 - 0.302 * front * front - 0.092 * back ** 3 + 0.015 * (4 * back * back * (1 - back * back))
  );
}

function abdomenAzimuth(u) {
  const signed = u * 2 - 1,
    abs = Math.abs(signed);
  return (
    Math.sign(signed) *
    (abs < 0.32 ? (abs / 0.32) * 0.26 : 0.26 + ((abs - 0.32) / 0.68) * (Math.PI - 0.26))
  );
}

// Close the bifurcation between the two thigh charts with a continuous
// anterior arch, saddle and posterior join. The outer rail of each patch
// lies on the matching inner thigh; the central arc supplies the missing volume.
function saddleRail(theta, side, y) {
  const u = 0.5 + Math.atan2(side * Math.cos(theta), Math.sin(theta)) / TAU;
  return legPoint(u, y / torsoHeight, side);
}
// The transverse section of the underside arches up between the inner thighs.
function saddleCrown(theta, y, width, ny, nz) {
  const u = 0.5 + Math.atan2(Math.cos(theta), Math.sin(theta)) / TAU,
    d = 0.001;
  const across = legPoint(u + d, y / torsoHeight, 1).sub(legPoint(u - d, y / torsoHeight, 1));
  const up = legPoint(u, (y + d) / torsoHeight, 1).sub(legPoint(u, (y - d) / torsoHeight, 1));
  const normal = across.cross(up).normalize();
  // Match the tangent of the inner thigh at the stitch; round off the
  // steepest slopes as the patch turns underneath the pelvis.
  const slope = normal.x / Math.max(0.2, normal.y * ny + normal.z * nz);
  // The fabric bridges the two soft inner slopes. A deep V here would
  // cause the near half to occlude the far half in a three-quarter view.
  const limit = THREE.MathUtils.lerp(0.62, 0.24, smooth(-0.58, 0.48, nz)) + 0.56 * gauss(nz, 0, 0.43);
  return 0.25 * width * limit * Math.tanh(slope / limit);
}
function saddleNormal(theta, y) {
  const front = Math.sin(theta) > 0 ? 1 : -1,
    angle = Math.abs(Math.atan2(Math.sin(theta), Math.cos(theta)));
  const station = (t, h) => saddleRail(t, 1, h);
  const d = 0.0015;
  let along;
  if (angle >= saddleAngle - 0.00001 && Math.abs(y - cutHeight(theta)) < 0.0002) {
    const at = (t) => station(t, cutHeight(t));
    along = at(theta + d).sub(at(theta - d));
  } else {
    along = station(theta, y - d * front).sub(station(theta, y + d * front));
  }
  const len = Math.hypot(along.y, along.z) || 1;
  return [along.z / len, -along.y / len];
}
function saddleSection(theta, y) {
  const [ny, nz] = saddleNormal(theta, y);
  const a = saddleRail(theta, -1, y),
    b = saddleRail(theta, 1, y),
    width = b.x - a.x;
  const bow = saddleCrown(theta, y, width, ny, nz);
  // The narrow front of the gusset follows a shallow central depression.
  // It fades into the belly above and into the flatter bridge underneath.
  const relief =
    0.008 * smooth(0.022, 0.087, width) * smooth(-0.17, -0.03, a.z) * (1 - smooth(3.29, 3.51, a.y));
  return { a, b, ny, nz, bow, relief, width };
}
function acrossSaddle(section, f) {
  const arch = 4 * f * (1 - f),
    x = (f - 0.5) * section.width;
  return arch * (section.bow - section.relief * arch * gauss(x, 0, 0.029));
}

export {
  abdomenAzimuth,
  acrossSaddle,
  briefWaist,
  courseAtHeight,
  courseHeight,
  courseOffset,
  cutHeight,
  dressCenterZ,
  inguinalRecess,
  legAzimuth,
  legCenter,
  legColumns,
  legOpening,
  legPoint,
  legRows,
  legSectionPoint,
  lowerAbdomenY,
  navelHeight,
  pelvicSurface,
  saddleAngle,
  saddleEndRow,
  saddleFloor,
  saddleNormal,
  saddleRail,
  saddleSection,
  saddleStartRow,
  sampleProfile,
  skirtFrontWaist,
  skirtSeamY,
  stanceHeight,
  torsoFrameTop,
  torsoHeight,
  torsoMeshTop,
  torsoSection,
  weldedHeight,
};
