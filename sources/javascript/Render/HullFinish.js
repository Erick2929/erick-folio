import * as THREE from 'three'
import Experience from '../Experience.js'
import { spaceEnvironment, aimAtDisk } from './spaceEnvironment.js'

/**
 * How each material group of a built model looks. `plates` is the size of the panels drawn on it (0
 * for none), `tone` how much their brightness varies, `wear` how much bare metal shows on its edges.
 */
const SURFACES = {
  armor: { color: 0xc3c9d0, metalness: 0.12, roughness: 0.44, plates: 2.2, tone: 0.1, wear: 0.85, worn: 0x79828c },
  accent: { color: 0xd9531a, metalness: 0.1, roughness: 0.42, plates: 1.9, tone: 0.08, wear: 1.0, worn: 0xa9adb2 },
  frame: { color: 0x20262e, metalness: 0.55, roughness: 0.5, plates: 0.7, tone: 0.3, wear: 0.6, worn: 0x6c7681 },
  metal: { color: 0x8b929b, metalness: 1.0, roughness: 0.32, plates: 0, tone: 0, wear: 0.5, worn: 0xd6dbe0 },
  muzzle: { color: 0x6f767f, metalness: 1.0, roughness: 0.36, plates: 0, tone: 0, wear: 0.5, worn: 0xd6dbe0 },
  gold: { color: 0xffb445, metalness: 1.0, roughness: 0.24, plates: 0, tone: 0, wear: 0.4, worn: 0xffe2a8 },
  solar: { color: 0x10264f, metalness: 0.75, roughness: 0.22, plates: 0.34, tone: 0.5, wear: 0, worn: 0xffffff },
  // Armour, frame and accent for stations, buoys and gates. Their shading is coarser than the ship's, so
  // these keep scrapes faint: spread over a wide edge they would look like camouflage.
  plating: { color: 0xc3c9d0, metalness: 0.12, roughness: 0.46, plates: 3.4, tone: 0.12, wear: 0.14, worn: 0x79828c },
  girder: { color: 0x20262e, metalness: 0.55, roughness: 0.5, plates: 1.3, tone: 0.25, wear: 0.16, worn: 0x6c7681 },
  paint: { color: 0xd9531a, metalness: 0.1, roughness: 0.42, plates: 1.9, tone: 0.06, wear: 0.12, worn: 0xa9adb2 },
  cells: { color: 0x1b4690, metalness: 0.55, roughness: 0.2, plates: 0, tone: 0, wear: 0, worn: 0xffffff },
  glass: { color: 0x3f5f88, metalness: 1.0, roughness: 0.08, plates: 0, tone: 0, wear: 0, worn: 0xffffff },
}

/** Light-emitting groups, as colour and resting brightness. Above 1 they bloom. */
const LIGHTS = {
  glow_cyan: { color: 0x7be6ff, brightness: 2.2 },
  glow_amber: { color: 0xffa040, brightness: 2.0 },
  glow_coil: { color: 0x66e0ff, brightness: 0.5 },
  glow_muzzle: { color: 0x66e0ff, brightness: 0.4 },
  glow_red: { color: 0xff5040, brightness: 2.0 },
  glow_window: { color: 0xffdca6, brightness: 1.3 },
  // Says something with its colour: which course a beacon starts, which gate comes next.
  glow_signal: { color: 0x8fd3ff, brightness: 1.8 },
  glow_board: { color: 0xffb35c, brightness: 0.95 },
}

/**
 * The materials of one built object (ship, station, beacon...). Lit surfaces reflect the disk and the
 * stars, and draw plates, grime and wear from the shading baked into the model, so every object made
 * by people looks like it came out of the same shipyard.
 *
 * `colors` recolours groups by name: `new HullFinish({ accent: 0xff5c5c })`.
 */
export default class HullFinish {
  constructor(colors = {}) {
    this._colors = colors
    this._materials = new Map()
    this._spill = { value: 1 }
    this._place = new THREE.Vector3(1, 0, 0)
  }

  /** The material for a model's group. The same group always gets the same material. */
  material(group) {
    if (!this._materials.has(group)) this._materials.set(group, group in LIGHTS ? this._light(group) : this._surface(group))
    return this._materials.get(group)
  }

  /** Points the reflections at the disk as seen from a world position. Only things that move need to repeat it. */
  aimFrom(position) {
    this._place.copy(position)
    for (const material of this._materials.values()) if (material.isMeshStandardMaterial) aimAtDisk(material, position)
  }

  /** Brightness of a light group, 1 being its resting level. */
  setGlow(group, level) {
    this.material(group).color.set(this._colors[group] ?? LIGHTS[group].color).multiplyScalar(LIGHTS[group].brightness * level)
  }

  /** Brightness of the light that glowing parts cast on the surfaces around them. */
  setSpill(level) { this._spill.value = level }

  _light(group) {
    const material = new THREE.MeshBasicMaterial()
    material.color.set(this._colors[group] ?? LIGHTS[group].color).multiplyScalar(LIGHTS[group].brightness)
    material.onBeforeCompile = fill
    material.customProgramCacheKey = () => 'hull-light'
    return material
  }

  _surface(group) {
    const look = SURFACES[group] ?? SURFACES.frame
    const material = new THREE.MeshStandardMaterial({
      color: this._colors[group] ?? look.color,
      metalness: look.metalness,
      roughness: look.roughness,
      envMap: spaceEnvironment(Experience.getInstance().renderer.instance),
      envMapIntensity: 1.0,
    })
    const uniforms = {
      uPlates: { value: look.plates },
      uTone: { value: look.tone },
      uWear: { value: look.wear },
      uWorn: { value: new THREE.Color(look.worn) },
      uSpill: this._spill,
    }
    material.onBeforeCompile = (shader) => detail(shader, uniforms)
    material.customProgramCacheKey = () => 'hull'
    aimAtDisk(material, this._place)
    return material
  }
}

