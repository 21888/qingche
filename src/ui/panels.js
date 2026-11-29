import { zoomAt } from '../interaction/camera.js';
import { $, onTap, zoomSlider } from './dom.js';

const materials = $('#materialPanel'),
  materialsButton = $('#materials');

const zoomPanel = $('#zoomPanel'),
  zoomButton = $('#zoom');
function setZoomPanel(open) {
  zoomPanel.hidden = !open;
  zoomButton.setAttribute('aria-expanded', String(open));
}

function initPanels() {
  onTap(materialsButton, () => {
    if (materials.open) {
      materials.close();
      return;
    }
    setZoomPanel(false);
    materials.show();
    materialsButton.setAttribute('aria-expanded', 'true');
  });
  materials.addEventListener('close', () => materialsButton.setAttribute('aria-expanded', 'false'));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && materials.open && !$('#guide').open) {
      materials.close();
      materialsButton.focus();
    }
  });
  onTap(zoomButton, () => {
    if (materials.open) materials.close();
    setZoomPanel(zoomPanel.hidden);
    if (!zoomPanel.hidden) zoomSlider.focus({ preventScroll: true });
  });
  document.addEventListener('pointerdown', (e) => {
    if (!zoomPanel.hidden && !zoomPanel.contains(e.target) && !zoomButton.contains(e.target))
      setZoomPanel(false);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !zoomPanel.hidden) {
      setZoomPanel(false);
      zoomButton.focus();
    }
  });
  zoomSlider.addEventListener('input', () => zoomAt(Number(zoomSlider.value)));
  onTap($('#resetZoom'), () => {
    zoomAt(1);
    setZoomPanel(false);
    zoomButton.focus();
  });
}

export { initPanels, materials, materialsButton, setZoomPanel, zoomButton };
