import * as THREE from 'three'
import Experience from '../Experience.js'
import { WORLD_LAYER } from '../Renderer.js'

const SPARK = 0
const FLASH = 1
const RING = 2

const SPARK_WIDTH = 0.15
/** Share of its speed a spark loses each second. */
const DRAG = 1.8

// Every particle is one point sprite. A spark's sprite is just big enough to hold the streak that its
// speed draws on the screen, and the fragment shader draws the streak inside it.
const VERTEX = /* glsl */`
  uniform float uHeight;
  attribute vec3 aVelocity;
  attribute vec3 aColor;
  attribute vec3 aLook; // which shape, width in units, life left (1 to 0)
  varying vec3 vColor;
  varying float vShape;
  varying float vLife;
  varying float vWidth;
  varying float vSize;
  varying vec2 vStreak;

  const float SHUTTER = 0.06;
  // As shares of the screen's height, so that a spark right in front of the camera stays a thin streak.
  const float LONGEST = 0.1;
  const float WIDEST = 0.005;

  void main() {
    vShape = aLook.x;
    vLife = aLook.z;
    vColor = aColor;
    float pixels = projectionMatrix[1][1] * uHeight * 0.5;
    vec4 head = modelViewMatrix * vec4(position, 1.0);
    vec4 tail = modelViewMatrix * vec4(position - aVelocity * SHUTTER, 1.0);
    float depth = max(-head.z, 1.0);
    vStreak = vShape < 0.5 ? (head.xy / depth - tail.xy / max(-tail.z, 1.0)) * pixels : vec2(0.0);
    vStreak *= min(1.0, LONGEST * uHeight / max(length(vStreak), 1.0));
    vWidth = max(aLook.y * pixels / depth, 1.4);
    if (vShape < 0.5) vWidth = min(vWidth, WIDEST * uHeight);
    vSize = vShape < 0.5 ? length(vStreak) + vWidth * 2.0 : vWidth;
    gl_Position = vLife > 0.0 ? projectionMatrix * mix(head, tail, vShape < 0.5 ? 0.5 : 0.0) : vec4(0.0, 0.0, 9.0, 1.0);
    gl_PointSize = vSize;
  }
`

const FRAGMENT = /* glsl */`
  varying vec3 vColor;
  varying float vShape;
  varying float vLife;
  varying float vWidth;
  varying float vSize;
  varying vec2 vStreak;

  void main() {
    vec2 p = (gl_PointCoord - 0.5) * vec2(vSize, -vSize);
    float r = length(p) / (vSize * 0.5);
    vec3 color;
    float light;
    if (vShape < 0.5) {
      vec2 reach = vStreak * 0.5;
      float along = clamp(dot(p, reach) / max(dot(reach, reach), 1e-3), -1.0, 1.0);
      float away = length(p - reach * along) / vWidth;
      light = exp(-away * away * 6.0) * mix(0.15, 1.0, along * 0.5 + 0.5) * vLife;
      color = mix(vColor, vec3(1.0), 0.7 * smoothstep(0.55, 1.0, vLife)) * 3.0;
    } else if (vShape < 1.5) {
      light = (exp(-r * r * 26.0) * 1.5 + exp(-r * 4.5) * 0.5) * clamp(1.0 - r, 0.0, 1.0) * vLife * vLife;
      color = mix(vColor, vec3(1.0), exp(-r * r * 40.0)) * 3.0;
    } else {
      float front = (r - (1.0 - vLife * vLife) * 0.9) * 18.0;
      light = exp(-front * front) * vLife * vLife * 0.6 * step(r, 1.0);
      color = mix(vColor, vec3(1.0), 0.3) * 1.5;
    }
    gl_FragColor = vec4(color, light);
  }
`

const STILL = new THREE.Vector3()
const _direction = new THREE.Vector3()

/**
 * Pooled bursts of light for pickups, impacts, scans and muzzles. `size` scales the width of the sparks,
 * `layer` is where they are drawn, and `count` how many can fly at once.
 */
export default class Burst {
  constructor({ layer = WORLD_LAYER, count = 700, size = 1 } = {}) {
    const exp = Experience.getInstance()
    this.sizes = exp.sizes
    this._size = size
    this._slot = 0
    this._drift = Array.from({ length: count }, () => new THREE.Vector3())
    this._fade = new Float32Array(count)

    const attribute = () => new THREE.BufferAttribute(new Float32Array(count * 3), 3)
    this._at = { position: attribute(), aVelocity: attribute(), aColor: attribute(), aLook: attribute() }
    const geometry = new THREE.BufferGeometry()
    for (const [name, values] of Object.entries(this._at)) geometry.setAttribute(name, values)
    this._height = { value: 1 }
    this.points = new THREE.Points(geometry, new THREE.ShaderMaterial({
      uniforms: { uHeight: this._height }, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }))
    this.points.frustumCulled = false
    this.points.layers.set(layer)
    exp.scene.add(this.points)
    exp.ticker.events.on('tick', (delta) => this._update(delta), 6)
  }

  /** Throws sparks in every direction. `carried` is the velocity of whatever threw them, which they keep. */
  spawn(position, color, count = 26, speed = 10, carried = STILL) {
    const tint = new THREE.Color(color)
    for (let n = 0; n < count; n++) {
      _direction.randomDirection().multiplyScalar(speed * (0.3 + Math.random() * 0.7))
      this._add(SPARK, { position, velocity: _direction, carried, tint, width: SPARK_WIDTH * this._size, seconds: 0.4 + Math.random() * 0.5 })
    }
  }

  /** Something blows up: a flash, a shock ring that grows to `radius`, and a shower of sparks. */
  explode(position, color, radius) {
    const tint = new THREE.Color(color)
    this._add(FLASH, { position, tint, width: radius * 2.6, seconds: 0.3 })
    this._add(RING, { position, tint, width: radius * 2, seconds: 0.55 })
    this.spawn(position, color, 40, radius * 4)
    this.spawn(position, 0xffffff, 14, radius * 6.5)
  }

  _add(shape, { position, velocity = STILL, carried = STILL, tint, width, seconds }) {
    const i = this._slot++ % this._fade.length
    this._at.position.setXYZ(i, position.x, position.y, position.z)
    this._at.aVelocity.setXYZ(i, velocity.x, velocity.y, velocity.z)
    this._at.aColor.setXYZ(i, tint.r, tint.g, tint.b)
    this._at.aLook.setXYZ(i, shape, width, 1)
    this._at.aColor.needsUpdate = true
    this._drift[i].copy(carried)
    this._fade[i] = 1 / seconds
  }

  _update(delta) {
    this._height.value = this.sizes.height * this.sizes.pixelRatio
    const { position, aVelocity, aLook } = this._at
    const slowed = Math.max(0, 1 - DRAG * delta)
    for (let i = 0; i < this._fade.length; i++) {
      const life = aLook.getZ(i)
      if (life <= 0) continue
      aLook.setZ(i, Math.max(0, life - delta * this._fade[i]))
      aVelocity.setXYZ(i, aVelocity.getX(i) * slowed, aVelocity.getY(i) * slowed, aVelocity.getZ(i) * slowed)
      position.setXYZ(i,
        position.getX(i) + (aVelocity.getX(i) + this._drift[i].x) * delta,
        position.getY(i) + (aVelocity.getY(i) + this._drift[i].y) * delta,
        position.getZ(i) + (aVelocity.getZ(i) + this._drift[i].z) * delta)
    }
    position.needsUpdate = aVelocity.needsUpdate = aLook.needsUpdate = true
  }
}
