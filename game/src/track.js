// track.js — the Amber Boot circuit: centreline, sampling, off-track tests.
//
// The circuit is a closed Catmull-Rom spline through control points shaped
// like a boot: a long sole along the bottom, a leg rising on the right, and
// a pinched ankle on the left. Everything else (cars, laps, rendering) asks
// this module where the road is.

export const TRACK_HALF_WIDTH = 58;
export const TRACK_LENGTH = 0; // filled in below once sampled

// Control points, clockwise on screen (y grows downwards). The start/finish
// line sits at the first point, on the sole, heading east.
const CONTROL = [
  [280, 980],
  [650, 1020],
  [1050, 1010],
  [1450, 960],
  [1680, 820],
  [1720, 620],
  [1600, 480],
  [1420, 430],
  [1300, 300],
  [1180, 180],
  [950, 170],
  [820, 300],
  [760, 480],
  [620, 560],
  [480, 640],
  [360, 760],
  [300, 880],
];

const SAMPLES = 720;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Sampled centreline: pts[i] = [x, y]; tangent[i] = unit [dx, dy];
// cum[i] = distance along the track to sample i; length = total metres.
const pts = [];
const tangent = [];
const cum = [];
{
  const n = CONTROL.length;
  for (let i = 0; i < SAMPLES; i++) {
    const seg = (i / SAMPLES) * n;
    const k = Math.floor(seg) % n;
    const t = seg - Math.floor(seg);
    pts.push(catmullRom(CONTROL[(k - 1 + n) % n], CONTROL[k], CONTROL[(k + 1) % n], CONTROL[(k + 2) % n], t));
  }
  let total = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % SAMPLES];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    cum.push(total);
    total += len;
    tangent.push([dx / (len || 1), dy / (len || 1)]);
  }
  var length = total;
}

export const track = {
  pts,
  tangent,
  cum,
  length,
  samples: SAMPLES,
  halfWidth: TRACK_HALF_WIDTH,
  // World bounds of the whole circuit, for the cover camera.
  bounds: { minX: 180, minY: 80, maxX: 1820, maxY: 1120 },
};

// Curvature ahead of a distance s (0..length): 0 = straight, 1 = hairpin.
// Used by the AI to brake early and by the HUD to warn of corners.
export function curvatureAt(s, ahead = 90) {
  const i0 = sampleIndexAt(s);
  const i1 = sampleIndexAt(s + ahead);
  const a = tangent[i0];
  const b = tangent[i1];
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]));
  return Math.acos(dot) / Math.PI; // 0..1 over the lookahead
}

export function sampleIndexAt(s) {
  const wrapped = ((s % length) + length) % length;
  // Binary search over cum (monotonic).
  let lo = 0;
  let hi = SAMPLES - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid] <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function pointAt(s) {
  const i = sampleIndexAt(s);
  const j = (i + 1) % SAMPLES;
  const segLen = (cum[j] - cum[i] + length) % length || 1;
  const wrapped = ((s % length) + length) % length;
  const f = ((wrapped - cum[i] + length) % length) / segLen;
  return [
    pts[i][0] + (pts[j][0] - pts[i][0]) * f,
    pts[i][1] + (pts[j][1] - pts[i][1]) * f,
    tangent[i][0],
    tangent[i][1],
  ];
}

// Nearest centreline sample to (x, y), searching a window around `hint`
// (the caller's last known index) so it stays cheap per frame.
export function nearestSample(x, y, hint = 0) {
  let best = hint;
  let bestD = Infinity;
  const WIN = 24;
  for (let k = -WIN; k <= WIN; k++) {
    const i = (((hint + k) % SAMPLES) + SAMPLES) % SAMPLES;
    const dx = pts[i][0] - x;
    const dy = pts[i][1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  // If the window search looks lost (far from the road), fall back to a
  // full scan so a spun-out car still finds the track.
  if (bestD > (TRACK_HALF_WIDTH + 120) * (TRACK_HALF_WIDTH + 120)) {
    for (let i = 0; i < SAMPLES; i++) {
      const dx = pts[i][0] - x;
      const dy = pts[i][1] - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

// Signed lateral offset from the centreline: positive = left of travel.
export function lateralOffset(x, y, sampleIndex) {
  const p = pts[sampleIndex];
  const t = tangent[sampleIndex];
  const dx = x - p[0];
  const dy = y - p[1];
  return dx * -t[1] + dy * t[0];
}

// Distance along the track (0..length) of the sample nearest (x, y).
export function distanceAlong(x, y, hint = 0) {
  const near = nearestSample(x, y, hint);
  return { s: cum[near.index], index: near.index, dist: near.dist };
}
