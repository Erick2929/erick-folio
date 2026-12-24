import * as THREE from 'three'
import { paintSphere } from '../Render/spherePainter.js'
import { isTouchDevice } from '../utils/device.js'
import { DISK_LIGHT } from './BlackHole.js'
import { RING_DENSITY } from './planetVisuals.js'

// Each recipe describes one kind of ground: its colour, its height, how rough it is and how much it glows.
const GROUND = /* glsl */`
  uniform float uSeed;
  uniform vec3 uBase;
  uniform vec3 uBands;

  struct Ground { vec3 color; float height; float rough; float glow; };

  // Bowls with raised rims. "share" is how many of the possible places have one.
  float craters(vec3 p, float scale, float share) {
    p *= scale;
    vec3 i = floor(p);
    vec3 f = fract(p);
    float height = 0.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
      vec3 cell = vec3(x, y, z);
      vec3 r = hash33(i + cell);
      if (fract(r.x * 7.7 + r.y * 3.3) > share) continue;
      float size = mix(0.22, 0.62, r.z * r.z);
      float d = length(cell + r * 0.8 + 0.1 - f) / size;
      float bowl = -0.75 * smoothstep(1.0, 0.45, d);
      float rim = d - 1.0;
      height += size * (bowl + 0.42 * exp(-rim * rim * (rim > 0.0 ? 9.0 : 60.0)));
    }
    return height;
  }
`

const PAINT = /* glsl */`
  uniform bool uShape;
  uniform float uRelief;

  // One map holds the colour and the glow, the other the slope and the roughness.
  vec4 paint(vec3 p) {
    if (!uShape) {
      Ground here = groundAt(p);
      return vec4(pow(clamp(here.color, 0.0, 1.0), vec3(1.0 / 2.2)), here.glow);
    }
    const float STEP = 0.003;
    vec3 east = normalize(vec3(p.z, 0.0, -p.x));
    vec3 north = cross(p, east);
    vec3 height;
    float rough;
    for (int i = 0; i < 3; i++) {
      Ground spot = groundAt(normalize(p + STEP * (i == 1 ? east : i == 2 ? north : vec3(0.0))));
      height[i] = spot.height;
      if (i == 0) rough = spot.rough;
    }
    vec3 n = normalize(vec3((height.x - height.yz) / STEP * uRelief * 6.0, 1.0));
    return vec4(n * 0.5 + 0.5, rough);
  }
`

const OCEAN = GROUND + /* glsl */`
  Ground groundAt(vec3 p) {
    vec3 q = p * 1.7 + uSeed;
    float land = fbm(q + 0.35 * fbm(q * 1.3)) + 0.16 * (ridges(q * 1.6) - 0.5);
    float shore = smoothstep(-0.02, 0.03, land);
    float hills = shore * (land * 1.4 + 0.5 * ridges(q * 3.1));
    vec3 water = mix(uBase * 0.35, uBands * 0.85, smoothstep(-0.32, 0.0, land));
    vec3 ground = mix(vec3(0.035, 0.10, 0.09), vec3(0.23, 0.25, 0.20), smoothstep(0.1, 0.75, hills));
    ground = mix(ground, vec3(0.75, 0.82, 0.88), smoothstep(0.72, 0.95, hills));
    float pole = smoothstep(0.78, 0.86, abs(p.y) + 0.07 * fbm(p * 6.0));
    // Cities gather on the coasts, in clusters.
    float coast = shore * smoothstep(0.30, 0.02, land);
    float towns = smoothstep(0.05, 0.4, fbm(p * 7.0 + 40.0) + 0.12);
    vec3 r = hash33(floor(p * 150.0));
    float lamps = step(0.80, r.x) * r.y + 0.35 * smoothstep(0.62, 0.7, ridges(p * 13.0 + 5.0));
    return Ground(
      mix(mix(water, ground, shore), vec3(0.80, 0.88, 0.95), pole),
      hills * 0.9 + pole * 0.2,
      mix(mix(0.34, 0.95, shore), 0.7, pole),
      coast * towns * lamps * (1.0 - pole));
  }
` + PAINT

