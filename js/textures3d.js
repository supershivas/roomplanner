// Textures procédurales des sols (plan et 3D) et du bois (aucun fichier image à charger).
import * as THREE from 'three';

const cache = new Map();

// Générateur pseudo-aléatoire déterministe : le même sol donne toujours la même texture.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(size, draw, repeatCm) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  if (repeatCm) tex.repeat.set(1 / repeatCm, 1 / repeatCm); // la géométrie du sol est en centimètres
  return tex;
}

const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const shade = (rgb, k) => `rgb(${rgb.map((v) => Math.min(255, v * k) | 0).join(',')})`;
// Joints et veines suivent la clarté du sol : bruns sur un bois clair, presque noirs sur un bois foncé.
const seam = (rgb, alpha) => `rgba(${rgb.map((v) => (v * 0.24) | 0).join(',')},${alpha})`;
const TONES = [[1, 1, 1], [0.943, 0.928, 0.918], [1.057, 1.087, 1.122], [0.898, 0.87, 0.857], [1.091, 1.145, 1.224]];

// Une lame : fond nuancé et veinage dans le sens de la longueur
function plank(ctx, rand, rgb, x, y, len, h, vertical) {
  const tone = TONES[Math.floor(rand() * TONES.length)];
  const k = 0.92 + rand() * 0.16;
  ctx.save();
  ctx.translate(x, y);
  if (vertical) { ctx.rotate(Math.PI / 2); ctx.translate(0, -h); }
  ctx.beginPath();
  ctx.rect(0, 0, len, h);
  ctx.clip();
  ctx.fillStyle = shade(rgb.map((v, i) => v * tone[i]), k);
  ctx.fillRect(0, 0, len, h);
  for (let g = 0; g < 14; g += 1) {
    ctx.strokeStyle = seam(rgb, 0.05 + rand() * 0.12);
    ctx.lineWidth = 0.6 + rand() * 1.2;
    const v = rand() * h;
    ctx.beginPath();
    ctx.moveTo(0, v);
    ctx.bezierCurveTo(len * 0.3, v + (rand() - 0.5) * 5, len * 0.7, v + (rand() - 0.5) * 5, len, v + (rand() - 0.5) * 3);
    ctx.stroke();
  }
  ctx.fillStyle = seam(rgb, 0.6);
  ctx.fillRect(0, 0, 1.5, h);
  ctx.fillRect(0, 0, len, 1.5);
  ctx.restore();
}

function parquet(ctx, size, rgb) {
  const rand = rng(11);
  const rows = 10;
  const h = size / rows;
  for (let r = 0; r < rows; r += 1) {
    let x = -rand() * size * 0.5;
    while (x < size) {
      const len = size * (0.38 + rand() * 0.3);
      plank(ctx, rand, rgb, x, r * h, len, h);
      x += len;
    }
  }
}

// Lames posées à angle droit, en escalier : le motif se répète tous les 2 × N modules.
function herringbone(ctx, size, rgb) {
  const N = 5;
  const u = size / (2 * N);
  const mod = (v) => ((v % (2 * N)) + 2 * N) % (2 * N);
  for (let i = -N; i < 2 * N; i += 1) for (let j = -N; j < 2 * N; j += 1) {
    const d = mod(i - j);
    if (d !== 0 && d !== 2 * N - 1) continue;
    // Même graine de part et d'autre du bord : la lame coupée se raccorde.
    plank(ctx, rng(100 + mod(i) * 20 + (d ? 7 : 0)), rgb, i * u, j * u, N * u, u, d !== 0);
  }
}

function tiles(ctx, size, rgb, { size: cm, joint: jointColor }, alternate) {
  const rand = rng(5);
  const cell = size / 2;
  const joint = Math.max(1.5, (size * 0.35) / (cm * 2)); // joint de 7 mm, quelle que soit la taille
  const light = (rgb[0] + rgb[1] + rgb[2]) / 3 > 110 || alternate;
  ctx.fillStyle = jointColor || (light ? '#9a9d98' : '#777a7b');
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < 2; y += 1) for (let x = 0; x < 2; x += 1) {
    const base = alternate && (x + y) % 2 ? [226, 224, 218] : rgb;
    ctx.fillStyle = shade(base, 0.97 + rand() * 0.06);
    ctx.fillRect(x * cell + joint, y * cell + joint, cell - joint * 2, cell - joint * 2);
    for (let i = 0; i < 60; i += 1) {
      ctx.fillStyle = `rgba(120,120,115,${rand() * 0.06})`;
      ctx.fillRect(x * cell + rand() * cell, y * cell + rand() * cell, 2 + rand() * 18, 1 + rand() * 3);
    }
  }
}

