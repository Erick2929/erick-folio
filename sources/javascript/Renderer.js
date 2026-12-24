import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { TexturePass } from 'three/examples/jsm/postprocessing/TexturePass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import Experience from './Experience.js'
import FrameRateGuard from './Render/FrameRateGuard.js'
import LayerRenderPass from './Render/LayerRenderPass.js'
import { LensShader, CinematicShader } from './Render/shaders.js'
import { lerp } from './utils/maths.js'
import { isTouchDevice } from './utils/device.js'

export const WORLD_LAYER = 0
export const SHIP_LAYER = 1

/**
 * How the picture is drawn, from the best to the simplest: pixels per CSS pixel, and samples per pixel along
 * edges, without which fine hull lines crawl. Slow machines move down until the game runs smoothly.
 */
const PICTURES = [
  { pixelRatio: 1.5, edgeSamples: isTouchDevice() ? 2 : 4 },
  { pixelRatio: 1.25, edgeSamples: 2 },
  { pixelRatio: 1, edgeSamples: 0 },
  { pixelRatio: 0.75, edgeSamples: 0 },
]

/** The most light one pixel gives to the glow around it. White on screen is about 1. */
const BRIGHTEST_GLOW = 6

const _view = new THREE.Vector3()
const _ndc = new THREE.Vector3()

/**
 * Owns the WebGL renderer and the post-processing chain:
 * world → ship, over the lensed world → bloom → cinematic grade → output.
 *
 * Other systems drive the look through `effects` (all 0..1): boost, damage, heat, flash, fade.
 */
export default class Renderer {
  constructor() {
    const exp = Experience.getInstance()
    this.canvas = exp.canvas
    this.scene = exp.scene
    this.camera = exp.camera
    this.sizes = exp.sizes
    this.ticker = exp.ticker

    this.effects = { boost: 0, damage: 0, heat: 0, flash: 0, fade: 0, lensGlow: 1 }
    /** When true the composer stops drawing (the finale card covers the canvas). */
    this.paused = false
    this._guard = new FrameRateGuard({ levels: PICTURES.length })
    this._warm = false
    this._drawnAt = 0

    this.sizes.limitPixelRatio(PICTURES[0].pixelRatio)
    this._setup()
    this._setupPostProcessing()
    this._resize()

    this.sizes.events.on('resize', () => this._resize())
    this.ticker.events.on('tick', (delta, elapsed) => this._render(delta, elapsed), 998)
  }

