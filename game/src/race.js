// race.js — race state: countdown, laps, timing, positions, finish.
// The game is 3 laps of the Amber Boot circuit, 6 cars on the grid.

import { track, distanceAlong } from './track.js';

export const TOTAL_LAPS = 3;
export const CAR_COUNT = 6;

export function makeRace() {
  return {
    state: 'title', // title | countdown | racing | paused | finished
    countdownT: 0, // seconds left in the countdown
    lights: 0, // red lights lit (0..3), then GO
    time: 0, // race clock, runs only while racing
    lap: 1,
    lapStart: 0,
    lapTimes: [], // seconds per completed lap
    bestLap: 0,
    totalTime: 0,
    playerS: 0, // player's total distance along the track
    lastS: 0, // previous frame's distance-along (0..length)
    position: 6,
    finishedAt: 0,
    results: [], // [{name, color, time}] in finish order
    message: '',
  };
}

export function startCountdown(race) {
  race.state = 'countdown';
  race.countdownT = 3.6;
  race.lights = 0;
  race.time = 0;
  race.lap = 1;
  race.lapTimes = [];
  race.bestLap = 0;
  race.playerS = 0;
  race.lastS = 0;
  race.results = [];
  race.message = '';
}

export function beginRacing(race) {
  race.state = 'racing';
  race.lapStart = 0;
  race.time = 0;
}

// Advance the race clock and the lap counter from the player's position.
// Call every frame while racing, with the player's x/y and nearest sample.
export function stepRace(race, player, rivals, dt) {
  if (race.state !== 'racing') return;
  race.time += dt;

  // Distance along the track, unwrapped across the start line.
  const along = distanceAlong(player.x, player.y, player.sample);
  let delta = along.s - race.lastS;
  if (delta < -track.length / 2) delta += track.length;
  if (delta > track.length / 2) delta -= track.length;
  // A teleported or spun-out jump backwards is not progress.
  if (delta < -40) delta = 0;
  race.playerS += delta;
  race.lastS = along.s;

  // Lap crossings: every full circuit length is a lap.
  const lapNow = Math.floor(race.playerS / track.length) + 1;
  if (lapNow > race.lap && lapNow <= TOTAL_LAPS) {
    const lapTime = race.time - race.lapStart;
    race.lapTimes.push(lapTime);
    if (!race.bestLap || lapTime < race.bestLap) race.bestLap = lapTime;
    race.lapStart = race.time;
    race.lap = lapNow;
  }
  if (race.playerS >= track.length * TOTAL_LAPS) {
    race.totalTime = race.time;
    race.state = 'finished';
    race.finishedAt = race.time;
    race.results = finishOrder(race, rivals);
  }

  // Position: rank every car by total distance covered.
  const all = [{ s: race.playerS, me: true }];
  for (const r of rivals) all.push({ s: r.s, me: false });
  all.sort((a, b) => b.s - a.s);
  race.position = all.findIndex((c) => c.me) + 1;
}

// Finish order: the player plus any rival that already covered 3 laps,
// by total time; rivals still racing are listed after, by distance.
function finishOrder(race, rivals) {
  const rows = [{ name: 'YOU · Amber Comet', color: '#f5a623', time: race.totalTime, done: true }];
  for (const r of rivals) {
    const done = r.s >= track.length * TOTAL_LAPS;
    rows.push({
      name: r.name,
      color: r.color,
      time: done ? r.finishTime || race.totalTime + 2.4 : 0,
      done,
      s: r.s,
    });
  }
  rows.sort((a, b) => {
    if (a.done && b.done) return a.time - b.time;
    if (a.done) return -1;
    if (b.done) return 1;
    return b.s - a.s;
  });
  return rows;
}

export function formatTime(t) {
  if (!t || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}
