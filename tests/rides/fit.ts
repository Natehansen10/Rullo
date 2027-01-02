/**
 * Reads a FIT file the way Strava or Garmin would: from the bytes, by the
 * published format, with none of the app's own code.
 */
export interface FitMessage {
  /** Global message number: 20 record, 19 lap, 18 session, 21 event. */
  kind: number
  /** Field number to value. A field marked invalid (all bits set) is left out. */
  f: Record<number, number>
}

function crc(bytes: Uint8Array): number {
  let c = 0
  for (const b of bytes) {
    c ^= b
    for (let i = 0; i < 8; i++) c = c & 1 ? (c >> 1) ^ 0xa001 : c >> 1
  }
  return c
}

export function readFit(file: Uint8Array): FitMessage[] {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  const head = view.getUint8(0)
  const size = view.getUint32(4, true)
  if (String.fromCharCode(...file.subarray(8, 12)) !== '.FIT') throw new Error('Not a FIT file')
  if (file.length !== head + size + 2) throw new Error('The FIT file is cut short')
  if (crc(file) !== 0) throw new Error('The FIT file fails its checksum')
  const shapes = new Map<number, { kind: number; fields: [num: number, size: number][] }>()
  const out: FitMessage[] = []
  let at = head
  while (at < head + size) {
    const h = view.getUint8(at++)
    if (h & 0x40) {
      const kind = view.getUint16(at + 2, true)
      const n = view.getUint8(at + 4)
      at += 5
      shapes.set(
        h & 15,
        { kind, fields: Array.from({ length: n }, (_, i) => [view.getUint8(at + i * 3), view.getUint8(at + i * 3 + 1)]) },
      )
      at += n * 3
      continue
    }
    const shape = shapes.get(h & 15)
    if (!shape) throw new Error('A FIT message with no definition')
    const f: Record<number, number> = {}
    for (const [num, bytes] of shape.fields) {
      let v = 0
      for (let b = bytes - 1; b >= 0; b--) v = v * 256 + view.getUint8(at + b)
      at += bytes
      if (v !== 2 ** (8 * bytes) - 1) f[num] = v
    }
    out.push({ kind: shape.kind, f })
  }
  return out
}
