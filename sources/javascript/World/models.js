import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { gunzipSync } from 'three/examples/jsm/libs/fflate.module.js'
import { WORLD_LAYER } from '../Renderer.js'

const GZIP = 0x1f
const loader = new GLTFLoader()
const files = new Map()

/**
 * A model from static/models (see scripts/models), dressed in a HullFinish. `path` is the model's name,
 * or `name/piece` for one of its moving pieces. The group comes back at once and fills in when the file
 * arrives, so it can be placed and animated straight away. If the file never comes, the group stays
 * empty and the game goes on.
 */
export function createModel(path, finish, { layer = WORLD_LAYER } = {}) {
  const [name, piece = ''] = path.split('/')
  const group = new THREE.Group()
  shapesOf(name).then((shapes) => {
    for (const shape of shapes.filter((s) => s.piece === piece)) {
      const mesh = new THREE.Mesh(shape.geometry, finish.material(shape.part))
      mesh.name = shape.part
      mesh.layers.set(layer)
      mesh.castShadow = true
      mesh.receiveShadow = true
      group.add(mesh)
    }
  })
  return group
}

/** Settles once every model asked for so far has filled its groups. */
export function modelsReady() { return Promise.all(files.values()) }

/** The shapes of a model as `{ piece, part, geometry }`, loaded once and shared by every copy. */
function shapesOf(name) {
  if (!files.has(name)) {
    files.set(name, read(`./models/${name}.glb.gz`).catch((error) => {
      console.error(`Model "${name}" did not load`, error)
      return []
    }))
  }
  return files.get(name)
}

async function read(url) {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer())
  // Some servers unpack .gz files on their own.
  const file = bytes[0] === GZIP ? gunzipSync(bytes) : bytes
  const { scene } = await loader.parseAsync(file.buffer, '')
  scene.updateMatrixWorld(true)
  return scene.children.map((mesh) => {
    const [part, piece = ''] = mesh.userData.name.split('/').reverse()
    return { piece, part, geometry: inModelUnits(mesh) }
  })
}

/** The file stores positions as scaled integers. The hull shader draws its plates in real units. */
function inModelUnits(mesh) {
  const packed = mesh.geometry.attributes.position
  const position = new THREE.BufferAttribute(new Float32Array(packed.count * 3), 3)
  const p = new THREE.Vector3()
  for (let i = 0; i < packed.count; i++) {
    p.fromBufferAttribute(packed, i).applyMatrix4(mesh.matrixWorld)
    position.setXYZ(i, p.x, p.y, p.z)
  }
  mesh.geometry.setAttribute('position', position)
  mesh.geometry.computeBoundingSphere()
  mesh.geometry.computeBoundingBox()
  return mesh.geometry
}
