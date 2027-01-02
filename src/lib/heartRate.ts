/**
 * Heart rate sensor over the standard Bluetooth Heart Rate service (0x180D),
 * Heart Rate Measurement (0x2A37, notify). Written from the Bluetooth SIG
 * Heart Rate Service 1.0 spec. Any strap, armband or watch relay app that
 * shows up as a standard sensor works the same way.
 *
 * This is a second device, separate from the trainer: its own picker, its own
 * connection and its own reconnect loop (same pattern as ble.ts). Nothing here
 * touches the trainer.
 */
import { RECONNECT_INTERVAL_MS, RECONNECT_MAX_TRIES } from '../config'
import { GATT_CONNECT_TIMEOUT_MS, isTrainerDevice, sleep, withTimeout } from './ble'
import { FTMS_SERVICE } from './ftms'
import { HEART_RATE_MEASUREMENT, HEART_RATE_SERVICE, parseHeartRate } from './heartRatePacket'
import { NoDevicePicked, pickDevice, rememberDevice, rememberedDevice, skipRemembered, waitUntilSeen } from './pairing'

const HEART_RATE_FAILED_MESSAGE =
  'Could not connect the heart rate sensor. Check that it is on, or that your watch is broadcasting, and that no other app is using it. Then press Retry.'

export type HeartRateStatus = 'off' | 'connecting' | 'connected' | 'reconnecting' | 'failed'

export interface HeartRateHandlers {
  onBpm: (t: number, bpm: number) => void
  /** `message`: why a connect the rider asked for failed, in words for them. */
  onStatus: (s: HeartRateStatus, message?: string) => void
}

export interface HeartRateSensor {
  /** Must be called from a click the first time (device picker). */
  connect(): Promise<void>
  /** Rider-initiated. Stops any reconnect loop. */
  disconnect(): void
}

/**
 * Kept in memory so a reconnect, or a second connect in the same tab, skips the
 * browser's device list. After a reload the sensor from last time is asked for
 * again without the list where the browser allows it (`pairing.ts`).
 */
let device: BluetoothDevice | null = null

/** True when the next connect will open the browser's device list. */
export async function heartRateNeedsList(): Promise<boolean> {
  return !device && !(await rememberedDevice('heartRate'))
}

export function createBleHeartRate(h: HeartRateHandlers): HeartRateSensor {
  let userClosed = true
  let generation = 0

  const onDisconnected = () => {
    if (userClosed) {
      h.onStatus('off')
      return
    }
    void reconnectLoop(++generation)
  }

  async function setup(): Promise<void> {
    if (!device?.gatt) throw new Error('No heart rate sensor selected')
    const server = await withTimeout(device.gatt.connect(), GATT_CONNECT_TIMEOUT_MS)
    const service = await server.getPrimaryService(HEART_RATE_SERVICE)
    const meas = await service.getCharacteristic(HEART_RATE_MEASUREMENT)
    meas.addEventListener('characteristicvaluechanged', (e) => {
      const v = (e.target as BluetoothRemoteGATTCharacteristic).value
      const bpm = v ? parseHeartRate(v) : null
      if (bpm !== null) h.onBpm(Date.now(), bpm)
    })
    await meas.startNotifications()
    h.onStatus('connected')
  }

  async function reconnectLoop(gen: number): Promise<void> {
    for (let attempt = 1; attempt <= RECONNECT_MAX_TRIES; attempt++) {
      if (gen !== generation || userClosed) return
      h.onStatus('reconnecting')
      await sleep(RECONNECT_INTERVAL_MS)
      if (gen !== generation || userClosed) return
      try {
        await setup()
        return
      } catch (err) {
        console.warn(`Heart rate reconnect attempt ${attempt} failed:`, err)
      }
    }
    if (gen === generation && !userClosed) {
      userClosed = true
      h.onStatus('failed')
    }
  }

  return {
    async connect() {
      userClosed = false
      generation++
      h.onStatus('connecting')
      /** This attempt is for the sensor from last time, with no device list. */
      let remembered = false
      try {
        if (!device) {
          device = await rememberedDevice('heartRate')
          remembered = !!device
        }
        if (!device) {
          // A trainer with a sensor paired to it offers heart rate too. ble.ts reads that, so leave trainers out of the list.
          // exclusionFilters is missing from the type package; a browser without it ignores it.
          const options: RequestDeviceOptions & { exclusionFilters: BluetoothLEScanFilter[] } = {
            filters: [{ services: [HEART_RATE_SERVICE] }],
            exclusionFilters: [{ services: [FTMS_SERVICE] }],
          }
          device = await pickDevice(options)
        }
        if (isTrainerDevice(device)) {
          // It is the trainer after all. Sharing its connection would let this tile's Disconnect drop the trainer.
          device = null
          userClosed = true
          h.onStatus('failed', 'That is your trainer. Pick your strap or watch in the list instead.')
          return
        }
        device.removeEventListener('gattserverdisconnected', onDisconnected)
        device.addEventListener('gattserverdisconnected', onDisconnected)
        if (remembered) await waitUntilSeen(device)
        await setup()
        rememberDevice('heartRate', device.id)
      } catch (err) {
        userClosed = true
        if (err instanceof NoDevicePicked) {
          // The rider closed the list, or the browser could not open it and says why.
          if (err.told) h.onStatus('failed', err.told)
          else h.onStatus('off')
          return
        }
        console.warn('Heart rate connect failed:', err)
        device?.removeEventListener('gattserverdisconnected', onDisconnected)
        if (device?.gatt?.connected) device.gatt.disconnect()
        // Pick again next time: the remembered device may be the wrong one, or gone.
        device = null
        skipRemembered('heartRate')
        h.onStatus('failed', HEART_RATE_FAILED_MESSAGE)
      }
    },
    disconnect() {
      userClosed = true
      generation++
      if (device?.gatt?.connected) device.gatt.disconnect()
      else h.onStatus('off')
    },
  }
}