/** Glowing parts are brightest where they face the viewer, as if full of light. An even colour looks like a sticker. */
function fill(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      varying vec3 vFacing;
      varying vec3 vToEye;`)
    .replace('#include <project_vertex>', `#include <project_vertex>
      vFacing = normalMatrix * normal;
      vToEye = -mvPosition.xyz;`)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vFacing;
      varying vec3 vToEye;`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float facing = clamp(dot(normalize(vFacing), normalize(vToEye)), 0.0, 1.0);
      diffuseColor.rgb *= mix(0.35, 1.2, facing * facing);`)
}

function detail(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms)
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      attribute vec3 _shade;
      attribute vec3 _spill;
      varying vec3 vShade;
      varying vec3 vSpill;
      varying vec3 vSpot;
      varying vec3 vSide;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vShade = _shade;
      vSpill = _spill * _spill;
      vSpot = position;
      vSide = normal;`)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${DETAIL}`)
    .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${WEATHER}`)
    .replace('#include <aomap_fragment>', SHADE)
}

const DETAIL = /* glsl */`
  uniform float uPlates;
  uniform float uTone;
  uniform float uWear;
  uniform vec3 uWorn;
  uniform float uSpill;
  varying vec3 vShade;
  varying vec3 vSpill;
  varying vec3 vSpot;
  varying vec3 vSide;

  float hash12(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }

  float grain(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }

  // Plates of very different sizes: each square is cut again and again, and some pieces stay large.
  // Returns the distance to the nearest seam and a number for the plate.
  vec2 plateAt(vec2 p, float size) {
    vec2 low = floor(p / size) * size;
    vec2 high = low + size;
    float id = hash12(low / size + 7.3);
    for (int i = 0; i < 4; i++) {
      vec2 extent = high - low;
      bool across = extent.x > extent.y;
      float at = mix(0.28, 0.72, fract(id * 57.31));
      vec2 cut = low + extent * at;
      bool before = across ? p.x < cut.x : p.y < cut.y;
      if (across) { if (before) high.x = cut.x; else low.x = cut.x; }
      else { if (before) high.y = cut.y; else low.y = cut.y; }
      id = fract(id * 91.73 + (before ? 0.17 : 0.61));
      if (id < 0.22) break;
    }
    vec2 d = min(p - low, high - p);
    return vec2(min(d.x, d.y), id);
  }
`

// Runs before lighting: plates, streaks along the hull, grime in recesses, bare metal on edges.
const WEATHER = /* glsl */`
  vec3 facing = abs(vSide);
  vec2 flatSpot = facing.y > max(facing.x, facing.z) ? vSpot.zx : (facing.x > facing.z ? vSpot.zy : vSpot.xy);
  float seam = 0.0;
  if (uPlates > 0.0) {
    vec2 plate = plateAt(flatSpot, uPlates);
    float pixel = max(length(fwidth(flatSpot)) * 0.7, 1e-4);
    seam = (1.0 - smoothstep(0.004, 0.004 + pixel, plate.x)) * clamp(0.012 / pixel, 0.0, 1.0);
    diffuseColor.rgb *= 1.0 + (plate.y - 0.5) * uTone;
    roughnessFactor += (plate.y - 0.5) * 0.18;
    diffuseColor.rgb *= 1.0 - seam * 0.3;
  }
  float smudge = grain(vSpot * 1.7) * 0.6 + grain(vSpot * 5.3) * 0.4;
  float streak = grain(vec3(vSpot.x * 16.0, vSpot.y * 16.0, vSpot.z * 1.1));
  diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(0.5, 0.95, streak) - 0.12 * smoothstep(0.45, 0.8, smudge);
  roughnessFactor = clamp(roughnessFactor + (smudge - 0.5) * 0.3, 0.05, 1.0);

  float sheltered = smoothstep(0.0, 0.75, vShade.r) * smoothstep(0.0, 0.8, vShade.b);
  diffuseColor.rgb *= mix(vec3(0.38, 0.35, 0.33), vec3(1.0), sheltered);

  float worn = smoothstep(0.62, 0.98, vShade.g + (grain(vSpot * 11.0) - 0.62) * 0.7) * uWear;
  diffuseColor.rgb = mix(diffuseColor.rgb, uWorn, worn);
  metalnessFactor = mix(metalnessFactor, 0.9, worn);
  roughnessFactor = mix(roughnessFactor, 0.34, worn);
`

// Runs after lighting: recesses lose ambient light first, then direct light; glowing parts add theirs.
// Direct light is capped softly, so plates keep their detail beside the blazing disk.
const SHADE = /* glsl */`
  float ambientShade = mix(0.06, 1.0, vShade.r) * mix(0.3, 1.0, smoothstep(0.0, 0.85, vShade.b));
  float directShade = mix(0.25, 1.0, smoothstep(0.0, 0.55, vShade.r));
  reflectedLight.indirectDiffuse *= ambientShade;
  reflectedLight.indirectSpecular *= ambientShade * (1.0 - seam * 0.7);
  reflectedLight.directDiffuse *= directShade;
  reflectedLight.directSpecular *= directShade * (1.0 - seam * 0.7);
  vec3 lit = reflectedLight.directDiffuse;
  vec3 shine = reflectedLight.directSpecular;
  reflectedLight.directDiffuse /= 1.0 + 0.75 * max(lit.r, max(lit.g, lit.b));
  reflectedLight.directSpecular /= 1.0 + 0.5 * max(shine.r, max(shine.g, shine.b));
  totalEmissiveRadiance += vSpill * uSpill * (diffuseColor.rgb + 0.04);
`
