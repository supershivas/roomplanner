// Déplacement et rotation de la sélection (un ou plusieurs éléments, sommets et murs),
// partagés par le plan 2D, la 3D, le clavier et le déplacement précis.
import { store } from './store.js';
import { bounds, carryOpenings, isOpening, itemBox, normDeg, snapOpeningToWall, wallMatch } from './model.js';

const round3 = (v) => Math.round(v * 1000) / 1000;

function boxOf({ items, columns, lights, vertices }) {
  const points = [
    ...items.flatMap((it) => { const b = itemBox(it); return [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y1 }]; }),
    ...columns.flatMap((c) => c.points),
    ...lights.map((l) => ({ x: l.x, y: l.planY })),
    ...vertices,
  ];
  return points.length ? bounds(points) : null;
}

const members = ({ ids, vertices }) => {
  const { state } = store;
  const has = new Set(ids);
  return {
    items: state.items.filter((x) => has.has(x.id)),
    columns: state.columns.filter((x) => has.has(x.id)),
    lights: state.lights.filter((x) => has.has(x.id)),
    vertices: vertices.map((i) => state.room[i]).filter(Boolean),
  };
};

// Rectangle englobant de la sélection (null si elle est vide).
export const selectionBox = (sel = store.sel) => boxOf(members(sel));

// Photographie la sélection. move() et rotate() repartent toujours de cette photo : un glissé
// n'accumule pas d'arrondis. Ce qui est verrouillé ne bouge pas.
export function captureSelection(sel = store.sel) {
  const { state } = store;
  const vertices = state.roomLocked ? [] : sel.vertices.map((i) => ({ i, x: state.room[i].x, y: state.room[i].y }));
  const carry = carryOpenings(state, new Set(vertices.map((v) => v.i)));
  const free = members({ ids: sel.ids, vertices: [] });
  // Une ouverture dont le mur bouge le suit : elle n'est pas déplacée une seconde fois.
  const items = free.items.filter((it) => !it.locked && !carry.ids.has(it.id));
  const columns = free.columns.filter((c) => !c.locked);
  const lights = free.lights.filter((l) => !l.locked);
  const count = items.length + columns.length + lights.length + vertices.length;
  const box = boxOf({ items, columns, lights, vertices });

  const before = {
    items: items.map((it) => ({ it, x: it.x, y: it.y, rot: Number(it.rot) || 0, onWall: isOpening(it) && !!wallMatch(it, state.room) })),
    columns: columns.map((c) => ({ c, points: c.points.map((p) => ({ ...p })) })),
    lights: lights.map((l) => ({ l, x: Number(l.x) || 0, y: Number(l.planY) || 0, tx: l.targetX, ty: l.targetY })),
  };
  const only = count === 1 ? (items[0] || (lights[0] && { x: lights[0].x, y: lights[0].planY }) || vertices[0]) : null;

  // f : position → position ; turn : degrés ajoutés à la rotation des objets.
  function apply(f, turn) {
    for (const v of vertices) state.room[v.i] = f(v);
    for (const { c, points } of before.columns) c.points = points.map(f);
    for (const { l, x, y, tx, ty } of before.lights) {
      const p = f({ x, y });
      l.x = p.x;
      l.planY = p.y;
      // La cible d'un spot orienté l'accompagne.
      if (tx !== undefined && ty !== undefined) { const t = f({ x: Number(tx), y: Number(ty) }); l.targetX = t.x; l.targetY = t.y; }
    }
    for (const { it, x, y, rot, onWall } of before.items) {
      // Dans un groupe qui tourne, une porte reste sur son mur si celui-ci ne tourne pas.
      if (turn && onWall && count > 1) continue;
      const p = f({ x: x + it.w / 2, y: y + it.d / 2 });
      it.x = p.x - it.w / 2;
      it.y = p.y - it.d / 2;
      it.rot = turn ? normDeg(rot + turn) : rot;
      delete it.wallIndex;
      if (!turn && isOpening(it)) snapOpeningToWall(it, state.room);
    }
    carry.apply();
  }

  return {
    state, count, box, items, vertices: vertices.map((v) => v.i),
    ids: new Set([...items, ...columns, ...lights].map((x) => x.id).concat([...carry.ids])),
    // Position de référence pour l'arrondi à la grille : celle de l'élément s'il est seul.
    origin: only ? { x: only.x, y: only.y } : { x: 0, y: 0 },
    pivot: box && { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 },
    move(dx, dy) { apply((p) => ({ x: p.x + dx, y: p.y + dy }), 0); },
    rotate(deg, pivot) {
      const r = (deg * Math.PI) / 180;
      const cos = Math.cos(r);
      const sin = Math.sin(r);
      apply((p) => {
        const x = p.x - pivot.x;
        const y = p.y - pivot.y;
        return { x: round3(pivot.x + x * cos - y * sin), y: round3(pivot.y + x * sin + y * cos) };
      }, deg);
    },
  };
}
