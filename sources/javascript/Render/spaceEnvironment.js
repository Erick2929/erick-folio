import * as THREE from 'three'

const VERTEX = /* glsl */`
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

// The accretion disk sits toward +x. `aimAtDisk` turns that side toward the real one.
const FRAGMENT = /* glsl */`
  varying vec3 vDirection;

  float lobe(vec3 d, vec3 toward, float tightness) {
    return pow(max(dot(d, normalize(toward)), 0.0), tightness);
  }

  void main() {
    vec3 d = normalize(vDirection);
    vec3 color = mix(vec3(0.008, 0.009, 0.018), vec3(0.035, 0.055, 0.11), smoothstep(-0.7, 0.9, d.y));

    // Starlit clouds: a cool key from above and behind, a violet fill from below.
    color += vec3(0.42, 0.62, 1.0) * 1.9 * lobe(d, vec3(-0.45, 0.78, 0.35), 7.0);
    color += vec3(0.30, 0.50, 0.95) * 0.8 * lobe(d, vec3(-0.30, 0.45, -0.85), 9.0);
    color += vec3(0.50, 0.22, 0.80) * 0.35 * lobe(d, vec3(-0.55, -0.45, 0.70), 5.0);

    // The disk: a thin blazing line with a hot middle, and the glow around it.
    float level = d.y * d.y;
    color += vec3(1.0, 0.52, 0.20) * 10.0 * smoothstep(0.35, 1.0, d.x) * exp(-level / 0.006);
    color += vec3(1.0, 0.82, 0.58) * 26.0 * smoothstep(0.90, 1.0, d.x) * exp(-level / 0.004);
    color += vec3(1.0, 0.48, 0.18) * 0.9 * lobe(d, vec3(1.0, 0.0, 0.0), 4.0);

    gl_FragColor = vec4(color, 1.0);
  }
`

let texture = null

/** What polished surfaces reflect out here: the blazing disk on one side, starlit clouds on the other. */
export function spaceEnvironment(renderer) {
  if (texture) return texture
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(10, 64, 48),
    new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.BackSide, depthWrite: false })
  )
  const scene = new THREE.Scene()
  scene.add(sky)
  const generator = new THREE.PMREMGenerator(renderer)
  texture = generator.fromScene(scene, 0, 0.1, 100).texture
  generator.dispose()
  sky.geometry.dispose()
  sky.material.dispose()
  return texture
}

/** Turns a material's reflections so the disk appears where it really is, seen from `position`. */
export function aimAtDisk(material, position) {
  material.envMapRotation.y = Math.atan2(position.z, -position.x)
}
