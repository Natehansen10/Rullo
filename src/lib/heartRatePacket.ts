/**
 * The standard Heart Rate Measurement packet, shared by the sensor's own
 * connection (heartRate.ts) and a trainer that passes a sensor through (ble.ts).
 */
export const HEART_RATE_SERVICE = 0x180d
export const HEART_RATE_MEASUREMENT = 0x2a37

/** Values outside this range are not a heart rate (0 is what a strap sends with no skin contact). */
const MIN_BPM = 20
const MAX_BPM = 250

export const isHeartRate = (bpm: number): boolean => bpm >= MIN_BPM && bpm <= MAX_BPM

/**
 * Parse a Heart Rate Measurement (0x2A37) packet. Returns bpm, or null when
 * the packet carries no usable value.
 *
 * Byte 0 is the flags. Bit 0: 0 = the value is one byte (uint8), 1 = two
 * bytes (uint16, little-endian). Bits 1 to 2: sensor contact (2 = contact
 * is supported and not detected, so the value is not a reading). Bit 3:
 * energy expended follows. Bit 4: RR intervals follow. Both come after the
 * value and are ignored. A packet shorter than its flags claim is dropped.
 */
export function parseHeartRate(view: DataView): number | null {
  if (view.byteLength < 2) return null
  const flags = view.getUint8(0)
  const wide = (flags & 0x01) !== 0
  if (wide && view.byteLength < 3) return null
  if (((flags >> 1) & 0x03) === 2) return null
  const bpm = wide ? view.getUint16(1, true) : view.getUint8(1)
  return isHeartRate(bpm) ? bpm : null
}
