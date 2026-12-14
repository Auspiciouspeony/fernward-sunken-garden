// FERNWARD — canvas renderer. Bright daylight garden ruins: moss and cream
// stone, deep green ink, amber sun. Everything is drawn with shapes (no image
// files), each class has its own silhouette, and the HUD puts the forecast,
// turn order, objective and log on screen at all times.

import { GRID_W, GRID_H, TERRAIN, STATUS, ABILITIES, CLASSES, MAPS, ROSTER, BOONS } from './data.js';
import { key, terrainAt, current, forecast } from './engine.js';

export const VIEW_W = 1280, VIEW_H = 720;
export const BOARD = { x: 14, y: 58, tile: 75 };
BOARD.w = GRID_W * BOARD.tile;
BOARD.h = GRID_H * BOARD.tile;
export const PANEL = { x: BOARD.x + BOARD.w + 10, y: 58, w: VIEW_W - (BOARD.x + BOARD.w + 10) - 14, h: BOARD.h };

export const tileCenter = (x, y) => ({ x: BOARD.x + x * BOARD.tile + BOARD.tile / 2, y: BOARD.y + y * BOARD.tile + BOARD.tile / 2 });
export function tileAt(px, py) {
  const x = Math.floor((px - BOARD.x) / BOARD.tile), y = Math.floor((py - BOARD.y) / BOARD.tile);
  return x >= 0 && y >= 0 && x < GRID_W && y < GRID_H ? { x, y } : null;
}

