// constants.js — every tuning number and pitch measurement for Harbor Cup.
// One place for geometry, colours and physics so the rest of the game reads
// as rules, not magic numbers.

export const CANVAS_W = 1280;
export const CANVAS_H = 720;

// The pitch sits inside the stands; the whole pitch is always on screen.
export const PITCH = {
  left: 110,
  top: 92,
  right: 1170,
  bottom: 628,
};
PITCH.w = PITCH.right - PITCH.left;
PITCH.h = PITCH.bottom - PITCH.top;
PITCH.cx = (PITCH.left + PITCH.right) / 2;
PITCH.cy = (PITCH.top + PITCH.bottom) / 2;

// Goal mouths: centred on each end line, with a shallow net drawn outside.
export const GOAL = {
  mouthHalf: 70, // half-height of the mouth
  depth: 26, // how far the net sticks out past the line
  postRadius: 5,
};

// Match shape: two halves, each 60 real seconds, shown as 45:00 on the clock.
export const HALF_SECONDS = 60;
export const DISPLAY_MINUTES_PER_HALF = 45;
export const GOAL_CELEBRATION_SECONDS = 2.6;
export const HALFTIME_SECONDS = 3.0;
export const KICKOFF_PAUSE_SECONDS = 0.9;

// Goal highlight: the first second after a goal plays in slow motion, then
// the scorer runs to the corner flag to celebrate.
export const SLOWMO_SECONDS = 1.0; // real seconds of slow motion after a goal
export const SLOWMO_SCALE = 0.35; // time scale during the slow-motion beat
export const CELEBRATION_ARRIVE_SECONDS = 1.2; // game seconds before arms go up

// Set pieces: the taker has this long before an AI taker kicks automatically.
export const SETPIECE_AUTO_SECONDS = 1.2;

// Players and ball.
export const PLAYER_RADIUS = 12;
export const BALL_RADIUS = 8;
export const WALK_SPEED = 168; // px per second
export const SPRINT_SPEED = 238;
export const DRIBBLE_SPEED = 158;
export const ACCEL = 1400; // px/s^2, how fast a player reaches target speed
export const STAMINA_MAX = 100;
export const STAMINA_SPRINT_DRAIN = 26; // per second while sprinting
export const STAMINA_PRESS_DRAIN = 18; // per second while pressing (AI)
export const STAMINA_REGEN = 9; // per second while neither sprinting nor pressing
export const STAMINA_TIRED_BELOW = 25; // below this a player runs slower
export const TIRED_SPEED_FACTOR = 0.72;

// Ball physics.
export const BALL_FRICTION = 1.35; // ground drag, per second (exponential)
export const BALL_AIR_FRICTION = 0.55;
export const BALL_RESTITUTION = 0.62; // bounce off the walls and posts
export const BALL_GRAVITY = 980; // px/s^2 pulling ball height (z) back down
export const BALL_PICKUP_SPEED = 300; // a loose ball faster than this cannot be trapped
export const BALL_CONTROL_RADIUS = 20; // how close a player must be to own it

// Passing and shooting.
export const PASS_SPEED = 400;
export const THROUGH_SPEED = 520;
export const PASS_LEAD_SECONDS = 0.45; // passes aim where the receiver will be
export const SHOT_CHARGE_SECONDS = 0.7; // hold to reach full power
export const SHOT_MIN_SPEED = 520;
export const SHOT_MAX_SPEED = 800;
export const SHOT_MIN_HEIGHT_SPEED = 240; // upward z speed at full charge
export const SHOT_RANGE = 330; // AI starts thinking about shooting inside this
export const TACKLE_RANGE = 30;
export const TACKLE_COOLDOWN = 0.55;
export const TACKLE_LUNGE_SPEED = 420;
export const FIRST_TOUCH_GRACE_SECONDS = 0.9; // a player who just trapped the ball cannot be tackled yet

// Goalkeeper.
export const KEEPER_LINE_OFFSET = 26; // how far off his line the keeper stands
export const KEEPER_RUSH_DISTANCE = 150; // loose ball inside this: keeper comes out
export const KEEPER_DIVE_SPEED = 560;
export const KEEPER_DIVE_SECONDS = 0.42;

// AI pacing: imperfect on purpose — reaction delays keep the game beatable.
export const AI_DECIDE_SECONDS = 0.22; // how often the on-ball AI re-decides
export const AI_PASS_CHANCE = 0.62;
export const AI_SHOOT_PROBABILITY = 0.35; // per decision, when in range and on target
export const AI_PRESS_REACT_SECONDS = 0.35; // delay before the presser commits

// Colours.
export const COLOURS = {
  grassLight: '#3f9e4d',
  grassDark: '#378a44',
  line: 'rgba(255,255,255,0.92)',
  stand: '#1d2b3a',
  standEdge: '#2c4258',
  crowdA: '#e8b64c',
  crowdB: '#d95f4b',
  crowdC: '#5b8fd6',
  crowdD: '#e8e4da',
  shadow: 'rgba(0,0,0,0.30)',
  ball: '#f8f8f2',
  ballMark: '#22242a',
  hudBar: 'rgba(8,18,30,0.82)',
  hudText: '#ffffff',
  accent: '#ffd23f',
};
