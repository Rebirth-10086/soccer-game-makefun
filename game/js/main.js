// main.js — boot and the fixed-step loop. One update per 1/60s tick, so the
// match plays the same on any display; rendering reads the state each frame.
// This file also owns the human player: control follows the ball, the shot
// charge, and the tackle — the AI in ai.js owns everyone else.

import { createAudio } from './audio.js';
import { ballIsTrappable, updateBall } from './ball.js';
import { updateCrowd } from './crowd.js';
import { attackGoalX } from './formations.js';
import { drawControlsHint, drawFulltime, drawGoalBanner, drawHalftime, drawMeters, drawScoreboard, drawTitle } from './hud.js';
import { createInput } from './input.js';
import { createMatch, isFullTime, registerGoal, startMatch, updateMatchClock } from './match.js';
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
import { BALL_RADIUS, CANVAS_H, CANVAS_W, FIRST_TOUCH_GRACE_SECONDS, PITCH, PLAYER_RADIUS, TACKLE_RANGE } from './constants.js';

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
const brains = [createAiBrain(), createAiBrain()];

let autopilot = autopilotParam;
let controlled = null; // the human-controlled home player, or null in autopilot
let chargeTime = 0; // how long the shoot button has been held
let shootWasHeld = false;
let passBuffer = 0; // a pass pressed just before trapping still fires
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
};

if (autostart) startMatch(match);

/** Pick who the human controls: the carrier when we have it, else nearest. */
function pickControlled() {
  const home = match.teams[0];
  if (match.carrier && match.carrier.team === 'home') return match.carrier;
  return closestToBall(home.players, match.ball);
}

/** Cycle control to the next-nearest home player when defending. */
function switchControlled() {
  const home = match.teams[0];
  const sorted = [...home.players]
    .filter((p) => p.role !== 'GK')
    .sort((a, b) => distanceTo(a, match.ball) - distanceTo(b, match.ball));
  if (sorted.length === 0) return;
  const idx = sorted.indexOf(controlled);
  controlled = sorted[(idx + 1) % sorted.length];
}