const INK = '#21301f';
const CREAM = '#fdf6e0';
const PAPER = '#f7ecc8';
const GREEN = '#2f6b35';
const AMBER = '#e8a81e';
const CORAL = '#e2543e';
const BLUE = '#2e7fd8';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function panel(ctx, x, y, w, h, fill = CREAM) {
  ctx.save();
  ctx.shadowColor = 'rgba(33,48,31,.35)';
  ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
  rr(ctx, x, y, w, h, 12); ctx.fillStyle = fill; ctx.fill();
  ctx.restore();
  rr(ctx, x, y, w, h, 12); ctx.strokeStyle = 'rgba(47,107,53,.55)'; ctx.lineWidth = 2; ctx.stroke();
}
function text(ctx, s, x, y, size, color = INK, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}
function wrap(ctx, s, x, y, maxW, size, color = INK, lineH = null, weight = 600) {
  ctx.font = `${weight} ${size}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
  const words = String(s).split(' ');
  let line = '', yy = y;
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) {
      text(ctx, line, x, yy, size, color, 'left', weight);
      yy += lineH || size * 1.3; line = w;
    } else line = test;
  }
  if (line) text(ctx, line, x, yy, size, color, 'left', weight);
  return yy + (lineH || size * 1.3);
}
// Deterministic per-tile decoration hash (stable between frames).
const hash = (x, y, n) => { let h = (x * 374761393 + y * 668265263 + n * 974634211) >>> 0; h = (h ^ (h >> 13)) * 1274126177 >>> 0; return ((h ^ (h >> 16)) >>> 0) / 4294967296; };

export function drawBackground(ctx, time) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#bfe8f2'); g.addColorStop(0.35, '#e9f4c8'); g.addColorStop(1, '#9fce7e');
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Sun with rays, top right.
  ctx.save();
  ctx.translate(1190, 66);
  ctx.rotate(time * 0.02);
  ctx.fillStyle = 'rgba(255,214,90,.5)';
  for (let i = 0; i < 12; i++) { ctx.rotate(Math.PI / 6); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(120, -9); ctx.lineTo(120, 9); ctx.fill(); }
  ctx.restore();
  ctx.beginPath(); ctx.arc(1190, 66, 42, 0, 7); ctx.fillStyle = '#ffd94d'; ctx.fill();
  ctx.beginPath(); ctx.arc(1190, 66, 34, 0, 7); ctx.fillStyle = '#ffe98a'; ctx.fill();
  // Distant ruin silhouettes + tree line.
  ctx.fillStyle = 'rgba(70,130,80,.35)';
  for (let i = 0; i < 16; i++) {
    const x = i * 86 + hash(i, 3, 1) * 30, h = 60 + hash(i, 3, 2) * 90;
    ctx.beginPath(); ctx.arc(x, VIEW_H - 40, 58, Math.PI, 0); ctx.fill();
    ctx.fillRect(x - 5, VIEW_H - 40 - h * 0.2, 10, h * 0.2);
  }
  ctx.fillStyle = 'rgba(90,110,90,.28)';
  ctx.fillRect(60, 120, 26, 190); ctx.fillRect(46, 104, 54, 22);
  ctx.fillRect(1168, 200, 24, 150); ctx.fillRect(1156, 186, 48, 20);
}

function drawTerrainTile(ctx, glyph, x, y, time) {
  const px = BOARD.x + x * BOARD.tile, py = BOARD.y + y * BOARD.tile, t = BOARD.tile;
  const checker = (x + y) % 2 === 0;
  // Base moss.
  ctx.fillStyle = checker ? '#8fce6a' : '#7fc25c';
  ctx.fillRect(px, py, t, t);
  // Grass speckles.
  ctx.strokeStyle = 'rgba(47,107,53,.5)'; ctx.lineWidth = 1.6;
  for (let i = 0; i < 5; i++) {
    const gx = px + 6 + hash(x, y, i) * (t - 12), gy = py + 10 + hash(x, y, i + 9) * (t - 14);
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 2, gy - 6); ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 5, gy - 7); ctx.stroke();
  }
  if (glyph === ',') { // fern bed
    ctx.strokeStyle = '#2f7d3a'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const fx = px + 12 + hash(x, y, i + 20) * (t - 24), fy = py + t - 12 - hash(x, y, i + 30) * 18;
      ctx.beginPath(); ctx.moveTo(fx, fy);
      ctx.quadraticCurveTo(fx - 12, fy - 16, fx - 20, fy - 26);
      ctx.moveTo(fx, fy); ctx.quadraticCurveTo(fx, fy - 20, fx + 2, fy - 32);
      ctx.moveTo(fx, fy); ctx.quadraticCurveTo(fx + 12, fy - 16, fx + 20, fy - 26);
      ctx.stroke();
    }
  } else if (glyph === 'f') { // flowerfield
    const cols = ['#ff8fb2', '#ffd94d', '#ffffff', '#c39bf0', '#ff9d5c'];
    for (let i = 0; i < 11; i++) {
      const fx = px + 8 + hash(x, y, i + 40) * (t - 16), fy = py + 10 + hash(x, y, i + 50) * (t - 20);
      ctx.fillStyle = cols[i % cols.length];
      for (let p = 0; p < 5; p++) { const a = p / 5 * Math.PI * 2; ctx.beginPath(); ctx.arc(fx + Math.cos(a) * 4, fy + Math.sin(a) * 4, 3.4, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#e8a81e'; ctx.beginPath(); ctx.arc(fx, fy, 2.6, 0, 7); ctx.fill();
    }
  } else if (glyph === 's') { // sunbeam
    const g = ctx.createRadialGradient(px + t / 2, py + t / 2, 4, px + t / 2, py + t / 2, t * 0.72);
    g.addColorStop(0, 'rgba(255,230,130,.95)'); g.addColorStop(1, 'rgba(255,214,90,.15)');
    ctx.fillStyle = g; ctx.fillRect(px, py, t, t);
    ctx.strokeStyle = 'rgba(232,168,30,.8)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(px + t / 2, py + t / 2, 13 + Math.sin(time * 2 + x) * 2, 0, 7); ctx.stroke();
    text(ctx, '☀', px + t / 2, py + t / 2 + 1, 20, '#c98a12', 'center');
  } else if (glyph === '~' || glyph === 'w') { // pond / deep water
    ctx.fillStyle = glyph === '~' ? '#5ec2dd' : '#2e7fa8';
    ctx.fillRect(px, py, t, t);
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 16 + i * 20 + Math.sin(time * 1.6 + x + i) * 2;
      ctx.beginPath();
      for (let s = 0; s <= 4; s++) ctx.lineTo(px + 8 + s * 15, wy + Math.sin(s * 1.7 + time * 2) * 2.5);
      ctx.stroke();
    }
    if (glyph === '~') { // lily pads
      ctx.fillStyle = '#3f9e4d';
      ctx.beginPath(); ctx.arc(px + 22, py + 52, 11, 0.4, 6.6); ctx.lineTo(px + 22, py + 52); ctx.fill();
      ctx.beginPath(); ctx.arc(px + 54, py + 24, 8, 0.4, 6.6); ctx.lineTo(px + 54, py + 24); ctx.fill();
      ctx.fillStyle = '#ff8fb2'; ctx.beginPath(); ctx.arc(px + 22, py + 48, 4, 0, 7); ctx.fill();
    } else {
      text(ctx, '≋', px + t / 2, py + t - 14, 18, 'rgba(255,255,255,.8)', 'center');
    }
  } else if (glyph === 'r' || glyph === 'h') { // rubble / high stone
    const lift = glyph === 'h' ? 12 : 4;
    ctx.fillStyle = 'rgba(60,70,55,.35)';
    rr(ctx, px + 5, py + 12, t - 10, t - 14, 8); ctx.fill();
    ctx.fillStyle = glyph === 'h' ? '#d8cfae' : '#c9bd97';
    rr(ctx, px + 5, py + 12 - lift, t - 10, t - 14, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(120,105,70,.7)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = 'rgba(120,105,70,.45)';
    ctx.beginPath(); ctx.moveTo(px + 12, py + 34 - lift); ctx.lineTo(px + t - 14, py + 30 - lift);
    ctx.moveTo(px + 16, py + 52 - lift); ctx.lineTo(px + t - 20, py + 56 - lift); ctx.stroke();
    if (glyph === 'h') text(ctx, '▲ HIGH', px + t / 2, py + 18, 11, '#7a6428', 'center');
  } else if (glyph === 'b') { // bramble
    ctx.strokeStyle = '#4a3520'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const bx = px + 10 + hash(x, y, i + 60) * (t - 20);
      ctx.beginPath(); ctx.moveTo(bx, py + t - 8);
      ctx.quadraticCurveTo(bx - 14, py + t / 2, bx + (hash(x, y, i + 70) - 0.5) * 30, py + 10);
      ctx.stroke();
    }
    ctx.fillStyle = '#c94f38';
    for (let i = 0; i < 7; i++) {
      const tx = px + 10 + hash(x, y, i + 80) * (t - 20), ty = py + 12 + hash(x, y, i + 90) * (t - 24);
      ctx.beginPath(); ctx.moveTo(tx, ty - 6); ctx.lineTo(tx + 4, ty + 4); ctx.lineTo(tx - 4, ty + 4); ctx.fill();
    }
  } else if (glyph === 'T') { // old tree
    ctx.fillStyle = '#6b4a2a';
    ctx.beginPath(); ctx.moveTo(px + t / 2 - 8, py + t - 4); ctx.lineTo(px + t / 2 - 4, py + 30);
    ctx.lineTo(px + t / 2 + 4, py + 30); ctx.lineTo(px + t / 2 + 9, py + t - 4); ctx.fill();
    const blobs = [[0.5, 0.3, 27], [0.3, 0.42, 19], [0.7, 0.42, 19], [0.5, 0.16, 18]];
    for (const [bx, by, r] of blobs) {
      ctx.fillStyle = '#2f7d3a'; ctx.beginPath(); ctx.arc(px + bx * t, py + by * t, r, 0, 7); ctx.fill();
      ctx.fillStyle = '#3f9e4d'; ctx.beginPath(); ctx.arc(px + bx * t - 5, py + by * t - 6, r * 0.62, 0, 7); ctx.fill();
    }
    ctx.fillStyle = '#e2543e';
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(px + 16 + hash(x, y, i + 100) * (t - 32), py + 12 + hash(x, y, i + 110) * 30, 3, 0, 7); ctx.fill(); }
  } else if (glyph === 'R') { // ruined wall
    ctx.fillStyle = '#cfc39f'; ctx.fillRect(px + 3, py + 8, t - 6, t - 12);
    ctx.strokeStyle = 'rgba(120,105,70,.75)'; ctx.lineWidth = 2;
    for (let row = 0; row < 4; row++) {
      const wy = py + 8 + row * 15;
      ctx.strokeRect(px + 3, wy, t - 6, 15);
      ctx.beginPath();
      for (let col = 0; col < 3; col++) { const wx = px + 3 + ((col + (row % 2) * 0.5) * (t - 6) / 3); ctx.moveTo(wx, wy); ctx.lineTo(wx, wy + 15); }
      ctx.stroke();
    }
    ctx.fillStyle = '#5da24e';
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(px + 8 + hash(x, y, i + 120) * (t - 16), py + 8 + hash(x, y, i + 130) * 14, 5, 0, 7); ctx.fill(); }
  } else if (glyph === 'G') { // garden gate
    ctx.fillStyle = '#e6d9ae'; ctx.fillRect(px + 2, py + 4, t - 4, t - 8);
    ctx.fillStyle = '#8a6a3a';
    ctx.fillRect(px + 8, py + 6, 9, t - 10); ctx.fillRect(px + t - 17, py + 6, 9, t - 10);
    ctx.fillRect(px + 4, py + 4, t - 8, 10);
    ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(px + 17, py + t - 8); ctx.lineTo(px + t - 17, py + 18);
    ctx.moveTo(px + 17, py + 18); ctx.lineTo(px + t - 17, py + t - 8); ctx.stroke();
    text(ctx, '⛩', px + t / 2, py + 24, 17, '#6b4a2a', 'center');
  } else if (glyph === 'A') { // sun altar
    ctx.fillStyle = '#e6d9ae';
    rr(ctx, px + 8, py + 16, t - 16, t - 24, 7); ctx.fill();
    ctx.strokeStyle = '#b39b58'; ctx.lineWidth = 2; ctx.stroke();
    const g = ctx.createRadialGradient(px + t / 2, py + 30, 2, px + t / 2, py + 30, 30);
    g.addColorStop(0, 'rgba(255,236,150,.95)'); g.addColorStop(1, 'rgba(255,214,90,0)');
    ctx.fillStyle = g; ctx.fillRect(px, py, t, t);
    text(ctx, '☀', px + t / 2, py + 32, 30, '#c98a12', 'center');
    text(ctx, 'ALTAR', px + t / 2, py + t - 13, 11, '#7a6428', 'center');
  }
  ctx.strokeStyle = 'rgba(33,48,31,.16)'; ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, t - 1, t - 1);
}

// --- unit silhouettes -------------------------------------------------------
function drawUnitBody(ctx, unit, cx, cy, s, time) {
  const c = CLASSES[unit.cls];
  const bob = Math.sin(time * 3 + unit.uid * 1.7) * 1.6;
  cy += bob;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(unit.facing * s, s);
  ctx.lineJoin = 'round';
  const body = c.color, accent = c.accent;
  const eye = (x, y, r = 2.6) => { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, r + 1.4, 0, 7); ctx.fill(); ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x + 1, y, r, 0, 7); ctx.fill(); };
  if (unit.cls === 'knight') {
    ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(0, 2, 19, 21, 0, 0, 7); ctx.fill(); // shell
    ctx.fillStyle = accent; ctx.beginPath(); ctx.ellipse(0, -2, 13, 15, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = body; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(0, 12); ctx.stroke();
    ctx.fillStyle = body; // horn
    ctx.beginPath(); ctx.moveTo(6, -18); ctx.quadraticCurveTo(24, -34, 30, -20); ctx.quadraticCurveTo(18, -22, 10, -12); ctx.fill();
    ctx.fillStyle = '#8a6a3a'; rr(ctx, 12, -6, 15, 24, 5); ctx.fill(); // shield
    ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(19.5, 6, 5, 0, 7); ctx.fill();
    ctx.strokeStyle = '#dfe6ea'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-14, 6); ctx.lineTo(-26, -14); ctx.stroke(); // sword
    eye(7, -10);
  } else if (unit.cls === 'lancer') {
    ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(0, 6, 17, 15, 0, 0, 7); ctx.fill();
    ctx.fillStyle = accent; ctx.beginPath(); ctx.ellipse(2, 11, 10, 9, 0, 0, 7); ctx.fill();
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.arc(-6, -11, 7, 0, 7); ctx.arc(8, -12, 7, 0, 7); ctx.fill();
    eye(-6, -12); eye(8, -13);
    ctx.strokeStyle = '#7a5a30'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(12, 14); ctx.lineTo(30, -22); ctx.stroke(); // spear
    ctx.fillStyle = '#dfe6ea'; ctx.beginPath(); ctx.moveTo(30, -30); ctx.lineTo(35, -19); ctx.lineTo(25, -19); ctx.fill();
    ctx.fillStyle = '#5ec2dd'; ctx.beginPath(); ctx.arc(-16, -2, 5, 0, 7); ctx.fill(); // water orb
  } else if (unit.cls === 'archer' || unit.cls === 'wasp') {
    const flap = Math.sin(time * 26 + unit.uid) * 0.5;
    ctx.fillStyle = 'rgba(220,245,255,.85)';
    ctx.save(); ctx.translate(-4, -12); ctx.rotate(-0.7 + flap); ctx.beginPath(); ctx.ellipse(-12, 0, 15, 6, 0, 0, 7); ctx.fill(); ctx.restore();
    ctx.save(); ctx.translate(2, -14); ctx.rotate(-0.2 - flap); ctx.beginPath(); ctx.ellipse(-11, 0, 13, 5, 0, 0, 7); ctx.fill(); ctx.restore();
    ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(0, 2, 13, 17, 0.35, 0, 7); ctx.fill();
    ctx.strokeStyle = accent; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-8, -4); ctx.lineTo(6, 2); ctx.moveTo(-10, 5); ctx.lineTo(3, 11); ctx.stroke();
    ctx.fillStyle = accent; ctx.beginPath(); ctx.moveTo(-9, 15); ctx.lineTo(-16, 27); ctx.lineTo(-2, 19); ctx.fill(); // stinger
    ctx.fillStyle = body; ctx.beginPath(); ctx.arc(10, -13, 9, 0, 7); ctx.fill();
    eye(13, -14);
    if (unit.cls === 'archer') {
      ctx.strokeStyle = '#7a5a30'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.arc(24, -2, 17, -1.25, 1.25); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(29.4, -18); ctx.lineTo(29.4, 14); ctx.stroke();
      ctx.strokeStyle = '#dfe6ea'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(12, -2); ctx.lineTo(34, -2); ctx.stroke();
    }
  } else if (unit.cls === 'sage' || unit.cls === 'witch') {
    ctx.fillStyle = '#f2e3c2'; rr(ctx, -9, -4, 18, 26, 8); ctx.fill(); // stem robe
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(-24, -6); ctx.quadraticCurveTo(0, -38, 24, -6); ctx.quadraticCurveTo(0, 3, -24, -6); ctx.fill(); // cap
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (const [sx, sy, sr] of [[-13, -16, 4], [2, -24, 5], [14, -13, 3.4]]) { ctx.beginPath(); ctx.arc(sx, sy, sr, 0, 7); ctx.fill(); }
    eye(-4, 4); eye(6, 4);
    ctx.strokeStyle = '#7a5a30'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(13, 20); ctx.lineTo(20, -14); ctx.stroke(); // staff
    ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(21, -18, 6, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(21, -27); ctx.lineTo(17, -20); ctx.lineTo(23, -20); ctx.lineTo(19, -12); ctx.stroke();
  } else if (unit.cls === 'guardian') {
    ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(0, 4, 22, 17, 0, 0, 7); ctx.fill(); // shell
    ctx.fillStyle = accent; ctx.beginPath(); ctx.ellipse(0, 0, 15, 11, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = body; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-15, 0); ctx.lineTo(15, 0); ctx.moveTo(0, -11); ctx.lineTo(0, 11);
    ctx.moveTo(-8, -9); ctx.lineTo(-8, 9); ctx.moveTo(8, -9); ctx.lineTo(8, 9); ctx.stroke();
    ctx.fillStyle = '#7fc98e'; ctx.beginPath(); ctx.arc(24, -4, 8, 0, 7); ctx.fill(); // head
    eye(26, -6);
    ctx.fillStyle = '#ff8fb2'; ctx.beginPath(); ctx.arc(-4, -15, 5, 0, 7); ctx.fill(); // flower on shell
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(-4, -15, 2.2, 0, 7); ctx.fill();
    ctx.fillStyle = '#7fc98e';
    rr(ctx, -18, 16, 10, 7, 3); ctx.fill(); rr(ctx, 8, 16, 10, 7, 3); ctx.fill();
  } else if (unit.cls === 'duelist') {
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(-14, 8); ctx.quadraticCurveTo(-34, 2, -38, -16); ctx.quadraticCurveTo(-24, -12, -16, -2); ctx.fill(); // tail
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.moveTo(-38, -16); ctx.quadraticCurveTo(-30, -14, -26, -8); ctx.quadraticCurveTo(-33, -7, -36, -10); ctx.fill();
    ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(0, 6, 14, 16, 0, 0, 7); ctx.fill();
    ctx.fillStyle = accent; ctx.beginPath(); ctx.ellipse(3, 11, 8, 10, 0, 0, 7); ctx.fill();
    ctx.fillStyle = body; ctx.beginPath(); ctx.arc(6, -12, 11, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-2, -20); ctx.lineTo(-4, -34); ctx.lineTo(6, -23); ctx.fill(); // ears
    ctx.beginPath(); ctx.moveTo(10, -21); ctx.lineTo(14, -34); ctx.lineTo(18, -20); ctx.fill();
    ctx.fillStyle = accent; ctx.beginPath(); ctx.moveTo(12, -8); ctx.lineTo(24, -4); ctx.lineTo(12, 0); ctx.fill(); // muzzle
    eye(9, -14);
    ctx.strokeStyle = '#dfe6ea'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(12, 12); ctx.lineTo(30, 2); ctx.stroke(); // rapier
  } else if (unit.cls === 'husk' || unit.cls === 'brute') {
    const big = unit.cls === 'brute' ? 1.25 : 1;
    ctx.scale(big, big);
    ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(0, 4, 17, 19, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = accent; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const a = -2.4 + i * 0.62;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 12, 2 + Math.sin(a) * 14);
      ctx.lineTo(Math.cos(a) * 24, 2 + Math.sin(a) * 25); ctx.stroke();
    }
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(-5, -6, 3, 0, 7); ctx.arc(6, -6, 3, 0, 7); ctx.fill();
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(-5, -6, 1.4, 0, 7); ctx.arc(6, -6, 1.4, 0, 7); ctx.fill();
    ctx.strokeStyle = '#2c2110'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-7, 7); ctx.lineTo(7, 7); ctx.stroke();
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-6 + i * 4, 7); ctx.lineTo(-4 + i * 4, 12); ctx.lineTo(-2 + i * 4, 7); ctx.fill(); }
    if (unit.cls === 'brute') { ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(0, -20, 6, 0, 7); ctx.fill(); }
  } else if (unit.cls === 'slug') {
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(-24, 18); ctx.quadraticCurveTo(-24, -6, 2, -8);
    ctx.quadraticCurveTo(24, -8, 24, 10); ctx.lineTo(24, 18); ctx.closePath(); ctx.fill();
    ctx.fillStyle = accent; ctx.beginPath(); ctx.ellipse(-8, 2, 12, 10, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = body; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(14, -8); ctx.lineTo(18, -24); ctx.moveTo(20, -7); ctx.lineTo(27, -21); ctx.stroke();
    eye(18, -25, 2.2); eye(27, -22, 2.2);
    ctx.fillStyle = 'rgba(180,230,120,.8)';
    ctx.beginPath(); ctx.arc(6, 14, 4, 0, 7); ctx.arc(16, 16, 3, 0, 7); ctx.fill();
  } else if (unit.cls === 'mender') {
    ctx.fillStyle = body; rr(ctx, -12, -8, 24, 30, 10); ctx.fill(); // honey pot body
    ctx.fillStyle = accent; rr(ctx, -12, -8, 24, 9, 4); ctx.fill();
    ctx.fillStyle = '#c98a12';
    ctx.beginPath(); ctx.moveTo(-8, 1); ctx.quadraticCurveTo(-6, 12, -3, 1); ctx.fill();
    ctx.beginPath(); ctx.moveTo(4, 1); ctx.quadraticCurveTo(6, 14, 9, 1); ctx.fill();
    eye(-4, 12); eye(6, 12);
    ctx.strokeStyle = '#7a5a30'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(13, 16); ctx.lineTo(24, -10); ctx.stroke();
    ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(25, -14, 6, 0, 7); ctx.fill();
  } else if (unit.cls === 'boss') {
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(-16, 26); ctx.quadraticCurveTo(-20, -18, -8, -30);
    ctx.lineTo(10, -30); ctx.quadraticCurveTo(20, -14, 17, 26);
    ctx.quadraticCurveTo(8, 18, 4, 26); ctx.quadraticCurveTo(0, 16, -5, 26);
    ctx.quadraticCurveTo(-10, 18, -16, 26); ctx.fill(); // trunk with roots
    ctx.strokeStyle = body; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-10, -22); ctx.quadraticCurveTo(-30, -34, -36, -48); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(10, -24); ctx.quadraticCurveTo(30, -38, 34, -52); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -30); ctx.quadraticCurveTo(-2, -48, 6, -58); ctx.stroke();
    const blobs = [[-34, -52, 17], [34, -56, 18], [4, -62, 20], [-14, -50, 14], [20, -48, 13]];
    for (const [bx, by, r] of blobs) {
      ctx.fillStyle = '#3a5d23'; ctx.beginPath(); ctx.arc(bx, by, r, 0, 7); ctx.fill();
      ctx.fillStyle = '#4a7030'; ctx.beginPath(); ctx.arc(bx - 4, by - 5, r * 0.6, 0, 7); ctx.fill();
    }
    ctx.fillStyle = accent; // glowing eyes + maw
    ctx.beginPath(); ctx.arc(-6, -14, 3.6, 0, 7); ctx.arc(7, -14, 3.6, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 2, 8, 5.5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(0, 2, 2.6, 0, 7); ctx.fill();
    ctx.strokeStyle = '#5d4a2f'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-14, 8); ctx.quadraticCurveTo(-24, 18, -30, 16); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(15, 6); ctx.quadraticCurveTo(26, 14, 31, 10); ctx.stroke();
  }
  ctx.restore();
}

function drawUnit(ctx, unit, view) {
  const { time, ui } = view;
  const anim = ui.animPos.get(unit.uid);
  const c = anim || tileCenter(unit.x, unit.y);
  const isCurrent = view.state && current(view.state) === unit;
  // Shadow + side ring.
  ctx.fillStyle = 'rgba(33,48,31,.28)';
  ctx.beginPath(); ctx.ellipse(c.x, c.y + 27, 24, 7, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = unit.side === 'hero' ? BLUE : CORAL;
  ctx.lineWidth = isCurrent ? 4 : 2.6;
  ctx.beginPath(); ctx.ellipse(c.x, c.y + 26, 26, 9, 0, 0, 7); ctx.stroke();
  if (isCurrent) {
    const pulse = 1 + Math.sin(time * 5) * 0.06;
    ctx.strokeStyle = AMBER; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(c.x, c.y + 26, 31 * pulse, 11 * pulse, 0, 0, 7); ctx.stroke();
    text(ctx, '▼', c.x, c.y - 52 + Math.sin(time * 5) * 3, 17, AMBER, 'center');
  }
  if (unit.acted && !isCurrent) ctx.globalAlpha = 0.72;
  drawUnitBody(ctx, unit, c.x, c.y + 2, unit.boss ? 1.34 : 1, time);
  ctx.globalAlpha = 1;
  // Name plate + HP bar.
  const w = unit.boss ? 104 : 76;
  const nx = c.x - w / 2, ny = c.y - (unit.boss ? 98 : 48);
  rr(ctx, nx, ny, w, 21, 6);
  ctx.fillStyle = unit.side === 'hero' ? 'rgba(24,58,96,.92)' : 'rgba(96,30,24,.92)'; ctx.fill();
  text(ctx, unit.name, c.x, ny + 10.5, unit.boss ? 12.5 : unit.name.length > 12 ? 10.5 : 12, '#fff', 'center');
  const bw = w, bx = nx, by = ny + 23;
  rr(ctx, bx, by, bw, 8, 4); ctx.fillStyle = 'rgba(20,26,18,.85)'; ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  rr(ctx, bx + 1, by + 1, (bw - 2) * frac, 6, 3);
  ctx.fillStyle = frac > 0.5 ? '#5fce62' : frac > 0.25 ? '#ffc93e' : '#ff5c47'; ctx.fill();
  if (unit.shield > 0) {
    rr(ctx, bx + 1, by + 1, Math.min(bw - 2, (bw - 2) * unit.shield / unit.maxHp), 6, 3);
    ctx.fillStyle = 'rgba(110,200,235,.9)'; ctx.fill();
  }
  text(ctx, `${unit.hp}/${unit.maxHp}`, c.x, by + 4, 9.5, '#fff', 'center');
  // Status icons + ability-ready pip.
  const icons = Object.keys(unit.statuses).map((id) => STATUS[id].icon);
  if (icons.length) text(ctx, icons.join(' '), c.x, by + 17, 13, INK, 'center');
  if (unit.ability && unit.cd === 0 && !unit.acted) {
    ctx.fillStyle = AMBER; ctx.beginPath(); ctx.arc(nx + w - 2, ny + 2, 7, 0, 7); ctx.fill();
    text(ctx, '✦', nx + w - 2, ny + 2.5, 11, '#5c4300', 'center');
  }
}

// --- battle HUD -------------------------------------------------------------
export function buttonRects(ui) {
  const x = PANEL.x + 14, w = (PANEL.w - 38) / 2, y = PANEL.y + PANEL.h - 118;
  return [
    { id: 'attack', label: '⚔ Attack [1]', x, y, w, h: 40, enabled: ui.mode === 'choose' || ui.mode === 'target' },
    { id: 'ability', label: ui.abilityLabel, x: x + w + 10, y, w, h: 40, enabled: ui.abilityEnabled },
    { id: 'undo', label: '↩ Undo move [U]', x, y: y + 48, w, h: 40, enabled: ui.canUndo },
    { id: 'wait', label: '⏭ End turn [Space]', x: x + w + 10, y: y + 48, w, h: 40, enabled: ui.mode !== 'anim' && ui.mode !== 'over' },
  ];
}

function drawTopBar(ctx, view) {
  const { state, ui } = view;
  panel(ctx, 14, 8, VIEW_W - 28, 42, PAPER);
  text(ctx, '🌿 FERNWARD', 28, 29, 21, GREEN, 'left', 900);
  text(ctx, state.map.name, 196, 29, 16.5, INK);
  const o = state.map.objective;
  let obj = state.objectiveText;
  if (o.kind === 'defend') obj += ` · Gate ${state.gateHp}/${state.gateMax} HP`;
  text(ctx, obj, 470, 29, 15.5, '#7a4a12');
  text(ctx, `Round ${state.round} · Par ${state.map.par}`, VIEW_W - 330, 29, 15.5, INK, 'right');
  text(ctx, ui.threat ? '👁 Threat ON [T]' : 'Threat [T]', VIEW_W - 196, 29, 14, ui.threat ? CORAL : '#5a6b55', 'right');
  text(ctx, ui.muted ? '🔇 [M]' : '🔊 [M]', VIEW_W - 116, 29, 14, INK, 'right');
  text(ctx, 'Help [H]', VIEW_W - 28, 29, 14, INK, 'right');
}

function drawTurnStrip(ctx, view) {
  const { state, time } = view;
  const y = BOARD.y + BOARD.h + 8;
  panel(ctx, 14, y, VIEW_W - 28, 46, PAPER);
  text(ctx, 'TURN ORDER →', 26, y + 23, 13, GREEN, 'left', 900);
  const order = state.order.filter((u) => u.alive);
  const startX = 140, slotW = Math.min(86, (VIEW_W - 170) / Math.max(1, order.length));
  order.forEach((u, i) => {
    const x = startX + i * slotW;
    const isCur = current(state) === u;
    if (isCur) { rr(ctx, x + 2, y + 4, slotW - 4, 38, 8); ctx.fillStyle = '#ffe9a8'; ctx.fill(); ctx.strokeStyle = AMBER; ctx.lineWidth = 2.4; ctx.stroke(); }
    else if (u.acted) ctx.globalAlpha = 0.45;
    drawUnitBody(ctx, u, x + 20, y + 22, 0.42, time);
    ctx.globalAlpha = 1;
    text(ctx, u.name.split(' ').pop(), x + 38, y + 15, 11.5, INK, 'left');
    rr(ctx, x + 38, y + 24, slotW - 44, 6, 3); ctx.fillStyle = 'rgba(20,26,18,.8)'; ctx.fill();
    rr(ctx, x + 38, y + 24, (slotW - 44) * Math.max(0, u.hp / u.maxHp), 6, 3);
    ctx.fillStyle = u.side === 'hero' ? '#5fce62' : '#ff7a5c'; ctx.fill();
    if (u.ability && u.cd === 0) text(ctx, '✦', x + slotW - 9, y + 13, 12, '#c98a12', 'center');
  });
}

function drawForecast(ctx, view, x, y, w) {
  const { state, ui } = view;
  const unit = current(state);
  const target = ui.forecastTarget;
  if (!unit || !target) return y;
  const ab = ui.mode === 'abilityTarget' && ui.abilityId ? ABILITIES[ui.abilityId] : null;
  const fc = forecast(state, unit, target, ab
    ? { power: unit.atk + ab.power - 6, hit: ab.hit, lightning: !!ab.lightning, noCounter: true }
    : {});
  const h = fc.counter ? 148 : 122;
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = fc.lethal ? '#ffe3d9' : '#eaf3ff'; ctx.fill();
  ctx.strokeStyle = fc.lethal ? CORAL : BLUE; ctx.lineWidth = 2.4; ctx.stroke();
  text(ctx, `⚔ ${unit.name} → ${target.name}${ab ? ' · ' + ab.name : ''}`, x + 12, y + 17, 15.5, INK, 'left', 900);
  const dmgLine = `${fc.dmg} dmg · ${fc.hit}% hit · ${fc.crit}% crit (${fc.critDmg})`;
  text(ctx, dmgLine, x + 12, y + 42, 17, fc.lethal ? CORAL : INK, 'left', 900);
  if (fc.lethal) {
    rr(ctx, x + w - 92, y + 28, 80, 27, 7); ctx.fillStyle = CORAL; ctx.fill();
    text(ctx, '☠ LETHAL', x + w - 52, y + 42, 14.5, '#fff', 'center', 900);
  }
  let yy = y + 64;
  if (fc.reasons.length) { text(ctx, fc.reasons.join('   '), x + 12, yy, 13.5, '#7a4a12'); yy += 21; }
  text(ctx, `${target.name}: ${target.hp}/${target.maxHp} HP${target.shield ? ` + ${target.shield} shield` : ''} · DEF ${target.def}`, x + 12, yy, 13.5, '#44543f');
  yy += 21;
  if (fc.counter) {
    text(ctx, `↩ Counter: ${fc.counter.dmg} dmg · ${fc.counter.hit}% hit${fc.counter.lethal ? ' · ☠ WOULD KILL YOU' : ''}`,
      x + 12, yy, 14, fc.counter.lethal ? CORAL : '#8a5a12', 'left', 800);
    yy += 21;
  } else if (!ab) {
    text(ctx, '↩ No counterattack (out of their range)', x + 12, yy, 13.5, GREEN);
    yy += 21;
  }
  text(ctx, 'Click to confirm · Esc to cancel', x + 12, yy, 12, '#71806c', 'left', 600);
  return y + h + 10;
}

function drawPanel(ctx, view) {
  const { state, ui, time } = view;
  panel(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h, CREAM);
  const x = PANEL.x + 14, w = PANEL.w - 28;
  let y = PANEL.y + 14;
  const unit = current(state);
  const focus = ui.inspect || unit;
  if (focus) {
    const c = CLASSES[focus.cls];
    rr(ctx, x, y, w, 96, 10);
    ctx.fillStyle = focus.side === 'hero' ? '#e3f0ff' : '#ffe7dd'; ctx.fill();
    ctx.strokeStyle = focus.side === 'hero' ? BLUE : CORAL; ctx.lineWidth = 2; ctx.stroke();
    drawUnitBody(ctx, focus, x + 36, y + 46, 0.88, time);
    text(ctx, `${focus.name}`, x + 82, y + 19, 19, INK, 'left', 900);
    text(ctx, `${c.name} · Lv ${focus.level}${focus === unit ? ' · ACTING NOW' : ''}`, x + 82, y + 40, 13, '#5a6b55');
    text(ctx, `HP ${focus.hp}/${focus.maxHp}${focus.shield ? ` +${focus.shield}🛡` : ''}   ATK ${focus.atk}   DEF ${focus.def}`, x + 82, y + 60, 14.5, INK, 'left', 800);
    text(ctx, `MOV ${focus.move}   SPD ${focus.spd}   RNG ${focus.rng[0]}–${focus.rng[1]}   HIT ${focus.hit}%   CRIT ${focus.crit}%`, x + 82, y + 79, 13.5, '#44543f');
    const sts = Object.keys(focus.statuses);
    if (sts.length) text(ctx, sts.map((id) => `${STATUS[id].icon} ${STATUS[id].label}`).join('  '), x + w - 8, y + 19, 12.5, CORAL, 'right', 800);
    y += 106;
    if (focus.ability) {
      const ab = ABILITIES[focus.ability];
      const ready = focus.cd === 0;
      rr(ctx, x, y, w, 62, 10);
      ctx.fillStyle = ready ? '#fff3cf' : '#eee8d8'; ctx.fill();
      ctx.strokeStyle = ready ? AMBER : '#c9bd97'; ctx.lineWidth = 2; ctx.stroke();
      text(ctx, `${ab.icon} ${ab.name} ${ready ? '✦ READY [2]' : `· ready in ${focus.cd}`}`, x + 12, y + 16, 15, INK, 'left', 900);
      wrap(ctx, ab.text, x + 12, y + 36, w - 24, 12.5, '#5a5240', 16);
      y += 72;
    }
  }
  y = drawForecast(ctx, view, x, y, w);
  // Prompt / tutorial line.
  if (ui.prompt) {
    rr(ctx, x, y, w, 44, 10); ctx.fillStyle = '#e7f4dc'; ctx.fill();
    ctx.strokeStyle = GREEN; ctx.lineWidth = 1.8; ctx.stroke();
    wrap(ctx, ui.prompt, x + 12, y + 15, w - 24, 13.5, '#2c4a2c', 17, 700);
    y += 54;
  }
  // Battle log (latest lines that fit above the buttons).
  const logBottom = PANEL.y + PANEL.h - 128;
  text(ctx, '📜 BATTLE LOG', x, y + 4, 12.5, GREEN, 'left', 900);
  y += 20;
  const lines = [];
  for (const entry of state.log.slice(-14)) {
    ctx.font = '600 12.5px "Trebuchet MS", system-ui, sans-serif';
    const words = entry.text.split(' ');
    let line = '';
    for (const word of words) {
      if (ctx.measureText(line + ' ' + word).width > w - 6 && line) { lines.push({ text: line, kind: entry.kind }); line = word; }
      else line = line ? line + ' ' + word : word;
    }
    if (line) lines.push({ text: line, kind: entry.kind });
  }
  const maxLines = Math.max(0, Math.floor((logBottom - y) / 16.5));
  const colors = { info: '#44543f', good: '#2f7d3a', bad: '#b03a28', warn: '#a86a10', miss: '#7a6a9c' };
  lines.slice(-maxLines).forEach((l, i) => text(ctx, l.text, x, y + i * 16.5, 12.5, colors[l.kind] || INK, 'left', 600));
  // Buttons.
  for (const b of buttonRects(ui)) {
    rr(ctx, b.x, b.y, b.w, b.h, 9);
    ctx.fillStyle = b.enabled ? (b.id === 'wait' ? '#dff0d2' : '#fff3cf') : '#e9e2cc';
    ctx.fill();
    ctx.strokeStyle = b.enabled ? GREEN : '#c9bd97'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, 14, b.enabled ? INK : '#9a917a', 'center', 800);
  }
}

function drawBoard(ctx, view) {
  const { state, ui, time } = view;
  // Board frame.
  ctx.save();
  ctx.shadowColor = 'rgba(33,48,31,.4)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 5;
  rr(ctx, BOARD.x - 5, BOARD.y - 5, BOARD.w + 10, BOARD.h + 10, 14);
  ctx.fillStyle = '#6b4a2a'; ctx.fill();
  ctx.restore();
  for (let y = 0; y < GRID_H; y++)
    for (let x = 0; x < GRID_W; x++) drawTerrainTile(ctx, state.terrain[y][x], x, y, time);
  // Threat overlay.
  if (ui.threat && ui.threatSet) {
    for (const t of ui.threatSet.values()) {
      ctx.fillStyle = 'rgba(226,84,62,.19)';
      ctx.fillRect(BOARD.x + t.x * BOARD.tile + 2, BOARD.y + t.y * BOARD.tile + 2, BOARD.tile - 4, BOARD.tile - 4);
    }
  }
  // Move range.
  if (ui.moveTiles) {
    for (const spot of ui.moveTiles.values()) {
      const px = BOARD.x + spot.x * BOARD.tile, py = BOARD.y + spot.y * BOARD.tile;
      ctx.fillStyle = 'rgba(46,127,216,.24)';
      rr(ctx, px + 3, py + 3, BOARD.tile - 6, BOARD.tile - 6, 9); ctx.fill();
      ctx.strokeStyle = 'rgba(24,84,160,.85)'; ctx.lineWidth = 2; ctx.stroke();
    }
  }
  // Ability / attack target tiles.
  if (ui.targetTiles) {
    for (const t of ui.targetTiles) {
      const px = BOARD.x + t.x * BOARD.tile, py = BOARD.y + t.y * BOARD.tile;
      ctx.strokeStyle = CORAL; ctx.lineWidth = 3.4;
      rr(ctx, px + 4, py + 4, BOARD.tile - 8, BOARD.tile - 8, 10); ctx.stroke();
      ctx.fillStyle = 'rgba(226,84,62,.16)';
      rr(ctx, px + 4, py + 4, BOARD.tile - 8, BOARD.tile - 8, 10); ctx.fill();
    }
  }
  // Path preview dots.
  if (ui.pathPreview && ui.pathPreview.length) {
    ctx.fillStyle = '#fff';
    for (const p of ui.pathPreview) {
      const c = tileCenter(p.x, p.y);
      ctx.beginPath(); ctx.arc(c.x, c.y + 24, 5, 0, 7); ctx.fill();
      ctx.strokeStyle = BLUE; ctx.lineWidth = 2; ctx.stroke();
    }
  }
  // Hover / keyboard cursor.
  const cursor = ui.cursor;
  if (cursor) {
    const px = BOARD.x + cursor.x * BOARD.tile, py = BOARD.y + cursor.y * BOARD.tile;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3.4;
    rr(ctx, px + 2, py + 2, BOARD.tile - 4, BOARD.tile - 4, 9); ctx.stroke();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.4;
    rr(ctx, px + 5, py + 5, BOARD.tile - 10, BOARD.tile - 10, 8); ctx.stroke();
    const t = terrainAt(state, cursor.x, cursor.y);
    const label = `${t.name}${t.def ? ` · +${t.def} DEF` : ''}${t.avo ? ` · +${t.avo} AVO` : ''}${t.sun ? ' · +3 ATK' : ''}${t.hurt ? ` · ${t.hurt} dmg` : ''}${t.heal ? ` · +${t.heal} HP` : ''}`;
    ctx.font = '700 13px "Trebuchet MS", system-ui, sans-serif';
    const tw = ctx.measureText(label).width + 18;
    const lx = Math.min(BOARD.x + BOARD.w - tw, Math.max(BOARD.x, px + BOARD.tile / 2 - tw / 2));
    const ly = py > BOARD.y + 60 ? py - 30 : py + BOARD.tile + 6;
    rr(ctx, lx, ly, tw, 24, 7); ctx.fillStyle = 'rgba(33,48,31,.92)'; ctx.fill();
    text(ctx, label, lx + tw / 2, ly + 12.5, 13, '#fff', 'center');
  }
  // Units, back row first so front units overlap naturally.
  const sorted = state.units.filter((u) => u.alive).slice().sort((a, b) => a.y - b.y);
  for (const u of sorted) drawUnit(ctx, u, view);
  // Attack-range rings on foes the acting unit can hit right now.
  if (ui.attackable) {
    for (const u of ui.attackable) {
      const c = tileCenter(u.x, u.y);
      ctx.strokeStyle = CORAL; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.arc(c.x, c.y + 4, 33 + Math.sin(time * 6) * 2.5, 0, 7); ctx.stroke();
      text(ctx, '⚔', c.x + 30, c.y - 26, 17, CORAL, 'center');
    }
  }
  drawFx(ctx, view);
}

function drawFx(ctx, view) {
  const { ui, time } = view;
  for (const fx of ui.fx) {
    const age = time - fx.born;
    const life = fx.life || 0.9;
    if (age < 0 || age > life) continue;
    const k = age / life;
    if (fx.kind === 'bolt') {
      ctx.save();
      ctx.globalAlpha = 1 - k * 0.7;
      ctx.strokeStyle = '#fff6b0'; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.shadowColor = '#ffd94d'; ctx.shadowBlur = 18;
      ctx.beginPath();
      const segs = 7;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const x = fx.x1 + (fx.x2 - fx.x1) * t + (i > 0 && i < segs ? (hash(i, fx.seed, 1) - 0.5) * 44 : 0);
        const y = fx.y1 + (fx.y2 - fx.y1) * t + (i > 0 && i < segs ? (hash(i, fx.seed, 2) - 0.5) * 36 : 0);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 3; ctx.stroke();
      ctx.restore();
    } else if (fx.kind === 'ring') {
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = fx.color; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(fx.x, fx.y, 10 + k * (fx.radius || 60), 0, 7); ctx.stroke();
      ctx.restore();
    } else if (fx.kind === 'particles') {
      for (const p of fx.parts) {
        const x = fx.x + p.vx * age, y = fx.y + p.vy * age + 130 * age * age;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - k);
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(x, y, p.r * (1 - k * 0.5), 0, 7); ctx.fill();
        ctx.restore();
      }
    } else if (fx.kind === 'floater') {
      ctx.save();
      ctx.globalAlpha = k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25;
      const y = fx.y - age * 46;
      ctx.font = `900 ${fx.size || 24}px "Trebuchet MS", system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(33,48,31,.9)';
      ctx.strokeText(fx.text, fx.x, y);
      ctx.fillStyle = fx.color; ctx.fillText(fx.text, fx.x, y);
      ctx.restore();
    } else if (fx.kind === 'banner') {
      ctx.save();
      ctx.globalAlpha = Math.min(1, age * 5) * (k > 0.8 ? (1 - k) / 0.2 : 1);
      panel(ctx, VIEW_W / 2 - 320, 120, 640, 64, fx.color || PAPER);
      text(ctx, fx.text, VIEW_W / 2, 152, 27, INK, 'center', 900);
      ctx.restore();
    }
  }
}

