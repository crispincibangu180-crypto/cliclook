# cliclook — Google Play Console Signing Certificates

Ces empreintes SHA-256 sont fournies par Crispin Cibangu et liées au compte
Google Play Console de cliclook (package `com.cliclook.app`). Elles servent à :

1. **OAuth Google** (Sign In with Google) — à coller dans Google Cloud Console →
   API & Services → Credentials → Android client → "SHA-1 certificate
   fingerprint" (utiliser la version SHA-1 dérivée par Google) + SHA-256.
2. **Vérification App Links** (deep linking) — Play Console génère
   automatiquement le fichier `assetlinks.json` à partir de ces SHAs.
3. **Firebase / FCM push notifications** — pour `google-services.json`
   (à ajouter quand on activera Firebase en production).
4. **In-App purchases & Play Billing** — à utiliser pour la validation des
   reçus côté serveur.

## Empreintes officielles

### App Signing Certificate (Play Store - clé gérée par Google)
```
SHA-256: 9E:C0:E2:78:EC:6D:E1:56:D0:7B:13:AE:16:A0:0B:1B:08:2D:69:5B:6E:2F:D3:4D:84:76:EF:95:55:A5:A1:C4
```

### Upload Certificate (clé locale du développeur)
```
SHA-256: 56:3C:88:04:4E:23:41:79:37:5A:42:F5:33:1D:2E:2D:A8:7A:BA:0E:68:BE:78:B2:AF:F1:6F:5C:47:CA:E4:75
```

## Où coller ces clés

### 1. Google Cloud Console (OAuth & Sign-In)
- Aller sur https://console.cloud.google.com → projet cliclook → APIs & Services → Credentials
- Créer un "OAuth 2.0 Client ID" type Android
- Package name : `com.cliclook.app`
- Coller les deux SHA-256 ci-dessus (un par champ)
- Activer l'API "Google Sign-In"

### 2. Play Console (App Links Verification)
- Play Console → Setup → App integrity → App signing
- Les SHAs sont déjà liés au compte Crispin (App Signing par Google Play)
- Pour le déploiement, ajouter `https://cliclook.app/.well-known/assetlinks.json`
  contenant :
```json
[{
  "relation": ["delegate_permission/common.handle_all_urls"],
  "target": {
    "namespace": "android_app",
    "package_name": "com.cliclook.app",
    "sha256_cert_fingerprints": [
      "9E:C0:E2:78:EC:6D:E1:56:D0:7B:13:AE:16:A0:0B:1B:08:2D:69:5B:6E:2F:D3:4D:84:76:EF:95:55:A5:A1:C4",
      "56:3C:88:04:4E:23:41:79:37:5A:42:F5:33:1D:2E:2D:A8:7A:BA:0E:68:BE:78:B2:AF:F1:6F:5C:47:CA:E4:75"
    ]
  }
}]
```

### 3. Firebase (push notifications futures)
- Console Firebase → cliclook project → Project settings → General → Your apps
- Ajouter une app Android avec package `com.cliclook.app`
- Coller les deux SHA-256
- Télécharger `google-services.json` → placer dans `/app/frontend/`
- Ajouter `"googleServicesFile": "./google-services.json"` dans `app.json` > android

## ⚠️ Sécurité
- **JAMAIS** commiter de clé privée (`.keystore`, `.p12`, etc.) dans le repo.
- Les SHA-256 ci-dessus sont des **empreintes publiques** : leur fuite n'est pas un risque (elles ne permettent ni de signer ni de décrypter).
- La vraie sécurité repose sur le `.keystore` local + l'App Signing géré par Google Play.
