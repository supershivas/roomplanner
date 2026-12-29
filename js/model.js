// Modèle du plan : constantes, géométrie pure, validation et sérialisation.
// Unités : centimètres. Le plan est vu de dessus ; x vers la droite, y vers le bas.

export const WALL_THICKNESS = 12;
export const WALL_DEFAULT = '#d5ddd5';
export const FORMAT = 'planificateur-piece';
// Schéma 7 : le contour de la pièce est la face intérieure des murs (avant : leur milieu).
export const SCHEMA_VERSION = 7;
export const PROJECTS_FORMAT = 'roomplanner-projets';
export const PROJECTS_VERSION = 1;

// Palette de contenu (couleurs des murs, objets et lumières) : propre aux plans, hors tokens.
export const PALETTE = [
  { name: 'Gris brume', hex: '#d5ddd5' }, { name: 'Vert sauge', hex: '#d7e1d8' },
  { name: 'Bois miel', hex: '#c9a77b' }, { name: 'Frêne', hex: '#dcc7a3' }, { name: 'Sable', hex: '#bda78d' },
  { name: 'Chêne', hex: '#bba68b' }, { name: 'Bleu pâle', hex: '#dce8f5' },
  { name: 'Bleu vitrage', hex: '#b7d8e9' }, { name: 'Gris clair', hex: '#d9d9d9' },
  { name: 'Pierre', hex: '#b9b0a0' }, { name: 'Jaune doux', hex: '#f4d9a5' },
  { name: 'Graphite', hex: '#45484b' }, { name: 'Anthracite', hex: '#30343b' },
  { name: 'Noir mat', hex: '#252629' }, { name: 'Blanc ivoire', hex: '#f2eee5' },
  { name: 'Vert forêt', hex: '#3f5f50' }, { name: 'Bleu marine', hex: '#30465c' },
  { name: 'Terracotta', hex: '#bd705b' }, { name: 'Rouge brique', hex: '#984f43' },
  { name: 'Rose poudré', hex: '#d4b7b2' }, { name: 'Kaki', hex: '#858868' },
];
export const LIGHT_DEFAULT_COLOR = '#dce8f5';

// w × d : emprise au sol ; h : hauteur ; elev : hauteur de la base par rapport au sol.
export const OBJECT_TYPES = {
  furniture: { label: 'Meuble / bloc', name: 'Meuble', w: 90, d: 60, h: 75, elev: 0, color: '#d7e1d8' },
  table: { label: 'Table (4 pieds)', name: 'Table', w: 120, d: 80, h: 75, elev: 0, color: '#c9a77b' },
  chair: { label: 'Chaise (4 pieds)', name: 'Chaise', w: 45, d: 45, h: 85, elev: 0, color: '#bda78d' },
  // IKEA TROTTEN assis-debout électrique, décor frêne/blanc : 160 × 80 cm, hauteur réglable de 71 à 118 cm.
  desk: { label: 'Bureau TROTTEN', name: 'Bureau TROTTEN', w: 160, d: 80, h: 71, elev: 0, color: '#dcc7a3', extra: { frame: 'white' } },
  // IKEA MITTZON assis-debout électrique : plateaux de 120, 140 ou 160 × 60 ou 80 cm, hauteur réglable de 62 à 126 cm.
  mittzon: { label: 'Bureau MITTZON', name: 'Bureau MITTZON 140', w: 140, d: 80, h: 72, elev: 0, color: '#bba68b', extra: { frame: 'white' } },
  shelf: { label: 'Étagère', name: 'Étagère', w: 80, d: 35, h: 180, elev: 0, color: '#bba68b' },
  door: { label: 'Porte', name: 'Porte', w: 80, d: 8, h: 205, elev: 0, color: '#dce8f5' },
  window: { label: 'Fenêtre', name: 'Fenêtre', w: 100, d: 8, h: 100, elev: 90, color: '#b7d8e9' },
  appliance: { label: 'Électroménager', name: 'Électroménager', w: 60, d: 60, h: 85, elev: 0, color: '#d9d9d9' },
  column: { label: 'Colonne / pilier', name: 'Colonne', w: 35, d: 35, h: 250, elev: 0, color: '#b9b0a0' },
  note: { label: 'Repère / commentaire', name: 'Repère', w: 100, d: 35, h: 2, elev: 0, color: '#f4d9a5' },
  patio: { label: 'Porte-fenêtre', name: 'Porte-fenêtre', w: 180, d: 8, h: 215, elev: 0, color: '#b7d8e9' },
  ironing: { label: 'Table à repasser', name: 'Table à repasser', w: 150, d: 50, h: 75, elev: 0, color: '#d9d9d9', extra: { steam: true } },
  dresser: { label: 'Commode', name: 'Commode', w: 110, d: 50, h: 85, elev: 0, color: '#bba68b' },
  radiator: { label: 'Radiateur', name: 'Radiateur', w: 80, d: 10, h: 60, elev: 15, color: '#f2eee5' },
  desklamp: { label: 'Lampe de bureau', name: 'Lampe de bureau', w: 20, d: 20, h: 45, elev: 0, color: '#30343b' },
};
// Ouvertures percées dans un mur : porte, fenêtre, porte-fenêtre.
export const isOpening = (it) => it.type === 'door' || it.type === 'window' || it.type === 'patio';
// Ouvertures vitrées : elles laissent entrer la lumière du jour.
export const isGlazed = (it) => it.type === 'window' || it.type === 'patio';

