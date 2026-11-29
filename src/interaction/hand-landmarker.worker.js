import { HandLandmarker } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import modelAssetPath from '../assets/models/hand_landmarker.task?url';

let tracker;

self.onmessage = async ({ data }) => {
  const { frame, timestamp } = data;
  try {
    if (!frame) {
      tracker = await HandLandmarker.createFromOptions(
        { wasmLoaderPath, wasmBinaryPath },
        { baseOptions: { modelAssetPath }, runningMode: 'VIDEO', numHands: 1 },
      );
      self.postMessage({ type: 'ready' });
      return;
    }

    const hand = tracker.detectForVideo(frame, timestamp).landmarks[0];
    let sample = null;
    if (hand) {
      const distance = (a, b) => Math.hypot(
        (hand[a].x - hand[b].x) * frame.width,
        (hand[a].y - hand[b].y) * frame.height,
      );
      const palm = Math.max(distance(5, 17), distance(0, 9));
      const midX = (hand[4].x + hand[8].x) / 2;
      const midY = (hand[4].y + hand[8].y) / 2;
      sample = {
        x: 1 - midX,
        y: midY,
        landmarks: hand.map(({ x, y }) => ({ x, y })),
        aperture: distance(4, 8) / palm,
        wristAngle: Math.atan2((midY - hand[0].y) * frame.height, (midX - hand[0].x) * frame.width),
      };
    }
    self.postMessage({ type: 'sample', sample, timestamp });
  } catch (error) {
    console.error('Hand tracking failed', error);
    self.postMessage({ type: 'error' });
  } finally {
    frame?.close();
  }
};
