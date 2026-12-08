// render.js — everything drawn: the stands and crowd, the marked pitch, the
// goals, the players, and the ball with its shadow. Pure drawing: it reads the
// match state and paints it, and holds no game logic of its own.

import { crowdBounce } from './crowd.js';
import {
  BALL_RADIUS,
  CANVAS_H,
  CANVAS_W,
  COLOURS,
  GOAL,
  PITCH,
  PLAYER_RADIUS,
} from './constants.js';

function drawStands(ctx) {
  ctx.fillStyle = COLOURS.stand;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  // Advertising boards around the pitch edge.
  ctx.fillStyle = COLOURS.standEdge;
  ctx.fillRect(PITCH.left - 14, PITCH.top - 14, PITCH.w + 28, 8);
  ctx.fillRect(PITCH.left - 14, PITCH.bottom + 6, PITCH.w + 28, 8);
  ctx.fillRect(PITCH.left - 14, PITCH.top - 14, 8, PITCH.h + 28);
  ctx.fillRect(PITCH.right + 6, PITCH.top - 14, 8, PITCH.h + 28);
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#9fb4c8';
  ctx.fillText('HARBOR CUP  ·  TOP-DECK STAND  ·  FIVE-A-SIDE', CANVAS_W / 2, PITCH.top - 10 + 4);
  ctx.fillText('HARBOR ROVERS  ·  MILLTOWN ATHLETIC', CANVAS_W / 2, PITCH.bottom + 10);
}

function drawCrowd(ctx, crowd, time) {
  for (const dot of crowd.dots) {
    const lift = crowdBounce(crowd, dot, time);
    ctx.fillStyle = dot.colour;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y - lift, dot.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPitch(ctx) {
  // Mow stripes.
  const stripes = 10;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? COLOURS.grassLight : COLOURS.grassDark;
    const x = PITCH.left + (PITCH.w / stripes) * i;
    ctx.fillRect(x, PITCH.top, PITCH.w / stripes + 1, PITCH.h);
  }

  ctx.strokeStyle = COLOURS.line;
  ctx.fillStyle = COLOURS.line;
  ctx.lineWidth = 2.5;

  // Boundary.
  ctx.strokeRect(PITCH.left, PITCH.top, PITCH.w, PITCH.h);
  // Halfway line and centre circle.
  ctx.beginPath();
  ctx.moveTo(PITCH.cx, PITCH.top);
  ctx.lineTo(PITCH.cx, PITCH.bottom);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.cx, PITCH.cy, 62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.cx, PITCH.cy, 4, 0, Math.PI * 2);
  ctx.fill();

  // Boxes at both ends: penalty box, six-yard box, penalty spot, corner arcs.
  for (const side of [1, -1]) {
    const gx = side === 1 ? PITCH.left : PITCH.right;
    const dir = side === 1 ? 1 : -1;
    ctx.strokeRect(
      Math.min(gx, gx + dir * 128),
      PITCH.cy - 118,
      128,
      236,
    );
    ctx.strokeRect(
      Math.min(gx, gx + dir * 52),
      PITCH.cy - 62,
      52,
      124,
    );
    ctx.beginPath();
    ctx.arc(gx + dir * 88, PITCH.cy, 4, 0, Math.PI * 2);
    ctx.fill();
    // Corner arcs: quarter-circles hugging each corner of the pitch.
    for (const cy of [PITCH.top, PITCH.bottom]) {
      const startAngle = side === 1
        ? (cy === PITCH.top ? 0 : -Math.PI / 2)
        : (cy === PITCH.top ? Math.PI / 2 : Math.PI);
      ctx.beginPath();
      ctx.arc(gx, cy, 14, startAngle, startAngle + Math.PI / 2);
      ctx.stroke();
    }
  }
}

