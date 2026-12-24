import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { shadeParts } from '../scripts/models/shade.mjs'
import { writeGlb } from '../scripts/models/glb.mjs'

const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)

/** The baked vertices of `part` for which `where(position, normal)` holds. */
function verticesOf(part, where) {
  const found = []
  for (let i = 0; i < part.positions.length / 3; i++) {
    const p = new THREE.Vector3().fromArray(part.positions, i * 3)
    const n = new THREE.Vector3().fromArray(part.normals, i * 3)
    if (where(p, n)) found.push({ p, n, open: part.shade[i * 3], worn: part.shade[i * 3 + 1], spill: part.spill[i * 3 + 2] })
  }
  assert.ok(found.length > 0, 'no vertex matched')
  return found
}

const average = (list, key) => list.reduce((sum, v) => sum + v[key], 0) / list.length

test('an open face stays bright while the floor of a pit goes dark', async () => {
  // Four walls around a floor: a pit 1 wide and 1.5 deep.
  const walls = mergeGeometries([box(0.5, 2, 2, -0.75), box(0.5, 2, 2, 0.75), box(1, 2, 0.5, 0, 0, -0.75), box(1, 2, 0.5, 0, 0, 0.75)])
  const [, floor] = await shadeParts([{ name: 'walls', geometry: walls }, { name: 'floor', geometry: box(1, 0.5, 1, 0, -0.75) }])
  const [slab] = await shadeParts([{ name: 'slab', geometry: box(1, 0.5, 1) }])
  const facingUp = (p, n) => n.y > 0.9 && Math.abs(p.x) < 0.3 && Math.abs(p.z) < 0.3
  assert.ok(average(verticesOf(slab, facingUp), 'open') > 0.95)
  assert.ok(average(verticesOf(floor, facingUp), 'open') < 0.35)
})

test('hard corners keep separate normals and round surfaces share them', async () => {
  const [cube] = await shadeParts([{ name: 'cube', geometry: box(1, 1, 1) }])
  for (const { n } of verticesOf(cube, () => true)) {
    assert.ok(Math.max(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)) > 0.999)
  }
  const [ball] = await shadeParts([{ name: 'ball', geometry: new THREE.SphereGeometry(1, 32, 24) }])
  for (const { p, n } of verticesOf(ball, () => true)) {
    assert.ok(p.clone().normalize().dot(n) > 0.98)
  }
})

test('large faces are divided finely enough to hold shading', async () => {
  const [plate] = await shadeParts([{ name: 'plate', geometry: box(4, 0.2, 4) }], { maxEdge: 0.5 })
  const p = (i) => new THREE.Vector3().fromArray(plate.positions, plate.indices[i] * 3)
  for (let t = 0; t < plate.indices.length; t += 3) {
    assert.ok(p(t).distanceTo(p(t + 1)) <= 0.5001)
    assert.ok(p(t + 1).distanceTo(p(t + 2)) <= 0.5001)
  }
})

test('outer corners are marked as worn, the middle of a face is not', async () => {
  const [cube] = await shadeParts([{ name: 'cube', geometry: box(1, 1, 1) }], { maxEdge: 0.2 })
  const onCorner = (p) => [p.x, p.y, p.z].filter((v) => Math.abs(v) > 0.499).length >= 2
  const inMiddle = (p) => [p.x, p.y, p.z].filter((v) => Math.abs(v) < 0.2).length === 2
  assert.ok(average(verticesOf(cube, onCorner), 'worn') > 0.9)
  assert.ok(average(verticesOf(cube, inMiddle), 'worn') < 0.1)
})

test('edges along a narrow gap between two plates are not worn, because nothing can scrape them', async () => {
  const plates = mergeGeometries([box(1, 0.2, 1, -0.51), box(1, 0.2, 1, 0.51)])
  const [part] = await shadeParts([{ name: 'plates', geometry: plates }], { maxEdge: 0.2, seam: 0.1 })
  const topEdge = (x) => (p, n) => Math.abs(Math.abs(p.x) - x) < 0.001 && p.y > 0.099 && Math.abs(p.z) < 0.4 && n.y > 0.9
  assert.ok(average(verticesOf(part, topEdge(1.01)), 'worn') > 0.9)
  assert.ok(average(verticesOf(part, topEdge(0.01)), 'worn') < 0.1)
})

