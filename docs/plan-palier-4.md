# Plan du palier 4 : rejeu Solana

> Statut : **validé par Noé le 2026-12-07** (RPC public sans clé, 300 blocs répartis sur la dernière epoch complète). Répond à RQ2 (PRD §5) : quelle part des transactions Solana réelles dépasserait 1232 ou 4096 octets avec Falcon ou ML-DSA ?
> Livré dans les deux branches (`main` et `ecole`), depuis la base commune (CLAUDE.md §8).

## 1. Ce qu'on livre

1. **`crates/solana-replay`** (binaire, `anyhow`) : récupère un échantillon de blocs du réseau principal par RPC public, en lecture seule et à débit limité (FR-40). Pas de clé, aucune transaction envoyée.
2. **`data/replay/<date>.json`** : la distribution observée, pas les transactions (FR-41, FR-43). Fichier léger.
3. **`pqcost-core::replay`** : pour chaque schéma, part des transactions qui dépasseraient 1232 et 4096 o si chaque signature Ed25519 était remplacée (FR-42). Le calcul réutilise `tx_size` : aucune logique en TypeScript.
4. **Site** : un onglet ou une section « données réelles » dans l'explorateur, et une phrase dans la réponse Solana de l'accueil (« sur N transactions observées, X % ne tiendraient plus avec Falcon-512 »). Badge `measured`.

## 2. Données collectées

Pour chaque transaction de l'échantillon, seulement :

| Champ | Pourquoi |
|---|---|
| format (`legacy`, `v0`, `v1`) | la limite de 4096 o ne vaut que pour v1 ; v0 utilise des tables d'adresses |
| taille du message (octets, exacte) | entrée de `tx_size` |
| nombre de signatures | chaque signature remplacée change la taille |
| catégorie : vote, transfert simple, autre | FR-41 ; les votes pèsent différemment selon Alpenglow |

Stockage : un histogramme exact `(format, taille du message, signatures, catégorie) → nombre`. Pas d'arrondi, donc le calcul de dépassement est exact. Quelques milliers d'entrées au plus.

Métadonnées du fichier (reproductibilité, CLAUDE.md §2.5) : RPC utilisé, plage d'epochs et de slots, méthode d'échantillonnage, nombre de blocs et de transactions, blocs manquants, date, commit, version de Rust.

## 3. Calcul (pqcost-core)

Pour chaque entrée de l'histogramme et chaque variante (schéma × clé portée ou enregistrée) :
taille = préfixe + n × signature PQ (+ n × clé PQ si portée) + message.
On compte les transactions au-dessus de 1232 et de 4096 o, pondérées par leur nombre, et on rend aussi la médiane et le 99e centile des tailles. Votes inclus et exclus, séparément.

Tests : valeurs connues (transfert simple → 215 o en Ed25519), propriétés (la part qui dépasse croît avec la taille de signature), et un petit histogramme fixe dont le résultat est calculé à la main.

## 4. Ordre de travail

1. Format JSON et fonction `replay` dans `pqcost-core`, testés sur des données fabriquées (pas de réseau).
2. Collecteur `solana-replay` : client RPC, décodage du format binaire (`getBlock` en base64), histogramme, export. Tests de décodage sur des transactions de référence.
3. Collecte réelle depuis la machine de Noé, une fois l'échantillon validé.
4. Affichage sur le site (explorateur, puis accueil), contrôles de rendu.
5. Passage du `verifier`, journal.

## 5. Dépendances (à justifier dans le journal)

- `ureq` (client HTTP bloquant, léger) ou `reqwest` en mode bloquant : `ureq` proposé.
- `base64`, `serde_json` (déjà présent).
- Pas de SDK Solana : le format binaire (compact-u16, en-tête, clés, instructions) est déjà documenté et vérifié au palier 0 ; un décodeur de ~150 lignes suffit, ce qui évite une dépendance lourde.

## 6. À trancher par Noé

1. **RPC** : point d'accès public `api.mainnet-beta.solana.com` (sans clé, limité à environ 100 requêtes par 10 s ; `getBlock` est coûteux) ou fournisseur gratuit avec clé (Helius, QuickNode, Triton) ?
2. **Échantillon** : nombre de blocs et répartition (ex. 300 blocs répartis uniformément sur la dernière epoch complète ; en pratique environ 390 transactions par bloc, soit 117 531 transactions, et une trentaine de minutes de collecte à 1 requête toutes les 3 s).
3. **Votes** : si Alpenglow est actif sur le réseau principal, les votes ne sont peut-être plus des transactions ; le rejeu le constatera et l'affichera, sans le corriger.

## 7. Risques

- Limites du RPC public (429) : reprise avec attente, et le fichier note les blocs manquants.
- Format v1 encore rare : sa part réelle sera affichée telle quelle.
- Un échantillon d'une epoch n'est pas représentatif de tous les usages : la date et la plage sont affichées avec le résultat.
