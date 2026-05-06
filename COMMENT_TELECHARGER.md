# 📲 Comment télécharger cliclook sur ton téléphone

Tu as **3 options** pour installer cliclook, par ordre de simplicité :

---

## ✅ Option 1 — Démo immédiate avec Expo Go (RECOMMANDÉ pour les opérateurs)

C'est l'option la plus rapide pour montrer l'application. Aucun compte développeur, aucun certificat à gérer.

### Étapes
1. Sur ton téléphone, installe **Expo Go** depuis :
   - **Android** : Google Play Store → cherche "Expo Go"
   - **iOS** : App Store → cherche "Expo Go"

2. Dans Emergent, ouvre le **panneau d'aperçu** de ton app cliclook.
   - Tu y verras un **QR code** généré automatiquement par Expo.
   - Si tu ne le vois pas, clique sur l'icône QR à côté du lien preview.

3. Sur ton téléphone :
   - **Android** : ouvre Expo Go → bouton "Scan QR Code"
   - **iOS** : ouvre l'appareil photo → vise le QR → tape la notification

4. ✨ L'app cliclook se charge en quelques secondes sur ton téléphone, **comme une vraie app installée**.

> ⚠️ Note : ce mode nécessite que ton téléphone soit connecté à Internet ; il télécharge le code en live depuis le serveur Emergent. C'est parfait pour démo & présentation, mais l'app n'est pas "installée" comme un APK définitif.

---

## ✅ Option 2 — APK / IPA via le bouton **Publish** d'Emergent

Pour avoir une vraie app installable autonome (sans Expo Go), à distribuer aux opérateurs / investisseurs :

1. Dans l'interface Emergent, clique sur le bouton **Publish** en haut à droite.
2. Suis l'assistant — Emergent gère pour toi :
   - La construction de l'APK (Android) ou IPA (iOS preview)
   - La signature avec les clés de développement
3. Tu reçois un **lien de téléchargement** que tu peux envoyer aux opérateurs par WhatsApp / email.

> 💡 Pour la **publication officielle sur Google Play / App Store**, le bouton Publish te guidera vers les étapes de soumission (cela demande un compte Apple Developer à 99 $/an et un compte Google Play à 25 $ unique, et les certificats correspondants).

---

## ✅ Option 3 — Démo web depuis le navigateur

Si l'opérateur n'a pas le temps d'installer Expo Go, tu peux toujours lui montrer cliclook depuis n'importe quel navigateur :

→ **https://compliance-hub-666.preview.emergentagent.com**

L'expérience est **identique** au mobile (responsive). C'est la solution la plus rapide pour un visio-call ou une réunion à distance.

---

## 🔑 Comptes pour la démonstration

| Rôle      | Email                       | Mot de passe    |
|-----------|-----------------------------|-----------------|
| Créateur  | `creator@cliclook.com`      | `Creator@2026!` |
| Soutien   | `investor@cliclook.com`     | `Investor@2026!`|
| Admin     | `admin@cliclook.com`        | `Admin@2026!`   |

Le compte **creator** a déjà 8 projets démos + 5000 crédits — c'est le meilleur pour la présentation.

---

## 🔔 Notifications push : ce qu'il reste à activer en production

Le code des notifications est **complètement intégré** côté app. Il fonctionne :
- ✅ **Immédiatement** dans Expo Go (relais via les serveurs `exp.host`)
- ✅ **Immédiatement** dans le build APK généré par le bouton Publish
- ✅ **En production App Store / Play Store** une fois ces 2 certificats configurés (par Emergent lors du Publish) :

### Pour iOS (Apple)
- Compte Apple Developer Program (99 $/an)
- Une **APNs Authentication Key** (.p8) générée depuis le portail Apple
- Bundle Identifier : `com.cliclook.app` (déjà configuré)

### Pour Android (Google)
- Projet Firebase Cloud Messaging (gratuit)
- Téléchargement du `google-services.json` depuis la console Firebase
- Package name : `com.cliclook.app` (déjà configuré)

> 👉 Tu n'as **rien à faire de technique** : Emergent gère ces étapes automatiquement quand tu cliques sur Publish, il te demandera juste de fournir ces fichiers/clés Apple & Google.
