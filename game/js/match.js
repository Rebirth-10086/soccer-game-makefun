// match.js — the match itself: clock, halves, kick-offs, goals, full time,
// the score, the scorer list and the stats the full-time screen shows.
// The match always ends: two halves on a scaled clock, then a result screen.

import { createBall } from './ball.js';
import { playCorner, playGoalKick } from './passing.js';
import { createPlayer } from './players.js';
import { createCrowd, crowdCelebrate } from './crowd.js';
import {
  DISPLAY_MINUTES_PER_HALF,
  GOAL_CELEBRATION_SECONDS,
  HALF_SECONDS,
  HALFTIME_SECONDS,
  KICKOFF_PAUSE_SECONDS,
  PITCH,
  SETPIECE_AUTO_SECONDS,
} from './constants.js';
import { FORMATION_SLOTS } from './data/teams.js';
import { TEAMS } from './data/teams.js';

/** A seeded random generator, so scripted runs are reproducible. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createMatch(seed = 20261207) {
  const random = mulberry32(seed);
  const teams = TEAMS.map((teamDef) => ({
    ...teamDef,
    players: teamDef.players.map((spec, i) => createPlayer(teamDef, spec, i)),
  }));
  const match = {
    random,
    seed,
    teams,
    ball: createBall(),
    crowd: createCrowd(random),
    phase: 'title', // title | kickoff | play | goal | halftime | fulltime | setpiece
    phaseTimer: 0,
    mode: '1p', // '1p' vs AI, or '2p' local two-player on one keyboard
    setPiece: null, // { type, team, taker, end, timer, autoTake } during a set piece
    celebration: null, // { scorer, cornerX, cornerY } while the scorer runs to celebrate
    half: 1,
    halfSeconds: 0, // real seconds played in this half
    playSeconds: 0, // real seconds since the last kick-off (press grace window)
    score: [0, 0],
    scorers: [], // { team, name, minute, half }
    stats: [
      { shots: 0, onTarget: 0, passes: 0, saves: 0 },
      { shots: 0, onTarget: 0, passes: 0, saves: 0 },
    ],
    possession: 'home', // which team has the ball (or last had it)
    carrier: null, // the player dribbling the ball, or null when it is loose
    lastGoal: null, // { team, scorer, minute } for the GOAL banner
    goalSide: 0, // +1 home just scored, -1 away just scored
    goalRealAge: 0, // real seconds since the goal (drives the slow-motion beat)
    shake: 0, // screen shake in px, decays
    hitStop: 0, // frozen seconds after a big moment (goal, hard shot)
    // Which way each team attacks this half: home attacks right in half 1.
    attackingRight(teamId) {
      const homeAttacksRight = this.half === 1;
      if (teamId === 'home') return homeAttacksRight;
      return !homeAttacksRight;
    },
    /** The clock as the crowd sees it: minutes:seconds of a 45-minute half. */
    displayClock() {
      const shown = (this.halfSeconds / HALF_SECONDS) * DISPLAY_MINUTES_PER_HALF * 60;
      const total = Math.min(DISPLAY_MINUTES_PER_HALF * 60, Math.floor(shown));
      const mm = String(Math.floor(total / 60)).padStart(2, '0');
      const ss = String(total % 60).padStart(2, '0');
      return `${mm}:${ss}`;
    },
    displayMinute() {
      return Math.min(
        DISPLAY_MINUTES_PER_HALF,
        Math.floor((this.halfSeconds / HALF_SECONDS) * DISPLAY_MINUTES_PER_HALF) + 1,
      );
    },
  };
  placeForKickoff(match, 'home');
  return match;
}

/** Put every player on their slot and the ball on the centre spot. */
export function placeForKickoff(match, kickoffTeamId) {
  for (const team of match.teams) {
    const attackingRight = match.attackingRight(team.id);
    for (const player of team.players) {
      const slot = FORMATION_SLOTS[player.index];
      let fx = slot.fx;
      if (!attackingRight) fx = 1 - fx;
      // The kick-off team's forward and midfielder start at the centre spot.
      if (team.id === kickoffTeamId && player.role === 'FW') {
        player.x = PITCH.cx - (attackingRight ? 26 : -26);
        player.y = PITCH.cy + 14;
      } else if (team.id === kickoffTeamId && player.role === 'MF') {
        player.x = PITCH.cx - (attackingRight ? 14 : -14);
        player.y = PITCH.cy - 12;
      } else {
        player.x = PITCH.left + fx * PITCH.w;
        player.y = PITCH.top + slot.fy * PITCH.h;
      }
      player.vx = 0;
      player.vy = 0;
      player.facing = attackingRight ? 0 : Math.PI;
      player.hasBall = false;
      player.targetX = player.x;
      player.targetY = player.y;
      player.targetSpeed = 0;
      player.tackleTimer = 0;
      player.tackleCooldown = 0;
      player.diveTimer = 0;
      player.celebrating = false;
      player.runX = 0;
      player.runY = 0;
    }
  }
  match.ball.reset(PITCH.cx, PITCH.cy);
  match.carrier = null;
  match.possession = kickoffTeamId;
  match.playSeconds = 0;
  match.celebration = null;
  match.setPiece = null;
}

