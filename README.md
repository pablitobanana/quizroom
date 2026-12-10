# Quizroom

Application web de quiz et d'interactions en direct, en français : un **animateur** crée des questionnaires et pilote des sessions, des **participants** rejoignent depuis leur téléphone avec un code, un lien ou un QR code, et un **écran de projection** affiche le code, les questions, le minuteur, les résultats et le classement.

- 9 types de questions : QCM choix unique / multiples, vrai ou faux, texte court, sondage (simple ou multiple), échelle, nuage de mots (modéré), réponse ouverte (modérée), remise en ordre.
- Deux modes : **quiz compétitif** (points, classement, podium) et **interaction** (sans points ni classement).
- Temps réel par Socket.IO ; le serveur est la seule source de vérité (temps, acceptation, correction, points, classement).
- Génération de questionnaires par IA (facultative) avec repli « copier le prompt / importer le JSON ».

---

## Démarrage rapide (depuis un clone propre)

### Prérequis

- Node.js **20.19+** (testé avec Node 22) et npm 10
- PostgreSQL **14+** (testé avec 16) — le plus simple : Docker et Docker Compose
- Facultatif : un navigateur Chromium pour les tests de bout en bout (`npx playwright install chromium`)

### Installation

```bash
cp .env.example .env
```

Éditez `.env` et remplacez au minimum `BETTER_AUTH_SECRET` (32 caractères ou plus, par exemple la sortie de `openssl rand -base64 32`).

```bash
docker compose up -d db mail
```

```bash
npm install
```

```bash
npm run db:setup
```

`db:setup` crée la base si elle n'existe pas, applique les migrations Prisma et charge les données de démonstration (commande ré-exécutable : elle recrée les deux questionnaires de démonstration).

### Lancement en développement

```bash
npm run dev
```

Ouvrez <http://localhost:3000>.

### Accès de démonstration

| | |
|---|---|
| E-mail | `demo@quizroom.local` |
| Mot de passe | `quizroom-demo` |

La page de connexion propose un bouton « Remplir » (affiché hors production, ou en production si `DEMO_MODE=1`). Le compte contient :

- **Culture générale — le grand mix** (quiz compétitif, 8 questions : QCM, vrai/faux, choix multiples, texte court, remise en ordre) ;
- **Atelier formation — bilan et attentes** (interaction : échelles, nuage de mots, sondages simple et multiple, réponse ouverte).

### Parcours conseillé pour essayer

1. Connectez-vous, cliquez sur **Lancer** sur « Culture générale », puis **Ouvrir la salle**.
2. Cliquez sur **Ouvrir la projection** (nouvel onglet, ou un autre écran — aucun compte requis).
3. Dans une fenêtre de navigation privée ou sur un téléphone, ouvrez `/rejoindre`, saisissez le code et un pseudo. Répétez avec une autre fenêtre privée (chaque contexte de navigation est un participant).
4. Sur l'écran animateur : **Démarrer la session**, laissez répondre, **Afficher les résultats**, **Afficher le classement**, **Question suivante**… puis **Terminer la session**.
5. Consultez le rapport (tableau de bord → Historique → Résultats) et l'export CSV.

### Production locale

```bash
npm run build
```

```bash
npm start
```

`npm run build` génère le client Prisma, construit Next.js puis empaquette le serveur personnalisé (`server.ts` → `dist/server.js`). `npm start` lance **un seul processus Node** qui sert à la fois Next.js et Socket.IO (port `PORT`, 3000 par défaut). Les migrations s'appliquent avec `npm run db:migrate`.

### Tout en conteneurs

```bash
docker compose --profile app up -d --build
```

L'application est servie sur <http://localhost:3000> ; le conteneur applique les migrations et charge les données de démonstration au démarrage. Mailpit (e-mails de réinitialisation) : <http://localhost:8025>.

---

## Mise en ligne pour une réunion (Render, gratuit)

Le dépôt contient un fichier `render.yaml` qui crée tout automatiquement : la base PostgreSQL, le service web, le secret d'authentification et les migrations.

