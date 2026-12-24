import Model, { arc, bar, block, box, lattice, pane, sleeve, strut, toward, turned } from './kit.mjs'

const PITCH = 30
const MODULES_PER_SECTOR = 4
const SPOKES_PER_SECTOR = 2
const SECTOR = PITCH * MODULES_PER_SECTOR

/**
 * TEC STATION, 32 units across: a habitat ring that turns around a fixed hub. Above the hub stands a
 * mast with the docking ring (y = 15), below it hang the tanks, radiators and solar wings. World/Station.js
 * turns the ring and lights the docking ring.
 *
 * The `ring` piece is a third of the ring, from the middle of one joint to the middle of another, where
 * the cut between two sectors cannot be seen.
 */
export default function station() {
  const detail = { maxEdge: 1.6, reach: 3.2, seam: 0.14, rays: 80, tolerance: 0.025 }
  return [{ parts: hub(), detail }, { piece: 'ring', parts: sector(), detail }]
}

function sector() {
  const model = new Model()
  const ends = [-PITCH / 2, SECTOR - PITCH / 2]

  // A dark core runs all the way around. Plating covers it above and below, leaving a band for windows.
  model.add('girder', arc([[12.78, -0.95], [13.05, -1.3], [14.95, -1.3], [15.3, -0.8], [15.3, 0.8], [14.95, 1.3], [13.05, 1.3], [12.78, 0.95]], ...ends, 16, { whole: true }))
  for (let m = 0; m < MODULES_PER_SECTOR; m++) habitat(model, m * PITCH, m)
  for (let j = 0; j <= MODULES_PER_SECTOR; j++) joint(model, ends[0] + j * PITCH, ends)
  for (let i = 0; i < SPOKES_PER_SECTOR; i++) spoke(model, i * 60 + PITCH / 2)

  // The bearing that turns around the hub.
  const collar = (group, inner, outer, low, high) => model.add(group, arc([[inner, low], [outer, low], [outer, high], [inner, high]], ...ends, 16, { whole: true }))
  collar('girder', 4.55, 5.3, -0.75, 0.75)
  collar('metal', 5.2, 5.5, -0.18, 0.18)
  collar('plating', 4.75, 5.42, 0.4, 0.84)
  collar('plating', 4.75, 5.42, -0.84, -0.4)
  return model.parts()
}

/** One module of the ring, `middle` degrees around. Roofs take turns: plain, a hatch, a greenhouse, radiators. */
function habitat(model, middle, kind) {
  const span = (outline, from, to, steps) => arc(outline, middle + from, middle + to, steps)
  const shell = [[12.8, 0.56], [12.52, 0.56], [12.5, 1.0], [12.95, 1.5], [15.05, 1.5], [15.6, 0.92], [15.56, 0.56], [15.28, 0.56]]
  const raised = [[13.15, 1.48], [13.2, 1.58], [14.8, 1.58], [14.85, 1.48]]
  for (const side of [1, -1]) {
    const over = (outline) => outline.map(([r, y]) => [r, y * side])
    model.add('plating', span(over(shell), -13.7, 13.7, 5))
    model.add('paint', span(over([[15.19, 1.34], [15.22, 1.38], [15.38, 1.21], [15.35, 1.17]]), -13.6, 13.6, 5))
    if (kind === 0) {
      model.add('plating', span(over(raised), -11, -1.2, 2)).add('plating', span(over(raised), 1.2, 11, 2))
    } else if (kind === 1) {
      model.add('paint', span(over(raised), -11, -5.5, 1)).add('plating', span(over(raised), -4, 11, 3))
      model.add('metal', turned([[0.42, 1.5], [0.42, 1.66], [0.36, 1.7], [0, 1.7]].map(([x, y]) => [x, y * side]), 12), { at: at(middle + 3.5, 14, 0) })
    } else if (kind === 2) {
      const rib = [[13.05, 1.46], [13.2, 1.72], [14.8, 1.72], [14.95, 1.46]]
      model.add('glow_window', span(over([[13.2, 1.46], [13.3, 1.62], [14.7, 1.62], [14.8, 1.46]]), -10.5, 10.5, 4))
      for (let i = 0; i <= 6; i++) model.add('girder', span(over(rib), -10.9 + i * 3.6, -10.5 + i * 3.6, 1))
      model.add('girder', span(over([[13.93, 1.6], [13.96, 1.74], [14.04, 1.74], [14.07, 1.6]]), -10.9, 11.1, 4))
    } else {
      const fin = [[13.2, 1.48], [13.22, 1.72], [14.78, 1.72], [14.8, 1.48]]
      for (let i = 0; i < 7; i++) model.add(i % 2 ? 'metal' : 'girder', span(over(fin), -9.4 + i * 2.8, -8.3 + i * 2.8, 1))
    }
  }
  for (let i = 0; i < 13; i++) for (const row of [-1, 1]) {
    if (lit(kind * 31 + i * 7 + row)) window_(model, middle - 11.4 + i * 1.9, 15.31, row * 0.24, 0.32, 0.22, 90)
  }
  for (let i = 0; i < 5; i++) if (i !== (kind * 2 + 1) % 5) window_(model, middle - 9 + i * 4.5, 12.76, 0, 0.74, 0.46, 270)
}

