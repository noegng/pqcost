# État des lieux — sécurité post-quantique des blockchains à haut débit

> Relevé du 2026-11-14 ; relu en fin de palier 1 le 2026-11-15 (FR-73), sans nouvelle source consultée. Ce document recense ce qui est **déjà en place**, ce qui est **implémenté mais non activé**, ce qui est **proposé** et ce qui reste **à l'état de recherche**. Il complète le modèle de coûts : `pqcost` chiffre les options, ce document dit où en est leur déploiement.
>
> **Version structurée** : `params/protocol_state.toml`, lue et validée par `pqcost-core`, alimente la page d'accueil du dashboard. Toute modification de ce document doit y être reportée (et inversement), avec le même statut.
>
> Règle de provenance, comme pour `params/` : chaque affirmation renvoie à une source et porte un statut. **lu** = passage relu dans la source primaire à la date du relevé ; **à vérifier** = connu par une source secondaire ou de mémoire, à confirmer avant toute citation.

## 1. Vue d'ensemble

| Niveau | Solana | Ailleurs |
|---|---|---|
| **En production** | Transactions de 4096 o (format v1) ; coffre Winternitz (optionnel, applicatif) | Normes FIPS 204 et 205 finales ; déploiements annoncés sur Algorand, NEAR, Liquid (à vérifier) |
| **Implémenté, non activé** | Vérification Falcon dans les clients Anza et Firedancer ; prototype de migration des comptes | — |
| **Proposé** | Syscall de vérification Falcon (SIMD) ; Quantumglow (consensus) | FIPS 206 (FN-DSA) encore en brouillon ; BIP-361 (Bitcoin) |
| **Recherche** | Agrégation post-quantique des votes ; authentification des shreds | leanXMSS + SNARK (Ethereum) ; Falcon + LaBRADOR ; Aerie ; Lemur |

Constat principal : sur Solana, **aucune signature post-quantique ne protège aujourd'hui le protocole lui-même** (comptes, propagation, consensus). Ce qui est en place prépare la migration (place dans les transactions, implémentations de référence, outil optionnel de garde), sans l'avoir commencée.

## 2. Solana

### 2.1 Les quatre surfaces exposées

