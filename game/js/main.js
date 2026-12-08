// main.js — boot and the fixed-step loop. One update per 1/60s tick, so the
// match plays the same on any display; rendering reads the state each frame.
// This file also owns the human player: control follows the ball, the shot
// charge, and the tackle — the AI in ai.js owns everyone else.

import { createAudio } from './audio.js';
import { ballIsTrappable, updateBall } from './ball.js';
import { updateCrowd } from './crowd.js';
import { attackGoalX } from './formations.js';
import { drawControlsHint, drawFulltime, drawGoalBanner, drawHalftime, drawMeters, drawScoreboard, drawSetPiecePrompt, drawTitle } from './hud.js';
import { createInput } from './input.js';
import {
  classifySetPiece,
  createMatch,
  isFullTime,
  registerGoal,
  setupSetPiece,
  startMatch,
  takeSetPiece,
  updateMatchClock,
} from './match.js';
import { playPass, playPointedPass, playThroughBall } from './passing.js';
import { chargeLevel, shoot } from './shooting.js';
import { createAiBrain, closestToBall, updateTeamAi } from './ai.js';
import {
  canTrapBall,
  currentTopSpeed,
  distanceTo,
  dribbleBallPosition,
  dribbleTopSpeed,
  separatePlayers,
  startTackle,
  updatePlayerMovement,
  updateStamina,
} from './players.js';
import { render } from './render.js';
import {
  BALL_RADIUS,
  CANVAS_H,
  CANVAS_W,
  CELEBRATION_ARRIVE_SECONDS,
  FIRST_TOUCH_GRACE_SECONDS,
  GOAL_CELEBRATION_SECONDS,
  PITCH,
  PLAYER_RADIUS,
  SLOWMO_SCALE,
  SLOWMO_SECONDS,
  TACKLE_RANGE,
} from './constants.js';

const STEP = 1 / 60;

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 20261207);
const autopilotParam = params.get('autopilot') === '1';
const autostart = params.get('autostart') === '1';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const audio = createAudio();
const match = createMatch(seed);
if (params.get('mode') === '2p') match.mode = '2p';
const brains = [createAiBrain(), createAiBrain()];

let autopilot = autopilotParam;
let controlled = null; // the human-controlled home player, or null in autopilot
let controlled2 = null; // the human-controlled away player in 2P mode
// Per-human shot state: how long the shoot button has been held, and whether
// a pass was pressed just before trapping the ball.
const hs1 = { chargeTime: 0, shootWasHeld: false, passBuffer: 0 };
const hs2 = { chargeTime: 0, shootWasHeld: false, passBuffer: 0 };
let time = 0;
let lastEvents = []; // recent events, for the screenshot script and sounds

// The game exposes its own state for scripted playthroughs and debugging:
// phase, clock, score, ball, carrier and a short event log.
window.__game = {
  match,
  get phase() {
    return match.phase;
  },
  get score() {
    return [...match.score];
  },
  get clock() {
    return match.displayClock();
  },
  get half() {
    return match.half;
  },
  get ball() {
    return { x: match.ball.x, y: match.ball.y, z: match.ball.z, speed: match.ball.speed() };
  },
  get carrier() {
    return match.carrier
      ? { name: match.carrier.name, team: match.carrier.team, role: match.carrier.role }
      : null;
  },
  get possession() {
    return match.possession;
  },
  get passInFlight() {
    return !match.carrier && match.ball.speed() > 200 && match.ball.z < 30;
  },
  get events() {
    return lastEvents;
  },
  get controlledName() {
    return controlled ? controlled.name : null;
  },
  get controlled2Name() {
    return controlled2 ? controlled2.name : null;
  },
  get mode() {
    return match.mode;
  },
  get setPiece() {
    return match.setPiece
      ? { type: match.setPiece.type, team: match.setPiece.team, taker: match.setPiece.taker.name }
      : null;
  },
};

if (autostart) startMatch(match);