/** The joint between two modules: a collar with clamps and a marker light. At a sector's end it is cut in half. */
function joint(model, angle, [first, last]) {
  model.add('girder', arc([[12.34, -1.05], [12.85, -1.66], [15.15, -1.66], [15.78, -1.0], [15.78, 1.0], [15.15, 1.66], [12.85, 1.66], [12.34, 1.05]], Math.max(first, angle - 0.85), Math.min(last, angle + 0.85), 1, { whole: true }))
  if (angle === first) return
  for (const y of [-1.7, 1.7]) model.add('metal', toward(angle, box(1.5, 0.14, 0.24).translate(14, y, 0)))
  model.add('metal', toward(angle, box(0.16, 1.3, 0.26).translate(15.82, 0, 0)))
  model.add('glow_cyan', toward(angle, box(0.1, 0.22, 0.2).translate(15.93, 0, 0)))
}

/** A lift shaft from the bearing to the ring, braced on both sides, with a light running along it. */
function spoke(model, angle) {
  const along = (geometry) => toward(angle, geometry)
  const lying = (geometry, x) => along(geometry.rotateZ(Math.PI / 2).translate(x, 0, 0))
  const cuff = (radius, length, x) => lying(turned([[0.4, -length / 2], [radius, -length / 2], [radius, length / 2], [0.4, length / 2]], 10), x)
  model.add('girder', lying(sleeve(0.42, 7.6, 8), 8.8)).add('plating', cuff(0.5, 2.7, 7.0)).add('plating', cuff(0.5, 2.7, 10.0))
  model.add('girder', cuff(0.66, 0.22, 8.5)).add('girder', cuff(0.62, 0.3, 5.5)).add('girder', cuff(0.62, 0.24, 11.5))
  model.add('girder', along(turned([[0.4, 0], [0.62, 0], [1.1, 0.75], [1.1, 0.95]], 12).rotateZ(-Math.PI / 2).translate(11.6, 0, 0)))
  for (const y of [-0.5, 0.5]) model.add('glow_cyan', along(box(5.4, 0.05, 0.09).translate(8.5, y, 0)))

  const chord = (x, side) => [x, 0, side * (1.05 - (x - 5.3) * 0.05)]
  for (const side of [-1, 1]) {
    model.add('metal', along(strut(chord(5.2, side), chord(12.5, side), 0.07, 4)))
    for (let i = 0; i < 6; i++) {
      const x = 5.4 + i * 1.15
      const [near, far] = [(at) => [at, 0, side * 0.4], (at) => chord(at, side)]
      model.add('metal', along(strut((i % 2 ? far : near)(x), (i % 2 ? near : far)(x + 1.15), 0.045, 3)))
    }
  }
}

