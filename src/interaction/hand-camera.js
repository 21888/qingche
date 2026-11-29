// One capture or inference at a time. The next capture reads the newest video
// frame, even when inference is slower than the camera on a mobile device.
export async function startHandCamera(video, signal, onSample, onStatus, onFailure) {
  let worker;
  let stream;
  let raf;
  let lastTime = -1;
  let lastCapture = -Infinity;

  function fail(reason) {
    if (!signal.aborted) onFailure(reason);
  }

  signal.addEventListener('abort', () => {
    cancelAnimationFrame(raf);
    worker?.terminate();
    stream?.getTracks().forEach(track => track.stop());
    video.hidden = true;
    video.pause();
    video.srcObject = null;
  }, { once: true });

  async function capture(now) {
    if (signal.aborted) return;
    if (video.readyState < 2 || video.currentTime === lastTime || now - lastCapture < 40) {
      raf = requestAnimationFrame(capture);
      return;
    }
    lastTime = video.currentTime;
    lastCapture = now;
    try {
      const frame = await createImageBitmap(video);
      if (signal.aborted) frame.close();
      else worker.postMessage({ frame, timestamp: now }, [frame]);
    } catch {
      fail('无法读取摄像头画面，请重新开启手势');
    }
  }

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    if (signal.aborted) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    const [track] = stream.getVideoTracks();
    track.onended = () => fail('摄像头已断开，可重新开启手势');
    track.onmute = () => fail('摄像头画面已中断，可重新开启手势');
    onStatus('正在加载手势模型…');
    video.srcObject = stream;
    await video.play();
    if (signal.aborted) return;
    video.hidden = false;
    worker = new Worker(new URL('./hand-landmarker.worker.js', import.meta.url), { type: 'module' });
    worker.onerror = () => fail('手势识别加载失败，请重试或更换浏览器');
    worker.onmessage = ({ data }) => {
      if (signal.aborted) return;
      if (data.type === 'error') {
        fail('手势识别失败，请重试或更换浏览器');
        return;
      }
      if (data.type === 'ready') onStatus('请把一只手放在镜头前');
      else onSample(data.sample, data.timestamp);
      raf = requestAnimationFrame(capture);
    };
    worker.postMessage({ type: 'init' });
  } catch (error) {
    const reasons = {
      NotAllowedError: '摄像头权限未开启，可在浏览器的站点设置中允许后重试',
      NotFoundError: '没有找到摄像头，可用鼠标或触摸拖动',
      NotReadableError: '摄像头无法读取，请检查是否被其他应用占用',
    };
    fail(reasons[error.name] || '无法开启摄像头手势，请重试或更换浏览器');
  }
}