const GAS = GROUND + /* glsl */`
  Ground groundAt(vec3 p) {
    vec3 eyeA = normalize(vec3(0.6, -0.36, 0.7));
    vec3 eyeB = normalize(vec3(-0.75, 0.42, 0.3));
    vec3 q = swirl(swirl(p, eyeA, 0.34, 4.5), eyeB, 0.2, -4.0);
    float drift = fbm(q * vec3(2.2, 5.0, 2.2) + uSeed);
    float level = q.y + 0.055 * drift;
    float band = fbm(vec3(level * 5.5, uSeed * 1.7, 2.0)) * 1.7;
    float threads = fbm(vec3(q.x * 2.6, level * 26.0, q.z * 2.6) + 0.9 * drift + uSeed);
    float tone = clamp(0.5 + band + threads * 0.42, 0.0, 1.0);
    vec3 color = mix(uBase * 0.95, uBands, smoothstep(0.10, 0.70, tone));
    color = mix(color, mix(uBands, vec3(1.0), 0.55), smoothstep(0.68, 1.0, tone) * 0.75);
    float eye = exp(-pow(distance(p, eyeA) / 0.13, 2.0));
    color = mix(color, mix(uBands, vec3(1.0, 0.85, 0.8), 0.5), eye * 0.75);
    color *= 0.72 + 0.28 * smoothstep(1.0, 0.55, abs(p.y));
    // Curtains of light in a wavering oval around each pole.
    float lap = atan(p.z, p.x);
    float oval = abs(p.y) - 0.84 + 0.05 * fbm(vec3(p.x, p.z, sign(p.y)) * 2.2 + uSeed);
    float rays = 0.35 + 0.65 * smoothstep(-0.2, 0.5, noise(vec3(p.xz * 26.0, uSeed)));
    float aurora = exp(-oval * oval * (oval > 0.0 ? 260.0 : 2600.0)) * rays * (0.55 + 0.45 * sin(lap * 2.0 + uSeed));
    return Ground(color, tone, 0.78, aurora);
  }
` + PAINT

const MOLTEN = GROUND + /* glsl */`
  Ground groundAt(vec3 p) {
    vec3 q = p * 1.9 + uSeed;
    float plains = fbm(q);
    float height = plains * 1.1 + 0.55 * ridges(q * 1.7) + 0.35 * craters(p + 3.0, 5.0, 0.3) + 0.2 * craters(p + 7.0, 13.0, 0.4);
    // Fissures: thin where crests of noise cross zero, widest in the low plains.
    vec3 w = p * 3.1 + 0.5 * vec3(noise(q * 2.0), noise(q * 2.0 + 5.0), noise(q * 2.0 + 9.0)) + uSeed;
    float line = min(abs(noise(w)), abs(noise(w * 2.1 + 8.0)) * 1.5);
    float low = smoothstep(0.42, 0.05, height);
    float lava = smoothstep(0.055, 0.0, line) * low;
    float pools = smoothstep(-0.12, -0.34, plains) * (0.55 + 0.45 * noise(p * 22.0));
    vec3 rock = mix(uBase * 0.42, uBands * 0.9, smoothstep(0.05, 0.75, height + 0.2 * fbm(p * 9.0)));
    rock = mix(rock, vec3(0.035, 0.028, 0.026), smoothstep(0.35, 0.0, height) * 0.8);
    float glow = clamp(lava + pools * 0.6, 0.0, 1.0);
    return Ground(mix(rock, vec3(0.02, 0.012, 0.01), smoothstep(0.12, 0.0, line) * low), height - glow * 0.15, 0.95, glow);
  }
` + PAINT

const CRATERED = GROUND + /* glsl */`
  Ground groundAt(vec3 p) {
    float bowls = craters(p + uSeed, 2.6, 0.45) + 0.55 * craters(p + uSeed * 2.0, 6.5, 0.5) + 0.3 * craters(p + 4.0, 15.0, 0.5);
    float seas = smoothstep(-0.05, 0.25, fbm(p * 1.4 + uSeed));
    float height = bowls + 0.3 * fbm(p * 5.0);
    vec3 color = mix(uBase, uBands * 1.15, seas) * (0.75 + 0.45 * smoothstep(-0.3, 0.35, height) + 0.25 * fbm(p * 18.0));
    return Ground(color, height, 0.97, 0.0);
  }
` + PAINT