// Taches nuancées qui se raccordent d'un bord à l'autre
function speckle(ctx, size, rgb, { seed, count, min, max, spread, alpha }) {
  const rand = rng(seed);
  ctx.fillStyle = shade(rgb, 1);
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < count; i += 1) {
    const k = 1 + (rand() - 0.5) * spread; // même nuance sur les trois canaux : la teinte ne change pas
    const color = rgb.map((v) => Math.min(255, v * k) | 0);
    ctx.fillStyle = `rgba(${color.join(',')},${alpha * (0.4 + rand() * 0.6)})`;
    const r = min + rand() * (max - min);
    const x = rand() * size;
    const y = rand() * size;
    for (const dx of x < r ? [0, size] : x > size - r ? [0, -size] : [0]) {
      for (const dy of y < r ? [0, size] : y > size - r ? [0, -size] : [0]) {
        ctx.beginPath();
        ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function grain(ctx, size) {
  const rand = rng(41);
  ctx.fillStyle = '#e9e9e9';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 90; i += 1) {
    ctx.strokeStyle = `rgba(0,0,0,${0.03 + rand() * 0.07})`;
    ctx.lineWidth = 0.5 + rand() * 1.6;
    const y = rand() * size;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(size * 0.3, y + (rand() - 0.5) * 12, size * 0.7, y + (rand() - 0.5) * 12, size, y + (rand() - 0.5) * 6);
    ctx.stroke();
  }
}

// repeat : côté du motif en cm (les carreaux le tirent de leur taille) ; offset : angle de pose de base
export const FLOOR_LOOK = {
  parquet: { draw: parquet, repeat: 120, roughness: 0.55, clearcoat: 0.25 },
  herringbone: { draw: herringbone, repeat: 90, offset: 45, roughness: 0.55, clearcoat: 0.25 },
  tile: { draw: (ctx, size, rgb, floor) => tiles(ctx, size, rgb, floor, false), roughness: 0.3, clearcoat: 0.4 },
  checker: { draw: (ctx, size, rgb, floor) => tiles(ctx, size, rgb, floor, true), roughness: 0.3, clearcoat: 0.4 },
  concrete: { draw: (ctx, size, rgb) => speckle(ctx, size, rgb, { seed: 23, count: 2600, min: 2, max: 28, spread: 0.48, alpha: 0.17 }), repeat: 240, roughness: 0.82, clearcoat: 0 },
  lino: { draw: (ctx, size, rgb) => speckle(ctx, size, rgb, { seed: 31, count: 9000, min: 1, max: 6, spread: 0.3, alpha: 0.35 }), repeat: 150, roughness: 0.6, clearcoat: 0.1 },
  carpet: { draw: (ctx, size, rgb) => speckle(ctx, size, rgb, { seed: 37, count: 26000, min: 1, max: 3.5, spread: 0.75, alpha: 0.7 }), repeat: 60, roughness: 1, clearcoat: 0 },
};

// Dessin du sol, partagé par le plan 2D et la 3D. floor : résultat de floorOf (model.js).
// veil : part de blanc posée dessus (0 en Réaliste) pour que cotes et meubles restent lisibles.
export const floorKey = (floor) => [floor.type, floor.tone, floor.angle, floor.size].join(':');
const drawFloor = (floor, veil) => (ctx, size) => {
  FLOOR_LOOK[floor.type].draw(ctx, size, toRgb(floor.hex), floor);
  if (!veil) return;
  ctx.fillStyle = `rgba(251,252,251,${veil})`;
  ctx.fillRect(0, 0, size, size);
};
const floorRepeat = (floor) => FLOOR_LOOK[floor.type].repeat ?? floor.size * 2;
const floorTurn = (floor) => floor.angle + (FLOOR_LOOK[floor.type].offset || 0);

// Seul le dernier sol est gardé en mémoire.
let lastFloor = { key: '', tex: null };
export function floorTexture(floor, veil = 0) {
  const key = `${floorKey(floor)}:${veil}`;
  if (lastFloor.key !== key) {
    lastFloor.tex?.dispose();
    const tex = canvasTexture(1024, drawFloor(floor, veil), floorRepeat(floor));
    tex.rotation = (floorTurn(floor) * Math.PI) / 180;
    lastFloor = { key, tex };
  }
  return lastFloor.tex;
}

// Motif pour le plan SVG : image, côté en cm et angle (inverse de celui de la 3D, où l'axe est retourné).
export function floorPattern(floor, veil) {
  const full = document.createElement('canvas');
  full.width = 1024;
  full.height = 1024;
  drawFloor(floor, veil)(full.getContext('2d'), 1024);
  const small = document.createElement('canvas');
  small.width = 512;
  small.height = 512;
  small.getContext('2d').drawImage(full, 0, 0, 512, 512);
  return { url: small.toDataURL('image/jpeg', 0.85), size: floorRepeat(floor), turn: -floorTurn(floor) };
}

// Veinage en niveaux de gris : multiplie la couleur choisie pour le bois.
export function grainTexture() {
  if (!cache.has('grain')) {
    const tex = canvasTexture(256, grain, 0);
    tex.repeat.set(1, 1);
    cache.set('grain', tex);
  }
  return cache.get('grain');
}
