import { clamp } from '../math.js';
import { $ } from './dom.js';

let toastTimer,
  lastMeter = -1;

function toast(msg) {
  clearTimeout(toastTimer);
  const box = $('#toast');
  box.textContent = msg;
  box.classList.add('show');
  toastTimer = setTimeout(() => box.classList.remove('show'), 1300);
}
const meter = $('.meter');
for (let i = 0; i < 24; i++) meter.appendChild(document.createElement('i'));
function showStatus({ pinned, pullingSkirt, pullingStocking, holes, canUndo }) {
  let label = '织物完好';
  if (pinned) label = '织物已固定';
  else if (pullingSkirt) label = '裙摆受力中';
  else if (pullingStocking) label = '拉伸中';
  else if (holes) label = '已产生 ' + holes + ' 处破口';
  $('#condition span').textContent = label;
  $('#condition').classList.toggle('damaged', holes > 0);
  $('#repair').hidden = holes === 0;
  $('#undoTear').hidden = !canUndo;
}
function showTension(value) {
  const pct = Math.round(clamp(value, 0, 1) * 100);
  if (pct === lastMeter) return;
  lastMeter = pct;
  $('#strain').textContent = pct + '%';
  Array.from(meter.children).forEach(
    (el, i) => (el.className = (i + 0.5) / 24 <= pct / 100 ? (pct > 82 ? 'hot' : 'on') : ''),
  );
}

export { showStatus, showTension, toast };
