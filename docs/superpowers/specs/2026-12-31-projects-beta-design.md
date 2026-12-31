# Projets (bêta) et retours des étudiants (31/12/2026)

## Contexte

Dans Kibo, tout mène à un examen : un cours a des chapitres, une date d'examen et un niveau à atteindre. Un projet ne marche pas ainsi. On ne le « maîtrise » pas, on le termine, avec des étapes, des échéances et du travail rangé ailleurs (git, dossier partagé, fichier).

But : suivre un projet quelles que soient les études, dans le même planning que les révisions. La fonction est une bêta visible, donc Kibo doit aussi permettre de signaler un problème ou de donner un avis.

**Décidé**
- Kibo observe les emplacements liés ; seul l'étudiant coche une étape.
- Les créneaux sont partagés automatiquement entre projets et examens.
- L'assistant lit et conseille. Il ne modifie rien et ne rédige pas le travail à rendre.
- Bêta visible par tous, avec un badge.
- Retours dans l'app, données anonymisées facultatives, reçus dans un dépôt GitHub privé.

## Le workflow

| Moment | Ce que fait l'étudiant | Ce que fait Kibo |
|---|---|---|
| Cadrer | Donne un titre, une échéance et, s'il veut, la consigne et un cours | Propose des étapes avec un temps estimé, toutes modifiables |
| Planifier | Rien, ou déplace une séance | Place les étapes dans les créneaux libres avant l'échéance |
| Travailler | Ouvre la séance depuis Aujourd'hui | Montre l'étape, la prochaine action et les emplacements |
| Faire le point | Dit « étape finie » ou « il reste environ 2 h » | Replanifie ; montre ce qui a bougé depuis la dernière séance |
| Rendre | Coche la liste de contrôle, marque « rendu » | Libère les créneaux ; garde la défense si elle a une date |

Seuls le titre et l'échéance sont obligatoires. Sans assistant, l'étudiant part d'un modèle : code, travail écrit, présentation ou liste vide.

## Conception

### Un projet est un objet à part
Pas un faux cours : niveau, oubli et flashcards n'ont aucun sens ici. Nouveau `src/types/project.ts` :

- `Project` : `id`, `title`, `courseId?`, `brief`, `group`, `due` (date et heure), `defense?`, `steps`, `places`, `checklist`, `status` (`active` / `handed-in`), `updatedAt`.
- `Step` : `id`, `title`, `minutes` (temps restant), `due?`, `next?` (prochaine action), `doneAt?`.
- `Place` : `link` (adresse https) ou `folder` (dossier de cet ordinateur).

Rangement : `src/store/projects.ts`, clé `kibo:projects:v1`, hors de la session, pour qu'un mémoire survive au changement de trimestre. Même modèle que `src/store/profile.ts` (lecture validée, événement de changement). Ajout à la sauvegarde dans `backupText` / `restoreProfile`. Les fichiers eux-mêmes ne sont jamais copiés dans Kibo.

### Écrans : pas de sixième entrée de menu
- **Cours** (`CoursesView.tsx`) : section « Projets » avec le badge bêta et « + Projet ».
- **Page d'un cours** : ses projets liés.
- **Page d'un projet** : prochaine action, étapes, emplacements, ce qui a bougé, liste de contrôle. Nouvelles routes `project`, `project-new`, `project-edit` dans `src/utils/router.ts`.
- **Aujourd'hui** et **Planning** : séances de projet et jour de remise.
- Deux formats. Téléphone : une colonne et la barre du bas. Ordinateur : le menu latéral ; la page d’un projet passe sur deux colonnes dès 1000 px (action et étapes à gauche ; emplacements, liste de contrôle et assistant à droite). Les autres écrans gardent une colonne.
- Textes dans `src/i18n/fr.ts` et `en.ts` ; composants existants du paquet Kibo.

