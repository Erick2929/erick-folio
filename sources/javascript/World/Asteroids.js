import * as THREE from 'three'
import Experience from '../Experience.js'
import { isTouchDevice } from '../utils/device.js'
import { boulder } from './boulder.js'
import { planetSurface } from './PlanetSurface.js'

const _quat = new THREE.Quaternion()
const _scale = new THREE.Vector3()
const _matrix = new THREE.Matrix4()

/** How many differently shaped boulders the belt is made of. */
const SHAPES = 4
/** Pebbles per rock: too small to hit, they only make the belt look like a belt. */
const PEBBLES_PER_ROCK = 6
/** From farther away than this (beyond the belt's edge), plain shapes and no pebbles look the same. */
const CLOSE = 110

/**
 * A slowly orbiting debris belt around a world. Rock positions are analytic (angle + time), so
 * collision checks never need to read matrices back.
 */
export default class Asteroids {
  constructor({ center, inner, outer, count }) {
    const exp = Experience.getInstance()
    this.camera = exp.camera
    this.center = new THREE.Vector3(...center)
    this.reach = outer + 8

    const material = planetSurface({
      terrain: 'cratered', seed: 6.2, radius: 3,
      palette: { base: '#4a3d33', bands: '#9a8674', atmosphere: 0x000000, emissive: 0x0a0806 },
    })
    this.shapes = Array.from({ length: SHAPES }, (_, i) => ({ fine: boulder(i + 1, isTouchDevice() ? 3 : 5), plain: boulder(i + 1, 2) }))
    this.meshes = this.shapes.map(({ plain }, i) => {
      // Exactly as many as there are rocks of this shape: one that is never placed would sit in the black hole.
      const mesh = new THREE.InstancedMesh(plain, material, Math.ceil((count - i) / SHAPES))
      mesh.boundingSphere = new THREE.Sphere(this.center, this.reach)
      exp.scene.add(mesh)
      return mesh
    })

    this.rocks = Array.from({ length: count }, (_, i) => {
      const radius = inner + Math.random() * (outer - inner)
      const rock = {
        angle: Math.random() * Math.PI * 2,
        radius,
        y: (Math.random() - 0.5) * 12,
        size: 0.8 + Math.pow(Math.random(), 2) * 2.6,
        speed: (0.02 + 0.04 * (inner / radius)) * (Math.random() > 0.15 ? 1 : -1),
        spin: (Math.random() - 0.5) * 1.2,
        axis: new THREE.Vector3().randomDirection(),
        tumble: Math.random() * Math.PI * 2,
        position: new THREE.Vector3(),
        hiddenUntil: -1,
      }
      this.meshes[i % SHAPES].setColorAt(Math.floor(i / SHAPES), rockTint())
      return rock
    })

    this.pebbles = this._scatterPebbles({ inner: inner - 3, outer: outer + 5, count: count * PEBBLES_PER_ROCK, material })
    exp.scene.add(this.pebbles)

    this._time = 0
    this._writeMatrices()
    exp.ticker.events.on('tick', (delta) => this._update(delta), 3)
  }

  _scatterPebbles({ inner, outer, count, material }) {
    const pebbles = new THREE.InstancedMesh(boulder(9, 0), material, count)
    const position = new THREE.Vector3()
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2
      const radius = inner + Math.random() * (outer - inner)
      position.set(Math.cos(angle) * radius, (Math.random() - 0.5) * 14, Math.sin(angle) * radius)
      _scale.setScalar(0.05 + Math.pow(Math.random(), 4) * 0.4)
      pebbles.setMatrixAt(i, _matrix.compose(position, _quat.random(), _scale))
      pebbles.setColorAt(i, rockTint())
    }
    pebbles.position.copy(this.center)
    pebbles.boundingSphere = new THREE.Sphere(new THREE.Vector3(), this.reach)
    return pebbles
  }

  _writeMatrices() {
    this.rocks.forEach((rock, i) => {
      const a = rock.angle + this._time * rock.speed
      rock.position.set(this.center.x + Math.cos(a) * rock.radius, this.center.y + rock.y, this.center.z + Math.sin(a) * rock.radius)
      _quat.setFromAxisAngle(rock.axis, rock.tumble + this._time * rock.spin)
      _scale.setScalar(rock.hiddenUntil > this._time ? 0.0001 : rock.size)
      this.meshes[i % SHAPES].setMatrixAt(Math.floor(i / SHAPES), _matrix.compose(rock.position, _quat, _scale))
    })
    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true
  }

  _update(delta) {
    this._time += delta
    const close = this.camera.instance.position.distanceTo(this.center) < this.reach + CLOSE
    this.meshes.forEach((mesh, i) => { mesh.geometry = close ? this.shapes[i].fine : this.shapes[i].plain })
    this.pebbles.visible = close
    this.pebbles.rotation.y -= delta * 0.035
    this._writeMatrices()
  }

  /** Blows a rock apart for a while (blaster hits). Returns false if it was already gone. */
  shatter(rock) {
    if (rock.hiddenUntil > this._time) return false
    rock.hiddenUntil = this._time + 25
    return true
  }

  /** First rock overlapping a sphere at `point`, or null. Returns the push-out normal and depth. */
  collide(point, radius, out) {
    for (const rock of this.rocks) {
      if (rock.hiddenUntil > this._time) continue
      const dist = rock.position.distanceTo(point)
      const limit = rock.size * 0.9 + radius
      if (dist < limit) {
        out.normal.copy(point).sub(rock.position).normalize()
        out.depth = limit - dist
        out.rock = rock
        return out
      }
    }
    return null
  }

  /** A gap in the belt where a hidden fragment can sit. */
  hidingSpot() {
    const a = 1.2
    return [this.center.x + Math.cos(a) * 36, this.center.y + 1, this.center.z + Math.sin(a) * 36]
  }
}

/** Rocks range from rusty to grey, and from dark to pale. */
function rockTint() {
  const light = 0.65 + Math.random() * 0.6
  const rust = Math.random() * 0.22
  return new THREE.Color(light * (1 + rust), light, light * (1 - rust))
}
