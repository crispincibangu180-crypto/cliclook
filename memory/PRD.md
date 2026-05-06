# PRD — cliclook v1.2 (PROTOTYPE PRÊT POUR DÉMARCHE INVESTISSEUR)

## Vision
Plateforme mobile (Expo React Native) de financement participatif et de valorisation d'idées pour jeunes innovateurs africains et de RDC, avec garantie anti-fraude et accessibilité aux populations vulnérables.

## Stack
- **Frontend** : Expo SDK 54 + expo-router, TypeScript, Outfit + Manrope, lucide-react-native, react-native-reanimated, expo-secure-store, expo-linear-gradient.
- **Backend** : FastAPI + Motor MongoDB, bcrypt, PyJWT, httpx, emergentintegrations (Claude Sonnet 4.5).
- **IA** : Claude Sonnet 4.5 via clé Emergent universelle.

## v1.0 (MVP)
Auth JWT + Google OAuth, feed vertical TikTok-like, Support Score (like 1, comment 2, view 0.5, share 8, subscribe 5), paliers Bronze/Argent/Or/Platine, donations Stripe / Mobile Money / Démo (masquage PCI serveur), withdrawal verrouillé jusqu'à objectif, IA modération + recommandations + coach.

## v1.1
- 5 packs de crédits solidaires (Étincelle 0,30 $ → Mécène 50 $)
- Bonus quotidien 50 crédits idempotent
- Gain par engagement (like +1, comment +2, share +5, subscribe +3)
- Welcome bonus 200 crédits + ledger d'audit
- 6 langues internationales (FR / EN / Kiswahili / Lingála / Português / العربية)
- Top 3 du mois (agrégation MongoDB 30j)
- Animations pulse sur like + don

## v1.2 (livrée — cette itération, prête pour démarche contractuelle)

### 1. Modèles de financement A/B/C/D ACTIFS et différenciés
Chaque projet sélectionne un ou plusieurs modèles. Le serveur applique des taux de conversion distincts par modèle :
| Modèle | Description | Conversion SS→USD | Conversion vue→USD | Bonus palier |
|--------|-------------|-------------------|--------------------|--------------|
| **A** | SS direct | 0,001 USD/pt | 0 | 0× |
| **B** | Audience YouTube-style | 0,0003 USD/pt | 0,0015 USD/vue | 0× |
| **C** | Paliers seulement | 0 | 0 | 1,0× |
| **D** | Hybride (défaut) | 0,001 USD/pt | 0,0005 USD/vue | 1,0× |

Bonus palier en USD : Bronze $2 / Argent $10 / Or $50 / Platine $200.
Modèles affichés visuellement sur la page détail du projet.

### 2. Système de notifications complet
- `GET /api/notifications/me` — feed in-app + compteur unread
- `POST /api/notifications/read-all` — marquer tout lu
- `POST /api/notifications/push-token` — enregistrer le token Expo
- Push relay vers `exp.host/--/api/v2/push/send` (best-effort)
- **Événements émis automatiquement** :
  - 💰 `donation_received` — créateur reçoit un don
  - 🏆 `tier_unlock` — projet débloque un palier
  - 🎁 `gift_received` — utilisateur reçoit un cadeau
  - 🎉 `referral_bonus` — parrain reçoit son bonus
- Bouton 🔔 dans le header du Feed avec badge unread (rouge), polling 30s
- Écran `/notifications` avec icônes contextuelles par type

### 3. Programme de parrainage
- Inscription avec `referrer_id` optionnel — stocké sur l'utilisateur
- Code d'invitation = ID utilisateur en majuscules
- Quand un parrain envoie un cadeau à un filleul (inscrit < 30 jours, jamais déclenché auparavant) :
  - **Le parrain reçoit en bonus le même montant que le cadeau (×2 effectif)**
  - Le filleul reçoit +50% supplémentaires en bonus de bienvenue
  - Notification automatique aux deux
- `GET /api/referral/me` — code d'invitation + nombre filleuls + total bonus gagnés
- Écran `/referral` avec partage natif (Share API) + bouton copier

## Comptes seed
- `admin@cliclook.com` / `Admin@2026!`
- `creator@cliclook.com` / `Creator@2026!` — 8+ projets démo, 4 900+ crédits
- `investor@cliclook.com` / `Investor@2026!` — 8 000 crédits

## Couverture tests
- v1.0 : 26/27 PASS (testing_agent itération 1)
- v1.1 : 20/20 PASS (testing_agent itération 2)
- v1.2 : Tests curl manuels — tous PASS (interaction → usd_added selon modèle, gift → referral_bonus = montant cadeau, notifications créées sur événements)

## Intégrations en attente de contrats
- **Stripe** : MOCKÉ — masquage PCI déjà appliqué côté serveur. Branchera lors du contrat.
- **Mobile Money Orange/Airtel/M-Pesa** : MOCKÉ — masquage téléphone déjà appliqué. Branchera lors du contrat opérateur.
- **Notifications push réelles** : code prêt (Expo push relay), nécessite Apple/Google certificates en production.

## Sécurité (jurisprudence)
- PAN/téléphone JAMAIS persistés en clair
- bcrypt + JWT 7j SecureStore + brute-force lock 5/15min
- Lock anti-fraude withdrawal
- Modération IA Claude pré-publication
- Daily-bonus idempotent (index unique user+day)
- Frontend: setLanguage gated derrière auth
- Tous les `_id` MongoDB exclus

## Smart business enhancements (livrés)
1. **Top 3 du mois** : boucle d'engagement virale
2. **Crédits solidaires** : entrée à 0,30 $ pour les plus vulnérables
3. **Parrainage ×2** : croissance organique zero-cost (chaque utilisateur devient ambassadeur)

## Prochaines étapes (post-contrat)
- Brancher vraies clés Stripe + endpoints Mobile Money opérateurs
- Activer Apple/Google certificates pour push réelles
- Live streams RTMP
- Watermarking automatique téléchargements (FFmpeg)