1. Créez un compte sur <https://render.com> (connexion avec GitHub possible).
2. **New +** → **Blueprint** → choisissez ce dépôt → **Apply**. Le premier déploiement prend environ 5 minutes.
3. Ouvrez l'adresse affichée (du type `https://quizroom-xxxx.onrender.com`), cliquez sur **Espace animateur** → **Créer un compte**. Votre compte contient déjà les deux questionnaires d'exemple.
4. Pendant la réunion : **Lancer** → **Ouvrir la salle** → **Ouvrir la projection** sur l'écran partagé. Vos collègues scannent le QR code ou ouvrent `https://…onrender.com/rejoindre` et saisissent le code : **aucun compte n'est nécessaire pour participer**.

À savoir sur l'offre gratuite de Render :

- le service se met en veille après 15 minutes sans visite ; le premier accès prend alors 30 à 60 secondes. **Ouvrez le site quelques minutes avant la réunion** ;
- la base gratuite expire au bout de 30 jours (Render prévient par e-mail) ; exportez vos questionnaires en JSON si vous voulez les garder, ou passez à une offre payante ;
- l'adresse publique est détectée automatiquement (`RENDER_EXTERNAL_URL`) ; avec un nom de domaine personnalisé, définissez `APP_URL` ;
- sans `SMTP_URL`, la réinitialisation de mot de passe par e-mail n'est pas disponible en ligne ;
- pour la génération par IA, ajoutez `ANTHROPIC_API_KEY` dans **Environment** du service.

GitHub Pages ne convient pas : il n'héberge que des pages statiques, sans serveur ni temps réel.

---

## Accès multi-appareils sur le réseau local

Pour que des téléphones du même Wi-Fi rejoignent la salle :

