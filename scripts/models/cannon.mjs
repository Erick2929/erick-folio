import Model, { band, bar, block, turned } from './kit.mjs'

const ALONG = [90, 0, 0] // kit shapes turn around y; the emitter lies along z

/**
 * The moving half of the ship's energy emitter: a sleeve, glowing coils between rails, and a solid head
 * with a lens. It points along +z from the face of its pod (z = 0), and slides back into it.
 */
export default function cannon() {
  const model = new Model()
  const ring = (group, inner, outer, height, z, bevel = 0.012) => model.add(group, band(inner, outer, height, bevel, 24), { turn: ALONG, at: [0, 0, z] })

  model.add('metal', bar(0.125, 0.74, 0.015, 24), { turn: ALONG, at: [0, 0, 0.07] })
  ring('frame', 0.12, 0.17, 0.09, 0.44)

  // The rails leave the top open, so the coils light up in view of the player behind and above.
  model.add('metal', bar(0.075, 0.66, 0.01, 16), { turn: ALONG, at: [0, 0, 0.78] })
  for (let i = 0; i < 4; i++) {
    ring('glow_coil', 0.07, 0.13, 0.062, 0.565 + i * 0.135)
    ring('frame', 0.07, 0.118, 0.03, 0.632 + i * 0.135, 0.006)
  }
  for (const angle of [-90, 25, 155]) {
    const a = (angle * Math.PI) / 180
    model.add('frame', block(0.055, 0.07, 0.66, 0.012), { turn: [0, 0, angle - 90], at: [Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.78] })
  }
  model.add('armor', block(0.04, 0.17, 0.5, 0.014), { turn: [0, 0, -20], at: [0.2, -0.05, 0.8], mirror: true })

  ring('accent', 0.08, 0.19, 0.05, 1.1)
  model.add('muzzle', turned([[0, 0], [0.15, 0], [0.175, 0.03], [0.175, 0.11], [0.22, 0.18], [0.22, 0.25], [0.19, 0.29], [0.14, 0.29], [0.125, 0.26], [0, 0.26]], 28), { turn: ALONG, at: [0, 0, 1.12] })
  model.add('frame', block(0.028, 0.045, 0.12, 0.008), { at: [0, 0.2, 1.24], spin: 8, about: 'z' })
  model.add('glow_muzzle', turned([[0, 0], [0.12, 0], [0.105, 0.045], [0.06, 0.078], [0, 0.09]], 20), { turn: ALONG, at: [0, 0, 1.375] })
  return model.parts()
}