### Planning (`src/utils/planner.ts`)
- `buildPlan` reçoit les projets actifs en paramètre facultatif. **Sans projet, le résultat reste identique à aujourd'hui.**
- Un projet entre dans `order` et `shares()` avec son échéance. Son besoin est la somme des minutes restantes, sans facteur d'oubli.
- Il ne prend que son besoin : aucune part du temps en trop, et la priorité des derniers jours avant un examen reste à l'examen.
- Étapes placées dans l'ordre ; une même étape peut occuper plusieurs créneaux d'un jour.
- Échéance après la fin de la session : seule la part proportionnelle est placée maintenant.
- Nouveau type de bloc `project` (`src/types/schedule.ts`), clé `project:<id>:<étape>`. Les écrans qui lisent `study` ne risquent donc pas de chercher un chapitre inexistant.
- Déplacer, retirer ou faire une séance réutilise `pinSession`, `FREE_SLOT` et `setSessionsDone`.
- État affiché : à l'heure, serré, en retard, ou dépassé.

### Emplacements
- **Partout** : un lien s'ouvre dans le navigateur (GitHub, GitLab, Drive, OneDrive…).
- **Application de bureau** : un dossier, y compris un dépôt cloné ou un dossier Drive synchronisé, est observé. Nouveau `sprint/server/projects.ts`, route ajoutée dans `extra-routes.ts`.
  - Garde-fou existant `localFolder()` (`drive.ts`) ; sélecteur de dossier extrait de `CourseSetupView.tsx`.
  - Fichiers modifiés : noms et dates seulement, sans `node_modules`, dossiers cachés ni liens symboliques, avec une limite de nombre.
  - Commits : lecture du journal `.git/logs/HEAD`. Kibo ne lance jamais `git`, car un dépôt peut déclencher des programmes par sa configuration.
  - « Montrer le dossier » par `shell.showItemInFolder`, qui n'exécute rien.
- **Limites de la bêta** : un dépôt seulement en ligne s'ouvre, mais n'est pas observé. Les commits des coéquipiers apparaissent après un `pull`.

### Assistant (application de bureau)
Trois demandes, seulement quand l'étudiant appuie :
1. Consigne → étapes, temps estimés et liste de contrôle, à corriger avant enregistrement.
2. Travail comparé à la consigne → présent, partiel ou absent, avec l'endroit lu. L'étudiant choisit les fichiers et voit la liste avant l'envoi.
3. Questions de défense.

Le chat reçoit un mode `project` (`src/assistant/context.ts`, `sprint/server/prompts.ts`) : il questionne et oriente, sans fournir de texte ou de code à rendre. Consigne et fichiers sont traités comme des données, jamais comme des ordres.

### Retours (bug, avis, idée)
- Un lien « Donner un avis » dans Profil et à côté de chaque badge bêta. Formulaire : type, texte, et une case **décochée** « Joindre des données anonymisées ».
- Données permises, en liste fermée : version, web ou bureau, système, langue, nom de l'écran, assistant utilisé, nombre de cours et de projets par tranche, codes des dernières erreurs. Jamais de titre, chemin, note, réponse ni message d'erreur brut. Le diagnostic actuel du moteur n'est pas réutilisé : il contient de tels messages.
- L'étudiant voit le contenu exact avant l'envoi. Rien ne part tout seul. Un échec garde le texte.
- Une phrase demande de ne pas écrire son nom. Pas d'adresse e-mail demandée, donc pas de réponse possible en bêta.
- Réception : `services/feedback/`, un petit Worker Cloudflare sur `retours.chouket.be`. Il valide la forme et la taille, limite les envois par adresse IP sans la noter, neutralise les mentions `@` et le Markdown, puis crée un ticket étiqueté dans `chouket-be/kibo-retours` (privé).
- `public/_headers` autorise cette seule adresse en plus. Le Worker a son propre déploiement ; le site reste sans `functions/`.

## Lots : une pull request et une démo chacun

0. **Fiche et maquettes.** Fiche dans `docs/superpowers/specs/2026-12-31-projects-beta-design.md`, tâches Vikunja, puis maquettes à 390 px par `atlas-demo` : page projet, Cours, Aujourd'hui, formulaire de retour. Aucun écran codé avant accord sur les maquettes.
1. **Retours.** Indépendant et utile dès maintenant.
2. **Projets sans planning.** Données, sauvegarde, écrans, modèles, liens. Aucun accès visible encore.
3. **Planning et Aujourd'hui.** Ouvre l'accès avec le badge bêta.
4. **Dossiers observés** (bureau).
5. **Assistant** (bureau).

