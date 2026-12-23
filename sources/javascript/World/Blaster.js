import * as THREE from 'three'
import Experience from '../Experience.js'
import { SHIP_LAYER } from '../Renderer.js'
import Burst from './Burst.js'

const POOL = 48
const IMPACTS = 16
const BOLT_SPEED = 170
const BOLT_LIFE = 1.3
const BOLT_LENGTH = 10
const IMPACT_SECONDS = 0.22
/** The cannons sit wide apart, so their shots are angled to meet this far ahead. */
const MEETING_DISTANCE = 95

const _dir = new THREE.Vector3()
const _pos = new THREE.Vector3()
const _quat = new THREE.Quaternion()
const _scale = new THREE.Vector3()
const _matrix = new THREE.Matrix4()
const _up = new THREE.Vector3(0, 1, 0)
const NOWHERE = new THREE.Matrix4().makeTranslation(0, -9999, 0)

// Bolts are ribbons that always turn their flat side to the camera, so they glow just as brightly for a
// player looking along them as from the side. The y axis of an instance reaches from its tail to its head.
const BOLT_VERTEX = /* glsl */`
  varying vec2 vSpot;
  void main() {
    vSpot = vec2(position.x * 2.0, position.y + 0.5);
    mat4 view = modelViewMatrix * instanceMatrix;
    vec3 along = view[1].xyz;
    vec3 at = view[3].xyz + along * (vSpot.y - 0.96);
    vec3 across = normalize(cross(along, at) + vec3(1e-5, 0.0, 0.0));
    gl_Position = projectionMatrix * vec4(at + across * vSpot.x * 0.42, 1.0);
  }
`

const BOLT_FRAGMENT = /* glsl */`
  varying vec2 vSpot;
  void main() {
    float across = min(abs(vSpot.x), 1.0);
    float along = clamp(vSpot.y, 0.0, 1.0);
    float core = exp(-across * across * 38.0);
    float halo = exp(-across * 5.0) * (1.0 - across) * 0.45;
    float light = (core + halo) * along * along * smoothstep(1.0, 0.95, along);
    vec3 color = mix(vec3(0.04, 0.42, 1.0), vec3(0.72, 0.96, 1.0), core * along);
    gl_FragColor = vec4(color * light * 5.0, light);
  }
`

const GLOW_VERTEX = /* glsl */`
  attribute float aSize;
  attribute float aLight;
  varying float vLight;
  uniform float uHeight;
  void main() {
    vLight = aLight;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * projectionMatrix[1][1] * uHeight * 0.5 / max(-mv.z, 0.5);
  }
`

const GLOW_FRAGMENT = /* glsl */`
  varying float vLight;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    if (r > 1.0 || vLight <= 0.0) discard;
    float light = (exp(-r * r * 22.0) * 1.4 + exp(-r * 4.0) * 0.45) * (1.0 - r) * vLight;
    vec3 color = mix(vec3(0.06, 0.5, 1.0), vec3(0.75, 0.96, 1.0), exp(-r * r * 40.0));
    gl_FragColor = vec4(color * light * 2.0, light);
  }
`

/**
 * Shots in flight. Each leaves a cannon's muzzle, converges ahead of the ship, and is handed every frame
 * to a `collide(position)` callback that says whether it hit something; a hit leaves a flash behind.
 */
export default class Blaster {
  constructor(ship) {
    const exp = Experience.getInstance()
    this.scene = exp.scene
    this.sizes = exp.sizes
    this.ship = ship
    this.sparks = new Burst({ layer: SHIP_LAYER, count: 240, size: 0.3 })
    this.bolts = Array.from({ length: POOL }, () => ({ active: false, position: new THREE.Vector3(), velocity: new THREE.Vector3(), life: 0 }))
    this._impacts = Array.from({ length: IMPACTS }, () => ({ position: new THREE.Vector3(), life: 0 }))
    this._nextImpact = 0

    const glowing = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ vertexShader: BOLT_VERTEX, fragmentShader: BOLT_FRAGMENT, side: THREE.DoubleSide, ...glowing }), POOL)
    this.mesh.frustumCulled = false
    for (let i = 0; i < POOL; i++) this.mesh.setMatrixAt(i, NOWHERE)
    this.scene.add(this.mesh)

    const glow = new THREE.BufferGeometry()
    glow.setAttribute('position', new THREE.BufferAttribute(new Float32Array((POOL + IMPACTS) * 3), 3))
    glow.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(POOL + IMPACTS), 1))
    glow.setAttribute('aLight', new THREE.BufferAttribute(new Float32Array(POOL + IMPACTS), 1))
    this._height = { value: 1 }
    this.glow = new THREE.Points(glow, new THREE.ShaderMaterial({ uniforms: { uHeight: this._height }, vertexShader: GLOW_VERTEX, fragmentShader: GLOW_FRAGMENT, ...glowing }))
    this.glow.frustumCulled = false
    this.scene.add(this.glow)
  }

  /** Fires the ship's next cannon if it is ready. Returns true when a shot left. */
  fire() {
    const bolt = this.bolts.find((b) => !b.active)
    if (!bolt || !this.ship.fireCannon(_pos)) return false
    this.ship.getForward(_dir).multiplyScalar(MEETING_DISTANCE).add(this.ship.position).sub(_pos).normalize()
    bolt.active = true
    bolt.position.copy(_pos)
    bolt.velocity.copy(_dir).multiplyScalar(BOLT_SPEED).add(this.ship.velocity)
    bolt.life = BOLT_LIFE
    this.sparks.spawn(_pos, 0x7fe0ff, 10, 9, this.ship.velocity)
    return true
  }

  update(dt, collide) {
    const { position, aSize, aLight } = this.glow.geometry.attributes
    this._height.value = this.sizes.height * this.sizes.pixelRatio
    const glowAt = (slot, at, size, light) => {
      position.setXYZ(slot, at.x, at.y, at.z)
      aSize.setX(slot, size)
      aLight.setX(slot, light)
    }

    this.bolts.forEach((bolt, i) => {
      if (!bolt.active) return
      bolt.life -= dt
      bolt.position.addScaledVector(bolt.velocity, dt)
      const hit = collide?.(bolt.position)
      if (hit) this._flash(bolt.position)
      if (hit || bolt.life <= 0) {
        bolt.active = false
        this.mesh.setMatrixAt(i, NOWHERE)
        glowAt(i, bolt.position, 0, 0)
        return
      }
      // The streak grows out of the muzzle instead of reaching back through the ship.
      const travelled = (BOLT_LIFE - bolt.life) * bolt.velocity.length()
      _quat.setFromUnitVectors(_up, _dir.copy(bolt.velocity).normalize())
      this.mesh.setMatrixAt(i, _matrix.compose(bolt.position, _quat, _scale.set(1, Math.min(BOLT_LENGTH, travelled), 1)))
      glowAt(i, bolt.position, 1.9, 0.7 * Math.min(1, bolt.life * 5))
    })

    this._impacts.forEach((impact, i) => {
      impact.life = Math.max(0, impact.life - dt / IMPACT_SECONDS)
      glowAt(POOL + i, impact.position, 5 + (1 - impact.life) * 9, impact.life * impact.life * 2.4)
    })

    this.mesh.instanceMatrix.needsUpdate = true
    position.needsUpdate = aSize.needsUpdate = aLight.needsUpdate = true
  }

  _flash(at) {
    const impact = this._impacts[this._nextImpact++ % IMPACTS]
    impact.position.copy(at)
    impact.life = 1
  }
}
