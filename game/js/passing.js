// passing.js — pass selection, lead passes and through balls. A pass is aimed
// where the receiver *will be*, not where they stand, so a pass travels and
// meets a runner — the clearest still-image signal of a team shaping a move.

import { kickBall } from './ball.js';
import { PASS_LEAD_SECONDS, PASS_SPEED, PITCH, THROUGH_SPEED } from './constants.js';

/**
 * Score a teammate as a pass target: forwardness toward the attacked goal,
 * openness (distance from the nearest opponent) and distance from the carrier.
 * The best score wins; the keeper is never a pass target except from kick-off.
 */
export function scorePassTarget(carrier, mate, opponents, attackDir) {
  const toGoal = (mate.x - carrier.x) * attackDir;
  const forwardness = Math.max(0, toGoal) / PITCH.w;
  let nearestOpp = Infinity;
  for (const opp of opponents) {
    nearestOpp = Math.min(nearestOpp, Math.hypot(opp.x - mate.x, opp.y - mate.y));
  }
  const openness = Math.min(1, nearestOpp / 260);
  const dist = Math.hypot(mate.x - carrier.x, mate.y - carrier.y);
  const distanceScore = 1 - Math.min(1, dist / 700);
  // Prefer a teammate ahead of the carrier over one behind them.
  const aheadBonus = toGoal > 20 ? 0.25 : 0;
  return forwardness * 0.55 + openness * 0.3 + distanceScore * 0.15 + aheadBonus;
}

