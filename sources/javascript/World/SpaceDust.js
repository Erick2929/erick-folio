import * as THREE from 'three'
import Experience from '../Experience.js'

const MOTES = 1500
/** Side of the box of dust around the camera. It repeats in every direction, so it never runs out. */
const SPAN = 160
/** Like a photograph with a slow shutter, dust shows as a streak: this many seconds of travel. */
const SHUTTER = 0.05

const VERTEX = /* glsl */`
  attribute vec3 aHome;
  attribute vec3 aColor;
  uniform vec3 uTravel;
  varying vec2 vSpot;
  varying vec3 vColor;
  varying float vStreak;
  void main() {
    vec3 at = cameraPosition + (fract((aHome * ${SPAN.toFixed(1)} - cameraPosition) / ${SPAN.toFixed(1)} + 0.5) - 0.5) * ${SPAN.toFixed(1)};
    vec3 seen = (viewMatrix * vec4(at, 1.0)).xyz;
    vec3 travel = mat3(viewMatrix) * uTravel;
    float reach = length(travel);
    float far = length(seen);

    // Never thinner than about a pixel, so it does not flicker.
    float width = max(0.035, far * 0.0009);
    vec3 along = reach > 1e-4 ? travel / reach : vec3(1.0, 0.0, 0.0);
    vec3 across = normalize(cross(along, seen) + vec3(1e-5, 0.0, 0.0));
    seen += along * position.y * (reach * 0.5 + width) + across * position.x * width;

    vSpot = vec2(position.x, position.y);
    vStreak = reach / (reach + width * 8.0);
    float edge = ${(SPAN / 2).toFixed(1)};
    vColor = aColor * smoothstep(edge, edge * 0.6, far) * smoothstep(4.0, 14.0, far);
    gl_Position = projectionMatrix * vec4(seen, 1.0);
  }
`

const FRAGMENT = /* glsl */`
  varying vec2 vSpot;
  varying vec3 vColor;
  varying float vStreak;
  void main() {
    float across = clamp(1.0 - vSpot.x * vSpot.x, 0.0, 1.0);
    float along = clamp(1.0 - vSpot.y * vSpot.y, 0.0, 1.0);
    gl_FragColor = vec4(vColor * across * across * along * mix(0.8, 0.42, vStreak), 1.0);
  }
`

/** Motes of dust that hang in space and stretch into streaks as the ship speeds up. */
export default class SpaceDust {
  constructor() {
    const { scene, ship, ticker } = Experience.getInstance()
    const cold = new THREE.Color(0xb8c4ee)
    const warm = new THREE.Color(0xffd7b0)

    const geometry = new THREE.InstancedBufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    geometry.setIndex([0, 1, 2, 0, 2, 3])
    geometry.instanceCount = MOTES
    const homes = new Float32Array(MOTES * 3).map(() => Math.random())
    const colors = new Float32Array(MOTES * 3)
    for (let i = 0; i < MOTES; i++) (i % 2 ? cold : warm).clone().multiplyScalar(0.3 + 0.7 * Math.random()).toArray(colors, i * 3)
    geometry.setAttribute('aHome', new THREE.InstancedBufferAttribute(homes, 3))
    geometry.setAttribute('aColor', new THREE.InstancedBufferAttribute(colors, 3))

    const travel = new THREE.Vector3()
    const dust = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uTravel: { value: travel } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }))
    dust.frustumCulled = false
    scene.add(dust)
    ticker.events.on('tick', () => travel.copy(ship.velocity).multiplyScalar(SHUTTER), 5)
  }
}
