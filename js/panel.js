// Inspecteur (propriétés de la sélection), catalogue d'ajout, liste des éléments et réglages du rendu 3D.
import { store } from './store.js';
import {
  OBJECT_TYPES, OBJECT_PRESETS, catalogDef, LIGHT_TYPES, FLOORS, floorOf, PALETTE, AMBIANCES, WALL_DEFAULT, LIGHT_DEFAULT_COLOR, clamp,
  itemHeight, itemElevation, snapOpeningToWall, isOpening, dist, shelfLevels, shelfSides, SHELF_MAX, SHELF_SIDES, hasWorkstation, isDesk, screenCount,
} from './model.js';
import {
  addObjectAtCenter, duplicateSelected, deleteSelected, makeRectangle, addVertex, removeVertex, addLight,
  moveSelected, moveWallOut, rotateSelected, setWallLength,
} from './actions.js';
import { openPopover, closePopovers, closeOrphanPopover } from './popover.js';
import { toast } from './dialogs.js';

const TYPE_ICONS = {
  furniture: 'box', table: 'table', desk: 'desk', mittzon: 'desk', chair: 'armchair', shelf: 'books', door: 'door', window: 'window', appliance: 'wash-machine',
  column: 'circle-square', note: 'message-circle', patio: 'door-enter', ironing: 'ironing', dresser: 'stack-2', radiator: 'flame', desklamp: 'lamp',
};
const LIGHT_ICONS = { spot: 'bulb', lamp: 'lamp', ambient: 'sun' };