test('a light strip lights the surface beside it, but not what a wall hides from it', async () => {
  const strip = { name: 'strip', geometry: box(0.1, 0.1, 1, 0, 0.1), emits: [0, 0, 1] }
  const wall = { name: 'wall', geometry: box(0.1, 0.6, 2, 0.4, 0.3) }
  const [, , deck] = await shadeParts([strip, wall, { name: 'deck', geometry: box(3, 0.1, 2) }])
  const top = (from, to) => (p, n) => n.y > 0.9 && p.x > from && p.x < to && Math.abs(p.z) < 0.3
  const beside = average(verticesOf(deck, top(-0.35, -0.1)), 'spill')
  const farther = average(verticesOf(deck, top(-1.2, -0.8)), 'spill')
  const hidden = average(verticesOf(deck, top(0.5, 1)), 'spill')
  assert.ok(beside > 0.05)
  assert.ok(beside > farther * 3)
  assert.ok(hidden < 0.002)
})

test('a written model loads back with its groups, its size and its shading', async () => {
  const parts = await shadeParts([{ name: 'armor', geometry: box(2, 1, 3, 0.5) }, { name: 'glow', geometry: box(0.5, 0.5, 0.5, 0, 2) }])
  const file = writeGlb(parts)
  const { scene } = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '')
  scene.updateMatrixWorld(true)
  const armor = scene.getObjectByName('armor')
  const bounds = new THREE.Box3().setFromObject(armor)
  assert.ok(bounds.min.distanceTo(new THREE.Vector3(-0.5, -0.5, -1.5)) < 0.001)
  assert.ok(bounds.max.distanceTo(new THREE.Vector3(1.5, 0.5, 1.5)) < 0.001)
  assert.ok(armor.geometry.attributes._shade.getX(0) > 0)
  assert.ok(armor.geometry.attributes._spill)
  assert.ok(scene.getObjectByName('glow'))
})

/** A ball whose shading comes from `shadeAt(vertex)`, as one shaded part. */
function shadedBall(shadeAt) {
  const { position, normal } = new THREE.IcosahedronGeometry(2, 12).attributes
  const indices = Array.from({ length: position.count }, (_, i) => i)
  const shade = indices.flatMap((i) => shadeAt(i))
  return { name: 'ball', positions: [...position.array], normals: [...normal.array], shade, spill: shade, indices }
}

test('packing changes no number by more than an eye could notice', async () => {
  const ball = shadedBall((i) => [0, 1, 2].map((k) => 0.5 + 0.5 * Math.sin(i * 1.7 + k)))
  const file = writeGlb([ball])
  const { scene } = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '')
  scene.updateMatrixWorld(true)
  const mesh = scene.getObjectByName('ball')
  const { position, normal, _shade } = mesh.geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const at = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)
    const facing = new THREE.Vector3().fromBufferAttribute(normal, i)
    assert.ok(at.distanceTo(new THREE.Vector3().fromArray(ball.positions, i * 3)) < 0.001, 'moved')
    assert.ok(facing.angleTo(new THREE.Vector3().fromArray(ball.normals, i * 3)) < 0.025, 'turned')
    assert.ok(Math.abs(_shade.getX(i) - ball.shade[i * 3]) < 0.02, 'shaded differently')
  }
})

test('measuring grain too faint to see hardly makes the file bigger', () => {
  const size = (shadeAt) => gzipSync(writeGlb([shadedBall(shadeAt)]), { level: 9 }).length
  const smooth = size(() => [0.5, 0.5, 0.5])
  const random = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s) }
  const grainy = size((i) => [0, 1, 2].map((k) => 0.5 + 0.012 * (random(i * 3 + k) - 0.5)))
  assert.ok(grainy < smooth * 1.15, `${grainy} bytes instead of ${smooth}`)
})
