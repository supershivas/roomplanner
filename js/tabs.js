// Barre des projets et des onglets (pièces ou variantes d'une même pièce).
import { store } from './store.js';
import * as ws from './workspace.js';
import { closePopovers, openPopover } from './popover.js';
import { confirmDialog, textDialog, toast } from './dialogs.js';

const $ = (id) => document.getElementById(id);
const icon = (name) => { const i = document.createElement('i'); i.className = `ti ti-${name}`; i.setAttribute('aria-hidden', 'true'); return i; };

export function initTabs() {
  const list = $('plan-tabs');

  async function renameTab() {
    const name = await textDialog('Renommer l’onglet', 'Nom de la pièce ou de la variante', store.tab.name);
    if (name) ws.renameTab(name);
  }

  function tabNode(tab) {
    const active = tab.id === store.tab.id;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ptab';
    b.dataset.tab = tab.id;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(active));
    b.tabIndex = active ? 0 : -1;
    b.textContent = tab.name;
    b.title = active ? 'Double-clic : renommer' : tab.name;
    return b;
  }

  function render() {
    const hadFocus = list.contains(document.activeElement);
    $('project-name').textContent = store.project.name;
    list.replaceChildren(...store.project.plans.map(tabNode));
    const active = list.querySelector('[aria-selected="true"]');
    active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (hadFocus) active.focus();
    const at = store.project.plans.findIndex((t) => t.id === store.tab.id);
    $('tab-left').disabled = at === 0;
    $('tab-right').disabled = at === store.project.plans.length - 1;

    $('project-list').replaceChildren(...store.workspace.projects.map((p) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'list-item';
      if (p.id === store.project.id) b.setAttribute('aria-current', 'true');
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = p.name;
      const count = document.createElement('small');
      count.textContent = `${p.plans.length} onglet${p.plans.length > 1 ? 's' : ''}`;
      b.append(icon('folder'), name, count);
      b.addEventListener('click', () => { closePopovers(); ws.switchProject(p.id); });
      li.append(b);
      return li;
    }));
  }

  // Un seul écouteur sur la liste : la barre est redessinée entre les deux clics d'un double-clic.
  list.addEventListener('click', (e) => {
    const id = e.target.closest('[data-tab]')?.dataset.tab;
    if (!id) return;
    closePopovers();
    ws.switchTab(id);
  });
  list.addEventListener('dblclick', renameTab);
  list.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation(); // les flèches déplacent sinon la sélection du plan
    const { plans } = store.project;
    const next = plans[plans.findIndex((t) => t.id === store.tab.id) + step];
    if (next) ws.switchTab(next.id);
  });

  const on = (id, fn) => $(id).addEventListener('click', () => { closePopovers(); fn(); });
  on('tab-new', ws.addTab);
  const duplicate = () => { ws.duplicateTab(); toast(`« ${store.tab.name} » créé.`); };
  on('tab-duplicate', duplicate);
  on('tab-duplicate-2', duplicate);
  on('tab-rename', renameTab);
  on('tab-left', () => ws.moveTab(-1));
  on('tab-right', () => ws.moveTab(1));
  on('tab-delete', async () => {
    if (await confirmDialog(`Supprimer « ${store.tab.name} » ?`, 'Cet onglet et son plan seront supprimés définitivement.', 'Supprimer')) ws.deleteTab();
  });
  on('project-new', async () => {
    const name = await textDialog('Nouveau projet', 'Nom du projet', ws.nextProjectName());
    if (name) ws.addProject(name);
  });
  on('project-rename', async () => {
    const name = await textDialog('Renommer le projet', 'Nom du projet', store.project.name);
    if (name) ws.renameProject(name);
  });
  on('project-delete', async () => {
    const n = store.project.plans.length;
    if (await confirmDialog(`Supprimer « ${store.project.name} » ?`, `Le projet et ${n > 1 ? `ses ${n} onglets seront supprimés` : 'son onglet seront supprimés'} définitivement.`, 'Supprimer')) ws.deleteProject();
  });
  list.addEventListener('contextmenu', (e) => {
    const id = e.target.closest('[data-tab]')?.dataset.tab;
    if (!id) return;
    e.preventDefault();
    ws.switchTab(id);
    openPopover($('pop-tab'), $('tab-menu'));
  });

  store.subscribe((kind) => { if (kind === 'workspace') render(); });
  render();
}
