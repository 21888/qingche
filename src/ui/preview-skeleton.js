// Landmark order follows MediaPipe: wrist, then four joints per finger.
const chains = [
  [0, 1, 2, 3, 4],
  [0, 5, 9, 13, 17, 0],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
];

export function createPreviewSkeleton(canvas) {
  const ctx = canvas.getContext('2d');
  return function draw(landmarks) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!landmarks) return;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.round(canvas.clientWidth * dpr);
    const height = Math.round(canvas.clientHeight * dpr);
    if (!width || !height) return;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;

    const points = landmarks.map(p => ({ x: p.x * width, y: p.y * height }));
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [first, ...rest] of chains) {
      ctx.moveTo(points[first].x, points[first].y);
      for (const i of rest) ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.strokeStyle = '#183c3bb0';
    ctx.lineWidth = 2.3 * dpr;
    ctx.stroke();
    ctx.strokeStyle = '#84f0cf';
    ctx.lineWidth = 1.15 * dpr;
    ctx.stroke();

    for (const [i, p] of points.entries()) {
      const pinchTip = i === 4 || i === 8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, (pinchTip ? 1.8 : 1.05) * dpr, 0, Math.PI * 2);
      ctx.fillStyle = pinchTip ? '#ffdf91' : '#ebfff7';
      ctx.fill();
    }
  };
}
