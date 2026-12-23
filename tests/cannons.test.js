import { test } from 'node:test'
import assert from 'node:assert/strict'
import Cannons from '../sources/javascript/Game/Cannons.js'

const STEP = 1 / 60
const make = () => new Cannons({ barrels: 2, shotsPerSecond: 7 })

/** Holds the trigger for `seconds` and returns the barrel of every shot that left. */
function hold(cannons, seconds) {
  const shots = []
  for (let t = 0; t < seconds; t += STEP) {
    const barrel = cannons.fire()
    if (barrel !== null) shots.push(barrel)
    cannons.update(STEP)
  }
  return shots
}

function wait(cannons, seconds) {
  for (let t = 0; t < seconds; t += STEP) cannons.update(STEP)
}

test('the barrels take turns while the trigger is held', () => {
  assert.deepEqual(hold(make(), 0.6).slice(0, 4), [0, 1, 0, 1])
})

test('a second shot is refused until the cycle is ready again', () => {
  const cannons = make()
  assert.equal(cannons.fire(), 0)
  assert.equal(cannons.fire(), null)
  wait(cannons, 0.2)
  assert.equal(cannons.fire(), 1)
})

test('only the barrel that fired kicks back', () => {
  const cannons = make()
  cannons.fire()
  assert.equal(cannons.barrel(0).recoil, 1)
  assert.equal(cannons.barrel(1).recoil, 0)
})

test('a barrel is back in place before it has to fire again', () => {
  const cannons = make()
  let firstBarrelShots = 0
  for (let t = 0; t < 2; t += STEP) {
    const resting = cannons.barrel(0).recoil
    if (cannons.fire() === 0) {
      firstBarrelShots++
      assert.equal(resting, 0)
    }
    cannons.update(STEP)
  }
  assert.ok(firstBarrelShots > 3)
})

test('the muzzle flash is over while the barrel is still sliding back', () => {
  const cannons = make()
  cannons.fire()
  assert.equal(cannons.barrel(0).flash, 1)
  wait(cannons, 0.1)
  assert.equal(cannons.barrel(0).flash, 0)
  assert.ok(cannons.barrel(0).recoil > 0)
})

test('sustained fire heats the barrels and a rest cools them', () => {
  const cannons = make()
  hold(cannons, 0.5)
  const warm = cannons.barrel(0).heat
  hold(cannons, 4)
  const hot = cannons.barrel(0).heat
  assert.ok(warm > 0)
  assert.ok(hot > warm)
  assert.ok(hot <= 1)
  wait(cannons, 6)
  assert.equal(cannons.barrel(0).heat, 0)
})
