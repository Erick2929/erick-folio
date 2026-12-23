import Model, { bar, box, sleeve, strut, toward, turned } from './kit.mjs'

/** A fuel cell, 2.6 units tall: a rod of plasma between two caps, inside a guard ring that is easy to grab. */
export default function fuelcell() {
  const model = new Model()
  model.add('glow_cyan', sleeve(0.36, 1.5, 14))
  for (const side of [1, -1]) {
    const over = (profile) => profile.map(([r, y]) => [r, y * side])
    model.add('plating', turned(over([[0.36, 0.66], [0.56, 0.66], [0.62, 0.74], [0.62, 1.0], [0.46, 1.2], [0.2, 1.24], [0, 1.24]]), 16))
    model.add('paint', turned(over([[0.6, 0.8], [0.65, 0.8], [0.65, 0.92], [0.6, 0.92]]), 16)).add('metal', turned(over([[0.2, 1.2], [0.2, 1.34], [0.12, 1.38], [0, 1.38]]), 10))
  }
  for (let i = 0; i < 4; i++) {
    const place = (group, geometry) => model.add(group, toward(i * 90 + 45, geometry))
    place('girder', box(0.1, 1.5, 0.14).translate(0.48, 0, 0))
    place('metal', strut([0.5, 0, 0], [1.08, 0, 0], 0.045, 5))
    place('girder', box(0.2, 0.26, 0.4).translate(1.12, 0, 0))
    place('glow_cyan', box(0.04, 0.1, 0.24).translate(1.23, 0, 0))
  }
  model.add('metal', turned([[1.04, -0.05], [1.16, -0.05], [1.16, 0.05], [1.04, 0.05], [1.04, -0.05]], 32)).add('girder', bar(0.42, 0.1, 0.02, 14))
  return [{ parts: model.parts(), detail: { maxEdge: 0.4, reach: 0.8, seam: 0.05, tolerance: 0.008 } }]
}
