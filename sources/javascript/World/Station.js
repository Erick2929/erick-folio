import * as THREE from 'three'
import Experience from '../Experience.js'
import { makeLabelSprite } from '../utils/labels.js'
import { createModel } from './models.js'
import HullFinish from '../Render/HullFinish.js'
import { createMoon, createSatellite } from './Orbiters.js'

/** The habitat ring repeats itself, so its model holds one sector of it (see scripts/models/station.mjs). */
const RING_SECTORS = 3
const DOCK_BRIGHTNESS = 1.7

/**
 * TEC STATION, the university: a habitat ring that turns around a fixed hub with a lit docking ring. Docking uses
 * the same proximity mechanic as scanning. It can host orbiters too (the master's moon, the
 * hackathon trophy), exposed through `scannables` and `colliders`.
 */
export default class Station {
  constructor(layout) {
    const exp = Experience.getInstance()
    this.scene = exp.scene
    this.ticker = exp.ticker

    this.position = new THREE.Vector3(...layout.position)
    this.group = new THREE.Group()
    this.group.position.copy(this.position)
    this.scene.add(this.group)

    this._build(layout)

    const getPosition = (out) => out.copy(this.position)
    this.scannable = {
      id: layout.id, name: layout.name, kind: 'station', objectiveId: layout.objectiveId,
      scanRange: layout.scanRange, radius: layout.radius, data: layout.data, required: layout.required,
      label: layout.label, color: 0x8fd3ff, order: layout.order, getPosition,
    }
    this.scannables = [this.scannable]
    this.colliders = [{ getPosition, radius: 7.5, name: layout.name, damage: false }]
    this._orbiters = []
    if (layout.moon) this._adopt(createMoon(this.scene, { ...layout.moon, shortLabel: "MASTER'S" }, this.position))
    for (const spec of layout.satellites || []) this._adopt(createSatellite(this.scene, spec, this.position))

    this.ticker.events.on('tick', (delta, elapsed) => this._update(delta, elapsed), 3)
  }

  _adopt(orbiter) {
    this._orbiters.push(orbiter)
    this.scannables.push(orbiter.scannable)
    if (orbiter.collider) this.colliders.push(orbiter.collider)
  }

  _build(layout) {
    this.finish = new HullFinish()
    this.finish.aimFrom(this.position)
    this.group.add(createModel('station', this.finish))

    this.ring = new THREE.Group()
    for (let i = 0; i < RING_SECTORS; i++) {
      const sector = createModel('station/ring', this.finish)
      sector.rotation.y = (i / RING_SECTORS) * Math.PI * 2
      this.ring.add(sector)
    }
    this.group.add(this.ring)

    this.beacon = new THREE.PointLight(0x8fd3ff, 160, 60, 2)
    this.beacon.position.y = 15
    this.beacon.layers.enableAll()
    this.group.add(this.beacon)

    const label = makeLabelSprite(layout.order ? `${layout.order} · TEC STATION` : 'TEC STATION', { color: '#8fd3ff', width: 24, sub: layout.data.period ? `EDUCATION · ${layout.data.period}` : 'EDUCATION' })
    label.position.y = 24
    this.group.add(label)
  }

  _update(delta, elapsed) {
    this.ring.rotation.y += delta * 0.12
    const pulse = 0.55 + 0.45 * Math.sin(elapsed * 3)
    this.finish.material('glow_signal').color.setRGB(0.35 + 0.25 * pulse, 0.7 + 0.15 * pulse, 1.0).multiplyScalar(DOCK_BRIGHTNESS)
    this.beacon.intensity = 90 + 90 * pulse
    for (const o of this._orbiters) o.update(delta, elapsed)
  }
}
