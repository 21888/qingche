import { initMusic } from './audio/music.js';
import { advanceCamera, angle, cameraMoving, initCamera, reduced } from './interaction/camera.js';
import { initHandGestures } from './interaction/hand-gestures.js';
import { advanceKeyboardPull, handPull, initControls } from './interaction/controls.js';
import { silkLightPhase } from './materials/wardrobe.js';
import { TAU, clamp } from './math.js';
import { modalBriefs } from './model/briefs.js';
import { pelvicSaddle, yoke } from './model/pelvis.js';
import { legs } from './model/stockings.js';
import { dressHull } from './model/skirt-fit.js';
import { poseHand } from './scene/glove.js';
import { initPrivacyMask } from './scene/privacy-mask.js';
import { body, camera, renderer, scene } from './scene/renderer.js';
import { renderYarnShadows } from './scene/yarn-shadows.js';
import { reflex, tickReflex } from './simulation/reflex.js';
import { drape } from './simulation/skirt.js';
import { grab, stepStocking, swing, tension, updateStockingSurface } from './simulation/stocking.js';
import { $ } from './ui/dom.js';
import { showTension } from './ui/feedback.js';
import { initMaterialChoices } from './ui/materials.js';
import { initPanels } from './ui/panels.js';
import { initStageTools } from './ui/stage.js';

import './styles.css';

initPrivacyMask([modalBriefs, yoke, pelvicSaddle, ...legs.flatMap((leg) => [leg.skin, leg.cloth])]);
initCamera();
initMaterialChoices();
initPanels();
initControls();
const trackedHand = initHandGestures();
initMusic();
initStageTools();

let lastClock = 0,
  elapsed = 0,
  accumulator = 0;

const stillAir = $('#stillAir');

const windEpoch = performance.now();
function animate(ms) {
  requestAnimationFrame(animate);
  if (document.hidden) {
    lastClock = 0;
    return;
  }
  const dt = lastClock ? Math.min((ms - lastClock) / 1000, 0.055) : 1 / 60;
  // The idle hem needs fewer frames than a held or rebounding membrane.
  if (lastClock && !grab && !drape.active && !cameraMoving() && ms - lastClock < 32) return;
  lastClock = ms;
  elapsed += dt;

  advanceCamera(dt);
  advanceKeyboardPull(dt);
  tickReflex(dt, grab, tension);

  accumulator += dt;
  const step = 1 / 90;
  // Sample the wind on the display clock so low frame rates do not stretch its period.
  const windTime = (ms - windEpoch) * 0.001;
  while (accumulator >= step) {
    dressHull.clear();
    stepStocking(step);
    drape.step(
      step,
      grab,
      Math.max(0, windTime - accumulator + step),
      stillAir.checked ? 0 : reduced ? 0.32 : 1,
    );
    accumulator -= step;
  }
  drape.flush();
  body.rotation.z =
    clamp(-swing.x * 0.54 + reflex.balance * 0.018, -0.045, 0.045) +
    (reduced ? 0 : Math.sin(elapsed * 0.77) * 0.0022);
  body.position.x = Math.sin(body.rotation.z) * 0.22;
  body.updateMatrixWorld(true);

  updateStockingSurface();
  poseHand(dt, grab, angle, handPull, trackedHand);

  showTension(tension);
  silkLightPhase.value = reduced ? 0 : (ms * 0.00068) % TAU;
  renderYarnShadows();
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
