// ball.js — the ball: ground position (x, y) plus a height (z) so shots can rise.
// The shadow stays on the grass at (x, y) while the drawn ball lifts and grows
// with z; that separation is what sells a rising shot in a flat top-down view.

import {
  BALL_AIR_FRICTION,
  BALL_FRICTION,
  BALL_GRAVITY,
  BALL_RADIUS,
  BALL_RESTITUTION,
  GOAL,
  PITCH,
} from './constants.js';

export function createBall() {
  return {
    x: PITCH.cx,
    y: PITCH.cy,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    // Who last touched it, for the scorer list ('home' | 'away' | null).
    lastTouch: null,
    // How fast the ball is travelling across the grass right now.
    speed() {
      return Math.hypot(this.vx, this.vy);
    },
    // True while the ball is in the air high enough that nobody can trap it.
    airborne() {
      return this.z > 26;
    },
    reset(x, y) {
      this.x = x;
      this.y = y;
      this.z = 0;
      this.vx = 0;
      this.vy = 0;
      this.vz = 0;
      this.lastTouch = null;
    },
  };
}

/** Kick the ball in a direction: speed across the grass, plus an upward pop. */
export function kickBall(ball, angle, speed, heightSpeed, kickerTeam) {
  ball.vx = Math.cos(angle) * speed;
  ball.vy = Math.sin(angle) * speed;
  ball.vz = heightSpeed;
  ball.lastTouch = kickerTeam;
}

/**
 * Move the ball one fixed step. Returns 'goal-home' | 'goal-away' when the ball
 * crosses a goal line inside the mouth, 'out-left' | 'out-right' when it
 * crosses a goal line outside the mouth (a corner or goal kick), 'post' when
 * it clangs a post, else null. The touchlines rebound (indoor rules): the ball
 * never goes out over the sides, so there are no throw-ins.
 */
export function updateBall(ball, dt) {
  const drag = ball.z > 0.5 ? BALL_AIR_FRICTION : BALL_FRICTION;
  const damp = Math.exp(-drag * dt);
  ball.vx *= damp;
  ball.vy *= damp;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  // Height: gravity pulls z back to the grass.
  if (ball.z > 0 || ball.vz > 0) {
    ball.z += ball.vz * dt;
    ball.vz -= BALL_GRAVITY * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = 0;
    }
  }

  const mouthTop = PITCH.cy - GOAL.mouthHalf;
  const mouthBottom = PITCH.cy + GOAL.mouthHalf;
  const inMouth = ball.y > mouthTop && ball.y < mouthBottom;

  // Goal lines: inside the mouth the ball may cross into the net. Home attacks
  // right, so the right-hand net is a home goal and the left-hand net is away's.
  if (ball.x - BALL_RADIUS < PITCH.left && inMouth && ball.z < 90) {
    if (ball.x < PITCH.left - GOAL.depth) return 'goal-away';
  }
  if (ball.x + BALL_RADIUS > PITCH.right && inMouth && ball.z < 90) {
    if (ball.x > PITCH.right + GOAL.depth) return 'goal-home';
  }

  // Walls: rebound off the touchlines. A ball that crosses a goal line
  // outside the mouth is a set piece (corner or goal kick), not a rebound:
  // stop it dead on the line and let the caller classify it from the ball's
  // last touch. A high ball (z >= 90) sails over and rebounds as before, so
  // a rising shot cannot manufacture a corner.
  if (ball.y - BALL_RADIUS < PITCH.top) {
    ball.y = PITCH.top + BALL_RADIUS;
    ball.vy = Math.abs(ball.vy) * BALL_RESTITUTION;
  }
  if (ball.y + BALL_RADIUS > PITCH.bottom) {
    ball.y = PITCH.bottom - BALL_RADIUS;
    ball.vy = -Math.abs(ball.vy) * BALL_RESTITUTION;
  }
  if (!inMouth) {
    if (ball.x - BALL_RADIUS < PITCH.left) {
      if (ball.z < 90) {
        ball.x = PITCH.left - BALL_RADIUS;
        ball.vx = 0;
        ball.vy = 0;
        return 'out-left';
      }
      ball.x = PITCH.left + BALL_RADIUS;
      ball.vx = Math.abs(ball.vx) * BALL_RESTITUTION;
    }
    if (ball.x + BALL_RADIUS > PITCH.right) {
      if (ball.z < 90) {
        ball.x = PITCH.right + BALL_RADIUS;
        ball.vx = 0;
        ball.vy = 0;
        return 'out-right';
      }
      ball.x = PITCH.right - BALL_RADIUS;
      ball.vx = -Math.abs(ball.vx) * BALL_RESTITUTION;
    }
  } else {
    // Inside the mouth the ball may sit in the net; keep it from escaping
    // sideways through the net's back, and let the posts deflect it.
    if (ball.x < PITCH.left - GOAL.depth) {
      ball.x = PITCH.left - GOAL.depth;
      ball.vx = Math.abs(ball.vx) * 0.3;
    }
    if (ball.x > PITCH.right + GOAL.depth) {
      ball.x = PITCH.right + GOAL.depth;
      ball.vx = -Math.abs(ball.vx) * 0.3;
    }
  }

  // Posts: two small circles at each mouth corner; the ball bounces off them.
  let hitPost = false;
  for (const gx of [PITCH.left, PITCH.right]) {
    for (const gy of [mouthTop, mouthBottom]) {
      const dx = ball.x - gx;
      const dy = ball.y - gy;
      const dist = Math.hypot(dx, dy);
      const min = BALL_RADIUS + GOAL.postRadius;
      if (dist > 0 && dist < min && ball.z < 40) {
        const nx = dx / dist;
        const ny = dy / dist;
        ball.x = gx + nx * min;
        ball.y = gy + ny * min;
        const dot = ball.vx * nx + ball.vy * ny;
        if (dot < 0) {
          ball.vx -= 2 * dot * nx * BALL_RESTITUTION;
          ball.vy -= 2 * dot * ny * BALL_RESTITUTION;
          hitPost = true;
        }
      }
    }
  }
  return hitPost ? 'post' : null;
}

/** Is the ball loose enough for a player to trap it (slow, on the ground)? */
export function ballIsTrappable(ball) {
  return ball.z < 26 && ball.speed() < 340;
}
