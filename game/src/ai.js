// ai.js — the five rival drivers. Each one races the same circuit, brakes
// for corners, holds its own racing line, and rubber-bands gently so the
// field stays close for a whole race (criterion 2).

import { track, curvatureAt, pointAt } from './track.js';

// Five rivals, distinct colours and silhouettes (the renderer varies body
// length and roof shape by `shape`). `skill` is their base pace.
export const RIVALS = [
  { name: 'Crimson Dart', color: '#e5484d', dark: '#8f2b2f', shape: 'dart', skill: 0.985, lateral: -26 },
  { name: 'Teal Comet', color: '#2fb8a6', dark: '#1c6f64', shape: 'hatch', skill: 0.965, lateral: 24 },
  { name: 'Violet Bolt', color: '#8b5cf6', dark: '#553a94', shape: 'long', skill: 0.95, lateral: -12 },
  { name: 'Lime Streak', color: '#a3c614', dark: '#637a0c', shape: 'dart', skill: 0.93, lateral: 30 },
  { name: 'Ice Falcon', color: '#e8eef4', dark: '#8a97a3', shape: 'fin', skill: 0.915, lateral: -32 },
];

const BASE_SPEED = 470; // rivals' flat-out pace, before skill and corners

export function makeRivals() {
  return RIVALS.map((r, i) => ({
    ...r,
    s: -40 - i * 34, // staggered on the grid behind the line
    speed: 0,
    x: 0,
    y: 0,
    angle: 0,
    wobble: i * 1.7,
    finished: false,
    finishTime: 0,
  }));
}

export function placeRivalsOnGrid(rivals) {
  for (const r of rivals) {
    const [x, y, tx, ty] = pointAt(r.s);
    r.x = x + -ty * r.lateral;
    r.y = y + tx * r.lateral;
    r.angle = Math.atan2(ty, tx);
  }
}

// One AI step. `playerS` is the player's total distance (for rubber-band).
// Returns nothing; the rival's x/y/angle/speed are updated in place.
export function stepRival(r, playerS, dt, time) {
  // Corner ahead: brake early — the target speed drops with curvature.
  const corner = curvatureAt(r.s + 130, 110);
  let target = BASE_SPEED * r.skill * (1 - corner * 0.62);

  // Rubber-band: a rival far behind the player gains pace, one far ahead
  // eases off, so the pack never strings out. Capped so it never looks fake.
  const gap = playerS - r.s;
  if (gap > 260) target *= 1.10;
  else if (gap > 120) target *= 1.05;
  else if (gap < -320) target *= 0.93;
  else if (gap < -160) target *= 0.97;

  // Ease toward the target speed (braking is stronger than accelerating).
  const rate = target < r.speed ? 620 : 380;
  r.speed += Math.max(-rate * dt, Math.min(rate * dt, target - r.speed));
  r.s += r.speed * dt;

  // Racing line: the rival's lateral offset breathes a little so the cars
  // do not drive in a dead-straight train.
  const breathe = Math.sin(time * 0.5 + r.wobble) * 8;
  const lat = r.lateral + breathe;
  const [x, y, tx, ty] = pointAt(r.s);
  r.x = x + -ty * lat;
  r.y = y + tx * lat;
  r.angle = Math.atan2(ty, tx);
}

// Where a rival is in the race, in laps + distance, for positions.
export function rivalProgress(r) {
  return r.s;
}