/** Start the match from the title screen. `mode` is '1p' or '2p'. */
export function startMatch(match, mode) {
  if (mode) match.mode = mode;
  match.phase = 'kickoff';
  match.phaseTimer = KICKOFF_PAUSE_SECONDS;
  match.half = 1;
  match.halfSeconds = 0;
  match.score = [0, 0];
  match.scorers = [];
  match.stats = [
    { shots: 0, onTarget: 0, passes: 0, saves: 0 },
    { shots: 0, onTarget: 0, passes: 0, saves: 0 },
  ];
  placeForKickoff(match, 'home');
}

/**
 * Advance the match clock and the phase machine one step. Returns an event
 * string when something notable happens: 'kickoff', 'halftime', 'fulltime'.
 * Goals are reported by the caller through registerGoal.
 */
export function updateMatchClock(match, dt, audio) {
  match.phaseTimer -= dt;

  if (match.phase === 'kickoff') {
    if (match.phaseTimer <= 0) {
      match.phase = 'play';
      // The kick-off team's midfielder takes the ball.
      const team = match.teams.find((t) => t.id === match.possession);
      const taker = team.players.find((p) => p.role === 'MF');
      if (taker) {
        taker.hasBall = true;
        match.carrier = taker;
      }
    }
    return null;
  }

  if (match.phase === 'goal') {
    if (match.phaseTimer <= 0) {
      // Kick off again: the team that conceded restarts.
      const conceding = match.goalSide > 0 ? 'away' : 'home';
      placeForKickoff(match, conceding);
      match.phase = 'kickoff';
      match.phaseTimer = KICKOFF_PAUSE_SECONDS;
    }
    return null;
  }

  if (match.phase === 'halftime') {
    if (match.phaseTimer <= 0) {
      match.half = 2;
      match.halfSeconds = 0;
      placeForKickoff(match, 'away');
      match.phase = 'kickoff';
      match.phaseTimer = KICKOFF_PAUSE_SECONDS;
      return 'second-half';
    }
    return null;
  }

  if (match.phase !== 'play') return null;

  match.halfSeconds += dt;
  match.playSeconds += dt;
  if (match.halfSeconds >= HALF_SECONDS) {
    if (match.half === 1) {
      match.phase = 'halftime';
      match.phaseTimer = HALFTIME_SECONDS;
      if (audio) audio.whistle(2);
      return 'halftime';
    }
    match.phase = 'fulltime';
    match.phaseTimer = 0;
    if (audio) audio.whistle(3);
    return 'fulltime';
  }
  return null;
}

/**
 * Record a goal: score, scorer, banner data, crowd eruption and shake.
 * `scoringTeamId` is 'home' or 'away'. Returns the scorer's name.
 */
export function registerGoal(match, scoringTeamId, audio) {
  const teamIndex = scoringTeamId === 'home' ? 0 : 1;
  match.score[teamIndex] += 1;
  const scorer =
    match.carrier && match.carrier.team === scoringTeamId
      ? match.carrier
      : match.teams[teamIndex].players.find((p) => p.role === 'FW');
  // Cumulative match minute: the second half continues from 45', so the
  // scorer list on the full-time screen stays in chronological order.
  const minute = (match.half - 1) * DISPLAY_MINUTES_PER_HALF + match.displayMinute();
  match.scorers.push({ team: scoringTeamId, name: scorer.name, minute, half: match.half });
  match.lastGoal = { team: scoringTeamId, scorer: scorer.name, minute };
  match.goalSide = scoringTeamId === 'home' ? 1 : -1;
  match.phase = 'goal';
  match.phaseTimer = GOAL_CELEBRATION_SECONDS;
  // The scorer runs to the nearest corner flag to celebrate.
  let cornerX = PITCH.left;
  let cornerY = PITCH.top;
  let best = Infinity;
  for (const cx of [PITCH.left, PITCH.right]) {
    for (const cy of [PITCH.top, PITCH.bottom]) {
      const d = Math.hypot(scorer.x - cx, scorer.y - cy);
      if (d < best) {
        best = d;
        cornerX = cx;
        cornerY = cy;
      }
    }
  }
  match.celebration = { scorer, cornerX, cornerY };
  match.goalRealAge = 0;
  match.shake = 7;
  match.hitStop = 0.15; // freeze the frame on the goal so the moment lands
  crowdCelebrate(match.crowd, match.random);
  if (audio) {
    audio.cheer();
    audio.goalHorn();
    audio.whistle(1);
  }
  return scorer.name;
}