// Test hook for the screenshot and input scripts: ?demo=setpiece starts the
// match and immediately sets up a home corner, so the set-piece flow can be
// exercised without waiting for a ball to go out of play.
if (params.get('demo') === 'setpiece') {
  if (match.phase === 'title') startMatch(match, match.mode);
  const sp = setupSetPiece(match, 'corner', 'home', 'right');
  sp.autoTake = false;
}
if (params.get('demo') === 'setpiece-goalkick') {
  if (match.phase === 'title') startMatch(match, match.mode);
  const sp = setupSetPiece(match, 'goalkick', 'away', 'left');
  sp.autoTake = true; // the away taker is AI-driven in 1P mode
}

/** Pick who a human controls on a team: the carrier when they have it, else nearest. */
function pickControlled(team) {
  if (match.carrier && match.carrier.team === team.id) return match.carrier;
  return closestToBall(team.players, match.ball);
}

/** Cycle control to the next-nearest outfielder on a team when defending. */
function switchControlled(team, current) {
  const sorted = [...team.players]
    .filter((p) => p.role !== 'GK')
    .sort((a, b) => distanceTo(a, match.ball) - distanceTo(b, match.ball));
  if (sorted.length === 0) return current;
  const idx = sorted.indexOf(current);
  return sorted[(idx + 1) % sorted.length];
}

// One driver per human seat: the input accessors and the team they play for.
// Player 1 uses WASD + J/T/K; player 2 uses the arrows + comma/slash/period.
const DRIVERS = [
  {
    teamIndex: 0,
    move: () => (match.mode === '2p' ? input.moveVectorP1() : input.moveVector()),
    sprint: () => input.sprintHeld(),
    pass: () => input.passPressed(),
    through: () => input.throughPressed(),
    shoot: () => input.shootHeld(),
    useMouse: true,
  },
  {
    teamIndex: 1,
    move: () => input.moveVectorP2(),
    sprint: () => input.sprintHeldP2(),
    pass: () => input.passPressedP2(),
    through: () => input.throughPressedP2(),
    shoot: () => input.shootHeldP2(),
    useMouse: false,
  },
];

/**
 * Steer one human-controlled player from the keyboard and mouse. `player`
 * is the controlled player, `state` is that seat's shot state, `driver` is
 * the seat's input accessors. The AI in ai.js owns everyone else.
 */
