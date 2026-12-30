# Installer Kibo

Kibo prépare ta session d'examens à partir de tes propres cours : un plan jour par jour, des résumés,
des fiches, des questions et un coach.

## Il te faut

- Un Mac, un PC Windows ou Linux, avec 2 Go libres.
- [Google Chrome](https://www.google.com/chrome/), pour lire ton site de cours.
- **Un** de ces comptes pour faire travailler tes agents :
  - Google (Gemini) : un compte gratuit suffit pour essayer, mais sa limite arrive vite. C'est le seul
    qui écoute les cours enregistrés.
  - ChatGPT Plus ou Pro.
  - Claude Pro ou Max.

## Installer

Télécharge le fichier de ton système sur la
[page de la dernière version](https://github.com/chouket-be/kibo/releases/latest).
Kibo n'a pas de certificat payant chez Apple ni chez Microsoft : ton ordinateur proteste au premier
lancement. C'est normal pour ce fichier-là, téléchargé depuis ce lien-là.

### Mac

1. Prends le `.dmg` : celui qui finit par `arm64.dmg` pour un Mac Apple Silicon (M1 et suivants),
   l'autre pour un Mac Intel.
2. Glisse **Kibo** dans **Applications**. Sans cela, il ne se mettra pas à jour.
3. Ouvre Kibo. Si le Mac refuse : **Réglages Système → Confidentialité et sécurité → Ouvrir quand même**.
4. S'il dit que l'application est « endommagée », colle ceci dans l'application **Terminal**, puis
   rouvre Kibo :

   ```
   xattr -dr com.apple.quarantine /Applications/Kibo.app
   ```

### Windows

1. Prends le `.exe` et lance-le.
2. Si une fenêtre bleue apparaît : **Informations complémentaires → Exécuter quand même**.

### Linux

1. Prends le `.AppImage` et range-le dans un dossier à toi.
2. Rends-le exécutable (clic droit → Propriétés → Permissions, ou `chmod +x Kibo*.AppImage`) puis
   ouvre-le.

## Premier démarrage

1. Choisis **Passer en mode examen**.
2. Choisis qui prépare tes cours, puis **Installer** et **Me connecter** : la page de connexion est
   celle de Google, d'OpenAI ou d'Anthropic. Kibo ne voit jamais ton mot de passe.
3. Indique tes cours et tes examens, puis connecte-toi à ton site de cours dans la fenêtre Chrome qui
   s'ouvre.
4. La préparation prend du temps. Laisse Kibo ouvert ; si la limite de ton compte est atteinte, il
   reprend tout seul plus tard.

Le mode examen est en français.

## Mises à jour

Kibo les cherche tout seul et te propose de redémarrer quand une nouvelle version est prête.

## Un problème ?

Envoie à la personne qui t'a donné Kibo : ton système, la phrase exacte affichée et une capture
d'écran. N'envoie jamais un mot de passe.
