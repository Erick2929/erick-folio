import * as THREE from 'three'
import { SHIP_LAYER } from '../Renderer.js'
import HullFinish from '../Render/HullFinish.js'
import { createModel } from './models.js'

const RECOIL_TRAVEL = 0.34
const MUZZLE = new THREE.Vector3(0, 0, 1.5)
const COLD_LENS = new THREE.Color(0.08, 0.55, 0.75)
const HOT_LENS = new THREE.Color(2.6, 0.75, 0.16)
const HOT_METAL = new THREE.Color(0.6, 0.075, 0.008)

const FLASH_VERTEX = /* glsl */`
  uniform float uSize;
  varying vec2 vSpot;
  void main() {
    vSpot = position.xy * 2.0;
    vec4 centre = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    centre.xy += position.xy * uSize;
    gl_Position = projectionMatrix * centre;
  }
`

const FLASH_FRAGMENT = /* glsl */`
  uniform float uFlash;
  uniform float uSeed;
  varying vec2 vSpot;
  void main() {
    float r = length(vSpot);
    float a = atan(vSpot.y, vSpot.x) + uSeed * 6.283;
    float spikes = pow(abs(cos(a * 2.0)), 26.0) + 0.55 * pow(abs(cos(a * 3.0 + uSeed * 11.0)), 40.0);
    float core = exp(-r * r * 60.0);
    float star = exp(-r * 4.6) * spikes;
    float haze = exp(-r * 5.5) * 0.35;
    float light = (core * 3.0 + star * 1.8 + haze) * smoothstep(1.0, 0.55, r) * uFlash;
    vec3 color = mix(vec3(0.22, 0.72, 1.0), vec3(1.0), clamp(core * 1.8 + star * 0.5, 0.0, 1.0));
    gl_FragColor = vec4(color * light * 2.4, light);
  }
`

const RING_VERTEX = /* glsl */`
  varying vec2 vSpot;
  void main() {
    vSpot = position.xy * 2.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const RING_FRAGMENT = /* glsl */`
  uniform float uRecoil;
  varying vec2 vSpot;
  void main() {
    float r = length(vSpot);
    float front = exp(-pow(abs(r - 0.82) * 26.0, 2.0));
    float wake = smoothstep(0.2, 0.82, r) * smoothstep(0.84, 0.8, r) * 0.16;
    float light = (front + wake) * uRecoil * uRecoil;
    gl_FragColor = vec4(vec3(0.35, 0.8, 1.0) * light * 1.6, light);
  }
`

const JET_VERTEX = /* glsl */`
  varying float vAlong;
  varying float vFacing;
  void main() {
    vAlong = uv.y;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }
`

const JET_FRAGMENT = /* glsl */`
  uniform float uFlash;
  varying float vAlong;
  varying float vFacing;
  void main() {
    float light = pow(clamp(vFacing, 0.0, 1.0), 1.5) * pow(clamp(1.0 - vAlong, 0.0, 1.0), 1.6) * uFlash;
    vec3 color = mix(vec3(1.0), vec3(0.2, 0.7, 1.0), smoothstep(0.0, 0.5, vAlong));
    gl_FragColor = vec4(color * light * 3.0, light);
  }
`

/**
 * One of the ship's energy emitters. Given the state of its barrel, it draws the whole shot: the
 * barrel slides back, light runs up the coils, the muzzle flashes and throws a shock ring and light on
 * the hull, and the head glows orange once it runs hot.
 */
export default class CannonMount {
  constructor(position) {
    this.object = new THREE.Group()
    this.object.position.copy(position)

    this.finish = new HullFinish()
    this._barrel = createModel('ship/cannon', this.finish, { layer: SHIP_LAYER })
    this.object.add(this._barrel)

    this._shot = { uFlash: { value: 0 }, uSeed: { value: 0 }, uSize: { value: 4.4 }, uRecoil: { value: 0 } }
    this._muzzle = new THREE.Group()
    this._muzzle.position.copy(MUZZLE)
    this.object.add(this._muzzle)

    const glow = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }
    this._star = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: this._shot, vertexShader: FLASH_VERTEX, fragmentShader: FLASH_FRAGMENT, ...glow }))
    this._star.frustumCulled = false
    const cone = new THREE.CylinderGeometry(0.5, 0.1, 2.6, 18, 1, true).rotateX(Math.PI / 2).translate(0, 0, 1.3)
    this._jet = new THREE.Mesh(cone, new THREE.ShaderMaterial({ uniforms: this._shot, vertexShader: JET_VERTEX, fragmentShader: JET_FRAGMENT, ...glow }))
    this._ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: this._shot, vertexShader: RING_VERTEX, fragmentShader: RING_FRAGMENT, ...glow }))
    this._light = new THREE.PointLight(0x7fdcff, 0, 12, 2)
    this._light.position.set(0, 0.35, 0.3)
    this._muzzle.add(this._star, this._jet, this._ring, this._light)
    this.object.traverse((o) => o.layers.set(SHIP_LAYER))
  }

  /** World position of the muzzle, where a bolt starts. */
  muzzle(out) { return this._muzzle.getWorldPosition(out) }

  /** Draws the barrel's state: `recoil`, `flash` and `heat`, each 0..1 (see Game/Cannons.js). */
  show({ recoil, flash, heat }) {
    const fired = flash > this._shot.uFlash.value
    if (fired) this._shot.uSeed.value = Math.random()

    this._barrel.position.z = -RECOIL_TRAVEL * recoil
    this._muzzle.position.z = MUZZLE.z - RECOIL_TRAVEL * recoil
    this._shot.uFlash.value = flash
    this._star.visible = this._jet.visible = flash > 0
    this._light.intensity = flash * 130 + recoil * 10

    this._ring.visible = recoil > 0
    this._ring.scale.setScalar(0.5 + (1 - recoil) * 3.2)
    this._shot.uRecoil.value = recoil

    this.finish.setGlow('glow_coil', 1 + recoil * 7)
    this.finish.material('glow_muzzle').color.lerpColors(COLD_LENS, HOT_LENS, heat * heat).addScalar(flash * 3)
    this.finish.material('muzzle').emissive.copy(HOT_METAL).multiplyScalar(heat * heat)
  }
}