Anza identifie quatre usages de la cryptographie à courbes elliptiques dans le protocole (lu, [Anza, 2026-04-27](https://www.anza.xyz/blog/securing-solana-against-a-powerful-quantum-adversary)) :

| Surface | Primitive actuelle | Risque | Mesure en place | Lien avec `pqcost` |
|---|---|---|---|---|
| Comptes | Ed25519 | vol de fonds par signature forgée | coffre Winternitz (optionnel) ; prototype de migration | sujet B : taille de transaction |
| Propagation des blocs (Turbine / Rotor) | signatures des shreds | inondation de shreds invalides, perte de disponibilité | aucune | sujet B : un shred par paquet |
| Consensus (Alpenglow) | BLS12-381 | votes forgés, double dépense | aucune | sujet A : taille de QC |
| Programmes utilisateurs | syscalls de vérification | multisigs et logiques d'autorisation vulnérables | aucune (syscall Falcon proposé) | — |

### 2.2 Déjà en place

| Mesure | Nature | Depuis | Source | Statut |
|---|---|---|---|---|
| **Transactions v1 de 4096 o** (SIMD-0296 / SIMD-0385) | protocole, mainnet | epoch 1035, 2026-09-15 | [solana.com](https://solana.com/upgrades/larger-transaction-sizes) | lu |
| **Coffre Winternitz** (Blueshift) : signatures à usage unique à base de hachage, garde à froid optionnelle, sans changement de protocole | applicatif, mainnet | « plus de deux ans » en avril 2026 | [Solana Foundation, 2026-04-27](https://solana.com/news/quantum-readiness) | lu |

L'augmentation de la taille des transactions est présentée par Anza comme une partie du travail préparatoire post-quantique (« increasing transaction sizes to accommodate larger post-quantum signatures », lu). C'est la seule mesure de niveau protocole déjà active. Elle ne rend rien résistant par elle-même : elle fait de la place. Le modèle le chiffre : une transaction Falcon-512 à clé portée fait 1714 o, hors de l'ancienne limite de 1232 o mais dans les 4096 o (scénario de référence 02).

### 2.3 Implémenté, non activé

| Mesure | État | Source | Statut |
|---|---|---|---|
| **Vérification Falcon** par Anza et par Firedancer, arrivées indépendamment au même choix | « initial implementation » publiée sur les deux dépôts GitHub ; implémentation Firedancer en attente d'audit | [Solana Foundation](https://solana.com/news/quantum-readiness) (lu) ; attente d'audit rapportée d'après le billet Jump Crypto | lu / à vérifier pour l'audit |
| **Prototype de migration des comptes** : preuve à divulgation nulle post-quantique de connaissance de la graine Ed25519, liant le compte à une nouvelle clé PQ sans changer d'adresse | preuve d'environ 400 kB produite en environ 55 ms (`anza-xyz/cryptography`, PR 10) ; d'après Baldimtsi, Chalkias et Roy (2025) | [Anza](https://www.anza.xyz/blog/securing-solana-against-a-powerful-quantum-adversary) | lu |

Le prototype de migration a une propriété notable : il reste utilisable **après** l'arrivée d'un ordinateur quantique, pour qui possède encore sa phrase de récupération, à condition que la signature Ed25519 ait été désactivée (lu).

### 2.4 Proposé ou annoncé

| Mesure | État | Source | Statut |
|---|---|---|---|
| **Syscall de vérification Falcon** dans le runtime | proposition SIMD ; numéro incertain : le PRD cite SIMD-0461, la presse SIMD-0416 | presse secondaire | **à vérifier** dans le dépôt des SIMD |
| **Feuille de route en trois phases** : (1) poursuivre la recherche sur Falcon et ses alternatives ; (2) si la menace devient crédible, schéma PQ pour les nouveaux portefeuilles ; (3) migration des portefeuilles existants | aucune date ; « no change is required today or likely anytime soon » | [Solana Foundation](https://solana.com/news/quantum-readiness) | lu |
| **Quantumglow** : variante post-quantique d'Alpenglow | proposition de recherche Anza (juillet 2026) | presse secondaire | à vérifier |

### 2.5 Ce qui reste ouvert

- **Consensus.** Alpenglow repose sur l'agrégation BLS. Anza cite deux pistes, sans en retenir une : leanXMSS agrégé par SNARK à base de hachage, et Falcon agrégé par LaBRADOR, dont l'analyse de sécurité post-quantique « n'est pas entièrement résolue » (lu). Anza note que la contrainte de Solana diffère de celle d'Ethereum : moins de validateurs, mais des signatures bien plus fréquentes, donc la latence de preuve et de vérification compte plus que la bande passante (lu). C'est l'objet des paliers 5 et 6.
- **Propagation.** Aucune mesure relevée pour l'authentification des shreds.
- **Migration des utilisateurs.** Tout compte non migré avant le jour J reste vulnérable ; le choix entre déprécier ces comptes et laisser la surface ouverte n'est pas tranché (lu).
- **Calendrier de la menace** (hors périmètre de `pqcost`, cité pour contexte) : Anza estime à 3–5 % la probabilité d'un ordinateur capable de casser ECDLP-256 d'ici cinq ans (lu).

## 3. Normes

| Norme | Schéma | État | Source | Statut |
|---|---|---|---|---|
| FIPS 204 | ML-DSA | finale | [NIST](https://nvlpubs.nist.gov/nistpubs/fips/nist.fips.204.pdf) | lu |
| FIPS 205 | SLH-DSA | finale | [NIST](https://nvlpubs.nist.gov/nistpubs/fips/nist.fips.205.pdf) | lu |
| FIPS 206 | FN-DSA (Falcon) | brouillon en avril 2026 ; publication non confirmée à la date du relevé | [Anza](https://www.anza.xyz/blog/securing-solana-against-a-powerful-quantum-adversary) | lu pour avril 2026, **à vérifier** pour l'état actuel |

Conséquence pour Solana : le schéma retenu par les deux clients n'est pas encore une norme finale, et ses tailles (897 / 666 o) peuvent encore changer.

## 4. Autres chaînes

Relevé par sources secondaires uniquement : **tout ce tableau est à vérifier** contre les annonces des projets avant d'être cité.

| Chaîne | Mesure rapportée | Niveau |
|---|---|---|
| Algorand | transaction signée Falcon sur mainnet (novembre 2025) ; preuves d'état signées Falcon | production (à vérifier) |
| NEAR | prise en charge de clés post-quantiques (réseaux euclidiens) sur mainnet, 2026-07-20 | production (à vérifier) |
| Liquid (sidechain Bitcoin, Blockstream) | premières transactions à signature PQ à base de hachage (SHRINCS, 324 o), mars 2026 | production (à vérifier) |
| Sui | signatures post-quantiques sur testnet | testnet (à vérifier) |
| Ethereum | leanXMSS + agrégation par SNARK pour le consensus (citation lue chez Anza ; source primaire d'Ethereum **à vérifier**) ; EIP-8141 visé pour une prochaine fourche (à vérifier) | recherche / proposé |
| Bitcoin | débat sur le sort des comptes non migrés (BIP-361 ; citation lue chez Anza, BIP **à vérifier**) | proposé |

Hedera écrivait en avril 2026 qu'aucun grand réseau n'avait achevé une migration complète vers des signatures post-quantiques (à vérifier).

## 5. Ce que cela change pour `pqcost`

1. **L'hypothèse « 4096 o planifié » du PRD est dépassée** : la limite est active. La question RQ2 (part des transactions dépassant 1232 ou 4096 o) porte désormais sur un réseau où les deux formats coexistent.
2. **Falcon-512 est le scénario de référence réaliste** pour les comptes ; ML-DSA sert de point de comparaison.
3. **Le mode « clé enregistrée »** du modèle correspond à la stratégie de migration d'Anza (lier une clé PQ à un compte existant) : la clé publique n'a alors plus à voyager à chaque transaction.
4. **Le coût de migration** est un coût en soi, absent du modèle : une preuve d'environ 400 kB par compte ne tient pas dans une transaction de 4096 o.
5. **Les shreds** sont une surface que le modèle ne couvre pas encore.

## 6. À vérifier en priorité

- Numéro et état du SIMD du syscall Falcon (0416 ou 0461).
- État de publication de FIPS 206.
- Date d'activation d'Alpenglow sur mainnet (rapportée au 2026-10-21) et contenu de Quantumglow.
- Chaque ligne du tableau « Autres chaînes ».