/** The match is over and the result screen is showing. */
export function isFullTime(match) {
  return match.phase === 'fulltime';
}

/** One-line result for the full-time screen, e.g. "Harbor Rovers 2 - 1 Milltown Athletic". */
export function resultLine(match) {
  return `${match.teams[0].name} ${match.score[0]} - ${match.score[1]} ${match.teams[1].name}`;
}

/**
 * Classify a ball that crossed a goal line outside the mouth. `end` is the
 * line it crossed ('left' | 'right'). The team attacking that end gets a
 * corner when a defender touched it last; otherwise the defenders get a
 * goal kick.
 */
export function classifySetPiece(match, end) {
  const attackingAtEnd = (teamId) => {
    const attacksRight = match.attackingRight(teamId);
    return end === 'right' ? attacksRight : !attacksRight;
  };
  const attackingTeam = match.teams.find((t) => attackingAtEnd(t.id));
  const defendingTeam = match.teams.find((t) => t.id !== attackingTeam.id);
  if (match.ball.lastTouch && match.ball.lastTouch === attackingTeam.id) {
    return { type: 'goalkick', team: defendingTeam.id };
  }
  return { type: 'corner', team: attackingTeam.id };
}

/**
 * Set up a corner or goal kick: ball on the spot, the nearest outfielder of
 * the taking team beside it, play paused until the kick is taken. `end` is
 * the goal line the ball crossed.
 */
export function setupSetPiece(match, kind, takingTeamId, end) {
  const ball = match.ball;
  let spotX;
  let spotY;
  if (kind === 'corner') {
    spotX = end === 'left' ? PITCH.left + 16 : PITCH.right - 16;
    spotY = ball.y < PITCH.cy ? PITCH.top + 16 : PITCH.bottom - 16;
  } else {
    spotX = end === 'left' ? PITCH.left + 70 : PITCH.right - 70;
    spotY = PITCH.cy + (ball.y < PITCH.cy ? -40 : 40);
  }
  const team = match.teams.find((t) => t.id === takingTeamId);
  let taker = null;
  let best = Infinity;
  for (const p of team.players) {
    if (p.role === 'GK') continue;
    const d = Math.hypot(p.x - spotX, p.y - spotY);
    if (d < best) {
      best = d;
      taker = p;
    }
  }
  const attackDir = match.attackingRight(takingTeamId) ? 1 : -1;
  const goalX = attackDir > 0 ? PITCH.right : PITCH.left;
  taker.x = spotX - attackDir * 30;
  taker.y = spotY;
  taker.vx = 0;
  taker.vy = 0;
  taker.facing = Math.atan2(PITCH.cy - spotY, goalX - spotX);
  taker.hasBall = false;
  taker.targetX = taker.x;
  taker.targetY = taker.y;
  taker.targetSpeed = 0;
  ball.reset(spotX, spotY);
  match.carrier = null;
  match.setPiece = {
    type: kind,
    team: takingTeamId,
    taker,
    end,
    timer: SETPIECE_AUTO_SECONDS,
    autoTake: false, // the caller sets this: true when the taker is AI-driven
  };
  match.phase = 'setpiece';
  match.phaseTimer = 0;
  return match.setPiece;
}

/** The taker kicks the set piece; play resumes with the ball in flight. */
export function takeSetPiece(match) {
  const sp = match.setPiece;
  if (!sp) return null;
  const taker = sp.taker;
  const team = match.teams.find((t) => t.id === sp.team);
  const attackDir = match.attackingRight(sp.team) ? 1 : -1;
  const goalX = attackDir > 0 ? PITCH.right : PITCH.left;
  let result;
  if (sp.type === 'corner') {
    result = playCorner(match.ball, taker, team.players, goalX, attackDir, match.random);
  } else {
    result = playGoalKick(match.ball, taker, team.players, attackDir);
  }
  const idx = sp.team === 'home' ? 0 : 1;
  match.stats[idx].passes += 1;
  match.setPiece = null;
  match.phase = 'play';
  return result;
}
