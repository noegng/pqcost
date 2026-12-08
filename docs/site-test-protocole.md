# Test de lecture du site : fiche de passation

Sert au test qualitatif du PRD `docs/site-readability-prd.md` (§6). Noé mène les séances. Deux séries : la première sur la version publiée avant la branche `site-lisibilite`, la seconde sur la nouvelle version, avec des lecteurs différents mais de profils comparables.

## Recrutement, par série

- 5 personnes qui découvrent le sujet ;
- 3 lecteurs techniques (cryptographie ou blockchain).

## Consignes

- On donne l'objectif, sans nommer de bouton ni de section.
- Le chronomètre tourne jusqu'à la première réponse juste.
- On note le premier clic, chaque demande d'aide et la largeur d'écran.
- Les tâches 1 et 2 commencent sur l'accueil, sur téléphone ; pour les tâches 3 et 4, on alterne téléphone et ordinateur.

| # | Consigne donnée au lecteur | Réponse juste si… | Cible |
|---|---|---|---|
| 1 | « Où en est Solana face au risque quantique ? Citez une prochaine étape annoncée. » | La réponse distingue ce qui est en production, ce qui est testé et ce qui n'est qu'annoncé ; elle nomme une étape et son acteur. | 4 novices sur 5 en 60 s, sans aide |
| 2 | « Trouvez un autre réseau et la source de ce qu'il a fait. » | Le lecteur ouvre la source et dit le niveau atteint (production, implémenté, proposé). | 4 novices sur 5 en 90 s |
| 3 | « Une signature Falcon tient-elle dans une transaction Solana ? Et si la clé est enregistrée une fois ? » | Le lecteur donne la taille en octets et la limite qui s'applique, et explique pourquoi la taille change. | 4 novices sur 5 en 2 min |
| 4 | « Vérifiez un temps de vérification mesuré et citez une limite de la comparaison. » | Le lecteur ouvre la provenance puis le fichier de mesure ou la référence, et cite une limite (machine, source, jeu de paramètres). | 3 lecteurs techniques sur 3 en 2 min |

## Grille d'observation (une ligne par tâche et par lecteur)

`série | lecteur (novice/technique) | appareil et largeur | tâche | temps | premier clic | aides | réponse juste (o/n) | confusion annonce/déploiement (o/n) | remarque`

## En plus des séances

- un parcours complet au clavier ;
- un parcours avec VoiceOver (iOS et macOS) ;
- les liens après une bascule FR/EN.

Ces trois passages restent à faire par Noé : l'agent ne pilote pas de lecteur d'écran.

Une erreur prime sur toutes les autres : lire une étape préparatoire comme une protection. Elle se corrige avant toute autre.
