import * as THREE from 'three';
import { renderer } from '../scene/renderer.js';

import photoUrl from '../assets/textures/skin-detail.png';
import grainUrl from '../assets/textures/skin-grain.png';
import dermisUrl from '../assets/textures/dermis.jpg';

const loader = new THREE.TextureLoader();
const photo = loader.load(photoUrl);
const grain = loader.load(grainUrl);

grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
grain.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
// Packed, seamless skin fields: perfusion, pigmentation and follicle height.

const dermis = loader.load(dermisUrl);

dermis.wrapS = dermis.wrapT = THREE.RepeatWrapping;
dermis.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

function skinUniforms(tiles, x, y) {
  return {
    dermis: { value: dermis },
    grain: { value: grain },
    skinTiles: { value: tiles },
    skinOffset: { value: new THREE.Vector2(x, y) },
  };
}

export { photo, skinUniforms };
