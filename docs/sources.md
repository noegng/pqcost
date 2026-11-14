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
| Presse secondaire (KuCoin, Cointelegraph, BlockEden, Crypto Briefing, Solana Compass) | — | SIMD du syscall Falcon, Quantumglow, Algorand, NEAR, Liquid, Sui, Ethereum | non : affirmations marquées « à vérifier » |
