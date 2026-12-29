// Point d'entrée : branche le plan 2D, la vue 3D, le panneau, les menus et les réglages.
import { store } from './store.js';
import { applyTokens } from './tokens.js';
import { MenuBar } from './menuBar.js';
import { createPlan2d } from './plan2d.js';
import { createView3d } from './view3d.js';
import { initPanel } from './panel.js';
import { initDialogs, closeAllDialogs, toast, say } from './dialogs.js';
import { initPopovers, closePopovers, openPopover } from './popover.js';
import { initTabs } from './tabs.js';
import * as workspace from './workspace.js';
import * as actions from './actions.js';
import { projectForExport, validateProject, bounds } from './model.js';
import { startUpdateCheck, loadChangelog, loadVersion, downloadJSON } from './app-update.js';

const $ = (id) => document.getElementById(id);
const EDITING = /^(INPUT|TEXTAREA|SELECT)$/;

let view = 'plan';
const plan = createPlan2d($('plan'));
const view3d = createView3d($('pane-3d'), { onUnavailable: () => toast('La 3D n’est pas disponible sur cet appareil (WebGL requis).') });

// ── Fichiers ───────────────────────────────────────────────────────────────
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const stamp = () => new Date().toISOString().slice(0, 10).replaceAll('-', '');

const slug = (name) => name.normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'plan';

// Réglages : tous les projets. Menu Fichier : le plan ou le projet affiché.
async function exportData() {
  downloadJSON({ appVersion: await loadVersion(), ...workspace.exportProjects() }, `roomplanner-${stamp()}.json`);
}
async function exportProject() {
  const { project } = store;
  downloadJSON({ appVersion: await loadVersion(), ...workspace.exportProjects([project]) }, `roomplanner-${slug(project.name)}-${stamp()}.json`);
}
async function exportPlan() {
  const { name } = store.tab;
  downloadJSON({ appVersion: await loadVersion(), ...projectForExport(store.state, store.render, name) }, `roomplanner-${slug(name)}-${stamp()}.json`);
}

async function importText(text, { name, message } = {}) {
  try {
    const data = JSON.parse(text);
    if (Array.isArray(data?.projects)) {
      const n = workspace.importProjects(data);
      if (data.render) store.setRender(validateProject({ room: [], items: [], render: data.render }).render ?? {});
      toast(n > 1 ? `${n} projets importés.` : 'Projet importé.');
      return;
    }
    const { state, render } = validateProject(data);
    workspace.openPlan(state, render, String(data.name || name || ''));
    store.setTool('select');
    toast(message || `Plan ouvert dans l’onglet « ${store.tab.name} ».`);
  } catch (err) {
    toast(`Import impossible : ${err instanceof SyntaxError ? 'ce fichier n’est pas un JSON valide' : err.message || 'fichier invalide'}`);
  }
}

async function openFile(file) {
  if (file) await importText(await file.text());
}

