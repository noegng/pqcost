# PRD — Rendre la recherche de pqcost accessible dès la première visite

Proposition du 8 décembre 2026 pour le site public. Ce document complète le [PRD de recherche](../PRD.md). Il porte sur la lecture, la navigation et l’interprétation des résultats.

## 1. Décision produit

Dès l’accueil, un lecteur doit pouvoir répondre à trois questions. Que protège-t-on déjà sur un réseau réel ? Que teste-t-on aujourd’hui ? Quelle prochaine étape permettrait de constater un progrès ? Solana fournit le premier exemple documenté. La comparaison entre réseaux vient ensuite. Un spécialiste qui arrive par un lien vers un résultat doit pouvoir en vérifier la portée et la source sur place.

Le contenu décisif existe déjà. La première livraison consiste à remonter la synthèse datée, rendre les sections accessibles sur téléphone et donner deux entrées distinctes aux jalons des réseaux et aux travaux de pqcost. Le bordeaux, le fond crème, les titres éditoriaux et l’illustration de l’Acropole peuvent rester les repères visuels du projet.

## 2. Audit du parcours actuel

Relevé dans un navigateur sur le [site publié](https://noegng.github.io/quantum-atlas/), en français, à 1 440 × 900 puis 390 × 844 pixels CSS. Parcours effectué de l’accueil vers l’explorateur puis la validation. Vérification complémentaire dans le dépôt au commit `5d8144e`. Les distances ci-dessous décrivent ce rendu. Les difficultés de compréhension sont des hypothèses à tester auprès de lecteurs. L’audit porte sur la présentation des travaux et ne constitue pas une relecture des publications scientifiques.

| Priorité et surface | Observation | Conséquence probable et décision proposée |
|---|---|---|
| P0 · Première visite | Le titre introduit « surface par surface ». Le texte explique bien la fonction d’une signature, puis propose « Voir la chronologie » et « Solana, surface par surface ». Les actualités précèdent la réponse. La section Solana commence à 1 710 px sur ordinateur et 2 868 px sur téléphone. | Il faut choisir un itinéraire avant de connaître le résultat. Donner d’abord une conclusion datée, un exemple et le prochain jalon. Garder la pédagogie sur les signatures en aide de proximité. |
| P0 · Orientation | L’accueil comporte huit sections et sept tableaux sur ordinateur. À 390 px, il mesure 28 005 px de haut. Les libellés du sommaire apparaissent au survol ou au focus sur ordinateur. À 760 px et moins, le sommaire est masqué. Son gestionnaire de clic fait défiler sans inscrire la section dans l’URL. | Un lecteur mobile qui cherche les autres réseaux ou la méthode doit parcourir une longue page. Afficher un sommaire nommé et produire une adresse partageable pour chaque section. |
| P0 · Suite des étapes | La chronologie sépare déjà faits et échéances annoncées. Le lien du héros y conduit directement. La suite du travail de pqcost se reconstitue dans le PRD, les plans de palier et le journal. | Une date annoncée par un réseau et une expérience prévue par l’auteur peuvent être confondues. Indiquer pour chaque étape qui agit, ce qui doit être observé et où vérifier son état. |
| P1 · Comparaison | « Ailleurs » commence à 12 362 px sur ordinateur, après le rejeu, la chronologie et les chiffres. La page passe de tableaux à des cartes empilées sur petit écran. | Une personne venue pour un autre réseau peut manquer la comparaison. Lier cette section dès la synthèse et présenter une même question par réseau, avec le niveau de déploiement. |
| P1 · Exploration | La page offre déjà cinq scénarios de référence et un verdict formulé en question. Le formulaire contient 17 champs ou options de saisie dans le DOM. Sur téléphone, le premier verdict commence à 1 888 px. | Le lecteur règle le matériel ou le consensus avant de savoir si sa transaction tient. Placer un exemple résolu, son réglage principal et son verdict ensemble. Regrouper les autres paramètres par question. |
| P1 · Vérification | Sur téléphone, la validation affiche six tableaux. Les explications sur les écarts suivent les premiers tableaux. Le lien vers les valeurs mesurées est utile. Dans le pied de page commun, les chemins vers les sources et le journal sont du texte. | Comprendre un écart demande de relier plusieurs blocs. Introduire chaque comparaison par son enseignement et sa limite. Transformer les deux chemins en liens nommés. |
| P1 · Accessibilité et continuité | Le lien principal de l’en-tête change de destination selon la page. Le changement de route replace le défilement en haut sans placer explicitement le focus sur le titre. L’accueil dépend du chargement du modèle WASM. | Stabiliser les destinations et le focus. En cas d’échec de chargement, proposer un accès réel à l’état des lieux documentaire. Vérifier les annonces au lecteur d’écran lors d’un recalcul. |

**Éléments à conserver.** La date de relevé, les badges ouvrant la provenance, les filtres par chaîne, le lien d’un événement à sa mesure, les tables de données des graphiques et la bascule FR/EN rendent le projet vérifiable. Ils servent de contraintes de recette pendant la simplification. [Accueil](../web/src/pages/home.ts) · [Navigation](../web/src/main.ts) · [Sommaire](../web/src/toc.ts) · [Styles](../web/src/style.css) · [Explorateur](../web/src/pages/explorer.ts) · [Validation](../web/src/pages/validation.ts)

## 3. Parcours cible

| Lecteur et point d’entrée | Parcours proposé | Réponse obtenue |
|---|---|---|
| Curieux, accueil sur téléphone | Lire le bilan daté → ouvrir le prochain jalon Solana → consulter sa source | Expliquer avec ses mots la différence entre une préparation du réseau, un prototype et une protection active. |
| Lecteur qui revient suivre un projet | Sommaire → comparer les réseaux → ouvrir une chaîne dans la chronologie | Identifier le dernier changement documenté et l’organisme à l’origine du prochain objectif. |
| Étudiant qui découvre le modèle | Depuis le résultat Solana → exemple de transaction → changer le transport de la clé | Expliquer pourquoi le nombre d’octets varie et dans quel format la transaction tient. |
| Chercheur arrivé sur un chiffre | Résultat → provenance → mesure et conditions → données du banc ou référence externe | Retrouver la machine ou la publication, la date, la méthode et la limite de comparaison. |

### Exemple de premier écran

**Où en sont les signatures post-quantiques sur Solana ?**  
*Relevé du 7 décembre 2026*

« Solana a agrandi ses transactions pour accueillir des signatures plus volumineuses. Sur son réseau principal, les signatures du protocole restent vulnérables à un futur ordinateur quantique suffisamment puissant. Un réseau d’essai a déjà testé des signatures post-quantiques. »

**Prochaine étape annoncée** — Anza vise le 31 mars 2027 pour la phase de protection des actifs. Associer cette phrase au lien vers l’annonce et préciser, lors du relevé suivant, si l’activation a été constatée.

Action principale proposée : **Voir ce qui fonctionne déjà**. Lien adjacent : **Comparer les réseaux**. Ce texte illustre le relevé existant. À la publication, rattacher chaque phrase à la fiche correspondante et faire relire sa traduction. [État des lieux, §§ 0–2](etat-des-lieux.md) · [Données structurées](../params/protocol_state.toml)

## 4. Exigences et critères d’acceptation

| Lot | Exigence | Recette observable |
|---|---|---|
| A1 · P0 | Réordonner l’accueil en bilan daté, prochaines étapes, détail Solana et comparaison. Donner accès aux actualités, au rejeu, aux chiffres et à la méthode depuis le sommaire. | À 390 × 844, la date et la conclusion principale sont visibles dès l’arrivée. À 320 px et à 200 % de zoom, le texte se redistribue sans recouvrement. Le visuel garde sa place après la conclusion si la hauteur manque. |
| A2 · P0 | Garder trois destinations stables dans l’en-tête : État des lieux, Simuler un scénario, Vérifier les mesures. Ajouter un sommaire textuel repliable utilisable au toucher et au clavier. | Depuis chaque route, atteindre les deux autres en une activation. Ouvrir « Comparer les réseaux », copier l’URL, recharger et retrouver la section. Tester Retour du navigateur, focus visible, anciennes ancres et contenu optionnel absent. |
| A3 · P0 | Créer « Ce qui vient ensuite » avec deux groupes : engagements des réseaux et prochaines expériences de pqcost. Chaque ligne donne acteur, étape, statut, critère de réalisation et source. | Une cible échue sans confirmation affiche « échéance passée, activation à vérifier ». Pour pqcost, relier la question au plan ou au journal, avec le statut relu par l’auteur. Une expérience sans calendrier affiche « date ouverte ». |
| B1 · P1 | À la première occurrence, expliquer réseau principal, réseau d’essai, signature et consensus. Pour chaque chaîne, commencer par l’usage concerné et le niveau atteint. Exposer source, date et détails à la demande. | Un lecteur peut distinguer un coffre optionnel sur Solana d’une protection de tous les comptes. Une chaîne sans preuve d’activation garde cette réserve visible en affichage compact. Chaque badge « à vérifier » reste apparent. |
| B2 · P1 | Ouvrir l’explorateur sur une question concrète. Afficher scénario, résultat en octets, limites pertinentes et effet du réglage au-dessus des contrôles avancés. | Sur téléphone, choisir le scénario Falcon à clé portée puis enregistrée et lire le verdict dans le même écran que le réglage. Les cinq scénarios, les paramètres personnalisés, la bascule publié/mesuré et les résultats de référence restent reproductibles. |
| B3 · P1 | Donner une phrase d’interprétation à chaque famille de mesures. Rapprocher unité, machine, périmètre et accès aux données. Distinguer visuellement mesure locale, valeur publiée et calcul. | Depuis une valeur de vérification ou d’agrégation, retrouver la provenance puis la source. Une donnée absente, un jeu de paramètres différent et une valeur à vérifier ont des libellés distincts. Le rejeu explique que les transactions sont observées et le remplacement de signature simulé. |
| B4 · P1 | Assurer la continuité sur les trois pages en FR et EN. Prévoir accès direct au contenu, focus sur le titre après navigation, annonces concises, liens de repli vers les documents. | Parcours au clavier et avec VoiceOver. Changer de langue sur une section, conserver le contexte et lire des libellés traduits. Vérifier les associations en-tête/valeur dans les cartes mobiles, la réduction des animations et le contraste des petits libellés. Simuler un échec WASM et ouvrir le bilan documentaire. |

## 5. Données et maintenance éditoriale

L’accueil reprend les faits datés de `params/protocol_state.toml`. Pour les échéances, conserver la précision du relevé (jour, mois ou année). Une échéance dépassée déclenche une revue de source. L’auteur confirme le déploiement avant de modifier le statut. Pour les travaux de pqcost, le journal et les plans sont les références. Exemple : le journal documente déjà les mesures d’agrégation du palier 5 et leurs réserves. Afficher « Mesures disponibles » avec accès aux conditions du banc. Pour le prochain travail, publier la question retenue après arbitrage de l’auteur. [Journal](journal.md) · [Plan de mesure de l’agrégation](plan-palier-5.md)

Les résultats numériques restent calculés par le cœur Rust et affichés avec unité, provenance et statut. Les résumés FR et EN partagent les mêmes identifiants de mesure. Le lot initial réutilise les routes et ancres existantes. L’ajout de réseaux, les nouveaux benchmarks et la révision des hypothèses scientifiques relèvent du programme de recherche.

## 6. Livraison et mesure du succès

1. **Lot A — Orientation.** L’auteur valide le bilan daté et les deux listes de prochaines étapes. Livrer A1–A3 ensemble. Vérifier les liens entrants avant de déplacer les sections. Tester l’accueil actuel puis la variante avec les mêmes consignes.
2. **Lot B — Lecture approfondie.** Livrer B1–B4 à partir des composants de scénario et de provenance existants. Vérifier les deux langues, les trois routes et les cinq scénarios avec les contrôles de rendu du dépôt. Ajouter des vérifications ciblées pour les ancres, le focus et le premier verdict mobile. [Contrôles existants](../web/scripts/check-rendered.mjs)
3. **Décision de publication.** L’auteur valide l’exactitude des résumés et des statuts. Comparer les échecs par tâche et corriger d’abord toute confusion entre une annonce et un déploiement. Archiver les observations avec la largeur d’écran et la version testée.

**Protocole proposé.** Première série sur l’existant, deuxième sur la variante avec des lecteurs de profils comparables pour limiter l’apprentissage. Par série, recruter cinq personnes découvrant la recherche et trois lecteurs techniques. Commencer depuis l’accueil sur téléphone pour les deux premières tâches et alterner téléphone et ordinateur pour les suivantes. Donner l’objectif sans nommer le bouton. Chronométrer jusqu’à une réponse juste, noter le premier clic et les demandes d’aide.

| Tâche | Cible de recette proposée |
|---|---|
| Expliquer l’état de Solana et nommer une étape annoncée | 4 novices sur 5 en 60 secondes sans aide. La réponse distingue test, production et annonce. |
| Trouver un autre réseau et sa source | 4 novices sur 5 en 90 secondes. Le lecteur indique le niveau attesté. |
| Changer le transport de clé et expliquer le verdict | 4 novices sur 5 en deux minutes, avec l’unité et la limite comprises. |
| Vérifier une mesure et citer une limite de comparaison | 3 lecteurs techniques sur 3 en deux minutes, avec accès à la référence ou au fichier de mesure. |

Ces seuils sont des critères de décision pour un petit test qualitatif. La référence de départ reste à mesurer. La recette inclut en complément un passage au clavier, un passage avec lecteur d’écran et une vérification des liens après bascule FR/EN. Le principal risque éditorial est qu’un résumé transforme une étape préparatoire en garantie de sécurité. Relire chaque résumé avec sa source ouverte avant publication.
