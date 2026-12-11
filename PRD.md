# PRD — Quantum Atlas : modèle de coûts et banc de mesures de la signature post-quantique pour blockchains à haut débit

| | |
|---|---|
| **Version** | 0.2 (brouillon) |
| **Date** | 2026-11-14 (v0.1 : 2026-11-10) |
| **Auteur** | Noé |
| **Statut** | Palier 0 livré ; recentrage sur les évolutions de protocole (voir §1, journal du 2026-11-14) |
| **Documents liés** | `CLAUDE.md` (règles de travail) |

---

## 1. Résumé

Quantum Atlas est un projet de recherche appliquée en trois couches reliées :

1. un **modèle de coûts** (Rust, compilé en WASM) qui calcule, pour un schéma de signature donné, les tailles de transaction et de certificat de quorum, la bande passante, le stockage du ledger et la charge de vérification ;
2. un **banc de mesures** (Rust) qui exécute de vrais schémas (Falcon, ML-DSA, SLH-DSA, XMSS, agrégation) et produit des mesures reproductibles ;
3. un **dashboard interactif** (web) qui expose le modèle, compare les valeurs « papier » et « mesurées », et affiche des données réelles de Solana.

**Cœur du rendu : les évolutions de protocole.** Quantum Atlas est un projet de recherche sur une migration en cours, pas un exercice théorique. Ce que les blockchains ont déjà mis en place (ou implémenté, ou proposé) est un résultat à mettre en avant, pas un détail de contexte. Le dashboard part donc de l'état réel et daté des protocoles, et le modèle chiffre chaque évolution : ce qu'elle permet, ce qu'elle ne règle pas, ce qu'il reste à faire. Quand le PRD et la réalité divergent, la réalité l'emporte et l'écart est consigné dans `docs/journal.md`.

Il sert de support quantitatif à un projet de recherche annuel sur deux sujets : les certificats de quorum (QC) dans les blockchains PoS sans agrégation BLS, et l'impact de la taille des signatures PQ sur Solana.

## 2. Contexte et problème

### 2.1 Sujet A — Consensus PoS : perte de l'agrégation

Dans les blockchains PoS actuelles (BLS12-381), un certificat de quorum tient en une signature agrégée compacte plus un bitmap des signataires. Les schémas PQ normalisés (ML-DSA, FN-DSA/Falcon, SLH-DSA) n'offrent pas d'agrégation native. Remplacer BLS par des signatures PQ individuelles fait croître le certificat linéairement avec le quorum. Les pistes publiées se répartissent en quatre familles :

1. multi-signatures lattice **synchronisées** (Squirrel, Chipmunk, Lemur, Lemur+) ;
2. **agrégation par preuve** de signatures lattice (Falcon + LaBRADOR, Aerie) ;
3. signatures **hash-based** (XMSS) agrégées par SNARK/zkVM (leanVM/leanMultisig, folding) ;
4. **absence de certificat** ou certificats « faibles » (Quantumglow, Quantum Cadence, Distributed Quorum Signatures).

### 2.2 Sujet B — Solana : taille, MTU, stockage

