# CLAUDE.md

Journal de trading en PWA (React + TypeScript), hors ligne, données stockées localement dans IndexedDB.

<!-- DÉBUT bloc commun « Façon de travailler » — identique dans Gleamvault, Carnet d'aube et Trad Journal : le modifier partout à la fois -->
## Façon de travailler (demandée par l'utilisateur, valable sur tous ses projets)
- Répondre en français, simplement : l'utilisateur n'est pas développeur. Interface, commentaires et messages de commit en français.
- **Au début de chaque réponse, donner le temps estimé** pour traiter la demande (mise à jour, build, Contrôle béton…).
- **Ne jamais lancer une commande sans l'avoir expliquée avant en mots simples** (ce qu'elle fait, sur quoi, si elle modifie quelque chose). Pas de commandes « au pif ».
- **Ne jamais publier sans l'accord explicite de l'utilisateur** : pas de `git push` sur la branche principale, de PR fusionnée ni de nouvelle version sans son « oui ».
- D'autres sessions Claude modifient aussi le dépôt : toujours `git pull` avant de travailler.
- Les tests vont dans le dépôt (dossier `tests/`), jamais seulement dans un dossier temporaire.
- **Décisions** : lire `docs/decisions.md` avant un chantier ; y ajouter une ligne datée pour chaque choix tranché par l'utilisateur (le quoi et le pourquoi, en une phrase).
- **Contrôle béton** (skill `controle-beton` du compte) après une grosse évolution : zéro alerte tolérée, tout bug laisse un test permanent, rapport jamais tronqué. Relever spontanément toute nouvelle règle utile au Contrôle béton.
- Mobile : un champ de saisie ne doit jamais être recouvert par le clavier ; l'anticiper dès la conception et le vérifier avant de livrer.
- Vérifier et optimiser le code de temps en temps si sa taille ou sa complexité ralentit le travail.
<!-- FIN bloc commun -->

## Propre à Trad Journal

- Design sobre et stoïque : palette graphite / ivoire, serif pour les titres, pas de dégradés, pas de couleurs néon ni d'esthétique « crypto » (type Solana). Réutiliser les variables CSS de `:root` dans `src/styles.css` plutôt que des couleurs en dur.
- Vérifier chaque changement d'interface sur mobile (largeur ~390 px) avec des captures d'écran, en plus du bureau.
- Un push sur `main` met l'app en ligne (GitHub Pages).
- Contrôle béton de ce projet : toujours tester des montants en millions (P&L, quantités, prix) en plus des noms très longs ; dans les tests navigateur, recharger la page après avoir rempli IndexedDB directement (Dexie garde un cache des requêtes). Batterie : `tests/e2e/` (voir README).

## Stack

- Vite 8, React 19, TypeScript strict (`noUnusedLocals`, `noUnusedParameters`), React Router 7 en `HashRouter` (compatible GitHub Pages).
- Dexie 4 + `dexie-react-hooks` (`useLiveQuery`) pour IndexedDB.
- `vite-plugin-pwa` (service worker `autoUpdate`, manifeste dans `vite.config.ts`).
- Polices auto-hébergées via Fontsource : Inter (texte), Instrument Serif (titres), JetBrains Mono (chiffres).
- Tests : Vitest, environnement `node` (`src/*.test.ts` et `tests/*.test.ts`). Contrôle navigateur Playwright dans `tests/e2e/` (voir README), lancé à la main lors d'un Contrôle béton.

## Commandes

```bash
npm install
npm run dev      # serveur de dev Vite
npm test         # vitest run
npm run build    # tsc -b puis vite build → dist/
npm run preview  # sert le build
```

Avant de proposer un commit : `npm test` et `npm run build` (le build fait la vérification de types).

## Structure

- `src/main.tsx` : point d'entrée (HashRouter, service worker, polices, `storage.persist()`).
- `src/App.tsx` : coque, navigation (Journal, Stats, Leçons, Réglages) et routes.
- `src/types.ts` : types `Trade`, `Lesson`, `TradeImage`, `Settings` et `DEFAULT_SETTINGS`.
- `src/db.ts` : base Dexie `trad-journal` (tables `trades`, `images`, `lessons`, `kv`), réglages, sauvegarde/import JSON.
- `src/backup.ts` : fonctions pures de la sauvegarde (réglages à l'import, cellule CSV à virgule décimale), testées dans `tests/backup.test.ts` avec une vraie sauvegarde du 25/11 (`tests/fixtures/`).
- `src/calc.ts` : P&L, frais, risque, R et statistiques (testé dans `calc.test.ts`).
- `src/catalog.ts` : catalogue de symboles par catégorie (crypto, actions, indices, futures, autre) (testé dans `catalog.test.ts`).
- `src/setups.ts` : bibliothèque de setups, logique pure (doublons, renommer/fusionner, orthographe à la saisie), testée dans `tests/setups.test.ts` ; `src/setupStore.ts` : lecture/écriture en base (clé `kv` `setups`) et hook `useSetupLibrary`.
- `src/instruments.ts` : préréglages futures (valeur du point) et paramètres par symbole.
- `src/format.ts` : formatage fr-FR (montants, R, dates, `plural`), `parseNum` (strict : accepte la virgule et les espaces, refuse « 1.234,56 » ou « 12abc »), `badNum`, `numText` (nombre → texte de champ, sans écriture scientifique), `useSettings`.
- `src/components/` : `QuickAdd.tsx` (saisie rapide d'un trade, variantes `bar` et `sheet`), `SymbolPicker.tsx` (choix du symbole), `SetupChips.tsx` (puces de setup), `SetupsSection.tsx` (Réglages › Mes setups), `Charts.tsx`, `Calendar.tsx`, `ImageGallery.tsx`, `Icon.tsx`, `ui.tsx` (petits composants partagés, toasts).
- `src/pages/` : `Journal`, `TradeDetail`, `Stats`, `Lessons`, `Settings`.
- `src/styles.css` : feuille de style unique, variables dans `:root`, points de rupture à 1240, 1080 et 720 px.

## Conventions

- Composants fonctionnels et hooks ; lecture des données via `useLiveQuery`, écritures via les helpers de `db.ts`.
- Nombres affichés avec les fonctions de `format.ts` ; saisie numérique via `parseNum`, valeur initiale d'un champ via `numText`. Une saisie illisible n'est jamais enregistrée en silence : champ en rouge (`aria-invalid`) et message.
- Toute logique de calcul va dans `calc.ts` avec un test Vitest.
- Changer le schéma Dexie = ajouter une nouvelle `version(n)` dans `db.ts`, sans modifier les versions existantes (les données des utilisateurs sont locales).
- Garder le format de sauvegarde JSON compatible avec l'import existant.

## Déploiement

`.github/workflows/deploy.yml` lance `npm ci`, `npm test` et `npm run build` à chaque push, et publie sur GitHub Pages uniquement depuis la branche par défaut (`main`).