// Variantes du catalogue : même type d'objet, autres dimensions de départ. Rangées après leur type.
export const OBJECT_PRESETS = {
  mittzon160: { ...OBJECT_TYPES.mittzon, base: 'mittzon', name: 'Bureau MITTZON 160', w: 160 },
};
export const catalogDef = (key) => OBJECT_PRESETS[key] || OBJECT_TYPES[key] || OBJECT_TYPES.furniture;

export const LIGHT_TYPES = {
  spot: { label: 'Spot directionnel', name: 'Spot', short: 'Spot' },
  ambient: { label: 'Lumière ambiante', name: 'Lumière ambiante', short: 'Ambiante' },
  lamp: { label: 'Lampe ponctuelle', name: 'Lampe', short: 'Lampe' },
};

// Sols du rendu réaliste. tones : teintes propres à chaque revêtement, la première par défaut.
// turn : le motif a un sens de pose ; sizes : côté des carreaux en cm.
const WOODS = {
  honey: ['Miel', '#b08a62'], light: ['Frêne clair', '#d3bb95'], natural: ['Chêne naturel', '#bf9b6e'],
  white: ['Blanchi', '#d8cfc0'], grey: ['Gris', '#9b9388'], walnut: ['Noyer', '#76533a'], dark: ['Wengé', '#4a352a'],
};
const TILES = {
  white: ['Blanc cassé', '#dddcd9'], beige: ['Beige', '#d2c4ad'], grey: ['Gris clair', '#b4b6b6'],
  slate: ['Ardoise', '#565b60'], black: ['Noir', '#2e3033'], terracotta: ['Terre cuite', '#b46e50'], green: ['Vert sauge', '#93a893'],
  yellow: ['Jaune, joints gris foncé', '#e3b73c', '#4a4d50'], // troisième valeur : couleur des joints
};
const TILE_SIZES = [10, 20, 30, 45, 60, 80];
export const FLOORS = {
  parquet: { label: 'Parquet à lames', tones: WOODS, turn: true },
  herringbone: { label: 'Parquet bâtons rompus', tones: WOODS, turn: true },
  tile: { label: 'Carrelage', tones: TILES, turn: true, sizes: TILE_SIZES, size: 60 },
  checker: {
    label: 'Damier', turn: true, sizes: TILE_SIZES, size: 30,
    tones: { black: ['Noir et blanc', '#2e3033'], grey: ['Gris et blanc', '#8b8f91'], beige: ['Beige et blanc', '#bfa988'], green: ['Vert et blanc', '#5f7f6d'], terracotta: ['Terre cuite et blanc', '#b46e50'], blue: ['Bleu et blanc', '#48617c'] },
  },
  concrete: { label: 'Béton ciré', tones: { grey: ['Gris', '#a7a8a5'], light: ['Gris clair', '#c9c9c5'], dark: ['Anthracite', '#5d6063'], sand: ['Sable', '#bfb09a'] } },
  lino: { label: 'Linoléum', tones: { sand: ['Sable', '#cdbd9f'], grey: ['Gris', '#a3a7a8'], green: ['Vert', '#7f9480'], blue: ['Bleu', '#6f8597'], red: ['Brique', '#9a5a4a'], charcoal: ['Charbon', '#4c4f52'] } },
  carpet: { label: 'Moquette', tones: { beige: ['Beige', '#c8baa3'], grey: ['Gris', '#94979a'], charcoal: ['Charbon', '#4d5054'], blue: ['Bleu nuit', '#3d4f66'], green: ['Vert', '#5d7461'], red: ['Brique', '#8f4a3f'] } },
};
export const FLOOR_ANGLES = [0, 45, 90];
// Complète les choix du sol : une teinte ou une taille inconnue du revêtement reprend sa valeur par défaut.
export function floorOf(state) {
  const type = Object.hasOwn(FLOORS, state.floor) ? state.floor : 'parquet';
  const def = FLOORS[type];
  const tone = Object.hasOwn(def.tones, state.floorTone) ? state.floorTone : Object.keys(def.tones)[0];
  const angle = def.turn && FLOOR_ANGLES.includes(Number(state.floorAngle)) ? Number(state.floorAngle) : 0;
  const size = def.sizes ? (def.sizes.includes(Number(state.floorSize)) ? Number(state.floorSize) : def.size) : null;
  return { type, tone, angle, size, name: def.tones[tone][0], hex: def.tones[tone][1], joint: def.tones[tone][2] };
}