1. Trouvez l'adresse IP locale de la machine (ex. `192.168.1.20`).
2. Dans `.env` : `APP_URL="http://192.168.1.20:3000"` (c'est cette URL qui apparaît sur la projection et dans le QR code). Si vous utilisez aussi `http://localhost:3000` dans votre navigateur, ajoutez-la : `TRUSTED_ORIGINS="http://localhost:3000"`.
3. Redémarrez `npm run dev` (le serveur écoute sur `0.0.0.0` par défaut) et autorisez le port 3000 dans le pare-feu.

Les connexions temps réel et les requêtes d'authentification provenant d'une origine non listée (`APP_URL` + `TRUSTED_ORIGINS`) sont refusées.

---

## Variables d'environnement

| Variable | Obligatoire | Rôle |
|---|---|---|
| `DATABASE_URL` | oui | Connexion PostgreSQL. |
| `BETTER_AUTH_SECRET` | oui | Secret de signature des sessions (32 caractères min. ; le serveur refuse de démarrer en production sinon). |
| `APP_URL` | oui (sauf sur Render) | URL publique : liens d'invitation, QR code, e-mails, cookies `Secure` si `https`. |
| `TRUSTED_ORIGINS` | non | Origines supplémentaires autorisées (séparées par des virgules). |
| `PORT`, `HOST` | non | Écoute du serveur (3000, `0.0.0.0`). |
| `TRUST_PROXY` | non | `1` derrière un reverse proxy de confiance (Render, etc.) : l'adresse client est lue dans `X-Forwarded-For` pour les limites de débit. |
| `SMTP_URL`, `MAIL_FROM` | non (oui en production) | Envoi des e-mails de réinitialisation. Sans `SMTP_URL` en développement, le lien est affiché dans la console du serveur (adresse masquée). |
| `DEMO_MODE` | non | `1` : affiche l'encart de démonstration sur la page de connexion en production. |
| `ANTHROPIC_API_KEY` | non | Active la génération par IA côté serveur. |
| `AI_MODEL` | non | Modèle utilisé (défaut `claude-opus-5-5`). |
| `AI_TIMEOUT_MS` | non | Délai maximal d'un appel IA (défaut 90 000 ms). |
| `NEXT_PUBLIC_TZ` | non | Fuseau d'affichage des dates (défaut `Europe/Paris`, appliqué au build). |
| `QUIZROOM_DISABLE_RATE_LIMIT` | non | `1` : désactive les limites de débit (tests uniquement). |

Aucun secret n'est exposé au navigateur : seules les variables `NEXT_PUBLIC_*` le sont.

---

## Génération par IA

- Configuration : `ANTHROPIC_API_KEY` dans `.env` (clé créée dans la console Anthropic), éventuellement `AI_MODEL` et `AI_TIMEOUT_MS`. L'appel est fait **uniquement côté serveur** avec le SDK officiel `@anthropic-ai/sdk`, en sortie structurée (schéma JSON), avec repli automatique du fournisseur en cas de refus du modèle principal.
- La réponse est **revalidée côté serveur** (schéma Zod de l'éditeur + contrôles de cohérence : bonne réponse présente, explication courte pour les questions corrigées, pas de doublon de question ou de réponse acceptée, nombre de choix, types demandés). Les questions incohérentes sont écartées et listées.
- Le résultat est un **brouillon éditable** : chaque question peut être modifiée, retirée ou régénérée individuellement avant l'enregistrement ; rien n'est enregistré sans action de l'animateur.
- Limites : 10 générations et 30 régénérations par animateur et par tranche de 10 minutes ; 1 à 30 questions ; notes collées limitées à 20 000 caractères. Les notes ne sont pas journalisées.
- **Sans clé**, l'application fonctionne entièrement : la page « Générer avec l'IA » propose de **copier un prompt autonome** (pour Claude, ChatGPT…) qui produit un JSON au format d'import, puis de **coller ce JSON** pour l'importer (validé côté serveur). Les données de démonstration ne sont jamais présentées comme générées par l'IA.

---

## Import / export JSON

Format versionné `{"format": "quizroom.quiz", "version": 1, "quiz": {...}}`. L'éditeur propose « Exporter JSON » et « Exemple JSON » (fichier téléchargeable couvrant les 9 types). À l'import (tableau de bord ou éditeur) : les erreurs de structure bloquent avec un message précis (question et champ) ; les règles de lancement non respectées (ex. bonne réponse manquante) sont signalées comme avertissements et le questionnaire est importé en brouillon. Taille maximale : 512 Ko. Les images sont des **URL https** affichées par le navigateur ; le serveur ne les télécharge jamais.

---

## Tests et vérifications

```bash
npm run lint
```

```bash
npm run typecheck
```

```bash
npm test
```

Tests unitaires et d'intégration (Vitest). Les tests d'intégration utilisent une base dédiée `quizroom_test` (créée et migrée automatiquement ; surcharge possible avec `TEST_DATABASE_URL`) sur le serveur PostgreSQL de `DATABASE_URL`.

```bash
npm run build && npm run test:e2e
```

Tests de bout en bout (Playwright) sur le serveur de **production** construit, avec une base dédiée `quizroom_e2e` (créée, migrée et peuplée au démarrage ; surcharge avec `E2E_DATABASE_URL`, port `E2E_PORT`, 3100 par défaut). Installez Chromium une fois avec `npx playwright install chromium` si nécessaire.

Couverture :

| Domaine | Où |
|---|---|
| Correction et points (tous types, bonus de rapidité, multiplicateurs, texte normalisé avec/sans accents, ordre exact), égalités et rangs, manche sans réponse | `tests/unit/scoring.test.ts` |
| Import JSON valide/invalide, validation de la sortie IA, échappement CSV (injection de formules) | `tests/unit/io-ai-csv.test.ts` |
| Capacité : 25 inscriptions **concurrentes** → 20 acceptées, 5 refusées ; pseudo pris, code invalide, salle verrouillée/fermée, arrivées tardives, exclusion | `tests/integration/engine.test.ts` |
| Double soumission, réponse hors délai, hors état, autre animateur refusé, commandes concurrentes idempotentes (`stale`) | idem |
| Aucune bonne réponse, explication ni répartition dans les données participant/projection avant la correction | idem |
| Expiration du minuteur et clôture automatique (y compris reprise après redémarrage), fin de session pendant une question ouverte | idem |
| Reconnexion d'un participant, modération nuage de mots / réponses ouvertes, mode interaction sans classement, rapport et CSV | idem |
| Génération IA avec fournisseur simulé (sortie valide, incohérente, erreurs) | idem |
| Connexion animateur, création manuelle avec sauvegarde automatique puis lancement | `tests/e2e/editor.spec.ts` |
| Import JSON valide et invalide depuis l'interface | idem |
| Animateur + projection + 2 participants dans des contextes séparés : rejoindre, pseudo refusé, répondre, résultats, classement, rechargement participant en pleine manche, rechargement animateur, fin, export CSV, rapport, code refusé après la fin | `tests/e2e/live.spec.ts` |
| Mode interaction (échelle, pas de points ni de classement) ; accès d'un autre animateur et d'un visiteur non connecté refusés | idem |

---

## Architecture

```
server.ts                  Point d'entrée : Next.js + Socket.IO dans le même processus HTTP
prisma/                    Schéma, migrations, données de démonstration
src/app/                   Pages (App Router) et routes API
  animateur/…              Tableau de bord, éditeur, lancement, pilotage, rapport, IA
  rejoindre, jouer/[id]    Parcours participant (téléphone)
  ecran/[id]               Projection (accès par jeton révocable)
src/lib/                   Code pur partagé client/serveur (schémas Zod, correction, résultats, vues, CSV, prompts IA)
src/server/                Code serveur : moteur de session, temps réel, auth, IA, limites de débit, e-mails
tests/                     unit, integration (Vitest), e2e (Playwright)
```

Choix principaux :

- **Next.js App Router + serveur Node persistant.** Socket.IO a besoin d'un processus long : `server.ts` crée le serveur HTTP, y attache Next.js et Socket.IO. Les routes API Next et le serveur temps réel partagent le même moteur (`src/server/engine.ts`).
- **PostgreSQL comme source de vérité, transactions sérialisées par session.** Chaque mutation d'une session (inscription, réponse, commande animateur, expiration) s'exécute dans une transaction qui prend un verrou consultatif `pg_advisory_xact_lock` propre à la session, en plus des contraintes d'unicité (code actif, pseudo normalisé par session, une réponse par joueur et par manche, une manche par index). La capacité est donc garantie même sous inscriptions simultanées, et même avec plusieurs instances.
- **Commandes animateur idempotentes.** Chaque commande de transition porte la version d'état attendue ; une commande en double (double clic, renvoi après perte d'accusé) est refusée sans effet (`stale`). Les réponses sont protégées par la contrainte unique et un accusé rejouable.
- **Temps côté serveur.** L'heure de fin de chaque manche (`endsAt`) est persistée ; un minuteur serveur clôt la manche à l'échéance, les manches ouvertes sont reprises au démarrage du serveur, et toute lecture vérifie l'échéance (filet de sécurité). Une tolérance de 400 ms couvre la latence réseau. Le client synchronise son horloge (décalage mesuré) pour afficher le compte à rebours.
- **Vues filtrées par rôle.** Trois fonctions pures (`hostView`, `playerView`, `projectionView`) produisent l'instantané propre à chaque rôle à partir de l'état en base ; bonnes réponses, explications, scores de manche et répartitions ne sortent du serveur qu'après la correction. Chaque (re)connexion reçoit un instantané complet : rechargement, reconnexion et redémarrage du serveur sont restaurés sans état client.
- **Authentification** : Better Auth (e-mail + mot de passe, sessions en base, cookies `httpOnly`, `Secure` en https, limites de tentatives), vérifiée côté serveur pour HTTP et pour la poignée de main Socket.IO.
- **Participants** : aucun compte ni e-mail. Un jeton aléatoire de 256 bits est posé en cookie `httpOnly` limité à la session ; seule son empreinte SHA-256 est stockée. Il permet de retrouver sa place après rechargement (durée 7 jours, utilisable pour le récapitulatif de fin).
- **Projection** : lien contenant un jeton aléatoire propre à la session, révocable (« Révoquer ce lien » en génère un nouveau et déconnecte immédiatement l'ancien écran).
- **Classement unique** : calculé à partir des réponses des manches corrigées (`computeLeaderboard`), identique pour la projection, les téléphones, l'animateur, le rapport et l'export.

### Adaptation multi-instances

L'application tourne en une instance. Pour plusieurs instances derrière un équilibreur :

- **Socket.IO** : ajouter l'adaptateur Redis (`@socket.io/redis-adapter`) pour diffuser les événements entre instances, et activer l'affinité de session (sticky sessions) ou forcer le transport WebSocket.
- **Limites de débit** : le limiteur applicatif (`src/server/ratelimit.ts`) est en mémoire, donc par instance ; le remplacer par un stockage partagé (Redis). Les limites de connexion de Better Auth sont déjà stockées en base.
- **Minuteurs** : les clôtures programmées sont locales, mais l'échéance est persistée et vérifiée à chaque lecture ; une manche expirée est donc close par n'importe quelle instance. Pour une clôture strictement à l'heure sans trafic, désigner une instance responsable (verrou consultatif) ou utiliser une file de tâches.
- **Présence** (« connecté / déconnecté » dans la salle) : en mémoire par instance ; à déplacer dans Redis.
- Les verrous consultatifs PostgreSQL et les contraintes d'unicité fonctionnent tels quels entre instances.

---

## Règles et hypothèses retenues

- **Points** : jusqu'à 1 000 points par bonne réponse (700 + jusqu'à 300 de bonus de rapidité proportionnel au temps restant ; 1 000 fixes si le bonus est désactivé), multipliés par le barème de la question (0, ×1 ou ×2). Réponse fausse ou absente : 0. Choix multiples et remise en ordre : tout ou rien. Texte court : comparaison sans casse, espaces et ponctuation finale, avec option « les accents comptent ». Sondages, échelles, nuages de mots et réponses ouvertes : sans points.
- **Égalités** : même score et même nombre de bonnes réponses → même rang (classement de compétition « 1, 2, 2, 4 ») ; ordre d'affichage stable par pseudo puis heure d'arrivée.
- **Pourcentages** : la répartition d'une question est calculée sur les **répondants** (pour un choix multiple, chaque option peut être cochée par plusieurs personnes, le total dépasse donc 100 % — c'est indiqué sous le graphique). Le taux de réussite du rapport est calculé sur les **participants attendus**, abstentions comprises.
- **Clôture anticipée automatique** : quand tous les participants attendus ont répondu, la manche se clôt d'elle-même ; l'animateur choisit ensuite quand afficher les résultats et passer à la suite.
- **Arrivées tardives** (désactivées par défaut) : un retardataire participe à partir de la manche suivante ; les manches précédentes ne lui sont pas comptées comme abstentions.
- **Exclusion** : le participant exclu perd immédiatement l'accès (jeton révoqué), sa place est libérée pour la capacité, son pseudo reste réservé dans la salle, il disparaît du classement et des statistiques publiques ; ses réponses restent visibles dans le rapport et le CSV avec la mention « exclu ».
- **Verrouillage** : l'animateur peut fermer les entrées à tout moment ; les participants déjà inscrits peuvent toujours se reconnecter.
- **Mélange** : l'ordre des questions et des choix est tiré une fois au lancement / à l'ouverture de la manche et est le même pour tous ; la correction utilise les identifiants de choix, pas leur position. Les éléments d'une remise en ordre sont toujours présentés dans un ordre différent de la solution.
- **Instantané** : une session copie les questions et réglages au lancement ; modifier ensuite le questionnaire n'affecte pas les sessions en cours ou passées.
- **Modération** : les contributions des nuages de mots et réponses ouvertes sont invisibles du public tant que l'animateur ne les a pas approuvées.
- **Pseudos** : 2 à 24 caractères (lettres, chiffres, espace, `_ . ' -`), uniques par salle sans tenir compte de la casse ni des accents, avec un filtre de mots grossiers basique.
- **Données** : seules les données nécessaires sont stockées (pseudos, réponses, horodatages serveur). L'animateur peut supprimer une session et ses résultats. Les journaux d'erreurs ne contiennent ni les textes des participants ni les notes envoyées à l'IA.

