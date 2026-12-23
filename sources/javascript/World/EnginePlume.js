import * as THREE from 'three'
import { SHIP_LAYER } from '../Renderer.js'

const VERTEX = /* glsl */`
  uniform float uTime;
  uniform float uBoost;
  varying float vAlong;
  varying float vFacing;
  varying float vAround;
  void main() {
    vAlong = -position.z;
    vAround = atan(position.y, position.x);
    float flutter = 1.0 + 0.05 * sin(vAlong * 30.0 - uTime * 60.0);
    float width = mix(1.0, 0.18, pow(vAlong, 0.75)) * flutter;
    vec3 shaped = vec3(position.xy * width, position.z);
    vec4 mv = modelViewMatrix * vec4(shaped, 1.0);
    vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }
`

const FRAGMENT = /* glsl */`
  uniform float uTime;
  uniform float uPower;
  uniform float uBoost;
  varying float vAlong;
  varying float vFacing;
  varying float vAround;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }

  void main() {
    // Smoothed edges read a little past the ends of a varying, and pow() of a negative is not a number.
    float along = clamp(vAlong, 0.0, 1.0);
    float facing = clamp(vFacing, 0.0, 1.0);
    float streaks = 0.55 + 0.6 * noise(vec2(vAround * 3.0, along * 7.0 - uTime * 16.0));
    float diamonds = 1.0 + uBoost * 2.2 * pow(abs(cos(along * 15.7)), 10.0) * (1.0 - along);
    float fade = pow(1.0 - along, 1.7) * smoothstep(0.0, 0.03, along);
    float light = pow(facing, 1.3) * fade * streaks * diamonds * uPower;
    vec3 cool = mix(vec3(0.10, 0.48, 1.0), vec3(0.16, 0.40, 1.0), uBoost);
    vec3 color = mix(vec3(0.80, 0.96, 1.0), cool, smoothstep(0.0, 0.35, along));
    gl_FragColor = vec4(color * light * mix(1.9, 3.6, uBoost), light);
  }
`

/**
 * The exhaust of one engine, pointing along -z: a hot core inside a soft sheath. It stretches with
 * thrust, and boost turns it longer, bluer and lined with shock diamonds.
 */
export default class EnginePlume {
  constructor({ position, radius }) {
    this.object = new THREE.Group()
    this.object.position.copy(position)
    this._radius = radius
    this._uniforms = { uTime: { value: Math.random() * 10 }, uPower: { value: 0 }, uBoost: { value: 0 } }

    const material = new THREE.ShaderMaterial({
      uniforms: this._uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    })
    const shape = new THREE.CylinderGeometry(1, 1, 1, 28, 16, true).rotateX(Math.PI / 2).translate(0, 0, -0.5)
    this._sheath = new THREE.Mesh(shape, material)
    this._core = new THREE.Mesh(shape, material)
    this.object.add(this._sheath, this._core)
    this.object.traverse((o) => o.layers.set(SHIP_LAYER))
  }

  /** `thrust` and `boost` are 0..1. */
  update(delta, thrust, boost) {
    const length = this._radius * (2.2 + thrust * 5 + boost * 9)
    this._sheath.scale.set(this._radius, this._radius, length)
    this._core.scale.set(this._radius * 0.5, this._radius * 0.5, length * 0.7)
    this._uniforms.uTime.value += delta
    this._uniforms.uPower.value = 0.35 + thrust * 0.5 + boost * 0.45
    this._uniforms.uBoost.value = boost
  }
}
