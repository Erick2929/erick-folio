/** Cosine of the angle within which two triangles count as the same side of a surface. */
const SAME_SIDE = 0.85

/**
 * Removes triangles a viewer would never miss. Neighbouring vertices merge as long as every original
 * vertex, seen from each side, stays within `tolerance` of the surface, and what the surface shows
 * there (`channels`, such as normals or baked shading) changes by no more than the channel's `slack`.
 *
 * Takes and returns `{ points, triangles, channels }`. A channel is `{ values, size, slack }`: `size`
 * numbers per vertex, and a limit for each of them. Vertices that share a place but not their values
 * make a hard edge, which stays sharp and closed. Open rims are left as they are.
 */
export function simplify({ points, triangles, channels = [] }, tolerance) {
  const place = placesOf(points)
  const corners = Int32Array.from(triangles)
  const around = Array.from({ length: place.length }, () => [])
  corners.forEach((v, i) => around[place[v]].push(Math.floor(i / 3)))
  const locked = openRims(corners, place)
  const views = viewsOf(points, corners, place, around)
  const patch = new Patch(points, channels, views, tolerance)
  // The views that each triangle has come to stand in for, besides those of its own corners.
  const standsFor = Array.from({ length: corners.length / 3 }, () => [])

  // Which vertex each vertex at `from` turns into when it moves to `to`.
  const before = []
  const after = []
  const seen = new Int32Array(place.length)
  let stamp = 0

  /** Lays out the triangles left if everything at `from` moved to `to`. False if that would break the surface. */
  const layOut = (from, to) => {
    before.length = after.length = 0
    patch.clear()
    let vanishing = 0
    stamp += 2
    for (const t of around[from]) {
      let own = -1
      let other = -1
      for (let i = t * 3; i < t * 3 + 3; i++) {
        const p = place[corners[i]]
        seen[p] = stamp
        if (p === from) own = corners[i]
        else if (p === to) other = corners[i]
      }
      if (other < 0) continue
      vanishing++
      const known = before.indexOf(own)
      if (known < 0) { before.push(own); after.push(other) }
      else if (after[known] !== other) return false
    }
    if (vanishing !== 2) return false

    // Only the two triangles that vanish may lie between them, or the surface would fold onto itself.
    let shared = 0
    for (const t of around[to]) for (let i = t * 3; i < t * 3 + 3; i++) {
      const p = place[corners[i]]
      if (seen[p] !== stamp || p === from || p === to) continue
      seen[p] = stamp + 1
      shared++
    }
    if (shared !== 2) return false

    for (const t of around[from]) {
      let [a, b, c] = [corners[t * 3], corners[t * 3 + 1], corners[t * 3 + 2]]
      if (place[a] === to || place[b] === to || place[c] === to) continue
      const normal = normalOf(points, a, b, c)
      if (place[a] === from) a = after[before.indexOf(a)] ?? -1
      else if (place[b] === from) b = after[before.indexOf(b)] ?? -1
      else c = after[before.indexOf(c)] ?? -1
      if (a < 0 || b < 0 || c < 0 || !patch.add(t, a, b, c, normal)) return false
    }
    return true
  }

  /** The worst misfit after moving everything at `from` to `to`, or Infinity if that must not happen. */
  const priceOf = (from, to) => {
    if (!layOut(from, to)) return Infinity
    let worst = 0
    for (const view of views.at[from]) {
      worst = Math.max(worst, patch.misfit(view))
      if (worst > 1) return Infinity
    }
    for (const t of around[from]) for (const view of standsFor[t]) {
      worst = Math.max(worst, patch.misfit(view))
      if (worst > 1) return Infinity
    }
    return worst
  }

  const cheapestMove = (from) => {
    const near = new Set()
    for (const t of around[from]) for (let i = t * 3; i < t * 3 + 3; i++) near.add(place[corners[i]])
    near.delete(from)
    let best = null
    for (const to of near) {
      const price = priceOf(from, to) + Math.hypot(points[from * 3] - points[to * 3], points[from * 3 + 1] - points[to * 3 + 1], points[from * 3 + 2] - points[to * 3 + 2]) * 0.01
      if (price < (best?.price ?? Infinity)) best = { price, from, to }
    }
    return best
  }

  /** Carries out the move that was priced last. */
  const merge = (from, to) => {
    const homeless = [...views.at[from]]
    const vanished = new Set(around[from])
    for (const t of around[from]) {
      homeless.push(...standsFor[t])
      standsFor[t] = []
    }
    patch.triangles.forEach(({ t, a, b, c }) => {
      corners.set([a, b, c], t * 3)
      vanished.delete(t)
    })
    for (const view of homeless) standsFor[patch.bestFor(view)].push(view)
    for (const t of vanished) for (let i = t * 3; i < t * 3 + 3; i++) {
      const p = place[corners[i]]
      around[p] = around[p].filter((s) => s !== t)
      corners[i] = -1
    }
    around[to] = [...new Set([...around[to], ...patch.triangles.map(({ t }) => t)])]
    around[from] = []
  }

  const moves = new Array(place.length).fill(null)
  let changed = [...around.keys()].filter((p) => around[p].length > 0 && !locked[p])
  while (changed.length > 0) {
    for (const from of changed) moves[from] = cheapestMove(from)

    // Whatever touches a merge waits for the next round, since its price was set by what was there before.
    const settled = new Set()
    for (const { from, to } of moves.filter(Boolean).sort((m, o) => m.price - o.price)) {
      if (settled.has(from) || settled.has(to)) continue
      moves[from] = null
      if (priceOf(from, to) > 1) continue
      for (const t of around[from]) for (let i = t * 3; i < t * 3 + 3; i++) settled.add(place[corners[i]])
      merge(from, to)
    }
    changed = [...settled].filter((p) => around[p].length > 0 && !locked[p])
  }
  return onlyUsed(points, corners.filter((v) => v >= 0), channels)
}

