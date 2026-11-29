import * as THREE from 'three';

const TAU = Math.PI * 2;
const clamp = THREE.MathUtils.clamp;

const smooth = (low, high, value) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};

const gauss = (x, c, w) => Math.exp(-Math.pow((x - c) / w, 2));

// Shape-preserving Hermite slopes keep the silhouette inside neighbouring landmarks.
function curveSlopes(rows) {
  return rows.map((row, i) =>
    row.map((_, k) => {
      if (k === 0) return 0;
      const left = rows[Math.max(0, i - 1)],
        right = rows[Math.min(rows.length - 1, i + 1)];
      const h0 = row[0] - left[0],
        h1 = right[0] - row[0];
      if (!h0) return (right[k] - row[k]) / h1;
      if (!h1) return (row[k] - left[k]) / h0;
      const a = (row[k] - left[k]) / h0,
        b = (right[k] - row[k]) / h1;
      if (a * b <= 0) return 0;
      const w0 = 2 * h1 + h0,
        w1 = h1 + 2 * h0;
      return (w0 + w1) / (w0 / a + w1 / b);
    }),
  );
}
function sampleCurve(rows, slopes, y, k) {
  let i = 0;
  while (i < rows.length - 2 && y > rows[i + 1][0]) i++;
  const a = rows[i],
    b = rows[i + 1],
    h = b[0] - a[0],
    t = clamp((y - a[0]) / h, 0, 1),
    q = t * t;
  return (
    (2 * q * t - 3 * q + 1) * a[k] +
    (q * t - 2 * q + t) * h * slopes[i][k] +
    (-2 * q * t + 3 * q) * b[k] +
    (q * t - q) * h * slopes[i + 1][k]
  );
}

export { TAU, clamp, curveSlopes, gauss, sampleCurve, smooth };
