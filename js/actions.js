// Opérations sur le plan (ajout, suppression, duplication…), partagées par le plan 2D,
// la vue 3D, le panneau, les menus et le clavier.
import { store } from './store.js';
import {
  OBJECT_PRESETS, catalogDef, LIGHT_TYPES, interiorCenter, pointInPolygon, isOpening, inwardNormals, carryOpenings, dist,
  snapOpeningToWall, round5, bounds, LIGHT_DEFAULT_COLOR,
} from './model.js';
import { captureSelection } from './selection.js';
import { toast, say } from './dialogs.js';

// Refuse de modifier un élément verrouillé (id : 'room', objet, colonne ou lumière).
export function blocked(id) {
  if (!store.isLocked(id)) return false;
  toast(id === 'room' ? 'Les murs sont verrouillés.' : 'Cet élément est verrouillé.');
  return true;
}

export function createObjectAt(center, type, { snapToWall = false } = {}) {
  const def = catalogDef(type);
  const { state } = store;
  store.checkpoint();
  const cx = round5(center.x);
  const cy = round5(center.y);
  const item = {
    id: store.newId('o'),
    type: OBJECT_PRESETS[type]?.base ?? type,
    name: def.name,
    w: def.w,
    d: def.d,
    x: cx - def.w / 2,
    y: cy - def.d / 2,
    rot: 0,
    height: def.h,
    elevation: def.elev,
    color: def.color,
    comment: '',
    openPercent: 0,
    swingDirection: 'in',
    hingeSide: 'A',
    ...def.extra,
  };
  if (type === 'column') item.shape = 'rect';
  if (snapToWall) snapOpeningToWall(item, state.room);
  state.items.push(item);
  store.changed();
  store.select({ id: item.id });
  say(`Ajouté au plan : ${def.name}.`);
  return item;
}

// Pose l'objet au centre de la pièce (bouton « Ajouter ») ; une porte ou une fenêtre va sur un mur.
export function addObjectAtCenter(type) {
  const { room } = store.state;
  if (room.length >= 3 && isOpening({ type })) {
    const i = store.ui.wall % room.length;
    const b = room[(i + 1) % room.length];
    return createObjectAt({ x: (room[i].x + b.x) / 2, y: (room[i].y + b.y) / 2 }, type, { snapToWall: true });
  }
  const center = interiorCenter(store.state.room) || planCenterFallback();
  return createObjectAt(center, type);
}

function planCenterFallback() {
  const pts = [...store.state.items.map((i) => ({ x: i.x, y: i.y }))];
  if (!pts.length) return { x: 400, y: 300 };
  const b = bounds(pts);
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
}

export function duplicateSelected() {
  const { state } = store;
  const ids = new Set(store.sel.ids);
  const offset = 20;
  const items = state.items.filter((x) => ids.has(x.id));
  const columns = state.columns.filter((x) => ids.has(x.id));
  const lights = state.lights.filter((x) => ids.has(x.id));
  if (!items.length && !columns.length && !lights.length) return;
  store.checkpoint();
  const copy = (x, prefix, patch) => {
    const c = { ...x, id: store.newId(prefix), name: `${x.name} (copie)`, ...patch };
    delete c.wallIndex;
    delete c.locked;
    return c;
  };
  const added = [
    items.map((x) => copy(x, 'o', { x: x.x + offset, y: x.y + offset })),
    columns.map((x) => copy(x, 'col', { points: x.points.map((p) => ({ x: p.x + offset, y: p.y + offset })) })),
    lights.map((x) => copy(x, 'l', { x: x.x + offset, planY: x.planY + offset })),
  ];
  added[0].forEach((it) => snapOpeningToWall(it, state.room));
  state.items.push(...added[0]);
  state.columns.push(...added[1]);
  state.lights.push(...added[2]);
  store.changed();
  store.setGroup(added.flat().map((x) => x.id));
}

export function deleteSelected() {
  const { state, ui } = store;
  if (ui.selected === 'room') { if (ui.vertex !== null) removeVertex(); return; }
  const { ids, vertices } = store.sel;
  if (!ids.length) { if (vertices.length) removeVertices(vertices); return; }
  if (!ui.group && blocked(ids[0])) return;
  const doomed = new Set(ids.filter((id) => !store.isLocked(id)));
  if (!doomed.size) { toast('Ces éléments sont verrouillés.'); return; }
  store.checkpoint();
  for (const key of ['items', 'columns', 'lights']) state[key] = state[key].filter((x) => !doomed.has(x.id));
  store.changed();
  store.pruneSelection();
  say(doomed.size > 1 ? `${doomed.size} éléments supprimés.` : 'Élément supprimé.');
}

// ── Déplacement et rotation de la sélection ──
// Déplace la sélection de dx, dy cm exactement, sans aimant.
export function moveSelected(dx, dy) {
  const cap = captureSelection();
  if (!cap.count) { if (store.sel.ids.length || store.sel.vertices.length) toast('La sélection est verrouillée.'); return false; }
  store.checkpoint();
  cap.move(dx, dy);
  store.changed();
  return true;
}

// Déplace le mur sélectionné vers l'extérieur (ou l'intérieur si d est négatif).
export function moveWallOut(d) {
  const { state, ui } = store;
  const n = inwardNormals(state.room)[ui.wall % state.room.length];
  return moveSelected(-n.x * d, -n.y * d);
}

export function rotateSelected(deg) {
  const cap = captureSelection();
  if (!cap.count) { toast('La sélection est verrouillée.'); return false; }
  store.checkpoint();
  cap.rotate(deg, cap.pivot);
  store.changed();
  return true;
}

export function selectAll() {
  const { state } = store;
  const free = [...state.items, ...state.columns, ...state.lights].filter((x) => !x.locked).map((x) => x.id);
  store.setGroup(free, state.roomLocked ? [] : state.room.map((p, i) => i));
}

