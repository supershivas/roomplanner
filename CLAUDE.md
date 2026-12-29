@.claude/conventions.md

# Roomplanner

## Description

Éditeur de plans de pièce en 2D (murs, colonnes, portes, fenêtres, meubles, lumières) avec visualisation 3D, dont un **rendu réaliste** (lumière du jour selon l'heure, ombres douces, lampes et spots physiques, ciel par les fenêtres, occlusion ambiante, export PNG).

- Catégorie : **secondaire** (socle seulement ; les fonctionnalités avancées ne se développent que sur demande).
- Cible : **mobile et bureau** (mise en page empilée sous 900 px ; l'édition fine reste plus confortable sur ordinateur).
- Production : https://supershivas.github.io/roomplanner/ (GitHub Pages, à confirmer).

## Stack

Vanilla JS statique en modules ES, sans build ni dépendance npm. three.js 0.170 et ses extensions (`OrbitControls`, `RoomEnvironment`, `RectAreaLightUniformsLib`, `RoundedBoxGeometry`, `EffectComposer`, `GTAOPass`…) sont copiés dans `vendor/` (importmap dans `index.html`, aucun CDN pour le code). Polices Inter / Playfair Display / DM Mono et icônes Tabler (webfont) viennent des CDN, comme dans les autres apps. Données : `localStorage` (`roomplanner:projects` : tous les projets et onglets ; `roomplanner:render` ; `roomplanner:plan` n'est lu que pour reprendre un plan d'avant la 1.6), exportables en JSON dans les Réglages ; pas de Supabase.

## Structure

- `index.html`, `css/roomplanner.css` : page unique (en-tête, menus, vues Plan / 3D, inspecteur, fenêtres déroulantes, dialogues natifs `<dialog>`).
- `js/model.js` : constantes, géométrie pure (murs en onglet, ouvertures, porte), validation et export JSON (plan : schéma 7, import dès le 4 ; ensemble de projets : `validateProjects`, format 1).
- `js/store.js` : état, sélection, historique d'annulation (un par onglet), projets, sauvegarde locale. `js/actions.js` : opérations sur le plan.
- `js/selection.js` : déplacement et rotation de la sélection, seul chemin pour la souris, la 3D, le clavier et le déplacement précis. `js/workspace.js` : opérations sur les projets et onglets ; `js/tabs.js` : leur barre.
- `js/plan2d.js` : plan SVG (cotes, aimant, rotation, mesure, zoom / déplacement). `js/panel.js` : inspecteur (propriétés de la sélection), catalogue d'ajout, liste et réglages du rendu. `js/popover.js` : fenêtres déroulantes ancrées à un bouton.
- `js/view3d.js` : scène three.js, modes Éditeur et Réaliste. `js/textures3d.js` : textures procédurales (parquet, carrelage, béton, veinage).
- `js/main.js` : branchement, menus, clavier. `js/tokens.js` : applique `design-tokens.json` aux variables CSS.
- `version.json`, `CHANGELOG.md`. `design-tokens.json`, `mobile.css`, `js/app-update.js` : synchronisés depuis le design system (ne pas éditer).
- `exemples/plan-exemple.json` : plan d'exemple (menu Fichier).

## Exceptions aux conventions

- La palette de contenu (21 couleurs des murs, objets et lumières) et le « papier » du plan (`--stage-bg`, `--plan-*`, `--measure` dans `css/roomplanner.css`) sont propres aux plans, hors tokens. En-têtes, menus, panneau, dialogues et toasts gardent les tokens.
- Thème sombre unique pour l'interface (app secondaire) : pas de bascule clair / sombre.
- Données en local seulement (app secondaire) : l'export JSON des Réglages permet de tout récupérer.

## Pièges connus

- `state.room` est la **face intérieure** des murs (cotes utiles) ; l'épaisseur part vers l'extérieur (`wallRings`). Les ouvertures sont centrées dans l'épaisseur, donc à 6 cm du contour.
- Sélection : simple (`ui.selected` / `light` / `vertex`) ou multiple (`ui.group`). Lire `store.sel` (éléments + sommets) ; un mur sélectionné = ses deux sommets.
- Déplacer des sommets : toujours passer par `captureSelection` ou `carryOpenings`, sinon portes et fenêtres restent en arrière.
- Le plan SVG est redessiné à chaque clic : `click` et `dblclick` n'arrivent pas sur ses éléments. Le double-clic est détecté à la main et la cible cherchée avec `elementFromPoint`.
- La sélection change au `pointerdown`, avant la perte de focus : `main.js` valide d'abord le champ actif (capture), sinon sa valeur irait au nouvel élément.
- Tout objet ajouté à `scene` hors de `content` et `rig` (cadres de sélection) doit être retiré explicitement : `build()` ne vide que ces deux groupes.
- Unités : 1 unité = 1 cm partout (plan, 3D). Les intensités des lumières physiques en dépendent : `LIGHT_K` (`view3d.js`) convertit l'intensité 0–10 de l'interface en candela pour que la loi en 1/d² donne un éclairage lisible à cette échelle.
- Les ombres de la 3D ne sont recalculées que quand la scène change (`shadowMap.autoUpdate = false`) et le sont avec **tous** les murs : un mur masqué par la caméra (vue en coupe) continue de bloquer la lumière.
- `shadow.bias` n'a pas la même échelle selon la lumière : en perspective (spot), 0,0006 vaut environ 8 cm au sol et décolle les ombres ; pour une lampe ou le soleil, environ 1 cm ou moins.
- Les portes et fenêtres se rattachent à un mur par proximité (`wallMatch`) ; leur rotation suit celle du mur. Le sens et le battant de la porte sont calculés une seule fois (`doorSwing`) pour le 2D et la 3D.
- Le plafond (3D réaliste) est invisible à l'écran mais bloque la lumière : il suit la même logique que les murs masqués (visible seulement pendant le calcul des ombres). La lumière du ciel n'arrive que par les `RectAreaLight` des fenêtres et portes-fenêtres, sinon elle fuirait par le haut.
- La lumière indirecte n'est pas calculée : une base ambiante liée au jour (`buildRig`) la remplace. Vérifier un réglage d'éclairage sur trois cas : petite pièce ensoleillée, nuit avec lampe, plan d'exemple.
- Sols : types, teintes et tailles dans `FLOORS` (`model.js`), dessin dans `FLOOR_LOOK` (`textures3d.js`) ; un nouveau revêtement a une entrée dans chacun. Lire l'état avec `floorOf`, qui complète les choix absents (anciens plans). Le plan et la 3D Éditeur les affichent sous un voile blanc ; dans le SVG, le motif (`floorDefs`) survit aux redessins, sinon l'image clignote.
- Catalogue : une autre taille d'un même meuble se déclare dans `OBJECT_PRESETS` (`model.js`), pas comme un nouveau type.
- Verrouillage : `locked` sur objets, colonnes et lumières, `roomLocked` pour les murs. Tout nouveau chemin de modification doit passer par `store.isLocked` / `actions.blocked`.
- L'inspecteur (`#inspector`) n'existe que pour une sélection (objet, colonne, lumière, `'room'` ou sélection multiple) : sans elle il est masqué et `plan2d` conserve l'échelle et le bord gauche quand la largeur change. Tout réglage rare va dans « Plus d'options » ou dans une fenêtre déroulante, pas dans l'inspecteur : il ne doit pas défiler sur un écran de bureau.
- La barre d'espace déplace la vue du plan (glisser) ; elle est ignorée quand un champ ou un bouton a le focus.
- Les modales sont des `<dialog>` : `app-update.js` les considère comme une saisie en cours et diffère le rechargement. Le plan est de toute façon enregistré 400 ms après chaque modification.
- Les anciens fichiers (schéma 4) avaient une couleur par mur (`wallColors`) : seule `wallColor` est lue.
