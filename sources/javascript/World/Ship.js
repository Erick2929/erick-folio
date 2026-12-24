import * as THREE from 'three'
import Experience from '../Experience.js'
import Events from '../Events.js'
import ShipModel from './ShipModel.js'
import BoostReserve from '../Game/Boost.js'
import Cannons from '../Game/Cannons.js'
import { lerp, clamp } from '../utils/maths.js'

const YAW_RATE = 1.75
const PITCH_RATE = 1.35
const CRUISE_SPEED = 26
const BOOST_SPEED = 54
const SHIP_RADIUS = 1.6
const HULL_MAX = 100
const HIT_GRACE_SECONDS = 0.6
const DEBRIS_HIT_MAX = 18

const _fwd = new THREE.Vector3()
const _up = new THREE.Vector3()
const _right = new THREE.Vector3()
const _target = new THREE.Vector3()
const _gravity = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _n = new THREE.Vector3()
const _c = new THREE.Vector3()
const _m = new THREE.Matrix4()
const _hit = { normal: new THREE.Vector3(), depth: 0, rock: null }

/**
 * The player's ship: quaternion flight model with yaw, pitch, thrust, a boost reserve, cannons, hull,
 * gravity from the singularity, and collisions with worlds and debris. `ShipModel` draws it.
 *
 * Events: 'damage' (amount, source), 'destroyed', 'horizon', 'collide' (impact, name), 'bounds' (outside),
 * 'boost-denied' (the reserve refused a press).
 */
export default class Ship {
  constructor() {
    const exp = Experience.getInstance()
    this.scene = exp.scene
    this.ticker = exp.ticker
    this.input = exp.input
    this.camera = exp.camera
    this.renderer = exp.renderer
    this.events = new Events()

    this.group = new THREE.Group()
    this.position = this.group.position
    this.quaternion = this.group.quaternion
    this.velocity = new THREE.Vector3()
    this.hull = HULL_MAX
    this.reserve = new BoostReserve({ boostSeconds: 6, rechargeSeconds: 5, relockAt: 0.25 })
    this.cannons = new Cannons({ barrels: 2, shotsPerSecond: 7 })
    this.boostAmount = 0
    this.speedNorm = 0
    this.pull = 0
    this.heat = 0
    this.locked = true
    this.outOfBounds = false
    this.destroyed = false
    this._yawVel = 0
    this._pitchVel = 0
    this._lookYawRate = 0
    this._lookPitchRate = 0
    this._bank = 0
    this._nose = 0
    this._sinceDamage = 10
    this._sinceHit = 10
    this._horizonArmed = true
    this._checkpoint = { position: new THREE.Vector3(0, 0, 300), lookAt: new THREE.Vector3(0, 0, 0) }
    this._world = null

    this.model = new ShipModel()
    this.group.add(this.model.object)
    this.scene.add(this.group)
    this.camera.followTarget(this)

    this.ticker.events.on('tick', (delta, elapsed) => this._update(delta, elapsed), 2)
  }

  setWorld(world) { this._world = world }

  getForward(out) { return out.set(0, 0, 1).applyQuaternion(this.quaternion) }
  getUp(out) { return out.set(0, 1, 0).applyQuaternion(this.quaternion) }
  getRight(out) { return out.set(1, 0, 0).applyQuaternion(this.quaternion) }

  get boostEnergy() { return this.reserve.energy }

  /** Fuel cell pickup: full reserve plus a window of overdrive. */
  refuel(overdriveSeconds = 15) { this.reserve.refuel(overdriveSeconds) }

  get distanceToHorizon() {
    return this._world ? this._world.blackHole.distanceTo(this.position) - this._world.blackHole.rs : Infinity
  }

  /** Fires the next cannon if it is ready: writes where the shot starts to `muzzle` and returns true. */
  fireCannon(muzzle) {
    const barrel = this.cannons.fire()
    if (barrel === null) return false
    this.model.muzzle(barrel, muzzle)
    this.camera.addShake(0.06)
    return true
  }

  lock() { this.locked = true }
  unlock() { this.locked = false }

  setCheckpoint(position, lookAt) {
    this._checkpoint.position.copy(position)
    this._checkpoint.lookAt.copy(lookAt)
  }

  /** Places the ship at `position` facing `lookAt`, at rest. */
  teleport(position, lookAt) {
    this.position.copy(position)
    _m.lookAt(lookAt, position, _up.set(0, 1, 0))
    this.quaternion.setFromRotationMatrix(_m)
    this.velocity.set(0, 0, 0)
    this._yawVel = 0
    this._pitchVel = 0
    this._horizonArmed = true
    this.camera.snapTo?.(this)
  }

  spawnAt(position, lookAt) {
    this.setCheckpoint(position, lookAt)
    this.teleport(position, lookAt)
  }

  respawn() {
    this.teleport(this._checkpoint.position, this._checkpoint.lookAt)
    this.hull = HULL_MAX
    this.reserve.reset()
    this.destroyed = false
    this._sinceDamage = 10
  }

  damage(amount, source = 'impact') {
    if (this.destroyed || this.locked) return
    this.hull = Math.max(0, this.hull - amount)
    this._sinceDamage = 0
    this.events.trigger('damage', [amount, source])
    if (this.hull <= 0) {
      this.destroyed = true
      this.locked = true
      this.events.trigger('destroyed')
    }
  }