export function makeRectangle(w, h) {
  if (blocked('room')) return;
  const width = Math.max(50, Number(w) || 500);
  const length = Math.max(50, Number(h) || 400);
  store.checkpoint();
  store.state.room = [
    { x: 300, y: 250 }, { x: 300 + width, y: 250 },
    { x: 300 + width, y: 250 + length }, { x: 300, y: 250 + length },
  ];
  store.changed();
  store.select({ id: 'room', wall: 0 });
  store.setTool('select');
}

export function addVertex() {
  const { state, ui } = store;
  if (blocked('room')) return;
  if (state.room.length < 3) { toast('Crée d’abord le contour de la pièce.'); return; }
  store.checkpoint();
  const i = ui.wall % state.room.length;
  const a = state.room[i];
  const b = state.room[(i + 1) % state.room.length];
  state.room.splice(i + 1, 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  // Une ouverture de ce mur peut se trouver sur l'une ou l'autre moitié : on la rattache par proximité.
  state.items.forEach((it) => { if (it.wallIndex === i) delete it.wallIndex; else if (it.wallIndex > i) it.wallIndex += 1; });
  store.changed();
  store.select({ id: 'room', vertex: i + 1, wall: i });
  say('Point ajouté au milieu du mur. Glisse-le pour le placer.');
}

export function removeVertex() {
  const { state, ui } = store;
  if (ui.selected !== 'room' || ui.vertex === null || state.room.length <= 3) {
    toast('Sélectionne un sommet (la pièce garde au moins 3 points).');
    return;
  }
  removeVertices([ui.vertex]);
}

function removeVertices(list) {
  const { state } = store;
  if (blocked('room')) return;
  if (state.room.length - list.length < 3) { toast('La pièce garde au moins 3 points.'); return; }
  store.checkpoint();
  state.room = state.room.filter((p, i) => !list.includes(i));
  state.items.forEach((it) => { delete it.wallIndex; });
  store.changed();
  store.select({ id: 'room', wall: 0 });
}

// Longueur intérieure d'un mur : son premier angle reste fixe. Quand c'est possible, le mur
// suivant est déplacé en entier, pour que les angles de la pièce ne changent pas.
export function setWallLength(index, desired) {
  if (blocked('room')) return;
  const { state } = store;
  const { room } = state;
  if (!(desired > 0)) { toast('Saisis une longueur positive en centimètres.'); return; }
  const at = (k) => (index + k) % room.length;
  const [a, b, c, d] = [0, 1, 2, 3].map((k) => room[at(k)]);
  const old = dist(a, b) || 1;
  const u = { x: (b.x - a.x) / old, y: (b.y - a.y) / old };
  const delta = desired - old;
  const moved = [at(1)];
  if (room.length > 3) {
    const v = { x: d.x - c.x, y: d.y - c.y };
    const len = Math.hypot(v.x, v.y) || 1;
    const parallel = Math.abs(u.x * v.y - u.y * v.x) / len < 0.01;
    // Le mur d'en face change d'autant : on renonce s'il devait disparaître.
    if (parallel && len - delta * Math.sign(u.x * v.x + u.y * v.y) > 1) moved.push(at(2));
  }
  store.checkpoint();
  const carry = carryOpenings(state, new Set(moved));
  for (const i of moved) room[i] = { x: room[i].x + u.x * delta, y: room[i].y + u.y * delta };
  carry.apply();
  store.changed();
  store.select({ id: 'room', wall: index });
  say(`Longueur intérieure du mur : ${String(Math.round(desired * 10) / 10).replace('.', ',')} cm.`);
}

// Un contour fermé à l'intérieur de la pièce devient une colonne, sinon il remplace la pièce.
export function closeContour(points) {
  const { state } = store;
  const inside = state.room.length >= 3 && points.every((p) => pointInPolygon(p, state.room));
  if (!inside && state.room.length >= 3 && blocked('room')) { store.setTool('select'); return; }
  store.checkpoint();
  if (inside) {
    const id = store.newId('col');
    state.columns.push({
      id, name: `Colonne ${state.columns.length + 1}`, points, height: state.wallHeight, elevation: 0,
      color: state.wallColor, colorLinked: true, comment: '',
    });
    store.changed();
    store.select({ id });
    say('Contour intérieur reconnu comme colonne / pilier.');
  } else {
    const replaced = state.room.length >= 3;
    state.room = points;
    state.items.forEach((it) => { delete it.wallIndex; });
    store.changed();
    store.select({ id: 'room', wall: 0 });
    say(replaced ? 'Contour de la pièce remplacé (Ctrl+Z pour annuler).' : 'Contour de la pièce fermé.');
  }
  store.setTool('select');
}

export function addLight(type) {
  const { state } = store;
  const room = state.room;
  const c = interiorCenter(room) || planCenterFallback();
  const wh = state.wallHeight;
  const defaults = {
    spot: { intensity: 3, distance: Math.max(300, wh * 2.4), angle: 50, height: Math.max(wh - 10, 100) },
    ambient: { intensity: 0.5, distance: 1000, angle: 50, height: wh },
    lamp: { intensity: 3.5, distance: 700, angle: 50, height: Math.max(wh - 30, 100) },
  }[type];
  store.checkpoint();
  const light = {
    id: store.newId('l'), type, name: LIGHT_TYPES[type].name, color: LIGHT_DEFAULT_COLOR, enabled: true,
    x: round5(c.x), planY: round5(c.y), ...defaults,
  };
  state.lights.push(light);
  store.changed();
  store.select({ light: light.id });
  say(`Ajouté au plan : ${LIGHT_TYPES[type].name}.`);
}
