/**
 * App constants. Units here are lb and miles where a person reads them.
 * physics.ts converts to SI internally.
 */

/** Rider profile defaults. The rider edits these in the Profile panel (src/lib/profile.ts). */
export const DEFAULT_RIDER_WEIGHT_LB = 185
export const DEFAULT_BIKE_WEIGHT_LB = 18
/**
 * Starting FTP until a ramp test sets it. Zwift lists 249 W, but the best
 * 20 minutes on record is 222 W (about 211 W FTP), so this sits between.
 */
export const DEFAULT_FTP_W = 220

export const POSITIONS = ['hoods', 'drops', 'aero'] as const
export type Position = (typeof POSITIONS)[number]
export const DEFAULT_POSITION: Position = 'hoods'

/**
 * Drag area (m^2) by riding position, for a tall rider (6'3").
 * Typical road range is 0.28 (drops) to 0.40 (upright); aero bars 0.24 to 0.28.
 */
export const CDA_BY_POSITION: Record<Position, number> = { hoods: 0.34, drops: 0.3, aero: 0.26 }
/** Rolling resistance coefficient, good road tires on smooth asphalt. */
export const CRR = 0.004
/** Air density at sea level, 20 C (kg/m^3). */
export const AIR_DENSITY = 1.204
/** Share of trainer power that would reach the road. */
export const DRIVETRAIN_EFFICIENCY = 0.976

/**
 * How much of the rider's mass resists a change of speed. On the road it is
 * all of it, and speed takes close to a minute to settle after a power change.
 * Indoors that reads as lag, so only this share counts: speed settles in a
 * few seconds, like the flywheel does. Steady speed for a given power is not
 * affected (inertia only matters while speed is changing).
 */
export const INERTIA_SHARE = 0.15
/** With no power, speed runs down to 0 in this long, like the flywheel does when the rider stops. */
export const COAST_DOWN_S = 4
/**
 * On a course, a descent at least this steep (rise / run) carries a rider who
 * stops pedaling: speed eases to what the hill alone gives, and the ride does
 * not pause while it rolls. Gentler than this, stopping is stopping. A 1%
 * descent rolls at about 11 mph.
 */
export const COAST_GRADE = -0.01

/** No data for this long means the numbers are stale. */
export const STALE_AFTER_MS = 3000
/**
 * No heart rate reading for this long: the Heart rate tile grays out. The ride is never paused for it.
 * A strap reads every second, but a watch behind a relay app can take 4 to 6 seconds
 * between readings, so both limits leave room for that.
 */
export const HR_STALE_AFTER_MS = 7000
/**
 * A recorded second gets a heart rate only if a reading arrived within this
 * long before it. An older value never goes into the file.
 */
export const HR_FRESH_MS = 7000
/** Reconnect cadence and limit after an unexpected disconnect. */
export const RECONNECT_INTERVAL_MS = 2000
export const RECONNECT_MAX_TRIES = 30
/** Past that many, while a ride is on, the trainer is looked for this often instead, for as long as the ride lasts. */
export const RECONNECT_SLOW_INTERVAL_MS = 5000
/** Gaps between samples longer than this add no distance. */
export const MAX_SAMPLE_GAP_MS = 3000
/** Auto-pause: power and cadence both 0 for this long. The first reading with either above 0 resumes. */
export const AUTO_PAUSE_AFTER_MS = 3000
/** Timeout for one FTMS control point write to get its reply. */
export const CONTROL_POINT_TIMEOUT_MS = 3000

/** Power smoothing windows (seconds) and the default. */
export const SMOOTHING_OPTIONS = [1, 3, 10] as const
export type SmoothingSeconds = (typeof SMOOTHING_OPTIONS)[number]
export const DEFAULT_SMOOTHING: SmoothingSeconds = 3

/** Manual resistance, as % of the trainer's range. Steps: arrows 1, + / - 5, Shift+arrows 10. */
export const RESISTANCE_STEPS_PCT = [1, 5, 10] as const
export const DEFAULT_RESISTANCE_PCT = 20

/** ERG mode: target watts. Steps: arrows 1, + / - 5, Shift+arrows 10. */
export const ERG_STEPS_W = [1, 5, 10] as const
export const ERG_MIN_W = 25
export const ERG_MAX_W = 1500
/** First-time ERG target, as a share of FTP. */
export const DEFAULT_ERG_FTP_SHARE = 0.65

/** Low-cadence release: ERG lets go below this cadence held this long, re-engages at the resume cadence. */
export const ERG_RELEASE_RPM = 50
export const ERG_RELEASE_AFTER_MS = 3000
export const ERG_RESUME_RPM = 60
/**
 * A rider below this cadence has clearly stopped: release after 1 s, not 3,
 * so the brake lets go while the flywheel is still turning.
 */
