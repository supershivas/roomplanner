// Fenêtres déroulantes ancrées à un bouton (catalogue, liste, rendu, couleurs).
// Position fixe : la barre d'outils défile horizontalement et couperait un élément absolu.
const $ = (id) => document.getElementById(id);
let current = null; // { pop, anchor }

export function closePopovers() {
  if (!current) return;
  current.pop.hidden = true;
  current.anchor.setAttribute('aria-expanded', 'false');
  current = null;
}

export function openPopover(pop, anchor) {
  closePopovers();
  pop.hidden = false;
  anchor.setAttribute('aria-expanded', 'true');
  const a = anchor.getBoundingClientRect();
  const margin = 12;
  const width = Math.min(pop.offsetWidth, window.innerWidth - margin * 2);
  const left = Math.max(margin, Math.min(a.left, window.innerWidth - width - margin));
  // Sous le bouton, ou au-dessus s'il y a plus de place (bouton en bas d'un écran de téléphone).
  const below = window.innerHeight - a.bottom - 6 - margin;
  const above = a.top - 6 - margin;
  const up = pop.scrollHeight > below && above > below;
  pop.style.left = `${left}px`;
  pop.style.top = up ? 'auto' : `${a.bottom + 6}px`;
  pop.style.bottom = up ? `${window.innerHeight - a.top + 6}px` : 'auto';
  pop.style.maxHeight = `${up ? above : below}px`;
  current = { pop, anchor };
}

// Ferme la fenêtre dont le bouton a disparu (inspecteur masqué, autre sélection).
export function closeOrphanPopover() {
  if (current && !current.anchor.getClientRects().length) closePopovers();
}

export function togglePopover(pop, anchor) {
  if (current?.pop === pop) closePopovers();
  else openPopover(pop, anchor);
}

export function initPopovers() {
  document.querySelectorAll('[data-pop]').forEach((btn) => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); togglePopover($(btn.dataset.pop), btn); });
  });
  // pointerdown et non click : le plan redessine l'élément pressé, qui n'émet alors pas de click.
  document.addEventListener('pointerdown', (e) => {
    if (current && !current.pop.contains(e.target) && !current.anchor.contains(e.target)) closePopovers();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && current) { closePopovers(); e.preventDefault(); } });
  // Sur mobile, le clavier virtuel redimensionne la page : la saisie en cours reste ouverte.
  window.addEventListener('resize', () => { if (!current?.pop.contains(document.activeElement)) closePopovers(); });
}