const $ = (id) => document.getElementById(id);
const fmtHour = (h) => `${String(Math.floor(h)).padStart(2, '0')} h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

export function initPanel({ onSnapshot }) {
  const { ui } = store;

  // ── Listes déroulantes ──
  const fillSelect = (id, entries) => {
    const sel = $(id);
    sel.replaceChildren(...entries.map(([value, label]) => new Option(label, value)));
  };
  fillSelect('pType', Object.entries(OBJECT_TYPES).map(([k, v]) => [k, v.label]));
  fillSelect('pShelfSides', Object.entries(SHELF_SIDES));
  fillSelect('floorType', Object.entries(FLOORS).map(([k, v]) => [k, v.label]));

  // ── Couleurs : un bouton par champ, une palette partagée ──
  const colorButtons = [];
  const holder = $('paletteHolder');
  holder.replaceChildren(...PALETTE.map((p) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.style.backgroundColor = p.hex;
    b.title = p.name;
    b.setAttribute('aria-label', p.name);
    b.dataset.color = p.hex;
    return b;
  }));
  function colorButton(id, get, set) {
    const btn = $(id);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const current = get();
      holder.querySelectorAll('.swatch').forEach((sw) => {
        sw.setAttribute('aria-pressed', String(sw.dataset.color === current));
        sw.onclick = () => { set(sw.dataset.color); closePopovers(); };
      });
      openPopover($('pop-palette'), btn);
    });
    colorButtons.push(() => {
      const current = get();
      btn.querySelector('.color-btn__dot').style.background = current || 'transparent';
      btn.querySelector('.color-btn__name').textContent = PALETTE.find((p) => p.hex === current)?.name ?? '';
    });
  }
  colorButton('pColorBtn', () => (store.selectedItem?.color ?? store.selectedColumn?.color), (hex) => {
    const it = store.selectedItem;
    const col = store.selectedColumn;
    if (!it && !col) return;
    store.checkpoint();
    if (it) it.color = hex; else { col.color = hex; col.colorLinked = false; }
    store.changed();
  });
  colorButton('wallColorBtn', () => store.state.wallColor, (hex) => {
    store.checkpoint();
    store.state.wallColor = hex;
    store.state.columns.forEach((c) => { if (c.colorLinked === true) c.color = hex; });
    store.changed();
  });
  colorButton('pLightColorBtn', () => store.selectedLight?.color, (hex) => updateLight('color', hex));

  // ── Catalogue d'ajout ──
  function catalogButton(icon, label, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'catalog__btn';
    const i = document.createElement('i');
    i.className = `ti ti-${icon}`;
    const t = document.createElement('span');
    t.textContent = label;
    b.append(i, t);
    b.addEventListener('click', () => { closePopovers(); onClick(); });
    return b;
  }
  const catalog = Object.keys(OBJECT_TYPES).flatMap((type) => [type, ...Object.keys(OBJECT_PRESETS).filter((k) => OBJECT_PRESETS[k].base === type)]);
  $('catalog-items').replaceChildren(...catalog.map((key) => catalogButton(TYPE_ICONS[OBJECT_PRESETS[key]?.base ?? key], catalogDef(key).name, () => {
    store.ui.addType = key;
    addObjectAtCenter(key);
  })));
  $('catalog-lights').replaceChildren(...Object.entries(LIGHT_TYPES).map(([type, def]) => catalogButton(LIGHT_ICONS[type], def.short, () => addLight(type))));

  // ── Verrouillage ──
  $('lockBtn').addEventListener('click', () => store.toggleLock());
  $('lightLockBtn').addEventListener('click', () => store.toggleLock());
  $('roomLockBtn').addEventListener('click', () => {
    store.checkpoint();
    store.state.roomLocked = !store.state.roomLocked;
    store.changed();
  });
  function applyLock(rootId, lockBtnId, locked) {
    document.querySelectorAll(`#${rootId} input, #${rootId} select, #${rootId} textarea, #${rootId} button`).forEach((n) => {
      if (n.id !== lockBtnId) n.disabled = locked;
    });
    const b = $(lockBtnId);
    const text = lockBtnId === 'roomLockBtn'
      ? (locked ? 'Déverrouiller les murs' : 'Verrouiller les murs')
      : (locked ? 'Déverrouiller' : 'Verrouiller');
    setLockButton(b, locked, text);
  }
  function setLockButton(b, locked, text) {
    b.setAttribute('aria-pressed', String(locked));
    b.querySelector('i').className = `ti ${locked ? 'ti-lock' : 'ti-lock-open'}`;
    b.title = text;
    b.setAttribute('aria-label', text);
  }

  // ── Sélection multiple ──
  $('multiLockBtn').addEventListener('click', () => store.toggleLock());
  $('multiDupBtn').addEventListener('click', duplicateSelected);
  $('multiDelBtn').addEventListener('click', deleteSelected);
  $('multiOnlyItems').addEventListener('click', () => store.setGroup(store.sel.ids));
  $('multiOnlyWalls').addEventListener('click', () => store.setGroup([], store.sel.vertices));

  // ── Déplacement précis : une distance, puis une direction ──
  const MOVES = {
    left: (d) => moveSelected(-d, 0), right: (d) => moveSelected(d, 0), up: (d) => moveSelected(0, -d), down: (d) => moveSelected(0, d),
    out: (d) => moveWallOut(d), in: (d) => moveWallOut(-d),
  };
  let lastDir = 'right';
  function preciseMove(dir) {
    const d = Number($('moveDist').value);
    if (!(d > 0)) { toast('Saisis une distance positive en centimètres.'); $('moveDist').focus(); return; }
    lastDir = dir;
    MOVES[dir](d);
    syncMove();
  }
  const dirButtons = [...document.querySelectorAll('#pop-move [data-dir]')];
  dirButtons.forEach((b) => b.addEventListener('click', () => preciseMove(b.dataset.dir)));
  const turn = (sign) => {
    const deg = Number($('moveAngle').value);
    if (!(deg > 0)) { toast('Saisis un angle positif en degrés.'); return; }
    rotateSelected(sign * deg);
  };
  document.querySelectorAll('#pop-move [data-turn]').forEach((b) => b.addEventListener('click', () => turn(Number(b.dataset.turn))));
  $('moveDist').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); preciseMove(lastDir); } });
  $('moveAngle').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); turn(1); } });
  function syncMove() {
    const wall = ui.selected === 'room' && ui.vertex === null;
    if (!wall && (lastDir === 'in' || lastDir === 'out')) lastDir = 'right';
    $('moveWall').hidden = !wall;
    // Tourner n'a pas de sens pour un point ou une lumière seuls.
    $('moveTurn').hidden = !(ui.group || store.selectedItem || store.selectedColumn);
    dirButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.dir === lastDir)));
  }

  $('lightDupBtn').addEventListener('click', duplicateSelected);
  $('duplicateBtn').addEventListener('click', duplicateSelected);
  $('deleteBtn').addEventListener('click', deleteSelected);
  $('deleteLightBtn').addEventListener('click', deleteSelected);

  // ── Propriétés d'un objet ou d'une colonne ──
  function bindProp(id, key, cast) {
    $(id).addEventListener('change', () => {
      const it = store.selectedItem;
      const col = store.selectedColumn;
      if (!it && !col) return;
      store.checkpoint();
      const value = cast($(id).value, it || col);
      if (it) it[key] = value;
      else if (['name', 'comment', 'height', 'elevation'].includes(key)) col[key] = value;
      if (it && isOpening(it) && ['x', 'y', 'rot', 'w', 'd'].includes(key)) delete it.wallIndex;
      store.changed();
    });
  }
  const text = (v) => v;
  const dimension = (v) => Math.max(1, Number(v) || 1);
  bindProp('pName', 'name', text);
  bindProp('pComment', 'comment', text);
  bindProp('pW', 'w', dimension);
  bindProp('pD', 'd', dimension);
  bindProp('pX', 'x', (v) => Number(v) || 0);
  bindProp('pY', 'y', (v) => Number(v) || 0);
  bindProp('pRot', 'rot', (v) => Number(v) || 0);
  $('pH').addEventListener('change', () => {
    const it = store.selectedItem;
    const col = store.selectedColumn;
    if (!it && !col) return;
    store.checkpoint();
    const h = Math.max(1, Number($('pH').value) || 1);
    if (it) it.height = h; else col.height = h;
    store.changed();
  });
  $('pElev').addEventListener('change', () => {
    const it = store.selectedItem;
    const col = store.selectedColumn;
    if (!it && !col) return;
    store.checkpoint();
    const e = Math.max(0, Number($('pElev').value) || 0);
    if (it) it.elevation = e; else col.elevation = e;
    store.changed();
  });
  $('pRotMinus').addEventListener('click', () => rotateBy(-90));
  $('pRotPlus').addEventListener('click', () => rotateBy(90));
  function rotateBy(deg) {
    const it = store.selectedItem;
    if (!it) return;
    store.checkpoint();
    it.rot = (((Number(it.rot) || 0) + deg) % 360 + 360) % 360;
    delete it.wallIndex;
    store.changed();
  }
  $('pType').addEventListener('change', () => {
    const it = store.selectedItem;
    const next = $('pType').value;
    if (!it || it.type === next) return;
    store.checkpoint();
    // Changer de type ne touche ni aux dimensions ni à la position.
    it.type = next;
    it.name = OBJECT_TYPES[next].name;
    if (next === 'column') it.shape = it.shape || 'rect'; else delete it.shape;
    if (isOpening(it)) snapOpeningToWall(it, store.state.room); else delete it.wallIndex;
    store.changed();
  });
  $('pColumnShape').addEventListener('change', () => {
    const it = store.selectedItem;
    if (!it || it.type !== 'column') return;
    store.checkpoint();
    it.shape = $('pColumnShape').value;
    store.changed();
  });

  // Porte : le curseur d'ouverture ne crée qu'un seul pas d'annulation par glissé.
  let doorChecked = false;
  $('pDoorOpen').addEventListener('pointerdown', () => { doorChecked = false; });
  $('pDoorOpen').addEventListener('input', () => {
    const it = store.selectedItem;
    if (!it || it.type !== 'door') return;
    if (!doorChecked) { store.checkpoint(); doorChecked = true; }
    it.openPercent = clamp(Number($('pDoorOpen').value) || 0, 0, 100);
    $('pDoorOpenValue').textContent = `${Math.round(it.openPercent * 1.2)}°`;
    store.changed();
  });
  const doorProp = (id, key) => $(id).addEventListener('change', () => {
    const it = store.selectedItem;
    if (!it || it.type !== 'door') return;
    store.checkpoint();
    it[key] = $(id).value;
    store.changed();
  });
  doorProp('pDoorSwing', 'swingDirection');
  doorProp('pDoorHinge', 'hingeSide');

  const editItem = (fn) => {
    const it = store.selectedItem;
    if (!it) return;
    store.checkpoint();
    fn(it);
    store.changed();
  };
  $('pScreens').addEventListener('change', () => editItem((it) => { it.screens = Number($('pScreens').value); }));
  $('pDeskFrame').addEventListener('change', () => editItem((it) => { it.frame = $('pDeskFrame').value; }));
  $('pKeyboard').addEventListener('change', () => editItem((it) => { it.keyboard = $('pKeyboard').checked; }));
  $('pLamp').addEventListener('change', () => editItem((it) => { it.lamp = $('pLamp').checked; }));
  $('pSteam').addEventListener('change', () => editItem((it) => { it.steam = $('pSteam').checked; }));

  // Étagère : champ vide = nombre d'étages automatique, selon la hauteur.
  $('pShelfLevels').addEventListener('change', () => {
    const input = $('pShelfLevels');
    const n = Math.round(Number(input.value));
    const levels = input.value === '' ? null : clamp(n || 1, 1, SHELF_MAX);
    input.value = levels ?? '';
    editItem((it) => { it.levels = levels; });
  });
  $('pShelfSides').addEventListener('change', () => editItem((it) => { it.sides = $('pShelfSides').value; delete it.noSides; }));

  // ── Pièce ──
  $('makeRect').addEventListener('click', () => makeRectangle($('roomWidth').value, $('roomLength').value));
  $('addVertexBtn').addEventListener('click', addVertex);
  $('removeVertexBtn').addEventListener('click', removeVertex);
  $('wallLength').addEventListener('change', () => {
    if (ui.selected === 'room') setWallLength(ui.wall % store.state.room.length, Number($('wallLength').value));
    syncSelection();
  });
  $('wallHeight').addEventListener('change', () => {
    store.checkpoint();
    store.state.wallHeight = Math.max(100, Number($('wallHeight').value) || 250);
    store.changed();
  });
  $('floorType').addEventListener('change', () => {
    editFloor({ floor: $('floorType').value, floorTone: null, floorSize: null });
  });
  $('floorAngle').addEventListener('change', () => editFloor({ floorAngle: Number($('floorAngle').value) }));
  $('floorSize').addEventListener('change', () => editFloor({ floorSize: Number($('floorSize').value) }));
  $('floorTones').addEventListener('click', (e) => {
    const tone = e.target.closest('[data-tone]')?.dataset.tone;
    if (tone) editFloor({ floorTone: tone });
  });
  function editFloor(patch) {
    store.checkpoint();
    const f = floorOf(Object.assign(store.state, patch));
    Object.assign(store.state, { floor: f.type, floorTone: f.tone, floorAngle: f.angle, floorSize: f.size });
    store.changed();
  }
  let shownFloor = null; // revêtement dont les teintes et tailles sont affichées
  function syncFloor() {
    const f = floorOf(store.state);
    const def = FLOORS[f.type];
    if (shownFloor !== f.type) {
      shownFloor = f.type;
      $('floorTones').replaceChildren(...Object.entries(def.tones).map(([key, [name, hex]]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'swatch';
        b.style.backgroundColor = hex;
        b.title = name;
        b.setAttribute('aria-label', name);
        b.dataset.tone = key;
        return b;
      }));
      fillSelect('floorSize', (def.sizes || []).map((n) => [n, `${n} × ${n} cm`]));
    }
    $('floorTones').querySelectorAll('.swatch').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tone === f.tone)));
    $('floorToneName').textContent = f.name;
    $('floorAngleField').hidden = !def.turn;
    $('floorSizeField').hidden = !def.sizes;
    setValue('floorType', f.type);
    setValue('floorAngle', f.angle);
    if (def.sizes) setValue('floorSize', f.size);
    $('floorBtn').querySelector('.color-btn__dot').style.background = f.hex;
    $('floorBtn').querySelector('.color-btn__name').textContent = def.label;
    $('floorBtn').title = `${def.label}, ${f.name}`;
  }

  // ── Éclairage ──
  function updateLight(key, value) {
    const l = store.selectedLight;
    if (!l) return;
    store.checkpoint();
    l[key] = value;
    store.changed();
  }
  [
    ['pLightName', 'name', (v) => v],
    ['pLightIntensity', 'intensity', (v) => clamp(Number(v) || 0, 0, 10)],
    ['pLightX', 'x', (v) => Number(v) || 0],
    ['pLightPlanY', 'planY', (v) => Number(v) || 0],
    ['pLightHeight', 'height', (v) => Math.max(0, Number(v) || 0)],
    ['pLightDistance', 'distance', (v) => Math.max(1, Number(v) || 1)],
    ['pLightAngle', 'angle', (v) => clamp(Number(v) || 50, 10, 120)],
  ].forEach(([id, key, cast]) => $(id).addEventListener('change', () => updateLight(key, cast($(id).value))));
  $('pLightEnabled').addEventListener('change', () => updateLight('enabled', $('pLightEnabled').checked));

  // ── Rendu 3D (préférences : hors historique) ──
  document.querySelectorAll('#mode-seg [data-mode]').forEach((b) => {
    b.addEventListener('click', () => store.setRender({ mode: b.dataset.mode }));
  });
  document.querySelectorAll('#ambiance [data-ambiance]').forEach((b) => {
    b.addEventListener('click', () => store.setRender({ ambiance: b.dataset.ambiance, ...AMBIANCES[b.dataset.ambiance] }));
  });
  const slider = (id, key) => $(id).addEventListener('input', () => store.setRender({ [key]: Number($(id).value), ambiance: 'custom' }));
  slider('rHour', 'hour');
  slider('rDaylight', 'daylight');
  slider('rExposure', 'exposure');
  $('rAo').addEventListener('change', () => store.setRender({ ao: $('rAo').checked }));
  $('rSoft').addEventListener('change', () => store.setRender({ softShadows: $('rSoft').checked }));
  $('rSnapshot').addEventListener('click', onSnapshot);

  // ── Synchronisation de l'affichage ──
  // Un champ en cours de saisie n'est pas écrasé, sauf si la sélection a changé ou la valeur est validée.
  let shownKey = '';
  let force = false;
  const setValue = (id, value) => { const n = $(id); if (force || document.activeElement !== n) n.value = value; };
  $('inspector').addEventListener('change', () => syncSelection(true));

  function syncSelection(validated = false) {
    const { state } = store;
    const key = JSON.stringify([ui.selected, ui.light, ui.wall, ui.vertex, store.tab.id]);
    force = validated || key !== shownKey;
    shownKey = key;
    const it = store.selectedItem;
    const col = store.selectedColumn;
    const has = !!(it || col);
    const l0 = store.selectedLight;
    const showRoom = ui.selected === 'room';
    $('props').hidden = !has;
    $('lightProps').hidden = !l0;
    $('roomPanel').hidden = !showRoom;
    // Le panneau n'existe que pour la sélection : sans elle, le plan prend toute la largeur.
    const group = ui.group;
    $('multiProps').hidden = !group;
    if (group) {
      const count = (n, one, many) => (n ? [`${n} ${n > 1 ? many : one}`] : []);
      const among = (list) => list.filter((x) => group.ids.includes(x.id));
      const lights = among(state.lights).length;
      const targets = [...among(state.items), ...among(state.columns), ...among(state.lights)];
      const locked = targets.length > 0 && targets.every((x) => x.locked === true);
      $('multi-title').textContent = `Sélection (${group.ids.length + group.vertices.length})`;
      $('multi-summary').textContent = [
        ...count(targets.length - lights, 'élément', 'éléments'), ...count(lights, 'lumière', 'lumières'),
        ...count(group.vertices.length, 'point de mur', 'points de mur'),
      ].join(' · ') + (targets.some((x) => x.locked) ? '. Les éléments verrouillés ne bougent pas.' : '.');
      $('multiFilter').hidden = !(group.ids.length && group.vertices.length);
      $('multiLockBtn').disabled = !targets.length;
      $('multiDupBtn').disabled = !targets.length;
      setLockButton($('multiLockBtn'), locked, locked ? 'Déverrouiller' : 'Verrouiller');
    }
    $('inspector').hidden = !(has || l0 || showRoom || group);
    syncMove();
    $('stage').parentElement.classList.toggle('no-side', $('inspector').hidden);
    $('btn-room').setAttribute('aria-pressed', String(showRoom));
    $('propTypeField').hidden = !it;
    $('propDimensions').hidden = !it;
    $('propPosition').hidden = !it;
    $('propRotation').hidden = !it;
    $('duplicateBtn').hidden = !has;
    $('propCommentField').hidden = false;
    $('columnShapeField').hidden = !(it && it.type === 'column');
    $('doorOptions').hidden = !(it && it.type === 'door');
    $('workOptions').hidden = !(it && hasWorkstation(it));
    $('deskFrameField').hidden = !(it && isDesk(it));
    $('steamOption').hidden = it?.type !== 'ironing';
    $('shelfOptions').hidden = !(it && it.type === 'shelf');
    $('p-type-label').textContent = it ? OBJECT_TYPES[it.type].label : col ? 'Colonne (contour)' : '';
    $('light-type-label').textContent = l0 ? LIGHT_TYPES[l0.type].label : '';
    if (has) {
      const src = it || col;
      setValue('pName', src.name || '');
      setValue('pComment', src.comment || '');
      setValue('pH', Math.round(it ? itemHeight(it) : Math.max(1, Number(col.height) || state.wallHeight)));
      setValue('pElev', Math.round(it ? itemElevation(it) : Math.max(0, Number(col.elevation) || 0)));
    }
    if (it) {
      setValue('pType', it.type);
      setValue('pW', Math.round(it.w * 10) / 10);
      setValue('pD', Math.round(it.d * 10) / 10);
      setValue('pX', Math.round(it.x * 10) / 10);
      setValue('pY', Math.round(it.y * 10) / 10);
      setValue('pRot', Math.round((it.rot || 0) * 10) / 10);
      setValue('pColumnShape', it.shape || 'round');
      setValue('pScreens', screenCount(it));
      setValue('pDeskFrame', it.frame === 'white' ? 'white' : 'dark');
      $('pKeyboard').checked = it.keyboard === true;
      $('pLamp').checked = it.lamp === true;
      $('pSteam').checked = it.steam === true;
      if (it.type === 'shelf') {
        setValue('pShelfLevels', it.levels ?? '');
        $('pShelfLevels').placeholder = `Auto (${shelfLevels({ ...it, levels: null })})`;
        setValue('pShelfSides', shelfSides(it));
      }
      setValue('pDoorOpen', it.openPercent || 0);
      $('pDoorOpenValue').textContent = `${Math.round((it.openPercent || 0) * 1.2)}°`;
      setValue('pDoorSwing', it.swingDirection === 'out' ? 'out' : 'in');
      setValue('pDoorHinge', it.hingeSide === 'B' ? 'B' : 'A');
    }

    // Pièce
    setValue('wallHeight', Math.round(state.wallHeight));
    syncFloor();
    $('roomCreate').hidden = state.room.length >= 3;
    $('wallLengthField').hidden = state.room.length < 3 || ui.vertex !== null;
    if (state.room.length >= 3) {
      const i = ui.wall % state.room.length;
      setValue('wallLength', Math.round(dist(state.room[i], state.room[(i + 1) % state.room.length]) * 10) / 10);
    }
    $('room-summary').textContent = state.room.length >= 3
      ? `${state.room.length} murs. Les cotes sont prises à l’intérieur de la pièce.`
      : 'Aucune pièce. Dessine un contour avec l’outil Murs, ou crée un rectangle.';
    $('removeVertexBtn').disabled = !(ui.selected === 'room' && ui.vertex !== null && state.room.length > 3);
    $('addVertexBtn').disabled = state.room.length < 3;

    // Lumières
    const l = l0;
    if (l) {
      setValue('pLightName', l.name || '');
      setValue('pLightIntensity', Number(l.intensity) || 0);
      $('pLightEnabled').checked = l.enabled !== false;
      setValue('pLightX', Math.round((Number(l.x) || 0) * 10) / 10);
      setValue('pLightPlanY', Math.round((Number(l.planY) || 0) * 10) / 10);
      setValue('pLightHeight', Math.round(Number(l.height) || 0));
      setValue('pLightDistance', Math.round(Number(l.distance) || 700));
      setValue('pLightAngle', Math.round(Number(l.angle) || 50));
      $('lightPositionFields').hidden = l.type === 'ambient';
      $('lightAngleField').hidden = l.type !== 'spot';
    }
    colorButtons.forEach((refresh) => refresh());
    syncLists();
    applyLock('props', 'lockBtn', has && !!(it || col)?.locked);
    applyLock('roomPanel', 'roomLockBtn', state.roomLocked === true);
    applyLock('lightProps', 'lightLockBtn', !!l?.locked);
    closeOrphanPopover();
    if (!state.roomLocked) {
      $('removeVertexBtn').disabled = !(ui.selected === 'room' && ui.vertex !== null && state.room.length > 3);
      $('addVertexBtn').disabled = state.room.length < 3;
    }
  }

  function listButton(label, small, color, current, onClick, locked = false) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'list-item';
    if (current) b.setAttribute('aria-current', 'true');
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = color;
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = label;
    const sm = document.createElement('small');
    sm.textContent = small;
    b.append(dot, name);
    if (locked) { const lock = document.createElement('i'); lock.className = 'ti ti-lock lock'; lock.setAttribute('aria-label', 'Verrouillé'); b.append(lock); }
    b.append(sm);
    b.addEventListener('click', onClick);
    li.append(b);
    return li;
  }

  function syncLists() {
    const { state } = store;
    const rows = [
      ...state.items.map((it) => listButton(it.name, `${Math.round(it.w)}×${Math.round(it.d)}`, it.color || OBJECT_TYPES[it.type].color, store.sel.ids.includes(it.id), () => { closePopovers(); store.setTool('select'); store.select({ id: it.id }); }, it.locked === true)),
      ...state.columns.map((c) => listButton(c.name, 'contour', c.color || WALL_DEFAULT, store.sel.ids.includes(c.id), () => { closePopovers(); store.setTool('select'); store.select({ id: c.id }); }, c.locked === true)),
    ];
    $('itemList').replaceChildren(...rows);
    const lights = state.lights.map((l) => listButton(l.name || LIGHT_TYPES[l.type].name, LIGHT_TYPES[l.type].short, l.color || LIGHT_DEFAULT_COLOR, store.sel.ids.includes(l.id), () => { closePopovers(); store.select({ light: l.id }); }, l.locked === true));
    $('lightList').replaceChildren(...lights);
    $('emptyList').hidden = rows.length + lights.length > 0;
  }

  function syncRender() {
    const r = store.render;
    document.querySelectorAll('#mode-seg [data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === r.mode)));
    document.querySelectorAll('#ambiance [data-ambiance]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ambiance === r.ambiance)));
    $('realistic-opts').hidden = r.mode !== 'realistic';
    $('standard-hint').hidden = r.mode === 'realistic';
    setValue('rHour', r.hour);
    setValue('rDaylight', r.daylight);
    setValue('rExposure', r.exposure);
    $('hourValue').textContent = fmtHour(r.hour);
    $('daylightValue').textContent = `${Math.round(r.daylight * 100)} %`;
    $('exposureValue').textContent = r.exposure.toFixed(2).replace('.', ',');
    $('rAo').checked = r.ao;
    $('rSoft').checked = r.softShadows;
  }

  store.subscribe((kind) => {
    if (kind === 'plan' || kind === 'select') syncSelection();
    if (kind === 'render') { force = false; syncRender(); }
  });
  syncSelection();
  syncRender();
}
