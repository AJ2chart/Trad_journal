# Trad Journal

Journal de trading en application web installable (PWA) : fonctionne sur ordinateur et téléphone, hors ligne, avec les données stockées **localement** sur l'appareil (IndexedDB).

## Fonctionnalités

- **Saisie rapide** : une ligne = un trade (date, symbole, sens, quantité, entrée, sortie, stop, setup), validation avec Entrée. Sortie vide = trade ouvert.
- **Page détail** par trade : captures (cliquer, glisser ou coller avec Ctrl+V), raison d'entrée, gestion/sortie, notes, plan respecté, note d'exécution, émotions, erreurs, frais, valeur du point. Sauvegarde automatique.
- **Setups** : liste gérée dans Réglages › Mes setups (description, renommer, fusionner les doublons, archiver), choix en puces à la saisie, R moyen et espérance par setup dans les statistiques.
- **Leçons** : créées depuis un trade (déjà liées) ou depuis la page Leçons, avec catégories et P&L cumulé des trades liés.
- **Statistiques** : P&L net, taux de réussite, profit factor, espérance, R moyen, ratio gain/perte moyen, drawdown max, séries, courbe du P&L cumulé, P&L par mois, détail par setup, erreur, symbole, émotion, respect du plan, jour, long/short. Filtres par période et par sens.
- **Sauvegarde** : export/import JSON (captures incluses) et export CSV.

## Calculs

- P&L = (sortie − entrée) × quantité × valeur du point × (1 si long, −1 si short) − frais
- R = P&L / risque initial, où risque = |entrée − stop| × quantité × valeur du point

## Développement

```bash
npm install
npm run dev      # serveur de dev
npm test         # tests automatiques (calculs, catalogue, setups)
npm run build    # build de production dans dist/
```

### Contrôle navigateur (Contrôle béton)

Parcours complet dans un vrai navigateur, sur 3 tailles d'écran (320, 390 et 1360 px) et 3 jeux de données (normal, extrême, vide) : débordements de blocs et de textes, textes cassés, erreurs JavaScript, clavier mobile, fusion/renommage/archivage des setups, sauvegarde. Il faut Playwright avec Chromium (`npx playwright install chromium`).

```bash
npm run build
npx vite preview --port 4173            # dans un autre terminal
node tests/e2e/setups.e2e.cjs           # 0 alerte attendue
LENT=1 node tests/e2e/setups.e2e.cjs    # même contrôle, processeur ralenti ×6
node tests/e2e/clavier.e2e.cjs          # clavier mobile
node tests/e2e/taille.e2e.cjs           # calcul de la quantité depuis le risque
node tests/e2e/nombres.e2e.cjs          # saisies illisibles refusées, ancienne sauvegarde, CSV, montants en milliards
LENT=1 node tests/e2e/nombres.e2e.cjs   # même contrôle, processeur ralenti ×6
```

Le build (`dist/`) est un site statique : il peut être hébergé n'importe où (GitHub Pages, Netlify, Vercel…) puis installé depuis le navigateur (« Ajouter à l'écran d'accueil »).
