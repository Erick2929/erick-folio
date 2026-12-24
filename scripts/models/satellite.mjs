import Model, { bar, block, box, pane, plate, polygon, strut, turned } from './kit.mjs'

/**
 * A side project in orbit, 11 units from wingtip to wingtip: a foil-wrapped bus with solar wings along x,
 * a big dish that looks down and ahead, and a blinking light on its mast (`glow_signal`).
 */
export default function satellite() {
  const model = new Model()

  // The bus: gold foil between white frames, bare at both ends, with dark equipment doors on two sides.
  model.add('gold', box(1.5, 1.5, 2.3)).add('girder', box(1.56, 1.2, 1.9)).add('girder', box(1.2, 1.56, 1.9))
  const square = (half) => polygon(4, half * Math.SQRT2, 45)
  model.add('plating', block(1.76, 1.76, 0.14, 0.05))
  for (const z of [-1.16, 1.16]) model.add('plating', plate(square(0.88), 0.24, 0.04, [square(0.68)]), { at: [0, 0, z] })
  for (const x of [-0.82, 0.82]) for (const y of [-0.82, 0.82]) model.add('plating', block(0.16, 0.16, 2.3, 0.03), { at: [x, y, 0] })
  for (const z of [-0.58, 0.58]) {
    model.add('plating', block(0.1, 1.0, 0.72, 0.03), { at: [0.8, 0, z], mirror: true })
    for (let i = 0; i < 4; i++) model.add('metal', box(0.9, 0.05, 0.08), { at: [0, 0.8, z - 0.24 + i * 0.16] })
  }
  model.add('paint', box(0.06, 0.16, 0.6), { at: [0.86, 0.3, 0.58], mirror: true })
  model.add('glow_cyan', box(0.04, 0.06, 0.5), { at: [0.86, -0.3, -0.58], mirror: true })

  wing(model)

  // The dish looks down and ahead. Its parts are placed along its own axis (+y), so they turn as one.
  const onDish = (group, geometry) => model.add(group, geometry, { turn: [-118, 0, 0], at: [0, -1.05, -1.2] })
  onDish('plating', turned([[0, 0], [0.5, 0.1], [0.95, 0.36], [1.25, 0.72], [1.2, 0.76], [0.9, 0.42], [0.46, 0.17], [0, 0.08]], 28))
  onDish('paint', turned([[1.15, 0.66], [1.3, 0.69], [1.3, 0.8], [1.14, 0.8], [1.16, 0.7]], 28))
  onDish('girder', bar(0.3, 0.3, 0.05, 12).translate(0, -0.13, 0))
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2
    onDish('metal', strut([Math.cos(a) * 0.95, 0.4, Math.sin(a) * 0.95], [Math.cos(a) * 0.08, 1.05, Math.sin(a) * 0.08], 0.028, 4))
  }
  onDish('gold', bar(0.12, 0.2, 0.03, 10).translate(0, 1.05, 0))

  // Star trackers on the roof.
  for (const x of [-0.45, 0.45]) model.add('metal', bar(0.13, 0.5, 0.03, 10), { turn: [-60, 0, 0], at: [x, 1.0, -0.7] }).add('glass', bar(0.1, 0.02, 0.005, 10), { turn: [-60, 0, 0], at: [x, 1.13, -0.93] })

  // Tail: the main nozzle, four small ones, and a pair of whip antennas.
  const aft = { turn: [-90, 0, 0] }
  model.add('girder', turned([[0, -1.24], [0.34, -1.24], [0.44, -1.18], [0.44, -1.1], [0, -1.1]], 8), aft)
  model.add('metal', turned([[0.16, -1.2], [0.2, -1.4], [0.42, -1.85], [0.38, -1.85], [0.14, -1.35], [0, -1.32]], 18), aft)
  model.add('girder', block(0.24, 0.24, 0.1, 0.03), { at: [0.5, 0.5, 1.18], spin: 4, about: 'z' })
  model.add('metal', turned([[0.05, 0], [0.11, -0.2], [0.09, -0.2], [0.03, -0.04], [0, -0.04]], 8), { ...aft, at: [0.5, 0.5, 1.2], spin: 4, about: 'z' })
  for (const x of [-0.6, 0.6]) model.add('girder', strut([x, 0.8, 1.0], [x * 2.2, 2.2, 1.9], 0.022, 3))

  // The mast with its light.
  model.add('girder', bar(0.09, 0.5, 0.02, 8), { at: [0, 1.05, 0.5] }).add('metal', bar(0.2, 0.06, 0.02, 12), { at: [0, 1.28, 0.5] })
  model.add('glow_signal', turned([[0.14, 1.3], [0.16, 1.42], [0.1, 1.55], [0, 1.58]], 12), { at: [0, 0, 0.5] })

  return [{ parts: model.parts(), detail: { maxEdge: 0.8, reach: 1.2, seam: 0.05, tolerance: 0.014 } }]
}

/** Both solar wings: a hinge, then three panels each, with their cells facing up. */
function wing(model) {
  model.add('girder', bar(0.16, 0.5, 0.03, 10), { turn: [0, 0, 90], at: [1.05, 0, 0], mirror: true })
  model.add('metal', strut([1.2, 0, 0], [5.3, 0, 0], 0.05, 4), { mirror: true })
  for (let p = 0; p < 3; p++) {
    const x = 2.0 + p * 1.36
    model.add('girder', box(1.26, 0.06, 1.7), { at: [x, 0.06, 0], mirror: true })
    for (let c = 0; c < 3; c++) for (let r = 0; r < 4; r++) model.add('cells', pane(0.37, 0.37), { turn: [-90, 0, 0], at: [x - 0.4 + c * 0.4, 0.094, -0.6 + r * 0.4], mirror: true })
    model.add('gold', box(0.1, 0.1, 0.24), { at: [x + 0.68, 0.06, 0.4], mirror: true })
  }
}
