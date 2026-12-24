import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import Experience from '../Experience.js'

const VERTEX = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

const TOOLBOX = /* glsl */`
  varying vec2 vUv;

  vec3 hash33(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }

  // Smooth random hills, about -1..1.
  float noise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 o = vec2(0.0, 1.0);
    #define CORNER(c) dot(hash33(i + c) * 2.0 - 1.0, f - c)
    return 1.5 * mix(
      mix(mix(CORNER(o.xxx), CORNER(o.yxx), u.x), mix(CORNER(o.xyx), CORNER(o.yyx), u.x), u.y),
      mix(mix(CORNER(o.xxy), CORNER(o.yxy), u.x), mix(CORNER(o.xyy), CORNER(o.yyy), u.x), u.y), u.z);
  }

  // Hills on hills: noise with ever finer detail.
  float fbm(vec3 p) {
    float sum = 0.0;
    float size = 0.5;
    for (int i = 0; i < 7; i++) { sum += size * noise(p); p = p * 2.03 + 17.1; size *= 0.5; }
    return sum;
  }

  // Sharp crests between smooth valleys, 0..1.
  float ridges(vec3 p) {
    float sum = 0.0;
    float size = 0.5;
    for (int i = 0; i < 6; i++) { float r = 1.0 - abs(noise(p)); sum += size * r * r; p = p * 2.07 + 9.7; size *= 0.5; }
    return sum;
  }

  // Turns the ball around a point on it, most of all close to that point.
  vec3 swirl(vec3 p, vec3 eye, float radius, float turns) {
    float d = distance(p, eye) / radius;
    float a = turns * exp(-d * d * 2.5);
    return p * cos(a) + cross(eye, p) * sin(a) + eye * dot(eye, p) * (1.0 - cos(a));
  }
`

const MAIN = /* glsl */`
  void main() {
    float around = vUv.x * 6.2831853;
    float down = (1.0 - vUv.y) * 3.1415927;
    gl_FragColor = paint(vec3(-cos(around) * sin(down), cos(down), sin(around) * sin(down)));
  }
`

const brushes = new Map()

/**
 * Paints a map for a ball, once, on the graphics card. The map is laid out like the texture coordinates
 * of a SphereGeometry, but every pixel is computed at its place on the ball, so there are no seams and
 * nothing stretches at the poles.
 *
 * `recipe` is GLSL that defines `vec4 paint(vec3 p)`: the four channels at the point p of the unit ball.
 * It can use the functions in the toolbox above. `uniforms` are plain values.
 */
export function paintSphere(recipe, uniforms, width) {
  if (!brushes.has(recipe)) {
    brushes.set(recipe, new FullScreenQuad(new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: TOOLBOX + recipe + MAIN, depthTest: false, depthWrite: false,
      uniforms: Object.fromEntries(Object.keys(uniforms).map((name) => [name, { value: null }])),
    })))
  }
  const brush = brushes.get(recipe)
  for (const [name, value] of Object.entries(uniforms)) brush.material.uniforms[name].value = value

  const target = new THREE.WebGLRenderTarget(width, width / 2, {
    depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, anisotropy: 8,
  })
  const { instance } = Experience.getInstance().renderer
  const before = instance.getRenderTarget()
  instance.setRenderTarget(target)
  brush.render(instance)
  instance.setRenderTarget(before)
  return target.texture
}
