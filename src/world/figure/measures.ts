/**
 * Written by scripts/sculpt/bake.mjs with road.bin and close.bin. Do not edit: the three only fit each other.
 * Where the shapes have their seams, folds and edges, for the shader that draws them there (paint.ts) and the bones (figure.ts).
 * Meters. Places on the head are in the head's own axes, from its middle.
 */
import type { P3 } from './rig'

type Line = P3[]

/** A limb's own axes: where it starts, along it, to its front, outward. */
export const LIMBS: Record<'thigh' | 'shin' | 'upper' | 'fore', { a: P3; s: P3; f: P3; o: P3 }> = { thigh: { a: [0.086, 1.062, 0.155], s: [0.0387147, -0.5569399, -0.82965], f: [0.0019662, 0.8303133, -0.5572935], o: [0.9992484, 0.0199442, 0.0332404] }, shin: { a: [0.1032281, 0.8141617, -0.2141942], s: [0.0194932, -0.954266, 0.2983227], f: [0.0060927, -0.2982605, -0.9544651], o: [0.9997914, 0.0204232, 0] }, upper: { a: [0.166, 1.3986, -0.2203], s: [0.2444186, -0.9026503, -0.3542343], f: [-0.0422495, 0.3550539, -0.9338906], o: [0.968749, 0.2432265, 0.0486453] }, fore: { a: [0.2405477, 1.1232917, -0.3283415], s: [-0.1318614, -0.4247773, -0.8956432], f: [-0.0969034, 0.9047289, -0.4148197], o: [0.9865203, 0.0320922, -0.1604612] } }

/** The trunk: the middle of the hips, the way up the spine, and off it to the back. */
export const TRUNK: { H: P3; back: P3; nrm: P3 } = { H: [0, 1.062, 0.155], back: [0, 0.6676815, -0.744447], nrm: [0, 0.744447, 0.6676815] }

/** Along the thigh to the hem of the shorts, along the shin to the top of the sock, along the upper arm to the hem of the sleeve. */
export const CUT = { shorts: 0.322, sock: 0.262, sleeve: 0.212 }

/** The opening of the eye: half its width, how far up and down, and how much lower its outer end hangs. */
export const LID: P3 = [0.0145, 0.0043, 0.0051]

export const LIDS = 0.33

/** The ear: its middle, its own axes (front to back, up, out of the head), half its width, and how much wider it is at the top. */
export const EAR: { at: P3; p: P3; q: P3; n: P3; w: number; t: number } = { at: [0.06906, -0.00514, 0.02913], p: [0.1960129, -0.3886262, 0.9003047], q: [0.2072039, 0.9450863, 0.3628445], n: [0.9598808, -0.1117001, -0.2572002], w: 0.0181, t: 0.04 }

/** How the ear is drawn, in its own plane. */
export const EARWAY: Record<'groove' | 'fold' | 'hollow' | 'notch' | 'ridge', Line> = { groove: [[-0.0096, 0.011883], [-0.0097, 0.0165328], [-0.0089, 0.019426], [-0.0063, 0.0227326], [-0.0026, 0.0250059], [0.0014, 0.0257292], [0.005, 0.0244892], [0.008, 0.021286], [0.0106, 0.0169461], [0.0125, 0.0128129], [0.0139, 0.0082664], [0.0148, 0.0030999], [0.0146, -0.0020666], [0.0132, -0.0061998], [0.0108, -0.009713], [0.0082, -0.0127096]], fold: [[-0.0088, 0.0091964], [-0.0036, 0.009093], [0.0006, 0.0095064], [0.0046, 0.0082664], [0.0079, 0.0060965]], hollow: [[0.0084, 0.0014466], [0.005, -0.0016533], [0.0012, -0.0021699], [-0.0026, -0.0018599], [-0.0046, -0.0037199], [-0.005, -0.0068198]], notch: [[-0.005, -0.0068198], [-0.0044, -0.0119863], [-0.0047, -0.0161195], [-0.0055, -0.0192194]], ridge: [[0.0111, 0.0045465], [0.012, 0.0002067], [0.0108, -0.0043399], [0.0085, -0.0080597]] }

/** Lines a beard grows along: across, up, half its width. ring: the bare ring round the lips. */
export const BEARD: { lip: Line; corners: Line; chin: Line; ring: P3 } = { lip: [[0, -0.0466, 0.0046], [0.012, -0.0474, 0.0056], [0.0225, -0.0525, 0.0052], [0.0315, -0.0632, 0.0036]], corners: [[0.0296, -0.0548, 0.005], [0.0312, -0.0635, 0.006], [0.0312, -0.0735, 0.0068], [0.0225, -0.0885, 0.01]], chin: [[0, -0.0805, 0.0165], [0.004, -0.095, 0.0215], [0.002, -0.108, 0.0215]], ring: [0.0272, 0.0112, 0.0118] }

/** Where each haircut grows away from, as a direction from the middle of the head. */
export const POLE: Record<'crop' | 'side' | 'back' | 'curls' | 'long' | 'under', P3> = { crop: [0.16, 0.8, 0.58], side: [-0.44, 0.38, -0.81], back: [0, 0.24, -0.97], curls: [0, 1, 0.2], long: [0, 0.42, -0.9], under: [0, 0.78, 0.62] }
