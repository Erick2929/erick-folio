import * as THREE from 'three'
import Experience from '../Experience.js'
import { makeLabelSprite } from '../utils/labels.js'
import { crystalGeometry, crystalMaterial } from './crystal.js'
import { lightShaft } from './glow.js'

const _pos = new THREE.Vector3()

/**
 * The big amber diamond and numeral that hover above the next chapter of the story.
 * `setTarget(scannable)` moves it; it follows moving targets (the Softtek moon) every frame.
 */
export default class NextMarker {
  constructor() {
    const exp = Experience.getInstance()
    this.scene = exp.scene
    this.ticker = exp.ticker
    this._target = null

    this.group = new THREE.Group()
    this.group.visible = false

    const amber = 0xffb35c
    this.diamond = new THREE.Mesh(crystalGeometry(3, 5.1), crystalMaterial({ color: amber, opacity: 0.55 }))
    this.group.add(this.diamond)

    this.beam = lightShaft(amber, 0.7, 24)
    this.beam.position.y = -7
    this.group.add(this.beam)

    // Apart from the group, because hiding a light makes three.js recompile every lit shader.
    this.light = new THREE.PointLight(amber, 0, 50, 2)

    this.numeral = null
    this.scene.add(this.group, this.light)
    this.ticker.events.on('tick', (delta, elapsed) => this._update(delta, elapsed), 3)
  }

  setTarget(scannable) {
    this._target = scannable || null
    this.group.visible = !!scannable
    this.light.intensity = 0
    if (this.numeral) { this.group.remove(this.numeral); this.numeral.material.map.dispose(); this.numeral.material.dispose(); this.numeral = null }
    if (!scannable) return
    this.numeral = makeLabelSprite(String(scannable.order ?? '•'), { color: '#ffb35c', width: 14 })
    this.numeral.position.y = 8.5
    this.group.add(this.numeral)
  }

  _update(delta, elapsed) {
    if (!this._target) return
    this._target.getPosition(_pos)
    const lift = (this._target.radius ?? 4) + 16
    this.group.position.set(_pos.x, _pos.y + lift + Math.sin(elapsed * 1.8) * 1.2, _pos.z)
    this.light.position.copy(this.group.position)
    this.diamond.rotation.y = elapsed * 0.9
    this.diamond.scale.setScalar(1 + 0.08 * Math.sin(elapsed * 3.2))
    this.light.intensity = 220 + 120 * Math.sin(elapsed * 3.2)
    this.beam.material.opacity = 0.6 + 0.25 * Math.sin(elapsed * 3.2)
  }
}
