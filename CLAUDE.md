# CLAUDE.md — Règles de travail du projet Quantum Atlas

> À lire avec `PRD.md`. Ce fichier fixe **comment** on travaille ; le PRD fixe **ce qu'on construit** et le périmètre.
> Garder ce fichier court (< 200 lignes). Tout détail de procédure va dans `docs/` ou dans un skill.

## 1. Le projet en 5 lignes

- Quantum Atlas est un outil de recherche : un **modèle de coûts** de la signature post-quantique (PQ) pour les blockchains à haut débit, un **banc de mesures Rust** sur de vrais schémas, et un **dashboard interactif** qui affiche les deux.
- Deux sujets : (1) perte de l'agrégation BLS dans les certificats de quorum (QC) des blockchains PoS ; (2) impact de la taille des signatures PQ sur Solana (MTU, bande passante, stockage).
- Un seul modèle, écrit en Rust, compilé en WASM pour le dashboard et utilisé tel quel par les tests.
- Auteur : Noé, solo, avec des agents IA. Il décide ; les agents proposent, implémentent et vérifient.
- Langue : documentation et interface en **français**, avec une version anglaise de l'interface (bascule FR/EN, tout texte affiché a son équivalent anglais) ; code, identifiants, messages de commit et noms de fichiers en **anglais**.

## 2. Principes non négociables

