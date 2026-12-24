import * as THREE from 'three'

const ATMOSPHERE_VERTEX = /* glsl */`
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vDay;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = normalize(-mv.xyz);
    // The disk that lights everything sits in the middle of the scene.
    vDay = dot(normalize(mat3(modelMatrix) * normal), normalize(-modelMatrix[3].xyz));
    gl_Position = projectionMatrix * mv;
  }
`

// How thick the air is along the line of sight: thickest where it grazes the ground, thinning outward.
const ATMOSPHERE_FRAGMENT = /* glsl */`
  uniform vec3 uColor;
  uniform float uPower;
  uniform float uIntensity;
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vDay;
  void main() {
    float d = dot(normalize(vNormal), normalize(vView));
    float depth = clamp((1.0 - sqrt(max(0.0, 1.0 - d * d))) / 0.15, 0.0, 1.0);
    float day = smoothstep(-0.45, 0.55, vDay);
    float dusk = smoothstep(-0.4, 0.0, vDay) * smoothstep(0.45, 0.05, vDay);
    vec3 color = mix(uColor, vec3(1.0, 0.45, 0.2), dusk * 0.35);
    float glow = pow(depth, uPower) * (0.14 + 0.86 * day);
    gl_FragColor = vec4(color * glow * uIntensity, glow);
  }
`

/** Air around a body, brighter on its day side. `radius` is where it ends, about 1.17 times the body's own. */
export function atmosphere(radius, color, power, intensity) {
  const material = new THREE.ShaderMaterial({
    vertexShader: ATMOSPHERE_VERTEX,
    fragmentShader: ATMOSPHERE_FRAGMENT,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uPower: { value: power },
      uIntensity: { value: intensity },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
  })
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), material)
}

/** GLSL: how much light a ring holds back at `t`, from its inner edge (0) to its outer edge (1). */
export const RING_DENSITY = /* glsl */`
  float ringHash(float x) { return fract(sin(x * 91.7) * 43758.5453); }
  float ringNoise(float x) {
    float i = floor(x);
    float f = fract(x);
    return mix(ringHash(i), ringHash(i + 1.0), f * f * (3.0 - 2.0 * f));
  }
  // Threads finer than a pixel ("pixel" is its width in t) blur into their average.
  float ringDensity(float t, float pixel) {
    if (t <= 0.0 || t >= 1.0) return 0.0;
    float broad = ringNoise(t * 13.0 + 3.0);
    float fine = mix(ringNoise(t * 90.0), 0.5, clamp(pixel * 90.0, 0.0, 1.0));
    float finest = mix(ringNoise(t * 260.0), 0.5, clamp(pixel * 260.0, 0.0, 1.0));
    float density = 0.25 + 0.75 * (broad * 0.5 + fine * 0.3 + finest * 0.2);
    density *= smoothstep(0.0, 0.05, t) * smoothstep(1.0, 0.94, t);
    density *= 1.0 - 0.94 * smoothstep(0.034, 0.022, abs(t - 0.6));
    return density * (1.0 - 0.7 * smoothstep(0.014, 0.006, abs(t - 0.84)));
  }
`

const RING_VERTEX = /* glsl */`
  varying vec3 vFromCentre;
  varying vec3 vLight;
  varying vec3 vToCamera;
  void main() {
    vFromCentre = mat3(modelMatrix) * position;
    vLight = normalize(-modelMatrix[3].xyz);
    vToCamera = cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const RING_FRAGMENT = /* glsl */`
  uniform vec3 uColor;
  uniform vec2 uSpan;
  uniform float uBody;
  varying vec3 vFromCentre;
  varying vec3 vLight;
  varying vec3 vToCamera;
  ${RING_DENSITY}
  void main() {
    float t = (length(vFromCentre) - uSpan.x) / (uSpan.y - uSpan.x);
    float density = ringDensity(t, fwidth(t));
    // The planet's shadow falls across the far side.
    float along = dot(vFromCentre, vLight);
    float aside = length(vFromCentre - vLight * along);
    float shadow = along < 0.0 ? smoothstep(uBody * 0.97, uBody * 1.03, aside) : 1.0;
    // Ice shines brightest when it stands between the light and the eye.
    float through = pow(clamp(dot(normalize(vToCamera), -vLight), 0.0, 1.0), 5.0);
    vec3 color = mix(uColor, vec3(1.0, 0.95, 0.88), 0.25 + 0.45 * ringNoise(t * 9.0));
    gl_FragColor = vec4(color * (0.06 + (0.30 + 0.45 * density + 1.3 * through) * shadow), density * 0.85);
  }
`

const RING_TILT = new THREE.Euler(0.22, 0, 0.1)

/** Where the ring of a planet of this size lies: its plane and its edges, in world units. */
export function ringOf(planetRadius) {
  return { normal: new THREE.Vector3(0, 1, 0).applyEuler(RING_TILT), inner: planetRadius * 1.45, outer: planetRadius * 2.5 }
}

/** A ring of ice and dust, with gaps, lit by the disk and shadowed by its planet. */
export function planetRing(planetRadius, color) {
  const { inner, outer } = ringOf(planetRadius)
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 160, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      vertexShader: RING_VERTEX, fragmentShader: RING_FRAGMENT,
      uniforms: { uColor: { value: new THREE.Color(color) }, uSpan: { value: new THREE.Vector2(inner, outer) }, uBody: { value: planetRadius } },
      transparent: true, side: THREE.DoubleSide, depthWrite: false,
    })
  )
  mesh.rotation.copy(RING_TILT)
  return mesh
}

export const hexToCss = (hex) => '#' + hex.toString(16).padStart(6, '0')
