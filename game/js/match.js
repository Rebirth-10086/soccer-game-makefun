// match.js — the match itself: clock, halves, kick-offs, goals, full time,
// the score, the scorer list and the stats the full-time screen shows.
// The match always ends: two halves on a scaled clock, then a result screen.

import { createBall } from './ball.js';
import { createPlayer } from './players.js';
import { createCrowd, crowdCelebrate } from './crowd.js';
import {
  DISPLAY_MINUTES_PER_HALF,
  GOAL_CELEBRATION_SECONDS,
  HALF_SECONDS,
  HALFTIME_SECONDS,
  KICKOFF_PAUSE_SECONDS,
  PITCH,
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
    phase: 'title', // title | kickoff | play | goal | halftime | fulltime
    phaseTimer: 0,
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
      player.runX = 0;
      player.runY = 0;
    }
  }
  match.ball.reset(PITCH.cx, PITCH.cy);
  match.carrier = null;
  match.possession = kickoffTeamId;
  match.playSeconds = 0;
}

/** Start the match from the title screen. */
export function startMatch(match) {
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