## Limites connues

- Les images de questions sont des URL https externes (pas de téléversement) ; si l'hôte est indisponible, l'image ne s'affiche pas.
- Le filtre de pseudos est une liste courte ; la modération réelle repose sur l'exclusion par l'animateur.
- Une seule instance prise en charge sans les adaptations ci-dessus (présence et limites de débit en mémoire).
- La réinitialisation de mot de passe nécessite un serveur SMTP en production ; il n'y a pas de vérification de l'adresse e-mail à l'inscription.
- Pas d'éditeur collaboratif : deux onglets modifiant le même questionnaire sont détectés (conflit de révision signalé) mais pas fusionnés.
- Le minuteur affiché sur les appareils dépend de l'estimation du décalage d'horloge ; l'acceptation, elle, est toujours décidée par le serveur.
- Interface en français uniquement.

## Commandes utiles

| Commande | Effet |
|---|---|
| `npm run dev` | Serveur de développement (Next + Socket.IO, rechargement à chaud). |
| `npm run build` / `npm start` | Construction et lancement de production. |
| `npm run db:setup` | Crée la base si besoin, migre, charge la démonstration. |
| `npm run db:migrate` | Applique les migrations (production). |
| `npm run db:migrate:dev` | Crée une nouvelle migration après modification du schéma. |
| `npm run db:seed` | (Re)charge les données de démonstration. |
| `npm run check` | Lint + typage + tests unitaires et d'intégration. |
| `npm run test:e2e` | Tests de bout en bout (après `npm run build`). |