/** The triangles around a merged vertex, and how well they show what was there before. */
class Patch {
  constructor(points, channels, views, tolerance) {
    this._points = points
    this._views = views
    this._tolerance = tolerance
    this._width = channels.reduce((sum, c) => sum + c.size, 0)
    // All channels side by side, scaled so that a difference of 1 is the most that may go unnoticed.
    this._shown = new Float64Array((points.length / 3) * this._width)
    let offset = 0
    for (const { values, size, slack } of channels) {
      for (let v = 0; v < points.length / 3; v++) for (let k = 0; k < size; k++) this._shown[v * this._width + offset + k] = values[v * size + k] / slack[k]
      offset += size
    }
    this.triangles = []
  }

  clear() { this.triangles.length = 0 }

  /** Adds a triangle that used to have the given normal. False if it no longer faces that way. */
  add(t, a, b, c, normal) {
    const p = this._points
    const n = normalOf(p, a, b, c)
    if (n[0] * normal[0] + n[1] * normal[1] + n[2] * normal[2] < SAME_SIDE) return false
    const [ax, ay, az] = [p[a * 3], p[a * 3 + 1], p[a * 3 + 2]]
    const [ux, uy, uz] = [p[b * 3] - ax, p[b * 3 + 1] - ay, p[b * 3 + 2] - az]
    const [vx, vy, vz] = [p[c * 3] - ax, p[c * 3 + 1] - ay, p[c * 3 + 2] - az]
    const uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz
    this.triangles.push({ t, a, b, c, n, ax, ay, az, ux, uy, uz, vx, vy, vz, uu, uv, vv, det: uu * vv - uv * uv })
    return true
  }

  /** How far a view is from what the best placed triangle shows, where 1 is just acceptable. */
  misfit(view) {
    let least = Infinity
    for (const triangle of this.triangles) {
      least = Math.min(least, this._misfitOn(triangle, view))
      if (least < 0.001) break
    }
    return least
  }

  bestFor(view) {
    let best = this.triangles[0]
    let least = Infinity
    for (const triangle of this.triangles) {
      const off = this._misfitOn(triangle, view)
      if (off < least) { least = off; best = triangle }
    }
    return best.t
  }

