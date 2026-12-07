// hud.js — the broadcast bar, the meters and the screens: scoreboard and clock
// up top, stamina and shot-power bars at the bottom, and the title, goal,
// half-time and full-time overlays. The scoreboard and clock are always on
// screen, so every screenshot proves the match is real and can end.

import { CANVAS_H, CANVAS_W, COLOURS, GOAL_CELEBRATION_SECONDS } from './constants.js';
import { resultLine } from './match.js';

/** The top bar: team shorts, score, clock and half. Always visible in play. */
export function drawScoreboard(ctx, match) {
  const home = match.teams[0];
  const away = match.teams[1];
  const barW = 460;
  const barH = 44;
  const x = (CANVAS_W - barW) / 2;
  const y = 14;
  ctx.fillStyle = COLOURS.hudBar;
  roundRect(ctx, x, y, barW, barH, 8);
  ctx.fill();

  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${home.short}  ${match.score[0]}  –  ${match.score[1]}  ${away.short}`, CANVAS_W / 2, y + 16);
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillStyle = '#cfe3ff';
  const halfLabel = match.phase === 'fulltime' ? 'FULL TIME' : match.half === 1 ? '1ST HALF' : '2ND HALF';
  ctx.fillText(`${match.displayClock()}   ·   ${halfLabel}`, CANVAS_W / 2, y + 35);
}

/** Bottom meters: the controlled player's stamina, and the shot-power meter. */
export function drawMeters(ctx, controlled, chargeLevel) {
  if (!controlled) return;
  const barW = 220;
  const barH = 10;
  const x = (CANVAS_W - barW) / 2;
  const y = CANVAS_H - 40;
  ctx.fillStyle = 'rgba(8,18,30,0.7)';
  roundRect(ctx, x - 8, y - 20, barW + 16, 58, 8);
  ctx.fill();

  // Stamina.
  ctx.fillStyle = '#334155';
  ctx.fillRect(x, y, barW, barH);
  ctx.fillStyle = controlled.stamina < 25 ? '#ef4444' : '#4ade80';
  ctx.fillRect(x, y, (barW * controlled.stamina) / 100, barH);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`STAMINA  ${controlled.name}  #${controlled.number}`, x, y - 8);

  // Shot power, shown while charging (and a faint track otherwise).
  if (chargeLevel > 0) {
    const py = y + 20;
    ctx.fillStyle = '#334155';
    ctx.fillRect(x, py, barW, barH);
    ctx.fillStyle = chargeLevel > 0.66 ? '#ef4444' : chargeLevel > 0.33 ? '#f59e0b' : '#4ade80';
    ctx.fillRect(x, py, barW * chargeLevel, barH);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('SHOT POWER — release to shoot', x, py + 20);
  }
}

/** Small control reminder along the bottom edge during play. */
export function drawControlsHint(ctx) {
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('WASD move  ·  J / click pass  ·  T through ball  ·  hold K shoot  ·  Shift sprint  ·  P demo  ·  M mute', 16, CANVAS_H - 12);
}

