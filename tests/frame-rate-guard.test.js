import test from 'node:test'
import assert from 'node:assert/strict'
import FrameRateGuard from '../sources/javascript/Render/FrameRateGuard.js'

const LEVELS = 4

/** Runs a game whose frames take `cost(level, frame)` seconds. Returns every level it was drawn at, in order. */
function play(cost, seconds = 40) {
  const guard = new FrameRateGuard({ levels: LEVELS })
  const visited = [guard.level]
  for (let time = 0, frame = 0; time < seconds; frame++) {
    const took = cost(guard.level, frame)
    if (guard.note(took)) visited.push(guard.level)
    time += took
  }
  return visited
}

test('Given a machine that keeps up, when the game runs, then the picture stays at its best', () => {
  assert.deepEqual(play(() => 1 / 60), [0])
})

test('Given a machine that is a little too slow, when the game runs, then the picture gets just simple enough', () => {
  assert.deepEqual(play((level) => [0.034, 0.018, 0.01, 0.008][level]), [0, 1])
})

test('Given a very slow machine, when the game runs, then the simplest picture stays', () => {
  assert.deepEqual(play((level) => [0.4, 0.22, 0.12, 0.07][level]), [0, 1, 2, 3])
})

test('Given a battery saver that caps the rate, when a simpler picture is no faster, then the best one comes back for good', () => {
  assert.deepEqual(play(() => 1 / 30), [0, 1, 0])
})

test('Given frames that come in fits and starts, when their average still looks fine, then the picture is simplified', () => {
  assert.deepEqual(play((level, frame) => (level === 0 && frame % 12 === 0 ? 0.054 : 0.012)), [0, 1])
})

test('Given a smooth game, when a frame stalls now and then or the tab is hidden, then the picture stays as it is', () => {
  assert.deepEqual(play((level, frame) => (frame % 400 === 399 ? 20 : frame % 90 === 50 ? 0.3 : 1 / 60), 200), [0])
})

test('Given a rough patch, when it passes after a second or two, then the picture stays as it is', () => {
  assert.deepEqual(play((level, frame) => (frame >= 300 && frame < 320 ? 0.1 : 1 / 60)), [0])
})

test('Given a machine that was fine with a simpler picture, when the view gets heavier later, then it goes down again', () => {
  assert.deepEqual(play((level, frame) => (level === 1 && frame > 1500 ? 0.036 : [0.034, 0.018, 0.01, 0.008][level])), [0, 1, 2])
})

test('Given a change of picture, when it takes a moment to set up, then that moment is not held against it', () => {
  let since = 0
  let last = 0
  const cost = (level) => {
    since = level === last ? since + 1 : 0
    last = level
    return level === 0 ? 0.034 : since < 8 ? 0.09 : 1 / 60
  }
  assert.deepEqual(play(cost), [0, 1])
})
