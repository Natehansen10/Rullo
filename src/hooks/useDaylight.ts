import { useSyncExternalStore } from 'react'
import { dayOrNight, onDaylight } from '../lib/daylight'

/** Day or night where the rider is, for the pictures. Changes by itself at dusk and dawn. */
export const useDaylight = () => useSyncExternalStore(onDaylight, dayOrNight)
