/** A partial reading from the trainer. Fields are present only when the packet carried them. */
export interface TrainerReading {
  /** Wall-clock time the reading arrived (ms since epoch). */
  t: number
  powerW?: number
  cadenceRpm?: number
  /** Speed as reported by the trainer. Not shown; speed is calculated from power. */
  trainerSpeedKph?: number
  /** Heart rate from a sensor paired to the trainer, when its packets carry one. */
  heartRateBpm?: number
}

export type ConnectionStatus =
  | { kind: 'disconnected' }
  | { kind: 'connecting' }
  | { kind: 'connected'; protocol: 'FTMS' | 'Cycling Power' | 'Fake' }
  /** `attempt` goes past `max` only while a ride is on (see `keepTrying`). */
  | { kind: 'reconnecting'; attempt: number; max: number }
  /**
   * `lost` is set when a trainer that was connected dropped and the reconnect
   * attempts ran out. Without it, the connection never came up (pairing failed).
   */
  | { kind: 'failed'; message: string; lost?: boolean }

export interface TrainerHandlers {
  onReading: (r: TrainerReading) => void
  onStatus: (s: ConnectionStatus) => void
  /** Heart rate from a sensor paired to the trainer itself (KICKR Bridge), over the trainer's connection. */
  onHeartRate?: (t: number, bpm: number) => void
  /** True while a ride is on: a trainer that dropped is then looked for until it is back, not only `RECONNECT_MAX_TRIES` times. */
  keepTrying?: () => boolean
}

/** Result of a trainer control command (resistance or ERG target). */
export type ControlResult = 'ok' | 'unsupported' | 'failed'

export interface Trainer {
  /** Must be called from a user gesture the first time (device picker). */
  connect(): Promise<void>
  /** User-initiated disconnect. Stops any reconnect loop. */
  disconnect(): void
  /** Set resistance as 0 to 100% of the trainer's range. Only call while connected. */
  setResistance(pct: number): Promise<ControlResult>
  /** ERG: hold this power in watts. Only call while connected. */
  setTargetPower(watts: number): Promise<ControlResult>
  /** Simulation: ride this road grade in %, with this wind resistance coefficient (kg/m). Only call while connected. */
  setGrade(gradePct: number, cwKgPerM: number): Promise<ControlResult>
  /**
   * ERG released: make the pedals as light as the trainer can. 'failed' means
   * it is not fully released yet and the call is worth repeating.
   */
  release(): Promise<ControlResult>
}
