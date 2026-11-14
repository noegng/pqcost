# Plan — Palier 1 : dashboard centré sur les évolutions de protocole

> Branche `palier-1-dashboard`. Exigences couvertes : FR-07, FR-10 à FR-18, FR-72 (PRD v0.2). À valider par Noé avant toute implémentation.

## 1. Objectif

Un site statique dont la **page d'accueil** montre où en sont réellement les protocoles (Solana d'abord, puis les autres chaînes), mesure par mesure. Chaque mesure est datée et sourcée, et chiffrée par `pqcost-core` quand un calcul existe. Un **explorateur** permet ensuite de faire varier le modèle (schéma, TPS, `n`, rétention, matériel).

## 2. Décisions à valider

| # | Décision | Recommandation | Alternative écartée |
|---|---|---|---|
| D1 | Emballage WASM | crate `pqcost-wasm`, `wasm-bindgen` épinglé, construit avec `wasm-bindgen-cli` de la même version ; expose seulement `evaluate_json`, `catalog_json`, `state_json`, `migration_json` (des chaînes JSON) | appels `extern "C"` à la main : demandent de l'`unsafe`, interdit ; `wasm-pack` : un outil de plus, rien de gagné |
| D2 | Pile du front | Vite + TypeScript strict, **sans framework** ; graphiques en SVG avec Observable Plot (export direct des figures pour le mémoire) | React : trop lourd pour 2 pages ; uPlot : rendu canvas, figures moins faciles à exporter |
| D3 | Source de la page d'accueil | nouveau fichier `params/protocol_state.toml`, **validé par `pqcost-core`** (`deny_unknown_fields`, source et statut obligatoires) et servi par `state_json()`. `docs/etat-des-lieux.md` reste le texte d'analyse ; le TOML est la source de l'UI | données en JSON dans `web/` : aucune validation de provenance |
| D4 | Lien mesure → chiffre (FR-16) | chaque entrée peut citer un `showcase` : une requête du cœur figée (même format que `tests/scenarios/`). L'UI l'évalue en WASM et affiche les champs désignés | chiffres recopiés dans le TOML : interdit (§2.2) |
| D5 | Entiers > 2^53 | aucun changement d'API : un `JSON.parse` avec reviver qui utilise le texte source et convertit en `BigInt` les entiers non sûrs | octets en chaînes dans l'API : changement cassant |
| D6 | BLS 96 / 192 o (§14.2) | ne pas trancher : l'UI montre **les deux** côte à côte, avec un badge `to_verify` | choisir un défaut : décision non sourcée |
| D7 | Déploiement | build statique vérifié en CI ; **pas de publication sur GitHub Pages** avant ta décision sur la visibilité (§14.4) | déployer tout de suite |

## 3. Coût de migration des comptes (FR-07)

Module `migration.rs`, appelé par un point d'entrée séparé `migration_json` : `evaluate` et l'API v1 restent inchangés.

- **Entrées** : schéma PQ cible, nombre de comptes `A` (saisi par l'utilisateur ; aucun chiffre sourcé pour l'instant), part du débit réservée `r` (en pour-mille), TPS du réseau.
- **Paramètres** (nouvelle section `[migration.*]` dans `params/solana.toml`) :
  - `anza-seed-proof.proof_bytes` ≈ 400 000 o : `paper`, `to_verify`, car le billet d'Anza dit « environ » ;
  - `anza-seed-proof.prove_ns` ≈ 55 ms : `paper`, `to_verify` ; donnée à titre d'information, ce n'est **pas** un temps de vérification ;
  - pas de temps de vérification publié : charge CPU `null` et résultat `incomplete`, comme pour les schémas sans mesure ;
  - partie fixe du message de chaque transaction de morceau (`chunk_message_bytes` = 150 o) : **hypothèse** (`assumption`, `to_verify`) ; charge utile = limite − (préfixe + signature du payeur + partie fixe), calculée pour 1232 et 4096 o.
- **Sorties** : la preuve tient-elle dans 1232 o / 4096 o (non) ; `k` transactions par compte ; octets totaux ; ledger ajouté ; durée minimale `A × k / (r × TPS)` ; trace de provenance.
- **Tests d'abord** : 2 scénarios calculés à la main (Falcon-512, ML-DSA-44) ; propriétés : `k` croît avec la taille de la preuve et la durée décroît avec `r`.

## 4. Format de `params/protocol_state.toml` (D3)