async function openExample() {
  try {
    const res = await fetch('exemples/plan-exemple.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('exemple introuvable');
    await importText(await res.text(), { name: 'Exemple', message: 'Plan d’exemple ouvert.' });
  } catch (err) {
    toast(`Impossible d’ouvrir l’exemple : ${err.message}`);
  }
}

function exportSvg() {
  if (view !== 'plan') setView('plan');
  downloadBlob(new Blob([plan.exportSvg()], { type: 'image/svg+xml' }), `roomplanner-${stamp()}.svg`);
}

function takeSnapshot() {
  const capture = () => {
    const url = view3d.snapshot();
    if (!url) { toast('Image indisponible : ouvre la vue 3D d’abord.'); return; }
    const a = document.createElement('a');
    a.href = url;
    a.download = `roomplanner-3d-${stamp()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast('Image enregistrée.');
  };
  if (view !== '3d') {
    setView('3d');
    requestAnimationFrame(() => requestAnimationFrame(capture));
  } else capture();
}

// ── Vues et outils ─────────────────────────────────────────────────────────
function setView(next) {
  view = next;
  $('pane-plan').hidden = next !== 'plan';
  $('pane-3d').hidden = next !== '3d';
  document.querySelectorAll('#tabs [data-view]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === next)));
  document.querySelectorAll('#tools [data-tool]').forEach((b) => { b.disabled = next === '3d' && b.dataset.tool !== 'select'; });
  $('btn-grid').disabled = next === '3d';
  if (next === '3d') {
    plan.cancel();
    if (store.ui.tool !== 'select') store.setTool('select');
    say('Vue 3D : glisse un objet pour le déplacer, le fond pour tourner, la molette pour zoomer.', 6000);
  } else say('', 0);
  view3d.setActive(next === '3d');
  if (next === 'plan') plan.render();
}

function syncTools() {
  document.querySelectorAll('#tools [data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === store.ui.tool)));
}
document.querySelectorAll('#tools [data-tool]').forEach((b) => b.addEventListener('click', () => store.setTool(b.dataset.tool)));
document.querySelectorAll('#tabs [data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

let gridOn = true;
$('btn-grid').addEventListener('click', () => {
  gridOn = !gridOn;
  $('btn-grid').setAttribute('aria-pressed', String(gridOn));
  plan.setGrid(gridOn);
});
$('btn-fit').addEventListener('click', () => (view === '3d' ? view3d.resetView() : plan.fit()));
$('btn-reset-view').addEventListener('click', () => view3d.resetView());
$('btn-snapshot').addEventListener('click', takeSnapshot);
// « Pièce » : sélectionne la pièce, dont l'inspecteur montre les réglages (ou la crée si elle n'existe pas).
$('btn-room').addEventListener('click', () => {
  if (store.ui.selected === 'room') store.clearSelection();
  else { store.setTool('select'); store.select({ id: 'room', wall: store.ui.wall }); }
});

// ── Annuler / rétablir ─────────────────────────────────────────────────────
function syncHistoryButtons() {
  const canUndo = store.history.length > 0;
  const canRedo = store.future.length > 0;
  ['btn-undo', 'menu-undo'].forEach((id) => { $(id).disabled = !canUndo; });
  ['btn-redo', 'menu-redo'].forEach((id) => { $(id).disabled = !canRedo; });
  const hasSel = !!(store.ui.selected && store.ui.selected !== 'room') || !!store.ui.light || !!store.ui.group || store.ui.vertex !== null;
  $('menu-duplicate').disabled = !store.sel.ids.length;
  $('menu-delete').disabled = !hasSel;
  $('menu-move').disabled = !(store.sel.ids.length || store.sel.vertices.length);
}

store.subscribe((kind) => {
  if (kind === 'plan') plan.render();
  if (kind === 'select') plan.render();
  if (kind === 'tool') { syncTools(); plan.render(); }
  if (kind === 'savefail') toast('Enregistrement impossible dans ce navigateur (stockage plein ou bloqué). Exporte tes données en JSON.');
  if (kind === 'switch') { plan.cancel(); store.setTool('select'); reframe(); }
  syncHistoryButtons();
});

// En passant d'une variante à l'autre, la vue ne bouge pas si la pièce occupe la même place : on compare mieux.
let framedRoom = '';
function reframe() {
  const { room } = store.state;
  const now = room.length ? JSON.stringify(bounds(room)) : '';
  if (now && now === framedRoom) return;
  framedRoom = now;
  plan.fit();
  view3d.resetView();
}

// ── Menus ──────────────────────────────────────────────────────────────────
const menus = new MenuBar([
  { triggerId: 'menu-file-trigger', dropdownId: 'menu-file-dropdown' },
  { triggerId: 'menu-edit-trigger', dropdownId: 'menu-edit-dropdown' },
  { triggerId: 'menu-help-trigger', dropdownId: 'menu-help-dropdown' },
]);
menus.onAction('menu-shortcuts', () => $('shortcuts').showModal());
menus.onAction('menu-new', () => { workspace.addTab(); if (view !== 'plan') setView('plan'); });
menus.onAction('menu-duplicate-tab', () => $('tab-duplicate').click());
menus.onAction('menu-open', () => $('open-input').click());
menus.onAction('menu-save', exportPlan);
menus.onAction('menu-save-project', exportProject);
menus.onAction('menu-example', openExample);
menus.onAction('menu-export-svg', exportSvg);
menus.onAction('menu-export-png', takeSnapshot);
menus.onAction('menu-undo', () => store.undo());
menus.onAction('menu-redo', () => store.redo());
menus.onAction('menu-duplicate', actions.duplicateSelected);
menus.onAction('menu-delete', actions.deleteSelected);
menus.onAction('menu-select-all', actions.selectAll);
menus.onAction('menu-move', openMove);
$('open-input').addEventListener('change', async (e) => { const f = e.target.files[0]; e.target.value = ''; await openFile(f); });
$('btn-undo').addEventListener('click', () => store.undo());
$('btn-redo').addEventListener('click', () => store.redo());

// Déplacement précis : la fenêtre s'ancre au bouton du panneau de la sélection.
function openMove() {
  const btn = [...document.querySelectorAll('.move-btn')].find((b) => b.getClientRects().length);
  if (!btn) { toast('Sélectionne d’abord un élément, un point ou un mur.'); return; }
  if (btn.disabled) { toast('La sélection est verrouillée.'); return; }
  openPopover($('pop-move'), btn);
  $('moveDist').focus();
  $('moveDist').select();
}

// État vide
$('empty-draw').addEventListener('click', () => store.setTool('wall'));
$('empty-rect').addEventListener('click', () => { actions.makeRectangle(500, 400); plan.fit(); });
$('empty-example').addEventListener('click', openExample);

// ── Nom de l'app : retour à l'accueil, depuis n'importe quelle vue ─────────
$('brand').addEventListener('click', (e) => {
  e.preventDefault();
  closeAllDialogs();
  closePopovers();
  menus.closeAll();
  plan.cancel();
  store.setTool('select');
  store.clearSelection();
  setView('plan');
  plan.fit();
});

// ── Réglages ───────────────────────────────────────────────────────────────
async function openSettings() {
  $('settings').showModal();
  const [version, entries] = await Promise.all([loadVersion(), loadChangelog()]);
  $('s-version').textContent = `v${version ?? '?'}`;
  $('s-changelog').replaceChildren(...entries.map((en) => {
    const li = document.createElement('li');
    const b = document.createElement('b');
    b.textContent = `v${en.version}`;
    li.append(b, ` · ${en.date}`);
    const inner = document.createElement('ul');
    en.changes.forEach((c) => { const l = document.createElement('li'); l.textContent = c; inner.append(l); });
    li.append(inner);
    return li;
  }));
}
$('open-settings').addEventListener('click', openSettings);
$('s-export').addEventListener('click', exportData);
$('s-import').addEventListener('click', () => { $('settings').close(); $('open-input').click(); });

// ── Saisie en cours ────────────────────────────────────────────────────────
// La sélection change dès l'appui, avant que le champ actif ne perde le focus : on valide d'abord
// sa valeur, sinon elle s'appliquerait au nouvel élément. Phase de capture : avant le plan et la 3D.
document.addEventListener('pointerdown', (e) => {
  const field = document.activeElement;
  if (EDITING.test(field?.tagName) && field !== e.target && !e.target.closest('label')?.contains(field)) field.blur();
}, { capture: true });

// ── Clavier ────────────────────────────────────────────────────────────────
window.addEventListener('keydown', (e) => {
  const typing = EDITING.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (document.querySelector('dialog[open]')) return;
  if (mod && key === 'z') { if (typing) return; e.preventDefault(); if (e.shiftKey) store.redo(); else store.undo(); return; }
  if (mod && key === 'y') { if (typing) return; e.preventDefault(); store.redo(); return; }
  if (mod && key === 's') { e.preventDefault(); exportPlan(); return; }
  if (mod && key === 'o') { e.preventDefault(); $('open-input').click(); return; }
  if (typing) return;
  if (mod && key === 'a') { e.preventDefault(); actions.selectAll(); return; }
  if (!mod && key === 'd') { e.preventDefault(); openMove(); return; }
  if (mod && key === 'd') { e.preventDefault(); actions.duplicateSelected(); return; }
  if (key === 'escape') {
    if (e.defaultPrevented) return; // Échap vient de fermer une fenêtre déroulante
    if (plan.isDrafting || store.ui.tool !== 'select') { plan.cancel(); store.setTool('select'); } else store.clearSelection();
    return;
  }
  if ((key === 'delete' || key === 'backspace') && !(store.ui.tool === 'wall' && plan.isDrafting)) {
    if (store.ui.selected || store.ui.light || store.ui.group) { e.preventDefault(); actions.deleteSelected(); }
    return;
  }
  const tools = { v: 'select', s: 'marquee', w: 'wall', o: 'object', m: 'measure' };
  if (!mod && tools[key] && view === 'plan') { store.setTool(tools[key]); return; }
  const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
  if (arrows[key] && !mod && (store.sel.ids.length || store.sel.vertices.length)) {
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    actions.moveSelected(arrows[key][0] * step, arrows[key][1] * step);
  }
});

// ── Démarrage ──────────────────────────────────────────────────────────────
initDialogs();
initPopovers();
const tokens = applyTokens();
store.load();
initTabs();
initPanel({ onSnapshot: takeSnapshot });
syncTools();
syncHistoryButtons();
store.emit('plan');
store.emit('render');
store.emit('switch');
startUpdateCheck({ versionUrl: 'version.json', onUpdated: (v) => toast(`Mis à jour en v${v}`) });

// Une modification récente n'attend pas les 400 ms si la page se ferme ou passe à l'arrière-plan.
window.addEventListener('pagehide', () => store.flush());
document.addEventListener('visibilitychange', () => { if (document.hidden) store.flush(); });
window.addEventListener('storage', (e) => { if (e.key === store.projectsKey) store.adopt(e.newValue); });

window.roomplanner = { store, plan, view3d }; // pratique pour le débogage en console

// ── Fin du chargement ──────────────────────────────────────────────────────
// Les styles des CDN (polices, icônes) sont attendus 4 s au plus : l'app fonctionne sans eux.
const cdnStyles = [...document.querySelectorAll('link[media="print"]')].map((l) => new Promise((done) => {
  l.addEventListener('load', done);
  l.addEventListener('error', done);
}));
const patience = new Promise((done) => { setTimeout(done, 4000); });
const fontsReady = async () => {
  await Promise.all(cdnStyles);
  await Promise.all(['400 16px Inter', '700 16px "Playfair Display"', '16px tabler-icons'].map((f) => document.fonts.load(f).catch(() => {})));
};
await Promise.race([Promise.all([tokens, fontsReady()]), patience]);
clearTimeout(window.loadingTimer);
window.removeEventListener('error', window.loadingFailed);
window.removeEventListener('unhandledrejection', window.loadingFailed);
$('loading').remove();