  _misfitOn(f, view) {
    const { vertex, normals } = this._views
    if (f.n[0] * normals[view * 3] + f.n[1] * normals[view * 3 + 1] + f.n[2] * normals[view * 3 + 2] < SAME_SIDE) return Infinity
    const s = vertex[view]
    const p = this._points
    const px = p[s * 3] - f.ax, py = p[s * 3 + 1] - f.ay, pz = p[s * 3 + 2] - f.az
    const pu = px * f.ux + py * f.uy + pz * f.uz, pv = px * f.vx + py * f.vy + pz * f.vz
    let atB = Math.max(0, (f.vv * pu - f.uv * pv) / f.det)
    let atC = Math.max(0, (f.uu * pv - f.uv * pu) / f.det)
    const total = atB + atC
    if (total > 1) { atB /= total; atC /= total }
    const atA = 1 - atB - atC
    const dx = px - f.ux * atB - f.vx * atC, dy = py - f.uy * atB - f.vy * atC, dz = pz - f.uz * atB - f.vz * atC
    let worst = Math.sqrt(dx * dx + dy * dy + dz * dz) / this._tolerance
    const w = this._width
    const shown = this._shown
    for (let k = 0; k < w && worst <= 1; k++) {
      const off = Math.abs(shown[f.a * w + k] * atA + shown[f.b * w + k] * atB + shown[f.c * w + k] * atC - shown[s * w + k])
      if (off > worst) worst = off
    }
    return worst
  }
}

/**
 * Every way an original vertex is seen: once for each side of the surface that meets there. `at` lists
 * the views of each place, `vertex` and `normals` hold what each view looks at and from where.
 */
function viewsOf(points, corners, place, around) {
  const views = { vertex: [], normals: [], at: Array.from({ length: place.length }, () => []) }
  around.forEach((triangles, p) => {
    for (const t of triangles) {
      const own = [0, 1, 2].map((k) => corners[t * 3 + k]).find((v) => place[v] === p)
      const n = normalOf(points, corners[t * 3], corners[t * 3 + 1], corners[t * 3 + 2])
      const known = views.at[p].some((i) => views.vertex[i] === own
        && n[0] * views.normals[i * 3] + n[1] * views.normals[i * 3 + 1] + n[2] * views.normals[i * 3 + 2] > 0.95)
      if (known) continue
      views.at[p].push(views.vertex.length)
      views.vertex.push(own)
      views.normals.push(...n)
    }
  })
  return { ...views, normals: Float64Array.from(views.normals) }
}

/** For each vertex, the first vertex that sits at the same spot. */
function placesOf(points) {
  const first = new Map()
  return Int32Array.from({ length: points.length / 3 }, (_, v) => {
    const key = `${points[v * 3]},${points[v * 3 + 1]},${points[v * 3 + 2]}`
    if (!first.has(key)) first.set(key, v)
    return first.get(key)
  })
}

/** Marks the places on edges that do not join exactly two triangles. */
function openRims(corners, place) {
  const sides = new Map()
  for (let i = 0; i < corners.length; i++) {
    const a = place[corners[i]]
    const b = place[corners[i - (i % 3) + ((i + 1) % 3)]]
    const key = a < b ? a * 67108864 + b : b * 67108864 + a
    sides.set(key, (sides.get(key) ?? 0) + 1)
  }
  const open = new Uint8Array(place.length)
  for (const [key, count] of sides) if (count !== 2) open[Math.floor(key / 67108864)] = open[key % 67108864] = 1
  return open
}

/** The direction a triangle faces, or zero if it has no area. */
function normalOf(p, a, b, c) {
  const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2]
  const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2]
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
  const length = Math.sqrt(x * x + y * y + z * z)
  return length > 1e-12 ? [x / length, y / length, z / length] : [0, 0, 0]
}

/** Drops the vertices that no triangle uses any more. */
function onlyUsed(points, corners, channels) {
  const number = new Map()
  const triangles = Array.from(corners, (v) => {
    if (!number.has(v)) number.set(v, number.size)
    return number.get(v)
  })
  const kept = [...number.keys()]
  const pick = (values, size) => kept.flatMap((v) => Array.from({ length: size }, (_, k) => values[v * size + k]))
  return { points: pick(points, 3), triangles, channels: channels.map((c) => ({ ...c, values: pick(c.values, c.size) })) }
}
