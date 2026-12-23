import { isMainThread, parentPort, workerData } from 'node:worker_threads'
import TriangleTree from './triangle-tree.mjs'

// Per vertex: openness, seam clearance, then red, green and blue spill.
export const CHANNELS = 5

/**
 * Measures the light at every `of`-th vertex of each surface, starting with number `share`, and leaves the
 * others at zero, so several workers can split a model and their results simply add up. Each vertex
 * is sampled just inside the triangles that meet there.
 */
export function measure({ occluders, surfaces, lamps, reach, seam, rays }, share = 0, of = 1) {
  const tree = new TriangleTree(occluders)
  const directions = hemisphere(rays)
  return surfaces.map(({ positions, indices, corners, faceNormals }) => {
    const light = new Float64Array((positions.length / 3) * CHANNELS)
    const at = [0, 0, 0]
    for (let v = share; v < positions.length / 3; v += of) {
      const out = v * CHANNELS
      const triangles = [corners[v * 3], corners[v * 3 + 1], corners[v * 3 + 2]].filter((t) => t >= 0)
      let weight = 0
      triangles.forEach((t, turn) => {
        const n = [faceNormals[t * 3], faceNormals[t * 3 + 1], faceNormals[t * 3 + 2]]
        for (let k = 0; k < 3; k++) {
          const centre = (positions[indices[t * 3] * 3 + k] + positions[indices[t * 3 + 1] * 3 + k] + positions[indices[t * 3 + 2] * 3 + k]) / 3
          at[k] = positions[v * 3 + k] + (centre - positions[v * 3 + k]) * 0.12 + n[k] * 0.003
        }
        const [side, up] = basis(n)
        for (let r = turn; r < rays; r += triangles.length) {
          const [height, radius, angle] = directions[r]
          const cx = Math.cos(angle) * radius
          const cy = Math.sin(angle) * radius
          const d = tree.distance(
            at[0], at[1], at[2],
            side[0] * cx + up[0] * cy + n[0] * height,
            side[1] * cx + up[1] * cy + n[1] * height,
            side[2] * cx + up[2] * cy + n[2] * height,
            reach
          )
          light[out] += (d / reach) ** 2
          light[out + 1] += Math.min(1, d / seam)
          weight++
        }
        spillOnto(lamps, tree, at, n, reach).forEach((amount, k) => { light[out + 2 + k] += amount / triangles.length })
      })
      light[out] /= weight
      light[out + 1] /= weight
    }
    return light
  })
}

/** The RGB light that reaches `at`, on a surface facing `n`, from every lamp it can see. */
function spillOnto(lamps, tree, at, n, reach) {
  const received = [0, 0, 0]
  for (const lamp of lamps) {
    const dx = lamp.at[0] - at[0], dy = lamp.at[1] - at[1], dz = lamp.at[2] - at[2]
    const d2 = dx * dx + dy * dy + dz * dz
    if (d2 > reach * reach || d2 < 1e-6) continue
    const d = Math.sqrt(d2)
    const facing = (dx * n[0] + dy * n[1] + dz * n[2]) / d
    const leaving = -(dx * lamp.normal[0] + dy * lamp.normal[1] + dz * lamp.normal[2]) / d
    if (facing <= 0 || leaving <= 0) continue
    if (tree.distance(at[0], at[1], at[2], dx / d, dy / d, dz / d, d) < d - 0.012) continue
    const amount = (facing * leaving * lamp.area) / (Math.PI * Math.max(d2, lamp.area))
    for (let k = 0; k < 3; k++) received[k] += lamp.emits[k] * amount
  }
  return received
}

/**
 * Evenly spread directions over a hemisphere, denser toward its pole, as [height, radius, angle]. Every
 * vertex uses the same ones, so neighbours agree and shading changes smoothly between them.
 */
function hemisphere(count) {
  return Array.from({ length: count }, (_, i) => {
    const u = (i + 0.5) / count
    return [Math.sqrt(1 - u), Math.sqrt(u), i * 2.399963]
  })
}

function basis([x, y, z]) {
  const a = Math.abs(y) < 0.9 ? [0, 1, 0] : [1, 0, 0]
  let side = [a[1] * z - a[2] * y, a[2] * x - a[0] * z, a[0] * y - a[1] * x]
  const length = Math.hypot(...side)
  side = side.map((v) => v / length)
  return [side, [y * side[2] - z * side[1], z * side[0] - x * side[2], x * side[1] - y * side[0]]]
}

// This file is also the worker that shade.mjs starts, once per share of a big model.
if (!isMainThread && workerData?.job) parentPort.postMessage(measure(workerData.job, workerData.share, workerData.of))
