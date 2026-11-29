import { fabric, skirtUniforms, wardrobe } from '../materials/wardrobe.js';
import { legs } from '../model/stockings.js';
import { $, onTap } from './dom.js';
import { materialsButton } from './panels.js';

function initMaterialChoices() {
  const garmentTabs = [$('#stockingTab'), $('#skirtTab')];
  function setGarmentTab(index) {
    for (const [i, tab] of garmentTabs.entries()) {
      const selected = i === index;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
    }
    updateFabricLabel();
  }
  for (const [i, tab] of garmentTabs.entries()) {
    onTap(tab, () => setGarmentTab(i));
    tab.addEventListener('keydown', (e) => {
      const next = { ArrowLeft: 1 - i, ArrowRight: 1 - i, Home: 0, End: 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      setGarmentTab(next);
      garmentTabs[next].focus();
    });
  }
  function updateFabricLabel() {
    const skirtSelected = garmentTabs[1].getAttribute('aria-selected') === 'true';
    const choice = skirtSelected ? wardrobe.skirts[fabric.skirt] : wardrobe.stockings[fabric.color];
    $('#activeFabric').textContent = skirtSelected
      ? choice.short
      : choice.name + ' · ' + fabric.denier + ' D';
    const swatch = document.querySelector(
      skirtSelected
        ? '[data-skirt][aria-pressed=true] canvas'
        : '[data-color][aria-pressed=true] canvas',
    );
    if (swatch) {
      const chip = materialsButton.querySelector('.chip');
      chip.getContext('2d').drawImage(swatch, 70, 0, 120, 140, 0, 0, chip.width, chip.height);
    }
  }
  function syncFabric() {
    const style = wardrobe.stockings[fabric.color];
    for (const leg of legs) {
      const u = leg.uniforms;
      u.ivory.value = style.ivory;
      u.yarnDye.value.fromArray(style.dye).multiplyScalar(1 / 255);
      u.yarnSheen.value = style.sheen ?? 0;
      u.denier.value = fabric.denier;
      u.patterned.value = style.map ? 1 : 0;
      if (style.map) {
        u.yarnTile.value = style.map;
        u.yarnRepeat.value.set(...style.repeat);
      }
    }
    const skirt = wardrobe.skirts[fabric.skirt];
    skirtUniforms.skirtStyle.value = skirt.map ? 1 : skirt.dye ? 2 : 0;
    if (skirt.map) skirtUniforms.skirtTile.value = skirt.map;
    if (skirt.dye) skirtUniforms.skirtDye.value.fromArray(skirt.dye).multiplyScalar(1 / 255);
    skirtUniforms.napAmount.value = skirt.pile ?? 1;
    skirtUniforms.skirtSheen.value = skirt.sheen ?? 0;
    skirtUniforms.crestFade.value = skirt.fade ?? 0;
    for (const key of ['color', 'skirt']) {
      document
        .querySelectorAll('[data-' + key + ']')
        .forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset[key] === fabric[key])));
    }
    for (const [el, out, unit] of [
      [$('#denier'), $('#denValue'), ' D'],
      [$('#elastic'), $('#elasticValue'), '%'],
    ]) {
      out.textContent = el.value + unit;
      el.style.setProperty('--fill', ((+el.value - el.min) / (el.max - el.min)) * 100 + '%');
    }
    updateFabricLabel();
  }
  function paintSwatch(canvas, style, isSkirt, index) {
    const W = 360,
      H = 140;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d'),
      img = ctx.createImageData(W, H);
    const tile = style.map?.image,
      texels = tile?.getContext('2d').getImageData(0, 0, tile.width, tile.height).data;
    const repeats = style.swatchRepeat ?? (isSkirt ? [3.4, 1.35] : style.ivory ? [1.2, 0.52] : [10, 3.8]);
    const skin = [203, 170, 150];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const u = x / W,
          v = y / H,
          phase = u * 13 + v * 3 + 0.65 * Math.sin(u * 7 - v * 2);
        const crest = Math.cos(phase),
          shade = 0.84 + 0.13 * crest - 0.12 * Math.max(0, Math.cos(phase + 0.7)) ** 6;
        const thread =
          2 * Math.cos(y * 2.76 + phase) + 1.5 * Math.cos(x * 2.22 + 0.76 * Math.sin(y * 2.7));
        const p = 4 * (y * W + x);
        let t = 0;
        if (tile) {
          const tx = Math.floor(((1 + u * repeats[0] + 0.035 * Math.sin(phase)) % 1) * tile.width);
          const ty = Math.floor(
            ((1 + v * repeats[1] + 0.054 * Math.sin(phase + 0.5)) % 1) * tile.height,
          );
          t = 4 * (ty * tile.width + tx);
        }
        for (let c = 0; c < 3; c++) {
          let base;
          if (isSkirt) {
            base = tile ? texels[t + c] : (style.dye ?? [43, 47, 56])[c];
            base += (style.fade ?? 0) * Math.max(0, crest) ** 5 * (200 - base);
            if (!index && Math.abs(v + 0.06 * Math.sin(phase) - 0.76) < 0.031) base = 185;
            if (!index && Math.abs(v + 0.06 * Math.sin(phase) - 0.88) < 0.021) base = 185;
          } else if (tile) {
            const coverage = texels[t] / 255;
            base = skin[c] + (style.dye[c] - skin[c]) * coverage;
          } else {
            base = skin[c] + (style.dye[c] - skin[c]) * (style.sheen ? 0.48 : 0.84);
          }
          const shine = (style.sheen ?? 0) * Math.max(0, crest) ** 9 * (38 + base * 0.55);
          img.data[p + c] = base * shade + thread + (isSkirt ? 4 : 10) * Math.max(0, crest) ** 3 + shine;
        }
        img.data[p + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
  }
  function buildSwatches(container, styles, key) {
    for (const [index, style] of styles.entries()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'swatch';
      button.dataset[key] = index;
      button.innerHTML =
        '<canvas aria-hidden="true"></canvas><span></span><i aria-hidden="true"><svg><use href="#checkIcon"/></svg></i>';
      button.querySelector('span').textContent = style.name;
      paintSwatch(button.querySelector('canvas'), style, key === 'skirt', index);
      onTap(button, () => {
        fabric[key] = index;
        syncFabric();
      });
      container.append(button);
    }
  }
  buildSwatches($('#stockingSwatches'), wardrobe.stockings, 'color');
  buildSwatches($('#skirtSwatches'), wardrobe.skirts, 'skirt');
  for (const key of ['denier', 'elastic'])
    $('#' + key).addEventListener('input', (e) => {
      fabric[key] = +e.target.value;
      syncFabric();
    });
  syncFabric();
}

export { initMaterialChoices };
