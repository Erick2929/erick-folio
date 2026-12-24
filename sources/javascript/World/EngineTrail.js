import * as THREE from 'three'
import { SHIP_LAYER } from '../Renderer.js'

/** A ribbon is a chain of points where its engine has been, this many seconds apart. */
const POINTS = 40
const SPACING = 1 / 40
const LIFE = (POINTS - 1) * SPACING
/** Moving farther than this in one frame is a jump, not flight. */
const JUMP = 20

const VERTEX = /* glsl */`
  attribute vec3 aAlong;
  attribute float aSide;
  attribute float aAge;
  attribute float aPower;
  varying float vSide;
  varying float vAge;
  varying float vPower;
  void main() {
    vSide = aSide;
    vAge = aAge;
    vPower = aPower;
    // The points are places in the world, whatever this mesh hangs from. The ribbon faces the camera.
    vec3 at = (viewMatrix * vec4(position, 1.0)).xyz;
    vec3 across = normalize(cross(mat3(viewMatrix) * aAlong, at) + vec3(1e-5, 0.0, 0.0));
    at += across * aSide * mix(0.12, 0.34, aAge) * (0.7 + 0.5 * aPower);
    // Fades out before it sweeps past the camera and fills the view.
    vPower *= smoothstep(3.0, 15.0, length(at));
    gl_Position = projectionMatrix * vec4(at, 1.0);
  }
`

const FRAGMENT = /* glsl */`
  varying float vSide;
  varying float vAge;
  varying float vPower;
  void main() {
    float across = clamp(1.0 - vSide * vSide, 0.0, 1.0);
    float fresh = clamp(1.0 - vAge, 0.0, 1.0);
    float light = across * across * fresh * fresh * vPower * smoothstep(0.0, 0.06, vAge);
    vec3 color = mix(vec3(0.12, 0.36, 1.0), vec3(0.62, 0.88, 1.0), across * across * across * fresh);
    gl_FragColor = vec4(color * light * 0.8, 1.0);
  }
`

/** Ribbons of light that linger where the engines have been and bend with every turn of the ship. */
export default class EngineTrail {
  /** `engines` is how many ribbons there are. Add `object` to anything in the scene. */
  constructor(engines) {
    this._engines = Array.from({ length: engines }, () => ({ places: new Float32Array(POINTS * 3), powers: new Float32Array(POINTS) }))
    this._clock = 0

    const corners = engines * POINTS * 2
    const geometry = new THREE.BufferGeometry()
    for (const [name, size] of [['position', 3], ['aAlong', 3], ['aSide', 1], ['aAge', 1], ['aPower', 1]]) {
      geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(corners * size), size))
    }
    geometry.attributes.aSide.array.forEach((_, i, sides) => { sides[i] = i % 2 ? 1 : -1 })
    const index = []
    for (let e = 0; e < engines; e++) {
      for (let i = 0; i < POINTS - 1; i++) {
        const a = (e * POINTS + i) * 2
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    }
    geometry.setIndex(index)

    this.object = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }))
    this.object.frustumCulled = false
    this.object.layers.set(SHIP_LAYER)
  }

  /** `places` are the engines' positions in the world and `power` (0..1) how hard they burn. */
  update(delta, places, power) {
    this._clock += delta
    const steps = Math.min(POINTS, Math.floor(this._clock / SPACING))
    this._clock %= SPACING
    this._engines.forEach((engine, e) => {
      const { x, y, z } = places[e]
      const [lastX, lastY, lastZ] = engine.places
      if (Math.hypot(x - lastX, y - lastY, z - lastZ) > JUMP) {
        for (let i = 0; i < POINTS; i++) engine.places.set([x, y, z], i * 3)
        engine.powers.fill(0)
      }
      for (let s = 0; s < steps; s++) {
        engine.places.copyWithin(3, 0)
        engine.powers.copyWithin(1, 0)
      }
      engine.places.set([x, y, z])
      engine.powers[0] = power
      this._draw(engine, e)
    })
    for (const attribute of Object.values(this.object.geometry.attributes)) attribute.needsUpdate = true
  }

  _draw({ places, powers }, e) {
    const { position, aAlong, aAge, aPower } = this.object.geometry.attributes
    for (let i = 0; i < POINTS; i++) {
      const newer = Math.max(0, i - 1) * 3
      const older = Math.min(POINTS - 1, i + 1) * 3
      const age = i === 0 ? 0 : Math.min(1, ((i - 1) * SPACING + this._clock) / LIFE)
      for (const corner of [0, 1]) {
        const v = (e * POINTS + i) * 2 + corner
        position.setXYZ(v, places[i * 3], places[i * 3 + 1], places[i * 3 + 2])
        aAlong.setXYZ(v, places[newer] - places[older], places[newer + 1] - places[older + 1], places[newer + 2] - places[older + 2])
        aAge.setX(v, age)
        aPower.setX(v, powers[i])
      }
    }
  }
}
