/**
 * The firing cycle of a bank of cannons that take turns. A shot kicks one barrel back, flashes its
 * muzzle and warms it up; time lets all of that settle. Each barrel reports plain 0..1 values, so
 * whatever draws the cannons needs to know nothing about timing.
 */
export default class Cannons {
  constructor({ barrels = 2, shotsPerSecond = 7, recoilSeconds = 0.24, flashSeconds = 0.08, heatPerShot = 0.12, coolSeconds = 5 } = {}) {
    this._interval = 1 / shotsPerSecond
    this._recoilSeconds = recoilSeconds
    this._flashSeconds = flashSeconds
    this._heatPerShot = heatPerShot
    this._coolSeconds = coolSeconds
    this._wait = 0
    this._next = 0
    this._barrels = Array.from({ length: barrels }, () => ({ since: Infinity, recoil: 0, flash: 0, heat: 0 }))
  }

  /** Fires the barrel whose turn it is. Returns its index, or null while the cycle is not ready. */
  fire() {
    if (this._wait > 0) return null
    const index = this._next
    this._next = (index + 1) % this._barrels.length
    this._wait = this._interval

    const barrel = this._barrels[index]
    barrel.since = 0
    barrel.recoil = 1
    barrel.flash = 1
    barrel.heat = Math.min(1, barrel.heat + this._heatPerShot)
    return index
  }

  /** `recoil` (1 = fully back), `flash` (muzzle brightness) and `heat` (1 = glowing) of one barrel. */
  barrel(index) { return this._barrels[index] }

  update(dt) {
    this._wait = Math.max(0, this._wait - dt)
    for (const barrel of this._barrels) {
      barrel.since += dt
      const slide = Math.max(0, 1 - barrel.since / this._recoilSeconds)
      barrel.recoil = slide * slide
      barrel.flash = Math.max(0, 1 - barrel.since / this._flashSeconds)
      barrel.heat = Math.max(0, barrel.heat - dt / this._coolSeconds)
    }
  }
}
