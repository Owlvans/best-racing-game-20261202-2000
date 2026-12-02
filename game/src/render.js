// render.js — everything the eye sees: the pre-rendered circuit layer,
// cars with distinct silhouettes, sparks and skid marks, the HUD that stays
// off the road, and the title / countdown / results screens.

import { track, TRACK_HALF_WIDTH } from './track.js';
import { formatTime, ordinal, TOTAL_LAPS } from './race.js';
import { kmh } from './car.js';

// The static circuit is painted once onto an offscreen layer (world size),
// then blitted every frame: cheap, and it keeps the asphalt, rumble strips
// and grass identical in every screenshot.
const LAYER_W = 2000;
const LAYER_H = 1200;
const OX = 100; // world x = layer x - OX
const OY = 40;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function tracePath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0] - OX, pts[0][1] - OY);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] - OX, pts[i][1] - OY);
  ctx.closePath();
}

let layer = null;
export function trackLayer() {
  if (layer) return layer;
  layer = document.createElement('canvas');
  layer.width = LAYER_W;
  layer.height = LAYER_H;
  const c = layer.getContext('2d');

  // Grass: deep green with darker mown patches and soft noise.
  c.fillStyle = '#1d3325';
  c.fillRect(0, 0, LAYER_W, LAYER_H);
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 260; i++) {
    c.fillStyle = rnd() > 0.5 ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.03)';
    const r = 18 + rnd() * 60;
    c.beginPath();
    c.arc(rnd() * LAYER_W, rnd() * LAYER_H, r, 0, Math.PI * 2);
    c.fill();
  }
  // Trees outside the road: dark canopies with a lit edge.
  for (let i = 0; i < 46; i++) {
    const x = 30 + rnd() * (LAYER_W - 60);
    const y = 30 + rnd() * (LAYER_H - 60);
    const d = nearestRoad(x + OX, y + OY);
    if (d < TRACK_HALF_WIDTH + 46) continue;
    c.fillStyle = '#14261b';
    c.beginPath();
    c.arc(x, y, 15 + rnd() * 9, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#2c5238';
    c.beginPath();
    c.arc(x - 4, y - 5, 9 + rnd() * 6, 0, Math.PI * 2);
    c.fill();
  }

  // Asphalt: dark border, charcoal road, lighter crown.
  c.lineJoin = 'round';
  c.lineCap = 'round';
  tracePath(c, track.pts);
  c.strokeStyle = '#101114';
  c.lineWidth = (TRACK_HALF_WIDTH + 16) * 2;
  c.stroke();
  tracePath(c, track.pts);
  c.strokeStyle = '#33363e';
  c.lineWidth = TRACK_HALF_WIDTH * 2;
  c.stroke();
  tracePath(c, track.pts);
  c.strokeStyle = '#3a3e47';
  c.lineWidth = (TRACK_HALF_WIDTH - 14) * 2;
  c.stroke();
  // Centre dashes.
  tracePath(c, track.pts);
  c.strokeStyle = 'rgba(220,226,235,0.28)';
  c.lineWidth = 4;
  c.setLineDash([26, 34]);
  c.stroke();
  c.setLineDash([]);

  // Rumble strips: alternating red / white blocks on both edges.
  for (let i = 0; i < track.samples; i += 6) {
    const p = track.pts[i];
    const t = track.tangent[i];
    const nx = -t[1];
    const ny = t[0];
    const red = (i / 6) % 2 === 0;
    c.fillStyle = red ? '#d63a3f' : '#e8eef4';
    for (const side of [-1, 1]) {
      const cx = p[0] - OX + nx * side * (TRACK_HALF_WIDTH + 2);
      const cy = p[1] - OY + ny * side * (TRACK_HALF_WIDTH + 2);
      c.save();
      c.translate(cx, cy);
      c.rotate(Math.atan2(t[1], t[0]));
      c.fillRect(-7, -7, 14, 14);
      c.restore();
    }
  }

  // Start / finish: a checkered band across the road at sample 0.
  {
    const p = track.pts[0];
    const t = track.tangent[0];
    const nx = -t[1];
    const ny = t[0];
    const rows = 2;
    const cols = 8;
    const w = (TRACK_HALF_WIDTH * 2) / cols;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        c.fillStyle = (r + col) % 2 === 0 ? '#f2f4f6' : '#141519';
        const bx = p[0] - OX + t[0] * (r * 9 - 9) + nx * (-TRACK_HALF_WIDTH + col * w);
        const by = p[1] - OY + t[1] * (r * 9 - 9) + ny * (-TRACK_HALF_WIDTH + col * w);
        c.save();
        c.translate(bx, by);
        c.rotate(Math.atan2(t[1], t[0]));
        c.fillRect(0, 0, w + 1, 9);
        c.restore();
      }
    }
  }

  // Corner names painted on the grass — the shape you remember.
  c.fillStyle = 'rgba(245,166,35,0.85)';
  c.font = 'bold 26px Arial, sans-serif';
  c.textAlign = 'center';
  c.fillText('BOOT LEG', 1060 - OX, 330 - OY);
  c.fillText('THE ANKLE', 470 - OX, 400 - OY);
  c.fillText('SOLE STRAIGHT', 950 - OX, 1150 - OY);
  c.font = 'bold 20px Arial, sans-serif';
  c.fillStyle = 'rgba(232,238,244,0.5)';
  c.fillText('AMBER BOOT CIRCUIT', 950 - OX, 1180 - OY);
  return layer;
}