// Réglages du rendu 3D : préférences d'affichage, hors historique d'annulation.
export function defaultRender() {
  return {
    mode: 'standard', // 'standard' (éditeur) ou 'realistic'
    ambiance: 'day', // 'day' | 'evening' | 'night' | 'custom'
    hour: 15, // heure du soleil (6 à 21)
    daylight: 1, // intensité de la lumière du jour (0 à 1)
    exposure: 1, // exposition (0,4 à 2)
    ao: true, // occlusion ambiante
    softShadows: true,
  };
}

export const AMBIANCES = {
  day: { hour: 14, daylight: 1, exposure: 1 },
  evening: { hour: 19.5, daylight: 0.35, exposure: 1.15 },
  night: { hour: 12, daylight: 0, exposure: 1.35 },
};

export function newState() {
  return {
    room: [],
    columns: [],
    items: [],
    lights: [],
    wallHeight: 250,
    wallColor: WALL_DEFAULT,
    floor: 'parquet',
    floorTone: 'honey',
    floorAngle: 0,
    floorSize: null,
    roomLocked: false,
  };
}

export const paletteColor = (value, fallback) => {
  const v = String(value || '').toLowerCase();
  return PALETTE.some((p) => p.hex === v) ? v : fallback;
};

const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const round5 = (v) => Math.round(v / 5) * 5;

export const itemHeight = (it) => Math.max(1, num(it.height, OBJECT_TYPES[it.type]?.h ?? 75));
export const itemElevation = (it) => Math.max(0, num(it.elevation, OBJECT_TYPES[it.type]?.elev ?? 0));

// Tables et bureaux : écrans au fond du plateau (côté haut du plan sans rotation), clavier et souris devant.
export const SCREENS_MAX = 3;
export const isDesk = (it) => it.type === 'desk' || it.type === 'mittzon'; // bureaux à piètement réglable
export const hasWorkstation = (it) => it.type === 'table' || isDesk(it);
export const screenCount = (it) => (hasWorkstation(it) ? clamp(Math.round(num(it.screens, 0)), 0, SCREENS_MAX) : 0);
// Lampe Artemide Tolomeo Micro : socle de 17 cm, 37 cm de haut, 45 cm de long.
// profile : articulations dans le plan des bras (avancée, hauteur), du socle à la tête.
export const TOLOMEO = { color: '#2f5fa8', baseR: 8.5, headR: 5.5, turn: 25, profile: [[0, 2], [-11, 23], [19, 36]] };
export const hasLamp = (it) => hasWorkstation(it) && it.lamp === true;
export const emitsLight = (it) => it.type === 'desklamp' || hasLamp(it);
// Position des écrans, clavier, souris et lampe, depuis le centre du plateau (partagée par le 2D et la 3D).
export function workstation(it) {
  const n = screenCount(it);
  const w = Math.min(61, (it.w - 4) / Math.max(1, n) - 2); // 61 cm : écran de 27 pouces
  const back = -it.d / 2;
  const screens = Array.from({ length: n }, (_, i) => {
    const side = i - (n - 1) / 2;
    const outer = n === 3 && side !== 0;
    return { x: side * (w + 2) * (outer ? 0.96 : 1), y: back + Math.min(14, it.d * 0.25) + (outer ? w * 0.13 : 0), w, turn: outer ? side * 18 : 0 };
  });
  const y = it.d / 2 - Math.min(16, it.d * 0.3);
  const k = Math.min(1, (it.w - 6) / 60);
  // Lampe au bord gauche, bras tournés vers le milieu et l'avant du plateau
  const a = (TOLOMEO.turn * Math.PI) / 180;
  const base = { x: -it.w / 2 + Math.min(11, it.w / 2), y: Math.min(it.d * 0.1, it.d / 2 - 9) };
  const along = (u) => ({ x: base.x + u * Math.cos(a), y: base.y + u * Math.sin(a) });
  const lamp = hasLamp(it) ? { ...base, joints: TOLOMEO.profile.map(([u, z]) => ({ ...along(u), z })) } : null;
  return {
    lamp,
    screens,
    keyboard: it.keyboard === true ? { x: -6 * k, y, w: 44 * k, d: Math.min(13, it.d * 0.25) } : null,
    mouse: it.keyboard === true ? { x: 25 * k, y, w: 6 * k, d: Math.min(10.5, it.d * 0.2) } : null,
  };
}
// Station vapeur posée au bout droit de la table à repasser.
export const steamStation = (it) => {
  const w = Math.min(40, it.w * 0.3);
  return { x: it.w / 2 - w / 2 - it.w * 0.06, y: 0, w, d: Math.min(25, it.d * 0.62) };
};

