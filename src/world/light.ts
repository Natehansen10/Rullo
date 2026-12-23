/** The light of the riding world. The names only: the world itself is loaded when it is first shown. */
export const LIGHT_NAMES = ['golden', 'midday', 'dusk'] as const
export type Light = (typeof LIGHT_NAMES)[number]
export const LIGHT_LABEL: Record<Light, string> = { golden: 'Golden', midday: 'Midday', dusk: 'Dusk' }
