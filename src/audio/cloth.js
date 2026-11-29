import * as THREE from 'three';
import { wardrobe } from '../materials/wardrobe.js';

import nylonUrl from '../assets/audio/nylon.wav';
import heavyUrl from '../assets/audio/heavy.wav';
import cottonUrl from '../assets/audio/cotton.wav';
import snapUrl from '../assets/audio/snap.wav';
import ripUrl from '../assets/audio/rip.wav';

const recordings = { nylon: nylonUrl, heavy: heavyUrl, cotton: cottonUrl, snap: snapUrl, rip: ripUrl };

const buffers = {},
  lastTake = {},
  pending = new Map();
const interactionGain = 1.08;
let ctx,
  output,
  lastTime = 0,
  nextStroke = 0,
  travel = 0,
  nearLimit = false,
  strokeGain;
function stopStroke() {
  if (strokeGain) {
    strokeGain.gain.cancelScheduledValues(ctx.currentTime);
    strokeGain.gain.setTargetAtTime(0, ctx.currentTime, 0.018);
    strokeGain = null;
  }
}
const previous = new THREE.Vector3();
const enabled = document.querySelector('#soundOn'),
  haptics = document.querySelector('#touchPulse');
for (const control of [enabled, haptics]) {
  const key = 'qingche.' + control.id;
  const oldKey = 'filament.' + control.id;
  try {
    const current = localStorage.getItem(key);
    const previous = localStorage.getItem(oldKey);
    const saved = current ?? previous;
    if (saved !== null) control.checked = saved === 'true';
    if (previous !== null) {
      if (current === null) localStorage.setItem(key, previous);
      localStorage.removeItem(oldKey);
    }
  } catch {}
  control.addEventListener('change', () => {
    try {
      localStorage.setItem(key, String(control.checked));
    } catch {}
  });
}
document.addEventListener('pointerup', () => {
  if (enabled.checked && ctx?.state === 'suspended') ctx.resume().catch(() => {});
});

// Each WAV contains three consecutive takes of the same gesture.
async function decodeRecording(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return ctx.decodeAudioData(await response.arrayBuffer());
}

function loadRecording(key) {
  if (buffers[key] || pending.has(key)) return;
  const request = decodeRecording(recordings[key])
    .then((buffer) => {
      buffers[key] = buffer;
    })
    .catch((error) => console.warn('Could not load cloth sound:', key, error))
    .finally(() => pending.delete(key));
  pending.set(key, request);
}

function begin() {
  stopStroke();
  previous.set(0, 0, 0);
  travel = 0;
  nearLimit = false;
  lastTime = performance.now();
  nextStroke = 0;
  if (!enabled.checked) return;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  if (!ctx) {
    try {
      ctx = new Audio();
    } catch {
      return;
    }
    output = ctx.createGain();
    output.gain.value = interactionGain;
    output.connect(ctx.destination);
  }
  for (const key of Object.keys(recordings)) loadRecording(key);
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
}
function play(key, level, rate, cutoff, stroke = false) {
  if (!enabled.checked || !ctx || document.hidden) return 0;
  const buffer = buffers[key];
  if (!buffer) {
    // A rapid first tear can arrive while its recording is still decoding.
    if (!stroke)
      pending.get(key)?.then(() => {
        if (buffers[key]) play(key, level, rate, cutoff);
      });
    return 0;
  }
  if (ctx.state !== 'running') return 0;
  const span = buffer.duration / 3;
  const take =
    lastTake[key] === undefined
      ? Math.floor(Math.random() * 3)
      : (lastTake[key] + 1 + Math.floor(Math.random() * 2)) % 3;
  lastTake[key] = take;
  const source = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    gain = ctx.createGain();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  filter.type = 'lowpass';
  filter.Q.value = 0.65;
  filter.frequency.value = cutoff;
  gain.gain.value = level;
  source.connect(filter);
  filter.connect(gain);
  gain.connect(output);
  if (stroke) {
    stopStroke();
    strokeGain = gain;
  }
  source.onended = () => {
    if (strokeGain === gain) strokeGain = null;
    source.disconnect();
    filter.disconnect();
    gain.disconnect();
  };
  source.start(ctx.currentTime, take * span, span);
  return span / rate;
}
function pulse(ms) {
  if (haptics.checked && navigator.vibrate) navigator.vibrate(ms);
}
function drag(target, load, fabric, skirt = false) {
  const now = performance.now(),
    distance = target.distanceTo(previous);
  travel += distance;
  previous.copy(target);
  if (!skirt && load > 0.8 && !nearLimit) {
    pulse(9);
    nearLimit = true;
  }
  if (load < 0.67) nearLimit = false;
  if (now - lastTime < 15 || travel < 0.0025) return;
  const speed = Math.min(1, (travel * 330) / Math.max(15, now - lastTime));
  lastTime = now;
  travel = 0;
  const heavy = skirt && !wardrobe.skirts[fabric.skirt].lightFabric,
    key = skirt ? (heavy ? 'heavy' : 'cotton') : 'nylon';
  const body = skirt ? 1 : 0.6 + fabric.denier / 120;
  const volume = (skirt ? 0.29 : 0.17) * body * Math.sqrt(speed) * (0.74 + 0.26 * Math.min(1, load));
  if (now >= nextStroke || !strokeGain) {
    const duration = play(
      key,
      volume,
      0.87 + 0.22 * speed,
      skirt ? (heavy ? 4800 : 6600) : 4500 + 1600 * speed,
      true,
    );
    nextStroke = now + duration * 890;
  }
  if (strokeGain) {
    const t = ctx.currentTime,
      g = strokeGain.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(volume, t, 0.012);
    g.setTargetAtTime(0, t + 0.065, 0.027);
  }
}
function tear() {
  pulse(16);
  stopStroke();
  play('rip', 0.25, 1.12, 6500);
}
function contact(lift, speed) {
  stopStroke();
  const strength = Math.min(1, 0.72 * lift + 0.28 * Math.min(1, speed));
  if (strength > 0.035) play('snap', 0.23 * strength, 0.9 + strength * 0.1, 1450 + strength * 1350);
}
enabled.addEventListener('change', () => {
  if (enabled.checked) begin();
  if (output) output.gain.setTargetAtTime(enabled.checked ? interactionGain : 0, ctx.currentTime, 0.008);
});
const clothSound = { begin, drag, tear, contact, stopStroke };

export { clothSound };