Solana limite une transaction à **1232 octets** (MTU IPv6 de 1280 moins 48 octets d'en-têtes). Un format v1 portant la limite à **4096 octets** (SIMD-0296 / SIMD-0385) est **actif sur mainnet depuis l'epoch 1035 (2026-09-15)** ; les deux formats coexistent (v0.1 du PRD : « planifié », dépassé). Les transactions passent par QUIC, mais la couche de propagation des shreds (Turbine) vise un paquet par shred, et Alpenglow conserve cette contrainte. Anza et Firedancer ont chacun testé Falcon ; un précompilé de vérification Falcon est proposé (SIMD-0461). Le choix Falcon (≈ 666 o de signature mais arithmétique flottante en signature) contre ML-DSA (2,4 à 4,6 Ko de signature) pèse sur la bande passante, la rétention du ledger et le risque de canaux auxiliaires.

### 2.3 Lacune adressée

Les comparaisons existantes sont éparses (papiers, billets de blog) et rarement ramenées à une même grille de coûts. Les hypothèses d'ingénierie (paquets, rétention, fanout) sont peu explicitées. Quantum Atlas fournit une grille unique, des mesures reproductibles et une confrontation avec des données réelles.

## 3. Objectifs et non-objectifs

### Objectifs

- **O1.** Un modèle de coûts unique, testé, versionné, avec provenance de chaque paramètre.
- **O2.** Un dashboard permettant de varier schéma, TPS, nombre de validateurs, signataires par transaction, fenêtre de rétention.
- **O3.** Des mesures réelles de taille, temps et mémoire pour les schémas de base, puis pour l'agrégation.
- **O4.** Une confrontation modèle/mesure et modèle/données réelles Solana.
- **O5.** La détermination d'une **frontière de saturation** : TPS maximal soutenable par schéma pour un matériel validateur donné.
- **O6.** Un **état des lieux** sourcé et daté des mesures de sécurité post-quantique déjà en place, implémentées, proposées ou encore à l'état de recherche, sur Solana d'abord, puis sur les autres chaînes (`docs/etat-des-lieux.md`). **C'est l'axe principal du rendu** : chaque mesure est reliée aux chiffres du modèle qui en montrent la portée.

### Non-objectifs

- Implémenter un client Solana ou un protocole de consensus complet.
- Proposer une nouvelle primitive cryptographique ou prouver des propriétés de sécurité.
- Fournir une analyse de sécurité exhaustive des implémentations mesurées.
- Prédire le calendrier de la menace quantique.

## 4. Utilisateurs

- **Noé (utilisateur principal)** : explore les compromis, produit les figures et résultats de son projet de recherche.
- **Relecteurs / jury** : vérifient la méthode, la traçabilité des chiffres et la reproductibilité.
- **Lecteurs externes (secondaire)** : comprennent les ordres de grandeur sans relire les papiers.

## 5. Questions de recherche

| ID | Question | Composant qui y répond |
|---|---|---|
| RQ1 | À partir de quelle taille de comité et de quel TPS chaque schéma PQ sature-t-il (réseau, disque, CPU) ? | modèle + frontière de saturation |
| RQ2 | Quelle part des transactions Solana réelles dépasserait 1232 ou 4096 octets avec Falcon / ML-DSA ? | solana-replay |
| RQ3 | Quels coûts réels (taille agrégée, temps d'agrégation et de vérification) pour les familles d'agrégation à n donné ? | pqbench (palier 5) |
| RQ4 | Les valeurs des papiers sont-elles reproduites sur notre banc, et sinon pourquoi ? | page de validation |
| RQ5 | Quel est l'effet d'un certificat sur la latence de finalité selon la famille ? | pqsim (palier 6) |
| RQ6 | Quelles mesures post-quantiques sont déjà déployées, et lesquelles restent à mettre en place, pour chaque surface exposée (comptes, propagation, consensus, programmes) ? | état des lieux |

## 6. Architecture

```
 params/*.toml (avec provenance)
        │
        ▼
 pqcost-core (Rust) ──compile──▶ WASM ──▶ web/ (dashboard)
        ▲                                   ▲
        │ calibre                           │ charge
 pqbench (Rust) ── data/measured/*.json ────┤
 solana-replay ─── data/replay/*.json ──────┘
 pqsim (palier 6) ── réutilise pqcost-core
```

### 6.1 Interface commune des schémas (pqbench)

```rust
pub trait Scheme {
    fn name(&self) -> &'static str;
    fn sizes(&self) -> Sizes;             // pk, sk, signature (octets)
    fn keygen(&self, rng: &mut dyn RngCore) -> KeyPair;
    fn sign(&self, sk: &SecretKey, msg: &[u8]) -> Signature;
    fn verify(&self, pk: &PublicKey, msg: &[u8], sig: &Signature) -> bool;
}

pub trait Aggregator: Scheme {
    fn aggregate(&self, items: &[(PublicKey, Signature)], msg: &[u8]) -> Aggregate;
    fn verify_aggregate(&self, pks: &[PublicKey], msg: &[u8], agg: &Aggregate) -> bool;
    fn aggregate_size(&self, n: usize) -> usize;
}
```

### 6.2 Format de sortie des mesures (extrait)

```json
{
  "scheme": "falcon-512",
  "security_level": "NIST-1",
  "sizes": { "pk": 897, "sig": 666 },
  "timings_ns": { "sign": {"median": 0, "ci95": [0,0]}, "verify": {"median": 0, "ci95": [0,0]} },
  "peak_mem_bytes": 0,
  "env": { "cpu": "", "os": "", "rustc": "", "bench_commit": "", "dep_commit": "", "date": "" },
  "provenance": "measured"
}
```

## 7. Modèle de coûts (spécification)

Notations : `n` validateurs, `q = ⌊2n/3⌋ + 1` taille du quorum, `T` TPS, `s_k` nombre de signataires de la transaction k, `σ`/`π` taille de signature / de clé publique du schéma.

- **Taille de transaction** : `tx = overhead + msg + Σ(σ + π_porté)`, où `π_porté = π` si la clé publique doit voyager avec la signature (adresse = hash de la clé), sinon 0. Contrôles : `tx ≤ 1232` et `tx ≤ 4096`.
- **Débit entrant des signatures** : `bw_sig = T × s̄ × (σ + π_porté)`, multiplié par des facteurs de propagation paramétrés (`fanout_factor`, `coding_overhead`) à vérifier dans les specs Turbine.
- **Ledger sur D jours** : `L = T × 86 400 × D × tx × storage_factor` (`storage_factor` paramétré, défaut 1,0, à vérifier).
- **Charge de vérification** : `cpu = T × s̄ × t_verify`, comparée à `cœurs × taux_utilisation`.
- **Taille de QC** :
  - BLS : `σ_agg + ⌈n/8⌉` (σ_agg = 96 o ou 192 o selon l'usage, **à trancher**) ;
  - signatures individuelles : `q × σ + ⌈n/8⌉` ;
  - multi-signature lattice synchronisée : `f_famille(n)` issue des tables publiées puis des mesures ;
  - preuve (SNARK/zkVM/LaBRADOR) : `p_famille(n) + ⌈n/8⌉`, où `p` vient de mesures ou de papiers ;
  - sans certificat : 0 octet de certificat, mais coût de messages reporté dans `msgs` (complexité de communication).
- **Frontière de saturation** : `T*(schéma) = max{ T : bw ≤ part_lien, L ≤ capacité_disque, cpu ≤ capacité_cpu }`, avec les trois contraintes affichées séparément pour identifier le facteur limitant.
- **Coût de migration des comptes** (ajout v0.2) : migrer `A` comptes, chacun par une preuve de taille `μ`, une vérification `t_μ` et `k` transactions de migration. Charge par compte `c = μ + π_cible` (la « liaison PQ » est réduite à la clé publique du schéma cible, hypothèse). Partie fixe d'une transaction de morceau `f` = préfixe + signature du payeur + message hors charge (hypothèse paramétrée). Sorties : `k = ⌈c / (limite − f)⌉` par compte (impossible si `f ≥ limite`), octets par compte `k × f + c` (le dernier morceau n'est pas rempli, donc moins que `k × limite`), octets totaux `A × (k × f + c)`, ledger, CPU de vérification `A × t_μ`, et durée minimale `⌈A × k / (T × r)⌉` si l'on réserve une part `r` du débit du réseau. Contrôle : la preuve tient-elle dans 1232 o, 4096 o ?

Toutes les constantes de cette section sont des paramètres de `params/` avec provenance.

## 8. Paramètres initiaux (graines de `params/`)

| Paramètre | Valeur | Provenance / source | Statut |
|---|---|---|---|
| Ed25519 : clé / signature | 32 o / 64 o | spec (Solana docs) | verified |
| Falcon-512 : clé / signature | 897 o / 666 o | spec (draft FIPS 206) | verified, **norme non finale** |
| ML-DSA-44 : clé / signature | 1312 o / 2420 o | spec (FIPS 204) | verified (une source donne 2560 pour « ML-DSA » : écart à documenter) |
| ML-DSA-65 : clé / signature | 1952 o / 3309 o | spec (FIPS 204) | **to_verify** |
| ML-DSA-87 : clé / signature | 2592 o / 4627 o | spec (FIPS 204) | **to_verify** |
| SLH-DSA-128s : signature | 7856 o (clé : 32 o ou 64 o selon source) | spec (FIPS 205) | **to_verify** |
| BLS12-381 : signature agrégée | 96 o ou 192 o | paper / blogs Anza | **to_verify** (à trancher) |
| Limite de transaction Solana | 1232 o (legacy/v0), 4096 o (v1) | Solana docs | verified ; v1 active depuis l'epoch 1035 (2026-09-15) |
| Vérification relative à Ed25519 | Falcon-512 ≈ 0,25× ; ML-DSA-44 ≈ 0,80× | paper/blog (Jump Crypto) | **to_verify** (à remesurer) |
| Squirrel (ρ = 4096) | sig 52 Ko ; agrégat 771 Ko | paper (CCS 2022) | verified |
| Chipmunk | < 200 Ko pour 8192 sig (112 bits) ; réévalué à ~728 Ko à 128 bits par Lemur | paper | **to_verify** (sécurité concrète contestée) |
| Lemur | ~380 Ko pour 2^20 signataires | paper (ePrint 2026/1161) | verified |
| XMSS agrégé (leanVM) | 338 KiB (prouvé) / 176 KiB (conjecturé), 1550 sig | dépôt leanVM | **to_verify** |
| Aerie (Falcon + SNARK lattice) | vérification ≈ 54 ms, 1 cœur | blog a16z (oct. 2026) | **to_verify** |

> Ces valeurs sont des graines issues de la phase de recherche documentaire ; le palier 0 les confirme contre les sources primaires avant de les marquer `verified`.

## 9. Exigences fonctionnelles

### 9.1 `pqcost-core` (palier 0)
- **FR-01** Calculer taille de transaction et contrôle 1232/4096 pour tout schéma paramétré.
- **FR-02** Calculer bande passante, ledger sur D jours, charge de vérification.
- **FR-03** Calculer la taille de QC pour chaque famille de la §7.
- **FR-04** Calculer la frontière de saturation et le facteur limitant.
- **FR-05** Charger `params/` avec provenance ; refuser un paramètre sans provenance.
- **FR-06** Compiler en WASM et exposer une API stable (JSON in/out).
- **FR-07** (ajout v0.2, livré au palier 1) Calculer le coût de migration des comptes de la §7 ; paramètres de la preuve (taille, temps de vérification) avec provenance, nombre de comptes et part de débit réservée en entrée.

*Acceptation* : tests de valeurs connues, tests de propriétés (monotonie en TPS, en `n`, en taille de signature), compilation `wasm32`.

### 9.2 Dashboard (palier 1)
- **FR-10** Contrôles : schéma, TPS, `n`, signataires par transaction, jours de rétention, matériel (lien, disque, cœurs).
- **FR-11** Courbes : bande passante, ledger, taille de QC en fonction de `n`, frontière de saturation par schéma.
- **FR-12** Badges de provenance et `to_verify` sur chaque valeur ; sources cliquables.
- **FR-13** Contrôle de transaction : indicateur visuel « tient / ne tient pas » dans 1232 et 4096 octets.
- **FR-14** Build statique déployable.
- **FR-15** **Vue « évolutions du protocole » en page d'accueil** : pour chaque surface exposée (comptes, propagation, consensus, programmes) et chaque chaîne, les mesures classées par niveau (en production, implémenté non activé, proposé, recherche), datées, sourcées, avec statut `lu` / `à vérifier`.
- **FR-16** Chaque mesure de la vue FR-15 renvoie au calcul du modèle qui la chiffre (ex. transactions v1 de 4096 o → une transaction Falcon-512 à clé portée tient : 1714 o ; migration des comptes → une preuve d'environ 400 kB ne tient pas dans 4096 o). Le calcul est fait par `pqcost-core`, jamais en dur dans l'UI.
- **FR-17** Les scénarios montrent l'avant/après d'une évolution (ex. limite 1232 o contre 4096 o) plutôt qu'un état figé.
- **FR-18** L'état des lieux alimentant FR-15 est lu depuis un fichier structuré versionné (format à fixer au plan du palier 1), dérivé de `docs/etat-des-lieux.md` et soumis à la même discipline de provenance que `params/`.

*Acceptation* : les valeurs affichées égalent celles du test du cœur pour 5 scénarios de référence ; la vue FR-15 couvre toutes les mesures « en production » et « implémenté » de l'état des lieux, chacune avec source, date et au moins un chiffre du modèle quand il en existe un.

### 9.3 `pqbench` — base (palier 2)
- **FR-20** Mesurer Ed25519, BLS (signature/agrégation de base), Falcon-512/1024, ML-DSA-44/65/87, SLH-DSA.
- **FR-21** Sorties JSON conformes au §6.2 avec métadonnées complètes.
- **FR-22** Vérifier que les tailles mesurées égalent les tailles spécifiées.

### 9.4 Lien et calibration (palier 3)
- **FR-30** Le dashboard charge `data/measured/` et propose la bascule papier/mesuré.
- **FR-31** Page « validation » : écart modèle/mesure par paramètre.

### 9.5 `solana-replay` (palier 4)
- **FR-40** Récupérer un échantillon de blocs via RPC public (lecture seule, débit limité).
- **FR-41** Calculer distribution des tailles, nombre de signataires, part de transactions de vote et autres catégories.
- **FR-42** Calculer, par schéma, la part de transactions qui dépasserait 1232 et 4096 octets si chaque signature Ed25519 était remplacée.
- **FR-43** Exporter en JSON pour l'onglet « données réelles ».

### 9.6 `pqbench` — agrégation (palier 5)
- **FR-50** Intégrer au moins deux familles : XMSS agrégé (leanMultisig) et Falcon + LaBRADOR (condor-rs) ; Lemur si l'intégration est stable.
- **FR-51** Mesurer taille agrégée, temps d'agrégation, temps de vérification, mémoire pour `n ∈ {100, 1000, 10000}`.
- **FR-52** Dépendances figées sur commit, isolées derrière `Aggregator`.

### 9.7 `pqsim` (palier 6)
- **FR-60** Simulateur à événements discrets d'un tour de consensus de type HotStuff/Tendermint simplifié.
- **FR-61** Le « modèle de certificat » (taille, latence d'agrégation, coût de vérification) est un paramètre venant de `pqcost-core`.
- **FR-62** Sortie : latence de finalité et bande passante en fonction de `n` et des conditions réseau (latence, perte).

### 9.8 État des lieux (transversal)
- **FR-70** `docs/etat-des-lieux.md` recense les mesures par niveau (en production, implémenté non activé, proposé, recherche) et par surface exposée.
- **FR-71** Chaque affirmation porte une source et un statut (`lu` dans la source primaire, ou `à vérifier`), selon la même discipline que `params/`.
- **FR-72** Le dashboard affiche cet état des lieux dans un onglet dédié, avec sources cliquables et indicateur `à vérifier` (**intégré au palier 1** via FR-15 à FR-18).
- **FR-73** Le document est daté et relu à chaque fin de palier.

### 9.9 Extensions (hors chemin critique)
- **EXT-1** Sérialiseur de transaction PQ jouet testant l'idée « clé publique enregistrée une fois puis référencée ».
- **EXT-2** Prototype de traçabilité des signataires sous agrégation par preuve (bitfield + preuve).
- **EXT-3** Mesure statistique de temps constant sur la signature Falcon (crate séparée, voir `CLAUDE.md` §5).

## 10. Exigences non fonctionnelles

- **Reproductibilité** : chaque résultat publié renvoie à un commit, des paramètres et un JSON de mesure.
- **Exactitude** : les tailles doivent égaler les spécifications au bit près ; les temps sont donnés avec intervalle de confiance.
- **Performance du dashboard** : réaction aux curseurs perçue comme instantanée sur un portable récent (objectif : < 100 ms par recalcul).
- **Portabilité** : cœur sans dépendance système ; banc exécutable sous macOS (machine de développement) et Linux.
- **Traçabilité** : `docs/sources.md` liste toutes les références ; `docs/journal.md` consigne les décisions et corrections de chiffres.
- **Licence** : MIT (fichier `LICENSE`), décidé le 2026-12-07 ; dépôt public.

## 11. Plan par paliers

| Palier | Contenu | Livrable | Effort* | Dépend de |
|---|---|---|---|---|
| 0 | Cœur du modèle + `params/` + tests | `pqcost-core` vert, graines vérifiées | 3-4 j | — |
| 1 | Dashboard MVP centré sur les évolutions de protocole | site statique, vue FR-15, 5 scénarios de référence | 4-6 j | 0 |
| 2 | Bench de base | JSON mesurés, tailles = specs | 3-5 j | 0 |
| 3 | Lien et calibration | bascule papier/mesuré, page validation | 2-3 j | 1, 2 |
| 4 | Rejeu Solana | onglet « données réelles » | 3-4 j | 0 (1 pour l'affichage) |
| 5 | Bench d'agrégation | courbes taille/temps en fonction de `n` | 5-8 j | 2 |
| 6 | Simulateur de consensus | latence de finalité par famille | 6-10 j | 0, 5 |
| Ext. | Selon le temps restant | voir §9.8 | variable | — |

*Jours de travail effectif en solo avec agents ; ordres de grandeur à réviser après le palier 0. Les paliers 0 à 4 forment un ensemble publiable (~3 semaines) ; 5 puis 6 constituent la partie la plus « recherche ».

**Ordre recommandé** : 0 → 1 → 2 → 3, puis 4 et 5 (parallélisables), puis 6.

## 12. Critères de succès

- Les paliers 0 à 4 sont livrés avec tous les critères d'acceptation et aucun paramètre sans provenance.
- Le dashboard reproduit, pour au moins deux scénarios, les ordres de grandeur annoncés dans la littérature (ex. QC de 2/3 des validateurs avec Falcon) et affiche les écarts modèle/mesure.
- Le rejeu Solana répond quantitativement à RQ2 sur un échantillon documenté.
- Au moins deux familles d'agrégation sont mesurées (RQ3) avec reproductibilité complète.
- Le projet peut être rejoué par un tiers à partir du dépôt (instructions + commit + paramètres).

## 13. Risques et mitigations

| Risque | Impact | Mitigation |
|---|---|---|
| Paramètres erronés ou obsolètes | Conclusions fausses | Provenance obligatoire, statut `to_verify` visible, vérification contre sources primaires au palier 0 |
| FIPS 206 non finalisé (tailles Falcon susceptibles de varier) | Valeurs à ajuster | Versionner `params/`, noter « draft » dans l'UI |
| Dépôts de recherche instables (palier 5) | Retard | Épingler les commits, interface `Aggregator`, démarrer par la famille la plus stable |
| Dérive de périmètre vers un client de blockchain | Projet trop lourd | `CLAUDE.md` §2.6, non-objectifs, arbitrage de Noé |
| Accès aux RPC Solana (limites de débit, restrictions réseau) | Palier 4 bloqué | Script à lancer depuis la machine de Noé, échantillonnage borné, données exportées en JSON |
| Calendrier Solana (taille 4096, activation) qui change | Hypothèses périmées | Paramétrer les limites, dater les sources |
| Temps de relecture du solo | Erreurs non détectées | Tests dès le palier 0, sous-agent `verifier`, journal des décisions |
| Consommation du quota des modèles | Interruptions | Politique de modèles de `CLAUDE.md` §7, `/clear` entre paliers |

## 14. Questions ouvertes

1. Heures disponibles par semaine et date de rendu (mémoire, soutenance) à laquelle les paliers 5 ou 6 doivent être terminés.
2. Valeur de σ_agg pour BLS dans le modèle (96 o ou 192 o) : à trancher après lecture de la spec de consensus visée.
3. Fournisseur RPC Solana pour le rejeu, et taille de l'échantillon.
4. ~~Licence et visibilité du dépôt~~ : tranché le 2026-12-07, licence MIT, dépôt public.
5. ~~Nom public du projet~~ : tranché le 2026-12-07, le site s'appelle « Vers des blockchains post-quantiques » / « The road to post-quantum blockchains » ; le projet s’appelle Quantum Atlas et le dépôt `quantum-atlas`.
6. Matériel de référence « validateur » pour la frontière de saturation (cœurs, RAM, disque, lien) : valeurs initiales à fixer à partir des exigences publiées par les opérateurs.
7. Fable 5.2 : comportement exact vis-à-vis du quota du plan (à vérifier dans les paramètres du compte).

## 15. Glossaire

- **QC** : certificat de quorum, preuve qu'un seuil de validateurs a voté.
- **BLS** : signatures à agrégation native (courbes à couplage), non résistantes au quantique.
- **ML-DSA / FN-DSA / SLH-DSA** : standards PQ de signature (FIPS 204 / 206 brouillon / 205).
- **MTU** : taille maximale d'un paquet sans fragmentation.
- **Shred** : fragment de bloc propagé par Turbine.
- **Turbine** : protocole de propagation des blocs de Solana.
- **LaBRADOR** : système de preuve basé sur les réseaux euclidiens.
- **XMSS** : signature à base de hachage (arbre de Merkle).
- **Frontière de saturation** : TPS maximal soutenable avant qu'une contrainte (réseau, disque, CPU) soit violée.

## 16. Références de départ

- Solana : documentation de la structure des transactions ; page « Larger Transaction Sizes » (SIMD-0296/0385).
- Anza : « Securing Solana Against a Powerful Quantum Adversary » ; Quantumglow. Jump Crypto : « Quantum migration paths for Solana ».
- NIST : état d'avancement de FIPS 206 (FN-DSA) ; Pornin, implémentations Falcon à temps constant et économes en RAM.
- Agrégation : SoK ePrint 2026/2222 ; Squirrel ; Chipmunk (2023/1820) ; Lemur (2026/1161) et Lemur+ (2026/2054) ; Aardal et al., Falcon + LaBRADOR ; Aerie (2026/2501) ; EIP-8292, leanVM ; Coratger & Setty (folding).
- Consensus sans certificat : Quantum Cadence ; Distributed Quorum Signatures (arXiv 2607.17700).