function hub() {
  const model = new Model()
  const panels = (group, outline, count, gap, steps, offset = 0) => {
    for (let i = 0; i < count; i++) model.add(group, arc(outline, offset + (i * 360) / count + gap, offset + ((i + 1) * 360) / count - gap, steps))
  }
  drum(model)

  // Upper deck, control room and its instruments.
  panels('plating', [[4.1, 3.3], [4.1, 3.44], [3.3, 4.2], [2.9, 4.2]], 6, 0.9, 5)
  model.add('girder', turned([[4.0, 3.32], [3.0, 3.32], [3.0, 4.2], [2.3, 4.2], [2.3, 5.1]], 32))
  for (let i = 0; i < 16; i++) if (i % 5 !== 3) window_(model, i * 22.5, 2.33, 4.72, 0.72, 0.42, 90)
  model.add('plating', turned([[2.2, 5.05], [2.42, 5.05], [2.56, 5.18], [2.5, 5.32], [1.2, 5.95], [0, 5.95]], 32))
  model.add('paint', turned([[1.18, 5.9], [1.18, 5.98], [1.42, 5.98], [1.45, 5.8]], 24))
  dish(model, [2.95, 4.25, 1.0], 0.95, [38, 0, -42])
  dish(model, [-2.6, 4.2, -1.7], 0.6, [-30, 0, 40])
  telescope(model, { turn: [-38, 30, 0], at: [0.7, 4.75, -3.05] })
  model.add('metal', box(0.42, 0.36, 0.8), { at: [-2.4, 4.2, 1.9], turn: [0, 40, 0] })
  for (const [x, z, h] of [[-3.1, 0.4, 1.7], [-3.0, 0.75, 1.1], [2.0, -2.5, 1.4]]) model.add('metal', strut([x, 4, z], [x, 4 + h, z], 0.03, 3))

  // Mast and docking ring.
  for (const member of lattice(5.9, 14.2, 0.95, 7, 0.045)) model.add('metal', member)
  model.add('girder', sleeve(0.17, 8.4, 6), { at: [0, 10, 0] })
  for (const y of [8.27, 11.83]) model.add('girder', box(1.12, 0.14, 1.12), { at: [0, y, 0] })
  model.add('plating', turned([[0, 13.9], [0.75, 13.9], [0.95, 14.1], [0.95, 14.55], [0.8, 14.7], [0, 14.7]], 20))
  model.add('gold', turned([[0.5, 14.68], [0.5, 14.84], [0.74, 14.84], [0.78, 14.68]], 20)).add('glow_signal', bar(0.44, 0.08, 0.02, 16), { at: [0, 14.74, 0] })
  dockingRing(model, panels)

  underside(model, panels)
  return model.parts()
}

/** The middle of the hub: plating above and below the bearing, with four service bays left open. */
function drum(model) {
  model.add('girder', sleeve(3.95, 6.7, 32))
  // A flange fills the gap to the bearing, which would otherwise show the light ring on the far side.
  model.add('girder', turned([[3.9, -0.3], [4.48, -0.3], [4.48, 0.3], [3.9, 0.3]], 32))
  for (const side of [1, -1]) {
    const over = (outline) => outline.map(([r, y]) => [r, y * side])
    model.add('glow_cyan', turned(over([[3.94, 0.86], [4.12, 0.86], [4.12, 0.94]]), 32))
    for (let i = 0; i < 8; i++) {
      const [from, to] = [i * 45 + 1.2, (i + 1) * 45 - 1.2]
      if (i % 4 !== (side > 0 ? 1 : 3)) {
        model.add('plating', arc(over([[3.9, 1.0], [4.15, 1.0], [4.24, 1.1], [4.24, 3.0], [4.1, 3.25], [3.9, 3.25]]), from, to, 5))
        continue
      }
      for (let k = 0; k < 4; k++) model.add(k % 2 ? 'metal' : 'gold', toward(i * 45 + 9.5 + k * 8.6, sleeve(0.2, 2.0, 8).translate(4.05, side * 2.1, 0)))
      model.add('paint', arc(over([[3.95, 0.98], [4.26, 0.98], [4.26, 1.12], [3.95, 1.12]]), from, to, 5)).add('plating', arc(over([[3.9, 3.08], [4.24, 3.08], [4.12, 3.25], [3.9, 3.25]]), from, to, 5))
    }
  }
  for (const angle of [-22.5, 157.5]) {
    letters(model, 'TEC', angle, 4.24, 2.12, 1.05)
    model.add('paint', arc([[4.2, 1.34], [4.265, 1.34], [4.265, 1.44], [4.2, 1.44]], angle - 17, angle + 17, 4))
  }
}

