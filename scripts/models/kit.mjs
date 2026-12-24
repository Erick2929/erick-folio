import * as THREE from 'three'

/**
 * A model being put together. Shapes go into named material groups (Render/HullFinish.js says what
 * each group looks like in the game), and `parts()` hands them to the baker.
 */
export default class Model {
  constructor() { this._groups = new Map() }

  /**
   * Adds a shape to `group`. It is turned (degrees about x, then y, then z), then moved to `at`.
   * `mirror` also adds its reflection across x = 0. `spin` repeats it that many times around `about`.
   */
  add(group, geometry, { turn = [0, 0, 0], at = [0, 0, 0], mirror = false, spin = 1, about = 'y' } = {}) {
    const place = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn.map(THREE.MathUtils.degToRad), 'ZYX')).setPosition(...at)
    const axis = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }[about]
    if (!this._groups.has(group)) this._groups.set(group, [])
    for (let i = 0; i < spin; i++) {
      const shape = loose(geometry).applyMatrix4(place).applyMatrix4(new THREE.Matrix4().makeRotationAxis(axis, (i / spin) * Math.PI * 2))
      this._groups.get(group).push(shape)
      if (mirror) this._groups.get(group).push(reversed(shape.clone().scale(-1, 1, 1)))
    }
    return this
  }

  /** The groups as `{ name, geometry }`, each merged into one geometry. */
  parts() {
    return [...this._groups].map(([name, shapes]) => {
      const total = shapes.reduce((sum, s) => sum + s.attributes.position.count, 0)
      const all = new Float32Array(total * 3)
      let offset = 0
      for (const s of shapes) {
        all.set(s.attributes.position.array, offset)
        offset += s.attributes.position.array.length
      }
      return { name, geometry: fromPositions(all) }
    })
  }
}

/** A flat outline ([x, y] points) made `thickness` thick along z, its rims cut back by `bevel`. */
export function plate(outline, thickness, bevel = 0.02, holes = []) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)))
  shape.holes = holes.map((hole) => new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y))))
  return new THREE.ExtrudeGeometry(shape, {
    depth: thickness - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 1,
  }).translate(0, 0, bevel - thickness / 2)
}

/** A box with every edge cut back by `bevel`. */
export function block(width, height, depth, bevel = 0.04) {
  const [x, y] = [width / 2, height / 2]
  const c = bevel
  return plate([[-x + c, -y], [x - c, -y], [x, -y + c], [x, y - c], [x - c, y], [-x + c, y], [-x, y - c], [-x, -y + c]], depth, bevel)
}

/** A profile of [radius, height] points turned around the y axis. A profile that ends where it starts is a ring. */
export function turned(profile, segments = 32) {
  return outward(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0), y)), segments))
}

/** A pipe wall or washer around y: from `inner` to `outer` radius, `height` tall, rims cut by `bevel`. */
export function band(inner, outer, height, bevel = 0.02, segments = 32) {
  const [h, b] = [height / 2, bevel]
  return turned([[inner, -h + b], [inner + b, -h], [outer - b, -h], [outer, -h + b], [outer, h - b], [outer - b, h], [inner + b, h], [inner, h - b], [inner, -h + b]], segments)
}

/** A solid round bar around y, rims cut by `bevel`. `top` gives its upper end another radius. */
export function bar(radius, height, bevel = 0.02, segments = 24, top = radius) {
  const [h, b] = [height / 2, bevel]
  return turned([[0, -h], [radius - b, -h], [radius, -h + b], [top, h - b], [top - b, h], [0, h]], segments)
}

/** A tube that follows 3D points, rounding its corners. */
export function pipe(points, radius, { segments = 8, steps = points.length * 6 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.12)
  return new THREE.TubeGeometry(curve, steps, radius, segments, false)
}

/** A solid skinned over cross-sections: lists of 3D points, all of the same length, in order along the body. */
export function loft(sections) {
  const n = sections[0].length
  const triangles = []
  for (let s = 0; s + 1 < sections.length; s++) {
    for (let i = 0; i < n; i++) {
      const [a, b] = [sections[s][i], sections[s][(i + 1) % n]]
      const [c, d] = [sections[s + 1][i], sections[s + 1][(i + 1) % n]]
      triangles.push(a, b, d, a, d, c)
    }
  }
  const cap = (points, flip) => {
    const middle = [0, 1, 2].map((k) => points.reduce((sum, p) => sum + p[k], 0) / n)
    for (let i = 0; i < n; i++) {
      const [a, b] = [points[i], points[(i + 1) % n]]
      triangles.push(...(flip ? [middle, b, a] : [middle, a, b]))
    }
  }
  cap(sections[0], true)
  cap(sections.at(-1), false)
  return outward(fromPositions(new Float32Array(triangles.flat())))
}

