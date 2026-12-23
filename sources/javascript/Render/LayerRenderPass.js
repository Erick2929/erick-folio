import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'

/**
 * Draws one camera layer into an image of its own (the `readBuffer`). The world and the ship are drawn
 * apart, so the world can be lensed before the ship goes on top and the ship is never bent.
 */
export default class LayerRenderPass extends RenderPass {
  constructor(scene, camera, layer) {
    super(scene, camera)
    this.layer = layer
  }

  render(renderer, writeBuffer, readBuffer) {
    const mask = this.camera.layers.mask
    this.camera.layers.set(this.layer)
    super.render(renderer, writeBuffer, readBuffer)
    this.camera.layers.mask = mask
  }
}
