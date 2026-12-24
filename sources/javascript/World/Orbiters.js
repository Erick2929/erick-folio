import * as THREE from 'three'
import { makeLabelSprite } from '../utils/labels.js'
import HullFinish from '../Render/HullFinish.js'
import { crystalGeometry, crystalMaterial } from './crystal.js'
import { createModel } from './models.js'
import { planetSurface } from './PlanetSurface.js'
import { atmosphere, hexToCss } from './planetVisuals.js'

/**
 * Things that circle a bigger body: moons (chapters), satellites (side projects) and trophies
 * (awards). Each factory returns { object, scannable, collider, update } so planets and the
 * station can host any mix of them.
 */
export function createMoon(scene, spec, center) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(spec.radius, 64, 48),
    planetSurface({ terrain: spec.terrain, palette: spec.palette, seed: spec.orbitRadius, radius: spec.radius })
  )
  mesh.add(atmosphere(spec.radius * 1.17, spec.palette.atmosphere, 2.4, 0.8))
  const label = makeLabelSprite(spec.order ? `${spec.order} · ${spec.shortLabel || spec.name}` : (spec.shortLabel || spec.name), { color: hexToCss(spec.palette.atmosphere), width: 12 })
  label.position.y = spec.radius + 3
  mesh.add(label)
  scene.add(mesh)

  const orbit = { angle: spec.angle ?? 1.1, radius: spec.orbitRadius, speed: spec.speed, tilt: spec.tilt ?? 0.35 }
  const getPosition = (out) => out.copy(mesh.position)
  return {
    object: mesh,
    scannable: {
      id: spec.id, name: spec.name, kind: 'moon', objectiveId: spec.objectiveId, scanRange: spec.scanRange,
      radius: spec.radius, data: spec.data, required: spec.required, label: spec.label,
      color: spec.palette.atmosphere, order: spec.order, getPosition,
    },
    collider: { getPosition, radius: spec.radius, name: spec.name, damage: false },
    update(delta, elapsed) {
      orbit.angle += delta * orbit.speed
      mesh.position.set(center.x + Math.cos(orbit.angle) * orbit.radius, center.y + Math.sin(orbit.angle) * orbit.radius * Math.sin(orbit.tilt), center.z + Math.sin(orbit.angle) * orbit.radius)
      mesh.rotation.y += delta * 0.2
    },
  }
}

/** What sets satellites and trophies apart: where they start on their orbit, how fast they turn, and their colours. */
const KINDS = {
  satellite: { angle: 3.9, tilt: -0.5, spin: 0.6, colors: (color) => ({ glow_signal: color }) },
  trophy: { angle: 1.3, tilt: 0.4, spin: 0.8, colors: (color) => ({ glow_amber: color, glow_signal: 0xfff1b0 }) },
}

export function createSatellite(scene, spec, center) {
  const kind = KINDS[spec.kind]
  const finish = new HullFinish(kind.colors(spec.color))
  const group = createModel(spec.kind, finish)
  if (spec.kind === 'trophy') group.add(awardCrystal(spec.color))
  let label = makeLabelSprite(spec.label, { color: hexToCss(spec.color), width: 11 })
  label.position.y = 3.6
  group.add(label)
  scene.add(group)

  const orbit = { angle: spec.angle ?? kind.angle, radius: spec.orbitRadius, speed: spec.speed, tilt: spec.tilt ?? kind.tilt }
  const getPosition = (out) => out.copy(group.position)
  const scannable = {
    id: spec.id, name: spec.name, kind: spec.kind, objectiveId: spec.objectiveId, scanRange: spec.scanRange,
    radius: spec.radius, data: spec.data, required: spec.required, label: spec.label, color: spec.color, getPosition,
    /** Easter-egg trophies show a "?" until scanned. */
    reveal() {
      if (!spec.revealLabel) return
      group.remove(label)
      label = makeLabelSprite(spec.revealLabel, { color: hexToCss(spec.color), width: 11 })
      label.position.y = 3.6
      group.add(label)
    },
  }
  return {
    object: group,
    scannable,
    collider: null,
    update(delta, elapsed) {
      orbit.angle += delta * orbit.speed
      group.position.set(center.x + Math.cos(orbit.angle) * orbit.radius, center.y + Math.sin(orbit.angle) * orbit.radius * Math.sin(orbit.tilt), center.z + Math.sin(orbit.angle) * orbit.radius)
      group.rotation.y += delta * kind.spin
      finish.aimFrom(group.position)
      finish.setGlow('glow_signal', 0.5 + 0.5 * Math.sin(elapsed * 6))
    },
  }
}

/** The crystal that the trophy's blades hold (see scripts/models/trophy.mjs). */
function awardCrystal(color) {
  const crystal = new THREE.Mesh(crystalGeometry(1.06, 1.85, 1.35), crystalMaterial({ color }))
  crystal.position.y = 0.5
  return crystal
}