Les lots 2 et 3 partent après la fusion des PR #65 (`planner.ts`) et #66 (sauvegarde du profil), qui touchent les mêmes fichiers. Chaque lot suit un plan détaillé et des tests écrits d'abord.

## Actions manuelles
- Valider les maquettes.
- Au lot 1 : créer le jeton GitHub limité aux tickets de `kibo-retours`, puis lancer une commande de déploiement fournie, qui le demande sans l'afficher.
- Fusionner chaque pull request.

## Vérification
- **Planning** (`scripts/test-planner.ts`) : résultat identique sans projet ; projet avant, entre et après des examens ; deux projets ; échéance hors session ; retard ; temps restant corrigé ; projet rendu ; aucun cours.
- **Données** : nouveaux `scripts/test-projects.ts` et `scripts/test-feedback.ts`. Ancienne sauvegarde lisible, aller-retour complet, contenu abîmé refusé, aucune donnée hors de la liste fermée.
- **Moteur** (`sprint/scripts/projects.test.ts`) : dossier interdit, lien symbolique, dépôt sans journal, dossier disparu ou très grand, consigne contenant des ordres.
- **Worker** : trop long, champ inconnu, trop d'envois, mentions neutralisées, GitHub indisponible.
- **Contrôles du dépôt** : `npm run validate`, `npm run desktop:test`, `npm run site:build`, et `npm run validate` dans `sprint/`.
- **De bout en bout** : dans le navigateur à 390 px et dans l'app de bureau, créer un projet, le voir dans le planning, faire une séance, corriger le temps restant, rendre. Puis envoyer un vrai retour et retrouver le ticket privé.

## Hors de la bêta
Tâches partagées entre coéquipiers, connexion aux comptes GitHub ou GitLab, import automatique des échéances depuis Moodle, réponse aux retours.

## Approches

1. **Un projet est un objet à part. Choisie.** Le planning et les écrans apprennent un second type, mais rien de faux ne se calcule.
2. Un projet déguisé en cours (étapes en chapitres, échéance en examen) : presque rien à écrire, mais Kibo annoncerait un niveau et des révisions sur un travail à rendre.
3. Une liste de tâches hors planning : la plus simple, mais le temps du projet resterait invisible à côté des examens.

## À intégrer avec le suivi de l'étudiant (PR #63 à #67)

- La PR #66 change `backupText(state, profile, learner)` et ajoute `restoreCard` à l'import : les projets s'ajoutent après sa fusion.
- La PR #67 multiplie les minutes d'un chapitre dans `chapterMinutes`, via `usePlan` : `planner.ts` n'est pas touché par elle.
- Les données jointes à un retour ne contiennent jamais rien de `kibo:learner:v1` ni du journal `kibo-journal`.
- La page « Tes données et ta sécurité » (`landing/confidentialite.html`) doit annoncer l'envoi d'un retour (lot 1).

## État au 31/12/2026

| Lot | Tâche Vikunja | État |
|---|---|---|
| 0, fiche et maquettes | 414 | Maquettes approuvées (téléphone et ordinateur) ; cette fiche, PR #69 |
| 1, retours | 415 | PR #73 ; service en ligne sur `retours.chouket.be`, essai réel réussi |
| 2, projets sans planning | 416 | À faire |
| 3, planning et Aujourd'hui | 417 | À faire |
| 4, dossiers observés | 418 | À faire |
| 5, assistant | 419 | À faire |

Le lot 1 est dans `main` depuis la PR #82 (2.5.0). Pour reprendre : partir de `origin/main` et lire `docs/superpowers/plans/2026-12-31-after-2-5.md`. Le lot 2 ajoute les projets à la sauvegarde (`backupText` et `restoreProfile`, `src/store/profile.ts`), sans accès visible.

Les maquettes étaient des liens temporaires. Elles ne sont pas gardées : les écrans décrits plus haut et le formulaire de la PR #73 font référence.
