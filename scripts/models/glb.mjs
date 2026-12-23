const SHORT = 5122
const BYTE = 5120
const UNSIGNED_BYTE = 5121
const UNSIGNED_SHORT = 5123
const UNSIGNED_INT = 5125
const VERTICES = 34962
const INDICES = 34963

/**
 * Numbers are rounded to the finest step anyone could notice, because round numbers compress far better.
 * Positions count 32767 to half the size of a part, normals 127 to 1, shading 255 to 1.
 */
const STEP = { position: 8, normal: 3, shading: 8 }
const rounded = (value, step, most) => Math.max(-most, Math.min(most, Math.round((value * most) / step) * step))

/**
 * Writes shaded parts (see shade.mjs) as one compact GLB file, a mesh per part under its own name.
 * Numbers are stored as small integers, which the glTF format scales back when it is loaded. The
 * baked shading travels as the custom attributes `_SHADE` and `_SPILL`, which other viewers ignore.
 */
export function writeGlb(parts) {
  const chunks = []
  let length = 0
  const gltf = {
    asset: { version: '2.0', generator: 'event-horizon models' },
    extensionsUsed: ['KHR_mesh_quantization'],
    extensionsRequired: ['KHR_mesh_quantization'],
    scene: 0,
    scenes: [{ nodes: [] }],
    nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [],
  }
  const store = (array, accessor, view) => {
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength)
    const padding = Buffer.alloc((4 - (bytes.length % 4)) % 4)
    gltf.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, ...view })
    chunks.push(bytes, padding)
    length += bytes.length + padding.length
    return gltf.accessors.push({ bufferView: gltf.bufferViews.length - 1, ...accessor }) - 1
  }

  for (const { name, positions, normals, shade, spill, indices } of parts) {
    const count = positions.length / 3
    const low = [0, 1, 2].map((k) => minimum(positions, k))
    const high = [0, 1, 2].map((k) => maximum(positions, k))
    const centre = low.map((v, k) => (v + high[k]) / 2)
    const half = Math.max(...high.map((v, k) => (v - low[k]) / 2)) || 1

    const position = new Int16Array(count * 4)
    const normal = new Int8Array(count * 4)
    const baked = new Uint8Array(count * 4)
    const lit = new Uint8Array(count * 4)
    for (let v = 0; v < count; v++) {
      for (let k = 0; k < 3; k++) {
        position[v * 4 + k] = rounded((positions[v * 3 + k] - centre[k]) / half, STEP.position, 32767)
        normal[v * 4 + k] = rounded(normals[v * 3 + k], STEP.normal, 127)
        baked[v * 4 + k] = rounded(shade[v * 3 + k], STEP.shading, 255)
        lit[v * 4 + k] = rounded(Math.sqrt(Math.min(1, spill[v * 3 + k])), STEP.shading, 255)
      }
    }
    const small = count <= 65535
    const attributes = {
      POSITION: store(position, {
        componentType: SHORT, normalized: true, count, type: 'VEC3',
        min: [0, 1, 2].map((k) => minimum(position, k, 4)), max: [0, 1, 2].map((k) => maximum(position, k, 4)),
      }, { byteStride: 8, target: VERTICES }),
      NORMAL: store(normal, { componentType: BYTE, normalized: true, count, type: 'VEC3' }, { byteStride: 4, target: VERTICES }),
      _SHADE: store(baked, { componentType: UNSIGNED_BYTE, normalized: true, count, type: 'VEC3' }, { byteStride: 4, target: VERTICES }),
      // Square root, so that faint light keeps its detail in eight bits. The hull shader squares it.
      _SPILL: store(lit, { componentType: UNSIGNED_BYTE, normalized: true, count, type: 'VEC3' }, { byteStride: 4, target: VERTICES }),
    }
    const order = store(small ? Uint16Array.from(indices) : Uint32Array.from(indices), {
      componentType: small ? UNSIGNED_SHORT : UNSIGNED_INT, count: indices.length, type: 'SCALAR',
    }, { target: INDICES })

    gltf.meshes.push({ name, primitives: [{ attributes, indices: order }] })
    gltf.nodes.push({ name, mesh: gltf.meshes.length - 1, translation: centre, scale: [half, half, half] })
    gltf.scenes[0].nodes.push(gltf.nodes.length - 1)
  }
  gltf.buffers.push({ byteLength: length })

  const json = Buffer.from(JSON.stringify(gltf))
  const jsonChunk = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, ' ')])
  const binary = Buffer.concat(chunks)
  const header = (size, type) => {
    const h = Buffer.alloc(8)
    h.writeUInt32LE(size, 0)
    h.write(type, 4, 'latin1')
    return h
  }
  const total = Buffer.alloc(12)
  total.write('glTF', 0, 'latin1')
  total.writeUInt32LE(2, 4)
  total.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binary.length, 8)
  return Buffer.concat([total, header(jsonChunk.length, 'JSON'), jsonChunk, header(binary.length, 'BIN\0'), binary])
}

function minimum(array, offset, stride = 3) {
  let least = Infinity
  for (let i = offset; i < array.length; i += stride) if (array[i] < least) least = array[i]
  return least
}

function maximum(array, offset, stride = 3) {
  let most = -Infinity
  for (let i = offset; i < array.length; i += stride) if (array[i] > most) most = array[i]
  return most
}