// --- screens ----------------------------------------------------------------
export function drawTitle(ctx, view) {
  const { time, ui } = view;
  // A living garden diorama behind the title.
  for (let y = 0; y < GRID_H; y++)
    for (let x = 0; x < GRID_W; x++) {
      const glyph = ['.', ',', 'f', '.', 's', '.', ',', '~', '.', 'f', '.'][(x + y * 3) % 11];
      drawTerrainTile(ctx, glyph, x, y, time);
    }
  ctx.fillStyle = 'rgba(253,246,224,.35)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const heroes = ['knight', 'lancer', 'archer', 'sage', 'guardian', 'duelist'];
  heroes.forEach((cls, i) => {
    const fake = { cls, uid: 900 + i, facing: 1, name: '', hp: 1, maxHp: 1, statuses: {}, shield: 0, cd: 1, acted: false, boss: false };
    drawUnitBody(ctx, fake, 250 + i * 156, 560 + Math.sin(time * 2.4 + i) * 5, 1.7, time);
  });
  panel(ctx, 240, 86, 800, 300, 'rgba(253,246,224,.96)');
  text(ctx, '🌿 FERNWARD 🌻', VIEW_W / 2, 168, 74, GREEN, 'center', 900);
  text(ctx, 'Tactics of the Sunken Garden', VIEW_W / 2, 226, 27, '#7a4a12', 'center', 800);
  wrap(ctx, 'Six tiny wardens. One turning tree. Soak the blight, mark it, and let the lightning do the rest — a complete turn-based tactics campaign in your browser.',
    360, 272, 560, 16.5, '#44543f', 23, 600);
  const btns = titleButtons(view);
  for (const b of btns) {
    rr(ctx, b.x, b.y, b.w, b.h, 12);
    ctx.fillStyle = b.primary ? GREEN : CREAM; ctx.fill();
    ctx.strokeStyle = GREEN; ctx.lineWidth = 2.6; ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, 19, b.primary ? '#fff' : GREEN, 'center', 900);
  }
  text(ctx, 'Mouse + keyboard · sound on for birdsong · progress saves automatically', VIEW_W / 2, 676, 14, '#2c4a2c', 'center', 700);
  if (ui.saveNote) text(ctx, ui.saveNote, VIEW_W / 2, 430, 15, '#7a4a12', 'center', 800);
}

