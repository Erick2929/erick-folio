import * as THREE from 'three'
import { SHIP_LAYER } from '../Renderer.js'
import HullFinish from '../Render/HullFinish.js'
import { isTouchDevice } from '../utils/device.js'
import { DISK_COLOR, DISK_LIGHT } from './BlackHole.js'
import { createModel } from './models.js'
import CannonMount from './CannonMount.js'
import EnginePlume from './EnginePlume.js'
import EngineTrail from './EngineTrail.js'

// Where things sit on the hull (scripts/models/ship.mjs), nose along +z.
const ENGINES = [
  { position: new THREE.Vector3(-1.16, 0.04, -2.42), radius: 0.36 },
  { position: new THREE.Vector3(1.16, 0.04, -2.42), radius: 0.36 },
  { position: new THREE.Vector3(0, 0.28, -2.24), radius: 0.17 },
]
const CANNONS = [new THREE.Vector3(-2.7, 0.16, -0.1), new THREE.Vector3(2.7, 0.16, -0.1)]

/** The disk's light never falls below this on the ship, so its shape still reads at the rim of the system. */
const FAINTEST_SUN = 2.6
const SUN_DISTANCE = 10
/** No part of the ship is farther than this from its middle. */
const SHIP_REACH = 4.8

/**
 * Everything the ship shows: hull, engines, running lights and cannons, and how they react to flying
 * and firing. It all lives on the ship layer, so the lens pass never bends it.
 */
export default class ShipModel {
  constructor() {
    this.object = new THREE.Group()
    this.finish = new HullFinish()
    this.object.add(createModel('ship', this.finish, { layer: SHIP_LAYER }))

    this.plumes = ENGINES.map((engine) => new EnginePlume(engine))
    this.cannons = CANNONS.map((position) => new CannonMount(position))
    this.trail = new EngineTrail(ENGINES.length)
    this._exhausts = ENGINES.map(() => new THREE.Vector3())
    for (const part of [...this.plumes, ...this.cannons, this.trail]) this.object.add(part.object)

    this._sun = this._createSun()
    this._engineLight = this._lamp(0x8fe4ff, [0, 0.5, -3.1], 11)
    this._lamp(0xffe0c0, [1.5, 4.2, -2.5], 13).intensity = 14
  }

  /** World position of a cannon's muzzle. */
  muzzle(index, out) { return this.cannons[index].muzzle(out) }

  /**
   * Draws one frame. `bank` and `nose` lean the hull (radians), `speed` and `boost` are 0..1, `cannons`
   * is the firing cycle and `position` where the ship is.
   */
  update(delta, elapsed, { bank, nose, speed, boost, cannons, position }) {
    let kick = 0
    let swing = 0
    this.cannons.forEach((cannon, i) => {
      const barrel = cannons.barrel(i)
      cannon.show(barrel)
      cannon.finish.aimFrom(position)
      kick += barrel.recoil
      swing += barrel.recoil * Math.sign(CANNONS[i].x)
    })
    this.object.rotation.set(nose - kick * 0.006, -swing * 0.006, bank)
    this.object.position.z = -kick * 0.05

    const flicker = 0.92 + 0.08 * Math.sin(elapsed * 41) * Math.sin(elapsed * 23)
    this.plumes.forEach((plume, i) => {
      plume.update(delta, speed * flicker, boost)
      plume.object.getWorldPosition(this._exhausts[i])
    })
    this.trail.update(delta, this._exhausts, speed * 0.3 + boost * 0.6)
    this.finish.setGlow('glow_cyan', (0.75 + speed * 0.5 + boost * 0.8) * flicker)
    this.finish.setSpill((0.8 + speed * 0.5 + boost * 1.0) * flicker)
    this.finish.aimFrom(position)
    this._engineLight.intensity = (5 + speed * 12 + boost * 26) * flicker
    this._sun.intensity = Math.max(FAINTEST_SUN, DISK_LIGHT / position.lengthSq())
    this.object.worldToLocal(this._sun.position.set(0, 0, 0)).setLength(SUN_DISTANCE)
  }

  /** The disk seen as a sun. It casts the ship's shadows on itself. */
  _createSun() {
    const sun = new THREE.DirectionalLight(DISK_COLOR)
    sun.layers.set(SHIP_LAYER)
    sun.castShadow = !isTouchDevice()
    sun.shadow.mapSize.setScalar(2048)
    sun.shadow.normalBias = 0.02
    sun.shadow.bias = -0.0005
    sun.shadow.radius = 2
    Object.assign(sun.shadow.camera, { left: -SHIP_REACH, right: SHIP_REACH, top: SHIP_REACH, bottom: -SHIP_REACH, near: SUN_DISTANCE - SHIP_REACH, far: SUN_DISTANCE + SHIP_REACH })
    this.object.add(sun, sun.target)
    return sun
  }

  _lamp(color, position, distance) {
    const light = new THREE.PointLight(color, 0, distance, 2)
    light.position.set(...position)
    light.layers.set(SHIP_LAYER)
    this.object.add(light)
    return light
  }
}
