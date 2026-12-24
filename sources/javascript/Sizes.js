import Events from './Events.js'

/**
 * Viewport size and pixel ratio, with a 'resize' event.
 *
 * Phones report stale dimensions at the moment `resize` / `orientationchange` fire, so every
 * signal re-measures again shortly after, and a cheap watchdog compares the window to the last
 * measurement twice a second. That is what keeps the 3D frame matched to the screen after a
 * rotation without a reload.
 */
export default class Sizes {
  constructor() {
    this.events = new Events()
    this._sharpest = Infinity
    this.measure()
    const schedule = () => {
      this._check()
      setTimeout(() => this._check(), 120)
      setTimeout(() => this._check(), 450)
    }
    window.addEventListener('resize', schedule)
    window.addEventListener('orientationchange', schedule)
    window.visualViewport?.addEventListener('resize', schedule)
    setInterval(() => this._check(), 500)
  }

  get portrait() { return this.height > this.width }

  measure() {
    this.width = window.innerWidth
    this.height = window.innerHeight
    this.pixelRatio = Math.min(window.devicePixelRatio, this._sharpest)
    this.ratio = this.width / this.height
  }

  /** From now on, draws at most this many pixels per CSS pixel. Fewer pixels are what helps a slow machine most. */
  limitPixelRatio(sharpest) {
    this._sharpest = sharpest
    this.measure()
    this.events.trigger('resize')
  }

  _check() {
    if (window.innerWidth === this.width && window.innerHeight === this.height) return
    this.measure()
    this.events.trigger('resize')
  }
}
