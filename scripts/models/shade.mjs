import { Worker } from 'node:worker_threads'
import { availableParallelism } from 'node:os'
import { weld, refine, toRenderVertices, faceNormal } from './mesh.mjs'
import { simplify } from './simplify.mjs'
import { measure, CHANNELS } from './measure.mjs'

// How much each baked number may drift, per component, to save a triangle.
const SLACK = { normal: [0.07, 0.07, 0.07], shade: [0.06, 0.25, 0.14], spill: [0.05, 0.05, 0.05] }

/**
 * Bakes shading into a model so it reads as solid under any light, at no cost while the game runs.
 * Shading is measured finely everywhere, and only the triangles that carry some of it are kept.
 *
 * Takes parts `{ name, geometry, occludes = true, emits = null }` that all sit in the same space, and
 * resolves to `{ name, positions, normals, shade, spill, indices }` for each, with per vertex:
 * - `shade`: how open its surroundings are (0 in a deep recess), how much an outer edge is exposed to
 *   scrapes (1 = worn), and how clear it is of anything very close (0 in a tight seam). Each is 0..1.
 * - `spill`: the RGB light it receives from parts that glow. `emits` is such a part's RGB brightness.
 *
 * `maxEdge` is the finest shading detail, `reach` how far away a surface still casts shade or light,
 * `seam` how close it must be to count as a seam, and `tolerance` how far surfaces may move to save
 * triangles. All are in model units.
 */
export async function shadeParts(parts, { maxEdge = 0.14, reach = 1.8, seam = 0.12, rays = 96, tolerance = 0 } = {}) {
  const meshes = parts.map(({ geometry }) => {
    const mesh = weld(geometry)
    return tolerance > 0 ? simplify(mesh, tolerance) : mesh
  })
  // A glowing part is evenly bright, so it needs no fine divisions.
  const surfaces = meshes.map((mesh, i) => toRenderVertices(parts[i].emits ? mesh : refine(mesh, maxEdge)))
  const light = await measured({
    occluders: meshes.filter((_, i) => parts[i].occludes ?? true),
    surfaces: surfaces.map(({ positions, indices, corners, faceNormals }) => ({ positions, indices, corners, faceNormals })),
    lamps: parts.flatMap(({ emits }, i) => (emits ? lampsOf(meshes[i], emits) : [])),
    reach, seam, rays,
  })
  return surfaces.map((surface, i) => {
    const soft = soften(light[i], surface)
    const reachable = clearestFrom(light[i], surface)
    const shade = surface.worn.flatMap((worn, v) => [soft[v * CHANNELS], worn * reachable[v], soft[v * CHANNELS + 1]])
    const spill = surface.worn.flatMap((_, v) => [soft[v * CHANNELS + 2], soft[v * CHANNELS + 3], soft[v * CHANNELS + 4]])
    const baked = { name: parts[i].name, positions: surface.positions, normals: surface.normals, shade, spill, indices: surface.indices }
    return tolerance > 0 ? slimmed(baked, tolerance) : baked
  })
}

function slimmed({ name, positions, normals, shade, spill, indices }, tolerance) {
  const channel = (values, slack) => ({ values, size: 3, slack })
  const slim = simplify({
    points: positions, triangles: indices, channels: [channel(normals, SLACK.normal), channel(shade, SLACK.shade), channel(spill, SLACK.spill)],
  }, tolerance)
  const [n, s, l] = slim.channels.map(({ values }) => values)
  return { name, positions: slim.points, normals: n, shade: s, spill: l, indices: slim.triangles }
}

/** Measures a small model here, and splits a big one over half of the computer's cores. */
async function measured(job) {
  const vertices = job.surfaces.reduce((sum, s) => sum + s.positions.length / 3, 0)
  if (vertices < 6000) return measure(job)
  const of = Math.max(1, Math.floor(availableParallelism() / 2))
  const shares = await Promise.all(Array.from({ length: of }, (_, share) => new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./measure.mjs', import.meta.url), { workerData: { job, share, of } })
    worker.once('message', resolve)
    worker.once('error', reject)
  })))
  return shares.reduce((total, share) => total.map((light, i) => light.map((v, k) => v + share[i][k])))
}

/** Stands in for a glowing part with small lamps, one per patch of about `spacing` across. */
function lampsOf(mesh, emits, spacing = 0.12) {
  const { points, triangles } = refine(mesh, spacing)
  const patches = new Map()
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [triangles[t], triangles[t + 1], triangles[t + 2]]
    const { normal, area } = faceNormal(points, a, b, c)
    const at = [0, 1, 2].map((k) => (points[a * 3 + k] + points[b * 3 + k] + points[c * 3 + k]) / 3)
    const key = [...at.map((v) => Math.round(v / spacing)), ...normal.map((v) => Math.round(v * 1.5))].join(',')
    const patch = patches.get(key) ?? { at: [0, 0, 0], normal: [0, 0, 0], area: 0 }
    for (let k = 0; k < 3; k++) {
      patch.at[k] += at[k] * area
      patch.normal[k] += normal[k] * area
    }
    patch.area += area
    patches.set(key, patch)
  }
  return [...patches.values()].map(({ at, normal, area }) => {
    const length = Math.hypot(...normal) || 1
    return { at: at.map((v, k) => v / area + (normal[k] / length) * 0.004), normal: normal.map((v) => v / length), area, emits }
  })
}

/** For each vertex, 0 if any side of its edge faces something very close, up to 1 if every side is clear. */
function clearestFrom(light, { points }) {
  const least = new Map()
  points.forEach((p, v) => least.set(p, Math.min(least.get(p) ?? 1, light[v * CHANNELS + 1])))
  return points.map((p) => Math.min(1, Math.max(0, (least.get(p) - 0.75) / 0.2)))
}

/** Averages each vertex with its neighbours once, which hides the grain of the samples. */
function soften(light, { indices }) {
  const sum = Float64Array.from(light, (v) => v * 2)
  const count = new Float64Array(light.length / CHANNELS).fill(2)
  for (let i = 0; i < indices.length; i++) {
    const v = indices[i]
    const next = indices[i - (i % 3) + ((i + 1) % 3)]
    for (let c = 0; c < CHANNELS; c++) {
      sum[v * CHANNELS + c] += light[next * CHANNELS + c]
      sum[next * CHANNELS + c] += light[v * CHANNELS + c]
    }
    count[v]++
    count[next]++
  }
  return sum.map((v, i) => v / count[Math.floor(i / CHANNELS)])
}