export function titleButtons(view) {
  const hasSave = view.save && (view.save.unlocked > 0 || Object.keys(view.save.stars || {}).length > 0);
  return [
    { id: 'campaign', label: hasSave ? '▶ Continue the Campaign' : '▶ Begin the Campaign', x: 440, y: 338, w: 400, h: 54, primary: true },
    { id: 'help', label: 'How to Play [H]', x: 440, y: 404, w: 192, h: 44 },
    { id: 'reset', label: 'New Game', x: 648, y: 404, w: 192, h: 44 },
  ];
}

export function drawCampaign(ctx, view) {
  const { save, time, ui } = view;
  panel(ctx, 60, 36, VIEW_W - 120, 648, 'rgba(253,246,224,.97)');
  text(ctx, '🗺 The Sunken Garden — Campaign', 96, 82, 30, GREEN, 'left', 900);
  const totalStars = Object.values(save.stars || {}).reduce((a, b) => a + b, 0);
  text(ctx, `★ ${totalStars} / ${MAPS.length * 3}`, VIEW_W - 110, 82, 22, '#c98a12', 'right', 900);
  // Winding path of map nodes.
  const nodes = campaignNodes();
  ctx.strokeStyle = '#b39b58'; ctx.lineWidth = 5; ctx.setLineDash([2, 12]); ctx.lineCap = 'round';
  ctx.beginPath();
  nodes.forEach((n, i) => i === 0 ? ctx.moveTo(n.x, n.y) : ctx.quadraticCurveTo(nodes[i - 1].x + 90, nodes[i - 1].y - 60, n.x, n.y));
  ctx.stroke(); ctx.setLineDash([]);
  nodes.forEach((n, i) => {
    const map = MAPS[i];
    const unlocked = i <= (save.unlocked || 0);
    const stars = (save.stars || {})[map.id] || 0;
    const hover = ui.hoverNode === i;
    ctx.save();
    if (hover && unlocked) { ctx.shadowColor = AMBER; ctx.shadowBlur = 22; }
    ctx.beginPath(); ctx.arc(n.x, n.y, 44, 0, 7);
    ctx.fillStyle = unlocked ? (stars ? '#ffe9a8' : '#dff0d2') : '#ddd6c2'; ctx.fill();
    ctx.strokeStyle = unlocked ? GREEN : '#a89a76'; ctx.lineWidth = 3.4; ctx.stroke();
    ctx.restore();
    text(ctx, unlocked ? ['🌿', '🪷', '⛩', '☀', '🌳'][i] : '🔒', n.x, n.y - 8, 32, INK, 'center');
    text(ctx, '★'.repeat(stars) + '☆'.repeat(3 - stars), n.x, n.y + 24, 16, '#c98a12', 'center');
    text(ctx, map.name, n.x, n.y + 66, 16.5, unlocked ? INK : '#8a8064', 'center', 900);
    const o = map.objective;
    const objText = o.kind === 'rout' ? 'Rout the blight' : o.kind === 'seize' ? 'Seize the altar' : o.kind === 'defend' ? `Hold the gate ${o.rounds} rounds` : 'Fell the Rootheart';
    text(ctx, `${objText} · par ${map.par}`, n.x, n.y + 88, 13, '#5a6b55', 'center', 600);
  });
  // Roster cards.
  text(ctx, 'YOUR WARDENS', 96, 512, 15, GREEN, 'left', 900);
  ROSTER.forEach((r, i) => {
    const x = 96 + i * 184, y = 532, w = 172, h = 118;
    rr(ctx, x, y, w, h, 12); ctx.fillStyle = '#eef6e2'; ctx.fill();
    ctx.strokeStyle = 'rgba(47,107,53,.5)'; ctx.lineWidth = 2; ctx.stroke();
    const fake = { cls: r.cls, uid: 800 + i, facing: 1, name: '', hp: 1, maxHp: 1, statuses: {}, shield: 0, cd: 1, acted: false, boss: false };
    drawUnitBody(ctx, fake, x + 34, y + 48, 0.92, time);
    const level = (save.levels || {})[r.id] || 1;
    text(ctx, r.name, x + 72, y + 26, 17, INK, 'left', 900);
    text(ctx, CLASSES[r.cls].name, x + 72, y + 47, 12, '#5a6b55');
    text(ctx, `Lv ${level}`, x + 72, y + 68, 14, '#c98a12', 'left', 900);
    wrap(ctx, CLASSES[r.cls].blurb, x + 12, y + 92, w - 24, 11.5, '#5a5240', 14, 600);
  });
  if (save.boons && save.boons.length)
    text(ctx, 'Boons: ' + save.boons.map((id) => BOONS.find((b) => b.id === id)?.icon + ' ' + BOONS.find((b) => b.id === id)?.name).join('   '), 96, 672, 14, '#7a4a12');
  text(ctx, 'Click a grove to battle · Esc for title', VIEW_W - 96, 672, 13.5, '#71806c', 'right', 600);
}