function dockingRing(model, panels) {
  model.add('girder', turned([[4.72, 14.7], [5.3, 14.7], [5.44, 14.84], [5.44, 15.16], [5.3, 15.3], [4.72, 15.3], [4.72, 14.7]], 48))
  model.add('glow_signal', turned([[4.76, 14.68], [4.64, 14.72], [4.64, 15.28], [4.76, 15.32]], 48))
  panels('plating', [[5.1, 14.56], [5.5, 14.62], [5.66, 14.8], [5.66, 15.2], [5.5, 15.38], [5.1, 15.44], [5.1, 15.28], [5.1, 14.72]], 8, 7, 4)
  for (let i = 0; i < 8; i++) {
    model.add('glow_signal', toward(i * 45, box(0.16, 0.3, 0.42).translate(5.5, 15, 0)))
    if (i % 2) continue
    const arm = (from, to, radius) => toward(i * 45, strut(from, to, radius, 4))
    model.add('metal', arm([0.85, 14.3, 0], [4.75, 14.85, 0], 0.09)).add('metal', arm([0.45, 12.4, 0], [4.8, 14.75, 0], 0.07))
    model.add('paint', toward(i * 45, block(0.5, 0.24, 0.6, 0.05).translate(4.98, 15.42, 0)))
  }
}

/** Everything that hangs below the hub: tanks, radiators, and solar wings that face the disk. */
function underside(model, panels) {
  panels('plating', [[4.1, -3.3], [4.1, -3.44], [2.9, -4.5], [2.7, -4.5]], 6, 0.9, 5, 30)
  model.add('girder', turned([[4.0, -3.32], [2.8, -3.32], [2.8, -4.5], [1.5, -4.5], [1.5, -7.5]], 24))
  const tank = [[0, -1.2], [0.38, -1.1], [0.6, -0.7], [0.6, 0.7], [0.38, 1.1], [0, 1.2]]
  for (let i = 0; i < 6; i++) {
    model.add(i % 3 === 0 ? 'gold' : 'plating', toward(i * 60, turned(tank, 12).translate(1.95, -5.9, 0)))
    model.add('metal', toward(i * 60 + 30, strut([1.55, -4.4, 0], [1.75, -7.4, 0], 0.06, 4)))
  }
  for (const y of [-5.3, -6.5]) model.add('metal', turned([[1.3, y - 0.1], [2.15, y - 0.1], [2.15, y + 0.1], [1.3, y + 0.1]], 24))
  model.add('plating', turned([[1.4, -7.4], [1.9, -7.4], [2.0, -7.52], [2.0, -7.7], [1.2, -8.1], [0, -8.1]], 24))
  for (const member of lattice(-13.2, -8.05, 0.95, 4, 0.045)) model.add('metal', member)

  for (const side of [-1, 1]) {
    const radiator = (group, geometry) => model.add(group, geometry.rotateX(-0.12 * side).translate(0, -9.2, side * 3.4))
    model.add('metal', strut([0, -8.7, 0], [0, -9.1, side * 5.6], 0.08, 4))
    radiator('plating', block(2.6, 0.09, 4.6, 0.03))
    for (let i = 0; i < 4; i++) radiator('girder', box(2.5, 0.13, 0.07).translate(0, 0, -1.7 + i * 1.14))
    for (const x of [-0.8, 0, 0.8]) radiator('glow_amber', box(0.05, 0.125, 4.1).translate(x, 0, 0))
    wing(model, side)
  }

  model.add('metal', strut([0, -13.2, 0], [0, -15.6, 0], 0.04, 3)).add('glow_red', bar(0.1, 0.2, 0.03, 8), { at: [0, -15.7, 0] })
}