/** Pick the best pass target among a team's outfielders (not the carrier). */
export function choosePassTarget(carrier, teammates, opponents, attackDir) {
  let best = null;
  let bestScore = -Infinity;
  for (const mate of teammates) {
    if (mate === carrier || mate.role === 'GK') continue;
    const score = scorePassTarget(carrier, mate, opponents, attackDir);
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/** Where the receiver will be when the pass arrives. */
export function leadPosition(receiver) {
  return {
    x: receiver.x + receiver.vx * PASS_LEAD_SECONDS,
    y: receiver.y + receiver.vy * PASS_LEAD_SECONDS,
  };
}

/**
 * Play a ground pass from the carrier to a teammate, aimed at where they will
 * be. Returns the receiver, or null when there is nobody to pass to.
 */
export function playPass(ball, carrier, teammates, opponents, attackDir) {
  const target = choosePassTarget(carrier, teammates, opponents, attackDir);
  if (!target) return null;
  const lead = leadPosition(target);
  const angle = Math.atan2(lead.y - ball.y, lead.x - ball.x);
  const dist = Math.hypot(lead.x - ball.x, lead.y - ball.y);
  // Weight the pass so it arrives at the receiver's feet, not past them.
  const speed = Math.min(PASS_SPEED, 260 + dist * 0.55);
  kickBall(ball, angle, speed, 0, carrier.team);
  carrier.hasBall = false;
  // The receiver runs onto the meeting point instead of waiting for the ball.
  target.runX = lead.x;
  target.runY = lead.y;
  return { receiver: target, angle, speed, through: false };
}

/**
 * Play a through ball: into the space *ahead* of the best forward runner,
 * faster than a pass, so the runner breaks onto it. The runner is the
 * furthest-forward teammate with open grass in front of them.
 */
export function playThroughBall(ball, carrier, teammates, opponents, attackDir) {
  let runner = null;
  let bestScore = -Infinity;
  for (const mate of teammates) {
    if (mate === carrier || mate.role === 'GK') continue;
    const ahead = (mate.x - carrier.x) * attackDir;
    if (ahead < 30) continue; // the runner must already be ahead of the ball
    const grassAhead = attackDir > 0 ? PITCH.right - mate.x : mate.x - PITCH.left;
    const score = ahead * 0.5 + grassAhead * 0.5;
    if (score > bestScore) {
      bestScore = score;
      runner = mate;
    }
  }
  if (!runner) return playPass(ball, carrier, teammates, opponents, attackDir);
  // Aim 90px ahead of the runner, toward the goal they are running at.
  const targetX = runner.x + attackDir * 95 + runner.vx * 0.5;
  const targetY = runner.y + runner.vy * 0.5;
  const angle = Math.atan2(targetY - ball.y, targetX - ball.x);
  kickBall(ball, angle, THROUGH_SPEED, 0, carrier.team);
  carrier.hasBall = false;
  // Send the runner onto it.
  runner.runX = targetX;
  runner.runY = targetY;
  return { receiver: runner, angle, speed: THROUGH_SPEED, through: true };
}

/**
 * Pass toward the mouse pointer instead of a chosen teammate: the ball goes
 * where the player points, and the nearest teammate in that direction is told
 * to meet it. Returns the receiving player or null.
 */export function playPointedPass(ball, carrier, teammates, pointer) {
  const angle = Math.atan2(pointer.y - ball.y, pointer.x - ball.x);
  const dist = Math.hypot(pointer.x - ball.x, pointer.y - ball.y);
  const speed = Math.min(PASS_SPEED, 240 + dist * 0.5);
  kickBall(ball, angle, speed, 0, carrier.team);
  carrier.hasBall = false;
  // The teammate closest to the pointer's line becomes the intended receiver.
  let receiver = null;
  let best = Infinity;
  for (const mate of teammates) {
    if (mate === carrier || mate.role === 'GK') continue;
    const d = Math.hypot(mate.x - pointer.x, mate.y - pointer.y);
    if (d < best) {
      best = d;
      receiver = mate;
    }
  }
  if (receiver) {
    receiver.runX = pointer.x;
    receiver.runY = pointer.y;
  }
  return { receiver, angle, speed, through: false };
}

/**
 * Take a corner: a lofted cross toward the penalty spot, so it drops into
 * the box where attackers are running. The furthest-forward teammate is sent
 * to meet it. `random` is the match's seeded generator, so the landing spot
 * varies but stays reproducible.
 */
export function playCorner(ball, taker, teammates, goalX, attackDir, random) {
  const spotX = goalX - attackDir * 88;
  const spotY = PITCH.cy + (random() - 0.5) * 70;
  const angle = Math.atan2(spotY - ball.y, spotX - ball.x);
  kickBall(ball, angle, 430, 230, taker.team);
  taker.hasBall = false;
  let receiver = null;
  let best = -Infinity;
  for (const mate of teammates) {
    if (mate === taker || mate.role === 'GK') continue;
    const ahead = (mate.x - taker.x) * attackDir;
    if (ahead > best) {
      best = ahead;
      receiver = mate;
    }
  }
  if (receiver) {
    receiver.runX = spotX;
    receiver.runY = spotY;
  }
  return { receiver, angle, speed: 430, through: false };
}

/**
 * Take a goal kick: a long lofted ball upfield toward the furthest-forward
 * teammate, who runs onto it. Same shape as a corner, flatter and longer.
 */
export function playGoalKick(ball, taker, teammates, attackDir) {
  let receiver = null;
  let best = -Infinity;
  for (const mate of teammates) {
    if (mate === taker || mate.role === 'GK') continue;
    const ahead = (mate.x - taker.x) * attackDir;
    if (ahead > best) {
      best = ahead;
      receiver = mate;
    }
  }
  const targetX = receiver ? receiver.x + attackDir * 60 : taker.x + attackDir * 320;
  const targetY = receiver ? receiver.y : PITCH.cy;
  const angle = Math.atan2(targetY - ball.y, targetX - ball.x);
  kickBall(ball, angle, 560, 170, taker.team);
  taker.hasBall = false;
  if (receiver) {
    receiver.runX = targetX;
    receiver.runY = targetY;
  }
  return { receiver, angle, speed: 560, through: false };
}
