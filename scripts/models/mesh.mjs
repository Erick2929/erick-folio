/**
 * Triangle meshes as plain arrays: `points` (x, y, z per vertex) and `triangles` (three vertex
 * numbers each). Neighbouring triangles share vertices, which is what lets edges be measured.
 */

const CREASE = Math.cos((50 * Math.PI) / 180)
const FLAT = 0.9998

/** Joins the loose triangles of a three.js geometry wherever their corners coincide. */
export function weld(geometry, tolerance = 1e-4) {
  const position = geometry.attributes.position
  const index = geometry.index
  const corners = index ? index.count : position.count
  const ids = new Map()
  const points = []
  const triangles = []
  const idOf = (corner) => {
    const i = index ? index.getX(corner) : corner
    const p = [position.getX(i), position.getY(i), position.getZ(i)]
    const key = p.map((v) => Math.round(v / tolerance)).join(',')
    if (!ids.has(key)) {
      ids.set(key, points.length / 3)
      points.push(...p)
    }
    return ids.get(key)
  }
  for (let c = 0; c < corners; c += 3) {
    const triangle = [idOf(c), idOf(c + 1), idOf(c + 2)]
    if (faceNormal(points, ...triangle).area > 1e-10) triangles.push(...triangle)
  }
  return { points, triangles }
}

/** Splits triangles until no edge is longer than `maxEdge`, without opening cracks between them. */
export function refine({ points, triangles }, maxEdge) {
  const p = points.slice()
  let current = triangles
  const longerThanLimit = (a, b) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]) > maxEdge

  for (;;) {
    const middles = new Map()
    const middle = (a, b) => {
      if (!longerThanLimit(a, b)) return -1
      const key = edgeKey(a, b)
      if (!middles.has(key)) {
        middles.set(key, p.length / 3)
        for (let k = 0; k < 3; k++) p.push((p[a * 3 + k] + p[b * 3 + k]) / 2)
      }
      return middles.get(key)
    }

    const next = []
    for (let t = 0; t < current.length; t += 3) {
      let [a, b, c] = [current[t], current[t + 1], current[t + 2]]
      let [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)]
      const splits = (ab >= 0) + (bc >= 0) + (ca >= 0)
      if (splits === 0) { next.push(a, b, c); continue }
      if (splits === 3) { next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); continue }
      // Turn the triangle so that its split edges come first.
      while (!(ab >= 0 && ca < 0)) [a, b, c, ab, bc, ca] = [b, c, a, bc, ca, ab]
      if (splits === 1) next.push(a, ab, c, ab, b, c)
      else next.push(ab, b, bc, a, ab, bc, a, bc, c)
    }
    current = next
    if (middles.size === 0) return { points: p, triangles: current }
  }
}

/**
 * Turns a mesh into render vertices. Corners softer than the crease angle share one normal, weighted
 * by the size of the flat face each side belongs to, so a narrow bevel shades like a rounded edge.
 * `worn` is 1 on outer edges. `points` holds the number of the mesh point each vertex sits on, and `corners`
 * up to three of the triangles that meet there, or -1.
 */
export function toRenderVertices({ points, triangles }) {
  const count = triangles.length / 3
  const normals = new Float64Array(count * 3)
  const areas = new Float64Array(count)
  for (let t = 0; t < count; t++) {
    const { normal, area } = faceNormal(points, triangles[t * 3], triangles[t * 3 + 1], triangles[t * 3 + 2])
    normals.set(normal, t * 3)
    areas[t] = area
  }
  const dot = (s, t) => normals[s * 3] * normals[t * 3] + normals[s * 3 + 1] * normals[t * 3 + 1] + normals[s * 3 + 2] * normals[t * 3 + 2]

  const edges = new Map()
  const around = Array.from({ length: points.length / 3 }, () => [])
  for (let t = 0; t < count; t++) {
    for (let k = 0; k < 3; k++) {
      const a = triangles[t * 3 + k]
      const b = triangles[t * 3 + ((k + 1) % 3)]
      const opposite = triangles[t * 3 + ((k + 2) % 3)]
      const key = edgeKey(a, b)
      if (!edges.has(key)) edges.set(key, [])
      edges.get(key).push({ t, a, b, opposite })
      around[a].push(t)
    }
  }

  const flat = new DisjointSets(count)
  const wornAt = new Float64Array(points.length / 3)
  for (const sides of edges.values()) {
    if (sides.length !== 2) continue
    const [one, two] = sides
    const cos = Math.min(1, dot(one.t, two.t))
    if (cos > FLAT) { flat.join(one.t, two.t); continue }
    const outward = [0, 1, 2].reduce((sum, k) => sum + (points[two.opposite * 3 + k] - points[one.a * 3 + k]) * normals[one.t * 3 + k], 0)
    if (outward >= 0) continue
    const degrees = (Math.acos(cos) * 180) / Math.PI
    const worn = Math.min(1, Math.max(0, (degrees - 14) / 26))
    wornAt[one.a] = Math.max(wornAt[one.a], worn)
    wornAt[one.b] = Math.max(wornAt[one.b], worn)
  }
  const faceArea = new Float64Array(count)
  for (let t = 0; t < count; t++) faceArea[flat.root(t)] += areas[t]

  const ids = new Map()
  const out = { positions: [], normals: [], worn: [], indices: [], points: [], corners: [] }
  for (let t = 0; t < count; t++) {
    for (let k = 0; k < 3; k++) {
      const v = triangles[t * 3 + k]
      let [x, y, z] = [0, 0, 0]
      for (const s of around[v]) {
        if (dot(s, t) < CREASE) continue
        const weight = faceArea[flat.root(s)]
        x += normals[s * 3] * weight
        y += normals[s * 3 + 1] * weight
        z += normals[s * 3 + 2] * weight
      }
      const length = Math.hypot(x, y, z) || 1
      const normal = [x / length, y / length, z / length]
      const key = `${v}|${normal.map((n) => Math.round(n * 60)).join(',')}`
      let id = ids.get(key)
      if (id === undefined) {
        id = out.worn.length
        ids.set(key, id)
        out.positions.push(points[v * 3], points[v * 3 + 1], points[v * 3 + 2])
        out.normals.push(...normal)
        out.worn.push(wornAt[v])
        out.points.push(v)
        out.corners.push([])
      }
      if (out.corners[id].length < 3) out.corners[id].push(t)
      out.indices.push(id)
    }
  }
  const corners = new Int32Array(out.worn.length * 3).fill(-1)
  out.corners.forEach((list, v) => corners.set(list, v * 3))
  return { ...out, corners, faceNormals: normals }
}

export function faceNormal(p, a, b, c) {
  const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2]
  const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2]
  const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
  const length = Math.hypot(...n)
  return { normal: length > 0 ? n.map((v) => v / length) : [0, 0, 0], area: length / 2 }
}

const edgeKey = (a, b) => (a < b ? a * 67108864 + b : b * 67108864 + a)

class DisjointSets {
  constructor(size) { this._parent = Int32Array.from({ length: size }, (_, i) => i) }

  root(i) {
    while (this._parent[i] !== i) {
      this._parent[i] = this._parent[this._parent[i]]
      i = this._parent[i]
    }
    return i
  }

  join(a, b) { this._parent[this.root(a)] = this.root(b) }
}
