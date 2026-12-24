import * as THREE from 'three'

const SIZE = 64
let falloff = null

/**
 * A soft shaft of light along y, `length` long, that fades toward its rims and ends. `clear` leaves a
 * gap that far above and below the middle. Set its strength with `material.opacity`.
 */
export function lightShaft(color, radius, length, clear = 0) {
  const material = new THREE.ShaderMaterial({
    vertexShader: SHAFT_VERTEX, fragmentShader: SHAFT_FRAGMENT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  })
  material.uniforms = {
    uColor: { value: new THREE.Color(color) },
    uEnds: { value: new THREE.Vector2(clear, length / 2) },
    uOpacity: { get value() { return material.opacity } },
  }
  return new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 16, 1, true), material)
}

const SHAFT_VERTEX = /* glsl */`
  varying vec3 vNormal;
  varying vec3 vToCamera;
  varying float vHeight;
  void main() {
    vec4 seen = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalMatrix * normal;
    vToCamera = -seen.xyz;
    vHeight = position.y;
    gl_Position = projectionMatrix * seen;
  }
`

const SHAFT_FRAGMENT = /* glsl */`
  uniform vec3 uColor;
  uniform vec2 uEnds;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vToCamera;
  varying float vHeight;
  void main() {
    float facing = clamp(dot(normalize(vNormal), normalize(vToCamera)), 0.0, 1.0);
    float along = clamp((abs(vHeight) - uEnds.x) / (uEnds.y - uEnds.x), 0.0, 1.0);
    float fade = (uEnds.x > 0.0 ? smoothstep(0.0, 0.08, along) : 1.0) * (1.0 - smoothstep(0.0, 1.0, along));
    gl_FragColor = vec4(uColor, uOpacity * facing * facing * facing * fade);
  }
`

/** A soft halo that always faces the camera, `size` across. It fades to nothing before its edge. */
export function glowSprite(color, size) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: falloffTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }))
  sprite.scale.set(size, size, 1)
  return sprite
}

/** A tight bright middle in a wide faint haze. Painted once, and tinted by each sprite. */
function falloffTexture() {
  if (falloff) return falloff
  const pixels = new Uint8Array(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const away = Math.min(1, Math.hypot(x + 0.5 - SIZE / 2, y + 0.5 - SIZE / 2) / (SIZE / 2))
    const near = 1 - away
    pixels.set([255, 255, 255, Math.round(255 * (0.75 * near ** 6 + 0.25 * near ** 2.5))], (y * SIZE + x) * 4)
  }
  falloff = new THREE.DataTexture(pixels, SIZE, SIZE)
  falloff.magFilter = falloff.minFilter = THREE.LinearFilter
  falloff.needsUpdate = true
  return falloff
}
