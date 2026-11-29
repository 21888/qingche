import { Vector3 } from 'three';
import { createTextiles } from './textiles.js';
import { renderer } from '../scene/renderer.js';

const wardrobe = createTextiles(renderer);
const fabric = { color: 0, skirt: 0, denier: 20, elastic: 65 };
const inspectionLight = { value: 0 };
const skirtUniforms = {
  inspectionLight,
  skirtStyle: { value: 0 },
  skirtTile: { value: wardrobe.skirts[1].map },
  skirtDye: { value: new Vector3() },
  napAmount: { value: 1 },
  skirtSheen: { value: 0 },
  crestFade: { value: 0 },
  woolTile: { value: wardrobe.brushedWool },
};

const silkLightPhase = { value: 0 };

export { fabric, inspectionLight, silkLightPhase, skirtUniforms, wardrobe };