```toml
[[measure]]
id = "solana-v1-tx-4096"
chain = "solana"
surface = "accounts"            # accounts | propagation | consensus | programs | standard
level = "production"            # production | implemented | proposed | research
title = "Transactions v1 de 4096 o (SIMD-0296 / SIMD-0385)"
since = "2026-09-15"            # facultatif
source = "https://solana.com/upgrades/larger-transaction-sizes"
retrieved = "2026-11-14"
status = "read"                 # read (lu) | to_verify (à vérifier)
summary = "Fait de la place pour une signature PQ ; ne protège rien par elle-même."
showcase = "falcon-carried-1232-vs-4096"   # facultatif, renvoie à web/showcases/*.json
```

Tests : chaque entrée a une source et un statut ; les `id` sont uniques ; chaque `showcase` cité existe et passe dans `evaluate` ; au moins une entrée par niveau pour Solana.

## 5. Contenu du dashboard

**Accueil, « Où en sont les protocoles » (FR-15 à FR-17, FR-72)**
- Matrice surface × niveau pour Solana (comptes, propagation, consensus, programmes), puis un tableau pour les autres chaînes, entièrement badgé `à vérifier` tant que les sources primaires n'ont pas été relues.
- Pour chaque mesure : date, source cliquable, badge `lu` / `à vérifier`, et le chiffre du modèle s'il existe.
- Quatre avant/après chiffrés :
  1. Falcon-512 dans 1232 o puis 4096 o (1714 o : passe de « ne tient pas » à « tient ») ;
  2. clé portée puis clé enregistrée, qui correspond à la stratégie de migration d'Anza ;
  3. QC BLS (96 et 192 o) puis signatures Falcon individuelles puis Aerie, à `n` variable : le cas d'Alpenglow ;
  4. coût de migration des comptes (FR-07).

**Explorateur (FR-10 à FR-13)**
- Contrôles : schéma (et hybride), signataires, clé portée ou enregistrée, TPS, `n`, rétention, matériel (profil de référence ou valeurs saisies).
- Indicateur « tient / ne tient pas » pour 1232 et 4096 o ; courbes de la taille de QC en fonction de `n` par famille ; frontière de saturation par schéma avec son facteur limitant ; bande passante et ledger.
- Avertissements visibles : `upper_bound`, `beyond_published_range`, `incomplete`.

**Partout** : badge de provenance (`spec` / `paper` / `measured` / `assumption`) et `to_verify` sur chaque valeur, alimenté par la `trace` du cœur ; aucun calcul en TypeScript.

## 6. Étapes (tests avant code, un commit par étape)

1. `migration.rs` et ses paramètres, avec tests et scénarios (§3).
2. `state.rs` et `params/protocol_state.toml`, rempli depuis `docs/etat-des-lieux.md` ; tests (§4).
3. Crate `pqcost-wasm`, bindings et test de fumée en Node (`evaluate_json` sur le scénario 02).
4. Squelette `web/` : Vite + TS strict, chargement du WASM, parseur BigInt (D5), composant de badge.
5. **Test d'acceptation FR-14** (Vitest, WASM sous Node) : les 5 scénarios de référence donnent les mêmes valeurs que `tests/scenarios/*.json`.
6. Page d'accueil (§5), contrôlée avec `agent-browser` (erreurs console, capture écran et mobile).
7. Explorateur et graphiques.
8. CI : build du WASM, `npm ci`, `tsc --noEmit`, `vitest`, `vite build`.
9. Passage du `verifier`, corrections, entrée au journal, mise à jour de `docs/etat-des-lieux.md` (FR-73).

Délégation possible : l'étape 4 et le CSS à `implementer` (sonnet), une fois que les étapes 1 à 3 ont figé les interfaces.

## 7. Dépendances nouvelles (versions exactes, à justifier dans le journal)

- Rust : `wasm-bindgen` (et `wasm-bindgen-cli` de la même version).
- Web : `vite`, `typescript`, `vitest`, `@observablehq/plot`. Rien d'autre sans accord.

## 8. Critères de fin

- Les 5 scénarios de référence sont identiques entre le cœur et le dashboard (test vert).
- L'accueil couvre toutes les mesures « en production » et « implémenté » de l'état des lieux, avec source, date et chiffre quand il existe.
- Coût de migration testé et affiché, `incomplete` sur le CPU tant qu'aucun temps de vérification n'est sourcé.
- `fmt`, `clippy`, tests Rust et web, build WASM et build Vite propres en CI ; aucune requête réseau à l'exécution.
- Passage du `verifier` consigné ; `to_verify` restants listés au journal.

Effort estimé : 5 à 6 jours.

## 9. Hors périmètre de ce palier

Authentification des shreds ; données mesurées (palier 3) ; données réelles Solana (palier 4) ; publication du site (D7).
