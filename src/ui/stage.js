import { inspectionLight } from '../materials/wardrobe.js';
import { canvas } from '../scene/renderer.js';
import { $, stage } from './dom.js';
import { materials, setZoomPanel, zoomButton } from './panels.js';

function initStageTools() {
  const guide = $('#guide');
  $('#help').addEventListener('click', () => guide.showModal());
  guide.addEventListener('click', (e) => {
    if (e.target === guide) guide.close();
  });
  const source = $('#sourceDialog');
  const copyStatus = $('#copyStatus');
  $('#projectSource').addEventListener('click', () => {
    copyStatus.textContent = '';
    source.showModal();
  });
  source.addEventListener('click', (e) => {
    if (e.target === source) source.close();
  });
  // Keep scene shortcuts from handling keys while the source dialog has focus.
  source.addEventListener('keydown', (e) => e.stopPropagation());
  $('#copyPrompt').addEventListener('click', async () => {
    const prompt = $('#agentPrompt');
    try {
      await navigator.clipboard.writeText(prompt.textContent);
      copyStatus.textContent = '已复制，可以粘贴到你的 Agent 中。';
    } catch {
      window.getSelection().selectAllChildren(prompt);
      copyStatus.textContent = '请手动复制上方已选中的内容。';
    }
  });
  const expand = $('#expand');
  function fullLabel() {
    const label =
      document.fullscreenElement || stage.classList.contains('expand-fallback')
        ? '退出全屏'
        : '全屏查看';
    expand.setAttribute('aria-label', label);
    expand.title = label;
  }
  expand.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (stage.classList.contains('expand-fallback')) stage.classList.remove('expand-fallback');
      else if (stage.requestFullscreen) await stage.requestFullscreen();
      else stage.classList.add('expand-fallback');
    } catch {
      stage.classList.toggle('expand-fallback');
    }
    fullLabel();
  });
  document.addEventListener('fullscreenchange', fullLabel);
  $('#enterImmersive').addEventListener('click', () => setImmersive(true));
  const immersiveToggle = $('#immersiveToggle');
  function setImmersive(enabled) {
    if (enabled) {
      if (materials.open) materials.close();
      setZoomPanel(false);
    }
    stage.classList.toggle('immersive', enabled);
    const label = enabled ? '退出沉浸模式' : '进入沉浸模式';
    immersiveToggle.title = label;
    immersiveToggle.setAttribute('aria-label', label);
    (enabled ? canvas : zoomButton).focus({ preventScroll: true });
  }
  immersiveToggle.addEventListener('click', () => setImmersive(!stage.classList.contains('immersive')));
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (stage.classList.contains('immersive')) {
      e.preventDefault();
      setImmersive(false);
    } else if (stage.classList.contains('expand-fallback')) {
      stage.classList.remove('expand-fallback');
      fullLabel();
    }
  });
  $('#sideLight').onchange = (e) => (inspectionLight.value = Number(e.target.checked));
}

export { initStageTools };
