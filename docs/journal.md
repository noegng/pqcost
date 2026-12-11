# Journal des décisions

## 2026-11-13 — Palier 0 : `pqcost-core` + `params/`

### Livré

- Workspace Rust (toolchain 1.99.1 épinglée), crate `pqcost-core`, `params/` (4 fichiers), 5 scénarios de référence, CI, définitions des sous-agents.
- FR-01 à FR-06 : `tx.rs`, `throughput.rs`, `qc.rs`, `saturation.rs`, `params.rs`, `api.rs`.
- Tests : 45 unitaires, 7 propriétés (`proptest`), 5 scénarios à valeurs calculées à la main. `fmt`, `clippy -D warnings` propres ; build `wasm32-unknown-unknown` OK.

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
| Ratios de vérification 0,25× / 0,80× | valeurs relues dans le billet Jump Crypto ; restent `to_verify` comme dans le PRD (méthode de mesure non décrite), à remesurer au palier 2 |
| Squirrel 52 KB / 771 KB | confirmé (résumé) |
| Lemur 380 KB pour 2^20 | confirmé (résumé) |
| Aerie 54 ms | confirmé (résumé ePrint 2026/2501) → `verified`, provenance `paper` |
| Chipmunk | « < 200 Ko » `to_verify` → 136 000 o `verified` (résumé du papier) : la valeur a changé, voir écart 4 |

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
- `schemes.falcon-512.verify_ratio_permille`, `schemes.ml-dsa-44.verify_ratio_permille`
- `solana.tx.sig_count_prefix_bytes`, `solana.tx.sig_count_prefix_max_signatures`, `solana.tx.transfer_message_bytes`
- `solana.propagation.fanout_factor_permille`, `solana.propagation.coding_overhead_permille`
- `solana.storage.storage_factor_permille`
- `consensus.bls.sig_compressed_bytes`, `consensus.bls.sig_uncompressed_bytes`
- `consensus.aggregation.aerie` et `consensus.aggregation.aerie-shared-salt` (tailles dérivées du résumé, approximatives)
- `consensus.aggregation.chipmunk-rectified`, `consensus.aggregation.leanvm-xmss`, `consensus.aggregation.leanvm-xmss-conjectured`
- `hardware.reference.*` (5 valeurs)

### Limites connues du modèle

- Le préfixe du tableau de signatures est fixé à 1 octet ; au-delà de 127 signatures (signataires × schémas), le modèle refuse le calcul.
- **Pas encore d'artefact `.wasm` appelable** : le cœur compile en `wasm32` mais n'exporte aucun symbole. L'emballage (`pqcost-wasm`, `wasm-bindgen`) reste à faire au palier 1.
- **Borne `upper_bound`** : sous le plus petit point publié, le modèle suppose la taille d'agrégat croissante avec le nombre de signataires et renvoie la taille du point. Hypothèse sans provenance, souvent très pessimiste (Aerie à n = 1000 : 1,38 Mo, plus que 667 signatures Falcon individuelles). L'UI doit l'avertir.
- **Multi-signatures synchronisées sans bitmap**, selon la lettre du PRD §7, alors qu'un agrégat ne désigne pas ses signataires : un certificat réel en ajouterait un.
- Pour une `assumption`, le statut `verified` signifie « validée par le PRD ou par Noé », pas « relue dans une source » (cas de `consensus.quorum.*`).
- La frontière de saturation ne compte que le trafic de transactions (ni votes, ni certificats).
- Les octets sont des entiers JSON pouvant dépasser 2^53 pour des entrées extrêmes : à traiter côté dashboard au palier 1.
- Les « KB » des papiers sont convertis à 1000 o, les « KiB » à 1024 o.

### Passage du `verifier` (2026-11-14)

Verdict : **OK avec réserves**. Aucun chiffre `verified` contredit par sa source ; les cinq scénarios recalculés à la main sont exacts, frontières comprises ; les quatre commandes de fin de palier passent ; règles de `CLAUDE.md` §4 respectées.

Corrections appliquées :
- tailles Aerie repassées en `to_verify` avec une note « valeur dérivée, approximative » ;
- ratios de vérification Jump Crypto remis en `to_verify`, comme dans le PRD ;
- mention « format padded » retirée de la note Falcon-512 (non sourcée) ;
- plus de 127 signatures : erreur typée, avec la limite en paramètre ;
- `deny_unknown_fields` sur les paramètres et les points (un champ mal orthographié est refusé) ;
- parts en pour-mille supérieures à 1000 refusées ;
- soustractions vérifiées dans l'interpolation ; constantes d'unités à la place des littéraux ; `--locked` en CI ;
- deux propriétés et tests ajoutés (frontière décroissante avec la taille de signature, y compris en hybride ; limite des 127 signatures).

Réserves laissées à Noé :
- `schemes.ed25519.pk_bytes` est étiqueté `spec` mais sa source est le billet Jump Crypto : citer RFC 8032 après relecture, ou passer en `paper`.
- Falcon est étiqueté `spec` d'après le site des concepteurs, faute de FIPS 206 publié.

Non relu par le `verifier` (accès refusé ou PDF illisible dans son environnement) : pages solana.com et tables 2 de FIPS 204 / 205. Ces sources ont été lues dans la session principale le 2026-11-13 (texte des PDF extrait, tables relues). D'après lui, la dérivation 1280 − 48 pourrait figurer sur la page « transaction-structure » plutôt que sur celle citée : je l'ai lue sur `/docs/core/transactions`.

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

## 2026-11-14 — Recentrage : les évolutions de protocole au cœur du rendu

**Décision de Noé** : c'est un projet de recherche sur une migration en cours. Ce que les blockchains ont déjà mis en place est un résultat à mettre en avant. Le PRD peut être dépassé par les faits ; dans ce cas, la réalité l'emporte et le rendu (dashboard) met ces évolutions en avant.

- PRD passé en v0.2 : encadré « cœur du rendu » (§1), O6 promu axe principal, §2.2 et §8 corrigés (4096 o actif depuis l'epoch 1035), nouvelles exigences FR-15 à FR-18 pour le palier 1 (vue « évolutions du protocole » en page d'accueil, chaque mesure reliée à un calcul du cœur, scénarios avant/après, état des lieux en fichier structuré), FR-72 intégré au palier 1, effort du palier 1 réévalué à 4-6 j.
- Les autres écarts du palier 0 (2560 o, clé SLH-DSA, Chipmunk, leanVM, Aerie, source Falcon) restent consignés plus haut ; ils sont déjà reflétés dans `params/`.
- Aucun changement du modèle ni des paramètres.

**Décision de Noé (même jour)** : intégrer au modèle le **coût de migration des comptes** (PRD §7, FR-07), livré au palier 1 pour que la vue FR-15 chiffre le prototype de migration d'Anza. L'authentification des shreds reste hors du modèle pour l'instant.

## 2026-11-14 / 15 — Palier 1 : dashboard centré sur les évolutions de protocole

### Étape 1 : coût de migration des comptes (FR-07)

- Module `migration.rs`, point d'entrée séparé `migration_json` (API v1 de `evaluate` inchangée).
- Nouveaux paramètres (`params/solana.toml`, section `migration`), tous `to_verify` : taille de la preuve d'Anza (~400 kB, `paper`), temps de production (~55 ms, `paper` ; ce n'est pas un temps de vérification), partie fixe d'une transaction de morceau (150 o, `assumption`).
- Aucun temps de vérification publié : charge CPU `null`, `cpu_complete = false`.

### Étape 2 : état des protocoles structuré (FR-18)

- `params/protocol_state.toml` (18 mesures, 4 showcases), dérivé de `docs/etat-des-lieux.md` sans renforcer aucun statut (deux statuts ont été affaiblis, voir « Relecture FR-73 ») : `read` exige une source avec URL https, `to_verify` admet une source nommée sans URL (presse secondaire).
- Les mesures sur Ethereum et Bitcoin citées par Anza restent `to_verify` : Anza n'est pas leur source primaire.
- Les showcases sont des requêtes figées du modèle, évaluées au chargement par `pqcost-core` (`state_json`). Un showcase qui ne s'exécute pas, un pointeur absent, une clé de remplacement inconnue ou un showcase orphelin sont refusés. Les entrées (TPS, `n` = 1000, 1 million de comptes) sont des valeurs d'illustration, signalées comme telles.
- Constat apporté par les showcases : avec des morceaux signés en Falcon-512 ou en ML-DSA-44 (clé portée), la migration est **impossible sous 1232 o** (la partie fixe remplit le paquet) ; sous 4096 o, il faut 169 transactions par compte avec Falcon-512, et 1885 avec ML-DSA-44.

### Étape 3 : emballage WASM (`pqcost-wasm`)

- Nouvelle crate `crates/pqcost-wasm`, simple relais : `apiVersion`, `evaluate`, `migration`, `catalog`, `state`, des chaînes JSON en entrée et en sortie. Aucune logique de modèle. Compile sans `unsafe` dans notre code (`unsafe_code = "forbid"` conservé pour tout le workspace).
- `scripts/build-wasm.sh` produit `web/src/wasm/` (généré, ignoré par git) avec `wasm-bindgen --target web`. Il refuse de tourner si la CLI n'a pas exactement la version épinglée.
- Test de fumée sous Node (`crates/pqcost-wasm/tests/smoke.mjs`, `node:test`, sans dépendance) : les 5 scénarios de référence et les 2 scénarios de migration redonnent, via le WASM, les valeurs attendues ; état et catalogue se chargent ; les erreurs reviennent en enveloppe JSON.
- Mesures sur la machine de développement (Node 24) : initialisation 2 ms ; premier appel `state()` 23 ms (chargement des paramètres et évaluation des showcases, une seule fois) ; `evaluate` 0,045 ms par appel, très en dessous de l'objectif de 100 ms par recalcul (PRD §10).
- Taille du `.wasm` : 1,19 Mo non optimisé (paramètres et analyseur TOML embarqués). Optimisation (`wasm-opt`, réglages de profil) laissée pour plus tard si nécessaire.
- CI : installation de `wasm-bindgen-cli` à la version épinglée, Node 24, build des liaisons et test de fumée.

| Dépendance | Version | Justification |
|---|---|---|
| `wasm-bindgen` | 0.2.130 (exacte) | liaisons Rust ↔ JS du dashboard (décision D1 du plan) ; amène `wasm-bindgen-macro`, `wasm-bindgen-macro-support`, `wasm-bindgen-shared`, `bumpalo`, `rustversion` (verrouillés par `Cargo.lock`) |
| `wasm-bindgen-cli` | 0.2.130 (outil, hors `Cargo.lock`) | génération des liaisons JS ; doit être identique à la crate |

### Étape 4 : squelette du dashboard (`web/`)

