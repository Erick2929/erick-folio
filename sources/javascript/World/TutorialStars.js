import * as THREE from 'three'
import Experience from '../Experience.js'
import { TUTORIAL_STEPS } from '../Game/Tutorial.js'
import { crystalGeometry, crystalMaterial } from './crystal.js'
import { glowSprite } from './glow.js'

/** The three flight-school stars, placed in the spawn frame so they sit ahead of a new pilot. */
export default class TutorialStars {
  constructor() {
    const exp = Experience.getInstance()
    this.scene = exp.scene
    this.ticker = exp.ticker
    this.stars = TUTORIAL_STEPS.map((step, i) => this._build(i))
    this.ticker.events.on('tick', (delta, elapsed) => this._update(delta, elapsed), 3)
  }

  _build(index) {
    const group = new THREE.Group()
    group.visible = false
    const core = new THREE.Mesh(crystalGeometry(1.7, 2.6), crystalMaterial({ color: 0xffd27a }))
    group.add(core)
    const shell = new THREE.Mesh(crystalGeometry(3.0, 4.4), crystalMaterial({ color: 0xffb35c, opacity: 0.22 }))
    group.add(shell)
    const glow = glowSprite(0xffd27a, 30)
    group.add(glow)
    this.scene.add(group)
    return { group, core, shell, glow }
  }

  /** Positions the stars relative to a spawn { position, lookAt }. */
  place(spawn) {
    const forward = spawn.lookAt.clone().sub(spawn.position).normalize()
    const up = new THREE.Vector3(0, 1, 0)
    const right = new THREE.Vector3().crossVectors(forward, up).normalize()
    TUTORIAL_STEPS.forEach((step, i) => {
      const [r, u, f] = step.offset
      this.stars[i].group.position.copy(spawn.position).addScaledVector(right, r).addScaledVector(up, u).addScaledVector(forward, f)
    })
  }

  show(index) {
    this.stars.forEach((s, i) => { s.group.visible = i === index })
  }

  hideAll() { this.show(-1) }

  positionOf(index, out) { return out.copy(this.stars[index].group.position) }

  _update(delta, elapsed) {
    for (const s of this.stars) {
      if (!s.group.visible) continue
      s.core.rotation.y += delta * 1.5
      s.core.rotation.x += delta * 0.7
      s.shell.rotation.y -= delta * 0.9
      const pulse = 1 + 0.12 * Math.sin(elapsed * 4)
      s.shell.scale.setScalar(pulse)
      s.glow.material.opacity = 0.7 + 0.25 * Math.sin(elapsed * 3)
    }
  }
}