  _update(delta, elapsed) {
    if (!this.locked) this._fly(delta)
    else { this.velocity.multiplyScalar(Math.pow(0.2, delta)); this.input.consumeLook() }

    this.position.addScaledVector(this.velocity, delta)
    if (!this.locked) this._collide()

    this.speedNorm = clamp(this.velocity.length() / BOOST_SPEED, 0, 1)
    this._sinceDamage += delta
    this._sinceHit += delta
    if (this._sinceDamage > 3 && !this.destroyed) this.hull = Math.min(HULL_MAX, this.hull + 5 * delta)

    const targetBank = -(this._yawVel + clamp(this._lookYawRate, -2.2, 2.2)) * 0.55
    this._bank = lerp(this._bank, targetBank, 1 - Math.pow(0.001, delta))
    this._nose = lerp(this._nose, -(this._pitchVel + clamp(this._lookPitchRate, -2, 2)) * 0.12, 1 - Math.pow(0.001, delta))

    this.cannons.update(delta)
    this.model.update(delta, elapsed, {
      bank: this._bank, nose: this._nose, speed: this.speedNorm, boost: this.boostAmount, cannons: this.cannons, position: this.position,
    })
  }

  _fly(delta) {
    const input = this.input
    const smooth = 1 - Math.pow(0.0025, delta)
    this._yawVel = lerp(this._yawVel, input.yaw * YAW_RATE, smooth)
    this._pitchVel = lerp(this._pitchVel, input.pitch * PITCH_RATE, smooth)

    _q.setFromAxisAngle(_up.set(0, 1, 0), this._yawVel * delta)
    this.quaternion.multiply(_q)
    _q.setFromAxisAngle(_right.set(1, 0, 0), -this._pitchVel * delta)
    this.quaternion.multiply(_q)

    // Mouse look: captured mouse travel rotates the ship directly, FPS style.
    const look = input.consumeLook()
    if (look.yaw !== 0) { _q.setFromAxisAngle(_up.set(0, 1, 0), look.yaw); this.quaternion.multiply(_q) }
    if (look.pitch !== 0) { _q.setFromAxisAngle(_right.set(1, 0, 0), -look.pitch); this.quaternion.multiply(_q) }
    const rateSmooth = 1 - Math.pow(0.001, delta)
    this._lookYawRate = lerp(this._lookYawRate, look.yaw / Math.max(delta, 1e-3), rateSmooth)
    this._lookPitchRate = lerp(this._lookPitchRate, look.pitch / Math.max(delta, 1e-3), rateSmooth)

    // Gentle auto-level so long yaw+pitch combos never leave the player flying upside down.
    this.getRight(_right)
    const rollError = _right.y
    if (Math.abs(rollError) > 0.001) {
      _q.setFromAxisAngle(_fwd.set(0, 0, 1), -rollError * 1.4 * delta)
      this.quaternion.multiply(_q)
    }
    this.quaternion.normalize()

    const { boosting, denied } = this.reserve.update(delta, input.boost && input.thrust >= 0)
    if (denied) this.events.trigger('boost-denied')
    this.boostAmount = lerp(this.boostAmount, boosting ? 1 : 0, 1 - Math.pow(0.006, delta))

    const thrust = boosting ? 1 : input.thrust
    const maxSpeed = lerp(CRUISE_SPEED, BOOST_SPEED, this.boostAmount)
    this.getForward(_fwd)
    _target.copy(_fwd).multiplyScalar(thrust * maxSpeed)
    this.velocity.lerp(_target, 1 - Math.pow(0.07, delta))

    if (this._world) {
      const bh = this._world.blackHole
      bh.gravityAt(this.position, _gravity)
      this.pull = _gravity.length()
      this.velocity.addScaledVector(_gravity, delta)

      this.heat = bh.heatAt(this.position)
      if (this.heat > 0) this.damage(this.heat * 16 * delta, 'heat')

      const dist = bh.distanceTo(this.position)
      if (dist < bh.rs * 1.08 && this._horizonArmed) {
        this._horizonArmed = false
        this.events.trigger('horizon')
      } else if (dist > bh.rs * 3) {
        this._horizonArmed = true
      }

      const outside = dist > this._world.bounds
      if (outside) {
        _c.copy(bh.position).sub(this.position).normalize()
        this.velocity.addScaledVector(_c, 26 * delta)
      }
      if (outside !== this.outOfBounds) {
        this.outOfBounds = outside
        this.events.trigger('bounds', [outside])
      }
    }
  }

  _collide() {
    if (!this._world) return
    for (const collider of this._world.colliders) {
      collider.getPosition(_c)
      const dist = _c.distanceTo(this.position)
      const limit = collider.radius + SHIP_RADIUS
      if (dist < limit) {
        _n.copy(this.position).sub(_c).normalize()
        this.position.copy(_c).addScaledVector(_n, limit + 0.05)
        const into = -this.velocity.dot(_n)
        if (into > 0) {
          this.velocity.addScaledVector(_n, into * 1.35)
          this.events.trigger('collide', [into, collider.name])
          if (into > 14) this.damage(Math.min(20, (into - 10) * 0.8), collider.name)
        }
      }
    }

    const belt = this._world.asteroids
    if (belt && belt.collide(this.position, SHIP_RADIUS, _hit)) {
      this.position.addScaledVector(_hit.normal, _hit.depth + 0.1)
      const into = -this.velocity.dot(_hit.normal)
      if (into > 0) {
        this.velocity.addScaledVector(_hit.normal, into * 1.5)
        this.events.trigger('collide', [into, 'debris'])
        if (this._sinceHit > HIT_GRACE_SECONDS) {
          this._sinceHit = 0
          this.damage(Math.min(DEBRIS_HIT_MAX, 6 + into * 0.4), 'debris')
        }
      }
    }
  }
}
