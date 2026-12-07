# Plan du palier 5 : mesurer l'agrégation post-quantique (RQ3)

> Statut : **validé par Noé le 2026-12-07** ; **réalisé**, voir `docs/journal.md`, palier 5. Exigences FR-50, FR-51 et FR-52 (PRD §9.6). Livré dans `main` et dans `ecole`, depuis la base commune (CLAUDE.md §8).
> Décisions de Noé (2026-12-07) : accès aux dépôts GitHub pour le dérisquage ; n = 10 000 obligatoire là où c'est faisable ; trois familles (leanVM, Lemur, Falcon + LaBRADOR), chaque limite affichée ; signataires Lemur recopiés, et affichés comme tels.

## 1. Dérisquage (fait le 2026-12-07, Apple M5, 10 cœurs, 24 Go)

| Famille | Dépôt, commit, licence | Résultat |
|---|---|---|
| XMSS agrégé par preuve (FR-50, « leanMultisig ») | `leanEthereum/leanVM` `4c68f7e` (leanMultisig a été renommé leanVM), MIT/Apache-2.0 | **prouvé** à n = 100, 1 000, 10 000 (taux WHIR 1/4) : preuve de 168, 195 et 238 Kio ; preuve en 0,13, 1,45 et 39 s ; vérification en 8, 17 et 54 ms ; pic de 0,45, 2,2 et 9,7 Go (`--low-memory` à 10 000). Signataires distincts, générés et mis en cache par leanVM. |
| Multi-signature lattice synchronisée | `lemur-sig/lemur` `0a32529` (artefact d'ePrint 2026/1161), MIT | **prouvé** à N = 1 024 et 8 192 : signature agrégée de 185,5 Kio (N = 1 024) ; agrégation en 1,74 et 7,44 s ; vérification en 24 et 172 ms ; pic 10,8 Go. Un seul jeu de paramètres (τ = 20, N = 1 024) ; 8 192 est « dans le profil », au-delà l'auteur parle de run hors spécification. Une clé coûte 6 min (arbre de 2^20 créneaux) : 2 signataires distincts, recopiés jusqu'à N. |
| Falcon-512 + LaBRADOR (FR-50) | `NethermindEth/condor-rs` `184c2e3` | **écarté** : l'exemple prouve un témoin aléatoire, pas de vraies signatures Falcon. |
| Falcon-512 + LaBRADOR (FR-50) | `partylikeits1983/aggregate-falcon-rs` `c2e8e86`, MIT, auteur tiers, mai 2026, non audité | **prouvé** à n = 8 (73 Kio, 4,2 s au total, 1,5 Go) et n = 64 (82 Kio, 21 s, 10,2 Go). n = 1 000 hors de portée (son README : échec à 512 par manque de mémoire). Vérification non succincte (secondes, pas millisecondes). |

Paramètres `paper` déjà présents dans `params/consensus.toml` et contrôlés par ces mesures : leanVM (1 550 signatures, 338 Kio, commit `44635ca`), Lemur (380 Ko pour 2^20 signataires). Falcon + LaBRADOR n'y a pas de valeur : ses mesures seront « nouveau ».

## 2. Ce qu'on livre

1. **FR-50/52 : un crate `crates/pqagg`** avec `trait Aggregator` (PRD §6.1) et un module par famille. Dépendances Git épinglées sur les commits ci-dessus (`rev = "…"`), justifiées dans le journal.
2. **FR-51 : un binaire d'export** qui mesure, pour chaque famille et chaque n, la taille agrégée, le temps d'agrégation, le temps de vérification et la mémoire pic, et écrit `data/measured/agg-{date}-{famille}-{n}.json`.
3. **Le site** : une section « Agrégation » sur la page Validation (mesuré face aux valeurs `paper`, et les limites de chaque famille).

### Les n mesurés

| Famille | n |
|---|---|
| leanVM XMSS | 100, 1 000, 10 000 |
| Lemur | 100, 1 024, 8 192 ; 10 000 tenté, marqué « hors profil » s'il aboutit |
| Falcon + LaBRADOR | 8, 32, 64, puis le plus grand n ≤ 100 qui tient en mémoire |

## 3. Architecture

- **`crates/pqagg` hors du workspace principal** (son propre `[workspace]` et son `Cargo.lock`). Raisons : leanVM compte des dizaines de crates (52 s de build) ; `cargo test --workspace`, la CI et le WASM ne doivent pas en dépendre ; aucune de ces dépendances n'entre dans `pqcost-core`. La CI construit `pqagg` dans un job à part, sans lancer les mesures.
- **Un processus par mesure.** Le binaire relance chaque couple (famille, n) dans un processus enfant : la mémoire pic d'une mesure ne pollue pas la suivante, et leanVM sérialise déjà ses preuves par un verrou global. Mémoire pic : allocateur `peak_alloc` (déjà utilisé par `pqbench`) dans l'enfant.
- **Temps** : pas de Criterion (une preuve à 10 000 prend 39 s). Un passage d'échauffement, puis k passages mesurés (k = 5 si n ≤ 1 000, 3 au-delà) : médiane, min, max. Le JSON garde chaque passage.
- **Réglages des familles, enregistrés dans le JSON** : leanVM, prouveur `experimental`, taux WHIR 1/2 (comme le paramètre `paper`) et 1/4 (en-tête du README), `--low-memory` seulement si nécessaire ; Lemur, profil `D256_K4` ; aggregate-falcon-rs, ses réglages par défaut. `target-cpu=native` comme leanVM le demande, noté dans `env`.
- **`pqcost-core`** gagne la lecture de ces JSON (mêmes règles qu'au palier 3 : provenance `measured`, un seul run, `-dirty` donne `to_verify`) et le calcul des écarts avec les points `paper` ; le WASM l'expose, le TypeScript affiche.

### Format JSON (extension de PRD §6.2)

`family`, `construction`, `library {name, repo, commit}`, `n`, `distinct_signers`, `settings` (taux, prouveur, profil), `sizes.aggregate_bytes`, `timings_ns.aggregate` et `.verify` (`median`, `min`, `max`, `samples`, `runs`), `peak_memory_bytes`, `env` (comme le palier 2), `provenance = "measured"`, `notes` (limites connues, en clair).

## 4. Critères d'acceptation

- Trois familles mesurées aux n ci-dessus, en `--release`, sur un commit propre ; `distinct_signers` exact pour chacune.
- Chaque agrégat mesuré est vérifié (`verify_aggregate` vrai), et un agrégat altéré est refusé (test).
- Tests de `pqagg` : n petit (n = 4) pour chaque famille, tailles cohérentes avec `aggregate_size(n)`.
- Le cœur lit les JSON réels ; refuse un JSON incohérent ; écarts leanVM et Lemur calculés face aux points `paper`.
- La page Validation affiche les trois familles, avec badges, liens vers les JSON et limites écrites.
- `cargo fmt`, `clippy -D warnings`, tests, WASM, vitest, build, `check-rendered` verts ; passage du `verifier` ; journal.

## 5. Écarts au PRD, assumés

- FR-50 cite condor-rs pour Falcon + LaBRADOR : remplacé par aggregate-falcon-rs, seule implémentation publique trouvée qui agrège de vraies signatures.
- FR-51 demande n = 10 000 : atteint pour leanVM ; Lemur s'arrête à 8 192 dans son profil ; Falcon + LaBRADOR à n ≤ 100.
- Lemur : signataires recopiés (même méthode que ses auteurs).
- « leanMultisig » est devenu leanVM ; la version mesurée (`4c68f7e`) n'est pas celle du paramètre `paper` (`44635ca`) : l'écart mêlera donc l'évolution du code et la machine.

## 6. Ordre de travail

1. Squelette `pqagg` + `trait Aggregator` + leanVM à n = 4 (test).
2. Lemur, puis Falcon + LaBRADOR, chacun avec son test.
3. Binaire d'export, processus enfants, JSON ; run complet (≈ 2 h, surtout les clés Lemur et leanVM à 10 000).
4. Cœur, WASM, page Validation.
5. `verifier`, journal, fusion dans `ecole` ; commande de fusion dans `main` pour Noé.
