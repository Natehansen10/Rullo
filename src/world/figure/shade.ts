/**
 * The light on one rider. The world's shadow map covers a whole valley, so it cannot see an arm over a chest or a chin
 * over a neck: every rider close enough to look at gets a small one of their own. And when somebody looks at their face, the
 * sun comes round in front of them, the way a photographer would wait for it.
 */
import * as THREE from 'three'
import { clamp, lerp, ss } from '../noise'
import type { Look } from './look'

/** The portrait light: radians up, radians past the nose away from whoever looks, and always a little to the rider's left, so a face is never lit flat. */
const PORTRAIT = { up: 0.57, side: 0.13, lean: 0.085 }
/** How far round the rider it stands, for someone who looks from `seen`. From behind it comes round to light the back of the head. */
function around(seen: number): number {
  const a = Math.abs(seen)
  const back = ss(1.45, 2.5, a)
  return Math.sign(seen) * lerp(-PORTRAIT.side * clamp(a / 0.3, 0, 1), a - 0.85 * (1 - ss(2.5, Math.PI, a)), back) + PORTRAIT.lean * (1 - back)
}
/** Turns `key` toward the portrait light, as far as `soft` says. ahead: the way the rider faces. */
export function portrait(key: THREE.Vector3, ahead: THREE.Vector3, seen: number, soft: number, look: Look): void {
  const s = around(seen)
  const out = Math.cos(PORTRAIT.up) / Math.hypot(ahead.x, ahead.z)
  key.lerp(front.set((ahead.x * Math.cos(s) + ahead.z * Math.sin(s)) * out, Math.sin(PORTRAIT.up), (ahead.z * Math.cos(s) - ahead.x * Math.sin(s)) * out), soft).normalize()
  // From the side less of the face is toward the light, so there is a little more of it.
  const a = Math.abs(seen)
  look.uSide.value = 0.32 * ss(0.7, 1.3, a) * (1 - ss(1.7, 2.4, a))
}
const front = new THREE.Vector3()

/** Half the width and height the map covers, meters: all of the rider and the bike, or the head and shoulders. */
const WHOLE = [1.12, 1.02]
const FACE = [0.46, 0.46]
/** How far off the light's camera stands. */
const OFF = 2.2
/** Points across the map. The same number is in shadeAt (light.glsl). */
const SIZE = 800

export class OwnShadow {
  private readonly scene = new THREE.Scene()
  private readonly eye = new THREE.OrthographicCamera(-WHOLE[0], WHOLE[0], WHOLE[1], -WHOLE[1], 0.1, OFF * 2)
  private map: THREE.WebGLRenderTarget | null = null
  private readonly twins: { of: THREE.Mesh; twin: THREE.Mesh }[] = []
  // Only the far side of a solid piece is drawn: the near one would throw specks of shadow on itself.
  private readonly solid = new THREE.MeshBasicMaterial({ side: THREE.BackSide, colorWrite: false })
  private readonly thin = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false })

  constructor(private readonly look: Look) {
    this.scene.matrixWorldAutoUpdate = false
  }

  /** From now on this piece throws a shadow, in a shape that may be plainer than its own. thin: it has no inside, like hair. Returns what throws it. */
  add(of: THREE.Mesh, shape: THREE.BufferGeometry, thin = false): THREE.Mesh {
    const m = thin ? this.thin : this.solid
    const twin = of instanceof THREE.SkinnedMesh ? new THREE.SkinnedMesh(shape, m) : new THREE.Mesh(shape, m)
    twin.matrixAutoUpdate = twin.matrixWorldAutoUpdate = twin.frustumCulled = false
    twin.matrixWorld = of.matrixWorld
    if (of instanceof THREE.SkinnedMesh && twin instanceof THREE.SkinnedMesh) {
      twin.skeleton = of.skeleton
      twin.bindMatrixInverse = of.bindMatrixInverse
    }
    this.scene.add(twin)
    this.twins.push({ of, twin })
    return twin
  }

  /** Draws it. key: the way to the light. mid: the middle of the rider. soft: 0 the whole rider, 1 only the head, so even an eyelid throws a shadow. */
  draw(r: THREE.WebGLRenderer, camera: THREE.Camera, key: THREE.Vector3, mid: THREE.Vector3, soft: number): void {
    const { eye, look } = this
    const [w, h] = [lerp(WHOLE[0], FACE[0], soft), lerp(WHOLE[1], FACE[1], soft)]
    if (eye.right !== w) {
      Object.assign(eye, { left: -w, right: w, top: h, bottom: -h })
      eye.updateProjectionMatrix()
    }
    for (const { of, twin } of this.twins) twin.visible = of.visible
    // Seen from the middle of the rider, so the numbers stay small far from where the course begins.
    eye.position.copy(key).multiplyScalar(OFF)
    eye.lookAt(0, 0, 0)
    eye.updateMatrixWorld(true)
    look.uOwnM.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse)
    look.uOwnO.value.copy(camera.position).sub(mid)
    eye.position.add(mid)
    eye.updateMatrixWorld(true)
    this.map ??= this.make()
    const before = r.getRenderTarget()
    const auto = r.shadowMap.autoUpdate
    r.shadowMap.autoUpdate = false
    r.setRenderTarget(this.map)
    r.clear(true, true, false)
    r.render(this.scene, eye)
    r.setRenderTarget(before)
    r.shadowMap.autoUpdate = auto
  }

  private make(): THREE.WebGLRenderTarget {
    const depth = new THREE.DepthTexture(SIZE, SIZE, THREE.UnsignedIntType)
    depth.format = THREE.DepthFormat
    depth.compareFunction = THREE.LessEqualCompare
    depth.minFilter = depth.magFilter = THREE.LinearFilter
    this.look.uOwn.value = depth
    return new THREE.WebGLRenderTarget(SIZE, SIZE, { depthTexture: depth })
  }

  dispose(): void {
    this.map?.dispose()
    this.solid.dispose()
    this.thin.dispose()
  }
}
