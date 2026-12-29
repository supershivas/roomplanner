// État du plan, sélection, historique d'annulation et sauvegarde locale.
import {
  newState, normalize, defaultRender, projectForExport, validateProject, validateProjects, newKey,
  PROJECTS_FORMAT, PROJECTS_VERSION,
} from './model.js';

const PROJECTS_KEY = 'roomplanner:projects';
const BACKUP_KEY = 'roomplanner:projects:backup'; // copie brute d'une sauvegarde illisible
const PLAN_KEY = 'roomplanner:plan'; // avant la 1.6 : un seul plan, repris au premier lancement
const RENDER_KEY = 'roomplanner:render';
const HISTORY_MAX = 80;

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

const listeners = new Set();
let saveTimer = null;
let saveFailed = false;
const histories = new Map(); // id d'onglet → { history, future } (le temps de la session)
let nextId = 1;

export const store = {
  state: newState(),
  render: defaultRender(), // réglages 3D : hors historique
  workspace: null, // tous les projets ; voir validateProjects
  // group : sélection multiple { ids, vertices }, sinon null (sélection simple dans selected / light / vertex)
  ui: { selected: null, vertex: null, wall: 0, light: null, group: null, tool: 'select', addType: 'furniture' },
  history: [],
  future: [],

  // kind : 'plan' (contenu), 'select' (sélection), 'tool' (outil actif), 'render' (réglages 3D),
  // 'workspace' (projets et onglets), 'switch' (autre plan affiché), 'savefail' (stockage plein ou refusé)
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  emit(kind) { for (const fn of listeners) fn(kind); },

  newId(prefix) { const id = `${prefix}${nextId}`; nextId += 1; return id; },

  snapshot() { normalize(this.state); return JSON.stringify(this.state); },

  // À appeler une fois avant une série de modifications (un glissé = un seul pas d'annulation).
  checkpoint() {
    this.history.push(this.snapshot());
    if (this.history.length > HISTORY_MAX) this.history.shift();
    this.future = [];
  },

  // Notifie une modification du contenu et programme la sauvegarde locale.
  changed() {
    normalize(this.state);
    this.emit('plan');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => this.save(), 400);
  },

  edit(fn) { this.checkpoint(); fn(this.state); this.changed(); },

  undo() {
    if (!this.history.length) return false;
    this.future.push(this.snapshot());
    this.state = JSON.parse(this.history.pop());
    this.pruneSelection();
    this.changed();
    return true;
  },
  redo() {
    if (!this.future.length) return false;
    this.history.push(this.snapshot());
    this.state = JSON.parse(this.future.pop());
    this.pruneSelection();
    this.changed();
    return true;
  },

  // Remplace tout le plan (nouveau plan, import). Annulable.
  replace(state, render) {
    this.checkpoint();
    this.state = normalize(state);
    if (render) this.setRender(render, { silent: true });
    this.syncNextId();
    this.clearSelection();
    this.changed();
    this.emit('render');
  },

  syncNextId() {
    const all = [...this.state.items, ...this.state.columns, ...this.state.lights];
    const max = Math.max(0, ...all.map((x) => Number((String(x.id || '').match(/\d+/g) || []).join('')) || 0));
    nextId = Math.max(nextId, max + 1);
  },

  // ── Sélection ──
  select({ id = null, vertex = null, wall, light = null } = {}) {
    this.ui.selected = id;
    this.ui.vertex = vertex;
    if (wall !== undefined) this.ui.wall = wall;
    this.ui.light = light;
    this.ui.group = null;
    this.emit('select');
  },
  clearSelection() { this.select({}); },
  // Sélection multiple : éléments (ids) et sommets de la pièce (indices), ensemble ou non.
  setGroup(ids, vertices = []) {
    const { state } = this;
    const known = new Set([...state.items, ...state.columns, ...state.lights].map((x) => x.id));
    const i = [...new Set(ids)].filter((id) => known.has(id));
    const v = [...new Set(vertices)].filter((k) => k >= 0 && k < state.room.length);
    if (i.length + v.length === 0) { this.clearSelection(); return; }
    if (i.length + v.length === 1) {
      if (v.length) this.select({ id: 'room', vertex: v[0], wall: v[0] });
      else if (state.lights.some((l) => l.id === i[0])) this.select({ light: i[0] });
      else this.select({ id: i[0] });
      return;
    }
    Object.assign(this.ui, { selected: null, vertex: null, light: null, group: { ids: i, vertices: v } });
    this.emit('select');
  },
  // Ce que la sélection déplace : éléments et sommets (un mur sélectionné = ses deux angles).
  get sel() {
    const { ui, state } = this;
    if (ui.group) return ui.group;
    if (ui.light) return { ids: [ui.light], vertices: [] };
    if (ui.selected !== 'room') return { ids: ui.selected ? [ui.selected] : [], vertices: [] };
    const n = state.room.length;
    if (n < 3) return { ids: [], vertices: [] };
    return { ids: [], vertices: ui.vertex !== null ? [ui.vertex] : [ui.wall % n, (ui.wall + 1) % n] };
  },
  // Après une annulation : garde la sélection si ses éléments existent encore.
  pruneSelection() {
    const { ui, state } = this;
    if (ui.group) this.setGroup(ui.group.ids, ui.group.vertices);
    else if (ui.selected === 'room') { if (ui.vertex >= state.room.length || ui.wall >= state.room.length) this.select({ id: 'room', wall: 0 }); }
    else if (ui.selected || ui.light) { if (!(this.selectedItem || this.selectedColumn || this.selectedLight)) this.clearSelection(); }
  },
  setTool(tool) { this.ui.tool = tool; this.emit('tool'); },

  get selectedItem() { return this.state.items.find((i) => i.id === this.ui.selected) || null; },
  get selectedColumn() { return this.state.columns.find((c) => c.id === this.ui.selected) || null; },
  get selectedLight() { return this.state.lights.find((l) => l.id === this.ui.light) || null; },

  // ── Verrouillage : un élément verrouillé reste sélectionnable mais ne se modifie plus ──
  isLocked(id = this.ui.light || this.ui.selected) {
    if (!id) return false;
    if (id === 'room') return this.state.roomLocked === true;
    const target = this.state.items.find((i) => i.id === id)
      || this.state.columns.find((c) => c.id === id)
      || this.state.lights.find((l) => l.id === id);
    return target?.locked === true;
  },
  toggleLock() {
    if (this.ui.group) {
      const ids = new Set(this.ui.group.ids);
      const targets = [...this.state.items, ...this.state.columns, ...this.state.lights].filter((x) => ids.has(x.id));
      if (!targets.length) return;
      this.checkpoint();
      const locked = !targets.every((x) => x.locked === true);
      targets.forEach((x) => { x.locked = locked; });
      this.changed();
      return;
    }
    const id = this.ui.light || this.ui.selected;
    if (!id) return;
    this.checkpoint();
    if (id === 'room') this.state.roomLocked = !this.state.roomLocked;
    else {
      const target = this.selectedItem || this.selectedColumn || this.selectedLight;
      if (target) target.locked = !target.locked;
    }
    this.changed();
  },

  // ── Rendu 3D ──
  setRender(patch, { silent = false } = {}) {
    this.render = { ...this.render, ...patch };
    write(RENDER_KEY, { ...this.render, schemaVersion: 1 });
    if (!silent) this.emit('render');
  },

  // ── Projets et onglets ──
  get project() { return this.workspace.projects.find((p) => p.id === this.workspace.current); },
  get tab() { const p = this.project; return p.plans.find((t) => t.id === p.current); },

  // Range le plan affiché dans son onglet.
  commit() { this.tab.plan = projectForExport(this.state); },

  // Affiche un autre onglet (de n'importe quel projet), avec son propre historique d'annulation.
  open(projectId, tabId) {
    this.commit();
    histories.set(this.tab.id, { history: this.history, future: this.future });
    this.workspace.current = projectId;
    this.project.current = tabId;
    this.readTab();
    this.save();
  },
  readTab() {
    const kept = histories.get(this.tab.id);
    this.history = kept?.history ?? [];
    this.future = kept?.future ?? [];
    try {
      this.state = validateProject(this.tab.plan).state;
    } catch {
      this.backup();
      this.state = newState();
    }
    this.syncNextId();
    this.clearSelection();
    this.emit('workspace');
    this.emit('plan');
    this.emit('switch');
  },

  // ── Persistance locale ──
  save() {
    clearTimeout(saveTimer);
    saveTimer = null;
    this.commit();
    const ok = write(PROJECTS_KEY, this.workspace);
    if (!ok && !saveFailed) this.emit('savefail');
    saveFailed = !ok;
  },
  // Enregistre tout de suite une modification en attente (page masquée ou fermée).
  flush() { if (saveTimer !== null) this.save(); },

  // Copie de secours avant d'écraser une sauvegarde que l'app ne sait pas lire.
  backup() {
    try {
      const raw = localStorage.getItem(PROJECTS_KEY);
      if (raw) localStorage.setItem(BACKUP_KEY, raw);
    } catch { /* stockage indisponible */ }
  },

  load() {
    const saved = read(RENDER_KEY);
    if (saved) this.render = { ...defaultRender(), ...saved };
    let stored = null;
    try { stored = localStorage.getItem(PROJECTS_KEY); } catch { /* stockage indisponible */ }
    if (stored) {
      try { this.workspace = validateProjects(JSON.parse(stored)); } catch { this.backup(); }
    }
    if (!this.workspace) {
      const legacy = read(PLAN_KEY);
      let plan = projectForExport(newState());
      if (legacy) {
        try {
          const loaded = validateProject(legacy);
          plan = projectForExport(loaded.state);
          if (!saved && loaded.render) this.render = loaded.render;
        } catch { /* ancien plan illisible : il reste sous son ancienne clé */ }
      }
      this.workspace = validateProjects({
        format: PROJECTS_FORMAT, schemaVersion: PROJECTS_VERSION,
        projects: [{ id: newKey('p'), name: 'Mon projet', plans: [{ id: newKey('t'), name: 'Pièce 1', plan }] }],
      });
    }
    this.readTab();
  },

  // Une autre fenêtre de l'app a enregistré : on reprend ses projets sans changer d'onglet.
  adopt(raw) {
    if (!raw || !this.workspace) return;
    let next;
    try { next = validateProjects(JSON.parse(raw)); } catch { return; }
    const projectId = this.project.id;
    const tabId = this.tab.id;
    const pending = saveTimer !== null;
    const mine = JSON.stringify({ ...projectForExport(this.state), exportedAt: 0 });
    this.workspace = next;
    const project = next.projects.find((p) => p.id === projectId);
    const tab = project?.plans.find((t) => t.id === tabId);
    if (!tab) { this.readTab(); return; }
    next.current = projectId;
    project.current = tabId;
    if (!pending && JSON.stringify({ ...tab.plan, exportedAt: 0 }) !== mine) {
      histories.delete(tabId);
      this.readTab();
    } else this.emit('workspace');
  },
  projectsKey: PROJECTS_KEY,
};
