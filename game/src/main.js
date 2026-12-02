// main.js — the game loop: states, camera, shot staging, and the frame
// that ties track, car, AI, race and rendering together.
//
// ?shot=cover|start|action|finish&seed=1 stages a deterministic frame for
// screenshots and sets window.__shotReady once it has been drawn.

import { track, pointAt, distanceAlong } from './track.js';
import { makePlayerCar, placeOnGrid, stepPlayer } from './car.js';
import { makeRivals, placeRivalsOnGrid, stepRival } from './ai.js';
import { makeRace, startCountdown, beginRacing, stepRace, TOTAL_LAPS } from './race.js';
import { makeInput } from './input.js';
import { ensureAudio, setEngine } from './audio.js';
import {
  drawWorld,
  makeParticles,
  spawnSparks,
  spawnSmoke,
  stepParticles,
} from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';
const SEED = Number(params.get('seed') || '1');

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

const input = makeInput();
const player = makePlayerCar();
const rivals = makeRivals();
const race = makeRace();
const particles = makeParticles();
const skids = [];
const world = { player, rivals, race, particles, skids, time: 0 };

// Camera: follow the player in play; the whole circuit for the cover.
const cam = { x: 1000, y: 600, scale: 0.6, mode: 'follow' };

function gridSpots() {
  // Grid slots: two columns, staggered, behind the start line.
  return [
    { s: -30, lat: -30 },
    { s: -30, lat: 30 },
    { s: -92, lat: -30 },
    { s: -92, lat: 30 },
    { s: -154, lat: -30 },
    { s: -154, lat: 30 },
  ];
}

function resetRace() {
  const spots = gridSpots();
  placeOnGrid(player, spots[0].s, spots[0].lat);
  player.sample = 0;
  race.playerS = spots[0].s;
  race.lastS = distanceAlong(player.x, player.y, 0).s;
  for (let i = 0; i < rivals.length; i++) {
    rivals[i].s = spots[i + 1].s;
    rivals[i].speed = 0;
    rivals[i].finished = false;
  }
  placeRivalsOnGrid(rivals);
  particles.length = 0;
  skids.length = 0;
  startCountdown(race);
}

function cameraForCover() {
  // Fit the whole circuit in frame with room for the HUD panels.
  const b = track.bounds;
  const vw = canvas.width;
  const vh = canvas.height;
  const scale = Math.min((vw - 130) / (b.maxX - b.minX), (vh - 150) / (b.maxY - b.minY));
  cam.x = (b.minX + b.maxX) / 2;
  cam.y = (b.minY + b.maxY) / 2 + 20;
  cam.scale = scale;
  cam.mode = 'whole';
}

function cameraFollow(dt) {
  const targetScale = 0.62 - Math.min(0.12, Math.abs(player.speed) / 560 * 0.12);
  cam.scale += (targetScale - cam.scale) * Math.min(1, dt * 3);
  const look = 90;
  const tx = player.x + Math.cos(player.angle) * look;
  const ty = player.y + Math.sin(player.angle) * look;
  cam.x += (tx - cam.x) * Math.min(1, dt * 4);
  cam.y += (ty - cam.y) * Math.min(1, dt * 4);
  cam.mode = 'follow';
}

// ---- deterministic shot staging -----------------------------------------
function stageShot() {
  resetRace();
  if (SHOT === 'cover') {
    // Mid-race, lap 2 of 3, cars spread around the boot, whole track in view.
    race.state = 'racing';
    race.lap = 2;
    race.lapStart = 0;
    race.time = 96.42;
    race.lapTimes = [74.18];
    race.bestLap = 74.18;
    race.playerS = track.length * 1.35;
    race.lastS = (race.playerS % track.length + track.length) % track.length;
    const ps = race.playerS % track.length;
    const [px, py, tx, ty] = pointAt(ps);
    player.x = px + -ty * 10;
    player.y = py + tx * 10;
    player.angle = Math.atan2(ty, tx);
    player.speed = 340;
    player.slide = 0;
    player.sample = Math.floor((ps / track.length) * track.samples);
    const spread = [0.08, 0.3, 0.52, 0.71, 0.9];
    rivals.forEach((r, i) => {
      r.s = track.length * (1 + spread[i]);
      const [x, y, ax, ay] = pointAt(r.s % track.length);
      r.x = x + -ay * r.lateral;
      r.y = y + ax * r.lateral;
      r.angle = Math.atan2(ay, ax);
      r.speed = 330 + i * 8;
    });
    race.position = 3;
    cameraForCover();
  } else if (SHOT === 'start') {
    // On the grid, two red lights lit, about to go.
    race.state = 'countdown';
    race.countdownT = 1.4;
    race.lights = 2;
    cameraFollow(1);
    cam.x = player.x + 60;
    cam.y = player.y;
    cam.scale = 0.72;
  } else if (SHOT === 'action') {
    // Flat out through the Ankle, drifting, sparks off the barrier.
    race.state = 'racing';
    race.lap = 2;
    race.time = 118.7;
    race.lapTimes = [74.18, 76.05];
    race.bestLap = 74.18;
    race.playerS = track.length * 1.62;
    race.lastS = (race.playerS % track.length + track.length) % track.length;
    const ps = race.playerS % track.length;
    const [px, py, tx, ty] = pointAt(ps);
    player.x = px + -ty * 18;
    player.y = py + tx * 18;
    player.angle = Math.atan2(ty, tx) + 0.18;
    player.speed = 505;
    player.slide = 150;
    player.drifting = true;
    player.sample = Math.floor((ps / track.length) * track.samples);
    rivals.forEach((r, i) => {
      r.s = race.playerS - 90 - i * 60;
      const [x, y, ax, ay] = pointAt(((r.s % track.length) + track.length) % track.length);
      r.x = x + -ay * r.lateral;
      r.y = y + ax * r.lateral;
      r.angle = Math.atan2(ay, ax);
      r.speed = 480;
    });
    race.position = 2;
    spawnSparks(particles, player.x + 20, player.y + 14, player.angle + Math.PI / 2, 20);
    spawnSmoke(particles, player.x - 20, player.y - 10);
    spawnSmoke(particles, player.x - 28, player.y + 6);
    // Skid marks trailing the drift, so the slide reads in one still frame.
    for (let k = 0; k < 4; k++) {
      const bx = player.x - Math.cos(player.angle) * (24 + k * 16);
      const by = player.y - Math.sin(player.angle) * (24 + k * 16);
      skids.push({ x1: bx, y1: by - 9, x2: bx - Math.cos(player.angle) * 14, y2: by - 9, life: 1 });
      skids.push({ x1: bx, y1: by + 9, x2: bx - Math.cos(player.angle) * 14, y2: by + 9, life: 1 });
    }
    cameraFollow(1);
    cam.scale = 0.72;
  } else if (SHOT === 'finish') {
    // Results screen: 2nd place, all three lap times on the board.
    race.state = 'finished';
    race.totalTime = 228.31;
    race.bestLap = 72.9;
    race.lapTimes = [74.18, 76.05, 78.08];
    race.position = 2;
    race.results = [
      { name: 'Crimson Dart', color: '#e5484d', time: 226.04, done: true },
      { name: 'YOU · Amber Comet', color: '#f5a623', time: 228.31, done: true },
      { name: 'Teal Comet', color: '#2fb8a6', time: 229.87, done: true },
      { name: 'Violet Bolt', color: '#8b5cf6', time: 231.5, done: true },
      { name: 'Lime Streak', color: '#a3c614', time: 234.2, done: true },
      { name: 'Ice Falcon', color: '#e8eef4', time: 238.9, done: true },
    ];
    cameraForCover();
  }
  // Keep the seeded runs identical regardless of the seed value.
  void SEED;
}

