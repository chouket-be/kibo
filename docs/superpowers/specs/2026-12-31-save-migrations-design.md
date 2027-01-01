# Passer d'un Tiwi à un plus récent sans perdre sa progression (31/12/2026)

**Intention** : quand le format de la progression changera, l'étudiant qui met Tiwi à jour retrouve tout, sans rien
faire. Conception approuvée le 31/12.

**Objectifs**
- Une sauvegarde ancienne est convertie au chargement, à l'import et à la synchronisation.
- L'ancienne sauvegarde est copiée avant conversion.
- Une sauvegarde venue d'un Tiwi plus récent n'est jamais modifiée : Tiwi demande de se mettre à jour.
- Un ancien format n'écrase jamais un plus récent sur le serveur de synchronisation.

**Application de bureau** : la progression de Tiwi est gardée par la fenêtre, comme sur le web. Le dossier partagé
ne contient que l'ancienne progression du moteur, que Tiwi lit sans l'écrire : il n'est pas modifié.

**Hors champ** : le profil, la carte de l'étudiant et les cours (formats à part) ; la sauvegarde d'Atelier ; les
versions de Tiwi déjà installées, qui n'auront pas ces protections.

**Contrainte** : le format reste en version 1. Aujourd'hui, rien ne change pour l'étudiant. Ce système doit être
publié avant le premier changement de format.

**Approches**
- Chaîne de conversions, une fonction par changement (choisie) : un peu de code maintenant.
- N'ajouter que des champs : rien à coder, mais on ne peut plus rien renommer ni réorganiser.
- Une clé de stockage par version (écartée) : deux copies divergent et l'import comme la synchronisation restent à traiter.

**Choix laissés à la réalisation** : la mise en forme du message « mettez Tiwi à jour ».