  _setup() {
    this.instance = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      powerPreference: 'high-performance',
    })
    this.instance.toneMapping = THREE.ACESFilmicToneMapping
    this.instance.toneMappingExposure = 0.95
    this.instance.shadowMap.enabled = !isTouchDevice()
  }

  _setupPostProcessing() {
    // Only these two images need smooth edges, because only they are drawn from shapes. To smooth the steps
    // after them as well would double the work for nothing.
    const image = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: PICTURES[0].edgeSamples, resolveDepthBuffer: false })
    this._worldImage = image()
    this._shipImage = image()
    this._worldPass = new LayerRenderPass(this.scene, this.camera.instance, WORLD_LAYER)
    this._shipPass = new LayerRenderPass(this.scene, this.camera.instance, SHIP_LAYER)

    this.lens = lensedBackdrop(this._worldImage.texture)
    this.scene.add(this.lens)

    this.composer = new EffectComposer(this.instance, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }))
    this.composer.addPass(new TexturePass(this._shipImage.texture))

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(this.sizes.width, this.sizes.height), 0.52, 0.26, 0.9)
    tameBloom(this.bloomPass)
    this.composer.addPass(this.bloomPass)

    this.cinematicPass = new ShaderPass(CinematicShader)
    this.composer.addPass(this.cinematicPass)

    this.composer.addPass(new OutputPass())
  }

  /**
   * Draws everything in the scene once, shown or hidden, near or far, so that nothing has to be compiled
   * or uploaded in the middle of a flight. What the player sees does not change.
   */
  warmUp() {
    const before = []
    this.scene.traverse((object) => {
      before.push([object, object.visible, object.frustumCulled])
      object.visible = true
      object.frustumCulled = false
    })
    this._draw()
    for (const [object, visible, culled] of before) Object.assign(object, { visible, frustumCulled: culled })
    this._draw()
    this._warm = true
  }

  _draw() {
    this._worldPass.render(this.instance, null, this._worldImage)
    this._shipPass.render(this.instance, null, this._shipImage)
    this.composer.render()
  }

  /** Moves on to a simpler picture if the last frames took too long. */
  _keepSmooth() {
    const now = performance.now() / 1000
    const took = now - this._drawnAt
    this._drawnAt = now
    if (!this._warm || !this._guard.note(took)) return
    const { pixelRatio, edgeSamples } = PICTURES[this._guard.level]
    for (const image of [this._worldImage, this._shipImage]) {
      image.samples = edgeSamples
      image.dispose()
    }
    this.sizes.limitPixelRatio(pixelRatio)
  }

  _resize() {
    const { width, height, pixelRatio } = this.sizes
    this.instance.setPixelRatio(pixelRatio)
    this.instance.setSize(width, height, false)
    this._worldImage.setSize(width * pixelRatio, height * pixelRatio)
    this._shipImage.setSize(width * pixelRatio, height * pixelRatio)
    this.composer.setPixelRatio(pixelRatio)
    this.composer.setSize(width, height)
  }

  _updateLens() {
    const u = this.lens.material.uniforms
    const blackHole = Experience.getInstance().world?.blackHole
    const cam = this.camera.instance
    u.uStrength.value = 0

    if (blackHole) {
      cam.updateMatrixWorld(true)
      cam.matrixWorldInverse.copy(cam.matrixWorld).invert()
      _view.copy(blackHole.position).applyMatrix4(cam.matrixWorldInverse)
      const dist = _view.length()
      if (_view.z < -0.5 && dist > 0.01) {
        _ndc.copy(blackHole.position).project(cam)
        u.uCenter.value.set(_ndc.x * 0.5 + 0.5, _ndc.y * 0.5 + 0.5)
        const angular = Math.asin(Math.min(blackHole.rs / dist, 0.999))
        const halfFov = Math.tan(THREE.MathUtils.degToRad(cam.fov) * 0.5)
        u.uShadow.value = (Math.tan(angular) / halfFov) * 0.5
        u.uStrength.value = 1
      }
    }

    u.uAspect.value = this.sizes.ratio
    u.uGlow.value = this.effects.lensGlow
  }

  _updateCinematic(delta, elapsed) {
    const u = this.cinematicPass.uniforms
    const e = this.effects
    u.uTime.value = elapsed
    u.uRadial.value = lerp(u.uRadial.value, e.boost * 0.09, 1 - Math.pow(0.01, delta))
    u.uAberration.value = lerp(u.uAberration.value, e.boost * 0.006 + e.heat * 0.01 + e.flash * 0.02, 1 - Math.pow(0.01, delta))
    u.uDamage.value = e.damage
    u.uHeat.value = e.heat
    u.uFlash.value = e.flash
    u.uFade.value = e.fade
  }

  _render(delta, elapsed) {
    if (this.paused) return
    this._keepSmooth()
    this._updateLens()
    this._updateCinematic(delta, elapsed)
    this._draw()
  }
}

/** The lensed world, as a sheet that fills the screen behind everything on the ship's layer. */
function lensedBackdrop(world) {
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...LensShader, depthTest: false, depthWrite: false }))
  sheet.material.uniforms.tDiffuse.value = world
  sheet.layers.set(SHIP_LAYER)
  sheet.renderOrder = -1
  sheet.frustumCulled = false
  return sheet
}

/**
 * Keeps single pixels from spoiling the glow. One that is not a number (a division by zero in any shader
 * will do) would black out a whole block of the screen, and one that mirrors the disk for an instant would
 * light up a square.
 */
function tameBloom(bloomPass) {
  const filter = bloomPass.materialHighPassFilter
  const READ = 'vec4 texel = texture2D( tDiffuse, vUv );'
  if (!filter.fragmentShader.includes(READ)) throw new Error('three.js changed its bloom filter: update tameBloom')
  const tamed = (channel) => `texel.${channel} < 1e6 ? min(texel.${channel}, ${BRIGHTEST_GLOW.toFixed(1)}) : 0.0`
  filter.fragmentShader = filter.fragmentShader.replace(READ, `${READ}
    texel = vec4(${tamed('r')}, ${tamed('g')}, ${tamed('b')}, 1.0);`)
}
