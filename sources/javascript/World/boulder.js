import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const X = new THREE.Vector3(1, 0, 0)
const Y = new THREE.Vector3(0, 1, 0)

/**
 * The shape of a boulder about one unit in radius: chipped flat by old collisions, dented by craters. The
 * same seed always gives the same rock. More `detail` gives a finer version of that rock.
 */
export function boulder(seed, detail) {
  const random = seededRandom(seed)
  const direction = () => new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize()
  const stretch = new THREE.Vector3(1.15, 0.95, 0.8 + random() * 0.15)
  const chips = Array.from({ length: 16 }, () => ({ facing: direction(), depth: 0.74 + random() * 0.3 }))
  const dents = Array.from({ length: 7 }, () => ({ at: direction(), size: 0.22 + random() * random() * 0.45 }))
  const lumps = Array.from({ length: 6 }, () => ({ along: direction().multiplyScalar(2.5 + random() * 4), phase: random() * 6.3, size: 0.02 + random() * 0.03 }))

  const surface = (toward, out) => {
    let reach = 1.12
    for (const { facing, depth } of chips) {
      const cos = toward.dot(facing)
      if (cos > 0.05) reach = smoothMin(reach, depth / cos, 0.05)
    }
    for (const { along, phase, size } of lumps) reach += Math.sin(toward.dot(along) + phase) * size
    for (const { at, size } of dents) {
      const from = toward.distanceTo(at) / size
      if (from < 1.6) reach += size * (0.05 * Math.exp(-((from - 1) ** 2) * 14) - 0.22 * Math.max(0, 1 - from * from))
    }
    return out.copy(toward).multiplyScalar(reach).multiply(stretch)
  }

  const geometry = new THREE.IcosahedronGeometry(1, detail)
  const { position, normal } = geometry.attributes
  const toward = new THREE.Vector3()
  const here = new THREE.Vector3()
  const east = new THREE.Vector3()
  const north = new THREE.Vector3()
  const nudged = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    toward.fromBufferAttribute(position, i).normalize()
    surface(toward, here)
    // The slope comes from the shape itself, so neighbouring faces agree on it and no seams show.
    const side = new THREE.Vector3().crossVectors(Math.abs(toward.x) < 0.8 ? X : Y, toward).normalize()
    const up = new THREE.Vector3().crossVectors(toward, side)
    surface(nudged.copy(toward).addScaledVector(side, 0.03).normalize(), east).sub(here)
    surface(nudged.copy(toward).addScaledVector(up, 0.03).normalize(), north).sub(here)
    position.setXYZ(i, here.x, here.y, here.z)
    east.cross(north).normalize()
    normal.setXYZ(i, east.x, east.y, east.z)
  }
  return mergeVertices(geometry)
}

/** The smaller of two numbers, rounded off over `blend` where they meet. */
function smoothMin(a, b, blend) {
  const h = Math.max(blend - Math.abs(a - b), 0) / blend
  return Math.min(a, b) - h * h * blend * 0.25
}

function seededRandom(seed) {
  let state = seed * 0x9e3779b9
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
