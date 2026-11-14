# Journal des décisions

## 2026-11-13 — Palier 0 : `pqcost-core` + `params/`

### Livré

- Workspace Rust (toolchain 1.99.1 épinglée), crate `pqcost-core`, `params/` (4 fichiers), 5 scénarios de référence, CI, définitions des sous-agents.
- FR-01 à FR-06 : `tx.rs`, `throughput.rs`, `qc.rs`, `saturation.rs`, `params.rs`, `api.rs`.
- Tests : 42 unitaires, 6 propriétés (`proptest`), 5 scénarios à valeurs calculées à la main. `fmt`, `clippy -D warnings` propres ; build `wasm32-unknown-unknown` OK.

### Dépendances (toutes épinglées en version exacte)

| Crate | Version | Justification |
|---|---|---|
| `serde` | 1.0.229 | (dé)sérialisation des paramètres et de l'API JSON |
| `serde_json` | 1.0.154 | API JSON in/out (FR-06) |
| `toml` | 1.2.1 (`parse`, `serde`, `std` seulement) | lecture de `params/*.toml` ; pur Rust, compatible WASM |
| `thiserror` | 2.0.21 | erreurs typées (`CLAUDE.md` §4) |
| `proptest` | 1.12.0 (dev) | tests de propriétés (PRD §9.1) |

### Décisions de conception

1. **Le cœur ne lit pas de fichier.** `ParamSet::from_toml` prend des chaînes ; `ParamSet::embedded()` embarque `params/` à la compilation (`include_str!`).
2. **Facteurs en pour-mille entiers** (`fanout`, `coding`, `storage`, parts de lien et de CPU) : aucun octet ne passe par un flottant. Les charges sont arrondies à l'unité supérieure.
3. **Propagation de provenance.** Chaque résultat porte une `trace` : paramètres utilisés, provenance la plus faible, drapeau `to_verify` hérité. Une valeur fournie par l'utilisateur (taille de message, matériel surchargé) sort de la trace.
4. **Pas de chiffre inventé.** Un schéma sans temps de vérification étiqueté (Falcon-1024, ML-DSA-65/87, SLH-DSA) donne une charge CPU `null` et une frontière marquée `incomplete`.
5. **BLS (PRD §14.2) non tranché.** Les deux encodages (96 o, 192 o) sont des paramètres ; l'API exige un choix explicite, sans défaut.
6. **Tables d'agrégation.** La taille est lue pour `q` signataires (et non `n`), cohérent avec `q × σ` des signatures individuelles. Sous le plus petit point publié : borne supérieure (`upper_bound`) ; entre deux points : interpolation linéaire ; au-delà du dernier : `beyond_published_range`, à signaler dans l'UI.
7. **Seuil de quorum paramétré** (`consensus.quorum.*` = 2/3), pour pouvoir modéliser d'autres seuils.
8. **Sans certificat** : 0 octet de certificat ; `msgs` rapporte `n` votes reçus par nœud, `n × σ` octets, `n²` messages réseau (diffusion tous-vers-tous supposée).
9. **Clé publique** : `carried` (portée) ou `registered` (enregistrée une fois, cf. EXT-1). Pour Ed25519 l'adresse est la clé : rien de plus n'est porté.
10. **Ajouts au périmètre validés dans le plan** : signature hybride (plusieurs schémas par signataire), profils matériels, scénarios figés, CI.

### Graines du PRD §8 confrontées aux sources

| Graine | Résultat |
|---|---|
| Ed25519 32 / 64 o | confirmé (docs Solana pour 64 o ; 32 o lu dans le tableau Jump Crypto) |
| Falcon-512 897 / 666 o | confirmé sur falcon-sign.info ; FIPS 206 non finalisé |
| ML-DSA-44 1312 / 2420 o | confirmé, FIPS 204 table 2 |
| ML-DSA-65 1952 / 3309 o | confirmé, `to_verify` → `verified` |
| ML-DSA-87 2592 / 4627 o | confirmé, `to_verify` → `verified` |
| SLH-DSA-128s 7856 o, clé 32 o | confirmé, FIPS 205 table 2, `to_verify` → `verified` |
| Limites 1232 / 4096 o | confirmé |
| Ratios de vérification 0,25× / 0,80× | conformes au billet Jump Crypto → `verified` (valeur publiée) ; à remesurer au palier 2 |
| Squirrel 52 KB / 771 KB | confirmé (résumé) |
| Lemur 380 KB pour 2^20 | confirmé (résumé) |
| Aerie 54 ms | confirmé (résumé ePrint 2026/2501) → `verified`, provenance `paper` |

