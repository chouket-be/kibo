# Installer Tiwi

Tiwi prépare ta session d'examens à partir de tes propres cours : un plan jour par jour, des résumés,
des fiches, des questions et un coach. Ton assistant les prépare ; sans assistant, tu écris tes chapitres
toi-même et Tiwi garde ton plan, tes cartes, tes quiz et tes examens blancs.

## Il te faut

- Un Mac, un PC Windows ou Linux, avec 2 Go libres.
- [Google Chrome](https://www.google.com/chrome/), pour lire ton site de cours.
- **Un** de ces comptes pour que ton assistant prépare tes cours (facultatif) :
  - Google (Gemini) : un compte gratuit suffit pour essayer, mais sa limite arrive vite. C'est le seul
    qui écoute les cours enregistrés.
  - ChatGPT Plus ou Pro.
  - Claude Pro ou Max.

## Installer

Télécharge le fichier de ton système sur la
[page de la dernière version](https://github.com/chouket-be/tiwi/releases/latest).
Tiwi n'a pas de certificat payant chez Apple ni chez Microsoft : ton ordinateur proteste au premier
lancement. C'est normal pour ce fichier-là, téléchargé depuis ce lien-là.

### Mac

1. Prends `Tiwi.dmg` : il convient à tous les Mac.
2. Glisse **Tiwi** dans **Applications**. Sans cela, il ne se mettra pas à jour.
3. Ouvre Tiwi. Si le Mac refuse : **Réglages Système → Confidentialité et sécurité → Ouvrir quand même**.
4. S'il dit que l'application est « endommagée », colle ceci dans l'application **Terminal**, puis
   rouvre Tiwi :

   ```
   xattr -dr com.apple.quarantine /Applications/Tiwi.app
   ```

### Windows

1. Prends le `.exe` et lance-le.
2. Si une fenêtre bleue apparaît : **Informations complémentaires → Exécuter quand même**.

### Linux

1. Prends le `.AppImage` et range-le dans un dossier à toi.
2. Rends-le exécutable (clic droit → Propriétés → Permissions, ou `chmod +x Tiwi*.AppImage`) puis
   ouvre-le.

## Premier démarrage

1. **Ton assistant** : choisis qui prépare tes cours, puis **Connecter**. La page de connexion est celle
   de Google, d'OpenAI ou d'Anthropic. Tiwi ne voit jamais ton mot de passe. Pas d'assistant : choisis
   **Continuer sans assistant**, ajoute tes cours à la main ou depuis ton calendrier, et écris tes chapitres.
2. **Tes cours** : ajoute chaque cours avec sa date d'examen et au moins un document, ou utilise
   **Trouver mes cours et mes dates** pour les prendre sur ton site de cours ou dans ton horaire.
3. **Commencer** : Tiwi écrit tes chapitres et s'ouvre dès que le premier est prêt. Laisse-le ouvert ;
   si la limite de ton compte est atteinte, il reprend tout seul plus tard.

Tes connexions (assistant, Google Drive, voix) se changent ensuite dans **Profil**.

## Mises à jour

Tiwi les cherche tout seul et te propose de redémarrer quand une nouvelle version est prête.

## Un problème ?

Envoie à la personne qui t'a donné Tiwi : ton système, la phrase exacte affichée et une capture
d'écran. N'envoie jamais un mot de passe.
