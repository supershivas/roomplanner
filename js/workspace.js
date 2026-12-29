// Projets et onglets : créer, dupliquer, renommer, ranger, supprimer.
import { store } from './store.js';
import { newKey, newState, normalize, projectForExport, validateProjects } from './model.js';

const isEmpty = (s) => !s.room.length && !s.items.length && !s.columns.length && !s.lights.length;

// « Pièce 1 », « Pièce 2 »… : premier nom libre.
function freeName(base, taken, start = 1) {
  for (let n = start; ; n += 1) if (!taken.includes(`${base} ${n}`)) return `${base} ${n}`;
}
const tabNames = () => store.project.plans.map((t) => t.name);

function insertTab(name, plan) {
  const { project } = store;
  const tab = { id: newKey('t'), name, plan };
  project.plans.splice(project.plans.findIndex((t) => t.id === project.current) + 1, 0, tab);
  store.open(project.id, tab.id);
}

export const addTab = () => insertTab(freeName('Pièce', tabNames()), projectForExport(newState()));

export function duplicateTab() {
  const base = store.tab.name.replace(/ – variante \d+$/, '');
  insertTab(freeName(`${base} – variante`, tabNames(), 2), projectForExport(store.state));
}

// Ouvre un plan (fichier, exemple) dans un nouvel onglet, ou dans l'onglet actuel s'il est vide.
export function openPlan(state, render, name) {
  if (isEmpty(store.state)) {
    if (name) store.tab.name = name;
    store.replace(state, render);
    store.emit('workspace');
    store.emit('switch');
    return;
  }
  insertTab(name || freeName('Pièce', tabNames()), projectForExport(normalize(state)));
  if (render) store.setRender(render);
}

export const switchTab = (id) => { if (id !== store.tab.id) store.open(store.project.id, id); };

export function renameTab(name) {
  store.tab.name = name;
  store.save();
  store.emit('workspace');
}

export function moveTab(step) {
  const { plans, current } = store.project;
  const from = plans.findIndex((t) => t.id === current);
  const to = from + step;
  if (to < 0 || to >= plans.length) return;
  plans.splice(to, 0, plans.splice(from, 1)[0]);
  store.save();
  store.emit('workspace');
}

export function deleteTab() {
  const { project } = store;
  const at = project.plans.findIndex((t) => t.id === project.current);
  if (project.plans.length === 1) project.plans.push({ id: newKey('t'), name: 'Pièce 1', plan: projectForExport(newState()) });
  const next = project.plans[at + 1] || project.plans[at - 1];
  const removed = project.current;
  store.open(project.id, next.id);
  project.plans = project.plans.filter((t) => t.id !== removed);
  store.save();
  store.emit('workspace');
}

export function switchProject(id) {
  const p = store.workspace.projects.find((x) => x.id === id);
  if (p && p.id !== store.project.id) store.open(p.id, p.current);
}

function pushProjects(list) {
  store.workspace.projects.push(...list);
  store.open(list[0].id, list[0].current);
}

export function addProject(name) {
  const id = newKey('t');
  pushProjects([{ id: newKey('p'), name, current: id, plans: [{ id, name: 'Pièce 1', plan: projectForExport(newState()) }] }]);
}
export const nextProjectName = () => freeName('Projet', store.workspace.projects.map((p) => p.name), store.workspace.projects.length + 1);

export function renameProject(name) {
  store.project.name = name;
  store.save();
  store.emit('workspace');
}

export function deleteProject() {
  const { projects } = store.workspace;
  const removed = store.project.id;
  if (projects.length === 1) addProject('Mon projet');
  else {
    const at = projects.findIndex((p) => p.id === removed);
    switchProject((projects[at + 1] || projects[at - 1]).id);
  }
  store.workspace.projects = store.workspace.projects.filter((p) => p.id !== removed);
  store.save();
  store.emit('workspace');
}

// ── Fichiers ──
export function exportProjects(projects = store.workspace.projects) {
  store.commit();
  const { format, schemaVersion } = store.workspace;
  return { format, schemaVersion, exportedAt: new Date().toISOString(), render: { ...store.render }, projects };
}

// Ajoute les projets d'un fichier à ceux déjà présents, sans rien remplacer. Renvoie leur nombre.
export function importProjects(data) {
  // Les identifiants sont refaits : le même fichier peut être importé deux fois.
  const fresh = data?.projects && {
    ...data,
    projects: data.projects.map((p) => ({
      ...p, id: null, current: null, plans: (Array.isArray(p?.plans) ? p.plans : []).map((t) => ({ ...t, id: null })),
    })),
  };
  const { projects } = validateProjects(fresh, { strict: true });
  data.projects.forEach((p, i) => {
    const at = (p.plans || []).findIndex((t) => t.id === p.current);
    if (at > 0) projects[i].current = projects[i].plans[at].id;
  });
  // Première ouverture sur un appareil : le projet vide de départ laisse la place.
  const blank = store.workspace.projects.length === 1 && store.project.plans.length === 1 && isEmpty(store.state) ? store.project.id : null;
  const names = store.workspace.projects.filter((p) => p.id !== blank).map((p) => p.name);
  for (const p of projects) if (names.includes(p.name)) p.name = `${p.name} (importé)`;
  pushProjects(projects);
  if (blank) {
    store.workspace.projects = store.workspace.projects.filter((p) => p.id !== blank);
    store.save();
    store.emit('workspace');
  }
  return projects.length;
}
