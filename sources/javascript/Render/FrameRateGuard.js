/** Seconds a frame may take before it is late. */
const LATE = 1 / 40
/** The game runs smoothly when no frame is late for this many seconds. */
const CALM = 0.5
/** It has to run badly for this many seconds in a row before the picture changes. Anything shorter passes by itself. */
const PATIENCE = 3
/** A longer wait than this is a hidden tab, not a frame. */
const PAUSE = 1
/** After a change the first second does not count, because everything is set up anew. */
const REST = 1
/** A simpler picture must cut the time per frame to this share, or it was not worth it. */
const WORTH_IT = 0.9

/**
 * Keeps the game smooth on slow machines: it watches how long frames take, and says when to draw a simpler
 * picture. Level 0 is the best picture and `levels - 1` the simplest.
 *
 * If a simpler picture turns out to be no faster, something else sets the pace (a battery saver, a slow
 * screen). Then the better picture comes back for good.
 */
export default class FrameRateGuard {
  constructor({ levels }) {
    this.level = 0
    this._simplest = levels - 1
    this._settled = false
    this._tookBefore = Infinity
    this._startOver()
  }

  /** Takes note of a frame that took this many seconds. Returns true if `level` has just changed. */
  note(seconds) {
    if (this._settled || seconds > PAUSE) return false
    this._age += seconds
    if (this._age < REST) return false

    this._sinceLate = seconds > LATE ? 0 : this._sinceLate + seconds
    if (this._sinceLate > CALM) {
      this._rough = { seconds: 0, frames: 0 }
      this._tookBefore = Infinity
      return false
    }
    this._rough.seconds += seconds
    this._rough.frames++
    return this._rough.seconds > PATIENCE && this._simplify()
  }

  _simplify() {
    const took = this._rough.seconds / this._rough.frames
    const previous = this.level
    if (took > this._tookBefore * WORTH_IT) {
      this._settled = true
      this.level--
    } else if (this.level < this._simplest) {
      this._tookBefore = took
      this.level++
    }
    this._startOver()
    return this.level !== previous
  }

  _startOver() {
    this._age = 0
    this._sinceLate = 0
    this._rough = { seconds: 0, frames: 0 }
  }
}
