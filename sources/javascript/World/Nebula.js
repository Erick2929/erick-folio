import * as THREE from 'three'
import Experience from '../Experience.js'
import { paintSphere } from '../Render/spherePainter.js'
import { isTouchDevice } from '../utils/device.js'

/** The pole of the galaxy: its band of stars circles the sky at right angles to this. */
export const GALAXY_POLE = new THREE.Vector3(0.35, 1, 0.2).normalize()
/** The bright middle of the galaxy lies about this way. */
const GALAXY_CORE = new THREE.Vector3(-0.8, 0, 0.6)

/** Clouds of glowing gas: where they lie, how wide they spread, and their colour at the heart and the rim. */
const CLOUDS = [
  { toward: [-420, 210, 200], spread: 0.8, heart: '#a08cff', rim: '#2a2f8f' },
  { toward: [380, -60, -420], spread: 0.75, heart: '#35c3c9', rim: '#0c3a63' },
  { toward: [60, 240, -520], spread: 0.6, heart: '#ff5f7e', rim: '#5a1c5e' },
  { toward: [-260, -240, -380], spread: 0.6, heart: '#ffb066', rim: '#5d2418' },
]

const SKY = /* glsl */`
  uniform vec3 uPole;
  uniform vec3 uCore;
  uniform vec4 uClouds[${CLOUDS.length}];
  uniform vec3 uHearts[${CLOUDS.length}];
  uniform vec3 uRims[${CLOUDS.length}];

  vec4 paint(vec3 p) {
    vec3 fold = vec3(fbm(p * 2.1), fbm(p * 2.1 + 5.2), fbm(p * 2.1 + 9.7));

    // The galaxy from the inside: a band of stars too far away to tell apart, brightest at its core.
    float bulge = smoothstep(-0.1, 1.0, dot(p, uCore));
    float height = dot(p, uPole) + 0.08 * fold.x;
    float band = exp(-height * height / mix(0.008, 0.040, bulge * bulge));
    float drifts = max(0.0, 0.42 + 0.9 * fbm(p * 5.0 + fold) + 0.7 * fbm(p * 24.0));
    vec3 light = mix(vec3(0.34, 0.45, 0.95), vec3(1.0, 0.73, 0.62), bulge * bulge) * band * drifts * mix(0.07, 0.17, bulge * bulge);
    vec3 speck = hash33(floor(p * 700.0));
    light += mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.85, 0.7), speck.z) * step(0.80, speck.x) * pow(speck.y, 14.0) * band * drifts * mix(0.15, 0.45, bulge);

    // Dust drifts in front of it, thickest along the middle.
    float lanes = fbm(p * 3.6 + 1.9 * fold) + 0.26 * exp(-height * height / 0.0025) - 0.03;
    light *= mix(vec3(1.0), vec3(0.12, 0.06, 0.05), smoothstep(-0.02, 0.26, lanes));

    // Gas folds into sheets and threads, hot at the heart and cold at the rim.
    float sheets = fbm(p * 3.0 + 2.4 * fold) + 0.5;
    float threads = ridges(p * 3.4 + 1.8 * fold);
    float gas = smoothstep(0.32, 1.15, sheets * (0.55 + 0.9 * threads * threads));
    for (int i = 0; i < ${CLOUDS.length}; i++) {
      float d = distance(p, uClouds[i].xyz) / uClouds[i].w;
      float near = exp(-d * d * 2.4);
      light += mix(uRims[i], uHearts[i], smoothstep(0.1, 0.75, gas * near)) * gas * near * 0.34;
      light += uRims[i] * near * 0.018;
    }

    float grain = (hash33(p * 900.0).x - 0.5) / 255.0;
    return vec4(pow(light, vec3(1.0 / 2.2)) + grain, 1.0);
  }
`

const VERTEX = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    // Infinitely far away: only turning the camera moves it.
    gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  }
`

const FRAGMENT = /* glsl */`
  uniform sampler2D uSky;
  uniform vec3 uVoid;
  varying vec2 vUv;
  void main() {
    gl_FragColor = vec4(uVoid + pow(texture2D(uSky, vUv).rgb, vec3(2.2)), 1.0);
  }
`

/** The sky behind the stars: the galaxy's band and clouds of glowing gas. Pure set dressing. */
export default class Nebula {
  constructor() {
    const { scene } = Experience.getInstance()
    const core = GALAXY_CORE.clone().addScaledVector(GALAXY_POLE, -GALAXY_CORE.dot(GALAXY_POLE)).normalize()
    const sky = paintSphere(SKY, {
      uPole: GALAXY_POLE,
      uCore: core,
      uClouds: CLOUDS.map(({ toward, spread }) => new THREE.Vector4(...new THREE.Vector3(...toward).normalize(), spread)),
      uHearts: CLOUDS.map(({ heart }) => new THREE.Color(heart)),
      uRims: CLOUDS.map(({ rim }) => new THREE.Color(rim)),
    }, isTouchDevice() ? 2048 : 4096)

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1000, 96, 64),
      new THREE.ShaderMaterial({
        vertexShader: VERTEX, fragmentShader: FRAGMENT,
        uniforms: { uSky: { value: sky }, uVoid: { value: scene.background } },
        side: THREE.BackSide, depthTest: false, depthWrite: false,
      })
    )
    dome.frustumCulled = false
    dome.renderOrder = -1000
    scene.add(dome)
  }
}