/** The GOAL banner: big, centred, with the scorer and the minute. */
export function drawGoalBanner(ctx, match, time) {
  const goal = match.lastGoal;
  if (!goal) return;
  const team = match.teams.find((t) => t.id === goal.team);
  const pop = Math.min(1, (GOAL_BANNER_AGE(match) / 0.18));
  ctx.save();
  ctx.translate(CANVAS_W / 2, 300);
  ctx.scale(0.8 + 0.2 * pop, 0.8 + 0.2 * pop);
  ctx.globalAlpha = Math.min(1, GOAL_BANNER_AGE(match) * 4);
  ctx.fillStyle = 'rgba(8,18,30,0.78)';
  roundRect(ctx, -260, -58, 520, 116, 14);
  ctx.fill();
  ctx.fillStyle = COLOURS.accent;
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GOAL!', 0, -12);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillText(`${goal.scorer}  ·  ${team.name}  ·  ${goal.minute}'`, 0, 36);
  ctx.restore();
}

function GOAL_BANNER_AGE(match) {
  // Seconds since the goal phase began.
  return GOAL_CELEBRATION_SECONDS - match.phaseTimer;
}

/** Title screen: the game's name, the fixture, the controls, kick off. */
export function drawTitle(ctx, match) {
  overlay(ctx, 0.72);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLOURS.accent;
  ctx.font = 'bold 72px system-ui, sans-serif';
  ctx.fillText('HARBOR CUP', CANVAS_W / 2, 190);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 26px system-ui, sans-serif';
  ctx.fillText('Five-a-side football  ·  Harbor Rovers vs Milltown Athletic', CANVAS_W / 2, 258);
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillStyle = '#dbeafe';
  const lines = [
    'WASD / arrows — move the ringed player',
    'J or click — pass (aim with the mouse)  ·  T — through ball',
    'Hold K or Space — charge a shot, release to fire  ·  Shift — sprint',
    'Without the ball: J switches player, K tackles. Stamina drains as you sprint.',
    'Two 45-minute halves on a fast clock. First to the final whistle wins.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, CANVAS_W / 2, 316 + i * 30));
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  const pulse = 0.65 + Math.sin(performance.now() / 300) * 0.35;
  ctx.globalAlpha = pulse;
  ctx.fillText('Press ENTER or click to kick off', CANVAS_W / 2, 512);
  ctx.globalAlpha = 1;
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#9fb4c8';
  ctx.fillText('P — watch a demo match (autopilot)  ·  M — mute', CANVAS_W / 2, 552);
}

/** Half-time card, shown while the ends are swapped. */
export function drawHalftime(ctx, match) {
  overlay(ctx, 0.6);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.fillText('HALF TIME', CANVAS_W / 2, 300);
  ctx.font = '600 26px system-ui, sans-serif';
  ctx.fillText(`${match.teams[0].short} ${match.score[0]} – ${match.score[1]} ${match.teams[1].short}`, CANVAS_W / 2, 366);
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillStyle = '#dbeafe';
  ctx.fillText('Ends swapped — second half kicks off shortly', CANVAS_W / 2, 412);
}

/** Full-time result screen: the score, the scorers and the match stats. */
export function drawFulltime(ctx, match) {
  overlay(ctx, 0.78);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLOURS.accent;
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.fillText('FULL TIME', CANVAS_W / 2, 132);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText(resultLine(match), CANVAS_W / 2, 192);

  // Scorers, grouped by player with their minutes, in the order the goals
  // were scored — one line per scorer, however many goals there were.
  let y = 240;
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillStyle = '#dbeafe';
  ctx.fillText('SCORERS', CANVAS_W / 2, y);
  y += 28;
  ctx.font = '16px system-ui, sans-serif';
  if (match.scorers.length === 0) {
    ctx.fillText('No goals — a goalless draw.', CANVAS_W / 2, y);
    y += 24;
  } else {
    const grouped = [];
    for (const s of match.scorers) {
      const line = grouped.find((g) => g.name === s.name && g.team === s.team);
      if (line) line.minutes.push(s.minute);
      else grouped.push({ name: s.name, team: s.team, minutes: [s.minute] });
    }
    for (const g of grouped) {
      const team = match.teams.find((t) => t.id === g.team);
      ctx.fillStyle = team.id === 'home' ? '#93c5fd' : '#fca5a5';
      const tally = g.minutes.length > 1 ? ` (${g.minutes.length})` : '';
      ctx.fillText(`${g.name}  ${g.minutes.map((m) => `${m}'`).join(', ')}${tally}  (${team.short})`, CANVAS_W / 2, y);
      y += 23;
    }
  }

  // Match stats.
  y += 22;
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillText('MATCH STATS', CANVAS_W / 2, y);
  y += 26;
  ctx.font = '15px system-ui, sans-serif';
  const rows = [
    ['Shots', match.stats[0].shots, match.stats[1].shots],
    ['On target', match.stats[0].onTarget, match.stats[1].onTarget],
    ['Passes', match.stats[0].passes, match.stats[1].passes],
    ['Saves', match.stats[0].saves, match.stats[1].saves],
  ];
  for (const row of rows) {
    ctx.fillStyle = '#dbeafe';
    ctx.fillText(`${match.teams[0].short}  ${row[1]}`, CANVAS_W / 2 - 190, y);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(row[0], CANVAS_W / 2, y);
    ctx.fillStyle = '#dbeafe';
    ctx.fillText(`${row[2]}  ${match.teams[1].short}`, CANVAS_W / 2 + 190, y);
    y += 24;
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 21px system-ui, sans-serif';
  const pulse = 0.65 + Math.sin(performance.now() / 300) * 0.35;
  ctx.globalAlpha = pulse;
  ctx.fillText('Press R to play again', CANVAS_W / 2, y + 22);
  ctx.globalAlpha = 1;
}

function overlay(ctx, alpha) {
  ctx.fillStyle = `rgba(6,14,24,${alpha})`;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
