# Sources

Toutes les références utilisées par `params/*.toml`. « Lu » = passage contenant le chiffre relu dans la source à la date indiquée.

## Normes

| Référence | URL | Utilisée pour | Lu |
|---|---|---|---|
| FIPS 204 (ML-DSA), table 2 | https://nvlpubs.nist.gov/nistpubs/fips/nist.fips.204.pdf | tailles ML-DSA-44/65/87 | 2026-11-13 |
| FIPS 205 (SLH-DSA), table 2 | https://nvlpubs.nist.gov/nistpubs/fips/nist.fips.205.pdf | tailles SLH-DSA-128s | 2026-11-13 |
| Falcon, site des concepteurs | https://falcon-sign.info/ | tailles Falcon-512/1024 (FIPS 206 non finalisé) | 2026-11-13 |
| draft-irtf-cfrg-bls-signature-05 | https://datatracker.ietf.org/doc/html/draft-irtf-cfrg-bls-signature-05 | tailles de signature BLS12-381 | non (section des tailles non relue) |

## Solana

| Référence | URL | Utilisée pour | Lu |
|---|---|---|---|
| Docs Solana, « Transactions » | https://solana.com/docs/core/transactions | limite 1232 o, MTU 1280 − 48, signature Ed25519 64 o | 2026-11-13 |
| « Larger Transaction Sizes » (SIMD-0296 / SIMD-0385) | https://solana.com/upgrades/larger-transaction-sizes | limite v1 4096 o, activation mainnet (epoch 1035, 2026-09-15) | 2026-11-13 |
| Docs Solana, « Transaction Structure » | https://solana.com/docs/core/transactions/transaction-structure | préfixe de signatures, message d'un transfert | non |
| Jump Crypto, « Quantum Migration Paths for Solana » (2026-04-27) | https://jumpcrypto.com/resources/quantum-migration-paths-for-solana | ratios de vérification 0,25× / 0,80×, clé Ed25519 32 o | 2026-11-13 |

## Agrégation

| Référence | URL | Utilisée pour | Lu |
|---|---|---|---|
| Squirrel (CCS 2022), ePrint 2022/694 | https://eprint.iacr.org/2022/694 | signature 52 KB, agrégat 771 KB (ρ = 4096) | 2026-11-13 (résumé) |
| Chipmunk (CCS 2023), ePrint 2023/1820 | https://eprint.iacr.org/2023/1820 | ~136 KB pour 8192 signatures, 112 bits annoncés | 2026-11-13 (résumé) |
| Lemur (CCS 2026), ePrint 2026/1161 | https://eprint.iacr.org/2026/1161 | 380 KB pour 2^20 signataires ; sécurité de Chipmunk réévaluée à ~30 bits | 2026-11-13 (résumé) |
| Aerie, ePrint 2026/2501 | https://eprint.iacr.org/2026/2501 | 42,1 o/signature, ~66 KiB à sel partagé, vérification 54 ms (32768 signatures) | 2026-11-13 (résumé) |
| leanVM | https://github.com/leanEthereum/leanVM | XMSS agrégé, 1550 signatures | non (valeurs variables selon le commit) |

## Références du PRD §16 pas encore exploitées

Anza (« Securing Solana Against a Powerful Quantum Adversary », Quantumglow) ; SoK ePrint 2026/2222 ; Lemur+ (2026/2054) ; Aardal et al. (Falcon + LaBRADOR) ; EIP-8292 ; Coratger & Setty (folding) ; Quantum Cadence ; Distributed Quorum Signatures (arXiv 2607.17700) ; SIMD-0461.

## État des lieux (`docs/etat-des-lieux.md`)

| Référence | URL | Utilisée pour | Lu |
|---|---|---|---|
| Solana Foundation, « quantum readiness » (2026-04-27) | https://solana.com/news/quantum-readiness | coffre Winternitz, implémentations Falcon d'Anza et Firedancer, feuille de route en trois phases | 2026-11-14 |
| Anza, « Securing Solana Against a Powerful Quantum Adversary » (2026-04-27) | https://www.anza.xyz/blog/securing-solana-against-a-powerful-quantum-adversary | quatre surfaces exposées, prototype de migration (~400 kB, ~55 ms), pistes d'agrégation, estimation 3–5 % | 2026-11-14 (début du billet ; la fin n'a pas été relue) |
| Presse secondaire (KuCoin, Cointelegraph, BlockEden, Crypto Briefing, Solana Compass) | — | SIMD du syscall Falcon, Liquid, BIP-361 (Quantumglow, Algorand, NEAR, Sui et Ethereum relus depuis dans leurs sources primaires, voir plus bas) | non : affirmations marquées « à vérifier » |

