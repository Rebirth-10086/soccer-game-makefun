// goalkeeper.js — the keeper: tend the line, rush a loose ball near the box,
// and dive at a shot that is heading for his goal. A save is as photogenic
// as a goal, so the keeper has to be able to make one.

import { startDive } from './players.js';
import { GOAL, KEEPER_DIVE_SECONDS, KEEPER_DIVE_SPEED, KEEPER_RUSH_DISTANCE, PITCH } from './constants.js';

/**
 * Decide what the keeper does this step and set his steering target.
 * `ball` is the ball, `ownGoalX` the x of the goal he defends, `attackingRight`
 * tells which way his team attacks (so his line is the other end).
 */
export function updateKeeper(keeper, ball, ownGoalX, dt) {
  if (keeper.diveTimer > 0) return; // a dive locks the keeper in

  const goalCx = PITCH.cy;
  const distToBall = Math.hypot(ball.x - keeper.x, ball.y - keeper.y);
  const loose = ball.speed() < 200 && ball.z < 20;

  // 1. A loose ball close to the box: come out and collect it.
  if (loose && distToBall < KEEPER_RUSH_DISTANCE && Math.abs(ball.x - ownGoalX) < 190) {
    keeper.targetX = ball.x;
    keeper.targetY = ball.y;
    keeper.targetSpeed = 235;
    keeper.sprinting = true;
    return;
  }

  // 2. A shot is coming at the goal: dive across its line. Read the flight,
  // commit to the crossing point, and dive only as far as it takes to get
  // there — an overshot dive leaves the goal empty behind the keeper.
  const shotComing =
    ball.z < 60 &&
    ball.speed() > 380 &&
    ((ownGoalX < PITCH.cx && ball.vx < 0) || (ownGoalX > PITCH.cx && ball.vx > 0));
  if (shotComing) {
    const timeToLine = Math.abs((ownGoalX - ball.x) / (ball.vx || 1));
    const crossY = ball.y + ball.vy * timeToLine;
    const inMouth = Math.abs(crossY - goalCx) < GOAL.mouthHalf + 14;
    const reachable = timeToLine < 0.65 && Math.abs(crossY - keeper.y) < 200;
    if (inMouth && reachable) {
      const lineX = ownGoalX < PITCH.cx ? PITCH.left + 26 : PITCH.right - 26;
      const dx = lineX - keeper.x;
      const dy = crossY - keeper.y;
      const dist = Math.hypot(dx, dy);
      const seconds = Math.min(KEEPER_DIVE_SECONDS, dist / KEEPER_DIVE_SPEED + 0.06);
      startDive(keeper, dx, dy, KEEPER_DIVE_SPEED, seconds);
      keeper.targetSpeed = 0;
      return;
    }
  }

  // 3. Otherwise tend the line: track the ball along the mouth.
  const track = Math.max(-1, Math.min(1, (ball.y - goalCx) / 120));
  const lineX = ownGoalX < PITCH.cx ? PITCH.left + 26 : PITCH.right - 26;
  keeper.targetX = lineX;
  keeper.targetY = goalCx + track * 52;
  keeper.targetSpeed = 200;
  keeper.sprinting = false;
}
