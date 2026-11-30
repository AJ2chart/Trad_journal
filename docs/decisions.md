# Trad Journal — journal des décisions

Une ligne par choix tranché par l'utilisateur : la date, le quoi, le pourquoi. Le plus récent en bas.
Reconstitué le 29 nov. 2026 à partir du code et de l'historique : à compléter ou corriger au fil de l'eau.

## Produit
- 25 nov. 2026 — Journal de trading en app web installable (PWA), utilisable hors ligne sur ordinateur et téléphone.
- 25 nov. 2026 — Données stockées uniquement sur l'appareil (IndexedDB), sans compte ni serveur ; sauvegarde par export/import JSON (captures incluses) et export CSV.
- 25 nov. 2026 — Saisie rapide d'un trade en une ligne, détail du trade (captures, raisons, émotions, erreurs, respect du plan), leçons liées aux trades, statistiques complètes.
- 25 nov. 2026 — Frais en pourcentage ; valeur du point et frais retenus par symbole, avec préréglages pour les futures.
- 25 nov. 2026 — Symboles classés par catégorie (crypto, actions, indices, futures, autre) ; saisie mobile au clavier.
- 30 nov. 2026 — Setups : bibliothèque gérée dans Réglages (description, renommer, fusionner, archiver), choix en puces à la saisie et R moyen + espérance par setup (option A), pour supprimer les doublons et les fautes qui faussaient les stats ; la checklist de critères par setup (option B) pourra venir plus tard par-dessus.
- 30 nov. 2026 — Quantité : libellé selon le symbole (Actions, Contrats, Qté BTC…) et calculette qui la remplit depuis un risque par trade réglé en montant ou en % du capital (arrondi vers le bas, stop vérifié selon long/short), pour éviter de confondre quantité et montant investi ; la saisie à la main reste possible.
- 30 nov. 2026 — Futures connus (ES, NQ, FDAX…) : la valeur du point du préréglage s'applique d'office aux nouveaux trades, même échéance incluse (ESZ5), sauf réglage perso dans Instruments, car l'ES comptait ×1 sans prévenir et faussait le P&L.

## Design
- 25 nov. 2026 — Après une refonte « terminal premium », choix final d'un thème sobre et stoïque : graphite, ivoire, titres en serif, sans dégradés, sans néons ni esthétique « crypto ».
- 30 nov. 2026 — Palette finalisée : gains en vert sauge, pertes en terre cuite, ni dégradé ni couleur en dur (vérifié par un test), pour un thème plus calme et cohérent.

## Technique et organisation
- 25 nov. 2026 — Hébergement gratuit sur GitHub Pages (dépôt public), déploiement automatique après tests et build.
- 29 nov. 2026 — Branche principale renommée `main` (elle portait le nom automatique d'une session Claude).
- 29 nov. 2026 — Journal des décisions tenu dans ce fichier, pour que Claude Code y ait accès.
- 30 nov. 2026 — Contrôle béton : toujours tester des montants en millions, et recharger la page après avoir rempli la base dans les tests navigateur, car ces deux cas ont caché des bugs.