// Étagère : nombre d'étages (tablettes, haut et bas compris). Sans choix (null), il dépend de la hauteur.
export const SHELF_MAX = 20;
// Côtés d'une étagère. « frame » : quatre montants reliés par des barreaux, sans fond (type IVAR).
export const SHELF_SIDES = { panel: 'Joues pleines', frame: 'Montants (IVAR)', none: 'Aucun' };
// noSides : case à cocher de la 1.7, avant les montants.
export const shelfSides = (it) => (SHELF_SIDES[it.sides] ? it.sides : it.noSides ? 'frame' : 'panel');
export const shelfPost = (it) => ({ w: Math.min(3.2, it.w / 6), d: Math.min(4.4, it.d / 4) });
export const shelfLevels = (it) => (it.levels ? clamp(Math.round(num(it.levels, 2)), 1, SHELF_MAX) : clamp(Math.floor(itemHeight(it) / 32) + 1, 2, 12));

// Cohérence interne : corrige les champs manquants sans jamais perdre de données.
export function normalize(state) {
  if (!Array.isArray(state.room)) state.room = [];
  if (!Array.isArray(state.columns)) state.columns = [];
  if (!Array.isArray(state.items)) state.items = [];
  if (!Array.isArray(state.lights)) state.lights = [];
  state.wallHeight = num(state.wallHeight, 250) > 0 ? num(state.wallHeight, 250) : 250;
  state.wallColor = paletteColor(state.wallColor, WALL_DEFAULT);
  const floor = floorOf(state);
  Object.assign(state, { floor: floor.type, floorTone: floor.tone, floorAngle: floor.angle, floorSize: floor.size });
  state.roomLocked = state.roomLocked === true;
  for (const c of state.columns) {
    if (c.colorLinked === true) c.color = state.wallColor;
    else if (!c.color) { c.color = state.wallColor; c.colorLinked = true; } else c.color = paletteColor(c.color, state.wallColor);
  }
  for (const it of state.items) it.color = paletteColor(it.color, OBJECT_TYPES[it.type]?.color ?? OBJECT_TYPES.furniture.color);
  for (const l of state.lights) {
    l.color = paletteColor(l.color, LIGHT_DEFAULT_COLOR);
    if (l.enabled === undefined) l.enabled = true;
  }
  return state;
}