export const ERG_STOPPED_RPM = 20
export const ERG_STOPPED_AFTER_MS = 1000
/** Re-engage only after the resume cadence has held this long, so one stray cadence reading can't slam the load on. */
export const ERG_RESUME_AFTER_MS = 1000
/**
 * Soft start: when ERG engages, the target ramps from about the rider's
 * current power to the real target over this long. 6 s is long enough for the
 * flywheel to be up to speed before the full load arrives, and short enough
 * to cost little of an interval. (Wahoo's own ERG Easy Ramp takes 10 to 15 s.)
 */
export const ERG_SOFT_START_MS = 6000
/** While released the trainer is also given this ERG target, so it is light even if it refuses to leave ERG. */
export const ERG_RELEASE_W = 25
/** A control command the trainer refused is sent again after this long. */
export const CONTROL_RETRY_MS = 2000

/**
 * Grade mode: on a course with no workout, the trainer follows the hills
 * (FTMS simulation). The grade sent is the course grade times the feel,
 * smoothed over GRADE_SMOOTH_S and held inside what a Kickr Core can do
 * (it cannot simulate a descent, so those ride as flat).
 * Feel steps: arrows 1, + / - 5, Shift+arrows 10.
 */
export const GRADE_FEEL_STEPS_PCT = [1, 5, 10] as const
export const DEFAULT_GRADE_FEEL_PCT = 50
export const GRADE_SMOOTH_S = 2
export const GRADE_MIN_PCT = 0
export const GRADE_MAX_PCT = 16
/** The trainer gets a new grade at most this often. */
export const GRADE_SEND_EVERY_MS = 1000

/** Workout intensity, % of every workout target. Steps: arrows 1, + / - 5, Shift+arrows 10. */
export const INTENSITY_STEPS_PCT = [1, 5, 10] as const
export const INTENSITY_MIN_PCT = 50
export const INTENSITY_MAX_PCT = 150

/**
 * Motion (see "Motion" in DESIGN.md; durations are tokens in src/styles/tokens.css).
 * First data: Power, Cadence and Speed enter this far apart when their first readings land.
 */
export const FIRST_DATA_STAGGER_MS = 40
/** Zone chip on the Power tile: the zone shown changes only after power has been out of it for this long, so it never flickers at an edge. */
export const ZONE_HOLD_S = 2
/**
 * Zone color on live power: the Power tile's number takes the color of the
 * zone its chip shows, and each second of the power trace takes the color of
 * its own zone. A matter of taste that Nate may reverse (he asked for it on
 * Nov 24, 2026): set this to false and the number and the line are Olive
 * again, as before. The zone chip is the same either way. See docs/zone-color.md.
 */
export const POWER_ZONE_COLOR = true
/**
 * Glide (the workout playhead and the course dot). A position only changes when
 * a reading arrives, about once a second from a trainer, so a glide takes as
 * long as the last gap between two changes: at least one snapshot (TICK_MS in
 * src/lib/ride.ts) and at most this. Set it to 250 to glide for one snapshot only.
 */
export const GLIDE_MAX_MS = 1200
/** A forward move bigger than this share of the track's width snaps: it is a jump, not riding. */
export const GLIDE_JUMP_SHARE = 0.02
/** Interval heads-up: the next block in the workout strip is outlined for the last seconds of an interval. */
export const INTERVAL_HEADS_UP_S = 5

/**
 * Power trace: the line of recent power in the Power tile (src/lib/powerTrace.ts,
 * the PowerTrace component). It shows this many seconds, one point a second,
 * newest at the right edge. Kept in memory only.
 */
export const POWER_TRACE_WINDOW_S = 180
/** The trace only takes space the Power tile has free. With less than this (in px) it is not drawn at all. */
export const POWER_TRACE_MIN_HEIGHT_PX = 48
/**
 * The trace's scale runs from 0 to a top that leaves room above the rider's
 * FTP (this share of it) and above the highest power or target in the window
 * (this much headroom), rounded up to a whole step. So it moves rarely, and
 * only by a step.
 */
export const POWER_TRACE_FTP_SHARE = 1.2
export const POWER_TRACE_HEADROOM = 1.1
export const POWER_TRACE_SCALE_STEP_W = 50

/**
 * Where a person writes about their account or their data, shown on the
 * privacy page (`#/privacy`). An email address or a web page. Empty: the page
 * says to ask whoever runs this copy of Rullo. Set before opening sign-up to
 * other people (docs/accounts.md).
 */
// Nate, Dec 28, 2026: Rullo's own Gmail, until there is an address at a Rullo domain.
export const PRIVACY_CONTACT = 'rullo.trainer@gmail.com'