### Écarts avec le PRD v0.1 (à arbitrer par Noé)

1. **Transactions v1 (4096 o) : déjà actives sur mainnet** depuis l'epoch 1035 (15 septembre 2026). Le PRD §2.2 et §8 les décrivent comme planifiées (« activation provisoire »).
2. **« 2560 pour ML-DSA »** (PRD §8) : c'est la taille de la clé privée de ML-DSA-44 (FIPS 204 table 2), pas une signature.
3. **SLH-DSA « clé 32 ou 64 o »** : la clé publique fait 32 o ; 64 o est la clé privée.
4. **Chipmunk** : le résumé donne ~136 KB pour 8192 signatures (PRD : « < 200 Ko »). Valeur enregistrée : 136 000 o. Le chiffre « ~728 Ko à 128 bits » n'a pas été retrouvé dans le résumé de Lemur, qui dit en revanche que la sécurité concrète de Chipmunk tombe à ~30 bits.
5. **leanVM 338 / 176 KiB** : non retrouvés ; d'autres relevés donnent 327 / 171 KiB selon le commit et le taux.
6. **Aerie** : la source primaire est le papier (ePrint 2026/2501) et non le billet a16z. Deux tailles publiées : 42,1 o par signature avec les sels, ou ~66 KiB si le sel est partagé (modification du protocole) ; les deux sont modélisées.
7. **Falcon** : la source lue est le site des concepteurs, pas un brouillon FIPS 206 publié.

### Paramètres encore `to_verify`

- `schemes.ed25519.verify_ns` (hypothèse 40 µs, remplacée au palier 2)
- `solana.tx.sig_count_prefix_bytes`, `solana.tx.transfer_message_bytes`
- `solana.propagation.fanout_factor_permille`, `solana.propagation.coding_overhead_permille`
- `solana.storage.storage_factor_permille`
- `consensus.bls.sig_compressed_bytes`, `consensus.bls.sig_uncompressed_bytes`
- `consensus.aggregation.chipmunk-rectified`, `consensus.aggregation.leanvm-xmss`, `consensus.aggregation.leanvm-xmss-conjectured`
- `hardware.reference.*` (5 valeurs)

### Limites connues du modèle

- Le préfixe du tableau de signatures est fixé à 1 octet (valable jusqu'à 127 signatures).
- La frontière de saturation ne compte que le trafic de transactions (ni votes, ni certificats).
- Les octets sont des entiers JSON pouvant dépasser 2^53 pour des entrées extrêmes : à traiter côté dashboard au palier 1.
- Les « KB » des papiers sont convertis à 1000 o, les « KiB » à 1024 o.

## 2026-11-14 — Élargissement : état des lieux post-quantique

**Décision de Noé** : le projet doit aussi dresser l'état des lieux des sécurités post-quantiques en place et à mettre en place, en mentionnant ce qui est déjà déployé.

- Ajout au PRD : objectif O6, question RQ6, exigences FR-70 à FR-73 (les extensions passent en §9.9).
- Nouveau document `docs/etat-des-lieux.md`, avec la même discipline de provenance que `params/` : statut `lu` ou `à vérifier` par affirmation.
- Aucun changement du modèle ni des paramètres.

### Constats

- Sur Solana, seules deux mesures sont en production : les transactions v1 de 4096 o (protocole) et le coffre Winternitz de Blueshift (applicatif, optionnel). Aucune signature post-quantique ne protège encore comptes, shreds ou consensus.
- Falcon est implémenté par Anza et Firedancer mais non activé ; Anza a un prototype de migration des comptes (preuve d'environ 400 kB en environ 55 ms).
- Deux pistes pour le modèle, non traitées : le coût de migration par compte (la preuve ne tient pas dans 4096 o) et l'authentification des shreds.

### À vérifier

- Numéro du SIMD du syscall Falcon : le PRD dit 0461, la presse 0416.
- État de publication de FIPS 206.
- Tout le tableau « Autres chaînes » (sources secondaires uniquement).
- Fin du billet d'Anza, non relue.
