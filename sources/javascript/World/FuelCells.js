import * as THREE from 'three'
import Experience from '../Experience.js'
import HullFinish from '../Render/HullFinish.js'
import { glowSprite } from './glow.js'
import { createModel } from './models.js'

const PICKUP_RADIUS = 4.5
const MAGNET_RADIUS = 16
const MAGNET_SPEED = 22
const RESPAWN_SECONDS = 45
/** Beyond this the glow is at full strength, so cells can be found. Up close it gives way to the cell itself. */
const GLOW_DISTANCE = 90
/** Beyond this a cell is a speck inside its own glow, and drawing it would only cost time. */
const BODY_DISTANCE = 180

/**
 * Glowing fuel cells scattered along the routes. They drift toward a nearby ship, refill the
 * boost reserve on contact and come back after a while.
 */
export default class FuelCells {
  constructor(positions) {
    const exp = Experience.getInstance()
    this.scene = exp.scene
    this.cells = positions.map((p, i) => this._build(new THREE.Vector3(...p), i))
  }

  _build(home, index) {
    const finish = new HullFinish()
    const body = createModel('fuelcell', finish)
    const glow = glowSprite(0x8fd3ff, 13)
    const group = new THREE.Group().add(body, glow)
    group.position.copy(home)
    this.scene.add(group)
    return { home, group, body, finish, glow, active: true, respawnAt: 0, phase: index * 1.7 }
  }

  reset(elapsed = 0) {
    for (const c of this.cells) {
      c.active = true
      c.group.visible = true
      c.group.position.copy(c.home)
    }
  }

  /** Animates the cells and returns those the ship collected this frame. */
  update(delta, shipPos, elapsed, canCollect = true) {
    const picked = []
    for (const c of this.cells) {
      if (!c.active) {
        if (elapsed >= c.respawnAt) {
          c.active = true
          c.group.visible = true
          c.group.position.copy(c.home)
        }
        continue
      }
      const dist = c.group.position.distanceTo(shipPos)
      if (canCollect && dist < MAGNET_RADIUS) {
        const step = Math.min(dist, MAGNET_SPEED * delta * (1.5 - dist / MAGNET_RADIUS))
        c.group.position.lerp(shipPos, dist > 1e-4 ? step / dist : 1)
      } else {
        c.group.position.lerp(c.home, 1 - Math.pow(0.05, delta))
      }
      if (canCollect && dist < PICKUP_RADIUS) {
        c.active = false
        c.group.visible = false
        c.respawnAt = elapsed + RESPAWN_SECONDS
        picked.push(c)
        continue
      }
      c.body.visible = dist < BODY_DISTANCE
      c.group.rotation.y = elapsed * 1.2 + c.phase
      c.group.position.y += Math.sin(elapsed * 2 + c.phase) * delta * 0.6
      c.glow.material.opacity = (0.65 + 0.3 * Math.sin(elapsed * 3 + c.phase)) * (0.3 + 0.7 * Math.min(1, dist / GLOW_DISTANCE))
      c.finish.aimFrom(c.group.position)
    }
    return picked
  }
}
