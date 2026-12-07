// crowd.js — the crowd in the stands around the pitch, plus goal confetti.
// The crowd is a strip of coloured dots that sits still during play and
// bounces when a goal goes in, so the goal moment reads differently in a
// still frame: dots lifted off their seats, confetti in the air.

import { COLOURS } from './constants.js';

/** Build the crowd: dots packed into the stands on all four sides. */
export function createCrowd(random) {
  const dots = [];
  const palette = [COLOURS.crowdA, COLOURS.crowdB, COLOURS.crowdC, COLOURS.crowdD];
  function addDot(x, y) {
    dots.push({
      x,
      y,
      r: 2.2 + random() * 1.6,
      colour: palette[Math.floor(random() * palette.length)],
      phase: random() * Math.PI * 2,
      speed: 6 + random() * 5,
    });
  }
  // Top and bottom stands.
  for (let x = 30; x < 1250; x += 9) {
    for (let y = 18; y < 78; y += 10) addDot(x + (random() - 0.5) * 4, y);
    for (let y = 648; y < 706; y += 10) addDot(x + (random() - 0.5) * 4, y);
  }
  // Left and right stands (outside the goals' net area).
  for (let y = 100; y < 620; y += 10) {
    for (let x = 16; x < 96; x += 9) addDot(x, y + (random() - 0.5) * 4);
    for (let x = 1188; x < 1266; x += 9) addDot(x, y + (random() - 0.5) * 4);
  }
  return {
    dots,
    excitement: 0, // 0 calm … 1 bouncing after a goal
    confetti: [],
  };
}

/** A goal just went in: the crowd erupts and confetti falls. */
export function crowdCelebrate(crowd, random) {
  crowd.excitement = 1;
  for (let i = 0; i < 160; i++) {
    crowd.confetti.push({
      x: 60 + random() * 1160,
      y: -10 - random() * 120,
      vx: (random() - 0.5) * 60,
      vy: 90 + random() * 140,
      size: 3 + random() * 4,
      colour: ['#ffd23f', '#2563eb', '#dc2626', '#ffffff', '#16a34a'][
        Math.floor(random() * 5)
      ],
      spin: (random() - 0.5) * 8,
      angle: random() * Math.PI,
    });
  }
}

export function updateCrowd(crowd, dt) {
  crowd.excitement = Math.max(0, crowd.excitement - dt * 0.35);
  for (const piece of crowd.confetti) {
    piece.x += piece.vx * dt;
    piece.y += piece.vy * dt;
    piece.angle += piece.spin * dt;
  }
  crowd.confetti = crowd.confetti.filter((p) => p.y < 740);
}

/** How high a dot bounces right now: calm play barely moves, a goal erupts. */
export function crowdBounce(crowd, dot, time) {
  const amp = 0.6 + crowd.excitement * 7;
  return Math.abs(Math.sin(time * dot.speed + dot.phase)) * amp * (0.3 + crowd.excitement);
}
