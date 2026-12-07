// shooting.js — charged shots with aim assist. Hold to charge, release to fire:
// power sets the ball speed and how high the shot rises (z speed), and the
// aim bends toward the goal so a shot from a good position stays on target.

import { kickBall } from './ball.js';
import { GOAL, PITCH, SHOT_CHARGE_SECONDS, SHOT_MAX_SPEED, SHOT_MIN_HEIGHT_SPEED, SHOT_MIN_SPEED } from './constants.js';

/** How charged a shot is, 0 to 1, from how long the button has been held. */
export function chargeLevel(heldSeconds) {
  return Math.max(0, Math.min(1, heldSeconds / SHOT_CHARGE_SECONDS));
}

/** Ball speed for a charged shot. */
export function shotSpeed(charge) {
  return SHOT_MIN_SPEED + (SHOT_MAX_SPEED - SHOT_MIN_SPEED) * charge;
}

/** Upward z speed: only a well-charged shot rises off the grass. */
export function shotHeightSpeed(charge) {
  return SHOT_MIN_HEIGHT_SPEED * charge * charge;
}

/**
 * Aim a shot at the goal the shooter is attacking. `aimAngle` is where the
 * player is facing (or the mouse pointer); the shot bends toward the goal
 * mouth, more the closer the shooter is — a shot from the edge of the box
 * finds a corner, one from halfway mostly goes where it was aimed.
 */
export function aimShot(shooter, goalX, aimAngle) {
  const goalCx = PITCH.cy;
  const distToGoal = Math.abs(goalX - shooter.x);
  const angleToGoal = Math.atan2(goalCx - shooter.y, goalX - shooter.x);
  // Pick a corner: the one further from the keeper is the natural target.
  const cornerY = shooter.y < PITCH.cy ? goalCx + GOAL.mouthHalf - 18 : goalCx - GOAL.mouthHalf + 18;
  const angleToCorner = Math.atan2(cornerY - shooter.y, goalX - shooter.x);
  // Blend: close in, the shot bends onto the corner; far out, it follows aim.
  const assist = Math.max(0, Math.min(1, 1 - distToGoal / 520));
  const blended = angleToGoal * 0.25 + angleToCorner * 0.75;
  return aimAngle + (blended - aimAngle) * assist;
}

/** Fire a charged shot. Returns the shot's speed and height for the effects. */
export function shoot(ball, shooter, goalX, aimAngle, charge) {
  const angle = aimShot(shooter, goalX, aimAngle);
  const speed = shotSpeed(charge);
  const height = shotHeightSpeed(charge);
  kickBall(ball, angle, speed, height, shooter.team);
  shooter.hasBall = false;
  return { angle, speed, height, charge };
}