function steerHumanPlayer(dt, player, state, driver) {
  if (!player || match.phase !== 'play') return;
  const team = match.teams[driver.teamIndex];
  const opponents = match.teams[1 - driver.teamIndex];
  const move = driver.move();
  const sprinting = driver.sprint() && (move.x !== 0 || move.y !== 0);
  player.sprinting = sprinting;
  player.pressing = false;
  const top = player.hasBall
    ? dribbleTopSpeed(player)
    : currentTopSpeed(player, sprinting);
  if (move.x !== 0 || move.y !== 0) {
    player.targetX = player.x + move.x * 80;
    player.targetY = player.y + move.y * 80;
    player.targetSpeed = top;
    player.facing = Math.atan2(move.y, move.x);
  } else if (!player.hasBall && match.ball.speed() < 340) {
    // Idle and a loose ball is nearby: drift onto it so a pass to the
    // controlled player can be trapped without pixel-perfect steering.
    const dBall = distanceTo(player, match.ball);
    if (dBall < 170) {
      player.targetX = match.ball.x;
      player.targetY = match.ball.y;
      player.targetSpeed = top;
    } else {
      player.targetX = player.x;
      player.targetY = player.y;
      player.targetSpeed = 0;
    }
  } else {
    player.targetX = player.x;
    player.targetY = player.y;
    player.targetSpeed = 0;
  }

  // Pass. A press made a heartbeat before the ball is trapped is buffered,
  // so it still fires on the first touch. Without the ball, the pass key
  // switches control to the next-nearest outfielder.
  if (driver.pass()) {
    if (player.hasBall) {
      fireHumanPass();
    } else if (!match.carrier && distanceTo(player, match.ball) < 46) {
      state.passBuffer = 0.12;
    } else {
      if (driver.teamIndex === 0) controlled = switchControlled(team, controlled);
      else controlled2 = switchControlled(team, controlled2);
    }
  }
  if (state.passBuffer > 0) {
    state.passBuffer -= dt;
    if (player.hasBall) {
      fireHumanPass();
      state.passBuffer = 0;
    }
  }

  function fireHumanPass() {
    const attackDir = match.attackingRight(team.id) ? 1 : -1;
    let result;
    if (driver.useMouse && input.mouse.clicked) {
      result = playPointedPass(match.ball, player, team.players, input.mouse);
    } else {
      result = playPass(match.ball, player, team.players, opponents.players, attackDir);
    }
    if (result) {
      match.stats[driver.teamIndex].passes += 1;
      match.carrier = null;
      lastEvents.push({ type: 'pass', team: team.id, at: time });
      audio.pass();
    }
  }

  // Through ball, only with the ball.
  if (driver.through() && player.hasBall) {
    const attackDir = match.attackingRight(team.id) ? 1 : -1;
    const result = playThroughBall(match.ball, player, team.players, opponents.players, attackDir);
    if (result) {
      match.stats[driver.teamIndex].passes += 1;
      match.carrier = null;
      lastEvents.push({ type: 'through', team: team.id, at: time });
      audio.pass();
    }
  }

  // Shoot: hold to charge, release to fire toward the pointer or facing.
  const shootHeld = driver.shoot();
  if (shootHeld && player.hasBall) {
    state.chargeTime += dt;
  } else if (state.shootWasHeld && player.hasBall) {
    const goalX = attackGoalX(match.attackingRight(team.id));
    // Aim with the mouse once it has moved; otherwise shoot where facing.
    const aim = driver.useMouse && input.mouse.movedAt > 0
      ? Math.atan2(input.mouse.y - player.y, input.mouse.x - player.x)
      : player.facing;
    const result = shoot(match.ball, player, goalX, aim, chargeLevel(state.chargeTime));
    match.stats[driver.teamIndex].shots += 1;
    match.stats[driver.teamIndex].onTarget += 1;
    match.carrier = null;
    if (chargeLevel(state.chargeTime) > 0.6) match.hitStop = 0.05; // hard shot, brief freeze
    lastEvents.push({ type: 'shoot', team: team.id, charge: chargeLevel(state.chargeTime), at: time });
    audio.kick(chargeLevel(state.chargeTime));
    state.chargeTime = 0;
  } else if (!player.hasBall && shootHeld && !state.shootWasHeld) {
    // No ball: the shoot key is a tackle lunge at the carrier.
    if (startTackle(player)) {
      lastEvents.push({ type: 'tackle', team: team.id, at: time });
    }
  }
  if (!shootHeld) state.chargeTime = 0;
  state.shootWasHeld = shootHeld;
}

