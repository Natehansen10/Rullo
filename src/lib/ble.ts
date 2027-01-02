/**
 * Web Bluetooth trainer connection: FTMS first, Cycling Power as fallback.
 *
 * The device object is kept in memory, so reconnects (and a second ride in the
 * same tab) skip the browser's device list. After a page reload the trainer
 * that connected last time is asked for again without the list where the
 * browser allows it (`pairing.ts`); elsewhere the list opens.
 * Reconnect loop pattern informed by Croissant Ride ble.ts (Apache-2.0). No code copied.
 */
import { CRR, ERG_RELEASE_W, RECONNECT_INTERVAL_MS, RECONNECT_MAX_TRIES, RECONNECT_SLOW_INTERVAL_MS } from '../config'
import { CYCLING_POWER_MEASUREMENT, CYCLING_POWER_SERVICE, CyclingPowerParser } from './cyclingPower'
import {
  CONTROL_POINT,
  ControlPointError,
  DEFAULT_RESISTANCE_RANGE,
  encodePower,
  encodeResistance,
  encodeSimulation,
  FTMS_SERVICE,
  FtmsControlPoint,
  INDOOR_BIKE_DATA,
  OP_REQUEST_CONTROL,
  OP_RESET,
  OP_SET_SIMULATION,
  OP_SET_TARGET_POWER,
  OP_SET_TARGET_RESISTANCE,
  parseIndoorBikeData,
  parseResistanceRange,
  percentToLevel,
  RESULT_CONTROL_NOT_PERMITTED,
  RESULT_INVALID_PARAMETER,
  RESULT_NOT_SUPPORTED,
  SUPPORTED_RESISTANCE_RANGE,
  type ResistanceRange,
} from './ftms'
import { HEART_RATE_MEASUREMENT, HEART_RATE_SERVICE, parseHeartRate } from './heartRatePacket'
import { NoDevicePicked, pickDevice, rememberDevice, rememberedDevice, skipRemembered, waitUntilSeen } from './pairing'
import type { ControlResult, Trainer, TrainerHandlers } from './types'

export const GATT_CONNECT_TIMEOUT_MS = 10000
/** Looking for a heart rate sensor on the trainer may hold up its connect by this much at most. */
const BRIDGE_TIMEOUT_MS = 2000
/** Opening the control point: how long one try may take, and the wait before the second. */
const CONTROL_START_TIMEOUT_MS = 5000
const CONTROL_START_RETRY_MS = 500
/** Shown when a connected trainer dropped and the reconnect attempts ran out. */
export const TRAINER_LOST_MESSAGE = 'Lost the trainer. Check that it has power, then connect again.'

/** Shown when the trainer remembered from last time did not answer. The next Connect opens the device list. */
export const TRAINER_NOT_FOUND_MESSAGE =
  'Could not find your trainer. Spin the pedals to wake it, then press Connect and pick it from the list.'

let device: BluetoothDevice | null = null

/** True when the next connect will open the browser's device list: no trainer in memory and none the browser can hand back. */
export async function trainerNeedsList(): Promise<boolean> {
  return !device && !(await rememberedDevice('trainer'))
}

/** True when this is the device the trainer connection uses. */
export function isTrainerDevice(d: BluetoothDevice): boolean {
  return !!device && device.id === d.id
}

export function bluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out')), ms)
    p.then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      (e) => {
        clearTimeout(timer)
        reject(e)
      },
    )
  })
}

