# Plan du palier 3 : lien et calibration (mesures dans le modèle et le site)

> Statut : **validé par Noé le 2026-12-07** (publications par défaut ; ratios de Jump inchangés dans `params/`) ; **réalisé**, voir `docs/journal.md`, palier 3. Exigences FR-30 et FR-31 (PRD §9.4). Livré dans `main` et dans `ecole`, depuis la base commune (CLAUDE.md §8).

## 1. Ce qu'on livre

1. **FR-30, bascule « valeurs des papiers / valeurs mesurées »** sur tout le site (accueil, explorateur). En mode mesuré, chaque temps de vérification vient de `data/measured/`, avec le badge `measured` et un lien vers le JSON source.
2. **FR-31, page « Validation »** (`#validation`) : pour chaque paramètre que le banc mesure, la valeur du modèle, la valeur mesurée, l'écart, et l'explication quand on la connaît.

## 2. Architecture : une seule implémentation (CLAUDE.md §2.3)

- `pqcost-core` gagne un module `measured` :
  - il lit les JSON de `data/measured/` (format §6.2 du palier 2) ;
  - `ParamSet::with_measured(&records)` remplace le coût de vérification de chaque schéma mesuré par un temps absolu, avec la provenance `measured`, le statut `verified`, le fichier comme source et la date du run ;
  - `validation(params, records)` calcule les écarts (FR-31).
- Les tailles ne sont jamais remplacées. Elles restent `spec` et le banc les confirme (FR-22). Un écart de taille ferait échouer la validation, sans correction silencieuse.
- Le site embarque les JSON de `data/measured/` (`import.meta.glob`, comme `data/replay/`). Il garde le run le plus récent par schéma et le passe au cœur avec chaque requête (`"values": "measured"`). Le TypeScript ne calcule rien.
- Tests : le cœur lit les 9 JSON réels ; le mode papier ne change aucun résultat existant ; en mode mesuré, les traces portent `measured`, et un JSON incohérent est refusé (taille différente de la spec, médiane absente).

## 3. Page « Validation » : ce qu'elle compare

| Paramètre | Modèle (papier) | Mesuré (Apple M5) | Écart |
|---|---|---|---|
| Tailles de signature et de clé, 8 schémas | spec | identiques | 0 |
| Vérification Ed25519 | 40 µs (`assumption`) | 39,0 µs | −3 % |
| Falcon-512 / Ed25519 | 0,25× (Jump, `paper`) | 0,67× | ×2,7 |
| ML-DSA-44 / Ed25519 | 0,80× (Jump, `paper`) | 2,76× | ×3,5 |
| Falcon-1024, ML-DSA-65/87, SLH-DSA-128s | aucune valeur publiée dans `params/` | mesuré | nouveau |

S'y ajoutent :
- la machine, la date, le commit et les bibliothèques du run ;
- les explications établies au palier 2 (backends sans SIMD sur ARM, décodage de la clé compris, source de Jump sans protocole) ;
- la phrase « cet écart n'est pas corrigé » (CLAUDE.md §2.7).

## 4. Ce qui change dans les résultats

En mode mesuré, la charge CPU de vérification et la frontière de saturation utilisent les temps mesurés. Falcon-1024, ML-DSA-65, ML-DSA-87 et SLH-DSA y gagnent un temps de vérification, alors qu'ils n'en ont aucun en mode papier. Le mode papier reste identique à aujourd'hui, octet pour octet.

## 5. Ordre de travail

1. Cœur : `measured`, `with_measured`, `validation`, tests, API JSON et binding WASM.
2. Site : chargement des mesures, bascule (gardée dans l'URL), badges et liens vers les JSON.
3. Page « Validation », en FR et en EN.
4. Vérification dans le navigateur (agent-browser), `check-rendered`, journal, `verifier`.

## 6. À trancher par Noé

- **Mode affiché par défaut.**
- **Ratios de Jump dans `params/`** : ils restent `paper` / `to_verify`, sans changement (CLAUDE.md §10 : la valeur et la provenance d'un paramètre sont ton choix). La page Validation affiche l'écart.