export function campaignNodes() {
  return [
    { x: 200, y: 330 }, { x: 420, y: 220 }, { x: 640, y: 330 }, { x: 860, y: 220 }, { x: 1070, y: 330 },
  ];
}

export function drawHelp(ctx, view) {
  ctx.fillStyle = 'rgba(24,38,22,.62)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 190, 52, 900, 616, CREAM);
  text(ctx, '🌿 How to Play FERNWARD', VIEW_W / 2, 96, 30, GREEN, 'center', 900);
  const cols = [
    ['THE TURN', [
      'Units act in SPD order — the strip at the bottom is the exact order.',
      'On a warden’s turn: click a blue tile to move, then attack, use an',
      'ability, or end the turn. Undo (U) is free until you attack.',
      'Red rings mark foes you can hit right now. Hovering one shows the',
      'full forecast: damage, hit %, crit, reasons, counterattack, LETHAL.',
    ]],
    ['THE COMBOS', [
      '💧 Pip soaks a crowd → ⚡ Morel’s lightning deals DOUBLE to soaked.',
      '◎ Sella marks a foe → every hit on it deals +3.',
      '🪲 Bram shoves foes into bramble (3 dmg) or deep water (drown!).',
      '🦊 Fen dashes through a line, striking everyone he passes.',
      '🐢 Tova shields and cleanses. ☀ Sunbeams grant +3 ATK.',
    ]],
    ['KEYS', [
      'Arrows/WASD move cursor · Enter select/confirm · 1 attack · 2 ability',
      'T threat overlay · U undo · Space end turn · H help · M mute · Esc back',
      'Fern beds +15 avoid · high stone +2 DEF · flowers heal · bramble hurts.',
      'Win maps to earn stars, levels and boons. Progress saves automatically.',
    ]],
  ];
  let y = 140;
  for (const [title, lines] of cols) {
    text(ctx, title, 240, y, 17, '#7a4a12', 'left', 900);
    y += 28;
    for (const line of lines) { text(ctx, line, 240, y, 15.5, INK, 'left', 600); y += 25; }
    y += 16;
  }
  rr(ctx, VIEW_W / 2 - 110, 596, 220, 48, 11); ctx.fillStyle = GREEN; ctx.fill();
  text(ctx, 'Back to the Garden', VIEW_W / 2, 621, 17, '#fff', 'center', 900);
}