/**
 * A cross-section of [radius, height] points carried around y from one angle to another (degrees), ends
 * closed. The side from the last point back to the first is left out: list the points so that this is
 * the side nobody sees, against the wall behind. `whole` keeps it.
 */
export function arc(outline, from, to, steps = Math.ceil(Math.abs(to - from) / 6), { whole = false } = {}) {
  const solid = loft(Array.from({ length: steps + 1 }, (_, i) => {
    const a = THREE.MathUtils.degToRad(from + ((to - from) * i) / steps)
    return outline.map(([r, y]) => [Math.cos(a) * r, y, Math.sin(a) * r])
  }))
  if (whole) return solid
  const p = solid.attributes.position
  const isOn = ([r, y], i) => Math.abs(Math.hypot(p.getX(i), p.getZ(i)) - r) + Math.abs(p.getY(i) - y) < 1e-4
  const hidden = (t) => [0, 1, 2].every((k) => isOn(outline[0], t + k) || isOn(outline.at(-1), t + k))
  const kept = []
  for (let t = 0; t < p.count; t += 3) if (!hidden(t)) kept.push(...p.array.slice(t * 3, t * 3 + 9))
  return fromPositions(new Float32Array(kept))
}

/** A round sleeve around y, open at the ends, for tubes that disappear into something at both ends. */
export const sleeve = (radius, height, segments = 10) => new THREE.CylinderGeometry(radius, radius, height, segments, 1, true)

/** A thin round member between two points, for trusses, antennas and handrails. Its ends are left open. */
export function strut(from, to, radius, segments = 5) {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)]
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
  const middle = a.clone().add(b).multiplyScalar(0.5)
  return new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), segments, 1, true).applyQuaternion(turn).translate(middle.x, middle.y, middle.z)
}

/** The members of a square lattice mast that stands on y from `low` to `high`, `width` across. */
export function lattice(low, high, width, bays, radius) {
  const h = width / 2
  const corner = (i, y) => [[h, y, h], [h, y, -h], [-h, y, -h], [-h, y, h]][i % 4]
  const step = (high - low) / bays
  const members = [0, 1, 2, 3].map((i) => strut(corner(i, low), corner(i, high), radius * 1.6, 4))
  for (let b = 0; b < bays; b++) for (let i = 0; i < 4; i++) {
    const [y, top] = [low + b * step, low + (b + 1) * step]
    members.push(strut(corner(i, y), corner(i + 1, y), radius, 3), strut(corner(i + (b % 2), y), corner(i + 1 - (b % 2), top), radius, 3))
  }
  return members
}

/** A plain box, for parts so small that a bevel would never be seen. */
export const box = (width, height, depth) => new THREE.BoxGeometry(width, height, depth)

/** A flat one-sided panel facing +z, for windows and solar cells. */
export const pane = (width, height) => new THREE.PlaneGeometry(width, height)

/** Turns a shape built along +x to point at `angle` degrees around y, the way `arc` counts them. */
export const toward = (angle, geometry) => geometry.rotateY(-THREE.MathUtils.degToRad(angle))

/** A regular polygon outline for `plate`, its first corner at `start` degrees. */
export const polygon = (sides, radius, start = 0) => Array.from({ length: sides }, (_, i) => {
  const a = THREE.MathUtils.degToRad(start + (i / sides) * 360)
  return [Math.cos(a) * radius, Math.sin(a) * radius]
})

function fromPositions(array) {
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(array, 3))
}

/** The bare triangles of a geometry, sharing nothing. */
function loose(geometry) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry
  return fromPositions(Float32Array.from(flat.attributes.position.array))
}

function reversed(geometry) {
  const p = geometry.attributes.position.array
  for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) [p[i + 3 + k], p[i + 6 + k]] = [p[i + 6 + k], p[i + 3 + k]]
  return geometry
}

/** Turns a closed shape right side out, so profiles and sections can be listed in either direction. */
function outward(geometry) {
  const shape = loose(geometry)
  const p = shape.attributes.position.array
  let volume = 0
  for (let i = 0; i < p.length; i += 9) {
    volume += p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7]) - p[i + 1] * (p[i + 3] * p[i + 8] - p[i + 5] * p[i + 6]) + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6])
  }
  return volume < 0 ? reversed(shape) : shape
}
