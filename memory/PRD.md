# PRD — cliclook v1.1

## Vision
Plateforme mobile (Expo React Native) de financement participatif et de valorisation d'idées pour jeunes innovateurs africains et de RDC. Bridge entre créateurs et soutiens/investisseurs avec garantie anti-fraude (fonds verrouillés tant que l'objectif n'est pas atteint), accessible jusqu'aux populations les plus vulnérables grâce au système de crédits solidaires.

## Stack
- **Frontend** : Expo SDK 54 + expo-router (file-based routing), React Native, TypeScript, Outfit + Manrope, lucide-react-native, expo-linear-gradient, expo-blur, expo-secure-store, expo-image-picker, expo-web-browser, react-native-reanimated, react-native-svg.
- **Backend** : FastAPI + Motor (MongoDB async), bcrypt, PyJWT, httpx, emergentintegrations (Claude Sonnet 4.5).
- **DB** : MongoDB local (collections : users, projects, interactions, comments, donations, user_sessions, login_attempts, credit_transactions, credit_purchases, credit_gifts, credit_daily).
- **IA** : Claude Sonnet 4.5 via clé Emergent universelle (modération, recommandations, insights).

## v1.0 (MVP livré)
1. Auth JWT + Google OAuth Emergent + brute-force lock
2. Onboarding 3 slides
3. Feed vertical TikTok-like avec animations pulse sur like/donate
4. Système Support Score (like 1, comment 2, view 0.5, share 8, subscribe 5)
5. Paliers Bronze/Argent/Or/Platine
6. Création projet 3 étapes + modération IA
7. Détail projet + commentaires
8. Donations Stripe / Mobile Money / Démo (masquage PCI serveur)
9. Wallet avec carte démo masquée + transactions
10. Withdrawal verrouillé tant que objectif non atteint
11. AI recommendations + coach insights
12. Profil + déconnexion

## v1.1 (livrée — cette itération)
1. **Système de crédits solidaire**
   - 5 packs adaptés aux populations vulnérables :
     - **Étincelle** : 0,30 $ → 300 crédits (entrée ultra-accessible)
     - **Démarrage** : 1 $ → 1 100 crédits (+10% bonus)
     - **Boost** : 5 $ → 5 750 crédits (+15%)
     - **Champion** : 10 $ → 13 000 crédits (+30%)
     - **Mécène** : 50 $ → 70 000 crédits (+40%)
   - **Bonus quotidien** 50 crédits idempotent par jour UTC
   - **Gain par engagement** : like +1, comment +2, share +5, subscribe +3, tier-unlock +100
   - **Bonus de bienvenue** 200 crédits à l'inscription (avec ledger row)
   - **Don solidaire** : `POST /api/credits/gift` — envoyer des crédits à un autre utilisateur
   - **Don avec crédits** : 1000 crédits = 1 USD = 1 USD raised
   - **Historique complet** des transactions auditables

2. **Top 3 du mois**
   - `GET /api/projects/top-of-month` : agrégation MongoDB sur 30 jours
   - Carrousel horizontal sur l'écran Découvrir avec rang #1 #2 #3 (or, argent, bronze)

3. **Internationalisation (6 langues)**
   - 🇫🇷 Français (défaut), 🇬🇧 English, 🇹🇿 Kiswahili, 🇨🇩 Lingála, 🇵🇹 Português, 🇸🇦 العربية
   - 130+ chaînes traduites pour chaque langue
   - Sélecteur accessible dès l'onboarding (avant connexion) et depuis le profil
   - Persistance via SecureStore + sync backend (`POST /api/auth/language`) gated derrière l'auth
   - Support RTL automatique pour l'arabe (lang === "ar")

4. **Animations & micro-interactions**
   - Pulse spring sur les boutons Like et Donate du feed (react-native-reanimated)
   - Transitions stack natives, cartes pressables avec activeOpacity
   - Shimmer en background des hero cards

5. **Améliorations UX**
   - Profil : cartes côte à côte « Crédits » + « Langue » avec navigation
   - Wallet : badge crédits doré en haut + lien direct vers `/credits`
   - Donate modal : crédits en méthode par défaut + désactivation des presets > balance + équivalence USD live

## Sécurité (jurisprudence appliquée — durcie)
- **JAMAIS** de PAN complet stocké/affiché (masquage serveur `_mask_card`)
- **JAMAIS** de téléphone complet stocké (masquage `_mask_phone`)
- bcrypt (gensalt) pour mots de passe ; brute-force 5 essais/15min
- JWT 7 jours côté mobile via SecureStore (jamais AsyncStorage)
- Lock anti-fraude : impossible de retirer avant atteinte d'objectif (`POST /api/wallet/withdraw` → 400)
- Modération IA pré-publication (Claude Sonnet 4.5)
- Tous les `_id` MongoDB exclus des responses
- Daily-bonus idempotent (1 par utilisateur par jour UTC, contrainte unique)
- Indexes uniques sur users.email, users.id, projects.id, user_sessions.session_token
- Frontend i18n.setLanguage gated derrière auth (zéro 401 inutile dans les logs)

## Comptes seed
- `admin@cliclook.com` / `Admin@2026!`
- `creator@cliclook.com` / `Creator@2026!` — 8 projets démo + 5 000 crédits
- `investor@cliclook.com` / `Investor@2026!` — 8 000 crédits

## Couverture tests
- v1.0 : 26/27 tests backend PASS (testing_agent itération 1)
- v1.1 : **20/20 nouveaux tests PASS** (testing_agent itération 2) couvrant : packages, balance, daily-bonus idempotence, purchase + masquage PCI, donate avec insufficient, gift sender/receiver/self/unknown, top-of-month, language POST/422, welcome_bonus, interactions credits_earned, /me payload extension, /meta/config v2.

## Smart business enhancement
**Programme « Top 3 du mois »** : chaque mois, les 3 projets avec le plus haut Support Score reçoivent un boost de visibilité homepage + bonus humanitaire. Boucle d'engagement virale, zéro coût marketing.

## À venir (post-v1.1)
- Vraie intégration Stripe (en attente contrats opérateurs Mobile Money)
- Notifications push Expo (nouveau don, palier atteint)
- Live streams RTMP
- Watermarking automatique des téléchargements (FFmpeg)
- Modèles A/B/C/D fully wired (actuellement seul D Hybride utilisé pour les paiements)
- Programme de parrainage (gift bonus si gift à un nouvel inscrit)