const ICE = GROUND + /* glsl */`
  Ground groundAt(vec3 p) {
    vec3 w = p * 2.4 + 0.25 * vec3(noise(p * 3.0), noise(p * 3.0 + 5.0), noise(p * 3.0 + 9.0)) + uSeed;
    float line = min(abs(noise(w)), min(abs(noise(w * 1.9 + 4.0)) * 1.3, abs(noise(w * 3.7 + 11.0)) * 2.0));
    float crack = smoothstep(0.045, 0.0, line);
    float height = 0.45 * craters(p + uSeed, 4.0, 0.25) + 0.5 * fbm(p * 3.0) - crack * 0.35;
    vec3 color = mix(uBands * 0.9, vec3(0.72, 0.86, 0.95), smoothstep(-0.25, 0.4, fbm(p * 2.2 + uSeed)));
    return Ground(mix(color, uBase * 0.7, crack * 0.85), height, mix(0.42, 0.8, crack), crack);
  }
` + PAINT

const CLOUDS = /* glsl */`
  uniform float uSeed;

  vec4 paint(vec3 p) {
    vec3 q = swirl(swirl(p, normalize(vec3(0.5, 0.45, 0.7)), 0.4, 3.4), normalize(vec3(-0.7, -0.4, 0.2)), 0.45, -3.0);
    vec3 w = q * vec3(2.0, 3.2, 2.0) + uSeed;
    float cover = fbm(w + 0.9 * fbm(w * 0.9 + 3.0)) + 0.14 * sin(q.y * 9.0);
    return vec4(1.0, 1.0, 1.0, smoothstep(0.0, 0.42, cover + 0.02));
  }
`

/** The kinds of ground a world can have (`terrain` in data/profile.js), and what glows in its dark. */
const TERRAINS = {
  ocean: { recipe: OCEAN, relief: 0.012, glow: 0xffc27a, glowPower: 1.5, onlyAtNight: 1 },
  gas: { recipe: GAS, relief: 0.004, glow: null, glowPower: 0.7, onlyAtNight: 1 },
  molten: { recipe: MOLTEN, relief: 0.022, glow: 0xff4a10, glowPower: 3.2, onlyAtNight: 0 },
  cratered: { recipe: CRATERED, relief: 0.03, glow: 0x000000, glowPower: 0, onlyAtNight: 1 },
  ice: { recipe: ICE, relief: 0.02, glow: 0x6fd0ff, glowPower: 0.5, onlyAtNight: 1 },
}

/**
 * The disk's light fades with the square of the distance, which would leave the outer worlds in the dark.
 * Each world gets this much instead, from the middle of the scene, where the disk is.
 */
const DAYLIGHT = 3.2
const DAYLIGHT_VARYINGS = /* glsl */`
  varying vec3 vLight;
  varying float vDaylight;
`
const DAYLIGHT_SETUP = /* glsl */`
  #ifdef USE_INSTANCING
    mat4 toWorld = modelMatrix * instanceMatrix;
  #else
    mat4 toWorld = modelMatrix;
  #endif
  vec3 centre = toWorld[3].xyz;
  vLight = normalize(-centre);
  vDaylight = ${DAYLIGHT.toFixed(1)} * dot(centre, centre) / ${DISK_LIGHT.toFixed(1)};
`

/** Maps are sized so that a pilot flying close by still sees sharp ground. */
const mapWidth = (radius) => (radius > 8 ? 2048 : 1024) / (isTouchDevice() ? 2 : 1)

/**
 * The surface of a world of this `radius`: painted ground with relief, lit by the black hole's disk, with
 * haze along its rim and whatever glows on its night side. `ring` is `{ normal, inner, outer }` when a
 * ring casts its shadow on it (see ringOf in planetVisuals.js). Expects the texture coordinates of a
 * SphereGeometry, and also dresses instanced meshes.
 */
