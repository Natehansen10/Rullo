/**
 * The rider of a past ride: the same body, helmet and bike, moved by the same bones, in one see-through paint. Nobody can
 * tell what they wear, so there is nothing more to it.
 */
import * as THREE from 'three'
import { Life } from './life'
import type { Shapes } from './load'
import { makeLook } from './look'
import { Pose } from './pose'
import * as R from './rig'

export class Glass {
  readonly group = new THREE.Group()
  private readonly joints: Pose
  private readonly wheels: THREE.Object3D[]

  /** paint: its shader has to bend with the bones (three.js's skinning chunks). */
  constructor(shapes: Shapes, paint: THREE.Material) {
    const bike = new THREE.Group()
    const part = (name: string, at: R.P3 = [0, 0, 0]) => {
      const o = new THREE.Mesh(shapes[name], paint)
      o.position.set(at[0], at[1], at[2])
      bike.add(o)
      return o
    }
    part('frame')
    part('bar')
    this.wheels = [part('rear50', R.REAR), part('front50', R.FRONT)]
    const pedals = [part('pedal'), part('pedal')] as const
    pedals[1].scale.x = -1
    this.joints = new Pose({ whole: bike, cranks: [part('crank', R.BB), part('left', R.BB)], pedals: [pedals[0], pedals[1]], flask: part('flask') }, new Life(), makeLook())
    const { bones, skeleton } = this.joints
    const body = new THREE.SkinnedMesh(shapes.person, paint)
    this.group.add(bike, body, ...bones)
    body.bind(skeleton, new THREE.Matrix4())
    const helmet = new THREE.Mesh(shapes.road, paint)
    helmet.position.set(-R.NECK[0], -R.NECK[1], -R.NECK[2])
    bones[R.LEAD.head].add(helmet)
    this.group.traverse((o) => (o.frustumCulled = false))
  }

  /** See Body. */
  pose(phase: number, m: number, effort: number, t = 0, fast = 0): void {
    for (const w of this.wheels) w.rotation.x = -m / R.WHEEL_R
    this.joints.set(phase, effort, t, fast)
  }
}