## État des protocoles (relevé du 2026-12-07)

Sources de `params/protocol_state.toml` et de `docs/etat-des-lieux.md` §0, lues dans le texte primaire. Aucune n'alimente un paramètre du modèle.

| Référence | URL | Utilisée pour | Lu |
|---|---|---|---|
| Anza, « Solana's Post-Quantum Path In the AI Era » (Sam Kim, 2026-12-03) | https://www.anza.xyz/blog/solanas-post-quantum-path-in-the-ai-era | échéances 31 mars 2027 / fin 2027, registre de clés PQ, cluster prototype | 2026-12-07 |
| Solana Foundation, « Solana is Going Post-Quantum » (2026-12-03) | https://solana.com/news/solana-is-going-post-quantum | même annonce | non (HTTP 429) |
| Anza, index du blog | https://www.anza.xyz/blog | date du billet Quantumglow (2026-07-30) | 2026-12-07 |
| Ethereum Foundation, « Protocol: Current and Emerging Priorities » (2026-09-07) | https://blog.ethereum.org/2026/09/07/protocol-priorities | échéance décembre 2029 | 2026-12-07 |
| Ethereum Foundation, « PQAI #0 » (2026-11-23) | https://blog.ethereum.org/2026/11/23/pqai-0 | clés de validateurs à base de hachage, 2028 proposé à Devcon | 2026-12-07 |
| Ethereum Foundation, « PQAI #1 » (2026-11-24) | https://blog.ethereum.org/2026/11/24/pqai-1 | Keccak-256, agrégation dans leanVM | 2026-12-07 |
| EIP-8450, « Post-Quantum Consensus Key Registry » (brouillon, 2026-10-15) | https://eips.ethereum.org/EIPS/eip-8450 | registre leanXMSS | 2026-12-07 |
| Sui, notes de version testnet-v1.85.1 et v1.85.3 | https://github.com/MystenLabs/sui/releases | ML-DSA-65 testnet (protocole 143), version mainnet (protocole 145) | 2026-12-07 |
| Sui, « Making Sui quantum-ready » (mis à jour le 2026-12-03) | https://www.sui.io/blog/making-sui-quantum-ready | objectif mainnet T1 2027 | 2026-12-07 |
| nearcore 2.13.0 | https://github.com/near/nearcore/releases/tag/2.13.0 | ML-DSA-65 stabilisé, vote du 20 juillet | 2026-12-07 |
| NEAR, « quantum-safe roadmap » (2026-08-24) | https://near.org/blog/near-quantum-safe-roadmap | première étape : ML-DSA | 2026-12-07 |
| Algorand, « How Algorand uses post-quantum signatures » (2026-11-02) | https://algorand.co/blog/how-algorand-uses-post-quantum-signatures | comptes Falcon (LogicSig, nov. 2025 ; natifs Falcon-1024, août 2026) | 2026-12-07 |
| CertiK, tracker post-quantique | https://www.certik.com/post-quantum | 12 projets sur 53 sur le mainnet (contexte, non repris) | 2026-12-07 |

## Menace quantique (relevé du 2026-12-09)

Contexte de `docs/etat-des-lieux.md` §0 ter. N'alimente aucun paramètre du modèle.

| Référence | URL | Utilisée pour | Lu |
|---|---|---|---|
| Khattar, Zalcman, Ekerå, Babbush, Gidney, « Quantum attacks on elliptic curve cryptography within the block times of most cryptocurrencies », arXiv 2612.13694v1 (2026-12-08, non relu par les pairs) | https://arxiv.org/abs/2612.13694 | ~21 s après la révélation de la clé (secp256k1), 13 ou 37 machines, tableau 1 des probabilités par chaîne, conclusion du §I.3.1 | 2026-12-09 (version HTML : résumé, §I.2, §I.3.1, tableau 1) |