export function createBleTrainer(h: TrainerHandlers): Trainer {
  let userClosed = false
  let generation = 0
  let controlPoint: FtmsControlPoint | null = null
  let resistanceRange: ResistanceRange = DEFAULT_RESISTANCE_RANGE
  let resistanceFormat: 'sint16' | 'uint8' = 'sint16'
  let formatSettled = false
  const cps = new CyclingPowerParser()

  const onDisconnected = () => {
    controlPoint?.stop()
    controlPoint = null
    if (userClosed) {
      h.onStatus({ kind: 'disconnected' })
      return
    }
    void reconnectLoop(++generation)
  }

  /**
   * A sensor paired to the trainer itself (KICKR Bridge, set up in the Wahoo
   * app) comes through the trainer as a standard Heart Rate service. Most
   * trainers have none, and nothing here may fail the trainer's own connect.
   */
  async function listenForHeartRate(server: BluetoothRemoteGATTServer): Promise<void> {
    if (!h.onHeartRate) return
    try {
      await withTimeout(
        (async () => {
          const meas = await (await server.getPrimaryService(HEART_RATE_SERVICE)).getCharacteristic(HEART_RATE_MEASUREMENT)
          meas.removeEventListener('characteristicvaluechanged', onHeartRatePacket)
          meas.addEventListener('characteristicvaluechanged', onHeartRatePacket)
          await meas.startNotifications()
        })(),
        BRIDGE_TIMEOUT_MS,
      )
    } catch {
      // No sensor on this trainer, or the browser was not asked for the service. The Heart rate tile's own Connect still works.
    }
  }

  const onHeartRatePacket = (e: Event) => {
    const v = (e.target as BluetoothRemoteGATTCharacteristic).value
    const bpm = v ? parseHeartRate(v) : null
    if (bpm !== null) h.onHeartRate?.(Date.now(), bpm)
  }

  /**
   * Open the control point. A trainer that has just come back may refuse the
   * first time, and without this there is no ERG, hills or resistance until
   * the next connect: so twice. A trainer that has none is not asked again.
   */
  async function openControlPoint(ftms: BluetoothRemoteGATTService): Promise<FtmsControlPoint> {
    for (let attempt = 1; ; attempt++) {
      const cp = new FtmsControlPoint(await ftms.getCharacteristic(CONTROL_POINT))
      try {
        await withTimeout(cp.start(), CONTROL_START_TIMEOUT_MS)
        return cp
      } catch (err) {
        cp.stop()
        if (attempt === 2) throw err
        console.warn('FTMS control point, trying once more:', err)
        await sleep(CONTROL_START_RETRY_MS)
      }
    }
  }

  async function setup(): Promise<void> {
    if (!device?.gatt) throw new Error('No trainer selected')
    const server = await withTimeout(device.gatt.connect(), GATT_CONNECT_TIMEOUT_MS)

    let ftms: BluetoothRemoteGATTService | null = null
    try {
      ftms = await server.getPrimaryService(FTMS_SERVICE)
    } catch {
      ftms = null
    }

    if (ftms) {
      const data = await ftms.getCharacteristic(INDOOR_BIKE_DATA)
      data.addEventListener('characteristicvaluechanged', (e) => {
        const v = (e.target as BluetoothRemoteGATTCharacteristic).value
        if (!v || v.byteLength < 2) return
        const r = parseIndoorBikeData(v, Date.now())
        if (r.heartRateBpm !== undefined) h.onHeartRate?.(r.t, r.heartRateBpm)
        h.onReading(r)
      })
      await data.startNotifications()

      try {
        const range = parseResistanceRange(
          await (await ftms.getCharacteristic(SUPPORTED_RESISTANCE_RANGE)).readValue(),
        )
        if (range) resistanceRange = range
      } catch {
        resistanceRange = DEFAULT_RESISTANCE_RANGE
      }

      // Request Control, then Reset, then Request Control again (Reset releases
      // control). One write at a time, each waits for its reply.
      // Failure here is not fatal: live data still flows without control.
      try {
        const cp = await openControlPoint(ftms)
        controlPoint = cp
        await cp.send(OP_REQUEST_CONTROL)
        await cp.send(OP_RESET)
        await cp.send(OP_REQUEST_CONTROL)
      } catch (err) {
        console.warn('FTMS control point:', err)
      }
      // Before 'connected', so it never overlaps the first control command.
      await listenForHeartRate(server)
      // Dropped again meanwhile: another reconnect is already under way, and this one must not say it worked.
      if (!server.connected) throw new Error('The trainer dropped while connecting')
      h.onStatus({ kind: 'connected', protocol: 'FTMS' })
      return
    }

    const cpService = await server.getPrimaryService(CYCLING_POWER_SERVICE)
    const meas = await cpService.getCharacteristic(CYCLING_POWER_MEASUREMENT)
    cps.reset()
    meas.addEventListener('characteristicvaluechanged', (e) => {
      const v = (e.target as BluetoothRemoteGATTCharacteristic).value
      if (v && v.byteLength >= 4) h.onReading(cps.parse(v, Date.now()))
    })
    await meas.startNotifications()
    await listenForHeartRate(server)
    if (!server.connected) throw new Error('The trainer dropped while connecting')
    h.onStatus({ kind: 'connected', protocol: 'Cycling Power' })
  }

  async function reconnectLoop(gen: number): Promise<void> {
    for (let attempt = 1; attempt <= RECONNECT_MAX_TRIES || h.keepTrying?.(); attempt++) {
      if (gen !== generation || userClosed) return
      h.onStatus({ kind: 'reconnecting', attempt, max: RECONNECT_MAX_TRIES })
      await sleep(attempt <= RECONNECT_MAX_TRIES ? RECONNECT_INTERVAL_MS : RECONNECT_SLOW_INTERVAL_MS)
      if (gen !== generation || userClosed) return
      try {
        await setup()
        return
      } catch (err) {
        console.warn(`Reconnect attempt ${attempt} failed:`, err)
      }
    }
    if (gen === generation && !userClosed) {
      h.onStatus({ kind: 'failed', message: TRAINER_LOST_MESSAGE, lost: true })
    }
  }

  async function setTargetPower(watts: number): Promise<ControlResult> {
    const cp = controlPoint
    if (!cp) return 'unsupported'
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await cp.send(OP_SET_TARGET_POWER, encodePower(watts))
        return 'ok'
      } catch (err) {
        const code = err instanceof ControlPointError ? err.code : undefined
        if (code === RESULT_NOT_SUPPORTED) return 'unsupported'
        if (code === RESULT_CONTROL_NOT_PERMITTED && attempt === 0) {
          try {
            await cp.send(OP_REQUEST_CONTROL)
          } catch {
            return 'failed'
          }
          continue
        }
        console.warn('Set target power failed:', err)
        return 'failed'
      }
    }
    return 'failed'
  }

  async function setResistance(pct: number): Promise<ControlResult> {
    const cp = controlPoint
    if (!cp) return 'unsupported'
    const level = percentToLevel(pct, resistanceRange)
    const send = () => cp.send(OP_SET_TARGET_RESISTANCE, encodeResistance(level, resistanceFormat))
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await send()
        formatSettled = true
        return 'ok'
      } catch (err) {
        const code = err instanceof ControlPointError ? err.code : undefined
        if (code === RESULT_NOT_SUPPORTED) return 'unsupported'
        if (code === RESULT_INVALID_PARAMETER && !formatSettled && resistanceFormat === 'sint16') {
          resistanceFormat = 'uint8'
          continue
        }
        if (code === RESULT_CONTROL_NOT_PERMITTED) {
          try {
            await cp.send(OP_REQUEST_CONTROL)
          } catch {
            return 'failed'
          }
          continue
        }
        console.warn('Set resistance failed:', err)
        return 'failed'
      }
    }
    return 'failed'
  }

  async function setGrade(gradePct: number, cwKgPerM: number): Promise<ControlResult> {
    const cp = controlPoint
    if (!cp) return 'unsupported'
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await cp.send(OP_SET_SIMULATION, encodeSimulation(gradePct, CRR, cwKgPerM))
        return 'ok'
      } catch (err) {
        const code = err instanceof ControlPointError ? err.code : undefined
        if (code === RESULT_NOT_SUPPORTED) return 'unsupported'
        if (code === RESULT_CONTROL_NOT_PERMITTED && attempt === 0) {
          try {
            await cp.send(OP_REQUEST_CONTROL)
          } catch {
            return 'failed'
          }
          continue
        }
        console.warn('Set grade failed:', err)
        return 'failed'
      }
    }
    return 'failed'
  }

  /**
   * ERG released. Two steps, so the pedals are light whichever one the trainer takes:
   * 1. A low ERG target. This stays in ERG, which trainers accept at a standstill.
   * 2. Minimum resistance level, which leaves ERG. A Kickr Core 2 has been
   *    reported to answer "operation failed" to this while the flywheel is
   *    nearly stopped; then step 1 still holds, and 'failed' asks for a retry.
   */
  async function release(): Promise<ControlResult> {
    const low = await setTargetPower(ERG_RELEASE_W)
    const level = await setResistance(0)
    if (level === 'ok') return 'ok'
    if (level === 'unsupported') return low === 'ok' ? 'ok' : low
    return 'failed'
  }

  return {
    async connect() {
      userClosed = false
      generation++
      h.onStatus({ kind: 'connecting' })
      /** This attempt is for the trainer from last time, with no device list. */
      let remembered = false
      try {
        if (!device) {
          device = await rememberedDevice('trainer')
          remembered = !!device
        }
        if (!device) {
          device = await pickDevice({
            filters: [{ services: [FTMS_SERVICE] }, { services: [CYCLING_POWER_SERVICE] }],
            optionalServices: [FTMS_SERVICE, CYCLING_POWER_SERVICE, HEART_RATE_SERVICE],
          })
        }
        device.removeEventListener('gattserverdisconnected', onDisconnected)
        device.addEventListener('gattserverdisconnected', onDisconnected)
        if (remembered) await waitUntilSeen(device)
        await setup()
        rememberDevice('trainer', device.id)
      } catch (err) {
        if (err instanceof NoDevicePicked) {
          // The rider closed the list, or the browser could not open it and says why.
          h.onStatus(err.told ? { kind: 'failed', message: err.told } : { kind: 'disconnected' })
          return
        }
        if (remembered) {
          // Asleep, out of range or held by another app. Let go of it, so the next press opens the list.
          console.warn('Remembered trainer did not connect:', err)
          userClosed = true
          device?.removeEventListener('gattserverdisconnected', onDisconnected)
          device?.gatt?.disconnect()
          device = null
          skipRemembered('trainer')
          h.onStatus({ kind: 'failed', message: TRAINER_NOT_FOUND_MESSAGE })
          return
        }
        console.warn('Connect failed:', err)
        userClosed = true
        device?.gatt?.disconnect()
        h.onStatus({
          kind: 'failed',
          message:
            'Could not connect. Close the Wahoo app (and Zwift) on your phone and computer, then try again.',
        })
      }
    },
    setTargetPower,
    setResistance,
    setGrade,
    release,
    disconnect() {
      userClosed = true
      generation++
      controlPoint?.stop()
      controlPoint = null
      const wasConnected = !!device?.gatt?.connected
      // Also when it is not connected: a try still under way would otherwise take the trainer once it wakes, with no ride on.
      device?.gatt?.disconnect()
      if (!wasConnected) h.onStatus({ kind: 'disconnected' })
    },
  }
}
