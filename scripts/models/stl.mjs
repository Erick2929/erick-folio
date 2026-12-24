import * as THREE from 'three'

/** Reads a binary STL file. Scale and axes stay as they are in the file. */
export function readStl(file) {
  const count = file.readUInt32LE(80)
  const positions = new Float32Array(count * 9)
  for (let t = 0; t < count; t++) for (let i = 0; i < 9; i++) positions[t * 9 + i] = file.readFloatLE(84 + t * 50 + 12 + i * 4)
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(positions, 3))
}