export function drawEndOverlay(ctx, view) {
  const { state, ui, time } = view;
  const won = state.phase === 'won';
  ctx.fillStyle = won ? 'rgba(46,90,40,.45)' : 'rgba(60,30,24,.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 340, 150, 600, 400, CREAM);
  text(ctx, won ? '🌻 VICTORY!' : '🥀 DEFEAT', VIEW_W / 2, 216, 52, won ? GREEN : CORAL, 'center', 900);
  text(ctx, state.map.name, VIEW_W / 2, 262, 19, '#5a6b55', 'center', 700);
  if (won) {
    const stars = ui.starsEarned || 0;
    for (let i = 0; i < 3; i++)
      text(ctx, i < stars ? '★' : '☆', VIEW_W / 2 - 56 + i * 56, 318, 52, i < stars ? '#e8a81e' : '#c9bd97', 'center', 900);
    text(ctx, `Cleared in ${state.round} rounds (par ${state.map.par}) · ${state.deaths} warden${state.deaths === 1 ? '' : 's'} fell · ${state.kills} blight felled`,
      VIEW_W / 2, 362, 15.5, INK, 'center', 700);
    if (ui.levelUps && ui.levelUps.length)
      text(ctx, '⬆ Level up: ' + ui.levelUps.join(', '), VIEW_W / 2, 392, 15.5, '#7a4a12', 'center', 800);
  } else {
    wrap(ctx, 'The blight overruns the grove… but wardens are stubborn. Replan, use the combos, and try again!',
      440, 316, 400, 16, '#44543f', 23, 600);
  }
  const btns = endButtons(view);
  for (const b of btns) {
    rr(ctx, b.x, b.y, b.w, b.h, 11);
    ctx.fillStyle = b.primary ? GREEN : CREAM; ctx.fill();
    ctx.strokeStyle = GREEN; ctx.lineWidth = 2.4; ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, 16.5, b.primary ? '#fff' : GREEN, 'center', 900);
  }
  if (won) drawFx(ctx, view);
}

