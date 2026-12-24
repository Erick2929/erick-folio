import * as THREE from 'three'
import HullFinish from '../Render/HullFinish.js'
import { createModel } from './models.js'
import { makeLabelSprite } from '../utils/labels.js'

/**
 * A buoy with a checkered board, a lamp and a label, all in the colour of what it starts. Shared by the
 * race courses and the target range.
 */
export function buildBeacon(scene, position, { label, sub = 'HOLD POSITION TO START', color = 0xffb35c }) {
  const finish = new HullFinish({ glow_signal: color, glow_board: color, paint: color })
  finish.aimFrom(position)
  const group = createModel('beacon', finish)
  group.position.copy(position)
  const flag = createModel('beacon/flag', finish)
  flag.position.y = 5.2
  group.add(flag)

  const light = new THREE.PointLight(color, 120, 40, 2)
  light.position.y = 8
  light.layers.enableAll()
  group.add(light)
  const text = makeLabelSprite(label, { color: '#' + color.toString(16).padStart(6, '0'), width: 18, sub })
  text.position.y = 13
  group.add(text)
  scene.add(group)
  return { flag, finish }
}

/** Idle animation for a beacon: a swinging board and breathing lights. */
export function animateBeacon({ flag, finish }, elapsed) {
  flag.rotation.y = Math.sin(elapsed * 0.9) * 0.22
  finish.setGlow('glow_signal', 0.84 + 0.16 * Math.sin(elapsed * 4))
}
