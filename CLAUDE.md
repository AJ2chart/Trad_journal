# CLAUDE.md

Journal de trading en PWA (React + TypeScript), hors ligne, données stockées localement dans IndexedDB.

## Préférences de l'utilisateur

- Répondre en français, et écrire l'interface, les commentaires et les messages de commit en français.
- Design sobre et stoïque : palette graphite / ivoire, serif pour les titres, pas de dégradés, pas de couleurs néon ni d'esthétique « crypto » (type Solana). Réutiliser les variables CSS de `:root` dans `src/styles.css` plutôt que des couleurs en dur.
- Vérifier chaque changement d'interface sur mobile (largeur ~390 px) avec des captures d'écran, en plus du bureau.
- Demander l'accord avant de pousser, d'ouvrir une PR ou de fusionner.

## Stack

- Vite 8, React 19, TypeScript strict (`noUnusedLocals`, `noUnusedParameters`), React Router 7 en `HashRouter` (compatible GitHub Pages).
- Dexie 4 + `dexie-react-hooks` (`useLiveQuery`) pour IndexedDB.
- `vite-plugin-pwa` (service worker `autoUpdate`, manifeste dans `vite.config.ts`).
- Polices auto-hébergées via Fontsource : Inter (texte), Instrument Serif (titres), JetBrains Mono (chiffres).
- Tests : Vitest, environnement `node`.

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
- `src/calc.ts` : P&L, frais, risque, R et statistiques (testé dans `calc.test.ts`).
- `src/catalog.ts` : catalogue de symboles par catégorie (crypto, actions, indices, futures, autre) (testé dans `catalog.test.ts`).
- `src/instruments.ts` : préréglages futures (valeur du point) et paramètres par symbole.
- `src/format.ts` : formatage fr-FR (montants, R, dates), `parseNum` (accepte la virgule), `useSettings`.
- `src/components/` : `QuickAdd.tsx` (saisie rapide d'un trade, variantes `bar` et `sheet`), `SymbolPicker.tsx` (choix du symbole), `Charts.tsx`, `Calendar.tsx`, `ImageGallery.tsx`, `Icon.tsx`, `ui.tsx` (petits composants partagés, toasts).
- `src/pages/` : `Journal`, `TradeDetail`, `Stats`, `Lessons`, `Settings`.
- `src/styles.css` : feuille de style unique, variables dans `:root`, points de rupture à 1240, 1080 et 720 px.

## Conventions

- Composants fonctionnels et hooks ; lecture des données via `useLiveQuery`, écritures via les helpers de `db.ts`.
- Nombres affichés avec les fonctions de `format.ts` ; saisie numérique via `parseNum`.
- Toute logique de calcul va dans `calc.ts` avec un test Vitest.
- Changer le schéma Dexie = ajouter une nouvelle `version(n)` dans `db.ts`, sans modifier les versions existantes (les données des utilisateurs sont locales).
- Garder le format de sauvegarde JSON compatible avec l'import existant.

## Déploiement

`.github/workflows/deploy.yml` lance `npm ci`, `npm test` et `npm run build` à chaque push, et publie sur GitHub Pages uniquement depuis la branche par défaut.
