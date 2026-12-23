import * as THREE from 'three'
import Experience from '../Experience.js'
import HullFinish from '../Render/HullFinish.js'
import { glowSprite } from './glow.js'
import { createModel } from './models.js'

const KINDS = {
  debris: { points: 100, hp: 1, radius: 2.4, color: 0xd6a06a, weight: 0.55 },
  drone: { points: 250, hp: 2, radius: 1.9, color: 0xff5c5c, weight: 0.35, colors: { paint: 0xd8281c } },
  core: { points: 500, hp: 1, radius: 1.4, color: 0xffd27a, weight: 0.10, colors: { glow_amber: 0xffd27a } },
}
const ALIVE_TARGET = 8
const DESPAWN_DISTANCE = 240
const OWN_LIGHT = 0.3

const _fwd = new THREE.Vector3()
const _tmp = new THREE.Vector3()
const _side = new THREE.Vector3()

/**
 * Targets for the range: debris, drones and cores that spawn ahead of the ship while a session
 * runs. Bolts are tested against them with `hitTest`; `applyHit` scores and destroys.
 */
export default class Targets {
  constructor() {
    const exp = Experience.getInstance()
    this.scene = exp.scene
    this.bursts = null
    this.active = []
    // One of each from the start, so that no session has to wait for a model to load.
    this._pool = Object.keys(KINDS).map((kind) => this._build(kind))
    this._running = false
    this._spawnTimer = 0
  }

  begin() {
    this._running = true
    this._spawnTimer = 0
  }

  end() {
    this._running = false
    for (const t of [...this.active]) this._release(t)
  }

  nearest(point) {
    let best = null
    let bestDist = Infinity
    for (const t of this.active) {
      const d = t.position.distanceTo(point)
      if (d < bestDist) { bestDist = d; best = t }
    }
    return best
  }

  hitTest(point, radius) {
    for (const t of this.active) {
      const limit = t.radius + radius
      if (t.position.distanceToSquared(point) <= limit * limit) return t
    }
    return null
  }

  /** Damages a target. Returns { destroyed, points }. */
  applyHit(target) {
    target.hp--
    target.flash = 0.15
    if (target.hp > 0) return { destroyed: false, points: Math.round(target.points * 0.4) }
    this.bursts?.explode(target.position, target.color, 3 + target.radius * 2)
    this._release(target)
    return { destroyed: true, points: target.points }
  }

  update(dt, ship, elapsed) {
    if (this._running) {
      this._spawnTimer -= dt
      if (this.active.length < ALIVE_TARGET && this._spawnTimer <= 0) {
        this._spawn(ship)
        this._spawnTimer = 0.45
      }
    }
    ship.getForward(_fwd)
    for (const t of [...this.active]) {
      t.age += dt
      if (t.kind === 'drone') {
        t.turn -= dt
        if (t.turn <= 0) { t.turn = 1.5 + Math.random() * 2; _side.set(Math.random() - 0.5, (Math.random() - 0.5) * 0.4, Math.random() - 0.5).normalize(); t.velocity.copy(_side).multiplyScalar(10) }
        const dist = t.position.distanceTo(ship.position)
        _tmp.copy(ship.position).sub(t.position).normalize()
        if (dist > 90) t.velocity.addScaledVector(_tmp, dt * 12)
        else if (dist < 28) t.velocity.addScaledVector(_tmp, -dt * 16)
      }
      t.position.addScaledVector(t.velocity, dt)
      t.body.position.copy(t.position)
      if (t.kind === 'drone') {
        // Drones keep their bullseye toward the ship.
        t.body.lookAt(ship.position)
        t.body.rotateZ(t.age * t.spin * 0.5)
      } else {
        t.body.rotation.x += dt * t.spin
        t.body.rotation.y += dt * t.spin * 0.7
      }
      const flashing = t.flash > 0
      if (flashing) t.flash -= dt
      t.body.scale.setScalar(flashing ? 1.25 : 1)
      lightUp(t.body, flashing)
      t.finish.aimFrom(t.position)
      if (t.glow) t.glow.material.opacity = 0.55 + 0.35 * Math.sin(elapsed * 6 + t.phase)
      const far = t.position.distanceTo(ship.position) > DESPAWN_DISTANCE
      const expired = t.kind === 'core' && t.age > 7
      if (far || expired) this._release(t)
    }
  }

  _spawn(ship) {
    const kind = pickKind()
    const spec = KINDS[kind]
    const entry = this._acquire(kind)
    ship.getForward(_fwd)
    const yaw = (Math.random() - 0.5) * 1.6
    const pitch = (Math.random() - 0.5) * 0.7
    _side.copy(_fwd).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
    _side.y += Math.sin(pitch)
    _side.normalize()
    const dist = 45 + Math.random() * 65
    entry.position.copy(ship.position).addScaledVector(_side, dist)
    entry.hp = spec.hp
    entry.age = 0
    entry.flash = 0
    entry.turn = 0
    entry.spin = 0.6 + Math.random() * 1.4
    entry.phase = Math.random() * 6
    if (kind === 'core') {
      _tmp.set(Math.random() - 0.5, (Math.random() - 0.5) * 0.3, Math.random() - 0.5).normalize()
      entry.velocity.copy(_tmp).multiplyScalar(26)
    } else if (kind === 'drone') {
      entry.velocity.set(0, 0, 0)
    } else {
      entry.velocity.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 3)
    }
    entry.body.visible = true
    entry.body.position.copy(entry.position)
    this.active.push(entry)
  }

  /** A target of this kind that is not in use, built if they all are. */
  _acquire(kind) {
    let entry = this._pool.find(p => p.kind === kind && !p.inUse)
    if (!entry) this._pool.push(entry = this._build(kind))
    entry.inUse = true
    return entry
  }

  _release(entry) {
    entry.inUse = false
    entry.body.visible = false
    const i = this.active.indexOf(entry)
    if (i >= 0) this.active.splice(i, 1)
  }

  _build(kind) {
    const { points, radius, color, colors } = KINDS[kind]
    const finish = new HullFinish(colors)
    const body = createModel(`targets/${kind}`, finish)
    const glow = kind === 'debris' ? null : glowSprite(color, radius * 7)
    if (glow) body.add(glow)
    body.visible = false
    this.scene.add(body)
    return { kind, points, radius, color, body, finish, glow, position: new THREE.Vector3(), velocity: new THREE.Vector3(), inUse: false }
  }
}

/** Targets shine a little by themselves, so they can be made out in the dark. A hit turns them white. */
function lightUp(body, hit) {
  body.traverse(({ material }) => {
    if (!material?.emissive) return
    if (hit) material.emissive.setScalar(1)
    else material.emissive.copy(material.color).multiplyScalar(OWN_LIGHT)
  })
}

function pickKind() {
  const r = Math.random()
  let acc = 0
  for (const [kind, spec] of Object.entries(KINDS)) {
    acc += spec.weight
    if (r <= acc) return kind
  }
  return 'debris'
}