1. **Provenance obligatoire.** Aucun chiffre n'existe sans étiquette : `spec` (norme), `paper` (publication), `measured` (notre banc), `assumption` (hypothèse). Pas d'étiquette, pas de chiffre.
2. **Aucun chiffre en dur dans le code.** Tous les paramètres vivent dans `params/*.toml` avec : valeur, unité, provenance, source (URL ou référence), date de relevé, statut (`verified` ou `to_verify`).
3. **Une seule implémentation du modèle.** Le dashboard n'a aucune logique de calcul propre : il appelle `pqcost-core` (WASM). Jamais de duplication en TypeScript.
4. **Un chiffre `to_verify` doit rester visible** (badge dans l'UI) tant qu'il n'a pas été confirmé contre la source primaire.
5. **Reproductibilité.** Toute mesure est rejouable : commit, versions des dépendances, machine, paramètres de run enregistrés dans le JSON de sortie.
6. **Pas d'élargissement de périmètre.** On modélise et on mesure ; on n'implémente pas un client de blockchain ni un protocole de consensus complet.
7. **Honnêteté des résultats.** Si une mesure contredit un papier ou le modèle, on l'affiche et on l'explique ; on ne la « corrige » pas.

## 3. Structure du dépôt

```
quantum-atlas/
├─ CLAUDE.md / PRD.md
├─ params/            # schemes.toml, solana.toml, consensus.toml (avec provenance)
├─ crates/
│  ├─ pqcost-core/    # modèle de coûts, pur, compilable en WASM
│  ├─ pqbench/        # banc de mesures (Criterion) sur les vrais schémas
│  ├─ solana-replay/  # collecte et statistiques de blocs réels (palier 4)
│  └─ pqsim/          # simulateur de consensus (palier 6)
├─ web/               # dashboard (TypeScript strict)
├─ data/measured/     # sorties JSON de pqbench
├─ data/replay/       # distributions issues de solana-replay
└─ docs/              # journal.md (décisions), sources.md (bibliographie)
```

## 4. Conventions Rust

- Édition la plus récente stable, `cargo fmt` et `cargo clippy -- -D warnings` propres avant tout commit.
- `pqcost-core` : **pas d'I/O, pas de `std::time`, pas de threads, pas de `unsafe`**, aucune dépendance réseau. Il doit compiler en `wasm32-unknown-unknown`.
- Pas de `unwrap()`/`expect()` dans le code de bibliothèque (autorisés dans les tests). Erreurs typées (`thiserror`) dans les libs, `anyhow` seulement dans les binaires.
- Calculs de tailles en entiers (`u64`/`u128`). Les flottants servent aux ratios et à l'affichage, jamais aux octets.
- Dépendances **épinglées** (version exacte ou commit) ; chaque ajout de dépendance est justifié dans `docs/journal.md`. Les dépôts de recherche externes (condor-rs, leanMultisig, Lemur) sont figés sur un commit précis et isolés derrière `trait Scheme`.
- Tests : unitaires dans chaque module, propriétés (`proptest`) pour le modèle, et tests de valeurs connues (ex. Falcon-512 : sig 666 o, clé 897 o ; Ed25519 : 64 o / 32 o). Un test qui échoue bloque le palier.

## 5. Conventions bench (`pqbench`)

- Toujours en `--release`, avec Criterion ; jamais de mesure en debug.
- Séparer signature, vérification, génération de clé ; mesurer aussi la mémoire pic quand c'est possible.
- Chaque JSON de sortie contient : schéma, paramètre de sécurité, tailles, temps (médiane + intervalle), CPU, OS, version de Rust, commit du banc, commit de la dépendance mesurée, date.
- Un schéma = un module = `impl Scheme`. L'ajout d'un schéma ne doit pas toucher au modèle.
- Les mesures de temps constant (fuites de canal auxiliaire) sont **hors du chemin principal** : crate à part, exécutée seulement sur des bibliothèques publiques, sur notre machine, avec clés éphémères. On publie des mesures statistiques, pas de code d'attaque.

## 6. Conventions dashboard (`web/`)

- TypeScript `strict`, build statique (déployable sur GitHub Pages), aucune requête vers un serveur tiers à l'exécution.
- Chaque valeur affichée porte son badge de provenance (`spec` / `paper` / `measured` / `assumption`) et l'indicateur `to_verify` le cas échéant.
- Bascule « valeurs des papiers » / « valeurs mesurées sur ma machine » dès que `data/measured/` est chargé.
- Les URL des sources sont cliquables depuis l'UI.

## 7. Méthode de travail avec les agents

**Modèles.** Session principale : Opus (par défaut). Fable : réservé aux moments décisifs (conception d'un palier, intégration cryptographique délicate, vérification finale). Chaque sous-agent a un `model:` **explicite** dans `.claude/agents/` ; ne jamais compter sur `inherit`. Vérifier qu'aucune variable `CLAUDE_CODE_SUBAGENT_MODEL` oubliée ne force un modèle.

| Sous-agent | Modèle | Rôle |
|---|---|---|
| `explorer` | haiku | lecture seule, recherche dans le code et les docs, résumé court |
| `implementer` | sonnet | implémentation bornée d'une tâche décrite par un test |
| `bench-runner` | haiku ou sonnet | lance les bancs, valide le JSON, résume |
| `verifier` | fable | fin de palier : relit chiffres, sources, badges, tests, cohérence modèle/mesure |

**Quand paralléliser.** Seulement les tâches indépendantes : un banc par schéma (palier 5), la collecte Solana (palier 4). Les paliers 0 → 1 → 3 partagent beaucoup de contexte : on les fait en séquence.

**Gabarit de délégation** (chaque prompt à un sous-agent contient) : objectif ; fichiers autorisés en écriture ; ce qu'il ne doit pas toucher ; critère de fin vérifiable (test ou sortie attendue) ; format de réponse court.

**Rythme d'un palier :**
1. Mode plan : lecture du PRD, plan écrit, validation par Noé.
2. Écrire d'abord les tests ou critères d'acceptation.
3. Implémenter par petits incréments, tester à chaque étape.
4. Passage du `verifier` ; corrections.
5. Entrée dans `docs/journal.md` (décisions, écarts, chiffres changés), puis `/clear`.

**Économie de contexte.** `/clear` entre paliers ; sorties de tests volumineuses filtrées (hook ou sous-agent) ; consignes spécialisées dans des skills plutôt que dans ce fichier.

## 8. Git

- Deux lignes de rendu, décidées par Noé le 2026-12-07 :
  - `main` : version **recherche** (projet personnel, périmètre élargi : autres chaînes, normes, paliers suivants). C'est elle que publie GitHub Pages.
  - `ecole` : version du **rendu scolaire**, limitée au PRD v0.1 avec un état des lieux réduit à Solana. Jamais fusionnée dans `main`.
  - Travail commun aux deux (ex. palier 4) : brancher depuis la base commune, `git switch -c palier-N-nom $(git merge-base main ecole)`, puis fusionner cette branche dans `main` **et** dans `ecole`. Ne jamais brancher depuis `ecole` (sa coupe de périmètre partirait dans `main`) ni fusionner `main` dans `ecole`.
- Une branche par palier : `palier-N-nom-court`. Commits petits, messages en anglais à l'impératif (`add falcon-512 params with provenance`).
- Jamais de gros binaires ni de clés dans le dépôt. `data/` ne contient que des JSON légers.
- Pas de push sur la branche principale sans passage du `verifier` et `cargo test` vert.

## 9. Sécurité et éthique

- Aucune clé réelle, aucun secret : clés de test éphémères uniquement.
- Solana : RPC public en **lecture seule**, débit limité, pas de clé privée, pas d'envoi de transaction.
- Réseau autorisé : registre de crates et RPC public. Tout autre accès réseau est signalé à Noé avant usage.

## 10. À ne pas trancher seul (demander à Noé)

- Changer la provenance ou la valeur d'un paramètre déjà `verified`.
- Ajouter une dépendance lourde ou instable, ou changer de schéma de référence.
- Modifier le périmètre d'un palier ou passer à la suite sans validation.
- Toute mesure touchant aux canaux auxiliaires.
- Choix de licence, nom public du projet, publication.

## 11. Définition de « terminé » (tout palier)

- Critères d'acceptation du PRD remplis et tests verts.
- `cargo fmt`, `clippy` propres ; WASM compile ; dashboard build sans erreur.
- Aucun paramètre sans provenance ; les `to_verify` restants sont listés dans le journal.
- Passage du `verifier` consigné dans `docs/journal.md`.
