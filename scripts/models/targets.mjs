import Model, { arc, bar, block, box, pipe, plate, strut, toward, turned } from './kit.mjs'

/** What floats around on the target range (World/Targets.js), each centred on its hit sphere. */
export default function targets() {
  const detail = { maxEdge: 0.9, reach: 1.2, seam: 0.06, tolerance: 0.015 }
  return [
    { piece: 'debris', parts: wreckage(), detail },
    { piece: 'drone', parts: bullseye(), detail },
    { piece: 'core', parts: reactorCore(), detail },
  ]
}

/** A torn piece of fuselage, 2.4 in radius: ribs and stringers with the skin still on in places. */
function wreckage() {
  const model = new Model()
  const off = { at: [-1.2, 0, 0] }
  const curved = (group, [inner, outer], low, high, from, to) => model.add(group, arc([[inner, low], [outer, low], [outer, high], [inner, high]], from, to, Math.ceil((to - from) / 14), { whole: true }), off)
  const rib = (y, from, to) => curved('girder', [1.6, 1.9], y - 0.08, y + 0.08, from, to)
  const skin = (group, low, high, from, to) => curved(group, [1.89, 2.0], low, high, from, to)

  rib(-1.45, -50, 74)
  rib(-0.5, -76, 66)
  rib(0.5, -70, 42)
  rib(1.45, -40, 32)
  for (const [angle, low, high] of [[-62, -1.2, 0.9], [-36, -1.7, 1.7], [-10, -1.9, 1.5], [16, -1.6, 1.9], [42, -1.8, 0.7], [62, -1.5, -0.2]]) {
    model.add('metal', toward(angle, strut([1.76, low, 0], [1.76, high, 0], 0.055, 4)), off)
  }
  skin('plating', -1.4, -0.52, -74, -37)
  skin('plating', -1.78, -0.54, -35, 14)
  skin('paint', -1.4, -0.54, 16, 34)
  skin('plating', -0.46, 0.46, -62, -12)
  skin('plating', -0.46, 0.18, -10, 40)
  skin('plating', 0.54, 1.66, -37, -9)
  skin('plating', 0.54, 1.3, -7, 20)
  // A plate hanging on by one corner, half a deck, and what ran under it.
  model.add('plating', plate([[-0.5, -0.6], [0.6, -0.5], [0.7, 0.3], [0.1, 0.7], [-0.6, 0.4]], 0.1, 0.02), { turn: [14, 38, 20], at: [0.25, -0.95, -1.75] })
  curved('girder', [0.55, 1.6], -0.54, -0.46, -58, 48)
  model.add('metal', pipe([[0.3, -1.5, 0.9], [0.2, -0.9, 0.8], [0.1, -0.7, 0.2], [0.2, -0.75, -0.6], [-0.5, -0.9, -1.2]], 0.09, { segments: 6, steps: 12 }))
  const tank = { turn: [90, 0, 0], at: [-0.1, -0.16, 0.3] }
  model.add('plating', turned([[0, -0.42], [0.16, -0.4], [0.26, -0.3], [0.26, 0.3], [0.16, 0.4], [0, 0.42]], 12), tank)
  for (const y of [-0.2, 0.2]) model.add('paint', turned([[0.25, y - 0.05], [0.28, y - 0.05], [0.28, y + 0.05], [0.25, y + 0.05]], 12), tank)
  model.add('girder', block(0.5, 0.34, 0.7, 0.04), { at: [0.05, -0.28, -0.6] }).add('glow_amber', box(0.04, 0.08, 0.4), { at: [-0.22, -0.24, -0.6] })
  return model.parts()
}

/** A practice buoy, 1.9 in radius: a painted bullseye on both faces of a drum, steered by four small fans. */
function bullseye() {
  const model = new Model()
  const facing = (group, profile, sides = 28) => {
    for (const turn of [90, -90]) model.add(group, turned(profile, sides), { turn: [turn, 0, 0] })
  }
  facing('plating', [[1.14, 0], [1.2, 0.1], [1.2, 0.36], [1.12, 0.46], [0.86, 0.5]])
  facing('paint', [[0.88, 0.48], [0.86, 0.54], [0.6, 0.6], [0.58, 0.56]])
  facing('plating', [[0.6, 0.56], [0.58, 0.63], [0.32, 0.68], [0.3, 0.64]])
  facing('paint', [[0.32, 0.64], [0.3, 0.72], [0.15, 0.74], [0.15, 0.68]])
  facing('glow_red', [[0.16, 0.68], [0.13, 0.76], [0, 0.78]], 14)
  model.add('girder', turned([[1.17, -0.1], [1.23, -0.1], [1.23, 0.1], [1.17, 0.1]], 28), { turn: [90, 0, 0] })
  for (let i = 0; i < 4; i++) {
    const place = (group, geometry) => model.add(group, geometry.rotateZ(((i * 90 + 45) * Math.PI) / 180))
    place('girder', block(0.4, 0.22, 0.34, 0.04).translate(1.3, 0, 0))
    place('metal', turned([[0.3, -0.24], [0.38, -0.2], [0.38, 0.2], [0.3, 0.24], [0.3, -0.24]], 14).rotateX(Math.PI / 2).translate(1.62, 0, 0))
    place('girder', bar(0.09, 0.3, 0.02, 6).rotateX(Math.PI / 2).translate(1.62, 0, 0))
    for (const turn of [0, 1]) place('metal', box(0.6, 0.05, 0.12).rotateZ(turn * Math.PI / 2).translate(1.62, 0, 0))
    place('glow_red', box(0.05, 0.14, 0.14).translate(1.99, 0, 0))
  }
  return model.parts()
}

/** A loose reactor core, 1.4 in radius: a burning ball held by claws inside two crossed rings. */
function reactorCore() {
  const model = new Model()
  model.add('glow_amber', turned([[0, -0.66], [0.36, -0.56], [0.6, -0.26], [0.66, 0], [0.6, 0.26], [0.36, 0.56], [0, 0.66]], 14))
  const hoop = turned([[1.2, -0.09], [1.34, -0.09], [1.38, 0], [1.34, 0.09], [1.2, 0.09], [1.2, -0.09]], 28)
  model.add('gold', hoop).add('plating', hoop, { turn: [90, 0, 0] })
  for (const side of [1, -1]) {
    model.add('girder', turned([[0, 0.98], [0.34, 0.92], [0.4, 1.02], [0.3, 1.26], [0, 1.4]].map(([r, y]) => [r, y * side]), 10))
    for (let i = 0; i < 3; i++) model.add('girder', toward(i * 120, plate([[0.26, 1.06], [0.62, 0.72], [0.84, 0.3], [0.76, 0.3], [0.54, 0.62], [0.2, 0.9]].map(([x, y]) => [x, y * side]), 0.16, 0.03)))
  }
  for (let i = 0; i < 4; i++) model.add('paint', toward(i * 90 + 45, block(0.26, 0.3, 0.4, 0.05).translate(1.3, 0, 0)))
  return model.parts()
}
