import { readdirSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { readStl } from './stl.mjs'
import cannon from './cannon.mjs'

const MM_PER_UNIT = 50
const FOLDER = new URL('./ship/', import.meta.url)

/**
 * The player's ship, nose along +z. World/ShipModel.js knows where its engines and cannons go, so change
 * both together. The cannon is a piece of its own because it is placed twice and slides when it fires.
 */
export default function ship() {
  return [
    { parts: hull(), detail: { maxEdge: 0.18, reach: 1.8, seam: 0.08, tolerance: 0.004 } },
    { piece: 'cannon', parts: cannon(), detail: { maxEdge: 0.2, reach: 0.5, seam: 0.05, tolerance: 0.002 } },
  ]
}

/**
 * The hull was designed in CAD (3D Builds) and exported as one STL file per material group. There it is
 * in millimetres, with its nose along -y and up along z.
 */
function hull() {
  const scale = 1 / MM_PER_UNIT
  return readdirSync(FOLDER).filter((file) => file.endsWith('.stl.gz')).map((file) => ({
    name: file.replace('.stl.gz', ''),
    geometry: readStl(gunzipSync(readFileSync(new URL(file, FOLDER)))).rotateX(-Math.PI / 2).scale(scale, scale, scale),
  }))
}