/** Resolve possession: glue the ball to the carrier, or let someone trap it. */
function resolvePossession() {
  if (match.phase !== 'play') return; // never trap the ball mid-celebration
  const ball = match.ball;
  if (match.carrier) {
    if (!match.carrier.hasBall) {
      match.carrier = null;
      return;
    }
    const pos = dribbleBallPosition(match.carrier);
    ball.x = pos.x;
    ball.y = pos.y;
    ball.z = 0;
    ball.vx = match.carrier.vx;
    ball.vy = match.carrier.vy;
    return;
  }
  if (!ballIsTrappable(ball)) return;
  // The nearest player who can reach it traps it — one interaction per step.
  const all = match.teams.flatMap((t) => t.players);
  let best = null;
  let bestDist = Infinity;
  for (const p of all) {
    if (!canTrapBall(p, ball)) continue;
    const d = distanceTo(p, ball);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  if (best) {
    best.hasBall = true;
    best.trapTime = time;
    match.carrier = best;
    match.possession = best.team;
    ball.vx = 0;
    ball.vy = 0;
    ball.x = dribbleBallPosition(best).x;
    ball.y = dribbleBallPosition(best).y;
  }
}

/** A tackle that connects steals the ball from the carrier. */
function resolveTackles() {
  const carrier = match.carrier;
  if (!carrier) return;
  // First-touch grace: a player who just trapped the ball cannot be tackled
  // yet, so receiving a pass is never an instant turnover — and a charged
  // shot can be completed before the press arrives.
  if (time - carrier.trapTime < FIRST_TOUCH_GRACE_SECONDS) return;
  for (const team of match.teams) {
    if (team.id === carrier.team) continue;
    for (const p of team.players) {
      if (p.tackleTimer <= 0) continue;
      if (distanceTo(p, carrier) < TACKLE_RANGE + 6) {
        if (match.random() < 0.7) {
          carrier.hasBall = false;
          match.carrier = null;
          p.hasBall = true;
          match.carrier = p;
          match.possession = p.team;
          lastEvents.push({ type: 'steal', team: p.team, at: time });
          audio.kick(0.3);
        }
        p.tackleTimer = 0;
      }
    }
  }
}

/**
 * Keeper saves: a fast ball that hits the keeper's body is parried back out
 * toward the pitch with a little pop, instead of flying through him. Without
 * this the keeper could never stop a shot — every on-target shot was a goal.
 */
function resolveKeeperSaves() {
  const ball = match.ball;
  if (ball.speed() < 340 || ball.z > 40) return;
  for (const team of match.teams) {
    const keeper = team.players.find((p) => p.role === 'GK');
    if (!keeper) continue;
    const d = distanceTo(keeper, ball);
    if (d >= PLAYER_RADIUS + BALL_RADIUS + 4) continue;
    // It counts as a save only when an opponent's ball was heading for this
    // keeper's goal; parrying a through ball or a teammate's clearance is an
    // interception, not a save, and is not counted as one. The direction is
    // read before the parry reverses the ball.
    const ownGoalX = match.attackingRight(keeper.team) ? PITCH.left : PITCH.right;
    const wasHeadingForGoal =
      (ownGoalX < PITCH.cx && ball.vx < 0) || (ownGoalX > PITCH.cx && ball.vx > 0);
    const wasOpponentBall = ball.lastTouch && ball.lastTouch !== keeper.team;
    // Push the ball out of the keeper and back toward the pitch.
    const nx = (ball.x - keeper.x) / (d || 1);
    const ny = (ball.y - keeper.y) / (d || 1);
    ball.x = keeper.x + nx * (PLAYER_RADIUS + BALL_RADIUS + 5);
    ball.y = keeper.y + ny * (PLAYER_RADIUS + BALL_RADIUS + 5);
    ball.vx = -ball.vx * 0.35 + nx * 160;
    ball.vy = ball.vy * 0.3 + ny * 160 + (match.random() - 0.5) * 120;
    ball.vz = 130;
    if (wasOpponentBall && wasHeadingForGoal) {
      const idx = keeper.team === 'home' ? 0 : 1;
      match.stats[idx].saves += 1;
      lastEvents.push({ type: 'save', team: keeper.team, at: time });
    }
    ball.lastTouch = keeper.team;
    audio.kick(0.5);
  }
}

function playStep(dt) {
  // Hit-stop: after a goal or a hard shot the game freezes for a beat while
  // the picture keeps rendering, so the impact lands before play resumes.
  if (match.hitStop > 0) {
    match.hitStop -= dt;
    input.endFrame();
    return;
  }
  time += dt;
  // Goal highlight: the first second after a goal plays in slow motion, so
  // the celebration reads before the match resumes. The slow-motion window
  // is measured in real seconds: the phase timer itself runs slow while the
  // beat lasts, so it cannot be used to time the beat.
  if (match.phase === 'goal') match.goalRealAge += dt;
  const slowmo = match.phase === 'goal' && match.goalRealAge < SLOWMO_SECONDS;
  const sdt = slowmo ? dt * SLOWMO_SCALE : dt;
  const goalAge = GOAL_CELEBRATION_SECONDS - match.phaseTimer;
  const events = [];
  const clockEvent = updateMatchClock(match, sdt, audio);
  if (clockEvent === 'halftime') lastEvents.push({ type: 'halftime', at: time });
  if (clockEvent === 'fulltime') lastEvents.push({ type: 'fulltime', at: time });

  updateCrowd(match.crowd, sdt);

  // Set piece: the ball is dead on the spot until the taker kicks it. An
  // AI taker kicks on a short timer; a human taker kicks on the pass key.
  if (match.phase === 'setpiece' && match.setPiece) {
    const sp = match.setPiece;
    sp.timer -= sdt;
    let takeIt = false;
    if (sp.autoTake) {
      takeIt = sp.timer <= 0;
    } else if (sp.team === 'home') {
      takeIt = input.passPressed();
    } else {
      takeIt = input.passPressedP2();
    }
    if (takeIt) {
      const result = takeSetPiece(match);
      if (result) {
        lastEvents.push({ type: sp.type, team: sp.team, at: time });
        audio.pass();
      }
    }
    input.endFrame();
    return;
  }

  if (match.phase === 'play') {
    // Human control (home, and away in 2P mode) unless autopilot drives both.
    if (!autopilot) {
      controlled = pickControlled(match.teams[0]);
      steerHumanPlayer(dt, controlled, hs1, DRIVERS[0]);
      if (match.mode === '2p') {
        controlled2 = pickControlled(match.teams[1]);
        steerHumanPlayer(dt, controlled2, hs2, DRIVERS[1]);
      } else {
        controlled2 = null;
      }
    } else {
      controlled = null;
      controlled2 = null;
    }

    // AI steers both teams; the human players are skipped inside updateTeamAi.
    // In 2P mode both keepers stay AI-driven: the controlled player is never
    // a keeper, so the keeper branch in updateTeamAi always runs.
    updateTeamAi(brains[0], match.teams[0], match.teams[1], match.ball, match, dt, autopilot ? null : controlled, events);
    updateTeamAi(brains[1], match.teams[1], match.teams[0], match.ball, match, dt, autopilot ? null : controlled2, events);

    for (const ev of events) {
      lastEvents.push({ ...ev, at: time });
      if (ev.type === 'pass' || ev.type === 'through') {
        const idx = ev.team === 'home' ? 0 : 1;
        match.stats[idx].passes += 1;
        audio.pass();
      }
      if (ev.type === 'shoot') {
        const idx = ev.team === 'home' ? 0 : 1;
        match.stats[idx].shots += 1;
        if (ev.charge > 0.6) match.hitStop = 0.05; // hard shot, brief freeze
        // On target if the shot is heading for the mouth.
        const goalX = attackGoalX(match.attackingRight(ev.team));
        const crossY = match.ball.y + (match.ball.vy / (match.ball.vx || 1)) * (goalX - match.ball.x);
        if (Math.abs(crossY - PITCH.cy) < 90) match.stats[idx].onTarget += 1;
        audio.kick(ev.charge || 0.5);
      }
      if (ev.type === 'tackle') audio.kick(0.25);
    }

    // Move everyone, then the ball, then resolve who owns it.
    const all = match.teams.flatMap((t) => t.players);
    for (const p of all) {
      if (p.tackleCooldown > 0) p.tackleCooldown -= dt;
      updateStamina(p, dt);
      updatePlayerMovement(p, dt);
    }
    separatePlayers(all);
    resolveTackles();

    if (!match.carrier) {
      const goal = updateBall(match.ball, dt);
      if (goal === 'goal-home' || goal === 'goal-away') {
        const scoring = goal === 'goal-home' ? 'home' : 'away';
        registerGoal(match, scoring, audio);
        lastEvents.push({ type: 'goal', team: scoring, at: time });
      } else if (goal === 'out-left' || goal === 'out-right') {
        // The ball crossed a goal line outside the mouth: corner or goal kick.
        const end = goal === 'out-left' ? 'left' : 'right';
        const sp = classifySetPiece(match, end);
        const setPiece = setupSetPiece(match, sp.type, sp.team, end);
        // AI takers kick on their own timer; human takers wait for the key.
        setPiece.autoTake =
          autopilot || (match.mode === '1p' && setPiece.team === 'away');
        lastEvents.push({ type: 'deadball', team: sp.team, at: time });
        audio.whistle(1);
      } else if (goal === 'post') {
        audio.post();
        lastEvents.push({ type: 'post', at: time });
      } else {
        resolveKeeperSaves();
      }
    }
    resolvePossession();
  } else {
    // Between phases the players drift back to their kick-off shape — except
    // the goal scorer, who runs to the corner flag to celebrate, then throws
    // his arms up when he gets there (or the moment has run its course).
    const all = match.teams.flatMap((t) => t.players);
    for (const p of all) {
      if (match.phase === 'goal' && match.celebration && p === match.celebration.scorer) {
        const c = match.celebration;
        const d = Math.hypot(c.cornerX - p.x, c.cornerY - p.y);
        if (d < 34 || goalAge > CELEBRATION_ARRIVE_SECONDS) {
          p.celebrating = true;
          p.targetX = p.x;
          p.targetY = p.y;
          p.targetSpeed = 0;
        } else {
          p.targetX = c.cornerX;
          p.targetY = c.cornerY;
          p.targetSpeed = 260;
          p.sprinting = true;
        }
      } else {
        p.targetX = p.x;
        p.targetY = p.y;
        p.targetSpeed = 0;
      }
      updatePlayerMovement(p, sdt);
    }
  }

  // Keep the event log short.
  if (lastEvents.length > 40) lastEvents.splice(0, lastEvents.length - 40);
  input.endFrame();
}

function drawFrame() {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  render(ctx, match, autopilot ? null : controlled, time, autopilot ? null : controlled2);
  drawScoreboard(ctx, match);
  if (match.phase === 'play') {
    drawMeters(
      ctx,
      autopilot ? null : controlled,
      controlled && controlled.hasBall ? chargeLevel(hs1.chargeTime) : 0,
      autopilot ? null : controlled2,
      controlled2 && controlled2.hasBall ? chargeLevel(hs2.chargeTime) : 0,
    );
    drawControlsHint(ctx, match);
  }
  if (match.phase === 'goal') drawGoalBanner(ctx, match, time);
  if (match.phase === 'setpiece') drawSetPiecePrompt(ctx, match);
  if (match.phase === 'halftime') drawHalftime(ctx, match);
  if (match.phase === 'fulltime') drawFulltime(ctx, match);
  if (match.phase === 'title') drawTitle(ctx, match);
}

// Global keys: start, restart, mode select, demo toggle, mute.
window.addEventListener('keydown', (event) => {
  audio.unlock();
  const key = event.key.toLowerCase();
  if (key === 'enter' && match.phase === 'title') startMatch(match);
  if (key === '1' && match.phase === 'title') startMatch(match, '1p');
  if (key === '2' && match.phase === 'title') startMatch(match, '2p');
  if (key === 'r' && isFullTime(match)) startMatch(match);
  if (key === 'p' && match.phase !== 'title') {
    autopilot = !autopilot;
    if (autopilot) {
      controlled = null;
      controlled2 = null;
    }
  }
  if (key === 'm') audio.toggleMuted();
});
canvas.addEventListener('mousedown', () => {
  audio.unlock();
  if (match.phase === 'title') startMatch(match);
  if (isFullTime(match)) startMatch(match);
});

// Fixed-step loop with an accumulator; rendering runs every animation frame.
let last = performance.now();
let acc = 0;
function frame(now) {
  const elapsed = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += elapsed;
  while (acc >= STEP) {
    try {
      playStep(STEP);
    } catch (err) {
      // A step must never freeze the game: report it and keep playing.
      console.error('playStep failed:', err);
    }
    acc -= STEP;
  }
  drawFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
