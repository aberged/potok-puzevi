// Every number the game is tuned with. Lengths are in pixels unless the name
// says units (1/256 px), and times in ticks of the simulation (60 a second).
// Changing any of them changes how recorded turns play out, so a game played
// with one set of numbers must be replayed with the same set.

export const TICKS_PER_SECOND = 60;

// --- The world ---
export const WORLD_W = 1600;
export const WORLD_H = 800;
/** The creek's surface: a snail whose middle goes below it drowns. */
export const WATER_Y = 740;

// --- Turns ---
/** How long a player may act before firing: 45 s. */
export const TURN_TICKS = 45 * TICKS_PER_SECOND;
/** After firing, the snail may still crawl away for 3 s. */
export const RETREAT_TICKS = 3 * TICKS_PER_SECOND;
/** After the input, everything settles for at most 20 s. */
export const SETTLE_CAP_TICKS = 20 * TICKS_PER_SECOND;

// --- Snails ---
export const SNAIL_R = 6;
export const SNAIL_HP = 100;
/** A snail crawls one pixel every this many ticks (30 px/s). */
export const WALK_EVERY = 2;
/** The highest step a crawling snail climbs. */
export const CLIMB = 5;
export const GRAVITY = 38;
export const MAX_FALL = 12 * 256;
export const JUMP_VX = 300;
export const JUMP_VY = -760;
/** A landing faster than this hurts. */
export const SAFE_LANDING = 5 * 256;
/** Units of speed above SAFE_LANDING per point of damage. */
export const FALL_DAMAGE_PER = 40;
export const AIM_MIN = -80;
export const AIM_MAX = 85;
export const AIM_START = 30;

// --- Weapons ---
/** Holding fire for this many ticks gives full power. */
export const CHARGE_TICKS = 60;
export const MAX_SHOT_SPEED = 12 * 256;
export const MIN_SHOT_SPEED = 2 * 256;
/** The wind pushes a rocket by up to this many units per tick, every tick. */
export const WIND_MAX = 10;
/** A shooter's own rocket passes through them for this long. */
export const OWN_SHOT_GRACE = 12;
/** A projectile this long in the air is lost. */
export const PROJECTILE_MAX_AGE = 20 * TICKS_PER_SECOND;
export const FUSE_MIN = 1;
export const FUSE_MAX = 5;
export const FUSE_START = 3;
