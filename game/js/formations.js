// formations.js — home regions and the team shape. Each player owns a slot in
// the 2-2-1; the whole shape slides toward the ball and pushes up when its
// team has the ball, drops back when it does not. That one rule makes both
// teams read as organised sides instead of a swarm of ball-chasers.

import { FORMATION_SLOTS } from './data/teams.js';
import { PITCH } from './constants.js';

/**
 * Where a player should stand when they are not involved in the play.
 * `attackingRight` is true when the team attacks the right-hand goal (home in
 * the first half, away in the second). `teamState` is 'attack' | 'defend' |
 * 'kickoff'. The shape slides with the ball so the team visibly attacks and
 * retreats as a unit.
 */
export function homePosition(player, ball, attackingRight, teamState) {
  const slot = FORMATION_SLOTS[player.index];
  let fx = slot.fx;
  if (!attackingRight) fx = 1 - fx;

  // The shape slides toward the ball: up to 10% of the pitch in each axis.
  const ballFx = (ball.x - PITCH.left) / PITCH.w;
  const ballFy = (ball.y - PITCH.top) / PITCH.h;
  const slideX = (ballFx - 0.5) * 0.2;
  const slideY = (ballFy - 0.5) * 0.16;

  // Attacking pushes the outfield shape up the pitch; defending pulls it back.
  let push = 0;
  if (player.role !== 'GK') {
    if (teamState === 'attack') push = 0.09;
    else if (teamState === 'defend') push = -0.07;
    else push = 0;
  }
  if (!attackingRight) push = -push;

  const x = PITCH.left + (fx + slideX + push) * PITCH.w;
  let y = PITCH.top + (slot.fy + slideY) * PITCH.h;

  // The keeper never leaves his own third: he tends his line instead.
  if (player.role === 'GK') {
    const ownGoalX = attackingRight ? PITCH.left : PITCH.right;
    const lineX = attackingRight
      ? PITCH.left + 26
      : PITCH.right - 26;
    // Track the ball's line along the goal mouth, clamped to the mouth.
    const track = Math.max(-1, Math.min(1, (ball.y - PITCH.cy) / 120));
    y = PITCH.cy + track * 52;
    return { x: lineX, y, ownGoalX };
  }
  return { x, y };
}

/** The goal a team is attacking right now (its x on the pitch). */
export function attackGoalX(attackingRight) {
  return attackingRight ? PITCH.right : PITCH.left;
}

/** The goal a team is defending right now (its x on the pitch). */
export function defendGoalX(attackingRight) {
  return attackingRight ? PITCH.left : PITCH.right;
}
