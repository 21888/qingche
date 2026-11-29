import * as THREE from 'three';
import { inspectionLight } from './wardrobe.js';

import vertexShader from './shaders/vertex-shader.glsl?raw';
import common from './shaders/common.glsl?raw';
import skinLayers from './shaders/skin-layers.glsl?raw';
import torsoLight from './shaders/torso-light.glsl?raw';
import skinShaderSource from './shaders/skin-shader.glsl?raw';
import openWeave from './shaders/open-weave.glsl?raw';
import stockingShaderSource from './shaders/stocking-shader.glsl?raw';
import skirtFabric from './shaders/skirt-fabric.glsl?raw';
import skirtFragmentSource from './shaders/skirt-fragment.glsl?raw';

const clothVertex = vertexShader
  .replace(
    'varying vec2 vUv;',
    'attribute float stretch; attribute vec3 restWale, riseWeave; varying vec3 yarnAxis, riseChart; varying float elongation; varying vec2 vUv;',
  )
  .replace(
    'vUv=uv;',
    'vUv=uv; riseChart=riseWeave; elongation=stretch; yarnAxis=mat3(modelMatrix)*restWale;',
  );

const skinShader = common + skinLayers + torsoLight + skinShaderSource;

const stockingShader = common + openWeave + stockingShaderSource;

const skirtFragment = common + skirtFabric + skirtFragmentSource;

function surfaceMaterial(fragmentShader, uniforms, extra = {}) {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { ...uniforms, inspectionLight },
    ...extra,
  });
}

export {
  clothVertex,
  common,
  openWeave,
  skinLayers,
  skinShader,
  skirtFabric,
  skirtFragment,
  stockingShader,
  surfaceMaterial,
  torsoLight,
  vertexShader,
};
