import * as THREE from 'three'
import Experience from '../Experience.js'
import HullFinish from '../Render/HullFinish.js'
import { makeLabelSprite } from '../utils/labels.js'
import { buildBeacon, animateBeacon } from './Beacon.js'
import { lightShaft } from './glow.js'
import { createModel } from './models.js'

/** What a gate's rim of light says about it. Above 1 it blooms. */
const LIGHTS = {
  next: { color: 0xffb35c, brightness: 1.9 },
  upcoming: { color: 0x5b6470, brightness: 1.1 },
  passed: { color: 0x4fd18a, brightness: 1.3 },
}
/** The course radius that the gate model was built for (see scripts/models/gate.mjs). */
const MODEL_RADIUS = 12
const _tmp = new THREE.Vector3()

/**
 * Race beacons and gate rings for every course. Gates stay hidden until a course is shown.
 * `courses` holds resolved world-space gate positions for the Race rules to consume.
 */
export default class RaceCourse {
  constructor(layout, blackHole) {
    const exp = Experience.getInstance()
    this.scene = exp.scene
    this.ticker = exp.ticker
    this._blackHole = blackHole

    this.courses = {}
    this.beacons = []
    this._gateMeshes = {}
    this._beaconGroups = []
    this._activeCourse = null
    this._nextIndex = 0

    for (const [id, course] of Object.entries(layout.courses)) this._buildCourse(id, course)
    // Finds the next gate from far away. It starts outside the widest one, so the opening stays clear.
    this._beam = lightShaft(LIGHTS.next.color, 1.6, 110, 16)
    this._beam.visible = false
    this.scene.add(this._beam)
    this.ticker.events.on('tick', (delta, elapsed) => this._update(delta, elapsed), 3)
  }

  _resolve(gate) {
    const p = new THREE.Vector3(...gate.position)
    return gate.local ? this._blackHole.group.localToWorld(p) : p
  }

  _buildCourse(id, course) {
    const gates = course.gates.map((g) => ({ position: this._resolve(g), radius: g.radius, axis: g.axis || null }))
    this.courses[id] = { name: course.name, gates }

    const group = new THREE.Group()
    group.visible = false
    this.scene.add(group)
    const meshes = gates.map((gate, i) => this._buildGate(group, gates, gate, i))
    this._gateMeshes[id] = { group, meshes }

    const beaconPos = new THREE.Vector3(...course.beacon)
    this._buildBeacon(beaconPos, course, id)
  }

  _buildGate(group, gates, gate, index) {
    const finish = new HullFinish()
    finish.aimFrom(gate.position)
    const ring = createModel('gate', finish)
    ring.scale.setScalar(gate.radius / MODEL_RADIUS)
    const film = createFilm(gate.radius * 0.97)
    const holder = new THREE.Group()
    holder.position.copy(gate.position)
    holder.add(ring)
    holder.add(film)

    if (gate.axis === 'y') {
      holder.rotation.x = Math.PI / 2
    } else {
      const prev = gates[index - 1]?.position ?? gates[index + 1]?.position ?? gate.position
      const next = gates[index + 1]?.position ?? gate.position
      _tmp.copy(next).sub(prev)
      if (_tmp.lengthSq() < 1e-6) _tmp.set(0, 0, 1)
      holder.lookAt(gate.position.clone().add(_tmp))
    }

    const label = makeLabelSprite(String(index + 1), { color: '#ffb35c', width: 7 })
    label.position.set(0, gate.radius + 3, 0)
    if (gate.axis === 'y') label.position.set(0, 0, -(gate.radius + 3))
    holder.add(label)
    group.add(holder)
    return { holder, finish, film, label }
  }

  _buildBeacon(position, course, courseId) {
    this._beaconGroups.push(buildBeacon(this.scene, position, { label: course.beaconLabel, sub: course.hidden ? 'HIDDEN COURSE' : 'HOLD POSITION TO START' }))

    this.beacons.push({
      id: `race-${courseId}`, kind: 'race', courseId, name: course.name, objectiveId: null,
      scanRange: 16, radius: 4, data: null, required: false, label: course.name, color: 0xffb35c,
      getPosition: (out) => out.copy(position),
    })
  }

  showCourse(courseId) {
    this.hideCourse()
    const entry = this._gateMeshes[courseId]
    if (!entry) return
    entry.group.visible = true
    this._activeCourse = courseId
    this.setNextGate(0)
  }

  hideCourse() {
    if (!this._activeCourse) return
    this._gateMeshes[this._activeCourse].group.visible = false
    this._activeCourse = null
    this._beam.visible = false
  }

  setNextGate(index) {
    if (!this._activeCourse) return
    this._nextIndex = index
    this._gateMeshes[this._activeCourse].meshes.forEach((m, i) => {
      const state = i < index ? 'passed' : i === index ? 'next' : 'upcoming'
      light(m, state)
      m.film.visible = state === 'next'
      m.label.material.opacity = state === 'passed' ? 0.3 : 0.95
    })
  }

  nextGatePosition(out) {
    const gate = this.courses[this._activeCourse]?.gates[this._nextIndex]
    return gate ? out.copy(gate.position) : null
  }

  _update(delta, elapsed) {
    for (const b of this._beaconGroups) animateBeacon(b, elapsed)
    if (!this._activeCourse) return
    const next = this._gateMeshes[this._activeCourse].meshes[this._nextIndex]
    if (next) {
      light(next, 'next', 1 + 0.35 * Math.sin(elapsed * 6))
      next.film.material.uniforms.uTime.value = elapsed
      this._beam.visible = true
      this._beam.position.copy(next.holder.position)
      this._beam.material.opacity = 0.5 + 0.2 * Math.sin(elapsed * 3)
    } else {
      this._beam.visible = false
    }
  }
}

function light(gate, state, level = 1) {
  const { color, brightness } = LIGHTS[state]
  gate.finish.material('glow_signal').color.setHex(color).multiplyScalar(brightness * level)
}

/** A thin film of light across the next gate, thicker toward the rim, with ripples running inward. */
function createFilm(radius) {
  return new THREE.Mesh(new THREE.CircleGeometry(radius, 48), new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(LIGHTS.next.color) }, uTime: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float r = clamp(length(vUv - 0.5) * 2.0, 0.0, 1.0);
        float ripple = 0.5 + 0.5 * sin(r * 24.0 + uTime * 5.0);
        gl_FragColor = vec4(uColor, 0.015 + 0.22 * r * r * r * r + 0.035 * ripple * r);
      }
    `,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  }))
}
