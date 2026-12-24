import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { weld, refine, toRenderVertices } from '../scripts/models/mesh.mjs'
import { simplify } from '../scripts/models/simplify.mjs'

const TOLERANCE = 0.002

function volumeOf({ points, triangles }) {
  const p = (i) => new THREE.Vector3().fromArray(points, triangles[i] * 3)
  let volume = 0
  for (let t = 0; t < triangles.length; t += 3) volume += p(t).dot(p(t + 1).cross(p(t + 2))) / 6
  return volume
}

/** What a flat mesh in the xy plane shows at (x, y), blended from the triangle that covers it. */
function valueAt({ points, triangles, channels: [{ values }] }, x, y) {
  const corner = (i) => [points[triangles[i] * 3], points[triangles[i] * 3 + 1], values[triangles[i]]]
  for (let t = 0; t < triangles.length; t += 3) {
    const [[ax, ay, a], [bx, by, b], [cx, cy, c]] = [corner(t), corner(t + 1), corner(t + 2)]
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    const v = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area
    const w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area
    if (v >= -1e-6 && w >= -1e-6 && v + w <= 1 + 1e-6) return a + (b - a) * v + (c - a) * w
  }
  assert.fail(`nothing covers ${x}, ${y}`)
}

test('needless cuts across flat faces disappear', () => {
  const cube = simplify(weld(new THREE.BoxGeometry(2, 1, 1, 12, 9, 9)), TOLERANCE)
  assert.equal(cube.triangles.length / 3, 12)
  assert.ok(Math.abs(volumeOf(cube) - 2) < 1e-9)
})

test('a round surface loses triangles but keeps its shape', () => {
  const full = weld(new THREE.CylinderGeometry(0.5, 0.5, 2, 240, 8))
  const light = simplify(full, TOLERANCE)
  assert.ok(light.triangles.length < full.triangles.length / 4)
  for (const v of new Set(light.triangles)) {
    const [x, , z] = light.points.slice(v * 3, v * 3 + 3)
    assert.ok(Math.hypot(x, z) < 0.501)
  }
  assert.ok(volumeOf(light) / volumeOf(full) > 0.985)
})

test('a hole through a plate stays open', () => {
  const outline = new THREE.Shape([new THREE.Vector2(-1, -1), new THREE.Vector2(1, -1), new THREE.Vector2(1, 1), new THREE.Vector2(-1, 1)])
  outline.holes.push(new THREE.Path().absarc(0, 0, 0.5, 0, Math.PI * 2))
  const plate = weld(new THREE.ExtrudeGeometry(outline, { depth: 0.2, bevelEnabled: false, curveSegments: 96 }))
  const light = simplify(plate, TOLERANCE)
  assert.ok(light.triangles.length < plate.triangles.length)
  assert.ok(Math.abs(volumeOf(light) / volumeOf(plate) - 1) < 0.01)
})

test('shading keeps its detail where it changes and costs nothing where it is even', () => {
  const sheet = weld(new THREE.PlaneGeometry(4, 4, 40, 40))
  const shadow = (x) => Math.min(1, Math.max(0, (x - 0.5) / 0.3))
  const values = Array.from({ length: sheet.points.length / 3 }, (_, v) => shadow(sheet.points[v * 3]))
  const light = simplify({ ...sheet, channels: [{ values, size: 1, slack: [0.05] }] }, TOLERANCE)
  assert.ok(light.triangles.length < sheet.triangles.length / 8, `${light.triangles.length / 3} triangles left`)
  for (let v = 0; v < values.length; v++) {
    const [x, y] = [sheet.points[v * 3], sheet.points[v * 3 + 1]]
    assert.ok(Math.abs(valueAt(light, x, y) - values[v]) <= 0.0501, `wrong at ${x}, ${y}`)
  }
})

test('faces that meet at a hard corner stay joined', () => {
  const surface = toRenderVertices(refine(weld(new THREE.BoxGeometry(2, 1, 1)), 0.2))
  const box = simplify({ points: surface.positions, triangles: surface.indices, channels: [{ values: surface.normals, size: 3, slack: [0.05, 0.05, 0.05] }] }, TOLERANCE)
  const at = (v) => box.points.slice(v * 3, v * 3 + 3).map((c) => c.toFixed(4)).join()
  const sides = new Map()
  for (let i = 0; i < box.triangles.length; i++) {
    const [a, b] = [at(box.triangles[i]), at(box.triangles[i - (i % 3) + ((i + 1) % 3)])]
    const edge = [a, b].sort().join('|')
    sides.set(edge, (sides.get(edge) ?? 0) + 1)
  }
  assert.equal(box.triangles.length / 3, 12)
  for (const [edge, count] of sides) assert.equal(count, 2, `edge ${edge} has ${count} sides`)
})