// ── Géométrie ───────────────────────────────────────────────────────────────

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function signedArea(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

export function pointInPolygon(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[i];
    const b = poly[j];
    if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

// Projection d'un point sur le segment a→b : { t (0..1), x, y, d }.
export function projectOnSegment(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1) : 0;
  const x = a.x + t * dx;
  const y = a.y + t * dy;
  return { t, x, y, d: Math.hypot(p.x - x, p.y - y) };
}

// Indice du mur (segment i → i+1) le plus proche d'un point.
export function nearestWall(p, room) {
  let best = { index: 0, d: Infinity, t: 0 };
  room.forEach((a, i) => {
    const pr = projectOnSegment(p, a, room[(i + 1) % room.length]);
    if (pr.d < best.d) best = { index: i, d: pr.d, t: pr.t };
  });
  return best;
}

export function bounds(points) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

// Point intérieur à la pièce : barycentre, ou à défaut le point le plus dégagé des murs.
export function interiorCenter(poly) {
  if (poly.length < 3) return null;
  let sum = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const cross = a.x * b.y - b.x * a.y;
    sum += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  const center = Math.abs(sum) > 1e-8
    ? { x: cx / (3 * sum), y: cy / (3 * sum) }
    : { x: poly.reduce((s, p) => s + p.x, 0) / poly.length, y: poly.reduce((s, p) => s + p.y, 0) / poly.length };
  if (pointInPolygon(center, poly)) return center;
  const { minX, maxX, minY, maxY } = bounds(poly);
  let best = null;
  for (let iy = 1; iy < 30; iy += 1) {
    for (let ix = 1; ix < 30; ix += 1) {
      const q = { x: minX + ((maxX - minX) * ix) / 30, y: minY + ((maxY - minY) * iy) / 30 };
      if (!pointInPolygon(q, poly)) continue;
      const clearance = nearestWall(q, poly).d;
      if (!best || clearance > best.clearance) best = { ...q, clearance };
    }
  }
  return best || center;
}

// Vecteur unitaire (x, y) de l'intérieur de la pièce pour chaque mur i → i+1.
export function inwardNormals(room) {
  const sign = Math.sign(signedArea(room)) || 1;
  const out = [];
  room.forEach((a, i) => {
    const b = room[(i + 1) % room.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-6) out.push(out[out.length - 1] || { x: 0, y: 1 });
    else out.push({ x: (-(b.y - a.y) / len) * sign, y: ((b.x - a.x) / len) * sign });
  });
  return out;
}

// Faces intérieure (le contour lui-même : cotes utiles) et extérieure des murs,
// avec des angles en onglet : sert au dessin 2D comme à la 3D.
export function wallRings(room, t = WALL_THICKNESS) {
  const n = inwardNormals(room);
  const outer = room.map((p, i) => {
    const prev = n[(i - 1 + room.length) % room.length];
    const next = n[i];
    const k = Math.max(0.3, 1 + prev.x * next.x + prev.y * next.y);
    return { x: p.x - ((prev.x + next.x) / k) * t, y: p.y - ((prev.y + next.y) / k) * t };
  });
  return { inner: room, outer, normals: n };
}

// Emprise rectangulaire (axes du plan) d'un objet, rotation comprise.
export function itemBox(it) {
  const r = ((it.rot || 0) * Math.PI) / 180;
  const hw = (Math.abs(it.w * Math.cos(r)) + Math.abs(it.d * Math.sin(r))) / 2;
  const hh = (Math.abs(it.w * Math.sin(r)) + Math.abs(it.d * Math.cos(r))) / 2;
  const cx = it.x + it.w / 2;
  const cy = it.y + it.d / 2;
  return { cx, cy, x0: cx - hw, x1: cx + hw, y0: cy - hh, y1: cy + hh };
}

// Mur sur lequel est posée une porte ou une fenêtre (null si aucun n'est assez proche).
export function wallMatch(it, room) {
  if (room.length < 3) return null;
  const cx = it.x + it.w / 2;
  const cy = it.y + it.d / 2;
  const normals = inwardNormals(room);
  let best = null;
  for (let i = 0; i < room.length; i += 1) {
    const a = room[i];
    const b = room[(i + 1) % room.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1) continue;
    const pr = projectOnSegment({ x: cx, y: cy }, a, b);
    const preferred = Number.isInteger(it.wallIndex) && it.wallIndex === i;
    const cand = { i, a, b, len, s: pr.t * len, dist: pr.d, preferred, inward: normals[i], px: pr.x, py: pr.y };
    if (!best || (preferred && !best.preferred) || (preferred === best.preferred && cand.dist < best.dist)) best = cand;
  }
  if (!best || best.dist > Math.max(30, Math.min(it.w, it.d) / 2 + 22)) return null;
  return best;
}

const wallAngle = (a, b) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
export const normDeg = (deg) => ((deg % 360) + 360) % 360;

// Centre une ouverture dans l'épaisseur du mur i, à s cm de son premier angle.
function placeOnWall(it, room, i, s) {
  const a = room[i];
  const b = room[(i + 1) % room.length];
  const len = dist(a, b) || 1;
  const n = inwardNormals(room)[i];
  it.x = a.x + ((b.x - a.x) / len) * s - n.x * (WALL_THICKNESS / 2) - it.w / 2;
  it.y = a.y + ((b.y - a.y) / len) * s - n.y * (WALL_THICKNESS / 2) - it.d / 2;
}
// Garde l'ouverture entre les deux angles du mur quand elle y tient.
const clampOnWall = (s, w, len) => (w < len ? clamp(s, w / 2, len - w / 2) : len / 2);

// Aimante une porte ou une fenêtre sur le mur le plus proche (rotation et position).
export function snapOpeningToWall(it, room) {
  if (!isOpening(it) || room.length < 3) return;
  const c = { x: it.x + it.w / 2, y: it.y + it.d / 2 };
  const near = nearestWall(c, room);
  if (near.d >= 90) return;
  const a = room[near.index];
  const b = room[(near.index + 1) % room.length];
  const len = dist(a, b);
  // Des deux sens possibles le long du mur, on garde le plus proche de la rotation actuelle.
  const angle = normDeg(wallAngle(a, b));
  const gap = Math.abs(normDeg((it.rot || 0) - angle + 180) - 180);
  it.rot = gap > 90 ? normDeg(angle + 180) : angle;
  placeOnWall(it, room, near.index, clampOnWall(near.t * len, it.w, len));
  it.wallIndex = near.index;
}

// Portes et fenêtres des murs dont un angle va bouger : elles suivent leur mur.
// À appeler avant la modification du contour, puis apply() après chaque étape.
export function carryOpenings(state, moved) {
  const { room } = state;
  const list = [];
  for (const it of state.items) {
    const m = isOpening(it) ? wallMatch(it, room) : null;
    if (!m) continue;
    const aMoved = moved.has(m.i);
    const bMoved = moved.has((m.i + 1) % room.length);
    if (aMoved || bMoved) list.push({ it, i: m.i, s: m.s, len: m.len, aMoved, bMoved, rot: Number(it.rot) || 0, angle: wallAngle(m.a, m.b) });
  }
  return {
    ids: new Set(list.map((o) => o.it.id)),
    apply() {
      for (const o of list) {
        const a = state.room[o.i];
        const b = state.room[(o.i + 1) % state.room.length];
        const len = dist(a, b);
        if (len < 1) continue;
        // La distance à l'angle resté fixe ne change pas.
        let s = (o.s / o.len) * len;
        if (!o.aMoved) s = o.s;
        else if (!o.bMoved) s = len - (o.len - o.s);
        const turn = wallAngle(a, b) - o.angle;
        o.it.rot = Math.abs(turn) < 1e-6 ? o.rot : normDeg(o.rot + turn);
        placeOnWall(o.it, state.room, o.i, clampOnWall(s, o.it.w, len));
        o.it.wallIndex = o.i;
      }
    },
  };
}

// Angle (en degrés, sens horaire à l'écran) du battant d'une porte autour de sa charnière,
// et côté (+1 / −1 selon l'axe y local de la porte) vers lequel il s'ouvre.
export function doorSwing(it, room) {
  const open = clamp(num(it.openPercent, 0), 0, 100) * 1.2;
  const match = wallMatch(it, room);
  const r = (num(it.rot, 0) * Math.PI) / 180;
  const localY = { x: -Math.sin(r), y: Math.cos(r) };
  let inward = 1;
  if (match) inward = localY.x * match.inward.x + localY.y * match.inward.y >= 0 ? 1 : -1;
  let side = it.swingDirection === 'out' ? -inward : inward;
  if (it.hingeSide === 'B') side = -side;
  return { angle: side * open, hingeB: it.hingeSide === 'B', open };
}

// ── Sérialisation ───────────────────────────────────────────────────────────

export function projectForExport(state, render, name) {
  normalize(state);
  return {
    format: FORMAT,
    schemaVersion: SCHEMA_VERSION,
    version: SCHEMA_VERSION,
    ...(name ? { name } : {}),
    units: 'cm',
    exportedAt: new Date().toISOString(),
    wallHeight: num(state.wallHeight, 250),
    wallColor: state.wallColor,
    floor: state.floor,
    floorTone: state.floorTone,
    floorAngle: state.floorAngle,
    ...(state.floorSize ? { floorSize: state.floorSize } : {}),
    roomLocked: state.roomLocked,
    ...(render ? { render: { ...render } } : {}),
    lights: state.lights.map((l) => ({ ...l })),
    room: state.room.map((p) => ({ x: Number(p.x), y: Number(p.y) })),
    columns: state.columns.map((c) => ({
      id: String(c.id),
      name: String(c.name || 'Colonne'),
      points: (c.points || []).map((p) => ({ x: Number(p.x), y: Number(p.y) })),
      height: Math.max(1, num(c.height, num(state.wallHeight, 250))),
      elevation: Math.max(0, num(c.elevation, 0)),
      color: c.color || state.wallColor,
      colorLinked: c.colorLinked === true || !c.color,
      comment: String(c.comment || ''),
      locked: c.locked === true,
    })),
    items: state.items.map((it) => ({ ...it, height: itemHeight(it), elevation: itemElevation(it) })),
  };
}

// Valide un plan (schémas 4 à 7) et renvoie { state, render } ; render vaut null si le fichier n'en a pas.
export function validateProject(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Le fichier doit contenir un objet JSON.');
  if (!Array.isArray(data.room) || !Array.isArray(data.items)) throw new Error('Le JSON doit contenir les tableaux « room » et « items ».');
  const version = num(data.schemaVersion ?? data.version, 4);
  if (version > SCHEMA_VERSION) throw new Error('Ce plan vient d’une version plus récente de Roomplanner.');
  const pointList = (arr, label, min) => {
    if (!Array.isArray(arr) || arr.length < min) throw new Error(`${label} : nombre de points insuffisant.`);
    return arr.map((p, i) => {
      if (!p || !Number.isFinite(Number(p.x)) || !Number.isFinite(Number(p.y))) throw new Error(`${label} : point ${i + 1} invalide.`);
      return { x: Number(p.x), y: Number(p.y) };
    });
  };
  const used = new Set();
  const uniqueId = (raw, fallback) => {
    let id = String(raw || fallback);
    while (used.has(id)) id += '-';
    used.add(id);
    return id;
  };
  const wallHeight = Math.max(1, num(data.wallHeight, num(data.settings?.wallHeight, 250)));
  const wallColor = String(data.wallColor || WALL_DEFAULT);
  const room = pointList(data.room, 'Contour de la pièce', data.room.length ? 3 : 0);

  const columns = (Array.isArray(data.columns) ? data.columns : []).map((c, i) => {
    if (!c || typeof c !== 'object') throw new Error(`Colonne ${i + 1} invalide.`);
    return {
      ...c,
      id: uniqueId(c.id, `col${i + 1}`),
      name: String(c.name || `Colonne ${i + 1}`),
      points: pointList(c.points, `Colonne ${i + 1}`, 3),
      height: Math.max(1, num(c.height, wallHeight)),
      elevation: Math.max(0, num(c.elevation, 0)),
      color: String(c.color || wallColor),
      comment: String(c.comment || ''),
    };
  });

  const items = data.items.map((raw, i) => {
    if (!raw || typeof raw !== 'object') throw new Error(`Objet ${i + 1} invalide.`);
    const type = String(raw.type || 'furniture');
    const def = OBJECT_TYPES[type];
    if (!def) throw new Error(`Type d’objet inconnu : ${type}`);
    // Anciens schémas : fenêtre décrite par appui (sillHeight) et linteau (headHeight).
    const sill = num(raw.sillHeight, 90);
    const legacyHeight = Number.isFinite(Number(raw.headHeight)) ? Math.max(1, Number(raw.headHeight) - sill) : def.h;
    const height = Number.isFinite(Number(raw.height)) ? Math.max(1, Number(raw.height)) : (type === 'window' ? legacyHeight : def.h);
    const elevation = Number.isFinite(Number(raw.elevation)) ? Math.max(0, Number(raw.elevation)) : (type === 'window' ? Math.max(0, sill) : 0);
    return {
      ...raw,
      id: uniqueId(raw.id, `o${i + 1}`),
      type,
      name: String(raw.name || def.name),
      x: num(raw.x, 0),
      y: num(raw.y, 0),
      w: Math.max(1, num(raw.w, 80)),
      d: Math.max(1, num(raw.d, 8)),
      rot: num(raw.rot, 0),
      height,
      elevation,
      openPercent: clamp(num(raw.openPercent, 0), 0, 100),
      swingDirection: raw.swingDirection === 'out' ? 'out' : 'in',
      hingeSide: raw.hingeSide === 'B' ? 'B' : 'A',
      color: String(raw.color || def.color),
      comment: String(raw.comment || ''),
      ...(hasWorkstation({ type }) ? { screens: screenCount({ ...raw, type }), keyboard: raw.keyboard === true, lamp: raw.lamp === true } : {}),
      ...(isDesk({ type }) ? { frame: raw.frame === 'white' ? 'white' : 'dark' } : {}),
      ...(type === 'ironing' ? { steam: raw.steam === true } : {}),
      ...(type === 'shelf' ? { levels: num(raw.levels, 0) >= 1 ? clamp(Math.round(num(raw.levels, 1)), 1, SHELF_MAX) : null, sides: shelfSides(raw), noSides: undefined } : {}),
    };
  });

  const lights = (Array.isArray(data.lights) ? data.lights : []).map((l, i) => {
    if (!l || typeof l !== 'object') throw new Error(`Source lumineuse ${i + 1} invalide.`);
    const type = String(l.type || 'lamp');
    if (!LIGHT_TYPES[type]) throw new Error(`Type de lumière inconnu : ${type}`);
    const n = (k, d) => num(l[k], d);
    return {
      ...l,
      id: uniqueId(l.id, `l${i + 1}`),
      type,
      name: String(l.name || LIGHT_TYPES[type].name),
      color: String(l.color || LIGHT_DEFAULT_COLOR),
      intensity: clamp(n('intensity', type === 'ambient' ? 0.5 : 3), 0, 10),
      x: n('x', 0),
      planY: n('planY', 0),
      height: Math.max(0, n('height', 200)),
      distance: Math.max(1, n('distance', 700)),
      angle: clamp(n('angle', 50), 10, 120),
      enabled: l.enabled !== false,
    };
  });

  const state = normalize({
    room, columns, items, lights, wallHeight, wallColor,
    floor: data.floor, floorTone: data.floorTone, floorAngle: data.floorAngle, floorSize: data.floorSize,
    roomLocked: data.roomLocked === true,
  });
  // Avant le schéma 7, le contour passait au milieu des murs. Ses mesures sont conservées et
  // deviennent les cotes intérieures ; les ouvertures sont recentrées dans l'épaisseur du mur.
  if (version < 7) {
    for (const it of state.items) {
      const m = isOpening(it) ? wallMatch(it, state.room) : null;
      if (m) placeOnWall(it, state.room, m.i, m.s);
    }
  }
  let render = null;
  if (data.render && typeof data.render === 'object') {
    render = defaultRender();
    const r = data.render;
    if (r.mode === 'realistic' || r.mode === 'standard') render.mode = r.mode;
    if (r.ambiance in AMBIANCES || r.ambiance === 'custom') render.ambiance = r.ambiance;
    render.hour = clamp(num(r.hour, render.hour), 6, 21);
    render.daylight = clamp(num(r.daylight, render.daylight), 0, 1);
    render.exposure = clamp(num(r.exposure, render.exposure), 0.4, 2);
    render.ao = r.ao !== false;
    render.softShadows = r.softShadows !== false;
  }
  return { state, render };
}

export const newKey = (prefix) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

// Valide un ensemble de projets : { current, projects: [{ id, name, current, plans: [{ id, name, plan }] }] }.
// strict : refuse un plan illisible (import) ; sinon il est conservé tel quel et signalé à l'ouverture.
export function validateProjects(data, { strict = false } = {}) {
  if (!data || !Array.isArray(data.projects) || !data.projects.length) throw new Error('Le fichier ne contient aucun projet.');
  if (num(data.schemaVersion, 1) > PROJECTS_VERSION) throw new Error('Ces projets viennent d’une version plus récente de Roomplanner.');
  const used = new Set();
  const key = (raw, prefix) => {
    const id = raw && !used.has(String(raw)) ? String(raw) : newKey(prefix);
    used.add(id);
    return id;
  };
  const projects = data.projects.map((p, i) => {
    const plans = (Array.isArray(p?.plans) ? p.plans : []).map((t, k) => {
      if (strict) validateProject(t?.plan);
      return { id: key(t?.id, 't'), name: String(t?.name || `Pièce ${k + 1}`), plan: t?.plan ?? null };
    });
    if (!plans.length) plans.push({ id: key(null, 't'), name: 'Pièce 1', plan: projectForExport(newState()) });
    return {
      id: key(p?.id, 'p'),
      name: String(p?.name || `Projet ${i + 1}`),
      current: plans.some((t) => t.id === p?.current) ? p.current : plans[0].id,
      plans,
    };
  });
  return {
    format: PROJECTS_FORMAT,
    schemaVersion: PROJECTS_VERSION,
    current: projects.some((p) => p.id === data.current) ? data.current : projects[0].id,
    projects,
  };
}
