import Model, { arc, bar, block, box, lattice, pane, strut, toward, turned } from './kit.mjs'

/**
 * A buoy that marks where a course or the range starts, 15 units tall: a floating platform with a ring of
 * light, a mast, and a lamp on top (`glow_signal`). The `flag` piece is a checkered board of light tiles
 * (`glow_board`) that swings around the mast. World/Beacon.js gives lights and paint the course's colour.
 */
export default function beacon() {
  return [
    { parts: buoy(), detail: { maxEdge: 1.6, reach: 1.8, seam: 0.08, tolerance: 0.02 } },
    { piece: 'flag', parts: flag(), detail: { maxEdge: 2, reach: 0.8, seam: 0.05, tolerance: 0.02 } },
  ]
}

function buoy() {
  const model = new Model()

  // The platform: a ring of light between two layers of plating, on three arms.
  model.add('girder', turned([[3.5, -7.3], [4.0, -7.3], [4.0, -6.7], [3.5, -6.7], [3.4, -7], [3.5, -7.3]], 48))
  model.add('glow_signal', turned([[4.0, -7.13], [4.16, -7.09], [4.16, -6.91], [4.0, -6.87]], 48))
  for (let i = 0; i < 6; i++) for (const side of [1, -1]) {
    const layer = [[4.05, 0.17], [4.26, 0.2], [4.3, 0.3], [4.05, 0.5], [3.55, 0.52], [3.35, 0.36]].map(([r, y]) => [r, -7 + y * side])
    model.add(side > 0 && i % 2 ? 'paint' : 'plating', arc(layer, i * 60 + 4, i * 60 + 56, 6))
  }
  for (let i = 0; i < 3; i++) {
    const arm = (group, geometry) => model.add(group, toward(i * 120 + 30, geometry))
    arm('girder', strut([1.0, -6.9, 0], [3.55, -7, 0], 0.17, 8))
    arm('metal', strut([0.7, -5.4, 0], [3.5, -6.8, 0], 0.07, 5))
    arm('plating', block(0.9, 0.42, 0.62, 0.06).translate(3.8, -7, 0))
    arm('glow_signal', box(0.05, 0.12, 0.4).translate(4.27, -7, 0))
    arm('metal', turned([[0.12, 0], [0.24, -0.5], [0.2, -0.5], [0.08, 0]], 10).translate(3.8, -7.2, 0))
  }

  // The body under the mast, with a keel of batteries.
  model.add('plating', turned([[0.6, -7.5], [1.1, -7.35], [1.28, -7.1], [1.28, -6.5], [0.95, -5.9], [0.5, -5.6]], 12))
  model.add('girder', turned([[0, -8.7], [0.42, -8.7], [0.5, -8.6], [0.5, -7.45], [0.3, -7.4]], 12)).add('metal', turned([[0.5, -8.3], [0.56, -8.3], [0.56, -7.9], [0.5, -7.9]], 12))
  for (let i = 0; i < 6; i++) model.add('glow_signal', toward(i * 60, box(0.06, 0.3, 0.16).translate(1.27, -6.8, 0)))

  // The mast: solid below, open lattice in the middle, solid again where the flag turns.
  model.add('plating', turned([[0.62, -5.9], [0.6, -5.7], [0.5, -2.5], [0.42, -2.3], [0, -2.3]], 6)).add('girder', turned([[0.5, -2.45], [0.62, -2.4], [0.62, -2.1], [0, -2.1]], 6))
  for (let i = 0; i < 3; i++) model.add('glow_signal', toward(i * 120, box(0.05, 2.4, 0.07).rotateZ(0.027).translate(0.49, -4.1, 0)))
  for (const member of lattice(-2.2, 2.7, 0.56, 4, 0.035)) model.add('metal', member)
  model.add('girder', strut([0, -2.2, 0], [0, 7, 0], 0.13, 6)).add('girder', turned([[0, 2.6], [0.55, 2.6], [0.55, 2.86], [0.3, 3.0]], 12))
  model.add('metal', box(0.3, 0.5, 0.34), { at: [-0.3, 0.4, 0] }).add('paint', turned([[0.13, 6.62], [0.42, 6.7], [0.42, 6.86], [0.13, 6.9]], 12))

  // The lamp, caged between four posts.
  model.add('girder', turned([[0.13, 6.8], [0.62, 6.92], [0.7, 7.02], [0.7, 7.14], [0, 7.14]], 16)).add('glow_signal', turned([[0.4, 7.1], [0.5, 7.2], [0.5, 8.0], [0.4, 8.1]], 16))
  model.add('plating', turned([[0.3, 8.06], [0.7, 8.06], [0.74, 8.16], [0.4, 8.46], [0, 8.5]], 16)).add('metal', strut([0, 8.4, 0], [0, 9.5, 0], 0.03, 4))
  for (let i = 0; i < 4; i++) model.add('metal', toward(i * 90 + 45, box(0.07, 1.0, 0.1).translate(0.64, 7.6, 0)))
  return model.parts()
}

/** The board: eight by five tiles seen from both sides, held by two booms. It turns around x = 0. */
function flag() {
  const model = new Model()
  const [left, width, height, tile] = [0.62, 5.6, 3.5, 0.7]
  model.add('girder', box(width, height, 0.1), { at: [left + width / 2, 0, 0] })
  for (let c = 0; c < 8; c++) for (let r = 0; r < 5; r++) for (const face of [1, -1]) {
    const at = [left + (c + 0.5) * tile, (r - 2) * tile, face * 0.056]
    model.add((c + r) % 2 ? 'glass' : 'glow_board', pane(tile - 0.07, tile - 0.07), { turn: [0, face > 0 ? 0 : 180, 0], at })
  }
  for (const y of [-1, 1]) {
    model.add('plating', block(width + 0.3, 0.2, 0.26, 0.05), { at: [left + width / 2 + 0.05, y * (height / 2 + 0.05), 0] })
    model.add('girder', strut([0, y * 1.35, 0], [left + 0.1, y * 1.7, 0], 0.07, 6)).add('girder', bar(0.26, 0.34, 0.04, 12), { at: [0, y * 1.35, 0] })
    model.add('paint', block(0.42, 0.42, 0.32, 0.06), { at: [left + width + 0.02, y * (height / 2 - 0.02), 0] })
  }
  model.add('plating', block(0.16, height, 0.26, 0.04), { at: [left + width + 0.04, 0, 0] }).add('plating', block(0.16, height, 0.26, 0.04), { at: [left - 0.04, 0, 0] })
  return model.parts()
}
