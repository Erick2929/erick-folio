import Model, { arc, block, box, strut, toward, turned } from './kit.mjs'

const SEGMENTS = 8

/**
 * A race gate with a clear opening of radius 11.6, its axis along z: a ring of eight plated segments
 * around a rim of light (`glow_signal`) that can be seen from both sides, joined by emitter heads, with
 * four steering pods outside. World/RaceCourse.js scales it to each gate and lights the rim by its state.
 */
export default function gate() {
  const model = new Model()
  model.add('girder', turned([[11.95, -0.6], [12.75, -0.6], [12.75, 0.6], [11.95, 0.6]], 64))
  model.add('glow_signal', turned([[11.97, -0.62], [11.6, -0.26], [11.6, 0.26], [11.97, 0.62]], 64))

  for (let s = 0; s < SEGMENTS; s++) {
    const middle = (s * 360) / SEGMENTS
    const plating = [[12.1, -0.62], [12.2, -0.78], [12.95, -0.78], [13.2, -0.5], [13.2, 0.5], [12.95, 0.78], [12.2, 0.78], [12.1, 0.62]]
    model.add('plating', arc(plating, middle - 17, middle + 17, 5))
    for (const side of [-1, 1]) model.add('paint', arc([[12.62, 0.77], [12.62, 0.81], [12.9, 0.81], [12.92, 0.77]].map(([r, y]) => [r, y * side]), middle - 6, middle + 6, 2))
    emitter(model, middle + 180 / SEGMENTS)
  }
  for (let p = 0; p < 4; p++) pod(model, p * 90 + 45)

  return [{
    parts: model.parts().map((part) => ({ ...part, geometry: part.geometry.rotateX(Math.PI / 2) })),
    detail: { maxEdge: 1.6, reach: 1.6, seam: 0.1, tolerance: 0.02 },
  }]
}

/** The head between two segments: clamps over the rim, and a lens on each face. */
function emitter(model, angle) {
  const place = (group, geometry, x, y, z = 0) => model.add(group, toward(angle, geometry.translate(x, y, z)))
  place('girder', block(1.7, 1.9, 1.5, 0.14), 12.65, 0)
  for (const side of [-1, 1]) {
    place('glow_signal', box(0.5, 0.06, 0.8), 12.5, side * 0.97)
    place('metal', box(0.14, 0.14, 1.1), 12.05, side * 0.96)
    place('metal', box(0.14, 0.14, 1.1), 12.95, side * 0.96)
    place('metal', box(1.0, 0.7, 0.2), 12.8, side * 0.4, side * 0.86)
  }
  place('paint', block(0.3, 1.2, 0.9, 0.08), 13.55, 0)
}

/** A steering pod on struts, with nozzles along the ring. */
function pod(model, angle) {
  const place = (group, geometry) => model.add(group, toward(angle, geometry))
  place('plating', block(1.1, 1.5, 2.6, 0.22).translate(14.35, 0, 0))
  place('girder', block(0.9, 1.1, 3.1, 0.12).translate(14.3, 0, 0))
  for (const z of [-0.8, 0.8]) place('metal', strut([13.0, 0, z], [14.1, 0, z], 0.16, 6))
  for (const side of [-1, 1]) place('metal', turned([[0.2, 0], [0.42, 0.55], [0.36, 0.55], [0.14, 0]], 10).rotateX((side * Math.PI) / 2).translate(14.3, 0, side * 1.5))
  place('glow_signal', box(0.06, 0.22, 1.2).translate(14.91, 0, 0))
}
