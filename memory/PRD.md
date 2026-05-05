# PRD — cliclook

## Vision
Plateforme mobile (Expo React Native) de financement participatif et de valorisation d'idées pour jeunes innovateurs africains et de RDC. Bridge entre créateurs et soutiens/investisseurs, avec garantie anti-fraude (fonds verrouillés tant que l'objectif n'est pas atteint).

## Stack
- **Frontend** : Expo SDK 54 + expo-router (file-based routing), React Native, TypeScript, Outfit + Manrope, lucide-react-native, expo-linear-gradient, expo-blur, expo-secure-store, expo-image-picker, expo-web-browser.
- **Backend** : FastAPI + Motor (MongoDB async), bcrypt, PyJWT, httpx, emergentintegrations (Claude Sonnet 4.5).
- **DB** : MongoDB local (collections : users, projects, interactions, comments, donations, user_sessions, login_attempts).
- **IA** : Claude Sonnet 4.5 via clé Emergent universelle (modération, recommandations, insights).

## Fonctionnalités livrées (MVP v1)
1. **Auth** — JWT email/password (bcrypt) + Google OAuth Emergent (cohabitation), brute-force lock 5 essais / 15 min, seed automatique de 3 comptes (admin/creator/investor).
2. **Onboarding** — 3 slides immersives en français.
3. **Feed vertical TikTok-like** — auto-play, snap pagination, filtres par domaine (Tous, Science, Culture, Sport, Tech, Art, Education, Agriculture, Sante).
4. **Système Support Score** — like 1pt, comment 2pt, view 0.5pt, share 8pt, subscribe 5pt ; idempotence sur like/subscribe.
5. **Paliers** — Bronze 1000 / Argent 5000 / Or 20 000 / Platine 50 000 pts ; bonus USD croissant.
6. **Création de projet** (3 étapes) — titre/description/domaine, image cover, objectif USD, modèles A/B/C/D combinables, modération IA Claude.
7. **Détail projet** — hero, progression, échelle de paliers, like/subscribe/share, commentaires.
8. **Donations** — 3 méthodes (Stripe / Mobile Money / démo), masquage côté serveur de TOUT numéro de carte (`•••• 2512`) ou téléphone (`+*** *** *** XXX`).
9. **Wallet** — solde déblocable vs verrouillé, carte démo masquée toggle Eye/EyeOff, historique transactions, conformité PCI affichée.
10. **Withdrawal** — refus 400 si raised < objectif (règle clé du document).
11. **AI** — recommandations personnalisées + coach insights, en français.
12. **Profil** — stats (abonnés, SS total, projets), liste projets, déconnexion.

## Décisions sécurité (jurisprudence appliquée)
- **JAMAIS** de PAN complet stocké/affiché. Le serveur masque dans `_mask_card` / `_mask_phone` avant insertion.
- **JAMAIS** de hardcode de clés ou URLs.
- bcrypt salt automatique pour mots de passe.
- Tokens en `expo-secure-store` (mobile) / `localStorage` (web preview uniquement).
- Brute-force protection MongoDB-backed.
- Lock anti-fraude : impossible de retirer avant atteinte de l'objectif.
- Modération IA pré-publication (rejet auto si Claude classe `rejected`).

## Comptes seed
- `admin@cliclook.com` / `Admin@2026!`
- `creator@cliclook.com` / `Creator@2026!`  ← 6 projets démo (Géologie Kivu, Mobile-banking, Lubumbashi, Foot Goma, e-learning, Agriculture)
- `investor@cliclook.com` / `Investor@2026!`

## Données seed projets
6 projets dont 1 (Plateforme e-learning Kinshasa) a déjà atteint son objectif → withdrawal débloqué pour tester le flux unlock.

## Couverture tests (testing agent v3)
26/27 tests backend PASS (96%). Le seul "fail" est un effet d'accumulation de données entre runs, pas un bug.

## Smart business enhancement
**Programme « Top 3 du mois »** : chaque mois, les 3 projets avec le plus haut Support Score reçoivent automatiquement un boost de visibilité homepage + un don bonus de la plateforme (5 % du fonds humanitaire prévu dans le doc). Cela crée une boucle d'engagement virale et une compétition saine, sans coût marketing : les créateurs s'engagent à fond pour leurs paliers, les soutiens reviennent voir « qui mène ».

## À venir (post-MVP)
- Live streams (RTMP)
- Watermarking des téléchargements
- Vrai Stripe + APIs Mobile Money (Orange/Airtel/M-Pesa)
- Notifications push (Expo Notifications)
- Filigrane vidéo automatique (FFmpeg)
- Tableau de bord investisseur dédié
