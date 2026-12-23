import * as THREE from 'three'
import Experience from '../Experience.js'
import { spaceEnvironment } from '../Render/spaceEnvironment.js'

const SIDES = 6

/** A cut crystal around y: `radius` wide at its waist, with points `up` above and `down` below it. */
export function crystalGeometry(radius, up, down = up) {
  const waist = (i) => {
    const a = (i / SIDES) * Math.PI * 2
    return [Math.cos(a) * radius, 0, Math.sin(a) * radius]
  }
  const position = []
  const corner = []
  for (let i = 0; i < SIDES; i++) {
    position.push(...waist(i + 1), ...waist(i), 0, up, 0, ...waist(i), ...waist(i + 1), 0, -down, 0)
    corner.push(1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 1)
  }
  return new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    .setAttribute('corner', new THREE.Float32BufferAttribute(corner, 3))
}

/**
 * What every crystal out here is made of: facets that mirror space, lit from within, with bright edges.
 * Only for shapes from `crystalGeometry`. Works for instances with colours of their own too.
 */
export function crystalMaterial({ color = 0xffffff, opacity = 1 } = {}) {
  const material = new THREE.MeshStandardMaterial({
    // Nearly a mirror: plain daylight would make every facet the same flat colour.
    color, metalness: 0.95, roughness: 0.08, flatShading: true,
    envMap: spaceEnvironment(Experience.getInstance().renderer.instance), envMapIntensity: 1.6,
    transparent: opacity < 1, opacity, depthWrite: opacity === 1,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 corner;\nvarying vec3 vCorner;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCorner = corner;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCorner;')
      .replace('#include <emissivemap_fragment>', GLOW)
  }
  material.customProgramCacheKey = () => 'crystal'
  return material
}

// Each facet glows by how squarely it faces the camera, and flares up at some angles, so a turning crystal
// sparkles. Edges glow softly, with a thin line on top that fades once it is finer than a pixel, so far
// away a crystal keeps its own colour.
const GLOW = /* glsl */`
  float facing = clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
  float flare = 0.5 + 0.5 * sin(dot(normal, vec3(9.0, 7.0, 5.0)));
  float inset = clamp(min(vCorner.x, min(vCorner.y, vCorner.z)), 0.0, 1.0);
  float pixel = max(fwidth(inset), 1e-4);
  float line = (1.0 - smoothstep(pixel, pixel * 2.5, inset)) * clamp(0.03 / pixel, 0.0, 1.0);
  float rim = 1.0 - smoothstep(0.0, 0.2, inset);
  totalEmissiveRadiance += diffuseColor.rgb * (0.05 + 0.3 * facing * facing + 0.6 * flare * flare * flare + 0.3 * rim) + (diffuseColor.rgb * 0.6 + 0.4) * line;
  diffuseColor.a = mix(diffuseColor.a, 1.0, max(line, rim * 0.5));
`