/** A solar wing along x. Its cells look at the disk, which lies ahead (-z) and below. */
function wing(model, side) {
  const tilt = (group, geometry) => model.add(group, geometry.rotateX((-20 * Math.PI) / 180).translate(0, -11.6, 0))
  tilt('metal', turned([[0, -0.75], [0.34, -0.75], [0.34, 0.75], [0, 0.75]], 12).rotateZ(Math.PI / 2).translate(side * 0.9, 0, 0))
  tilt('metal', strut([side * 1.4, 0, 0.12], [side * 13.2, 0, 0.12], 0.09, 4))
  for (let p = 0; p < 3; p++) {
    const x = side * (3.5 + p * 3.95)
    tilt('girder', box(3.7, 4.7, 0.1).translate(x, 0, 0))
    for (let c = 0; c < 4; c++) for (let r = 0; r < 5; r++) tilt('cells', pane(0.82, 0.84).rotateY(Math.PI).translate(x - 1.32 + c * 0.88, -1.8 + r * 0.9, -0.056))
    for (const y of [-1.5, 1.5]) tilt('metal', box(3.6, 0.09, 0.1).translate(x, y, 0.08))
    tilt('gold', box(0.16, 0.5, 0.26).translate(x - side * 1.97, 0, 0.02))
  }
}

/** Points along -z until it is turned. */
function telescope(model, place) {
  const tube = (profile) => turned(profile, 14).rotateX(-Math.PI / 2)
  model.add('plating', tube([[0, -0.6], [0.26, -0.6], [0.3, -0.54], [0.3, 0.62], [0.36, 0.66], [0.36, 0.84], [0.28, 0.84], [0.28, 0.7]]), place)
  model.add('gold', tube([[0.3, 0.1], [0.33, 0.1], [0.33, 0.26], [0.3, 0.26]]), place).add('glass', tube([[0.28, 0.76], [0, 0.72]]), place)
  model.add('girder', strut([place.at[0], place.at[1] - 0.9, place.at[2]], place.at, 0.12, 6))
}

function dish(model, [x, y, z], radius, turn) {
  const bowl = turned([[0, 0], [0.55, 0.12], [1, 0.42], [0.97, 0.47], [0.52, 0.18], [0, 0.07]].map(([r, h]) => [r * radius, h * radius]), 18)
  const place = { turn, at: [x, y + radius * 0.5, z] }
  model.add('plating', bowl, place).add('metal', strut([0, 0, 0], [0, radius * 0.7, 0], 0.03, 3), place).add('gold', bar(radius * 0.09, radius * 0.16, 0.01, 8), place)
  model.add('girder', strut([x, y - 0.3, z], [x, y + radius * 0.5, z], 0.08, 5))
}

/** The strokes of each letter as [x, y, width, height], in a box 0.7 wide and 1 high around the middle. */
const STROKES = {
  T: [[0, 0.41, 0.7, 0.18], [0, -0.09, 0.19, 0.82]],
  E: [[-0.255, 0, 0.19, 1], [0.095, 0.41, 0.51, 0.18], [0.06, 0, 0.44, 0.17], [0.095, -0.41, 0.51, 0.18]],
  C: [[-0.255, 0, 0.19, 1], [0.095, 0.41, 0.51, 0.18], [0.095, -0.41, 0.51, 0.18]],
}

/** Raised letters on a round wall, read from outside. */
function letters(model, text, angle, radius, y, height) {
  [...text].forEach((letter, i) => {
    const along = ((i - (text.length - 1) / 2) * 0.92 * height) / radius
    for (const [x, up, w, h] of STROKES[letter]) {
      model.add('girder', toward(angle - (along * 180) / Math.PI, box(w * height, h * height, 0.1).translate(x * height, up * height, 0).rotateY(Math.PI / 2).translate(radius, y, 0)))
    }
  })
}

/** A lit pane on a curved wall. `facing` is 90 for outward and 270 for inward. */
function window_(model, angle, radius, y, width, height, facing) {
  model.add('glow_window', pane(width, height), { turn: [0, facing - angle, 0], at: at(angle, radius, y) })
}

/** Which windows have someone at home: most, in no visible pattern. */
const lit = (n) => Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1 > 0.24

const at = (angle, radius, y) => {
  const a = (angle * Math.PI) / 180
  return [Math.cos(a) * radius, y, Math.sin(a) * radius]
}
