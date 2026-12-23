import Model, { box, plate, polygon, strut, turned } from './kit.mjs'

/**
 * The HackMTY award, 5 units tall: gold blades on a stepped plinth, inside a halo. World/Orbiters.js puts
 * the crystal between the blades, gives the halo (`glow_amber`) its colour and blinks the light in
 * the plinth (`glow_signal`).
 */
export default function trophy() {
  const model = new Model()

  // Everything has six sides: with more, the baker would round the edges off.
  const step = (group, profile) => model.add(group, turned(profile, 6))
  step('girder', [[0, -2.05], [1.5, -2.05], [1.6, -1.95], [1.6, -1.75], [1.24, -1.62], [1.24, -1.36], [0.95, -1.24], [0, -1.24]])
  step('gold', [[1.57, -1.88], [1.66, -1.88], [1.66, -1.76], [1.57, -1.74]])
  step('gold', [[1.2, -1.4], [1.3, -1.4], [1.3, -1.32], [1.15, -1.29]])
  step('glow_signal', [[1.2, -1.58], [1.28, -1.58], [1.28, -1.48], [1.2, -1.48]])
  for (let i = 0; i < 3; i++) model.add('gold', box(0.8, 0.14, 0.05), { turn: [0, i * 120, 0], at: [Math.sin((i * 2 * Math.PI) / 3) * 1.39, -1.85, Math.cos((i * 2 * Math.PI) / 3) * 1.39] })

  // Three blades rise from it, bend outward and hold the crystal around its waist.
  model.add('gold', turned([[0, -1.24], [0.5, -1.24], [0.3, -1.02], [0.2, -0.8], [0, -0.75]], 12))
  model.add('gold', plate([[0.1, -1.22], [0.54, -1.22], [0.7, -0.86], [1.12, -0.1], [1.42, 0.66], [1.38, 0.98], [1.18, 0.66], [0.92, 0.04], [0.44, -0.62]], 0.18, 0.04), { spin: 3, turn: [0, 30, 0] })


  // The halo, with a small keeper on each third.
  model.add('glow_amber', turned([[2.54, -0.03], [2.6, -0.06], [2.66, 0], [2.6, 0.06], [2.54, 0.03], [2.54, -0.03]], 56))
  for (let i = 0; i < 3; i++) {
    const a = ((i * 2 + 0.5) / 6) * Math.PI * 2
    const degrees = (a * 180) / Math.PI
    model.add('gold', plate(polygon(6, 0.24), 0.2, 0.05), { turn: [0, -degrees, 90], at: [Math.cos(a) * 2.6, 0, Math.sin(a) * 2.6] })
    model.add('metal', strut([Math.cos(a) * 1.5, -1.8, Math.sin(a) * 1.5], [Math.cos(a) * 2.54, -0.08, Math.sin(a) * 2.54], 0.035, 4))
  }
  return [{ parts: model.parts(), detail: { maxEdge: 0.4, reach: 1.2, seam: 0.05, tolerance: 0.008 } }]
}
