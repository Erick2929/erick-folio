/**
 * Rebuilds the 3D models the game loads: `node scripts/models/build.mjs [name ...]`, or all of them
 * without a name. The module of the same name says what a model is made of; this shades it and writes
 * static/models/<name>.glb.gz. Edit those modules, never the packed files.
 *
 * A model is a list of pieces `{ piece, parts, detail }`: a piece moves by itself in the game, `parts` are
 * its shapes by material group, and `detail` says how finely to shade it (see shade.mjs).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { shadeParts } from './shade.mjs'
import { writeGlb } from './glb.mjs'
import ship from './ship.mjs'
import station from './station.mjs'
import satellite from './satellite.mjs'
import trophy from './trophy.mjs'
import beacon from './beacon.mjs'
import gate from './gate.mjs'
import fuelcell from './fuelcell.mjs'
import targets from './targets.mjs'

const MODELS = { ship, station, satellite, trophy, beacon, gate, fuelcell, targets }

/** How much light the glowing groups throw on what is around them. */
const EMITS = {
  glow_cyan: [0.35, 1.7, 2.2], glow_amber: [2.2, 1.0, 0.25], glow_red: [2.2, 0.35, 0.3],
  glow_coil: [0.3, 1.6, 2.1], glow_muzzle: [0.3, 1.2, 1.6],
  glow_window: [1.5, 1.05, 0.6], glow_signal: [0.7, 0.8, 0.9], glow_board: [0.4, 0.4, 0.4],
}

const out = new URL('../../static/models/', import.meta.url)
mkdirSync(out, { recursive: true })
for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(MODELS)) {
  const started = Date.now()
  const shaded = []
  for (const { piece, parts, detail } of MODELS[name]()) {
    for (const part of await shadeParts(parts.map((p) => ({ emits: EMITS[p.name], ...p })), detail)) {
      shaded.push({ ...part, name: piece ? `${piece}/${part.name}` : part.name })
    }
  }
  const file = gzipSync(writeGlb(shaded), { level: 9 })
  writeFileSync(new URL(`${name}.glb.gz`, out), file)
  const triangles = shaded.reduce((sum, p) => sum + p.indices.length / 3, 0)
  console.log(`${name}: ${triangles} triangles, ${(file.length / 1024).toFixed(0)} KB, ${((Date.now() - started) / 1000).toFixed(1)} s`)
}
