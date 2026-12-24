import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { boulder } from '../sources/javascript/World/boulder.js'

const SEEDS = [1, 2, 3, 4, 9]
const DETAILS = [0, 2, 3, 5]

const eachVertex = (geometry, visit) => {
  const { position, normal } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    visit(new THREE.Vector3().fromBufferAttribute(position, i), new THREE.Vector3().fromBufferAttribute(normal, i))
  }
}

test('every point of a boulder knows which way it faces, or light on it would be undefined', () => {
  for (const seed of SEEDS) {
    for (const detail of DETAILS) {
      eachVertex(boulder(seed, detail), (at, facing) => {
        assert.ok(Math.abs(facing.length() - 1) < 1e-4, `seed ${seed}, detail ${detail}: ${facing.toArray()}`)
        assert.ok(facing.dot(at) > 0, `seed ${seed}, detail ${detail}: faces inward`)
      })
    }
  }
})

test('a boulder stays close to the ball that collisions are checked against', () => {
  for (const seed of SEEDS) {
    let total = 0
    let count = 0
    eachVertex(boulder(seed, 5), (at) => {
      assert.ok(at.length() > 0.45 && at.length() < 1.4, `seed ${seed}: ${at.length()}`)
      total += at.length()
      count++
    })
    assert.ok(Math.abs(total / count - 0.9) < 0.15, `seed ${seed}: about ${total / count} in radius`)
  }
})

test('the same seed always gives the same rock', () => {
  assert.deepEqual([...boulder(3, 2).attributes.position.array], [...boulder(3, 2).attributes.position.array])
  assert.notDeepEqual([...boulder(3, 2).attributes.position.array], [...boulder(4, 2).attributes.position.array])
})