// ---- main loop -----------------------------------------------------------
let last = performance.now();
let framesDrawn = 0;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;
  world.time += dt;

  // Edge-triggered keys.
  if (input.consume('Enter') || input.consume('Space')) {
    ensureAudio();
    if (race.state === 'title') resetRace();
    else if (race.state === 'finished') resetRace();
  }
  if (input.consume('KeyP')) {
    if (race.state === 'racing') race.state = 'paused';
    else if (race.state === 'paused') race.state = 'racing';
  }
  if (input.consume('KeyR')) resetRace();

  if (race.state === 'countdown') {
    race.countdownT -= dt;
    race.lights = race.countdownT < 2.6 ? 1 : 0;
    if (race.countdownT < 1.7) race.lights = 2;
    if (race.countdownT < 0.8) race.lights = 3;
    if (race.countdownT <= 0.2) beginRacing(race);
  }

  if (race.state === 'racing') {
    const ev = stepPlayer(player, input, dt);
    // Skid marks while drifting.
    if (player.drifting) {
      const bx = player.x - Math.cos(player.angle) * 20;
      const by = player.y - Math.sin(player.angle) * 20;
      skids.push({ x1: bx, y1: by - 9, x2: bx - Math.cos(player.angle) * 14, y2: by - 9, life: 1 });
      skids.push({ x1: bx, y1: by + 9, x2: bx - Math.cos(player.angle) * 14, y2: by + 9, life: 1 });
      if (Math.random() < 0.5) spawnSmoke(particles, bx, by + (Math.random() - 0.5) * 16);
    }
    if (ev.scrape) {
      spawnSparks(particles, player.x + Math.cos(player.angle) * 18, player.y + Math.sin(player.angle) * 18, player.angle, 5);
    }
    for (const r of rivals) {
      stepRival(r, race.playerS, dt, world.time);
      if (!r.finished && r.s >= track.length * TOTAL_LAPS) {
        r.finished = true;
        r.finishTime = race.time + 1.5 + Math.random() * 4;
      }
    }
    // Player / rival bumps: soft push + sparks, no hard stop.
    for (const r of rivals) {
      const dx = player.x - r.x;
      const dy = player.y - r.y;
      const d = Math.hypot(dx, dy);
      if (d < 44 && d > 0.01) {
        const push = (44 - d) / 2;
        player.x += (dx / d) * push;
        player.y += (dy / d) * push;
        player.speed *= 0.96;
        if (Math.random() < 0.3) spawnSparks(particles, (player.x + r.x) / 2, (player.y + r.y) / 2, player.angle, 3);
      }
    }
    stepRace(race, player, rivals, dt);
    setEngine(Math.abs(player.speed) / 560, true);
  } else {
    setEngine(0, false);
  }

  for (const m of skids) m.life -= dt * 0.12;
  while (skids.length > 400) skids.shift();
  stepParticles(particles, dt);

  if (cam.mode === 'follow') cameraFollow(dt);
  drawWorld(ctx, world, cam, canvas.width, canvas.height);
  input.endFrame();

  framesDrawn++;
  if (SHOT && framesDrawn >= 3 && !window.__shotReady) {
    window.__shotReady = true;
  }
  requestAnimationFrame(frame);
}

if (SHOT) {
  stageShot();
  // Staged shots hold their frame: no driving input, no clock advance that
  // would move the cars off the staged state.
  const holdFrame = () => {
    drawWorld(ctx, world, cam, canvas.width, canvas.height);
    framesDrawn++;
    if (framesDrawn >= 3) window.__shotReady = true;
    else requestAnimationFrame(holdFrame);
  };
  requestAnimationFrame(holdFrame);
} else {
  resetRace();
  race.state = 'title';
  requestAnimationFrame(frame);
}
