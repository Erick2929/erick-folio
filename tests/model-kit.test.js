import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { arc, lattice, strut } from '../scripts/models/kit.mjs'

const triangles = (geometry) => {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry
  const p = flat.attributes.position
  return Array.from({ length: p.count / 3 }, (_, t) => [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, t * 3 + k)))
}
const area = (geometry) => triangles(geometry).reduce((sum, [a, b, c]) => sum + b.clone().sub(a).cross(c.clone().sub(a)).length() / 2, 0)
const volume = (geometry) => triangles(geometry).reduce((sum, [a, b, c]) => sum + a.dot(b.clone().cross(c)) / 6, 0)

// A block on a wall: 1 deep, 2 tall, from radius 10 out, with the wall side listed last to first.
const outline = [[10, -1], [11, -1], [11, 1], [10, 1]]

test('Given an arc against a wall, when it is built, then only the side at the wall is left out', () => {
  const missing = area(arc(outline, 0, 90, 30, { whole: true })) - area(arc(outline, 0, 90, 30))
  const wall = (Math.PI / 2) * 10 * 2
  assert.ok(Math.abs(missing - wall) / wall < 0.01, `left out ${missing.toFixed(2)}, the wall side is ${wall.toFixed(2)}`)
})

test('Given an arc that is seen from all around, when it is built whole, then it is solid and faces outward', () => {
  const exact = ((Math.PI * (11 ** 2 - 10 ** 2)) / 4) * 2
  assert.ok(Math.abs(volume(arc(outline, 0, 90, 60, { whole: true })) - exact) / exact < 0.01)
})

test('Given an outline listed the other way around, when the arc is built, then its walls still face outward', () => {
  const exact = ((Math.PI * (11 ** 2 - 10 ** 2)) / 4) * 2
  assert.ok(volume(arc([...outline].reverse(), 0, 90, 60, { whole: true })) > exact * 0.99)
})

test('Given two points, when a strut joins them, then it reaches from one to the other', () => {
  const [from, to] = [[1, 2, 3], [4, -2, 5]]
  const points = triangles(strut(from, to, 0.1)).flat()
  const nearest = (target) => Math.min(...points.map((p) => p.distanceTo(new THREE.Vector3(...target))))
  assert.ok(nearest(from) <= 0.1001 && nearest(to) <= 0.1001)
})

test('Given a lattice mast, when it is built, then it stands between its ends and keeps to its width', () => {
  const box = new THREE.Box3()
  for (const member of lattice(-3, 5, 1, 4, 0.05)) box.union(new THREE.Box3().setFromBufferAttribute(member.attributes.position))
  assert.ok(box.min.y > -3.1 && box.min.y < -2.9 && box.max.y > 4.9 && box.max.y < 5.1)
  assert.ok(box.max.x < 0.6 && box.min.x > -0.6 && box.max.z < 0.6 && box.min.z > -0.6)
})