export function planetSurface({ terrain, palette, seed, radius, ring = null }) {
  const { recipe, relief, glow, glowPower, onlyAtNight } = TERRAINS[terrain]
  const paints = { uSeed: seed, uRelief: relief, uBase: new THREE.Color(palette.base), uBands: new THREE.Color(palette.bands) }
  const material = new THREE.MeshStandardMaterial({
    map: paintSphere(recipe, { ...paints, uShape: false }, mapWidth(radius)),
    normalMap: paintSphere(recipe, { ...paints, uShape: true }, mapWidth(radius)),
    emissive: new THREE.Color(palette.emissive).multiplyScalar(0.35),
  })
  const uniforms = {
    uGlow: { value: new THREE.Color(glow ?? palette.atmosphere).multiplyScalar(glowPower) },
    uOnlyAtNight: { value: onlyAtNight },
    uHaze: { value: new THREE.Color(palette.atmosphere) },
    uRingNormal: { value: ring?.normal ?? new THREE.Vector3(0, 1, 0) },
    uRing: { value: new THREE.Vector2(ring?.inner ?? 0, ring?.outer ?? 0) },
  }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        ${DAYLIGHT_VARYINGS}
        varying vec3 vWorldNormal;
        varying vec3 vFromCentre;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${DAYLIGHT_SETUP}
        vWorldNormal = mat3(toWorld) * normal;
        vFromCentre = mat3(toWorld) * position;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        ${DAYLIGHT_VARYINGS}
        varying vec3 vWorldNormal;
        varying vec3 vFromCentre;
        uniform vec3 uGlow;
        uniform float uOnlyAtNight;
        uniform vec3 uHaze;
        uniform vec3 uRingNormal;
        uniform vec2 uRing;
        ${RING_DENSITY}`)
      .replace('#include <map_fragment>', `vec4 painted = texture2D(map, vMapUv);
        diffuseColor.rgb *= pow(painted.rgb, vec3(2.2));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = texture2D(normalMap, vNormalMapUv).a;')
      .replace('#include <aomap_fragment>', `
        float day = dot(normalize(vWorldNormal), vLight);
        float sun = vDaylight;
        if (uRing.y > 0.0) {
          // Follow the light back to the plane of the ring, and see how dense the ring is there.
          float away = -dot(vFromCentre, uRingNormal) / dot(vLight, uRingNormal);
          float at = (length(vFromCentre + vLight * away) - uRing.x) / (uRing.y - uRing.x);
          if (away > 0.0) sun *= 1.0 - 0.85 * ringDensity(at, 0.004);
        }
        reflectedLight.directDiffuse *= sun;
        reflectedLight.directSpecular *= sun;
        totalEmissiveRadiance += uGlow * painted.a * mix(1.0, smoothstep(0.12, -0.22, day), uOnlyAtNight);
        float edge = 1.0 - clamp(dot(nonPerturbedNormal, normalize(vViewPosition)), 0.0, 1.0);
        totalEmissiveRadiance += uHaze * edge * edge * edge * (0.10 + 0.75 * smoothstep(-0.3, 0.7, day));`)
  }
  material.customProgramCacheKey = () => 'planet'
  return material
}

/** A layer of clouds, for a sphere just above the ground of a world of this `radius`. */
export function planetClouds({ seed, radius }) {
  const material = new THREE.MeshStandardMaterial({
    map: paintSphere(CLOUDS, { uSeed: seed }, mapWidth(radius)),
    roughness: 1, transparent: true, depthWrite: false,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${DAYLIGHT_VARYINGS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${DAYLIGHT_SETUP}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${DAYLIGHT_VARYINGS}`)
      .replace('#include <map_fragment>', 'diffuseColor.a *= texture2D(map, vMapUv).a * 0.92;')
      .replace('#include <aomap_fragment>', 'reflectedLight.directDiffuse *= vDaylight;')
  }
  material.customProgramCacheKey = () => 'clouds'
  return material
}
