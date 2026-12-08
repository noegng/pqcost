# Plan — lisibilité du site (PRD `docs/site-readability-prd.md`)

Statut : validé par Noé le 2026-12-08 (ligne `main` seule, lots A et B d'affilée, textes rédigés par l'agent et relus par Noé avant fusion).

## Principe

On ne touche ni au modèle ni aux mesures. On réordonne, on nomme et on relie ce qui existe déjà. Tout nouveau texte factuel vit dans `params/` avec sa source, comme le reste de l'accueil. La comparaison des dates (« échéance passée ») reste dans `home-model.ts`, à côté de `recent()` : c'est de la présentation, pas du modèle.

## Lot A — orientation (P0)

### A1 · Accueil réordonné

Nouvel ordre : bilan daté (`#haut`), « Ce qui vient ensuite » (`#suite`), Solana (`#solana`), Ailleurs (`#ailleurs`), puis Depuis un mois, Données réelles, Chronologie, Chiffres, Légende.

- Héros : la date du relevé, la question « Où en sont les signatures post-quantiques sur Solana ? », trois phrases de conclusion et la prochaine étape annoncée, avec un lien vers sa source.
- Les phrases viennent d'une nouvelle table `[synthesis]` dans `protocol_state.toml` : FR, EN, et les `measure` qui la fondent. Chaque phrase renvoie à sa fiche. La prochaine étape est lue dans le premier `[[event]]` Solana de type `target`, et n'est pas réécrite.
- Le texte pédagogique sur les signatures passe dans une aide repliable sous la conclusion.
- Actions : « Voir ce qui fonctionne déjà » (`#solana`) et « Comparer les réseaux » (`#ailleurs`).
- Sur un écran bas, l'Acropole passe après la conclusion.

### A2 · Navigation stable

- En-tête : trois liens fixes, « État des lieux », « Simuler un scénario » et « Vérifier les mesures ». La page courante porte `aria-current`.
- Le rail actuel, au survol, devient un sommaire textuel repliable (`<details>`), visible sur ordinateur et sur téléphone.
- Un clic dans le sommaire inscrit `#section` dans l'URL (`history.pushState`). Recharger la page ou utiliser Retour ramène à la section. Les anciennes ancres restent valides : `#nouveau`, `#reel`, `#chronologie`, `#fig-*`, `#m-*`.
- Après un changement de page, le focus va sur le `h1`.
- Si le modèle WASM ne charge pas, la page propose un lien vers `docs/etat-des-lieux.md` sur GitHub.
- Les chemins du pied de page (`sources.md`, `journal.md`) deviennent des liens vers GitHub.

### A3 · « Ce qui vient ensuite »

Deux groupes, chacun en lignes « acteur · étape · statut · critère de réalisation · source » :

1. **Engagements des réseaux** : les `[[event]]` de type `target`. On leur ajoute deux champs, `actor` (Anza, Sui, EF…) et `done_when` (FR/EN, ce qu'il faudra constater). Une échéance dépassée et non confirmée s'affiche « échéance passée, activation à vérifier ». La date garde sa précision : jour, mois ou année.
2. **Prochaines expériences de pqcost** : des `[[step]]` en fin de `protocol_state.toml`. Le plan prévoyait un `roadmap.toml` à part ; on les a mis dans le même fichier pour garder un seul chargeur et une seule validation. Chaque étape contient une question (FR/EN), un statut (`available` → « Mesures disponibles », `planned`, `open`), une date facultative (« date ouverte » sinon), des références (plan, journal) et la date de relecture par l'auteur (`reviewed`). Tant que `reviewed` manque, l'interface affiche « statut à confirmer par l'auteur ».
   Brouillon, à relire par Noé :
   - palier 5, agrégation : mesures disponibles ;
   - palier 6, `pqsim` (RQ5) : prévu, date ouverte ;
   - banc Linux x86 : à arbitrer, date ouverte.

### Recette A

- `check-rendered` : à 390 × 844, la date et la conclusion tiennent dans le premier écran ; aucun débordement à 320 px.
- Chaque section du sommaire a une ancre qui survit à un rechargement.
- Les trois liens de l'en-tête sont présents sur les trois routes.
- Une échéance dépassée s'affiche avec sa réserve.
- Le repli WASM a son lien.
- Tests vitest de `home-model` : ordre des groupes, échéance passée, précision des dates.
- Les deux langues sont vérifiées.
- Passage agent-browser à 1 440 et 390 px, au clavier, avec un échec WASM simulé.

## Lot B — lecture approfondie (P1), après validation du lot A

- **B1 :** un glossaire à la première occurrence (réseau principal, réseau d'essai, signature, consensus). Chaque chaîne de « Ailleurs » commence par l'usage concerné et le niveau atteint.
- **B2 :** l'explorateur s'ouvre sur un exemple résolu (Falcon, clé portée puis enregistrée), avec le réglage principal et son verdict sur un même écran. Les autres champs sont regroupés par question dans des panneaux repliables. Les cinq scénarios et la bascule publié/mesuré ne changent pas.
- **B3 :** chaque tableau de validation commence par une phrase d'enseignement et une limite. Trois libellés distincts : donnée absente, paramètres différents, à vérifier.
- **B4 :** lien d'évitement, annonces `aria-live` concises lors d'un recalcul, contraste des petits libellés, `prefers-reduced-motion`, passage VoiceOver.

## Hors périmètre

- Les tests avec des lecteurs (PRD §6) : c'est Noé qui les mène. La fiche des tâches et la grille d'observation sont dans `docs/site-test-protocole.md`.
- Nouveaux réseaux, nouveaux bancs, révision des hypothèses.

## À valider

- Ligne Git.
- Le contenu de `[synthesis]` et de `roadmap.toml` : je rédige, Noé relit avant fusion.
- Faut-il livrer le lot A seul, pour garder la version actuelle comme référence du premier test ?
