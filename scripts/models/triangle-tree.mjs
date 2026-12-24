const LEAF = 4
const BINS = 12

/** Answers "how far is the nearest surface in this direction?" quickly, for a fixed set of meshes. */
export default class TriangleTree {
  constructor(meshes) {
    const total = meshes.reduce((sum, m) => sum + m.triangles.length / 3, 0)
    const corners = new Float64Array(total * 9)
    let c = 0
    for (const { points, triangles } of meshes) for (const v of triangles) for (let k = 0; k < 3; k++) corners[c++] = points[v * 3 + k]

    // Nodes are stored depth first, so a node's left child always follows it.
    this._box = new Float64Array(Math.max(1, total * 2) * 6)
    this._right = new Int32Array(total * 2)
    this._from = new Int32Array(total * 2)
    this._count = new Int32Array(total * 2)
    this._nodes = 0
    this._pending = new Int32Array(128)
    this._pendingAt = new Float64Array(128)

    const order = Int32Array.from({ length: total }, (_, i) => i)
    if (total > 0) this._build(corners, order, 0, total)

    // Triangles as a corner and two edges, in the order the leaves read them.
    this._triangles = new Float64Array(total * 9)
    order.forEach((t, i) => {
      for (let k = 0; k < 3; k++) {
        const a = corners[t * 9 + k]
        this._triangles[i * 9 + k] = a
        this._triangles[i * 9 + 3 + k] = corners[t * 9 + 3 + k] - a
        this._triangles[i * 9 + 6 + k] = corners[t * 9 + 6 + k] - a
      }
    })
  }

  _build(corners, order, from, to) {
    const id = this._nodes++
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
    const middles = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
    const middle = (t, k) => (corners[t * 9 + k] + corners[t * 9 + 3 + k] + corners[t * 9 + 6 + k]) / 3
    for (let i = from; i < to; i++) {
      grow(box, corners, order[i])
      for (let k = 0; k < 3; k++) {
        const m = middle(order[i], k)
        middles[k] = Math.min(middles[k], m)
        middles[k + 3] = Math.max(middles[k + 3], m)
      }
    }
    this._box.set(box, id * 6)
    this._from[id] = from
    this._count[id] = to - from
    if (to - from <= LEAF) return id

    // Try cutting each axis at evenly spaced places and keep the cut that leaves the least to search.
    let best = { cost: Infinity }
    for (let axis = 0; axis < 3; axis++) {
      const size = middles[axis + 3] - middles[axis]
      if (size < 1e-9) continue
      const bins = Array.from({ length: BINS }, () => ({ count: 0, box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] }))
      for (let i = from; i < to; i++) {
        const bin = bins[Math.min(BINS - 1, Math.floor(((middle(order[i], axis) - middles[axis]) / size) * BINS))]
        bin.count++
        grow(bin.box, corners, order[i])
      }
      for (let cut = 1; cut < BINS; cut++) {
        const cost = costOf(bins.slice(0, cut)) + costOf(bins.slice(cut))
        if (cost < best.cost) best = { cost, axis, at: middles[axis] + (size * cut) / BINS }
      }
    }
    let split = from
    if (best.cost < Infinity) {
      for (let i = from; i < to; i++) {
        if (middle(order[i], best.axis) < best.at) {
          [order[i], order[split]] = [order[split], order[i]]
          split++
        }
      }
    }
    if (split === from || split === to) split = (from + to) >> 1
    this._count[id] = 0
    this._build(corners, order, from, split)
    this._right[id] = this._build(corners, order, split, to)
    return id
  }

  /** Distance to the first surface from `o` along the unit direction `d`, or `limit` if it is clear. */
  distance(ox, oy, oz, dx, dy, dz, limit) {
    if (this._nodes === 0) return limit
    const box = this._box
    const T = this._triangles
    const pending = this._pending
    const pendingAt = this._pendingAt
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz
    const enter = (id) => {
      const b = id * 6
      const x1 = (box[b] - ox) * ix, x2 = (box[b + 3] - ox) * ix
      const y1 = (box[b + 1] - oy) * iy, y2 = (box[b + 4] - oy) * iy
      const z1 = (box[b + 2] - oz) * iz, z2 = (box[b + 5] - oz) * iz
      const near = Math.max(Math.min(x1, x2), Math.min(y1, y2), Math.min(z1, z2), 0)
      return near <= Math.min(Math.max(x1, x2), Math.max(y1, y2), Math.max(z1, z2)) ? near : Infinity
    }

    let nearest = limit
    let depth = 0
    let id = enter(0) < nearest ? 0 : -1
    while (id >= 0) {
      const count = this._count[id]
      if (count === 0) {
        let [first, second] = [id + 1, this._right[id]]
        let [firstAt, secondAt] = [enter(first), enter(second)]
        if (secondAt < firstAt) { [first, second] = [second, first]; [firstAt, secondAt] = [secondAt, firstAt] }
        if (secondAt < nearest) { pending[depth] = second; pendingAt[depth++] = secondAt }
        if (firstAt < nearest) { id = first; continue }
      } else {
        const end = (this._from[id] + count) * 9
        for (let t = this._from[id] * 9; t < end; t += 9) {
          const ax = T[t + 3], ay = T[t + 4], az = T[t + 5], bx = T[t + 6], by = T[t + 7], bz = T[t + 8]
          const px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx
          const det = ax * px + ay * py + az * pz
          if (det < 1e-14 && det > -1e-14) continue
          const inv = 1 / det
          const sx = ox - T[t], sy = oy - T[t + 1], sz = oz - T[t + 2]
          const u = (sx * px + sy * py + sz * pz) * inv
          if (u < 0 || u > 1) continue
          const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax
          const v = (dx * qx + dy * qy + dz * qz) * inv
          if (v < 0 || u + v > 1) continue
          const hit = (bx * qx + by * qy + bz * qz) * inv
          if (hit > 1e-6 && hit < nearest) nearest = hit
        }
      }
      id = -1
      while (depth > 0) if (pendingAt[--depth] < nearest) { id = pending[depth]; break }
    }
    return nearest
  }
}

function grow(box, corners, t) {
  for (let i = t * 9; i < t * 9 + 9; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (corners[i + k] < box[k]) box[k] = corners[i + k]
      if (corners[i + k] > box[k + 3]) box[k + 3] = corners[i + k]
    }
  }
}

/** How much searching a group of bins costs: its triangles times the surface of the box around them. */
function costOf(bins) {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  let count = 0
  for (const bin of bins) {
    if (bin.count === 0) continue
    count += bin.count
    for (let k = 0; k < 3; k++) {
      box[k] = Math.min(box[k], bin.box[k])
      box[k + 3] = Math.max(box[k + 3], bin.box[k + 3])
    }
  }
  if (count === 0) return Infinity
  const [x, y, z] = [box[3] - box[0], box[4] - box[1], box[5] - box[2]]
  return count * (x * y + y * z + z * x)
}