/** Steer the human-controlled player from the keyboard and mouse. */
function steerHuman(dt) {
  if (!controlled || match.phase !== 'play') return;
  const move = input.moveVector();
  const sprinting = input.sprintHeld() && (move.x !== 0 || move.y !== 0);
  controlled.sprinting = sprinting;
  controlled.pressing = false;
  const top = controlled.hasBall
    ? dribbleTopSpeed(controlled)
    : currentTopSpeed(controlled, sprinting);
  if (move.x !== 0 || move.y !== 0) {
    controlled.targetX = controlled.x + move.x * 80;
    controlled.targetY = controlled.y + move.y * 80;
    controlled.targetSpeed = top;
    controlled.facing = Math.atan2(move.y, move.x);
  } else if (!controlled.hasBall && match.ball.speed() < 340) {
    // Idle and a loose ball is nearby: drift onto it so a pass to the
    // controlled player can be trapped without pixel-perfect steering.
    const dBall = distanceTo(controlled, match.ball);
    if (dBall < 170) {
      controlled.targetX = match.ball.x;
      controlled.targetY = match.ball.y;
      controlled.targetSpeed = top;
    } else {
      controlled.targetX = controlled.x;
      controlled.targetY = controlled.y;
      controlled.targetSpeed = 0;
    }
  } else {
    controlled.targetX = controlled.x;
    controlled.targetY = controlled.y;
    controlled.targetSpeed = 0;
  }

  // Pass: J or a mouse click. A click passes toward the pointer; J passes to
  // the best-placed teammate. A press made a heartbeat before the ball is
  // trapped is buffered, so it still fires on the first touch.
  if (input.passPressed()) {
    if (controlled.hasBall) {
      fireHumanPass();
    } else if (!match.carrier && distanceTo(controlled, match.ball) < 46) {
      passBuffer = 0.12;
    } else {
      switchControlled();
    }
  }
  if (passBuffer > 0) {
    passBuffer -= dt;
    if (controlled.hasBall) {
      fireHumanPass();
      passBuffer = 0;
    }
  }

  function fireHumanPass() {
    const away = match.teams[1];
    const home = match.teams[0];
    const attackDir = match.attackingRight('home') ? 1 : -1;
    let result;
    if (input.mouse.clicked) {
      result = playPointedPass(match.ball, controlled, home.players, input.mouse);
    } else {
      result = playPass(match.ball, controlled, home.players, away.players, attackDir);
    }
    if (result) {
      match.stats[0].passes += 1;
      match.carrier = null;
      lastEvents.push({ type: 'pass', team: 'home', at: time });
      audio.pass();
    }
  }

  // Through ball: T, only with the ball.
  if (input.throughPressed() && controlled.hasBall) {
    const away = match.teams[1];
    const home = match.teams[0];
    const attackDir = match.attackingRight('home') ? 1 : -1;
    const result = playThroughBall(match.ball, controlled, home.players, away.players, attackDir);
    if (result) {
      match.stats[0].passes += 1;
      match.carrier = null;
      lastEvents.push({ type: 'through', team: 'home', at: time });
      audio.pass();
    }
  }

  // Shoot: hold K/Space to charge, release to fire toward the pointer or facing.
  const shootHeld = input.shootHeld();
  if (shootHeld && controlled.hasBall) {
    chargeTime += dt;
  } else if (shootWasHeld && controlled.hasBall) {
    const goalX = attackGoalX(match.attackingRight('home'));
    // Aim with the mouse once it has moved; otherwise shoot where facing.
    const aim = input.mouse.movedAt > 0
      ? Math.atan2(input.mouse.y - controlled.y, input.mouse.x - controlled.x)
      : controlled.facing;
    const result = shoot(match.ball, controlled, goalX, aim, chargeLevel(chargeTime));
    match.stats[0].shots += 1;
    match.stats[0].onTarget += 1;
    match.carrier = null;
    if (chargeLevel(chargeTime) > 0.6) match.hitStop = 0.05; // hard shot, brief freeze
    lastEvents.push({ type: 'shoot', team: 'home', charge: chargeLevel(chargeTime), at: time });
    audio.kick(chargeLevel(chargeTime));
    chargeTime = 0;
  } else if (!controlled.hasBall && shootHeld && !shootWasHeld) {
    // No ball: K/Space is a tackle lunge at the carrier.
    if (startTackle(controlled)) {
      lastEvents.push({ type: 'tackle', team: 'home', at: time });
    }
  }
  if (!shootHeld) chargeTime = 0;
  shootWasHeld = shootHeld;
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
  const events = [];
  const clockEvent = updateMatchClock(match, dt, audio);
  if (clockEvent === 'halftime') lastEvents.push({ type: 'halftime', at: time });
  if (clockEvent === 'fulltime') lastEvents.push({ type: 'fulltime', at: time });

  updateCrowd(match.crowd, dt);

  if (match.phase === 'play') {
    // Human control (home) unless autopilot drives both teams.
    if (!autopilot) {
      controlled = pickControlled();
      steerHuman(dt);
    } else {
      controlled = null;
    }

    // AI steers both teams; the human player is skipped inside updateTeamAi.
    updateTeamAi(brains[0], match.teams[0], match.teams[1], match.ball, match, dt, autopilot ? null : controlled, events);
    updateTeamAi(brains[1], match.teams[1], match.teams[0], match.ball, match, dt, null, events);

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
      } else if (goal === 'post') {
        audio.post();
        lastEvents.push({ type: 'post', at: time });
      } else {
        resolveKeeperSaves();
      }
    }
    resolvePossession();
  } else {
    // Between phases the players drift back to their kick-off shape.
    const all = match.teams.flatMap((t) => t.players);
    for (const p of all) {
      p.targetX = p.x;
      p.targetY = p.y;
      p.targetSpeed = 0;
      updatePlayerMovement(p, dt);
    }
  }

  // Keep the event log short.
  if (lastEvents.length > 40) lastEvents.splice(0, lastEvents.length - 40);
  input.endFrame();
}

function drawFrame() {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  render(ctx, match, autopilot ? null : controlled, time);
  drawScoreboard(ctx, match);
  if (match.phase === 'play') {
    drawMeters(ctx, autopilot ? null : controlled, controlled && controlled.hasBall ? chargeLevel(chargeTime) : 0);
    drawControlsHint(ctx);
  }
  if (match.phase === 'goal') drawGoalBanner(ctx, match, time);
  if (match.phase === 'halftime') drawHalftime(ctx, match);
  if (match.phase === 'fulltime') drawFulltime(ctx, match);
  if (match.phase === 'title') drawTitle(ctx, match);
}

// Global keys: start, restart, demo toggle, mute.
window.addEventListener('keydown', (event) => {
  audio.unlock();
  const key = event.key.toLowerCase();
  if (key === 'enter' && match.phase === 'title') startMatch(match);
  if (key === 'r' && isFullTime(match)) startMatch(match);
  if (key === 'p' && match.phase !== 'title') {
    autopilot = !autopilot;
    if (autopilot) controlled = null;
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
