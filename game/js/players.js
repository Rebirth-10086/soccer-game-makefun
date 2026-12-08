// players.js — the players: state, movement, stamina and the shared steering
// that both the human-controlled player and the AI use.

import {
  ACCEL,
  BALL_CONTROL_RADIUS,
  DRIBBLE_SPEED,
  PITCH,
  PLAYER_RADIUS,
  SPRINT_SPEED,
  STAMINA_MAX,
  STAMINA_PRESS_DRAIN,
  STAMINA_REGEN,
  STAMINA_SPRINT_DRAIN,
  STAMINA_TIRED_BELOW,
  TIRED_SPEED_FACTOR,
  WALK_SPEED,
} from './constants.js';

export function createPlayer(team, spec, index) {
  return {
    team: team.id,
    teamRef: team,
    name: spec.name,
    number: spec.number,
    role: spec.role,
    index,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    // Facing angle in radians; 0 faces right (home attacks right in half 1).
    facing: team.id === 'home' ? 0 : Math.PI,
    stamina: STAMINA_MAX,
    // Steering target set each step by the human input or the AI.
    targetX: 0,
    targetY: 0,
    targetSpeed: 0,
    sprinting: false,
    pressing: false,
    // Tackle lunge state.
    tackleTimer: 0,
    tackleCooldown: 0,
    tackleX: 0,
    tackleY: 0,
    // Keeper dive state.
    diveTimer: 0,
    diveX: 0,
    diveY: 0,
    // Celebrating a goal: arms raised, bouncing by the corner flag.
    celebrating: false,
    // Has the ball glued to this player's feet right now.
    hasBall: false,
    // Game time when this player last trapped the ball (first-touch grace).
    trapTime: -10,
    // Current support-run destination, for the AI.
    runX: 0,
    runY: 0,
  };
}

/** Speed a player can reach right now: tired legs run slower. */
export function currentTopSpeed(player, sprinting) {
  let speed = sprinting ? SPRINT_SPEED : WALK_SPEED;
  if (player.stamina < STAMINA_TIRED_BELOW) speed *= TIRED_SPEED_FACTOR;
  return speed;
}

/** Drain or recover stamina for one step. */
export function updateStamina(player, dt) {
  if (player.sprinting) {
    player.stamina -= STAMINA_SPRINT_DRAIN * dt;
  } else if (player.pressing) {
    player.stamina -= STAMINA_PRESS_DRAIN * dt;
  } else {
    player.stamina += STAMINA_REGEN * dt;
  }
  player.stamina = Math.max(0, Math.min(STAMINA_MAX, player.stamina));
}

/**
 * Steer a player toward (targetX, targetY) at up to topSpeed. During a tackle
 * lunge or a keeper dive the player is locked onto that burst instead.
 */
export function updatePlayerMovement(player, dt) {
  if (player.tackleTimer > 0) {
    player.tackleTimer -= dt;
    player.x += player.tackleX * dt;
    player.y += player.tackleY * dt;
    clampToPitch(player);
    return;
  }
  if (player.diveTimer > 0) {
    player.diveTimer -= dt;
    player.x += player.diveX * dt;
    player.y += player.diveY * dt;
    clampToPitch(player);
    return;
  }

  const dx = player.targetX - player.x;
  const dy = player.targetY - player.y;
  const dist = Math.hypot(dx, dy);
  let wantVx = 0;
  let wantVy = 0;
  if (dist > 4) {
    const speed = Math.min(player.targetSpeed, dist * 6);
    wantVx = (dx / dist) * speed;
    wantVy = (dy / dist) * speed;
  }
  // Ease toward the wanted velocity instead of snapping to it.
  const k = Math.min(1, (ACCEL / Math.max(1, Math.hypot(wantVx, wantVy))) * dt + 0.18);
  player.vx += (wantVx - player.vx) * Math.min(1, k * 6);
  player.vy += (wantVy - player.vy) * Math.min(1, k * 6);
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  if (Math.hypot(player.vx, player.vy) > 12) {
    player.facing = Math.atan2(player.vy, player.vx);
  }
  clampToPitch(player);
}

function clampToPitch(player) {
  player.x = Math.max(PITCH.left + PLAYER_RADIUS, Math.min(PITCH.right - PLAYER_RADIUS, player.x));
  player.y = Math.max(PITCH.top + PLAYER_RADIUS, Math.min(PITCH.bottom - PLAYER_RADIUS, player.y));
}

/** Start a tackle lunge in the player's facing direction. */
export function startTackle(player) {
  if (player.tackleCooldown > 0 || player.tackleTimer > 0) return false;
  player.tackleTimer = 0.22;
  player.tackleCooldown = 0.55;
  player.tackleX = Math.cos(player.facing) * 420;
  player.tackleY = Math.sin(player.facing) * 420;
  return true;
}

/** Start a keeper dive toward (dx, dy) at dive speed. */
export function startDive(player, dx, dy, speed, seconds) {
  if (player.diveTimer > 0) return;
  const len = Math.hypot(dx, dy) || 1;
  player.diveTimer = seconds;
  player.diveX = (dx / len) * speed;
  player.diveY = (dy / len) * speed;
}

/** Distance between two players, or a player and a point. */
export function distanceTo(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Keep players from overlapping: push two discs apart. Cheap circle collision,
 * run over every pair each step.
 */
export function separatePlayers(players) {
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const min = PLAYER_RADIUS * 2 - 2;
      if (dist > 0 && dist < min) {
        const push = (min - dist) / 2;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
}

/** Where the ball sits while a player dribbles it: just ahead of their feet. */
export function dribbleBallPosition(player) {
  return {
    x: player.x + Math.cos(player.facing) * (PLAYER_RADIUS + 12),
    y: player.y + Math.sin(player.facing) * (PLAYER_RADIUS + 12),
  };
}

/** Is this player close enough to the ball to take it? */
export function canTrapBall(player, ball) {
  if (ball.z > 26) return false;
  return Math.hypot(ball.x - player.x, ball.y - player.y) < BALL_CONTROL_RADIUS + 6;
}

/** The ball carrier's top speed while dribbling. */
export function dribbleTopSpeed(player) {
  let speed = DRIBBLE_SPEED;
  if (player.stamina < STAMINA_TIRED_BELOW) speed *= TIRED_SPEED_FACTOR;
  return speed;
}