export function endButtons(view) {
  const won = view.state.phase === 'won';
  const last = view.state.mapIndex >= MAPS.length - 1;
  if (!won) return [
    { id: 'retry', label: '↻ Try Again', x: 430, y: 452, w: 190, h: 50, primary: true },
    { id: 'campaign', label: '🗺 Campaign Map', x: 640, y: 452, w: 210, h: 50 },
  ];
  return [
    { id: 'next', label: last ? '🌻 Campaign Complete!' : '▶ Next Grove (choose a boon)', x: 400, y: 452, w: 300, h: 50, primary: true },
    { id: 'campaign', label: '🗺 Campaign Map', x: 716, y: 452, w: 190, h: 50 },
  ];
}

export function drawBoonChoice(ctx, view) {
  const { ui, time } = view;
  ctx.fillStyle = 'rgba(24,38,22,.62)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 190, 130, 900, 430, CREAM);
  text(ctx, '🌼 The Garden Offers a Boon', VIEW_W / 2, 192, 32, GREEN, 'center', 900);
  text(ctx, 'Choose one gift for the whole roster — it lasts the rest of the campaign.', VIEW_W / 2, 232, 16, '#5a6b55', 'center', 600);
  boonRects().forEach((r, i) => {
    const boon = ui.boonChoices[i];
    if (!boon) return;
    const hover = ui.hoverBoon === i;
    rr(ctx, r.x, r.y, r.w, r.h, 14);
    ctx.fillStyle = hover ? '#fff3cf' : '#eef6e2'; ctx.fill();
    ctx.strokeStyle = hover ? AMBER : GREEN; ctx.lineWidth = hover ? 3.4 : 2.2; ctx.stroke();
    text(ctx, boon.icon, r.x + r.w / 2, r.y + 58 + Math.sin(time * 3 + i) * 3, 52, INK, 'center');
    text(ctx, boon.name, r.x + r.w / 2, r.y + 112, 20, INK, 'center', 900);
    wrap(ctx, boon.text, r.x + 20, r.y + 142, r.w - 40, 14.5, '#44543f', 20, 600);
  });
}

export function boonRects() {
  return [0, 1, 2].map((i) => ({ x: 250 + i * 280, y: 272, w: 250, h: 230 }));
}

export function drawBattle(ctx, view) {
  drawTopBar(ctx, view);
  drawBoard(ctx, view);
  drawPanel(ctx, view);
  drawTurnStrip(ctx, view);
  if (view.ui.shake > 0) { /* shake applied by main via transform */ }
}
