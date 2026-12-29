// Plan 2D en SVG : dessin, sélection, déplacement, murs, mesure, zoom et déplacement de la vue.
import { store } from './store.js';
import {
  OBJECT_TYPES, WALL_THICKNESS, isOpening, bounds, clamp, round5, dist, wallRings, inwardNormals,
  signedArea, interiorCenter, nearestWall, doorSwing, itemBox, shelfSides, shelfPost, hasWorkstation, workstation, TOLOMEO, steamStation, floorOf,
} from './model.js';
import { floorKey, floorPattern } from './textures3d.js';
import { createObjectAt, closeContour, setWallLength, blocked } from './actions.js';
import { captureSelection, selectionBox } from './selection.js';
import { numberDialog, say } from './dialogs.js';

const NS = 'http://www.w3.org/2000/svg';
const SNAP_PX = 10; // portée de l'aimant, en pixels écran
const CLOSE_PX = 14; // distance pour fermer un contour
const DRAG_PX = 3; // seuil avant qu'un clic devienne un glissé
const TOUCH = matchMedia('(pointer: coarse)');

const el = (tag, attrs = {}, parent = null) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
};
const fmt = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
const pts = (list) => list.map((p) => `${p.x},${p.y}`).join(' ');

export function createPlan2d(svg) {
  const view = { cx: 400, cy: 300, w: 900 };
  let grid = true;
  let draft = []; // points du contour en cours de dessin
  let cursor = null; // dernier point survolé (aperçu des outils)
  let measure = null; // { a, b, pending }
  let guides = []; // lignes d'aimantation affichées pendant un glissé
  let drag = null;
  let spaceDown = false;
  const touches = new Map(); // pointeurs tactiles actifs (pincement)
  let pinch = null;
  let lastWidth = 0; // largeur pour laquelle la vue est réglée

  // ── Vue ────────────────────────────────────────────────────────────────
  const size = () => ({ cw: svg.clientWidth || 1, ch: svg.clientHeight || 1 });
  const cmPerPx = () => view.w / size().cw;

  function applyViewBox() {
    const { cw, ch } = size();
    const h = (view.w * ch) / cw;
    svg.setAttribute('viewBox', `${view.cx - view.w / 2} ${view.cy - h / 2} ${view.w} ${h}`);
  }

  function toPlan(e) {
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const q = pt.matrixTransform(svg.getScreenCTM().inverse());
    return { x: q.x, y: q.y };
  }

  function fit({ reserve = true } = {}) {
    const { state } = store;
    const all = [
      ...state.room,
      ...state.columns.flatMap((c) => c.points),
      ...state.items.flatMap((it) => { const bb = itemBox(it); return [{ x: bb.x0, y: bb.y0 }, { x: bb.x1, y: bb.y1 }]; }),
      ...state.lights.map((l) => ({ x: l.x, y: l.planY })),
    ];
    const { cw, ch } = size();
    lastWidth = cw; // le cadrage tient déjà compte de cette largeur
    if (!all.length) { view.cx = 400; view.cy = 300; view.w = Math.max(900, (700 * cw) / ch); render(); return; }
    const b = bounds(all);
    const pad = 80;
    const bw = b.maxX - b.minX + pad * 2;
    const bh = b.maxY - b.minY + pad * 2;
    // Place réservée au panneau de droite, pour qu'il ne recouvre pas la pièce en s'ouvrant.
    const inspector = document.getElementById('inspector');
    const free = reserve && inspector.hidden && window.innerWidth > 900 ? cw - 320 : cw;
    const w = Math.max(300, bw, (bh * free) / ch);
    view.w = (w * cw) / free;
    view.cx = (b.minX + b.maxX) / 2 + (view.w - w) / 2;
    view.cy = (b.minY + b.maxY) / 2;
    render();
  }

  // ── Aimant ─────────────────────────────────────────────────────────────
  const NONE = { ids: new Set(), vertices: [] };

  // Lignes d'alignement : murs, colonnes et objets, sauf ce qui est en train de bouger.
  function anchors(moving = NONE) {
    const { state } = store;
    const xs = [];
    const ys = [];
    state.room.forEach((p, i) => { if (!moving.vertices.includes(i)) { xs.push(p.x); ys.push(p.y); } });
    for (const c of state.columns) if (!moving.ids.has(c.id)) for (const p of c.points) { xs.push(p.x); ys.push(p.y); }
    for (const it of state.items) {
      if (moving.ids.has(it.id)) continue;
      const bb = itemBox(it);
      xs.push(bb.x0, bb.cx, bb.x1);
      ys.push(bb.y0, bb.cy, bb.y1);
    }
    return { xs, ys };
  }

  // Point libre (murs, mesure) : aimanté aux sommets et à la grille de 5 cm.
  function snapPoint(p, { noSnap = false, moving = NONE } = {}) {
    guides = [];
    if (noSnap) return { x: p.x, y: p.y };
    const thr = SNAP_PX * cmPerPx();
    const { state } = store;
    const cands = [
      ...state.room.filter((q, i) => !moving.vertices.includes(i)),
      ...state.columns.filter((c) => !moving.ids.has(c.id)).flatMap((c) => c.points),
    ];
    for (const it of state.items) {
      if (moving.ids.has(it.id)) continue;
      const bb = itemBox(it);
      cands.push({ x: bb.x0, y: bb.y0 }, { x: bb.x1, y: bb.y0 }, { x: bb.x0, y: bb.y1 }, { x: bb.x1, y: bb.y1 }, { x: bb.cx, y: bb.cy });
    }
    let best = null;
    for (const c of cands) {
      const d = dist(c, p);
      if (d < thr && (!best || d < best.d)) best = { d, x: c.x, y: c.y };
    }
    return best ? { x: best.x, y: best.y } : { x: round5(p.x), y: round5(p.y) };
  }

  // Sélection en cours de déplacement : ses bords et son centre s'aimantent aux lignes des autres
  // éléments, sinon à la grille de 5 cm. axis : 'x' ou 'y' pour ne bouger que dans un sens.
  function snapMove(cap, dx, dy, { noSnap, axis }) {
    guides = [];
    if (noSnap) return { dx: axis === 'y' ? 0 : dx, dy: axis === 'x' ? 0 : dy };
    const thr = SNAP_PX * cmPerPx();
    const { xs, ys } = anchors(cap);
    const { minX, maxX, minY, maxY } = cap.box;
    const best = (edges, lines) => {
      let res = null;
      for (const a of edges) for (const l of lines) {
        const d = l - a;
        if (Math.abs(d) < thr && (!res || Math.abs(d) < Math.abs(res.d))) res = { d, line: l };
      }
      return res;
    };
    let mx = 0;
    let my = 0;
    if (axis !== 'y') {
      const sx = best([minX + dx, (minX + maxX) / 2 + dx, maxX + dx], xs);
      if (sx) { mx = dx + sx.d; guides.push({ x: sx.line }); } else mx = round5(cap.origin.x + dx) - cap.origin.x;
    }
    if (axis !== 'x') {
      const sy = best([minY + dy, (minY + maxY) / 2 + dy, maxY + dy], ys);
      if (sy) { my = dy + sy.d; guides.push({ y: sy.line }); } else my = round5(cap.origin.y + dy) - cap.origin.y;
    }
    return { dx: mx, dy: my };
  }

  const constrain = (p, base, shift) => {
    if (!shift || !base) return p;
    return Math.abs(p.x - base.x) >= Math.abs(p.y - base.y) ? { x: p.x, y: base.y } : { x: base.x, y: p.y };
  };

  // ── Rendu ──────────────────────────────────────────────────────────────
  function render() {
    const { state, ui } = store;
    applyViewBox();
    [...svg.childNodes].forEach((n) => { if (n !== floorDefs) n.remove(); });
    svg.setAttribute('class', `drawing tool-${ui.tool}${drag?.kind === 'pan' && drag.moved ? ' panning' : ''}`);
    const px = cmPerPx(); // taille d'un pixel écran, en cm
    const fs = 11 * px; // corps du texte : 11 px à l'écran
    const hasRoom = state.room.length >= 3;
    const empty = !hasRoom && !state.items.length && !state.columns.length && !state.lights.length && !draft.length;
    document.getElementById('empty').hidden = !empty || ui.tool === 'wall';

    // Grille
    const defs = el('defs', {}, svg);
    const pat = el('pattern', { id: 'grid-pattern', width: 25, height: 25, patternUnits: 'userSpaceOnUse' }, defs);
    el('path', { d: 'M 25 0 L 0 0 0 25', class: 'grid-line' }, pat);
    if (grid) el('rect', { x: -20000, y: -20000, width: 40000, height: 40000, class: 'grid-bg' }, svg);

    const gRoom = el('g', {}, svg);
    const gCols = el('g', {}, svg);
    const gItems = el('g', {}, svg);
    const gLights = el('g', {}, svg);
    const gOver = el('g', {}, svg);

    if (hasRoom) drawRoom(gRoom, fs, px);
    state.columns.forEach((c) => drawColumn(gCols, c, px));
    state.items.forEach((it) => drawItem(gItems, it, fs, px));
    state.lights.forEach((l) => drawLight(gLights, l, fs, px));
    drawOverlays(gOver, fs, px);
  }

  // Le motif du sol reste en place d'un dessin à l'autre : recréer son image la ferait clignoter.
  let floorDefs = null;
  let floorShown = '';
  function syncFloor() {
    const floor = floorOf(store.state);
    if (floorShown === floorKey(floor)) return;
    floorShown = floorKey(floor);
    const { url, size: side, turn } = floorPattern(floor, 0.6);
    floorDefs?.remove();
    floorDefs = el('defs');
    const pat = el('pattern', { id: 'floor-pattern', width: side, height: side, patternUnits: 'userSpaceOnUse', patternTransform: `rotate(${turn})` }, floorDefs);
    el('image', { href: url, width: side, height: side, preserveAspectRatio: 'none' }, pat);
    svg.prepend(floorDefs);
  }

  function drawRoom(g, fs, px) {
    const { state, ui } = store;
    const { room } = state;
    const rings = wallRings(room, WALL_THICKNESS);
    const selected = ui.selected === 'room';
    el('polygon', { points: pts(rings.inner), class: 'room-fill' }, g);
    syncFloor();
    el('polygon', { points: pts(rings.inner), fill: 'url(#floor-pattern)', 'pointer-events': 'none' }, g);

    const ring = (list) => `M ${list.map((p) => `${p.x} ${p.y}`).join(' L ')} Z`;
    const band = el('path', { d: `${ring(rings.outer)} ${ring(rings.inner)}`, class: `wall-band${selected ? ' selected' : ''}`, fill: state.wallColor, 'data-kind': 'wall' }, g);
    band.style.fill = state.wallColor;

    const picked = new Set(ui.group?.vertices ?? []);
    room.forEach((a, i) => {
      const j = (i + 1) % room.length;
      if (!(selected && ui.wall % room.length === i) && !(picked.has(i) && picked.has(j))) return;
      const o = rings.outer;
      el('line', { x1: (a.x + o[i].x) / 2, y1: (a.y + o[i].y) / 2, x2: (room[j].x + o[j].x) / 2, y2: (room[j].y + o[j].y) / 2, class: 'wall-sel' }, g);
    });

    // Cotes utiles (d'angle à angle, à l'intérieur), écrites du côté extérieur pour rester lisibles
    const normals = inwardNormals(room);
    room.forEach((a, i) => {
      const b = room[(i + 1) % room.length];
      const len = dist(a, b);
      if (len / px < 46) return;
      const n = normals[i];
      const off = WALL_THICKNESS + 13 * px;
      const mid = { x: (a.x + b.x) / 2 - n.x * off, y: (a.y + b.y) / 2 - n.y * off };
      const t = el('text', { x: mid.x, y: mid.y, 'font-size': fs, class: `dim-txt${selected && ui.wall === i ? ' dim-sel' : ''}` }, g);
      t.textContent = fmt(len);
    });

    // Surface au centre
    const area = Math.abs(signedArea(room)) / 10000;
    const c = interiorCenter(room);
    if (c && area > 0) {
      const t = el('text', { x: c.x, y: c.y, 'font-size': fs * 1.1, class: 'lbl', opacity: 0.8 }, g);
      t.textContent = `${fmt(area)} m²`;
    }

    // Sommets (absents quand les murs sont verrouillés)
    if (state.roomLocked) {
      const c0 = room[0];
      lockBadge(g, c0.x + 14 * px, c0.y - 14 * px, px);
      return;
    }
    room.forEach((p, i) => {
      const sel = (selected && ui.vertex === i) || picked.has(i);
      const r = (selected || sel ? 6 : 4) * px;
      el('circle', { cx: p.x, cy: p.y, r, class: `vertex${sel ? ' selected' : ''}`, 'data-kind': 'vertex', 'data-index': i, opacity: selected || sel ? 1 : 0.7 }, g);
      touchTarget(g, p.x, p.y, px, { 'data-kind': 'vertex', 'data-index': i });
    });
  }

  // Au doigt, les points ont une zone de prise invisible plus large que leur dessin.
  function touchTarget(g, x, y, px, data) {
    if (TOUCH.matches) el('circle', { cx: x, cy: y, r: 16 * px, class: 'touch-target', ...data }, g);
  }

  const isSelected = (id) => store.ui.selected === id || store.ui.light === id || !!store.ui.group?.ids.includes(id);

  function drawColumn(g, col, px) {
    const { ui } = store;
    const selected = isSelected(col.id);
    const poly = el('polygon', { points: pts(col.points), class: `column-shape${selected ? ' selected' : ''}`, 'data-kind': 'column', 'data-id': col.id }, g);
    poly.style.fill = col.color;
    poly.style.fillOpacity = 0.85;
    if (col.locked) lockBadge(g, col.points[0].x, col.points[0].y, px);
    if (ui.selected === col.id && !col.locked) {
      col.points.forEach((p, i) => {
        el('circle', { cx: p.x, cy: p.y, r: 6 * px, class: `vertex${ui.vertex === i ? ' selected' : ''}`, 'data-kind': 'cvertex', 'data-id': col.id, 'data-index': i }, g);
      });
    }
  }

  function drawItem(g, it, fs, px) {
    const selected = isSelected(it.id);
    const grp = el('g', {
      class: `item t-${it.type}${selected ? ' selected' : ''}${it.locked ? ' locked' : ''}`,
      transform: `translate(${it.x} ${it.y}) rotate(${it.rot || 0} ${it.w / 2} ${it.d / 2})`,
      'data-kind': 'item', 'data-id': it.id,
    }, g);
    const body = (x, y, w, h, fill, rx = 0, cls = 'item-body') => {
      const r = el('rect', { x, y, width: Math.max(0.5, w), height: Math.max(0.5, h), rx, class: cls }, grp);
      r.style.fill = fill;
      return r;
    };
    const color = it.color || OBJECT_TYPES[it.type]?.color;
    const darker = `color-mix(in srgb, ${color}, black 35%)`;
    const legs = (leg, ix, iy) => {
      [[ix - leg / 2, iy - leg / 2], [it.w - ix - leg / 2, iy - leg / 2], [ix - leg / 2, it.d - iy - leg / 2], [it.w - ix - leg / 2, it.d - iy - leg / 2]]
        .forEach(([x, y]) => body(x, y, leg, leg, darker, 0, 'item-detail'));
    };
    switch (it.type) {
      case 'table': {
        const leg = clamp(Math.min(it.w, it.d) * 0.09, 4, 8);
        legs(leg, Math.max(leg + 2, it.w * 0.1), Math.max(leg + 2, it.d * 0.1));
        body(3, 3, it.w - 6, it.d - 6, color, 2);
        break;
      }
      case 'chair': {
        const leg = clamp(Math.min(it.w, it.d) * 0.12, 3, 6);
        legs(leg, Math.max(leg + 2, it.w * 0.18), Math.max(leg + 2, it.d * 0.18));
        body(5, 5, it.w - 10, it.d - 10, color, 2);
        body(5, 2, it.w - 10, Math.max(3, leg), darker, 1);
        break;
      }
      case 'shelf': {
        const sides = shelfSides(it);
        if (sides === 'frame') {
          const post = shelfPost(it);
          body(post.w, 0, it.w - 2 * post.w, it.d, color);
          for (const x of [0, it.w - post.w]) {
            body(x + post.w * 0.2, 0, post.w * 0.6, it.d, color, 0, 'item-detail');
            for (const y of [0, it.d - post.d]) body(x, y, post.w, post.d, darker);
          }
          break;
        }
        body(0, 0, it.w, it.d, color, 1);
        if (sides === 'none') el('line', { x1: 0, y1: 2, x2: it.w, y2: 2, class: 'item-detail' }, grp);
        else body(2, 2, it.w - 4, it.d - 4, 'none', 0, 'item-detail');
        break;
      }
      case 'column':
        if ((it.shape || 'round') === 'round') {
          const e = el('ellipse', { cx: it.w / 2, cy: it.d / 2, rx: it.w / 2, ry: it.d / 2, class: 'item-body' }, grp);
          e.style.fill = color;
        } else body(0, 0, it.w, it.d, color, 1);
        break;
      case 'door': drawDoor(grp, it, color); break;
      case 'patio':
      case 'window': {
        body(0, 0, it.w, it.d, color, 0);
        const mid = it.d / 2;
        el('line', { x1: 0, y1: mid, x2: it.w, y2: mid, class: 'item-detail' }, grp);
        break;
      }
      case 'appliance':
        body(0, 0, it.w, it.d, color, 3);
        body(it.w * 0.15, it.d * 0.15, it.w * 0.7, it.d * 0.7, 'none', 2, 'item-detail');
        break;
      case 'ironing':
        body(0, 0, it.w, it.d, color, it.d / 2);
        body(it.w * 0.08, it.d * 0.2, it.w * 0.84, it.d * 0.6, 'none', it.d * 0.3, 'item-detail');
        if (it.steam) {
          const st = steamStation(it);
          const x = it.w / 2 + st.x;
          const y = it.d / 2;
          body(x - st.w / 2, y - st.d / 2, st.w, st.d, '#f2eee5', 5, 'item-detail');
          const l = st.w * 0.36;
          const iron = el('path', { d: `M ${x - l} ${y} Q ${x - l * 0.3} ${y - st.d * 0.28} ${x + l} ${y - st.d * 0.25} L ${x + l} ${y + st.d * 0.25} Q ${x - l * 0.3} ${y + st.d * 0.28} ${x - l} ${y} Z`, class: 'item-detail' }, grp);
          iron.style.fill = '#30465c';
        }
        break;
      case 'dresser':
        body(0, 0, it.w, it.d, color, 1);
        for (let i = 1; i < 3; i += 1) el('line', { x1: (it.w * i) / 3, y1: 0, x2: (it.w * i) / 3, y2: it.d, class: 'item-detail' }, grp);
        break;
      case 'radiator': {
        body(0, 0, it.w, it.d, color, 2);
        const fins = Math.max(3, Math.floor(it.w / 8));
        for (let i = 1; i < fins; i += 1) el('line', { x1: (it.w * i) / fins, y1: 1, x2: (it.w * i) / fins, y2: it.d - 1, class: 'item-detail' }, grp);
        break;
      }
      case 'desklamp': {
        const base = el('circle', { cx: it.w / 2, cy: it.d / 2, r: Math.min(it.w, it.d) / 2, class: 'item-body' }, grp);
        base.style.fill = color;
        const head = el('circle', { cx: it.w / 2, cy: it.d / 2, r: Math.min(it.w, it.d) / 5, class: 'item-detail' }, grp);
        head.style.fill = '#fff8e0';
        break;
      }
      default:
        body(0, 0, it.w, it.d, color, it.type === 'note' ? 5 : 1);
    }

    if (hasWorkstation(it)) {
      const { screens, keyboard, mouse, lamp } = workstation(it);
      const at = (o, d, rx, fill) => {
        const n = el('rect', { x: -o.w / 2, y: -d / 2, width: o.w, height: d, rx, class: 'item-detail', transform: `translate(${it.w / 2 + o.x} ${it.d / 2 + o.y}) rotate(${-(o.turn || 0)})` }, grp);
        n.style.fill = fill;
      };
      screens.forEach((o) => at(o, 4, 1, '#30343b'));
      if (keyboard) at(keyboard, keyboard.d, 1.5, '#f2eee5');
      if (mouse) at(mouse, mouse.d, mouse.w / 2, '#f2eee5');
      if (lamp) {
        const [, elbow, head] = lamp.joints;
        const disc = (o, r) => { el('circle', { cx: it.w / 2 + o.x, cy: it.d / 2 + o.y, r, class: 'item-detail' }, grp).style.fill = TOLOMEO.color; };
        disc(lamp, TOLOMEO.baseR);
        el('line', { x1: it.w / 2 + elbow.x, y1: it.d / 2 + elbow.y, x2: it.w / 2 + head.x, y2: it.d / 2 + head.y, class: 'item-detail' }, grp);
        disc(head, TOLOMEO.headR);
      }
    }

    if (it.locked) {
      const badge = el('g', { transform: `translate(${it.w} 0)` }, grp);
      lockBadge(badge, 0, 0, px, -(it.rot || 0));
    }

    // Nom, toujours horizontal
    const small = Math.min(it.w, it.d) < 24 || isOpening(it) || it.type === 'radiator';
    const maxChars = Math.floor(Math.max(it.w, it.d) / (fs * 0.62));
    if (!small && maxChars >= 3) {
      const label = it.name.length > maxChars ? `${it.name.slice(0, Math.max(1, maxChars - 1))}…` : it.name;
      const t = el('text', { x: it.w / 2, y: it.d / 2, 'font-size': fs, class: 'lbl', transform: `rotate(${-(it.rot || 0)} ${it.w / 2} ${it.d / 2})` }, grp);
      t.textContent = label;
    }
  }

  // Petit cadenas au trait (Tabler « lock »), à l'échelle de l'écran
  function lockBadge(g, x, y, px, back = 0) {
    const k = (14 * px) / 24;
    const badge = el('g', { transform: `translate(${x} ${y}) rotate(${back}) scale(${k}) translate(-12 -12)`, class: 'lock-badge' }, g);
    el('path', { d: 'M5 13a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z', class: 'lock-fill' }, badge);
    el('path', { d: 'M8 11V7a4 4 0 1 1 8 0v4', class: 'lock-line' }, badge);
  }

  function drawDoor(grp, it, color) {
    const { state } = store;
    const frame = el('rect', { x: 0, y: 0, width: it.w, height: it.d, class: 'item-body' }, grp);
    frame.style.fill = color;
    const { angle, hingeB } = doorSwing(it, state.room);
    const hx = hingeB ? it.w : 0;
    const hy = it.d / 2;
    const dir = hingeB ? -1 : 1;
    // Point du battant à l'angle `deg` autour de la charnière (sens horaire à l'écran)
    const at = (deg) => {
      const r = (deg * Math.PI) / 180;
      return { x: hx + dir * it.w * Math.cos(r), y: hy + dir * it.w * Math.sin(r) };
    };
    // Débattement complet (90°) du côté où la porte s'ouvre, même fermée
    const side = angle !== 0 ? Math.sign(angle) : Math.sign(doorSwing({ ...it, openPercent: 100 }, state.room).angle) || 1;
    const from = at(0);
    const to = at(side * 90);
    el('path', { d: `M ${from.x} ${from.y} A ${it.w} ${it.w} 0 0 ${side > 0 ? 1 : 0} ${to.x} ${to.y}`, class: 'door-arc' }, grp);
    const leafEnd = at(angle);
    el('line', { x1: hx, y1: hy, x2: leafEnd.x, y2: leafEnd.y, class: 'door-leaf' }, grp);
  }

  function drawLight(g, l, fs, px) {
    const grp = el('g', { class: `light${isSelected(l.id) ? ' selected' : ''}`, 'data-kind': 'light', 'data-id': l.id, transform: `translate(${l.x} ${l.planY})` }, g);
    const r = 9 * px;
    if (l.type !== 'ambient') {
      for (let i = 0; i < 8; i += 1) {
        const a = (i * Math.PI) / 4;
        el('line', { x1: Math.cos(a) * r * 1.35, y1: Math.sin(a) * r * 1.35, x2: Math.cos(a) * r * 1.9, y2: Math.sin(a) * r * 1.9, class: 'light-ray' }, grp);
      }
    }
    const body = el('circle', { r: l.type === 'ambient' ? r * 0.8 : r, class: `light-body${l.enabled ? '' : ' off'}`, 'stroke-dasharray': l.type === 'ambient' ? '3 2' : 'none' }, grp);
    body.style.fill = l.enabled ? l.color : '';
    const t = el('text', { x: 0, y: r * 3.1, 'font-size': fs * 0.9, class: 'lbl' }, grp);
    t.textContent = l.name;
    if (l.locked) lockBadge(grp, r * 1.4, -r * 1.4, px);
  }

  function dimension(g, x1, y1, x2, y2, label, fs, px, vertical, rotBack, textSide = -1) {
    const wrap = el('g', { class: 'dim-sel' }, g);
    el('line', { x1, y1, x2, y2, class: 'dim-line' }, wrap);
    const tick = 4 * px;
    if (vertical) {
      el('line', { x1: x1 - tick, y1, x2: x1 + tick, y2: y1, class: 'dim-line' }, wrap);
      el('line', { x1: x2 - tick, y1: y2, x2: x2 + tick, y2, class: 'dim-line' }, wrap);
    } else {
      el('line', { x1, y1: y1 - tick, x2: x1, y2: y1 + tick, class: 'dim-line' }, wrap);
      el('line', { x1: x2, y1: y2 - tick, x2, y2: y2 + tick, class: 'dim-line' }, wrap);
    }
    const mx = (x1 + x2) / 2 + (vertical ? 10 * px + label.length * fs * 0.3 : 0);
    const my = (y1 + y2) / 2 + (vertical ? 0 : textSide * 9 * px);
    const t = el('text', { x: mx, y: my, 'font-size': fs, class: 'dim-txt', transform: `rotate(${rotBack} ${mx} ${my})` }, wrap);
    t.textContent = label;
  }

  function drawOverlays(g, fs, px) {
    const { state, ui } = store;
    const it = state.items.find((x) => x.id === ui.selected);
    if (it) {
      const grp = el('g', { transform: `translate(${it.x} ${it.y}) rotate(${it.rot || 0} ${it.w / 2} ${it.d / 2})` }, g);
      const off = 14 * px;
      dimension(grp, 0, it.d + off, it.w, it.d + off, fmt(it.w), fs, px, false, -(it.rot || 0), 1);
      dimension(grp, it.w + off, 0, it.w + off, it.d, fmt(it.d), fs, px, true, -(it.rot || 0));
      if (!isOpening(it) && !it.locked) {
        const hy = -34 * px;
        el('line', { x1: it.w / 2, y1: 0, x2: it.w / 2, y2: hy, class: 'rot-link' }, grp);
        el('circle', { cx: it.w / 2, cy: hy, r: 6 * px, class: 'rot-dot', 'data-kind': 'rot', 'data-id': it.id }, grp);
        touchTarget(grp, it.w / 2, hy, px, { 'data-kind': 'rot', 'data-id': it.id });
      }
    }
    if (ui.group) drawGroup(g, px);
    if (drag?.kind === 'marquee' && drag.moved) {
      const { a, b } = drag;
      el('rect', { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y), class: 'marquee' }, g);
    }
    // Lignes d'aimantation
    const { cw, ch } = size();
    const half = { x: (view.w * 1.2) / 2, y: ((view.w * ch) / cw) * 0.6 };
    guides.forEach((gd) => {
      if (gd.x !== undefined) el('line', { x1: gd.x, y1: view.cy - half.y, x2: gd.x, y2: view.cy + half.y, class: 'rot-link', 'stroke-dasharray': '5 3' }, g);
      else el('line', { x1: view.cx - half.x, y1: gd.y, x2: view.cx + half.x, y2: gd.y, class: 'rot-link', 'stroke-dasharray': '5 3' }, g);
    });
    drawDraft(g, fs, px);
    drawMeasure(g, fs, px);
  }

  // Cadre et poignée de rotation d'une sélection multiple
  function drawGroup(g, px) {
    if (drag?.kind === 'rotgroup' && drag.moved) {
      const { pivot, radius, angle } = drag;
      const h = { x: pivot.x + radius * Math.cos(angle), y: pivot.y + radius * Math.sin(angle) };
      el('line', { x1: pivot.x, y1: pivot.y, x2: h.x, y2: h.y, class: 'rot-link' }, g);
      el('circle', { cx: h.x, cy: h.y, r: 6 * px, class: 'rot-dot' }, g);
      return;
    }
    const b = selectionBox();
    if (!b) return;
    const m = 8 * px;
    el('rect', { x: b.minX - m, y: b.minY - m, width: b.maxX - b.minX + 2 * m, height: b.maxY - b.minY + 2 * m, class: 'group-box' }, g);
    const cx = (b.minX + b.maxX) / 2;
    const cy = b.minY - m - 30 * px;
    el('line', { x1: cx, y1: b.minY - m, x2: cx, y2: cy, class: 'rot-link' }, g);
    el('circle', { cx, cy, r: 6 * px, class: 'rot-dot', 'data-kind': 'rotgroup' }, g);
    touchTarget(g, cx, cy, px, { 'data-kind': 'rotgroup' });
  }

  function drawDraft(g, fs, px) {
    if (!draft.length) return;
    const live = cursor ? [...draft, cursor] : draft;
    el('polyline', { points: pts(live), class: 'draft-line' }, g);
    draft.forEach((p, i) => {
      if (i === 0 && draft.length > 2 && cursor && dist(cursor, p) < CLOSE_PX * px) el('circle', { cx: p.x, cy: p.y, r: CLOSE_PX * px, class: 'draft-close' }, g);
      el('circle', { cx: p.x, cy: p.y, r: 5 * px, class: 'draft-dot' }, g);
    });
    if (cursor) {
      const last = draft[draft.length - 1];
      const len = dist(last, cursor);
      if (len > 1) {
        const t = el('text', { x: (last.x + cursor.x) / 2, y: (last.y + cursor.y) / 2 - 12 * px, 'font-size': fs, class: 'dim-txt' }, g);
        t.textContent = fmt(len);
      }
    }
  }

  function drawMeasure(g, fs, px) {
    if (!measure) return;
    const { a, b } = measure;
    const grp = el('g', { class: 'measure' }, g);
    el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: 'measure-line' }, grp);
    [a, b].forEach((p) => el('circle', { cx: p.x, cy: p.y, r: 4 * px, class: 'measure-dot' }, grp));
    const len = dist(a, b);
    if (len > 0.5) {
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const t = el('text', { x: mx, y: my - 12 * px, 'font-size': fs * 1.15, class: 'dim-txt' }, grp);
      t.textContent = `${fmt(len)} cm`;
      const s = el('text', { x: mx, y: my + 4 * px, 'font-size': fs * 0.9, class: 'dim-txt' }, grp);
      s.textContent = `${fmt(Math.abs(b.x - a.x))} × ${fmt(Math.abs(b.y - a.y))}`;
    }
  }

  // ── Interactions ───────────────────────────────────────────────────────
  // Le rendu remplace les éléments à chaque clic : on cherche sous le pointeur plutôt que e.target.
  const hitOf = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-kind]');

  // Ajoute un élément, un sommet ou un mur (ses deux angles) à la sélection, ou l'en retire.
  function toggle({ ids = [], vertices = [] }) {
    const { sel } = store;
    const flip = (all, some) => (some.length && some.every((x) => all.includes(x)) ? all.filter((x) => !some.includes(x)) : [...new Set([...all, ...some])]);
    store.setGroup(flip(sel.ids, ids), flip(sel.vertices, vertices));
  }
  const includes = ({ ids = [], vertices = [] }) => {
    const { sel } = store;
    return ids.every((x) => sel.ids.includes(x)) && vertices.every((x) => sel.vertices.includes(x));
  };

  // Éléments et sommets touchés par le rectangle de sélection (sauf ce qui est verrouillé).
  function inside(a, b) {
    const { state } = store;
    const x0 = Math.min(a.x, b.x);
    const x1 = Math.max(a.x, b.x);
    const y0 = Math.min(a.y, b.y);
    const y1 = Math.max(a.y, b.y);
    const has = (p) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
    const ids = [
      ...state.items.filter((it) => { const bb = itemBox(it); return bb.x1 >= x0 && bb.x0 <= x1 && bb.y1 >= y0 && bb.y0 <= y1; }),
      ...state.columns.filter((c) => c.points.some(has)),
      ...state.lights.filter((l) => has({ x: l.x, y: l.planY })),
    ].filter((x) => !x.locked).map((x) => x.id);
    const vertices = state.roomLocked ? [] : state.room.flatMap((p, i) => (has(p) ? [i] : []));
    return { ids, vertices };
  }

  function startPan(e) {
    drag = { kind: 'pan', cx: view.cx, cy: view.cy, sx: e.clientX, sy: e.clientY, moved: false };
  }

  svg.addEventListener('pointerdown', (e) => {
    const { ui, state } = store;
    svg.setPointerCapture?.(e.pointerId);
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {
        const [a, b] = [...touches.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), w: view.w, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        drag = null;
        guides = [];
        return;
      }
    }
    if (e.button === 1 || (spaceDown && e.button === 0)) { startPan(e); e.preventDefault(); return; }
    if (e.button !== 0) return;
    const p = toPlan(e);
    const tool = ui.tool;

    if (tool === 'wall') {
      addDraftPoint(e, p);
      return;
    }
    if (tool === 'object') {
      const type = store.ui.addType;
      createObjectAt(snapPoint(p, { noSnap: e.altKey }), type, { snapToWall: true });
      store.setTool('select');
      return;
    }
    if (tool === 'measure') {
      const q = snapPoint(p, { noSnap: e.altKey });
      if (measure?.pending) measure = { a: measure.a, b: constrain(q, measure.a, e.shiftKey), pending: false };
      else measure = { a: q, b: { ...q }, pending: true };
      render();
      return;
    }

    const hit = hitOf(e);
    const kind = hit?.dataset.kind;
    const id = hit?.dataset.id;
    const at = { moved: false, sx: e.clientX, sy: e.clientY, p };
    if (kind === 'cvertex') {
      store.select({ id, vertex: Number(hit.dataset.index) });
      if (!store.isLocked(id)) drag = { ...at, kind, id, index: Number(hit.dataset.index) };
      return;
    }
    if (kind === 'rot') {
      // Clic sans glisser : la poignée laisse sélectionner l'élément qu'elle recouvre.
      const under = document.elementsFromPoint(e.clientX, e.clientY).map((n) => n.closest?.('[data-kind="item"], [data-kind="column"], [data-kind="light"]')).find(Boolean);
      const onClick = under && (() => store.select(under.dataset.kind === 'light' ? { light: under.dataset.id } : { id: under.dataset.id }));
      if (!store.isLocked(id)) drag = { ...at, kind, id, onClick };
      return;
    }
    if (kind === 'rotgroup') {
      const cap = captureSelection();
      if (!cap.count) { blockedSelection(); return; }
      const box = selectionBox();
      const pivot = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
      drag = { ...at, kind, cap, pivot, radius: dist(p, pivot), from: Math.atan2(p.y - pivot.y, p.x - pivot.x), angle: 0 };
      return;
    }

    const additive = e.shiftKey || e.ctrlKey || e.metaKey || tool === 'marquee';
    if (!kind) {
      if (additive) drag = { ...at, kind: 'marquee', a: p, b: p, keep: e.shiftKey || e.ctrlKey || e.metaKey ? store.sel : { ids: [], vertices: [] } };
      else startPan(e);
      return;
    }
    const wall = kind === 'wall' ? nearestWall(p, state.room).index : null;
    const target = { ids: [], vertices: [] };
    if (kind === 'vertex') target.vertices = [Number(hit.dataset.index)];
    else if (wall !== null) target.vertices = [wall, (wall + 1) % state.room.length];
    else target.ids = [id];
    const single = () => {
      if (kind === 'vertex') store.select({ id: 'room', vertex: target.vertices[0], wall: target.vertices[0] });
      else if (wall !== null) store.select({ id: 'room', wall });
      else store.select(kind === 'light' ? { light: id } : { id });
    };

    // Clic simple hors de la sélection : il la remplace. Avec Maj ou l'outil de sélection multiple, il
    // l'étend. Sur un élément déjà sélectionné, on attend de savoir s'il s'agit d'un clic ou d'un glissé.
    let onClick = null;
    if (additive) { if (includes(target)) onClick = () => toggle(target); else toggle(target); }
    else if (store.ui.group && includes(target)) onClick = single;
    else single();

    const cap = captureSelection();
    // Un élément verrouillé reste sélectionnable mais ne se déplace pas.
    if (!cap.count && !onClick) return;
    // Un mur seul glisse perpendiculairement à lui-même : ses voisins restent d'équerre.
    const normal = wall !== null && !store.ui.group ? inwardNormals(state.room)[wall] : null;
    drag = { ...at, kind: 'move', cap, onClick, normal };
  });

  const blockedSelection = () => say('Tout ce qui est sélectionné est verrouillé.');

  function addDraftPoint(e, p) {
    let q = snapPoint(p, { noSnap: e.altKey });
    q = constrain(q, draft[draft.length - 1], e.shiftKey);
    if (draft.length > 2 && dist(q, draft[0]) < CLOSE_PX * cmPerPx()) { finishDraft(); return; }
    const last = draft[draft.length - 1];
    if (last && dist(last, q) < 1) return;
    draft.push(q);
    say('Clique les angles suivants. Clique le premier point (ou Entrée) pour fermer.', 0);
    render();
  }

  function finishDraft() {
    const points = draft;
    draft = [];
    cursor = null;
    if (points.length >= 3) closeContour(points);
    else { store.setTool('select'); render(); }
  }

  function cancelDraft() { draft = []; cursor = null; guides = []; measure = null; drag = null; render(); }

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && touches.size === 2) {
        const [a, b] = [...touches.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        // Le point du plan sous les doigts les suit : pincer zoome et déplace à la fois.
        const mid = { clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 };
        const before = toPlan({ clientX: pinch.mx, clientY: pinch.my });
        view.w = clamp(pinch.w * (pinch.d / Math.max(1, d)), 100, 20000);
        applyViewBox();
        const after = toPlan(mid);
        view.cx += before.x - after.x;
        view.cy += before.y - after.y;
        pinch.mx = mid.clientX;
        pinch.my = mid.clientY;
        render();
        return;
      }
    }
    if (!drag) return;
    const { state } = store;
    // Annulation ou changement d'onglet pendant un glissé : les éléments saisis n'existent plus.
    if (drag.cap && drag.cap.state !== state) { drag = null; return; }
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < DRAG_PX) return;
      drag.moved = true;
      if (drag.kind === 'move' && !drag.cap.count) { drag = null; blockedSelection(); return; }
      if (drag.kind !== 'pan' && drag.kind !== 'marquee') store.checkpoint();
    }
    if (drag.kind === 'pan') {
      view.cx = drag.cx - (e.clientX - drag.sx) * cmPerPx();
      view.cy = drag.cy - (e.clientY - drag.sy) * cmPerPx();
      render();
      return;
    }
    const p = toPlan(e);
    if (drag.kind === 'marquee') { drag.b = p; render(); return; }
    if (drag.kind === 'move') moveSelection(e, p);
    else if (drag.kind === 'rotgroup') {
      const { cap, pivot } = drag;
      let deg = ((Math.atan2(p.y - pivot.y, p.x - pivot.x) - drag.from) * 180) / Math.PI;
      if (!e.altKey) deg = Math.round(deg / 15) * 15;
      deg = Math.round(deg * 10) / 10;
      drag.angle = drag.from + (deg * Math.PI) / 180;
      cap.rotate(deg, pivot);
      say(`Rotation : ${fmt(((deg + 540) % 360) - 180)}°`, 1500);
    } else if (drag.kind === 'cvertex') {
      const col = state.columns.find((c) => c.id === drag.id);
      if (col) col.points[drag.index] = snapPoint(p, { noSnap: e.altKey, moving: { ids: new Set([drag.id]), vertices: [] } });
    } else if (drag.kind === 'rot') {
      const it = state.items.find((x) => x.id === drag.id);
      if (it) {
        const cx = it.x + it.w / 2;
        const cy = it.y + it.d / 2;
        let deg = (Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 90;
        if (!e.altKey) deg = Math.round(deg / 15) * 15;
        it.rot = ((deg % 360) + 360) % 360;
      }
    }
    store.changed();
  });

  function moveSelection(e, p) {
    const { cap, normal } = drag;
    const dx = p.x - drag.p.x;
    const dy = p.y - drag.p.y;
    if (normal) {
      let d = dx * normal.x + dy * normal.y;
      guides = [];
      if (Math.abs(normal.x) > 0.999 || Math.abs(normal.y) > 0.999) {
        const axis = Math.abs(normal.x) > 0.5 ? 'x' : 'y';
        const m = snapMove(cap, d * normal.x, d * normal.y, { noSnap: e.altKey, axis });
        cap.move(m.dx, m.dy);
        return;
      }
      if (!e.altKey) d = round5(d);
      cap.move(normal.x * d, normal.y * d);
      return;
    }
    const axis = e.shiftKey ? (Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y') : null;
    // Un sommet seul s'aimante d'abord aux angles voisins, puis aux alignements.
    if (cap.count === 1 && cap.vertices.length === 1 && !axis && !e.altKey) {
      const free = { x: cap.origin.x + dx, y: cap.origin.y + dy };
      const q = snapPoint(free, { moving: cap });
      if (q.x !== round5(free.x) || q.y !== round5(free.y)) { cap.move(q.x - cap.origin.x, q.y - cap.origin.y); return; }
    }
    const m = snapMove(cap, dx, dy, { noSnap: e.altKey, axis });
    cap.move(m.dx, m.dy);
  }

  function endPointer(e) {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    if (!drag) return;
    const finished = drag;
    drag = null;
    guides = [];
    if (finished.kind === 'marquee') {
      if (finished.moved) {
        const found = inside(finished.a, finished.b);
        store.setGroup([...finished.keep.ids, ...found.ids], [...finished.keep.vertices, ...found.vertices]);
      } else if (store.ui.tool === 'marquee') store.clearSelection();
    } else if (finished.kind === 'pan') {
      if (!finished.moved) store.clearSelection();
    } else if (finished.moved) store.changed();
    else if (e.type === 'pointerup') finished.onClick?.();
    render();
  }
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);

  svg.addEventListener('pointermove', (e) => {
    const tool = store.ui.tool;
    if (tool === 'wall' && draft.length) {
      cursor = constrain(snapPoint(toPlan(e), { noSnap: e.altKey }), draft[draft.length - 1], e.shiftKey);
      render();
    } else if (tool === 'measure' && measure?.pending) {
      measure.b = constrain(snapPoint(toPlan(e), { noSnap: e.altKey }), measure.a, e.shiftKey);
      render();
    }
  });

  // Double-clic (ou double toucher) repéré à la main : l'élément pressé est redessiné entre les deux
  // clics, et le navigateur n'émet alors ni click ni dblclick.
  let lastPress = null;
  let doubled = false;
  svg.addEventListener('pointerdown', (e) => {
    const near = lastPress && e.timeStamp - lastPress.t < 400 && Math.hypot(e.clientX - lastPress.x, e.clientY - lastPress.y) < 8;
    doubled = !!near && e.button === 0 && !pinch;
    lastPress = doubled ? null : { t: e.timeStamp, x: e.clientX, y: e.clientY };
  });
  svg.addEventListener('pointerup', (e) => {
    if (doubled && !drag?.moved) onDouble(e);
    doubled = false;
  });

  async function onDouble(e) {
    const { ui, state } = store;
    if (ui.tool === 'wall') { if (draft.length >= 3) finishDraft(); return; }
    if (ui.tool !== 'select' || state.room.length < 3) return;
    const hit = hitOf(e);
    if (hit?.dataset.kind !== 'wall' || blocked('room')) return;
    const index = nearestWall(toPlan(e), state.room).index;
    const a = state.room[index];
    const b = state.room[(index + 1) % state.room.length];
    const value = await numberDialog('Longueur du mur', 'Longueur intérieure (cm)', Math.round(dist(a, b) * 10) / 10);
    if (value !== null) setWallLength(index, value);
  }

  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const before = toPlan(e);
    view.w = clamp(view.w * Math.exp(e.deltaY * 0.0015), 100, 20000);
    applyViewBox();
    const after = toPlan(e);
    view.cx += before.x - after.x;
    view.cy += before.y - after.y;
    render();
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(document.activeElement?.tagName)) spaceDown = true;
    if (document.getElementById('pane-plan').hidden) return;
    const tool = store.ui.tool;
    if (e.key === 'Enter' && tool === 'wall' && draft.length >= 3) { e.preventDefault(); finishDraft(); }
    if (e.key === 'Backspace' && tool === 'wall' && draft.length) { e.preventDefault(); draft.pop(); render(); }
  });
  window.addEventListener('keyup', (e) => { if (e.code === 'Space') spaceDown = false; });
  window.addEventListener('blur', () => { spaceDown = false; });

  // Changement d'outil : on abandonne le tracé en cours.
  store.subscribe((kind) => {
    if (kind === 'tool') {
      draft = [];
      cursor = null;
      measure = null;
      guides = [];
      const hints = {
        wall: 'Clique les angles du contour (Maj : à l’équerre). Clique le premier point ou Entrée pour fermer.',
        marquee: 'Trace un rectangle, ou clique les éléments, points et murs un par un. Glisse ensuite la sélection.',
        object: 'Clique dans le plan pour poser l’objet choisi.',
        measure: 'Clique deux points pour mesurer (Maj : un seul sens, Alt : sans aimant).',
        select: '',
      };
      say(hints[store.ui.tool] ?? '', 0);
    }
  });

  // La largeur change quand l'inspecteur apparaît : on garde l'échelle et le bord gauche du plan.
  new ResizeObserver(() => {
    const { cw } = size();
    if (lastWidth && cw !== lastWidth) {
      const w = view.w * (cw / lastWidth);
      view.cx += (w - view.w) / 2;
      view.w = w;
    }
    lastWidth = cw;
    render();
  }).observe(svg);

  return {
    render,
    fit: () => fit(),
    setGrid(on) { grid = on; render(); },
    cancel: cancelDraft,
    get isDrafting() { return draft.length > 0; },
    // Plan seul, cadré sur son contenu, sans sélection ni poignées.
    exportSvg() {
      const { ui } = store;
      const shown = { ...view };
      const kept = { ...ui };
      Object.assign(ui, { selected: null, vertex: null, light: null, group: null });
      fit({ reserve: false });
      const clone = svg.cloneNode(true);
      Object.assign(ui, kept);
      Object.assign(view, shown);
      render();
      const { cw, ch } = size();
      clone.setAttribute('xmlns', NS);
      clone.setAttribute('width', cw);
      clone.setAttribute('height', ch);
      clone.querySelectorAll('.grid-bg, .touch-target, [data-kind="vertex"]').forEach((n) => n.remove());
      const style = document.createElementNS(NS, 'style');
      const rules = [...document.styleSheets].flatMap((sheet) => {
        try { return [...sheet.cssRules].map((r) => r.cssText); } catch { return []; }
      }).filter((t) => /^\.(wall-band|room-fill|column-shape|item|door|lbl|dim|light|lock)/.test(t)).join('\n');
      // Hors de la page, les variables CSS n'existent plus : on écrit leur valeur dans le fichier.
      const root = getComputedStyle(document.documentElement);
      const names = [...new Set([...rules.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]))];
      style.textContent = `svg { font-family: Inter, sans-serif; ${names.map((n) => `${n}: ${root.getPropertyValue(n)};`).join(' ')} }\n${rules}`;
      clone.prepend(style);
      return new XMLSerializer().serializeToString(clone);
    },
  };
}