function drawGoal(ctx, side) {
  // side: -1 is the left goal, +1 the right goal. Net box outside the line.
  const gx = side === -1 ? PITCH.left : PITCH.right;
  const netX = side === -1 ? gx - GOAL.depth : gx;
  const top = PITCH.cy - GOAL.mouthHalf;
  const bottom = PITCH.cy + GOAL.mouthHalf;
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(netX, top, GOAL.depth, GOAL.mouthHalf * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1;
  for (let x = netX; x <= netX + GOAL.depth; x += 6) {
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
    ctx.stroke();
  }
  for (let y = top; y <= bottom; y += 6) {
    ctx.beginPath();
    ctx.moveTo(netX, y);
    ctx.lineTo(netX + GOAL.depth, y);
    ctx.stroke();
  }
  // Posts and crossbar.
  ctx.fillStyle = '#ffffff';
  for (const py of [top, bottom]) {
    ctx.beginPath();
    ctx.arc(gx, py, GOAL.postRadius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPlayer(ctx, player, active, time) {
  const team = player.teamRef;
  const kit = player.role === 'GK' ? team.keeperKit : team.kit;
  const trim = player.role === 'GK' ? team.keeperTrim : team.trim;

  // A celebrating scorer bounces on the spot, arms in the air.
  const bounce = player.celebrating ? Math.abs(Math.sin(time * 7)) * 5 : 0;
  const px = player.x;
  const py = player.y - bounce;

  // Ground shadow.
  ctx.fillStyle = COLOURS.shadow;
  ctx.beginPath();
  ctx.ellipse(player.x, player.y + PLAYER_RADIUS * 0.8, PLAYER_RADIUS, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Active-player ring: the one you control, so it reads at a glance.
  if (active) {
    ctx.strokeStyle = COLOURS.accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(px, py, PLAYER_RADIUS + 6 + Math.sin(time * 5) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Kit disc with trim ring.
  ctx.fillStyle = kit;
  ctx.beginPath();
  ctx.arc(px, py, PLAYER_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = trim;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px, py, PLAYER_RADIUS - 1, 0, Math.PI * 2);
  ctx.stroke();

  // Arms raised while celebrating: two lines thrown up from the disc.
  if (player.celebrating) {
    ctx.strokeStyle = trim;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px - 6, py - 6);
    ctx.lineTo(px - 13, py - 24);
    ctx.moveTo(px + 6, py - 6);
    ctx.lineTo(px + 13, py - 24);
    ctx.stroke();
  }

  // Facing wedge: a small nose showing which way the player runs.
  const fx = Math.cos(player.facing);
  const fy = Math.sin(player.facing);
  ctx.fillStyle = trim;
  ctx.beginPath();
  ctx.moveTo(px + fx * (PLAYER_RADIUS + 5), py + fy * (PLAYER_RADIUS + 5));
  ctx.lineTo(px - fy * 5 + fx * (PLAYER_RADIUS - 4), py + fx * 5 + fy * (PLAYER_RADIUS - 4));
  ctx.lineTo(px + fy * 5 + fx * (PLAYER_RADIUS - 4), py - fx * 5 + fy * (PLAYER_RADIUS - 4));
  ctx.closePath();
  ctx.fill();

  // Shirt number.
  ctx.fillStyle = player.role === 'GK' ? '#1f2937' : '#ffffff';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(player.number), px, py + 0.5);

  // Stamina bar over the active player and over the ball carrier, so the
  // stamina system reads in every screenshot, human or autopilot.
  if (active || player.hasBall) {
    const w = 34;
    const h = 4;
    const x = px - w / 2;
    const y = py - PLAYER_RADIUS - 13;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = player.stamina < 25 ? '#ef4444' : '#4ade80';
    ctx.fillRect(x, y, (w * player.stamina) / 100, h);
  }
}

function drawBall(ctx, ball, time) {
  // Motion trail on a hard shot: a short fading streak behind the ball.
  const speed = ball.speed();
  if (speed > 480 && ball.z < 40) {
    const len = Math.min(34, speed * 0.05);
    const nx = ball.vx / speed;
    const ny = ball.vy / speed;
    const grad = ctx.createLinearGradient(
      ball.x,
      ball.y,
      ball.x - nx * len,
      ball.y - ny * len,
    );
    grad.addColorStop(0, 'rgba(255,255,255,0.75)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = BALL_RADIUS * 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ball.x, ball.y);
    ctx.lineTo(ball.x - nx * len, ball.y - ny * len);
    ctx.stroke();
  }

  // Ground shadow stays at (x, y); it shrinks and fades as the ball rises.
  const shadowScale = Math.max(0.45, 1 - ball.z / 260);
  ctx.fillStyle = `rgba(0,0,0,${0.32 * shadowScale})`;
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + 3, BALL_RADIUS * 1.5 * shadowScale, BALL_RADIUS * 0.6 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // The ball itself lifts off the shadow and grows with height.
  const lift = ball.z * 0.85;
  const scale = 1 + ball.z / 240;
  const bx = ball.x;
  const by = ball.y - lift;
  const r = BALL_RADIUS * scale;
  ctx.fillStyle = COLOURS.ball;
  ctx.beginPath();
  ctx.arc(bx, by, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Classic pentagon patches, rotating slowly so the spin reads.
  ctx.fillStyle = COLOURS.ballMark;
  const rot = time * 2 + ball.x * 0.01;
  for (let i = 0; i < 3; i++) {
    const a = rot + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(bx + Math.cos(a) * r * 0.45, by + Math.sin(a) * r * 0.45, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(bx, by, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
}

function drawConfetti(ctx, crowd) {
  for (const piece of crowd.confetti) {
    ctx.save();
    ctx.translate(piece.x, piece.y);
    ctx.rotate(piece.angle);
    ctx.fillStyle = piece.colour;
    ctx.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
    ctx.restore();
  }
}

/** Paint one frame of the match. `controlled` / `controlled2` are the human
 *  players (or null). */
export function render(ctx, match, controlled, time, controlled2) {
  ctx.save();
  // Screen shake after a goal: a few pixels that decay fast.
  if (match.shake > 0.2) {
    const s = match.shake;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    match.shake *= 0.86;
  }
  drawStands(ctx);
  drawCrowd(ctx, match.crowd, time);
  drawPitch(ctx);
  drawGoal(ctx, -1);
  drawGoal(ctx, 1);

  // Players, sorted so the ball carrier draws on top.
  const all = match.teams.flatMap((t) => t.players);
  const sorted = [...all].sort((a, b) => (a.hasBall ? 1 : 0) - (b.hasBall ? 1 : 0));
  for (const player of sorted) {
    drawPlayer(ctx, player, player === controlled || player === controlled2, time);
  }
  drawBall(ctx, match.ball, time);
  drawConfetti(ctx, match.crowd);
  ctx.restore();
}
