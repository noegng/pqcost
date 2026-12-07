# Plan du palier 2 : banc de mesures de base (`pqbench`)

> Statut : **réalisé** (voir `docs/journal.md`, palier 2) ; **validé par Noé le 2026-12-07**, bibliothèques en Rust pur (fn-dsa, ml-dsa, slh-dsa), plus ed25519-dalek et blst. Exigences FR-20 à FR-22 (PRD §9.3), format §6.2, conventions CLAUDE.md §5.
> Livré dans `main` et dans `ecole`, depuis la base commune (CLAUDE.md §8).

## 1. Ce qu'on livre

1. **`crates/pqbench`** : un module par schéma derrière `trait Scheme` (PRD §6.1), des bancs Criterion (génération de clé, signature, vérification) et un binaire d'export.
2. **`data/measured/<date>-<schéma>.json`** au format §6.2 : tailles, médiane et intervalle de confiance à 95 % de chaque opération, mémoire pic, environnement complet (CPU, OS, rustc, commit du banc, version exacte de la bibliothèque mesurée, date), `"provenance": "measured"`.
3. **Contrôle FR-22** : un test compare les tailles produites par chaque bibliothèque aux tailles de `params/schemes.toml`. Un écart est affiché et consigné, jamais corrigé (CLAUDE.md §2.7).

Le modèle et le site ne changent pas à ce palier : la bascule « valeurs des papiers / valeurs mesurées » et la page de validation sont le palier 3. Les ratios de vérification de Jump restent `to_verify` jusque-là ; le palier 3 les confrontera aux mesures.

## 2. Schémas et opérations

| Schéma | Opérations mesurées |
|---|---|
| Ed25519 | clé, signature, vérification |
| BLS12-381 (signature dans G2, variante d'Ethereum et d'Alpenglow) | clé, signature, vérification ; agrégation de n signatures d'un même message et vérification de l'agrégat, n ∈ {100, 1000} |
| Falcon-512, Falcon-1024 | clé, signature, vérification |
| ML-DSA-44, -65, -87 | clé, signature, vérification |
| SLH-DSA-128s (et 128f pour comparaison) | clé, signature, vérification |

Message signé : 150 octets, la taille du message d'un transfert simple (`params/solana.toml`), contenu fixe. Clés de test éphémères, graine fixe (reproductible).

## 3. Méthode

- `cargo bench -p pqbench` en `--release` (profil bench), Criterion avec ses réglages par défaut (100 échantillons, intervalle de confiance à 95 % par bootstrap). Médiane et IC95 lus dans `target/criterion/**/new/estimates.json` par le binaire d'export.
- Mémoire pic : allocateur de comptage dans le binaire d'export, sur une génération de clé + signature + vérification. Seul le tas est compté (la pile ne l'est pas) : dit dans le JSON.
- Machine : Apple M5, 10 cœurs, 24 Go, macOS. Pas d'autre charge pendant la mesure ; le JSON donne la date et la machine. Aucune mesure de canal auxiliaire (CLAUDE.md §5).

## 4. Ordre de travail

1. `trait Scheme`, modules par schéma, tests : aller-retour signature/vérification, rejet d'une signature altérée, tailles = `params/` (FR-22).
2. Bancs Criterion.
3. Binaire d'export et validation du JSON (agent `bench-runner`).
4. Mesure complète sur la machine de Noé, journal, passage du `verifier`.

## 5. À trancher par Noé : les bibliothèques mesurées

Les temps mesurés dépendent de l'implémentation autant que du schéma. Ajouter ces dépendances relève de CLAUDE.md §10. Proposition (versions épinglées, justifiées dans le journal) :

| Schéma | Proposé | Pourquoi | Alternatives |
|---|---|---|---|
| Ed25519 | `ed25519-dalek` 3.0.0 | celle qu'utilise l'écosystème Solana (Agave) | — |
| BLS12-381 | `blst` 0.3.17 | référence des clients Ethereum, base des crates BLS de Solana ; C et assembleur | `blstrs` (au-dessus de blst) |
| Falcon | `fn-dsa` 0.4.0 | Rust pur, par Thomas Pornin, auteur de l'implémentation de référence de Falcon | `pqcrypto-falcon` (C de PQClean) |
| ML-DSA | `ml-dsa` 0.1.2 (RustCrypto) | Rust pur, FIPS 204 final | `libcrux-ml-dsa` (vérifiée formellement, optimisée NEON), `fips204` |
| SLH-DSA | `slh-dsa` 0.2.0 (RustCrypto) | Rust pur, FIPS 205 | `fips205`, `pqcrypto-sphincsplus` |

Plus `criterion` 0.8.2 (banc) et un générateur aléatoire à graine (`rand_chacha`), en dépendances du banc seulement : `pqcost-core` et le WASM n'en dépendent pas.

## 6. Risques

- Bibliothèques en version 0.x (fn-dsa, ml-dsa, slh-dsa) : API instable ; versions épinglées, chaque mise à jour passe par le journal.
- Une implémentation lente ou non optimisée fausse le ratio avec Ed25519 : le JSON nomme la bibliothèque, et le palier 3 affiche l'écart avec les chiffres publiés plutôt que de le corriger.
- Mesures sur une seule machine (Apple Silicon) : les validateurs tournent surtout sur x86 ; le banc reste rejouable sous Linux (PRD §10).
