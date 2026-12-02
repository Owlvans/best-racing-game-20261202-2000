// car.js — player car physics: acceleration, braking, steering, drift,
// off-track slowdown and barrier scrapes. One car, one job.

import { track, nearestSample, lateralOffset, TRACK_HALF_WIDTH } from './track.js';

export const PLAYER = {
  name: 'Amber Comet',
  color: '#f5a623',
  dark: '#b97a12',
  length: 46,
  width: 22,
};

const ACCEL = 460; // units / s^2
const BRAKE = 720;
const REVERSE_MAX = 140;
const TOP_SPEED = 560; // ~310 km/h on the HUD scale
const GRIP = 7.5; // how fast lateral velocity bleeds off (lower = driftier)
const STEER_RATE = 2.6; // rad / s at full lock, scaled by speed

export function makePlayerCar() {
  return {
    ...PLAYER,
    x: 0,
    y: 0,
    angle: 0,
    speed: 0, // forward speed along the car's heading
    slide: 0, // lateral velocity: the drift component
    sample: 0, // nearest centreline sample, for the off-track test
    offTrack: false,
    scraping: false,
    drifting: false,
    steer: 0,
  };
}

// Place the car on the grid, just behind the start line.
export function placeOnGrid(car, s, lateral, angle) {
  const raw = Math.floor((s / track.length) * track.samples);
  const i = ((raw % track.samples) + track.samples) % track.samples;
  const p = track.pts[i];
  const t = track.tangent[i];
  car.x = p[0] + -t[1] * lateral;
  car.y = p[1] + t[0] * lateral;
  car.angle = Math.atan2(t[1], t[0]);
  car.speed = 0;
  car.slide = 0;
  car.sample = i;
}

// One physics step. `input` is {up, down, left, right}. Returns an event
// bag the renderer and race logic read: {spark: bool, scrape: bool}.
export function stepPlayer(car, input, dt) {
  const ev = { spark: false, scrape: false, drift: false };

  // Steering: less lock at very high speed, none when parked.
  const speedFactor = Math.min(1, Math.abs(car.speed) / 180);
  const steerTarget = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  car.steer += (steerTarget - car.steer) * Math.min(1, dt * 10);
  const steerAuthority = STEER_RATE * (0.45 + 0.55 * (1 - Math.min(1, Math.abs(car.speed) / TOP_SPEED)));
  car.angle += car.steer * steerAuthority * speedFactor * dt * Math.sign(car.speed || 1);

  // Longitudinal: accelerate, brake, reverse.
  if (input.up) car.speed += ACCEL * dt;
  else if (!input.down) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 60 * dt); // coast drag
  if (input.down) {
    if (car.speed > 5) car.speed -= BRAKE * dt;
    else car.speed = Math.max(car.speed - ACCEL * 0.5 * dt, -REVERSE_MAX);
  }
  car.speed -= car.speed * 0.12 * dt; // rolling drag

  // Drift: hard steering at speed builds lateral slide; grip bleeds it off.
  const wantDrift = Math.abs(car.steer) > 0.75 && Math.abs(car.speed) > 300;
  const grip = wantDrift ? GRIP * 0.35 : GRIP;
  const lateralTarget = wantDrift ? car.steer * car.speed * 0.42 : 0;
  car.slide += (lateralTarget - car.slide) * Math.min(1, grip * dt * 0.4);
  car.drifting = wantDrift && Math.abs(car.slide) > 60;
  if (car.drifting) ev.drift = true;

  // Integrate: forward along heading, sideways along the slide.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  car.x += (fx * car.speed + -fy * car.slide) * dt;
  car.y += (fy * car.speed + fx * car.slide) * dt;

  // Off-track test: distance from the centreline.
  const near = nearestSample(car.x, car.y, car.sample);
  car.sample = near.index;
  const lat = lateralOffset(car.x, car.y, near.index);
  car.offTrack = Math.abs(lat) > TRACK_HALF_WIDTH;
  if (car.offTrack) {
    // Gravel / grass: heavy drag, capped speed — late braking is punished.
    car.speed = Math.sign(car.speed) * Math.min(Math.abs(car.speed), 170);
    car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 260 * dt);
  }
  // Barrier: past the edge plus a margin, shove back and spark.
  const BARRIER = TRACK_HALF_WIDTH + 22;
  if (Math.abs(lat) > BARRIER) {
    const push = Math.abs(lat) - BARRIER;
    const nx = -track.tangent[near.index][1] * Math.sign(lat);
    const ny = track.tangent[near.index][0] * Math.sign(lat);
    car.x -= nx * push;
    car.y -= ny * push;
    car.speed *= 0.82;
    car.slide *= 0.5;
    car.scraping = true;
    ev.scrape = true;
    ev.spark = true;
  } else {
    car.scraping = false;
  }

  car.speed = Math.max(-REVERSE_MAX, Math.min(TOP_SPEED, car.speed));
  return ev;
}

// HUD speed: the world is ~2000 units a lap; 560 u/s reads as 310 km/h.
export function kmh(car) {
  return Math.max(0, Math.round(Math.abs(car.speed) * 0.55));
}