function nearestRoad(x, y) {
  let best = Infinity;
  for (let i = 0; i < track.samples; i += 4) {
    const dx = track.pts[i][0] - x;
    const dy = track.pts[i][1] - y;
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

// ---- particles: sparks from scrapes, smoke from drifts ------------------
export function makeParticles() {
  return [];
}

export function spawnSparks(parts, x, y, angle, n = 6) {
  for (let i = 0; i < n; i++) {
    const a = angle + (Math.random() - 0.5) * 2.4;
    const sp = 120 + Math.random() * 260;
    parts.push({ kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.35 + Math.random() * 0.25, max: 0.6 });
  }
}

export function spawnSmoke(parts, x, y) {
  parts.push({ kind: 'smoke', x, y, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30, life: 0.7, max: 0.7 });
}

export function stepParticles(parts, dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'spark') {
      p.vx *= 1 - 3 * dt;
      p.vy *= 1 - 3 * dt;
    }
    if (p.life <= 0) parts.splice(i, 1);
  }
}

function drawParticles(ctx, parts) {
  for (const p of parts) {
    const a = Math.max(0, p.life / p.max);
    if (p.kind === 'spark') {
      ctx.fillStyle = `rgba(255,${Math.floor(170 + 60 * a)},40,${a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5 + 2 * a, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = `rgba(200,200,200,${0.25 * a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7 + (1 - a) * 14, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ---- cars ---------------------------------------------------------------
const SHAPES = {
  dart: { len: 48, wid: 22, nose: 10 },
  hatch: { len: 42, wid: 24, nose: 5 },
  long: { len: 54, wid: 21, nose: 8 },
  fin: { len: 46, wid: 22, nose: 7 },
};

export function drawCar(ctx, car, shapeName, isPlayer) {
  const s = SHAPES[shapeName] || SHAPES.dart;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(ctx, -s.len / 2 + 3, -s.wid / 2 + 4, s.len, s.wid, 7);
  ctx.fill();
  // Body.
  ctx.fillStyle = car.color;
  roundRect(ctx, -s.len / 2, -s.wid / 2, s.len, s.wid, 7);
  ctx.fill();
  // Pointed nose for dart shapes.
  if (s.nose > 6) {
    ctx.beginPath();
    ctx.moveTo(s.len / 2 - 4, -s.wid / 2 + 3);
    ctx.lineTo(s.len / 2 + s.nose - 4, 0);
    ctx.lineTo(s.len / 2 - 4, s.wid / 2 - 3);
    ctx.closePath();
    ctx.fill();
  }
  // Cabin / windshield.
  ctx.fillStyle = 'rgba(16,18,22,0.85)';
  roundRect(ctx, -s.len * 0.12, -s.wid / 2 + 4, s.len * 0.3, s.wid - 8, 4);
  ctx.fill();
  // Roof stripe.
  ctx.fillStyle = car.dark;
  ctx.fillRect(-s.len * 0.28, -2, s.len * 0.14, 4);
  // Spoiler on the player's car; roof fin on 'fin' rivals.
  if (isPlayer) {
    ctx.fillStyle = '#141519';
    ctx.fillRect(-s.len / 2 - 2, -s.wid / 2 - 2, 5, s.wid + 4);
    ctx.fillStyle = '#f5a623';
    ctx.fillRect(-s.len / 2 - 2, -s.wid / 2 - 2, 5, 3);
    ctx.fillRect(-s.len / 2 - 2, s.wid / 2 - 1, 5, 3);
  } else if (shapeName === 'fin') {
    ctx.fillStyle = car.dark;
    ctx.beginPath();
    ctx.moveTo(-s.len * 0.1, -s.wid / 2);
    ctx.lineTo(s.len * 0.15, 0);
    ctx.lineTo(-s.len * 0.1, s.wid / 2);
    ctx.closePath();
    ctx.fill();
  }
  // Headlights.
  ctx.fillStyle = '#fff6c9';
  ctx.fillRect(s.len / 2 - 2, -s.wid / 2 + 3, 3, 4);
  ctx.fillRect(s.len / 2 - 2, s.wid / 2 - 7, 3, 4);
  ctx.restore();
}

// ---- world + HUD --------------------------------------------------------
export function drawWorld(ctx, world, cam, vw, vh) {
  ctx.save();
  ctx.clearRect(0, 0, vw, vh);
  // Backdrop beyond the layer.
  ctx.fillStyle = '#16241c';
  ctx.fillRect(0, 0, vw, vh);
  ctx.translate(vw / 2, vh / 2);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-cam.x, -cam.y);
  ctx.drawImage(trackLayer(), OX, OY);

  // Skid marks (fading dark arcs left by drifting cars).
  for (const m of world.skids) {
    ctx.strokeStyle = `rgba(10,10,12,${0.35 * m.life})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(m.x1, m.y1);
    ctx.lineTo(m.x2, m.y2);
    ctx.stroke();
  }

  // Rivals first, player on top.
  for (const r of world.rivals) drawCar(ctx, r, r.shape, false);
  drawCar(ctx, world.player, 'dart', true);
  drawParticles(ctx, world.particles);

  // Speed streaks at the frame edges when flat out.
  if (Math.abs(world.player.speed) > 430 && world.race.state === 'racing') {
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const y = ((world.time * 900 + i * 97) % (vh + 80)) - 40;
      ctx.beginPath();
      ctx.moveTo(14, y);
      ctx.lineTo(54, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(vw - 54, vh - y);
      ctx.lineTo(vw - 14, vh - y);
      ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    ctx.translate(vw / 2, vh / 2);
    ctx.scale(cam.scale, cam.scale);
    ctx.translate(-cam.x, -cam.y);
  }
  ctx.restore();

  drawHUD(ctx, world, vw, vh);
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(12,13,16,0.72)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(245,166,35,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawHUD(ctx, world, vw, vh) {
  const { race, player } = world;
  const showRace = race.state === 'racing' || race.state === 'paused' || race.state === 'countdown';

  if (showRace) {
    // Top-left: lap counter + lap times.
    panel(ctx, 16, 14, 250, 108);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f5a623';
    ctx.font = '900 40px Arial, sans-serif';
    ctx.fillText(`LAP ${Math.min(race.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 32, 56);
    ctx.fillStyle = '#e8eef4';
    ctx.font = 'bold 17px Arial, sans-serif';
    const last = race.lapTimes.length ? formatTime(race.lapTimes[race.lapTimes.length - 1]) : '--:--.---';
    ctx.fillText(`LAST  ${last}`, 32, 84);
    ctx.fillText(`BEST  ${formatTime(race.bestLap)}`, 32, 106);

    // Top-right: big speed readout.
    panel(ctx, vw - 216, 14, 200, 108);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 58px Arial, sans-serif';
    ctx.fillText(String(kmh(player)), vw - 40, 76);
    ctx.fillStyle = '#f5a623';
    ctx.font = 'bold 18px Arial, sans-serif';
    ctx.fillText('km/h', vw - 40, 102);
    // Speed bar.
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(vw - 200, 112, 168, 6);
    ctx.fillStyle = '#f5a623';
    ctx.fillRect(vw - 200, 112, 168 * Math.min(1, Math.abs(player.speed) / 560), 6);

    // Top-centre: position + race clock.
    panel(ctx, vw / 2 - 95, 14, 190, 76);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 38px Arial, sans-serif';
    ctx.fillText(`${ordinal(race.position)} / ${world.rivals.length + 1}`, vw / 2, 52);
    ctx.fillStyle = '#c9d2dc';
    ctx.font = 'bold 16px Arial, sans-serif';
    ctx.fillText(formatTime(race.time), vw / 2, 76);

    // Bottom-left: controls hint. Bottom-right: circuit name.
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(232,238,244,0.75)';
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.fillText('Arrows / WASD drive · P pause · R restart', 18, vh - 16);
    ctx.textAlign = 'right';
    ctx.fillText('AMBER BOOT CIRCUIT · 3 LAPS', vw - 18, vh - 16);

    if (player.offTrack && race.state === 'racing') {
      ctx.textAlign = 'center';
      ctx.fillStyle = Math.floor(world.time * 6) % 2 ? '#ff5a5a' : '#ffffff';
      ctx.font = '900 30px Arial, sans-serif';
      ctx.fillText('OFF TRACK — SLOW!', vw / 2, vh - 52);
    }
  }

  if (race.state === 'countdown') {
    // Start lights: three red lamps, then GO.
    const cy = 170;
    for (let i = 0; i < 3; i++) {
      const cx = vw / 2 - 70 + i * 70;
      ctx.fillStyle = 'rgba(12,13,16,0.8)';
      ctx.beginPath();
      ctx.arc(cx, cy, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = i < race.lights ? '#ff2e2e' : '#3a2020';
      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, Math.PI * 2);
      ctx.fill();
    }
    if (race.lights >= 3) {
      ctx.fillStyle = '#37d67a';
      ctx.font = '900 64px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('GO!', vw / 2, cy + 110);
    }
  }

  if (race.state === 'title') {
    ctx.fillStyle = 'rgba(10,11,14,0.78)';
    ctx.fillRect(0, 0, vw, vh);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5a623';
    ctx.font = '900 74px Arial, sans-serif';
    ctx.fillText('AMBER BOOT GP', vw / 2, 190);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillText('6 cars · 3 laps · one boot-shaped circuit', vw / 2, 236);
    ctx.fillStyle = '#c9d2dc';
    ctx.font = '20px Arial, sans-serif';
    ctx.fillText('Brake early for the Ankle. Drift the Boot Leg. Mind the rumble strips.', vw / 2, 276);
    ctx.fillStyle = '#f5a623';
    ctx.font = '900 30px Arial, sans-serif';
    ctx.fillText('Press ENTER to race', vw / 2, 350);
    ctx.fillStyle = '#e8eef4';
    ctx.font = '20px Arial, sans-serif';
    ctx.fillText('Arrows / WASD — drive      P — pause      R — restart', vw / 2, 410);
    ctx.fillStyle = '#8a97a3';
    ctx.font = '18px Arial, sans-serif';
    ctx.fillText('You are the amber car. Five rivals, five different silhouettes.', vw / 2, 452);
  }

  if (race.state === 'paused') {
    ctx.fillStyle = 'rgba(10,11,14,0.6)';
    ctx.fillRect(0, 0, vw, vh);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 56px Arial, sans-serif';
    ctx.fillText('PAUSED', vw / 2, vh / 2);
    ctx.fillStyle = '#c9d2dc';
    ctx.font = '22px Arial, sans-serif';
    ctx.fillText('P to resume · R to restart', vw / 2, vh / 2 + 44);
  }

  if (race.state === 'finished') {
    ctx.fillStyle = 'rgba(10,11,14,0.82)';
    ctx.fillRect(0, 0, vw, vh);
    const pw = 620;
    const ph = 480;
    const px = vw / 2 - pw / 2;
    const py = 96;
    panel(ctx, px, py, pw, ph);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5a623';
    ctx.font = '900 44px Arial, sans-serif';
    ctx.fillText('RACE COMPLETE', vw / 2, py + 62);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px Arial, sans-serif';
    ctx.fillText(`Your time  ${formatTime(race.totalTime)}   ·   Best lap  ${formatTime(race.bestLap)}`, vw / 2, py + 106);
    ctx.fillText(`You finished ${ordinal(race.position)} of ${world.rivals.length + 1}`, vw / 2, py + 140);
    ctx.font = 'bold 21px Arial, sans-serif';
    race.results.slice(0, 6).forEach((row, i) => {
      const y = py + 186 + i * 36;
      ctx.textAlign = 'left';
      ctx.fillStyle = row.color;
      ctx.fillText(`${i + 1}.`, px + 36, y);
      ctx.fillStyle = '#e8eef4';
      ctx.fillText(row.name, px + 76, y);
      ctx.textAlign = 'right';
      ctx.fillText(row.done ? formatTime(row.time) : 'racing…', px + pw - 36, y);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5a623';
    ctx.font = '900 24px Arial, sans-serif';
    ctx.fillText('Press R to race again', vw / 2, py + ph - 28);
  }
}