- Vite + TypeScript strict (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`…), sans framework ; `base: "./"` pour un hébergement statique sous n'importe quel chemin.
- `src/core.ts` : seule porte vers le modèle (WASM) ; vérifie la version d'API, transforme les erreurs du cœur en exceptions typées.
- `src/json.ts` (décision D5) : entiers au-delà de 2^53 lus en `bigint` exact grâce à l'accès au texte source de `JSON.parse` ; sans cet accès, **erreur** plutôt que valeur arrondie. Sérialisation inverse maison, `JSON.rawJSON` n'étant pas encore typé par TypeScript 7.
- `src/provenance.ts` : badges `spec` / `paper` / `measured` / `assumption` (+ `input` pour une valeur saisie), trait pointillé si `à vérifier`, liste des paramètres avec sources cliquables ; badge `lu` / `à vérifier` pour les mesures de l'état des protocoles.
- `src/format.ts` : affichage seul (octets en unités décimales avec valeur exacte, durées), aucun calcul de modèle.
- Page squelette : liste des mesures par niveau et un chiffre du modèle avec son badge. La page d'accueil complète vient à l'étape 6.
- Tests : 16 (Vitest), dont 5 sur la couche `core.ts` branchée au vrai WASM. `tsc --noEmit` et `vite build` propres (JS 9 ko, WASM 314 ko compressé).
- Vérifié dans un navigateur (`agent-browser`) : aucune erreur ni message console ; seul hôte contacté : le serveur local ; badges et sources fonctionnels en 1280 px et 390 px. Corrigé au passage : couleur des liens illisible en thème sombre, filets appliqués aux listes imbriquées.
- **Accès réseau** : registre npm, pour installer les dépendances ci-dessous (en plus du registre de crates). Aucun autre accès.

| Dépendance (dev, version exacte, `save-exact`) | Version | Justification |
|---|---|---|
| `vite` | 8.3.8 | build statique et serveur de développement (D2) |
| `typescript` | 7.0.2 | typage strict (`CLAUDE.md` §6) |
| `vitest` | 5.1.0 | tests unitaires et test d'acceptation FR-14 (étape 5) |
| `@types/node` | 24.19.2 | types de Node pour les tests (lecture des scénarios) |

`@observablehq/plot` sera ajouté à l'étape 7, quand les graphiques en auront besoin.

### Étape 5 : test d'acceptation FR-14

- `web/src/acceptance.test.ts` : les 5 scénarios de référence, relus depuis `crates/pqcost-core/tests/scenarios/` (aucune valeur recopiée), passent par le même chemin que l'interface (`core.ts` → WASM → JSON exact → pointeur) et redonnent exactement les valeurs attendues par le test du cœur. Les 2 scénarios de migration aussi.
- Contrôle d'affichage partiel : chaque entier renvoyé apparaît chiffre pour chiffre dans le texte produit par `formatBytes` / `formatInt`. La vérification sur la page rendue viendra avec l'explorateur (étape 7).
- Cohérence entre sources : le showcase « limites de transaction » (variante Falcon-512) et le scénario 02 donnent la même taille (1714 o).
- Test du test : avec une valeur attendue faussée (1715 au lieu de 1714), deux tests échouent comme prévu.

### Étape 6 : page d'accueil « Où en sont les protocoles » (FR-15 à FR-17, FR-72)

- Ordre de la page : (1) Solana, matrice surface × niveau, chaque surface avec le niveau le plus avancé atteint ; (2) les quatre avant/après chiffrés (limites 1232/4096 o, clé portée/enregistrée, migration des comptes, certificat de quorum) ; (3) normes et autres chaînes, les plus avancées d'abord ; (4) légende des badges.
- Liens croisés : chaque mesure renvoie aux chiffres qui la concernent, chaque bloc chiffré renvoie aux mesures qu'il éclaire.
- Chaque valeur chiffrée porte le badge de la trace de sa section ; les entrées d'illustration (TPS, `n`, nombre de comptes) sont affichées comme saisies, pas comme paramètres. Un `null` du cœur s'affiche « impossible » ou « inconnue », jamais 0.
- Modules purs testés : `fields.ts` (libellés et règles d'affichage par champ), `home-model.ts` (matrice, tri, liens). Tests ajoutés, dont le critère d'acceptation FR-15 : toute mesure « en production » ou « implémentée » figure sur la page. 35 tests web au total.
- Navigateur (`agent-browser`) : aucune erreur, page complète en 1440 px, aucun débordement horizontal en 390 px (tableaux empilés en cartes), ancres internes, liens directs (`#fig-…`, `#/explorateur`) et navigation entre pages vérifiés. Corrigé : badges coupés sur deux lignes, étiquettes mobiles en majuscules qui changeaient l'unité « o » en « O ».
- Texte d'analyse en tête de la section Solana repris du constat principal de `docs/etat-des-lieux.md` (aucun chiffre).

### Étape 7 : explorateur et graphiques (FR-10 à FR-13)

- Contrôles (FR-10) : schéma, hybride (second schéma et mode de clé), clé portée ou enregistrée, signataires, taille du message (vide : transfert simple sourcé), TPS, rétention, `n`, certificat (toutes les familles et constructions du catalogue), profil matériel et surcharges. Les 5 scénarios de référence du cœur servent de préréglages (lus depuis la crate, pas recopiés).
- Contrôle de transaction (FR-13) : taille, barre à l'échelle avec les repères 1232 et 4096 o, verdict « tient / ne tient pas » pour chaque limite.
- Résultats groupés (transaction, bande passante, ledger, vérification, certificat, saturation), chaque groupe avec le badge de sa trace ; `null` affiché « inconnu », jamais 0.
- Courbes (FR-11), avec Observable Plot : taille de QC en fonction de `n` sans agrégation (3 schémas) et avec agrégation (8 constructions), BLS compressé en référence neutre ; frontière de saturation par schéma (un point par contrainte, point plein = facteur limitant) ; bande passante et ledger en fonction du TPS (deux graphiques, pas de double axe). Chaque point est un appel au cœur ; le TypeScript ne choisit que les entrées.
- Méthode de visualisation : palette catégorielle de 8 couleurs dans un ordre fixe, validée par script en clair et en sombre sur nos fonds (contraste faible de 3 couleurs en clair : compensé par la vue tableau sous chaque graphique) ; points creux pour les bornes supérieures (double codage) ; infobulle au survol ; libellés de schéma raccourcis sur écran étroit.
- **Contrôle FR-14 sur la page rendue** (limite laissée à l'étape 5) : pour chacun des 5 préréglages, les 47 valeurs entières attendues par le test du cœur apparaissent sur la page. Deux champs manquaient (débit en bit/s, temps de cœur par seconde) : ajoutés.
- Navigateur : aucune erreur ; corrigés en cours de route : points non limitants invisibles dans le graphique de saturation (couleur littérale dans un canal catégoriel), infobulle blanche illisible en sombre, chevauchement de graduations, débordement de 3 px sur mobile, graphique de saturation trop tassé sur mobile. Erreurs vérifiées : 200 signatures refusées par le modèle avec message, champ vide signalé comme saisie invalide.
- Constat affiché par le graphique d'agrégation : la plupart des constructions n'ont qu'un point publié, à grand `n` ; sous ce point, le modèle renvoie une borne supérieure constante. Les lignes plates sont donc des bornes, pas des mesures ; la légende le dit.
- Poids : accueil 8,5 ko de JS compressé ; l'explorateur et Plot (99 ko compressés) ne se chargent qu'à la visite de l'explorateur.

| Dépendance (dev, exacte) | Version | Justification |
|---|---|---|
| `@observablehq/plot` | 0.6.19 | graphiques SVG exportables (D2) ; amène `d3` 7.9.2 |

Note : npm signale un script d'installation non exécuté pour `fsevents` 2.3.3 (module optionnel de Vite, surveillance de fichiers sous macOS) ; laissé bloqué, sans effet sur le build.

### Étape 8 : CI

- Le workflow (`.github/workflows/ci.yml`) couvre maintenant : `fmt`, `clippy`, tests Rust, build WASM du cœur, installation de `wasm-bindgen-cli` à la version épinglée, liaisons, test Node, `npm ci`, vérification de types, tests web, build statique.
- Rejoué en entier dans un clone propre de la branche (aucune dépendance à un fichier non commité) : tout passe. Pas encore observé sur GitHub (rien n'est poussé).
- Les actions GitHub sont épinglées par étiquette (`@v4`), pas par commit : à durcir si le dépôt devient public.

### Relecture FR-73 de l'état des lieux

- `docs/etat-des-lieux.md` relu le 2026-11-15 contre `params/protocol_state.toml`, sans nouvelle source consultée.
- **Statuts affaiblis** : Ethereum (leanXMSS) et Bitcoin (BIP-361) passent de « lu » à « à vérifier ». Anza les cite, mais n'est pas leur source primaire.

### Étape 9 : passage du `verifier` (2026-11-15)

Verdict : **bloquant**, pour un seul défaut ; le reste « OK avec réserves ». Les huit commandes passent ; les deux scénarios de migration, les variantes des showcases et les scénarios de référence ont été recalculés à la main sans écart ; aucun statut n'est plus fort que dans l'état des lieux ; Anza, NIST (pages CSRC) et Jump Crypto relus.

Corrigé :
- **Bloquant** : les cinq graphiques de l'explorateur n'avaient aucun badge de provenance (536 valeurs dans leurs tableaux). Chaque point des balayages garde maintenant la `trace` du cœur ; chaque graphique porte un badge (fusion des traces, même règle que `Trace::merge`), et chaque ligne de sa vue tableau sa provenance. Tests ajoutés.
- Limites 1232 / 4096 o écrites en dur dans des libellés : désormais lues dans `limit_bytes` du résultat ; mention « active » retirée ; phrase d'analyse de l'accueil réécrite sans chiffre et rattachée au relevé ; « 2/3 de n » remplacé par le nom du paramètre.
- « BLS (aujourd'hui) » affirmé sans source (date d'activation d'Alpenglow encore à vérifier) : renommé « référence pré-quantique » (TOML et explorateur).
- `solana-shred-authentication` affiché comme niveau « recherche » atteint : nouveau champ `gap` (validé par le cœur, niveau `research` seulement) ; la surface s'affiche « rien de relevé » et la mesure comme « Lacune ».
- Test « FR-15 » tautologique remplacé : il vérifie, sur l'état réel et sur un état augmenté, que la mise en page affiche chaque mesure exactement une fois ; une mesure Solana hors des quatre surfaces aurait été perdue, elle passe désormais dans « Normes et autres chaînes ».
- Badge « input » trompeur à côté d'une vérification inconnue : retiré quand la trace est vide.
- Troncature silencieuse au-delà de 8 séries : les séries non tracées sont nommées sous le graphique.
- Risques `null` → 0 (infobulle de saturation, barre de transaction) : supprimés.
- Écarts avec PRD §7 sur la migration (dernier morceau non rempli, liaison PQ réduite à la clé cible) : PRD §7 aligné sur le code, les deux points y sont explicités.
- **Rendu non testé automatiquement** : nouveau script rejouable `web/scripts/check-rendered.mjs` (navigateur via `agent-browser`, hors CI) : FR-14 sur la page rendue (47/47 valeurs pour les 5 scénarios), 64/64 cellules chiffrées de l'accueil et 5/5 graphiques avec badge, 18/18 mesures avec statut, aucune erreur, aucun hôte externe. Test du test : sans badge sur les graphiques, il échoue (0/5).

Réserves laissées à Noé :
- **Test DOM en CI** : il demanderait une dépendance de plus (`happy-dom` ou `jsdom`), hors de la liste validée du plan.
- **`@types/node`** (types des tests) n'était pas dans la liste du plan §7 : accord à confirmer.
- **solana.com inaccessible au `verifier`** (HTTP 429, deuxième passage de suite) : `solana-v1-tx-4096` (epoch 1035, 2026-09-15), `solana-winternitz-vault`, `solana-falcon-clients`, `solana-three-phase-roadmap` et `solana.limits.v1_tx_bytes` n'ont été lus que par la session principale (2026-11-13 et 14).
- **Jump Crypto** : « will undergo further evaluation and security audits » figure dans la source primaire. Le « à vérifier » sur l'attente d'audit de Firedancer pourrait donc être levé (décision de Noé).
- **Page Anza** : les métadonnées indiquent une modification le 5 novembre 2026, après la date de signature citée (27 avril). Le contenu cité a été relu, mais la date de relevé doit rester celle de la lecture.

### `to_verify` introduits par le palier 1

- Paramètres (3) : `solana.migration.chunk_message_bytes` (`assumption`), `solana.migration.proof.anza-seed-proof.proof_bytes`, `solana.migration.proof.anza-seed-proof.prove_ns`.
- Mesures de l'état des protocoles (9) : `solana-falcon-syscall`, `solana-quantumglow`, `nist-fips-206`, `algorand-falcon`, `near-pq-keys`, `liquid-shrincs`, `sui-pq-testnet`, `ethereum-leanxmss`, `bitcoin-bip-361`.
- Aucun paramètre `verified` ajouté ni modifié. Les `to_verify` du palier 0 restent listés plus haut.

### Contre-vérification du `verifier` (2026-11-15) : **OK avec réserves**

- Bloquant levé : 5/5 graphiques badgés ; `mergeTraces` conforme à `Trace::merge` ; corrections des réserves 2, 3 et 5 confirmées ; journal et PRD §7 fidèles au code ; tests Rust et web verts.
- Faiblesses du script de rendu, corrigées ensuite :
  - il ne lisait pas la console : il contrôle maintenant aussi les alertes ;
  - FR-14 cherchait des sous-chaînes : il compare désormais des nombres exacts, les verdicts « tient / ne tient pas » et les valeurs exprimées en mots (62 attendus) ;
  - les badges des graphiques n'étaient vérifiés que pour le dernier préréglage : ils le sont pour chacun des 5.
- **Le contrôle plus strict a trouvé un vrai manque** : le nombre de votes reçus par nœud (consensus sans certificat, scénario 03) n'était pas affiché ; la recherche par sous-chaîne le « trouvait » dans un autre nombre. Ajouté.
- Remarque traitée : un préréglage incomplet donne `NaN` (signalé par le formulaire) au lieu de 0.
- Remarque laissée : valeurs de repli 3000 TPS et 1000 validateurs pour un préréglage sans ces champs (entrées, jamais atteintes avec les 5 scénarios).
- Non vérifiable par le `verifier` : solana.com (HTTP 429), CI sur GitHub (rien n'est poussé).

## 2026-12-07 — Palier 1b : refonte visuelle centrée sur l'état des lieux, relevé mis à jour

Branche `palier-1b-etat-des-lieux`. Demande de Noé : un frontend dans le style d'une landing bordeaux et serif, avec son image tramée de l'Acropole, qui présente l'état des lieux et met en avant les évolutions des chaînes suivies, renforcé par les annonces des derniers jours.

Décisions de Noé (2026-12-07) :
- l'explorateur du modèle reste, en page secondaire (« Modèle » dans la navigation) et dans le nouveau style ;
- les mesures « lu » dépassées par la réalité sont mises à jour, l'ancienne affirmation devient une étape datée de la chronologie, chaque changement est consigné ici.

### Données (`params/protocol_state.toml`, relevé du 2026-12-07)

- **Nouveau : chronologie** (`[[event]]`, 20 étapes) : `date`, `kind` (`done` ou `target`), chaîne, titre, statut, sources, mesures liées. Validée par `pqcost-core` comme les mesures (sources, URL https pour un `read`, dates, mesures liées existantes), triée par date. Ajout additif au JSON de `state` : `api_version` inchangée.
- **Règle d'en-tête précisée** : « aucun chiffre du modèle ici ». Les titres de la chronologie citent des dates et des numéros de version ; le seul chiffre quantitatif cité (18 400 TPS du cluster prototype) reste dans `docs/etat-des-lieux.md`, présenté comme affirmation d'Anza, hors du TOML.
- **Mesures mises à jour** (ancienne valeur → nouvelle) :
  - `solana-three-phase-roadmap` (proposé, sans date) → remplacée par `solana-pq-roadmap` : phase 1 au 31 mars 2027, phase 2 (Quantumglow) fin 2027. La position d'avril (« no change is required today ») devient l'étape du 2026-04-27.
  - `solana-shred-authentication` : lacune (`gap`, recherche) → implémenté (prototype) : shreds et gossip signés Falcon-512 dans le cluster d'Anza. Plus aucune lacune dans la matrice ; le test du cœur sur `gap` construit désormais son cas.
  - `solana-quantumglow` : `to_verify` → `read` (Anza, 2026-12-03 ; date 2026-07-30 lue dans l'index du blog).
  - `algorand-falcon`, `near-pq-keys`, `sui-pq-testnet` : `to_verify` → `read`, titres et résumés alignés sur les sources primaires (Algorand : LogicSig puis Falcon-1024 natif ; NEAR : ML-DSA-65 ; Sui : testnet + version mainnet non activée).
  - `ethereum-leanxmss` : recherche, `to_verify` → proposé, `read` (EIP-8450, brouillon, PQAI #1).
- **Mesures ajoutées** : `solana-pq-prototype-cluster`, `solana-pq-key-registry`, `solana-ax-votes`, `ethereum-pq-deadline`.
- **Inchangées mais relues** : `nist-fips-206` (toujours brouillon, `to_verify`), `bitcoin-bip-361` (résumé complété d'après la presse, `to_verify`), `solana-falcon-syscall` (absent du billet d'Anza, `to_verify`).
- Aucun paramètre de `params/` (schemes, solana, consensus, hardware) modifié.

### Interface (`web/`)

- Style repris d'une référence fournie par Noé, relevée dans `taste/nolito-landing/` (canevas `extract-taste` ; la capture `source.jpg` est ignorée par git). Bordeaux #440204 → braise #8b1102 → flamme #f94a14, fond crème #fde3d4, titres Newsreader bicolores, étiquettes IBM Plex Mono, angles nets.
- Image du hero : `web/public/img/acropole-trame*.webp` (fournie par Noé, compressée de 14,6 Mo en PNG à 677 Ko et 190 Ko en WebP).
- Accueil : hero, « Ce qui a bougé » (étapes des 30 jours précédant le relevé), matrice Solana, chronologie avec filtre par chaîne et trait « relevé du … » entre faits et échéances, chiffres du modèle, autres chaînes, méthode. L'explorateur hérite des couleurs ; le mode sombre automatique est retiré (thème unique, comme la référence).
- **Dépendances ajoutées** (devDependencies, version exacte, OFL-1.1, polices auto-hébergées pour ne contacter aucun serveur tiers) : `@fontsource-variable/newsreader` 5.3.1, `@fontsource-variable/inter` 5.3.1, `@fontsource/ibm-plex-mono` 5.3.2.

### Vérifications

- `cargo test --workspace`, `clippy -D warnings`, `fmt` : verts. `npm run typecheck`, `vitest` (49 tests), `npm run build` : verts.
- `web/scripts/check-rendered.mjs`, complété pour la chronologie (statut sur chaque étape, liens vers les mesures, échéances sous le trait, filtre) : tous les contrôles passent, dont FR-14 (62/62) et « hôtes contactés : localhost » seulement.
- Captures desktop 1440 px et mobile 390 px relues.
- **Pas encore de passage du `verifier`** sur ce palier.

### `to_verify` après ce relevé

- Mesures : `solana-falcon-syscall`, `nist-fips-206`, `liquid-shrincs`, `bitcoin-bip-361` (4, contre 9 au palier 1).
- À relire : billet de la Solana Foundation du 3 décembre (HTTP 429), activation mainnet de Sui (protocole 145), tailles et sécurité d'Ax.

### Passage du `verifier` (2026-12-07) : **bloquant**, corrigé

Bloquants (affirmations `read` absentes des sources), corrigés :
1. « Quantumglow = phase 2 » : Anza ne le rattache à aucune phase. Étape 2027-12 renommée « cryptographie du consensus remplacée sur le mainnet », liée à `solana-pq-roadmap` ; le rattachement à Quantumglow est présenté comme notre lecture.
2. « Registre prévu dans la phase 1 » et « clés de secours » : absents de la source. Formulation reprise du billet (« securing assets ») ; le registre n'a pas d'échéance propre.
3. Devcon daté du 2026-11-03 : date absente de PQAI #0. Étape supprimée, fusionnée dans celle de PQAI #0 (2026-11-23).

Réserves traitées :
- `etat-des-lieux.md` §2 aligné sur le TOML (prototype dans le tableau des surfaces, feuille de route d'avril barrée et marquée dépassée, Quantumglow `lu`).
- NEAR : résumé précisant que seule la date de début du vote est relevée. Sui : « version publiée le 24 novembre », pas date d'activation.
- `pqcost-core` refuse désormais une étape `done` postérieure au relevé et une échéance `target` antérieure ou égale (tests ajoutés). Le contrôle de rendu correspondant, tautologique, est retiré.
- Cartes « Ce qui a bougé » : badge de statut ajouté, et contrôlé par `check-rendered.mjs`.
- Introductions « Solana » et « Ailleurs » dérivées de l'état (mesures en production, surfaces implémentées, dernière échéance, liste des `to_verify`) au lieu d'un texte écrit à la main.
- Échéance à la précision du mois affichée « d'ici fin mars 2027 » (Sui, T1 2027), plus « mars 2027 ».
- 18 400 / « about 18,500 » TPS : écart interne au billet d'Anza signalé dans le §0. Ligne « Presse secondaire » de `sources.md` mise à jour.

Non vérifié (reste ouvert) : billets solana.com (HTTP 429), date de Devcon, activations effectives sur les mainnets de NEAR et de Sui.

### Contre-vérification du `verifier` (2026-12-07) : **OK avec réserves**, réserves traitées

- Les trois bloquants sont confirmés corrigés contre Anza (2026-12-03) et PQAI #0 ; aucune nouvelle affirmation non sourcée.
- Réserves traitées : « revue en janvier 2027 » remplacé par les citations exactes (PQAI #0 : « January » sans année ; priorités de septembre : « non-negotiable at least until January 2027 ») ; étape PQAI #0 liée seulement à `ethereum-pq-deadline` (PQAI #0 ne cite pas leanXMSS) ; introduction « Ailleurs » limitée aux mesures de cette section ; tests des cas limites de `check_event` (échéance le jour ou le mois du relevé refusée, étape le jour du relevé acceptée) ; échéance datée au jour affichée « d'ici le 31 mars 2027 ».
- Reste non vérifiable : billet de la Solana Foundation (HTTP 429), date de Devcon, activations effectives sur les mainnets de NEAR et de Sui.

## 2026-12-07 — Publication sur GitHub Pages

- Décision de Noé : dépôt rendu public, site publié sur GitHub Pages (https://noegng.github.io/quantum-atlas/).
- `ci.yml` : le job `check` téléverse `web/dist` comme artefact Pages, sur un push vers `main` seulement ; le job `deploy` (`actions/deploy-pages@v4`) publie après le succès de tous les contrôles. Pages configuré en mode « workflow ».
- Image du hero (`web/public/img/acropole-trame*.webp`) : d'après Noé, son auteur l'a partagée en autorisant explicitement une utilisation gratuite. Nom de l'auteur et lien de partage à ajouter ici pour la traçabilité.
- Licence : le dépôt porte une licence MIT (fichier `LICENSE`), alors que le PRD §14 la liste encore comme question ouverte : à aligner. Déploiement vérifié en ligne le 2026-12-07 (accueil, chronologie, 64 cellules badgées, explorateur à 5 graphiques, aucune erreur).

## 2026-12-07 — Bascule français / anglais sur le site

- Demande de Noé : pouvoir passer le site en anglais. Boutons FR / EN dans l'en-tête ; français par défaut ; choix gardé dans `localStorage` (`pqcost-lang`) ; `?lang=en` force l'anglais (lien partageable). La bascule redessine la page courante à la même position ; l'explorateur garde le scénario affiché.
- `web/src/i18n.ts` : `tr(fr, en)`, `pick(fr, en?)` (retombe sur le français si la donnée n'a pas d'anglais) et `dict` (tables dont les valeurs suivent la langue). Aucun chiffre n'en dépend : seuls les textes et la mise en forme changent (séparateurs `fr-FR` / `en-US`, octets « o, ko, Mo » / « B, kB, MB », « jours » / « days », dates « 3 décembre 2026 » / « December 3, 2026 »).
- Données : `protocol_state.toml` porte `title_en` / `summary_en` (mesures), `title_en` (étapes), `title_en` / `question_en` (vitrines), `label_en` (variantes), et `label_en` facultatif sur les sources. `pqcost-core` les exige non vides (test `every_text_has_an_english_version`). Libellés anglais facultatifs (`label_en`) dans `consensus.toml`, `hardware.toml`, `solana.toml` ; `name_en` dans les 5 scénarios de référence. Aucune valeur, provenance ni statut modifié.
- Reste en français : les notes des paramètres affichées dans les badges (préfixées « (note in French) ») et la documentation (`docs/`).
- Contrôles : `check-rendered.mjs` ajoute un passage en anglais (explorateur traduit, 5/5 graphiques badgés, choix conservé au rechargement, 64/64 cellules et 19/19 étapes badgées, aucun texte français repéré, retour au français).

### Passage du `verifier` (2026-12-07) : **OK avec réserves**, réserves traitées

- Diff `params/` et scénarios comparé ligne à ligne : seuls des champs anglais ajoutés, aucune valeur, provenance, URL, date ni statut changé. Chiffres et dates identiques entre FR et EN.
- Corrigé : guillemets retirés de « more than two years » (le français était déjà une traduction, source HTTP 429) ; LaBRADOR : « pas entièrement résolu » porte sur les implications post-quantiques (source Anza), pas sur « l'analyse de sécurité », corrigé aussi en français ; nuances (« Anza notes », « the two teams », « a PQ scheme that has consensus ») ; message d'erreur des `label_en` de source vides ; test étendu à `question_en`, `label_en` de variante et de source ; espace avant les deux-points retirée en anglais.
- Laissé ouvert : environ 28 libellés de sources sans `label_en` gardent les guillemets « » en anglais ; le contrôle FR-14 ne tourne qu'en français ; CLAUDE.md §1 dit « interface en français » (à Noé de reformuler, §10).

## 2026-12-07 — Nom public du site

- Décision de Noé : le site s'appelle « Vers des blockchains post-quantiques » / « The road to post-quantum blockchains » (en-tête et titre d'onglet, selon la langue). `pqcost` reste le nom du dépôt et du modèle de coûts.
- L'astérisque ✳ (en-tête, pied de page, étiquettes de section) est retiré : il rappelait le logo de Claude.

## 2026-12-07 — Barre de défilement et sommaire

- Demande de Noé : une barre de défilement plus soignée, qui montre le sommaire pendant le défilement.
- Barre native fine aux couleurs du site (bordeaux, braise au survol). Page d'accueil : rail de repères carrés sur le bord droit, un par section (`web/src/toc.ts`) ; pendant le défilement, au survol ou au focus clavier, il s'ouvre sur les titres des sections, la section courante en orange, et se replie 1,2 s après l'arrêt. Clic : défilement doux sans toucher au routage par hash. Absent de l'explorateur et sous 760 px de large ; transitions coupées avec `prefers-reduced-motion`.
- `check-rendered.mjs` : une entrée par section, chaque entrée a sa cible, aucun sommaire sur l'explorateur.

- Retour de Noé (même jour) : le sommaire ne s'ouvre plus au défilement, seulement quand la souris atteint le bord droit (toute la hauteur sert de zone de survol) ou au focus clavier ; le défilement ne fait que déplacer le repère courant.

## 2026-12-07 — Section Solana : la réponse d'abord

- Retour de lecture transmis par Noé : l'introduction (« Les quatre surfaces sont celles qu'identifie Anza. ») supposait connus Anza et la notion de surface.
- La section s'ouvre maintenant sur la question « Où en est Solana face au risque quantique ? », puis un bloc réponse tiré de l'état : ce qui est actif sur le mainnet (titre, date, résumé sourcé, lien vers la carte), les surfaces implémentées mais non activées, la prochaine échéance annoncée. Une phrase explique ensuite Anza et les surfaces avant la matrice, inchangée. Aucun chiffre écrit dans l'interface.
- Correctif (même jour) : après un clic dans le sommaire, le panneau se refermait mal (focus resté sur le lien, souris encore au bord). Le focus passe à la section visée, et le survol reste sans effet jusqu'à ce que la souris quitte le bord.
- Correctif (même jour) : la zone de survol du sommaire couvrait les boutons FR/EN de l'en-tête ; elle commence maintenant sous l'en-tête et est plus étroite.
- Correctif (même jour) : la zone de survol restait large parce que les titres masqués gardaient leur largeur. Fermés, ils n'en prennent plus ; la zone fait deux fois la distance entre les repères et le bord (repères à 29 px, zone de 59 px), repères au milieu.

## 2026-12-07 — Passe éditoriale de l'accueil, en-tête

Deuxième retour de lecture transmis par Noé, et demande sur l'en-tête.
- Accueil : le paragraphe d'ouverture explique d'abord l'enjeu (une signature autorise une transaction ; un ordinateur quantique pourrait en falsifier certaines), puis la promesse du site en une ligne. Le titre est conservé. Hauteur du hero ajustée pour que le texte reste sur le ciel sombre.
- Solana : la réponse « déjà actif » commence par le fait en mots simples, le nom de la mesure, la date et les SIMD passent sur une ligne de source avec le badge. Nouveau champ facultatif `lead` / `lead_en` dans `protocol_state.toml` (les deux ou aucun, non vides, contrôlé par `pqcost-core`), renseigné pour `solana-v1-tx-4096` ; sinon le résumé est affiché. Aucune valeur ni aucun statut changé.
- Deux intitulés qui suggéraient une protection plus avancée que les données : « la partie du réseau qu'elle protège » devient « chaque ligne correspond à une partie exposée du réseau ; les colonnes indiquent où en sont les travaux » ; « Ailleurs, qui a déjà basculé » devient « Où en sont les autres réseaux et les organismes de normalisation ? ».
- Chiffres : l'introduction liste d'abord les questions auxquelles répondent les tableaux (tirées des vitrines), la méthode de calcul vient ensuite.
- En-tête : les liens État des lieux, Chronologie et Chiffres, redondants avec le sommaire, sont retirés ; reste un bouton plein vers l'autre page (« Explorer le modèle → », ou « ← État des lieux » depuis l'explorateur).
- Hero (même jour, demande de Noé) : ligne des compteurs (mesures, relues, étapes, échéances) retirée. L'image est cadrée plus haut sur ordinateur : dessinée sur 94 % de la hauteur du hero à partir du haut, elle se fond dans le crème en dessous, et l'espace sous le texte passe de 13 à 9 rem. Téléphones : cadrage inchangé, ancré en bas.
- Hero, retouche : sur ordinateur, le hero fait la hauteur de l'écran sous l'en-tête, image ancrée en bas (le ciel vide est rogné en haut) : l'Acropole est entière à l'arrivée sur le site (vérifié à 1024×768, 1280×800, 1440×900). Une bande sombre à gauche garde le texte lisible au-dessus de la ville. Remplace le cadrage précédent.

## 2026-12-07 — Rangement

Décisions de Noé :
- Licence MIT confirmée (fichier `LICENSE`) ; PRD §8 et §14 alignés. Le nom public du site (« Vers des blockchains post-quantiques ») est aussi reporté dans le §14.
- Image du hero : pas d'attribution nominative à ajouter ; l'auteur l'a partagée en autorisant l'usage libre (voir l'entrée « Publication sur GitHub Pages »).
- CLAUDE.md §1 : l'interface a une version anglaise ; tout texte affiché a son équivalent anglais.

## 2026-12-07 — Vérification des paramètres `to_verify`

Relecture des sources primaires par le `verifier` (paramètres Solana et ratios de vérification) :
- `solana.tx.sig_count_prefix_bytes` (1), `sig_count_prefix_max_signatures` (127), `transfer_message_bytes` (150) : confirmés (source MDX de solana.com, short-vec d'anza-xyz/solana-sdk, décompte legacy détaillé), passés en `verified`.
- Preuve de migration d'Anza : 400 kB et 55 ms confirmés (billet), passés en `verified` ; la PR anza-xyz/cryptography#10 publie aussi `verification_time_ms: 13`, ajouté comme `verify_ns` (13 ms, `paper`). Le coût CPU de la migration est maintenant connu (1 M comptes : 13 000 s de cœur). Valeur exacte de la PR (400 848 o) non retenue : on garde la valeur arrondie du billet.
- Ratios Jump (Falcon 0,25×, ML-DSA-44 0,80×) : valeurs relues, méthode de mesure non décrite ; restent `to_verify` jusqu'au palier 2.
- État des lieux, 4 affirmations relues dans leur source primaire, toutes passées en `read` :
  - Syscall Falcon : c'est SIMD-0461 (SIMD-0416 est sans rapport), fermée sans fusion le 2026-06-17 ; niveau `proposed` → `research`.
  - FIPS 206 : pas de brouillon public ni de version finale ; le NIST annonçait le 2026-09-28 un nouveau plan (signature en virgule fixe). Source NIST au lieu d'Anza.
  - Liquid (SHRINCS) : confirmé (billet Blockstream du 2026-03-03), deux transactions de démonstration sur le réseau principal ; niveau `production` conservé, à revoir par Noé (démonstration plutôt qu'usage).
  - BIP-361 : section de déploiement retirée en avril 2026 pendant la relecture, jugée « not actionable » ; la version de la presse (décembre, en attente d'un schéma consensuel) était fausse.
  - Billet « quantum readiness » de la Solana Foundation : citations confirmées dans la copie d'archive du 2026-04-27.
- `consensus.toml` :
  - BLS 96 o (draft CFRG-05 §1.1) et 192 o (sérialisation ZCash, source changée) : `verified`. Ethereum et Alpenglow utilisent la variante à signature dans G2 (96 o compressée) ; le fork jito-solana construirait ses votes en 192 o (non confirmé dans Agave) : indice pour la question ouverte PRD §14.2.
  - leanVM 338 et 176 KiB : `verified`, README épinglé au commit 44635ca ; les valeurs plus récentes (327 et 171 KiB dès 99df527) ne sont pas reprises.
  - Chipmunk rectifié (728 000 o à 8192 signataires) : reste `to_verify`. Les transparents des auteurs donnent « >728 KB » à 2^20 signataires (borne inférieure), leur Preview Writeup >831 Ko : nombre de signataires et valeur à trancher par Noé après lecture du papier.
  - Aerie (1 379 533 o et 67 584 o) : restent `to_verify` (valeurs dérivées du résumé ; corps de l'ePrint inaccessible, Cloudflare 403).
- PRD §2.2 parle encore d'un « précompilé proposé (SIMD-0461) » : dépassé, la réalité l'emporte (proposition fermée).
- `to_verify` restants : ratios Jump (2), hypothèses de matériel et de propagation (`assumption`, par nature), Chipmunk rectifié, Aerie (2), `verify_ns` d'Ed25519 (hypothèse, à remplacer par la mesure du palier 2).

## 2026-12-07 — Palier 4 : rejeu Solana

Plan validé par Noé (`docs/plan-palier-4.md`) : RPC public sans clé, 300 blocs répartis sur la dernière epoch complète. Branche `palier-4-solana-replay`, partie de la base commune et destinée à `main` et à `ecole`.

### Modèle
- `pqcost-core::replay` : pour chaque variante de signature, part des transactions réelles au-dessus de 1232 et 4096 o (votes inclus et exclus) et quantiles de taille. Chaque entrée de l'histogramme passe par `tx_size` : aucune formule de taille propre au rejeu. API `replay_json`, binding WASM `replay`.
- Format v1 (SIMD-0385) : signatures en fin de transaction, sans préfixe de comptage. Nouveau paramètre `solana.tx.v1_sig_count_prefix_bytes = 0` (`spec`, `verified`, SIMD-0385@6cc1753 l. 54-71, constaté sur un bloc réel) et champ optionnel `version` de `TxInput` (défaut legacy : rien ne change pour les appels existants). La migration des comptes garde le préfixe d'un octet pour ses deux limites (surestimation d'un octet en v1, sans effet sur le nombre de transactions à l'arrondi près).

### Collecteur `solana-replay`
- Décodeur maison des formats legacy, v0 et v1, testé sur trois transactions réelles de l'epoch 1107 dont les valeurs ont été relues indépendamment (`encoding: json`). Pas de SDK Solana.
- Lecture seule : `getEpochSchedule`, `getEpochInfo`, `getBlock` ; une requête toutes les 3 s, pauses doublées sur HTTP 429.
- Dépendances ajoutées, épinglées, binaire seulement (jamais dans `pqcost-core` ni le WASM) :
  - `ureq =3.6.0` : client HTTP bloquant ; son TLS (`rustls`) s'appuie sur `aws-lc-rs`, donc du code C, limité au binaire ; suffit pour des appels séquentiels lents.
  - `base64 =0.23.1` : décodage des transactions renvoyées par `getBlock`.
  - `anyhow =1.0.105` : erreurs du binaire (CLAUDE.md §4).

### Premiers constats sur un bloc (epoch 1107, avant la collecte)
- 160 transactions sur 358 au format v1 ; certaines dépassent déjà 1232 o (2451 o).
- Aucune transaction de vote dans le bloc : cohérent avec Alpenglow, qui sort les votes des blocs. Le rejeu le mesurera sur tout l'échantillon ; l'affirmation « Alpenglow actif sur mainnet » de l'état des lieux reste `to_verify` tant qu'une source primaire ne l'a pas confirmée.

### Collecte et résultats (2026-12-07)
- `data/replay/2026-12-07-epoch-1107.json` : epoch 1107 (slots 478 224 000 à 478 655 999), 300 slots demandés, 299 blocs lus (4 slots vides ; un intervalle sans bloc sur 4 slots consécutifs), 117 531 transactions, 4 862 entrées d'histogramme, aucune transaction non décodée, aucune erreur 429. Collecteur au commit 97725ef, rustc 1.99.1. Fichier de 630 Ko (39 Ko compressés dans le bundle).
- Formats : legacy 22,4 %, v0 27,0 %, v1 50,5 %. Signatures : 1 pour 94,6 %, 2 pour 4,6 %, jusqu'à 12. Transferts simples : 1,4 %. **Aucune transaction de vote** dans les 299 blocs (constat ; l'explication par Alpenglow reste à sourcer).
- Ed25519 (contrôle) : 20,0 % des transactions dépassent déjà 1232 o (elles sont en v1), aucune ne dépasse 4096 o (maximum observé : 4096 o exactement). Médiane 905 o.
- RQ2, part au-delà de 1232 o / de 4096 o :
  - Falcon-512, clé enregistrée : 69,6 % / 0,2 % (médiane 1540 o) ;
  - Falcon-512, clé portée : 100 % / 4,1 % ;
  - ML-DSA-44, clé enregistrée : 100 % / 18,4 % ;
  - ML-DSA-44, clé portée : 100 % / 76,3 %.
- Lecture : avec Falcon-512 et un registre de clés (la piste d'Anza), presque toutes les transactions actuelles tiendraient dans le format v1 de 4096 o, mais plus des deux tiers ne tiendraient plus en 1232 o. ML-DSA-44 exclurait près d'une transaction sur cinq même avec un registre.
- Affichage : section « Données réelles » de l'accueil (tableau par variante, badge `measured`) et phrase dans la réponse Solana.

### Passage du `verifier` (2026-12-07)
Verdict : **OK avec réserves, fusionnable.** Calcul, décodage (relu contre SIMD-0385), données et commandes confirmés ; les chiffres de RQ2 recalculés indépendamment en Python concordent au dixième ; un bloc relu sur le RPC (slot 478 224 720 : 354 transactions, aucun vote) concorde. Réserves traitées :
- R1 : le format v1 n'a pas de tables d'adresses (SIMD-0385 l. 194-195). Une transaction v0 (27 % de l'échantillon) passée en v1 devrait écrire ses adresses en entier : les parts au-delà de 4096 o sont des **minimums**. Dit dans l'interface et ici. Le nombre d'adresses prises dans des tables n'est pas collecté : à ajouter au collecteur si l'on veut chiffrer cet effet.
- R2 : les parts de la répartition (formats, signatures, catégories) viennent désormais du cœur (`permyriad` de chaque `Share`) ; seule la somme d'affichage de la longue traîne reste en TypeScript. Chaque ligne chiffrée de la liste porte son badge `measured`, et `check-rendered` la contrôle. L'étiquette `measured` de l'échantillon est encore ajoutée côté TypeScript (`replayTrace`) : le cœur ne la porte pas dans sa trace.
- R3 : `blocks_skipped` compte les slots essayés sans bloc (sautés, ou indisponibles au RPC), pas des intervalles : commentaire corrigé.
- R4 : `ureq` tire `aws-lc-rs` (code C) pour TLS, limité au binaire : phrase corrigée ci-dessus.
- R5 : écart avec le plan : la section « données réelles » est sur l'accueil, pas dans l'explorateur, parce qu'elle répond à la question principale du site. `without_votes` est calculé mais non affiché (aucun vote dans l'échantillon).
- R6 : la note du paramètre v1 cite aussi SIMD-0385 l. 186-192.
- R7 : `collector_commit` porte le suffixe `-dirty` si `crates/` a des modifications non commitées au moment de la collecte.

## Palier 2 : banc de mesures de base (`pqbench`), 2026-12-07

Plan : `docs/plan-palier-2.md`, validé par Noé le 2026-12-07 (bibliothèques en Rust pur).

### Livré

- `crates/pqbench` : `trait Scheme` (PRD §6.1, avec un type de clé de signature associé), un module par famille (`ed25519`, `falcon`, `mldsa`, `slhdsa`, `bls`), bancs Criterion (`benches/schemes.rs` : clé, signature, vérification ; agrégation BLS pour 100 et 1000 signataires), binaire d'export (`src/main.rs`).
- `data/measured/2026-12-07-<schéma>.json`, un par schéma (9), au format §6.2 étendu : `timings_ns` pour `keygen`, `sign`, `verify` (médiane, IC95 de Criterion, nombre d'échantillons), `sizes` (dont `sk`), `peak_mem_bytes` et son détail par opération, `library` (nom, version, source, somme de contrôle de `Cargo.lock`), `env` (CPU, cœurs, OS, architecture, rustc, profil, commit du banc), `method`, `"provenance": "measured"`.
- Tests : aller-retour et rejet de signatures altérées, tronquées ou d'un autre message pour les 9 variantes ; FR-22 (tailles = `params/schemes.toml`) ; agrégat BLS de 100 signatures vérifié et de 96 o.

### Dépendances (versions exactes, dépendances du seul banc ; `pqcost-core` et le WASM n'en dépendent pas)

- `ed25519-dalek` =3.0.0 : bibliothèque de l'écosystème Solana.
- `blst` =0.3.17 : BLS des clients Ethereum (C et assembleur).
- `fn-dsa` =0.4.0 : Falcon en Rust pur, par T. Pornin. FIPS 206 n'est pas publié : la crate prévient que ses encodages peuvent changer.
- `ml-dsa` =0.1.2 et `slh-dsa` =0.2.0 : RustCrypto, Rust pur.
- `peak_alloc` =0.3.0 : allocateur qui compte le tas et son pic. Choisi pour garder `unsafe_code = "forbid"` dans tout le workspace : l'`unsafe` d'un allocateur global reste dans la dépendance (code relu : il délègue à `System` et ne fait que compter).
- `criterion` =0.8.2 (dev) ; `anyhow` déjà épinglé.

### Décisions de méthode

- Clés dérivées d'une graine fixe et publique (`pqbench::SEED`) : clés de test, runs reproductibles. Pour Falcon, un générateur SHAKE256 de cette graine (`falcon::SeededRng`) fournit aussi les aléas de signature.
- La vérification part des octets de la clé publique et de la signature (décodage compris), comme pour un validateur qui reçoit une transaction.
- Génération de clé mesurée sur 64 graines qui tournent (Falcon rejette et recommence aussi à la génération : 4,7 ms en moyenne contre 3,9 ms sur la seule graine du premier run).
- Signature mesurée sur 64 messages de 150 o qui tournent. Un premier run avec un message unique donnait ML-DSA-44 à 254 µs ; la signature déterministe de ML-DSA refait alors toujours le même nombre de tours de rejet, et ce message tombait sur un tirage favorable. Sur 64 messages : 530 µs. ML-DSA-87 reste un peu plus rapide à signer que ML-DSA-65, ce que prévoit FIPS 204 (nombre moyen de tours : 3,85 contre 5,1).
- Mémoire pic : tas seulement. `fn-dsa` travaille sur la pile : ses chiffres de tas ne montrent que les tampons de sortie et ne disent rien de son empreinte réelle.
- Ed25519 : `verify_strict`, comme `solana-signature` 3.4.1 (`lib.rs:149`, `verify_verbose`).
- BLS : la signature reçue passe le test de sous-groupe ; les clés publiques sont supposées validées une fois, à l'enregistrement (comme Ethereum), pour la vérification simple comme pour celle de l'agrégat.
- La vérification ML-DSA inclut le décodage de la clé, donc ExpandA et le hachage de la clé publique (FIPS 204) : une source qui part d'une clé déjà décodée mesure moins.
- Agrégation BLS : `aggregate` vérifie l'appartenance au sous-groupe de chaque signature reçue (≈ 50 µs chacune), d'où 5 ms pour 100 ; la vérification de l'agrégat inclut l'agrégation des n clés publiques.
- SLH-DSA-128s : 10 échantillons au lieu de 100 (une signature prend 0,56 s).

### Résultats (Apple M5, macOS 27.2, rustc 1.99.1, commit 6368f55, un seul run, médianes)

| Schéma (jeu de paramètres) | pk / sig (o) | clé | signature | vérification | vérif. / Ed25519 |
|---|---|---|---|---|---|
| Ed25519 | 32 / 64 | 14 µs | 16 µs | 39 µs | 1 |
| Falcon-512 | 897 / 666 | 4,7 ms | 187 µs | 26 µs | 0,67 |
| Falcon-1024 | 1793 / 1280 | 23 ms | 384 µs | 53 µs | 1,4 |
| ML-DSA-44 | 1312 / 2420 | 141 µs | 550 µs | 108 µs | 2,8 |
| ML-DSA-65 | 1952 / 3309 | 234 µs | 954 µs | 165 µs | 4,2 |
| ML-DSA-87 | 2592 / 4627 | 329 µs | 827 µs | 260 µs | 6,7 |
| SLH-DSA-SHAKE-128s | 32 / 7856 | 73 ms | 556 ms | 590 µs | 15 |
| SLH-DSA-SHAKE-128f | 32 / 17088 | 1,1 ms | 26,6 ms | 1,6 ms | 41 |
| BLS12-381 (min_pk) | 48 / 96 | 97 µs | 356 µs | 809 µs | 21 |

Agrégation BLS : 100 signatures en 5,0 ms, vérification de l'agrégat 0,84 ms ; 1000 signatures en 50 ms, vérification 1,3 ms.

### Écart avec les chiffres publiés (affiché, non corrigé)

Jump Crypto donne une vérification Falcon-512 à 0,25× Ed25519 et ML-DSA-44 à 0,80×. Ici : 0,67× et 2,8×. Explications établies, sans trancher qui a raison :
- sur ARM, `curve25519-dalek` 5.1.0 prend son backend `serial` (son SIMD n'existe que sur x86_64, `build.rs`, `is_capable_simd`) ; `fn-dsa` n'a d'AVX2 que sur x86 (sur aarch64 : flottants natifs, sans vecteurs) ; `ml-dsa` n'a pas de SIMD pour la NTT, mais son Keccak (`keccak` 0.2.2) utilise les instructions SHA3 d'ARMv8 ;
- notre vérification part des octets (décodage compris, voir plus haut) ;
- la source de Jump ne décrit ni matériel ni bibliothèque.

Les ratios de `params/schemes.toml` restent `paper` / `to_verify` : la bascule papier / mesuré et l'affichage de cet écart sont le palier 3. Un run sous Linux x86_64 (PRD §10) dira quelle part de l'écart vient de la machine.

### Tailles (FR-22)

Les 9 variantes produisent exactement les tailles de `params/schemes.toml` (toutes `spec` / `verified`), plus SLH-DSA-128f (17 088 o, FIPS 205 tableau 2) qui n'est pas dans le modèle. Aucun écart.

### Passage du `verifier` (2026-12-07) : OK avec réserves, toutes traitées

- R1 (bloquante) : les premiers JSON portaient `1422532-dirty` (commit sans `crates/pqbench`) et mêlaient deux runs (signature remesurée seule). Code commité (6368f55), anciens JSON supprimés, banc complet relancé sur l'arbre propre, puis export : chiffres ci-dessus.
- R2 : champ `parameter_set` dans chaque JSON (ex. `SLH-DSA-SHAKE-128s`).
- R3 : explication ML-DSA précisée (SHA3 d'ARMv8, décodage avec ExpandA).
- R4 : génération de clé sur 64 graines.
- R5 : BLS, validation des clés publiques alignée entre vérification simple et agrégat (supposées validées à l'enregistrement).
- R6 : écarts au PRD §6.1 : pas de `sizes()` (tailles lues sur les octets produits), clé depuis une graine de 32 o au lieu d'un `RngCore` (reproductibilité), `verify` sur des octets (coût de décodage compté), type de clé associé ; l'interface `Aggregator` est reportée au palier 5.
- R7 : le test BLS vérifie que le comité a bien 100 clés.
- R8 : `env.bench_profile` et `env.export_profile` au lieu de `profile`.
- R9 : trois graines SLH-DSA indépendantes (SHAKE256) ; module limité aux jeux 128 bits, commenté.
- R10 : Ed25519 en `verify_strict`, comme Solana (vérifié dans `solana-signature` 3.4.1).
- R11 (non traité) : la clé publique BLS de 48 o n'a pas de paramètre dans `params/consensus.toml` à comparer ; à ajouter avec le palier 3 si le modèle en a besoin.
- Non vérifié par le `verifier` : les chiffres de Jump eux-mêmes (restent `to_verify`), et la charge de la machine pendant le run.

## Palier 3 : lien et calibration (FR-30, FR-31), 2026-12-07

Plan : `docs/plan-palier-3.md`, validé par Noé le 2026-12-07. Décisions : le site s'ouvre sur les valeurs des publications ; les ratios de Jump restent `paper` / `to_verify` dans `params/`, sans note ajoutée.

### Livré

- `pqcost-core::measured` :
  - `MeasuredRecord` lit un JSON de `data/measured/` (temps arrondis à la nanoseconde entière) ;
  - `ParamSet::with_measured` remplace le coût de vérification de chaque schéma mesuré par un temps absolu `measured`, dont la source est le fichier ;
  - `validation` calcule les écarts (`Gap` : valeur du modèle et sa trace, valeur mesurée, IC95, `ratio_permille`, `deviation_permille`).
- Règles :
  - les tailles ne sont jamais remplacées ; une taille différente de la spec est une erreur ;
  - les enregistrements doivent venir d'un seul run (même CPU et même commit du banc) ;
  - un run `-dirty` reste `to_verify` ;
  - les schémas hors du modèle (BLS, SLH-DSA-128f) sont listés, sans écart calculé.
- API : champ facultatif `measured` de `Request`. Vide, le modèle rend exactement les résultats d'avant ; tous les tests existants passent sans changement. Nouveau point d'entrée `validation_json` (`ValidationRequest`), binding WASM `validation`.
- Site :
  - `measured-model.ts` embarque `data/measured/*.json`, garde le dernier run et lit le mode dans l'adresse (`?valeurs=mesurees`) ;
  - l'explorateur gagne la bascule « Valeurs » ;
  - nouvelle page `#/validation`, avec son lien dans l'en-tête ;
  - les sources `data/…` des badges deviennent des liens vers le fichier sur GitHub.
- Tests :
  - cœur : 8 tests dans `measured`, 2 dans `api` ;
  - smoke test WASM ;
  - `measured-model.test.ts`, formatage des durées et des écarts ;
  - `check-rendered.mjs` : bascule (adresse, badges `measured`, retour aux publications) et page Validation (60/60 valeurs avec badge).

### Ce que montre la page Validation (run du 2026-12-07, Apple M5)

- Ed25519 : 40 µs supposés (`assumption`), 39,0 µs mesurés, soit −2,6 %.
- Falcon-512 : 0,25× publié (Jump), 0,67× mesuré. ML-DSA-44 : 0,80× publié, 2,76× mesuré.
- Falcon-1024, ML-DSA-65 et -87, SLH-DSA-128s : aucun temps publié dans `params/`. Mesurés, ils reçoivent en mode mesuré un temps de vérification, donc une charge CPU et une frontière de saturation complètes.
- Tailles : les 7 schémas du modèle sont identiques à la norme (FR-22).

### Vérification visuelle (agent-browser)

Défauts trouvés et corrigés :
- tableaux hors de la colonne de texte ;
- lien d'en-tête sans style ;
- boutons radio empilés au-dessus de leur texte sur mobile ;
- liste des bibliothèques en anglais sur la page française ;
- tableau des tailles sur 14 lignes au lieu de 7.

### `to_verify` restants

Inchangés : les ratios de Jump et le temps Ed25519 supposé (40 µs) restent `to_verify`. La page Validation les met face à la mesure.

### Passage du `verifier` (2026-12-07) : OK avec réserves, toutes traitées

- R1 : le statut du badge mesuré était codé en dur à « vérifié » dans le TypeScript. Le cœur fournit désormais `Gap.measured_param` (provenance, statut, source, note) ; un run `-dirty` est `to_verify` sur la page aussi (test ajouté).
- R2 : « publications » corrigé en « publications et hypothèses » (Ed25519 : 40 µs est une `assumption`), dans la page et dans la bascule.
- R3 : une phrase sous le tableau des temps explique pourquoi l'écart de temps (2,6× pour Falcon-512) diffère de l'écart de ratio (2,67×) : le premier mêle l'hypothèse Ed25519 au ratio publié.
- R4 : plus aucun fait codé en dur dans la page : le profil de compilation (`env.bench_profile`) et les jeux de paramètres (`parameter_set`) viennent des JSON.
- R5 : écarts arrondis une seule fois, depuis les médianes (Falcon-512 : 2670 ‰ au lieu de 2672).
- R6 : tests de refus ajoutés (médiane nulle ou absente, IC inversé, provenance autre que `measured`, date invalide).
- R7 : calculs en `i128` vérifiés, conversions par `try_from` : un résultat qui ne tient pas donne `None`, jamais une valeur tronquée.
- R8 : la note du ratio mesuré cite les deux fichiers (schéma et Ed25519).
- R9 : écart au plan : la bascule n'est que dans l'explorateur, parce que l'accueil n'affiche aucun temps de vérification.
- R10 : durées toujours à une décimale (39,0 µs, IC [38,9 µs ; 39,0 µs]).

## Palier 5 : mesurer l'agrégation post-quantique (FR-50 à FR-52, RQ3), 2026-12-07

Plan : `docs/plan-palier-5.md`, validé par Noé le 2026-12-07. Décisions : accès aux dépôts GitHub pour le dérisquage ; trois familles (leanVM, Lemur, Falcon + LaBRADOR), chaque limite affichée ; n = 10 000 là où c'est faisable ; signataires Lemur recopiés, et affichés comme tels.

### Dérisquage

- leanMultisig est devenu leanVM (`leanEthereum/leanVM`). Il passe à n = 10 000 sur l'Apple M5 (24 Go).
- condor-rs (`184c2e3`), cité par FR-50, est écarté : son exemple « aggregate_falcon » prouve un témoin aléatoire, pas de vraies signatures Falcon, et le dépôt ne bouge plus depuis septembre 2025. Remplacé par aggregate-falcon-rs (implémentation tierce, mai 2026, non auditée), seule implémentation publique trouvée qui agrège de vraies signatures Falcon-512 par LaBRADOR.
- Lemur (artefact d'ePrint 2026/1161) n'implémente qu'un jeu de paramètres (τ = 20, prévu pour 1 024 signataires ; 8 192 « dans le profil »). Une clé prend 6 min à générer sur 10 cœurs (arbre de 2^20 créneaux) : le banc des auteurs génère 2 signataires et les recopie ; nous faisons de même.

### Dépendances (crate `pqagg`, workspace à part)

`crates/pqagg` est exclu du workspace racine : leanVM compte des dizaines de crates, et ni `cargo test --workspace`, ni le WASM, ni le job CI principal ne doivent les compiler. Un job CI `pqagg` le construit et le teste à n = 4.

- leanVM `4c68f7e51c1c7b2e2db780760c17c357a04300ca` (Git, MIT/Apache-2.0) : `aggregation` (avec `signers-cache`), `claims`, `experimental_dispatch`, `isa`, `lean_xmss`, `allocator` (jemalloc, l'allocateur de leur banc, utilisé pour les trois familles), `bench_harness` (pic RSS par `getrusage` : l'`unsafe` reste dans la dépendance).
- Lemur `0a32529de1b14dfc20af1065c38c075921e9044e` (Git, MIT) : `lemur-rs`.
- aggregate-falcon-rs `c2e8e866d9fdec5a3f46e4f4ecb0079d588b5a76` (Git, MIT) : `aggregate-falcon`, et `bincode =1.3.3` pour encoder sa preuve.
- `pqcrypto-falcon =0.4.1`, `pqcrypto-traits =0.3.5` (PQClean) : les clés et signatures Falcon-512 au format round 3 que décode aggregate-falcon-rs, aux versions de son `Cargo.lock`. `fn-dsa` 0.4.0, notre bibliothèque Falcon du palier 2, n'emballe pas les bits dans le même ordre (coefficients de la clé publique en petit-boutiste, là où Falcon round 3 commence par le bit de poids fort) : ses clés et signatures ont les mêmes tailles mais ne s'échangent pas avec les autres implémentations. Le libellé « pre-FIPS 206 encoding » des JSON du palier 2 veut dire « encodage antérieur à FIPS 206 », pas « encodage Falcon round 3 ».
- `anyhow`, `thiserror`, `serde_json` aux versions du workspace racine.
- Compilation : `lto = "thin"`, `codegen-units = 1` et `target-cpu=native` (`crates/pqagg/.cargo/config.toml`), les réglages de leanVM, appliqués aux trois familles. L'export refuse de tourner hors de `crates/pqagg`, où ce fichier s'applique.

### Méthode

- Un processus enfant par (construction, n) : la mémoire pic d'une mesure est la sienne (pic RSS du processus, génération des signataires comprise).
- Un passage d'échauffement, puis 5 passages mesurés (n ≤ 1 024) ou 3 ; le JSON garde la médiane, le min, le max et chaque passage.
- Chaque agrégat mesuré est vérifié à partir de ses octets et des seules données publiques (clés, message) ; un agrégat dont un bit est inversé doit être refusé, sinon la mesure échoue. Les tests (n = 4) inversent aussi le premier et le dernier octet et tronquent l'agrégat.
- Une mesure qui avorte est retentée, 3 fois au plus ; chaque échec est écrit dans le JSON (`failed_attempts` et une note), jamais effacé.
- leanVM : taux WHIR 1/2 (celui du point `paper`) et 1/4 (celui de l'en-tête de son README) ; mode mémoire réduite à n = 10 000 seulement (environ 20 Go sans lui). Clés élaguées à 16 indices de feuille, comme les signataires du banc de leanVM ; signatures et vérification inchangées.

### Résultats (run du commit `f6d8750`, Apple M5, 2026-12-07 UTC)

| Construction | n | Agrégat | Agrégation | Vérification | Mémoire pic |
|---|---|---|---|---|---|
| leanVM, taux 1/2 | 100 / 1 000 / 10 000 | 244 / 280 / 340 ko | 80 ms / 0,48 s / 8,8 s | 5,4 / 5,7 / 9,2 ms | 0,46 / 2,0 / 11,4 Go |
| leanVM, taux 1/4 | 100 / 1 000 / 10 000 | 172 / 199 / 244 ko | 0,11 / 0,81 / 17,1 s | 4,8 / 5,5 / 7,7 ms | 0,53 / 2,4 / 15,2 Go |
| Lemur | 100 / 1 024 / 8 192 / 10 000 | 163 / 191 / 213 / 214 ko | 0,10 / 1,0 / 3,5 / 5,8 s | 4,5 / 13,8 / 100 / 122 ms | 0,15 / 1,3 / 10,6 / 13,1 Go |
| Falcon + LaBRADOR | 8 / 32 / 64 / 100 | 75 / 71 / 84 / 82 ko | 1,0 / 3,3 / 6,7 / 14,5 s | 0,83 / 2,6 / 6,3 / 11,2 s | 3,8 / 14,1 / 14,9 / 15,4 Go |

Face au modèle :
- leanVM, taux 1/2 : le seul point `paper` (1 550 signatures, 346 112 o, commit `44635ca` de leanVM) sert de borne en dessous de 1 550 et de dernière valeur au-delà. À n = 10 000, le modèle reporte 346 112 o « au-delà des points publiés » ; la mesure donne 339 920 o (−1,8 %). La version mesurée (`4c68f7e`) n'est pas celle du point : l'écart mêle l'évolution du code et la machine.
- Lemur : le seul point `paper` (380 000 o pour 2^20 signataires) sert de borne ; mesuré de 0,43× à 0,56× de cette borne, ce qui est attendu pour 100 à 10 000 signataires.
- Falcon + LaBRADOR : aucune valeur dans `params/` ; la vérification, non succincte, prend des secondes et croît avec n.

### Écarts et limites

- FR-51 (n = 10 000) : atteint pour leanVM ; Lemur à 10 000 hors de son profil (noté dans le JSON) ; Falcon + LaBRADOR jusqu'à n = 100.
- Falcon + LaBRADOR avorte au hasard à n = 100 (panique « capacity overflow » dans aggregate-falcon-rs, qui dépend des clés tirées) : échec au premier run complet et à 2 essais manuels sur 4 ; au run retenu, la mesure a réussi du premier coup. Les clés de PQClean viennent du générateur de l'OS : ce run n'est pas rejouable à l'identique, seulement statistiquement.
- Lemur : 2 signataires distincts recopiés jusqu'à n ; la vérification individuelle préalable de l'agrégation porte donc sur des copies.
- leanVM écrit son cache de signataires dans sa copie Git de Cargo (`~/.cargo/git/checkouts/…`) ; Lemur écrit le sien dans `crates/pqagg/target/pqagg-cache/`. Chaque cache est revérifié au chargement.
- Le dérisquage avait mesuré, avec le banc de leanVM, 39 s de preuve à n = 10 000 (taux 1/4, mémoire réduite) ; notre banc mesure 17,1 s. Écart non expliqué (nombre de threads ? cache des signataires ?) ; les deux chiffres sont gardés ici.
- Premier run complet (commit `836283f`) écarté : écrit sous les anciens noms `data/measured/agg-*.json`, qui cassaient la bascule du palier 3 (elle charge tous les `data/measured/*.json`), et sans Falcon n = 100. Les mesures publiées viennent du second run.
- Écart au PRD §6.1 : `trait Aggregator` n'a pas `aggregate_size(n)`. Une preuve n'a pas de taille prévisible par formule ; la taille est celle de l'agrégat encodé, mesurée. Le critère du plan (§4) « tailles cohérentes avec `aggregate_size(n)` » est donc remplacé par la vérification de chaque agrégat et le refus des agrégats altérés.

### `to_verify`

Aucun introduit : les 14 mesures sont `measured` / `verified` (commit propre). Les points `paper` comparés (leanVM, Lemur) étaient déjà `verified`.

### Passage du `verifier` (2026-12-08) : OK avec réserves, toutes traitées

Écarts recalculés à la main (leanVM n = 10 000 : −1,8 % ; Lemur n = 8 192 : 0,561), point leanVM `paper` relu dans le README de `44635ca`, 14 JSON cohérents ; bascule du palier 3 intacte.
- R1 et R3 : la page disait seulement les limites du banc, en anglais, dans les notes. Chaque tableau d'agrégation porte maintenant une phrase en français et en anglais : version de leanVM différente du point publié, taux 1/4 sans valeur dans le modèle ; Lemur recopié, hors profil à 10 000, point publié d'un autre jeu de paramètres ; Falcon + LaBRADOR non audité, non succinct, échecs aléatoires à n = 100. La note n'est pas ajoutée aux JSON, pour ne pas écarter le code du run publié ; à faire au prochain run.
- R2 : « aucune valeur publiée » était faux (le README de leanVM publie aussi le taux 1/4, Aardal et al. publient des tailles Falcon) : remplacé par « pas de valeur dans le modèle ». Ajouter ces points à `params/` reste à décider par Noé.
- R4 : un seul format d'écart (pourcentage) dans les tableaux d'agrégation.
- R5 : les notes du banc, en anglais, restent dans les JSON, liés sous chaque tableau.
- R6 : commentaire corrigé (les noms des constructions viennent de la page, pas du modèle).
- R7 : écart `aggregate_size` noté ci-dessus.
- R8 : cette section et la liste des `to_verify`.

## Site : lisibilité dès la première visite (PRD du site, lots A et B), 2026-12-08

PRD : `docs/site-readability-prd.md`. Plan : `docs/plan-site-lisibilite.md`, validé par Noé le 2026-12-08. Ses décisions :
- ligne `main` seule (`ecole` garde son accueil réduit) ;
- lots A et B dans la même passe ;
- textes rédigés par l'agent, relus par Noé avant la fusion.

### Données (`params/protocol_state.toml`, `pqcost-core::state`)

- **`[synthesis]`** : la question de l'accueil et trois phrases, FR et EN. Chaque phrase cite au moins une mesure existante, et le cœur refuse une mesure inconnue. La prochaine étape n'est pas écrite à la main : c'est la première échéance de la chaîne.
- **Échéances (`[[event]]` de type `target`)** : elles nomment désormais leur `actor` et leur `done_when`/`done_when_en`, ce qu'il faudra constater pour les tenir. Le cœur refuse une échéance qui ne les donne pas. Une date peut aussi être une année (`AAAA`), pour garder la précision de la source.
- **Prochaines expériences de pqcost (`[[step]]`)** : question, statut (`available`, `planned` ou `open`), date facultative, références vers le plan ou le journal (URL obligatoire), et `reviewed`, le jour où Noé confirme le statut. Tant que `reviewed` manque, la page affiche « statut à confirmer par l'auteur ». Écart au plan : ces étapes vivent dans `protocol_state.toml`, pas dans un `roadmap.toml` séparé. On garde ainsi un seul chargeur et une seule validation.
- **Échéance passée** : quand la période d'une échéance est finie à la date du visiteur, la page affiche « échéance passée, activation à vérifier ». Le calcul (`overdue`, `deadlineEnd`) vit dans `web/src/home-model.ts`, à côté de `recent()` : c'est une comparaison de dates pour l'affichage, pas du modèle. Le cœur ne peut pas lire l'horloge (`CLAUDE.md` §4).

### Pages

- **Accueil.** Il s'ouvre sur le bilan daté : la date du relevé, la question, les trois phrases avec un lien vers leur fiche, puis la prochaine étape annoncée et sa source. Le texte pédagogique et un court lexique (signature, réseau principal, réseau d'essai ou prototype, consensus) passent dans un volet repliable.
  Nouvel ordre : bilan, « Ce qui vient ensuite », Solana, autres réseaux, puis actualités, rejeu, chronologie, chiffres et méthode. Les anciennes ancres restent valides.
- **« Ce qui vient ensuite » (`#suite`).** Deux tableaux séparés, pour qu'une date annoncée ne se lise jamais comme un plan de l'auteur :
  - engagements des réseaux : acteur, étape, échéance, ce qu'il faudra constater, source ;
  - prochaines expériences de pqcost.
- **Autres réseaux.** Chaque ligne commence par l'usage concerné et le niveau atteint.
- **Navigation.**
  - En-tête : trois liens fixes, « État des lieux », « Simuler un scénario » et « Vérifier les mesures ».
  - Sommaire : un `<details>` en bas à droite, utilisable au toucher et au clavier. Ses liens sont de vraies ancres : la section s'inscrit dans l'adresse, et elle survit au rechargement et au bouton Retour.
  - Après un changement de page, le focus va sur le titre, et une région `aria-live` annonce la page. `main` n'est plus `aria-live` : chaque nouveau rendu relisait toute la page.
  - Un lien d'évitement mène au contenu.
  - Le pied de page a de vrais liens vers les sources, le journal et l'état des lieux.
  - Si le WASM ne charge pas, la page renvoie à `docs/etat-des-lieux.md` et aux données structurées.
- **Explorateur.** La question vient en tête : un exemple de référence, le schéma, le transport de la clé, et le verdict juste à côté. Sous le verdict, le même scénario avec l'autre transport de clé, recalculé par le cœur. Les autres réglages sont regroupés par question dans des volets repliables. Les cinq scénarios et la bascule publié/mesuré ne changent pas. Une annonce courte du verdict remplace la région `aria-live` qui couvrait tous les résultats.
- **Validation.** La page devient « Vérifier les mesures ».
  - Un guide de lecture repliable distingue mesuré, publié et calculé, ainsi que les trois cas : donnée absente, autre jeu de paramètres, à vérifier.
  - Chaque tableau commence par « ce que montre ce tableau » et sa limite.
  - L'explication des écarts passe avant les tableaux.
  - Un écart sans valeur publiée s'affiche « sans comparaison » (avant : « nouveau »).
- **Rejeu.** Il dit que les transactions sont observées et que le remplacement de leurs signatures est simulé.

### Vérifications

- `cargo fmt`, `clippy -D warnings`, `cargo test --workspace` (115 tests) ; vitest (63 tests, dont l'échéance passée à chaque précision de date) ; `tsc`.
- `web/scripts/check-rendered.mjs` : 45 contrôles, dont ceux de la recette du PRD :
  - à 390 × 844, la date et la première phrase du bilan sont dans le premier écran ;
  - à 320 px, aucune page ne défile à l'horizontale ;
  - les trois liens de l'en-tête sont identiques sur chaque page, et la page courante est marquée ;
  - le focus va sur le titre après un changement de page ;
  - `#ailleurs` est retrouvé après un rechargement et après le bouton Retour, et un lien du sommaire inscrit sa section dans l'adresse ;
  - l'ancienne ancre `#m-…` fonctionne toujours ;
  - échec simulé du WASM (requête bloquée) : le lien vers l'état des lieux est présent ;
  - au téléphone, le réglage de la clé et son verdict sont sur le même écran ;
  - chaque tableau de validation a sa phrase d'enseignement ou de limite.
- Contrastes calculés : petits libellés à au moins 4,5:1 (gris atténué 4,8:1 sur crème). Le gris doux (3,1:1) ne sert qu'aux grands titres.

### Passage du `verifier` (2026-12-08)

Verdict : **OK avec réserves**. Aucun résumé ne fait passer une étape préparatoire ou une annonce pour une protection active. Traitement des réserves :

- **R1** : la 3ᵉ phrase du bilan parle des votes ; elle cite maintenant aussi `solana-ax-votes`.
- **R2** : la 2ᵉ phrase renvoie d'abord à `solana-winternitz-vault`, qui soutient « seul un coffre optionnel ». « Restent vulnérables » s'appuie sur la feuille de route et sur le constat principal de l'état des lieux.
- **R3** : le critère de la phase 1 de Solana est donné comme notre lecture de « securing assets », à confirmer dans la source.
- **R4** : les deux critères d'Ethereum (2028 et 2029) reprennent le périmètre de la fiche : exécution, consensus et données.
- **R5** : la référence du banc Linux x86 renvoie au journal du palier 2, qui annonce ce run.
- **R6** : une expérience aux mesures publiées affiche « mesures du … » ; les autres, leur date prévue ou « date ouverte ».
- **R7** : le cœur refuse une synthèse dont la chaîne n'a aucune échéance (sinon, la prochaine étape disparaîtrait sans erreur). Le test est ajouté.
- **R8** : nouveaux contrôles : bouton Retour, « date ouverte » et statut de relecture en français, page de validation en anglais.
  - Le zoom à 200 % est couvert par le contrôle à 320 px : à 200 %, un écran de 640 px CSS est plus large.
  - L'affichage réel de « échéance passée » n'est pas contrôlé dans la page, car aucune échéance n'est encore dépassée. Sa logique est testée dans vitest pour chaque précision de date.
- **R9** : accepté. Les phrases « ce que montre ce tableau / limite » de la page de validation sont du texte d'interface écrit en TypeScript, comme les contextes du palier 5. Leur contenu reprend le journal (paliers 2 et 5).
- **Écart non signalé, relevé par le `verifier`** : le sommaire utilise des ancres natives, pas `history.pushState`. Le résultat est le même et il est testé.

### Reste à faire par Noé

- Relire les phrases de `[synthesis]`, les `done_when` et les `[[step]]`, puis renseigner `reviewed` sur chaque étape.
- Mener le test de lecture : `docs/site-test-protocole.md`.
- Faire un passage avec VoiceOver.
- Écart de formulation avec l'exemple du PRD : le bilan parle d'un « cluster prototype d'Anza », pas d'un « réseau d'essai ». La source décrit un prototype de bout en bout, pas un testnet public.

### Relevé du 2026-12-08 et comparaison des réseaux

Noé a partagé un tableau de 21shares (6 décembre, source secondaire) et a validé : relire les sources primaires (accès réseau accordé pour cela), mettre à jour l'état, ajouter les réseaux manquants, et présenter la comparaison avec une ligne par réseau.

- **Sources relues (`read`) :**
  - Ethereum : objectif de l'EF avant fin 2027, via pq.ethereum.org, qui cite la déclaration du 2 décembre sur X. Le post X lui-même n'est pas lisible sans JavaScript.
  - Solana : la phase 1 est le registre de clés de secours (billet d'Anza). Le critère n'est plus « notre lecture » : il reprend le texte.
  - NEAR : consensus post-quantique fin 2027 (billet d'août).
  - BNB Chain : BEP-713, testnet vers janvier 2027.
  - XRP Ledger : Ripple vise 2028.
- **Connus seulement par la presse (`to_verify`) :**
  - Hyperliquid (proposition au T1 2027) ;
  - Zcash (Bonsai) ;
  - Bitcoin (brouillons de BIP fin janvier 2027) ;
  - la « priorité 2027 » de Ripple et le consensus hybride de NEAR au T1 2027 (cités dans les textes, sans échéance propre).
- **Alerte BN254 du 6 décembre :** l'article que Noé a envoyé n'est pas l'annonce « fin 2027 ». C'est l'alerte de l'EF sur BN254, cassée même face à un attaquant classique. Elle entre dans la chronologie comme contexte, sans mesure liée.
- **Mesure `read` modifiée, avec l'accord de Noé :** `ethereum-pq-deadline`. Son titre et son résumé intègrent l'objectif de 2027 ; la mention de l'échéance de 2029 est conservée.
- **Date du relevé :** `meta.retrieved` passe au 2026-12-08.
- **Comparaison des réseaux (« Ailleurs ») :** une ligne par réseau, avec :
  - le niveau atteint, sur quatre paliers (le format de 21shares, avec nos niveaux et nos couleurs) ;
  - les mesures qui atteignent ce niveau, chacune avec son titre, sa surface et son statut ;
  - la prochaine échéance.

  Les titres sont affichés, pas seulement la surface. Sans eux, Solana paraîtrait « en production » au même titre qu'Algorand, alors que ses mesures en production sont des transactions agrandies (une préparation) et un coffre optionnel. Le texte d'introduction précise que « comptes protégés ne veut pas dire consensus protégé ».
- **Écart avec 21shares :** leur tableau dit que seul NEAR est en production. Nos relevés comptent aussi Algorand et Liquid, parce que nous classons chaque mesure et non chaque réseau. C'est expliqué dans `docs/etat-des-lieux.md` §0 bis.
- **Contrôles :** 115 tests Rust, 64 vitest, `check-rendered` vert (contrôle de la comparaison ajouté : 11 réseaux, Solana en tête).

### Bilan de l'accueil : tous les réseaux, pas seulement Solana (2026-12-08)

Noé a relevé que, sur `main`, le titre de l'accueil ne portait que sur Solana. Or la ligne recherche étudie toutes les chaînes ; seule `ecole` se limite à Solana. L'exemple du PRD du site, centré sur Solana, ne s'applique donc qu'à `ecole`.

- `[synthesis]` n'a plus de champ `chain`. La question devient « Où en sont les blockchains face au risque quantique ? ». Les trois phrases citent maintenant des mesures de plusieurs réseaux :
  - comptes post-quantiques en production (Algorand, NEAR, Liquid en démonstration) ;
  - aucun consensus protégé, avec des dates annoncées de fin 2027 à 2029 ;
  - les réseaux qui préparent le terrain.
- `pqcost-core` exige désormais au moins une échéance, tous réseaux confondus, au lieu d'une échéance sur la chaîne du bilan. Le test vérifie que les phrases citent au moins trois réseaux.
- Sous le bilan, la « prochaine étape annoncée » devient la liste des trois échéances les plus proches, tous réseaux confondus, chacune avec son statut.
- Nouvel ordre de l'accueil : bilan, suite, comparaison des réseaux, puis Solana. Solana devient « un réseau en détail ». La comparaison ne met plus Solana en tête : les réseaux sont triés par niveau atteint.
- Ces nouvelles phrases sont, elles aussi, en attente de la relecture de Noé (prévue vers le 18 décembre).
- Contrôles : 115 tests Rust, 64 vitest, `check-rendered` vert.

## 2026-12-11 — Nom du projet

Le projet prend le nom de Quantum Atlas. Le dépôt devient [quantum-atlas](https://github.com/noegng/quantum-atlas). Le titre du site reste « Vers des blockchains post-quantiques » en français et « The road to post-quantum blockchains » en anglais. Les noms techniques des crates Rust restent inchangés.
