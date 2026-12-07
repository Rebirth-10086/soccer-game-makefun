// ai.js — the team brain. A team state machine (attack / defend / kickoff)
// sits above per-player steering: only the closest defender presses, one
// attacker makes a support run into space, and the ball carrier decides
// between dribbling, passing, a through ball and shooting. The AI is
// deliberately imperfect — reaction delays and a capped press keep it beatable.

import { attackGoalX, homePosition } from './formations.js';
import { updateKeeper } from './goalkeeper.js';
import { playPass, playThroughBall } from './passing.js';
import { shoot } from './shooting.js';
import { currentTopSpeed, distanceTo, dribbleTopSpeed, startTackle } from './players.js';
import {
  AI_DECIDE_SECONDS,
  AI_PASS_CHANCE,
  AI_PRESS_REACT_SECONDS,
  AI_SHOOT_PROBABILITY,
  PITCH,
  SHOT_RANGE,
} from './constants.js';

/** Team state from possession: 'attack' when we have the ball, else 'defend'. */
export function teamStateFor(teamId, possessionTeamId, phase) {
  if (phase === 'kickoff') return 'kickoff';
  return possessionTeamId === teamId ? 'attack' : 'defend';
}

/** The closest outfielder to the ball on a team — the only one who presses. */
export function closestToBall(players, ball) {
  let best = null;
  let bestDist = Infinity;
  for (const p of players) {
    if (p.role === 'GK') continue;
    const d = distanceTo(p, ball);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

/** The furthest-forward outfielder: the natural target of a through ball. */
export function furthestForward(players, attackDir) {
  let best = null;
  let bestX = -Infinity;
  for (const p of players) {
    if (p.role === 'GK') continue;
    const x = p.x * attackDir;
    if (x > bestX) {
      bestX = x;
      best = p;
    }
  }
  return best;
}

/**
 * Score a support spot for an off-ball attacker: open grass ahead of the
 * carrier, a lane the ball can reach, and room to shoot from. The best spot
 * becomes a visible run into space.
 */
export function bestSupportSpot(carrier, teammates, opponents, attackDir) {
  const goalX = attackGoalX(attackDir > 0);
  let best = null;
  let bestScore = -Infinity;
  // Candidate spots on a coarse grid ahead of the carrier.
  for (let gx = -1; gx <= 2; gx++) {
    for (let gy = -2; gy <= 2; gy++) {
      const x = carrier.x + attackDir * (60 + gx * 90);
      const y = carrier.y + gy * 80;
      if (x < PITCH.left + 30 || x > PITCH.right - 30) continue;
      if (y < PITCH.top + 30 || y > PITCH.bottom - 30) continue;
      let nearestOpp = Infinity;
      for (const opp of opponents) {
        nearestOpp = Math.min(nearestOpp, Math.hypot(opp.x - x, opp.y - y));
      }
      const openness = Math.min(1, nearestOpp / 200);
      const distToGoal = Math.abs(goalX - x);
      const shooting = Math.max(0, 1 - distToGoal / 420);
      const ahead = Math.max(0, (x - carrier.x) * attackDir) / 300;
      const score = openness * 0.5 + shooting * 0.3 + ahead * 0.2;
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
  }
  return best;
}

export function createAiBrain() {
  return {
    decideTimer: 0,
    pressTimer: 0,
    presser: null,
    supportSpot: null,
    supportPlayer: null,
  };
}

/**
 * Steer one whole team for a step. `controlled` is the human-controlled player
 * (null when the whole team is AI-driven, e.g. autopilot): the brain never
 * steers that player. `events` collects what happened ('pass', 'through',
 * 'shoot', 'tackle') for sound and for the screenshot script.
 */
export function updateTeamAi(brain, team, opponents, ball, match, dt, controlled, events) {
  const attackingRight = match.attackingRight(team.id);
  const attackDir = attackingRight ? 1 : -1;
  const state = teamStateFor(team.id, match.possession, match.phase);
  const goalX = attackGoalX(attackingRight);
  const carrier = match.carrier;

  brain.decideTimer -= dt;
  const deciding = brain.decideTimer <= 0;
  if (deciding) brain.decideTimer = AI_DECIDE_SECONDS;

  // The keeper has his own brain.
  const keeper = team.players.find((p) => p.role === 'GK');
  if (keeper && keeper !== controlled) {
    const ownGoalX = attackingRight ? PITCH.left : PITCH.right;
    updateKeeper(keeper, ball, ownGoalX, dt);
  }

  // Who presses: only the closest outfielder, and only after a short reaction.
  // The kick-off team gets a grace window: no pressing in the first 2 seconds
  // after a kick-off, so the restart is never stolen before it begins.
  const presser = closestToBall(team.players, ball);
  if (state === 'defend' && match.playSeconds > 2 && presser && presser !== controlled) {
    brain.pressTimer -= dt;
    if (brain.pressTimer <= 0) {
      brain.presser = presser;
      brain.pressTimer = AI_PRESS_REACT_SECONDS;
    }
  } else {
    brain.presser = null;
  }

  // Support run: one attacker breaks into the best open spot while we attack.
  if (deciding && state === 'attack' && carrier && carrier.team === team.id) {
    const candidates = team.players.filter(
      (p) => p !== carrier && p.role !== 'GK' && p !== controlled,
    );
    if (candidates.length > 0) {
      brain.supportSpot = bestSupportSpot(carrier, candidates, opponents.players, attackDir);
      // The midfielder makes the run; the forward stays high.
      brain.supportPlayer =
        candidates.find((p) => p.role === 'MF') || candidates[0];
    }
  }

  for (const player of team.players) {
    if (player === controlled) continue;
    if (player.role === 'GK') continue;

    player.pressing = false;
    player.sprinting = false;

    // The ball carrier decides what to do with it.
    if (carrier === player) {
      steerCarrier(brain, player, team, opponents, ball, match, goalX, attackDir, deciding, events);
      continue;
    }

    // The presser chases the carrier and tackles when close.
    if (brain.presser === player && state === 'defend') {
      player.pressing = true;
      player.sprinting = player.stamina > 20;
      player.targetX = carrier ? carrier.x : ball.x;
      player.targetY = carrier ? carrier.y : ball.y;
      player.targetSpeed = currentTopSpeed(player, player.sprinting);
      if (carrier && distanceTo(player, carrier) < 30) {
        if (startTackle(player)) events.push({ type: 'tackle', team: team.id });
      }
      continue;
    }

    // The support runner breaks into space.
    if (brain.supportPlayer === player && brain.supportSpot && state === 'attack') {
      player.targetX = brain.supportSpot.x;
      player.targetY = brain.supportSpot.y;
      player.targetSpeed = currentTopSpeed(player, true);
      player.sprinting = true;
      continue;
    }

    // A player told to meet a pass runs to the meeting point.
    if (player.runX !== 0 && player.runY !== 0 && ball.speed() > 120) {
      const d = Math.hypot(player.runX - player.x, player.runY - player.y);
      if (d > 12) {
        player.targetX = player.runX;
        player.targetY = player.runY;
        player.targetSpeed = currentTopSpeed(player, true);
        player.sprinting = true;
        continue;
      }
      player.runX = 0;
      player.runY = 0;
    }

    // Everyone else returns to their home slot in the team shape.
    const home = homePosition(player, ball, attackingRight, state);
    player.targetX = home.x;
    player.targetY = home.y;
    player.targetSpeed = currentTopSpeed(player, false) * 0.8;
  }
}

/** What the AI ball carrier does: dribble, pass, through ball or shoot. */
function steerCarrier(brain, player, team, opponents, ball, match, goalX, attackDir, deciding, events) {
  const distToGoal = Math.abs(goalX - player.x);
  const goalAngle = Math.atan2(PITCH.cy - player.y, goalX - player.x);

  if (deciding) {
    const r = match.random();
    // Shoot when close and roughly on target.
    if (distToGoal < SHOT_RANGE && Math.abs(player.facing - goalAngle) < 0.9) {
      if (r < AI_SHOOT_PROBABILITY) {
        const charge = 0.55 + match.random() * 0.45;
        shoot(ball, player, goalX, player.facing, charge);
        events.push({ type: 'shoot', team: team.id, charge });
        return;
      }
    }
    // Through ball when the forward is ahead with grass in front of them.
    const forward = furthestForward(team.players, attackDir);
    if (forward && forward !== player && (forward.x - player.x) * attackDir > 90) {
      if (r < 0.35) {
        const result = playThroughBall(ball, player, team.players, opponents.players, attackDir);
        if (result) events.push({ type: 'through', team: team.id });
        return;
      }
    }
    // Otherwise pass to the best-placed teammate fairly often.
    if (r < AI_PASS_CHANCE) {
      const result = playPass(ball, player, team.players, opponents.players, attackDir);
      if (result) events.push({ type: 'pass', team: team.id });
      return;
    }
  }

  // Dribble toward the goal, veering away from the nearest defender.
  let mx = attackDir;
  let my = (PITCH.cy - player.y) / 260;
  const nearest = closestToBall(opponents.players, player);
  if (nearest) {
    const d = distanceTo(player, nearest);
    if (d < 70) {
      const away = Math.atan2(player.y - nearest.y, player.x - nearest.x);
      mx += Math.cos(away) * 0.7;
      my += Math.sin(away) * 0.7;
    }
  }
  const len = Math.hypot(mx, my) || 1;
  player.targetX = player.x + (mx / len) * 60;
  player.targetY = player.y + (my / len) * 60;
  player.targetSpeed = dribbleTopSpeed(player);
}
