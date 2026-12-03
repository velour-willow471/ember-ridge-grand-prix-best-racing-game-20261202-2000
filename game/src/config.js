// config.js — every constant Ember Ridge Grand Prix tunes by, in one place.
// World units are "track units"; the render module maps the world onto the canvas.

export const VIEW = { width: 1280, height: 720 };
export const WORLD = { width: 1920, height: 1200 };

export const RACE = {
  laps: 3,
  carCount: 6, // the player plus five rivals
  countdownSeconds: 3.2,
  finishHoldSeconds: 4,
};

// The circuit: a closed loop of control points driven clockwise on screen — east along the
// start straight at the bottom, up the right side, west over the ridge top, down the left.
// halfWidth is the drivable half-width of the road at that point; it breathes a little so
// some corners are generous and the two hairpins pinch.
export const TRACK_POINTS = [
  { x: 700, y: 905, halfWidth: 56 },
  { x: 1120, y: 895, halfWidth: 56 },
  { x: 1470, y: 800, halfWidth: 52 },
  { x: 1640, y: 560, halfWidth: 48 },
  { x: 1520, y: 330, halfWidth: 46 },
  { x: 1230, y: 285, halfWidth: 50 },
  { x: 1080, y: 430, halfWidth: 44 },
  { x: 880, y: 300, halfWidth: 50 },
  { x: 560, y: 265, halfWidth: 52 },
  { x: 330, y: 400, halfWidth: 48 },
  { x: 265, y: 640, halfWidth: 46 },
  { x: 420, y: 830, halfWidth: 52 },
];

export const TRACK_STYLE = {
  asphalt: '#47423e',
  asphaltEdge: '#332f2b',
  kerbRed: '#b3402e',
  kerbCream: '#e8ddc8',
  dirt: '#6e4a30',
  dirtDark: '#59391f',
  rock: '#7a6a5c',
  ember: '#ff7a26',
  linePaint: '#e8e2d4',
};

// The field. Each car has its own silhouette style, paint and pace so the pack reads at a
// glance and drives a little differently. The first entry is the player's car.
export const CAR_ROSTER = [
  { name: 'YOU', team: 'Ember Works', style: 'wedge', body: '#e8542f', trim: '#ffd9c2', topSpeed: 336, accel: 262, grip: 9.5 },
  { name: 'Vex Marlowe', team: 'Marlowe GP', style: 'longnose', body: '#2f6fd0', trim: '#d7e7ff', topSpeed: 342, accel: 252, grip: 9.0 },
  { name: 'Ines Kato', team: 'Kato Racing', style: 'wedge', body: '#f2b134', trim: '#4a3205', topSpeed: 330, accel: 270, grip: 9.8 },
  { name: 'Rurik Solberg', team: 'Nordlys', style: 'boxy', body: '#3fae6a', trim: '#e4ffee', topSpeed: 326, accel: 258, grip: 10.2 },
  { name: 'Tama Okafor', team: 'Okafor Speed', style: 'longnose', body: '#8b4fd8', trim: '#ecdfff', topSpeed: 338, accel: 248, grip: 9.2 },
  { name: 'Petra Lindqvist', team: 'Lindqvist AB', style: 'boxy', body: '#e8e4da', trim: '#333333', topSpeed: 322, accel: 266, grip: 10.4 },
];

export const CAR_SIZE = { length: 38, width: 19 };

// Display speed: world units per second scaled to a believable km/h figure.
export const SPEED_DISPLAY = 0.58;

// Physics tuning shared by every car (per-car numbers live in CAR_ROSTER).
export const PHYSICS = {
  brake: 430,
  reverseTopSpeed: 92,
  rollingDrag: 0.32, // fraction of speed shed per second with no throttle
  airDrag: 0.00042, // quadratic drag coefficient
  steerRate: 2.7, // rad/s at full lock and full authority
  steerAuthoritySpeed: 130, // speed where the steering reaches full authority
  lateralGrip: 7.5, // how fast sideways slide is killed, per second (scaled by car grip)
  driftGripFactor: 0.24, // grip multiplier while the handbrake is held
  driftSteerFactor: 1.45,
  offTrackTopSpeed: 128,
  offTrackDrag: 1.9,
  barrierDepth: 96, // how far past the road edge the rock barrier sits
  scrapeSlowdown: 0.55, // speed kept per second of barrier scrape
};

export const AI_TUNING = {
  lookaheadBase: 46,
  lookaheadPerSpeed: 0.42,
  lateralAccelMax: 560, // cornering budget the AI plans with
  throttleBrakeMargin: 26,
  rubberBandGap: 620, // progress gap where the rubber band reaches full stretch
  rubberBandStrength: 0.055, // top-speed swing, each way
  avoidRadius: 54,
};
