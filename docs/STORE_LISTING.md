# Fiches stores — checklist (#12)

Checklist de conformité et de métadonnées pour App Store (Apple) et Google Play.

## Communs
- [ ] **Politique de confidentialité** hébergée (URL publique) — voir
      `PRIVACY_POLICY_TEMPLATE.md`. Renseigner `EXPO_PUBLIC_PRIVACY_URL`.
- [ ] **Conditions d'utilisation** (URL) — `EXPO_PUBLIC_TERMS_URL`.
- [ ] Email de support — `EXPO_PUBLIC_SUPPORT_EMAIL`.
- [ ] Icône (1024×1024) et captures d'écran (téléphone) en français.
- [ ] Description FR (court + long), mots-clés.
- [ ] Catégorie : Utilitaires / Actualités / Médical-Sécurité (à choisir).
- [ ] Mention claire : « ne remplace pas les services d'urgence » (déjà dans l'app).

## Apple — App Privacy (Nutrition Label)
Déclarer les données collectées et leur usage :
- [ ] **Localisation (précise)** — usage : fonctionnalité de l'app.
- [ ] **Photos/Vidéos** et **Audio** — contenu utilisateur.
- [ ] **Numéro de téléphone** — identifiant / authentification.
- [ ] **Identifiants d'appareil** (push token).
- [ ] **Suppression de compte in-app** : ✅ implémentée (Profil → Supprimer mon compte).

## Google Play — Data Safety
- [ ] Section *Data collected* : localisation, photos, audio, téléphone, push token.
- [ ] *Data is encrypted in transit* : oui.
- [ ] *Users can request data deletion* : oui (in-app + email).
- [ ] Déclaration des permissions sensibles (localisation, micro, caméra).

## Permissions (déjà déclarées dans app.json)
- Localisation (`NSLocationWhenInUse…`, `ACCESS_FINE/COARSE_LOCATION`)
- Caméra (`NSCameraUsageDescription`, `CAMERA`)
- Photos (`NSPhotoLibraryUsageDescription`)
- Microphone (`NSMicrophoneUsageDescription`, `RECORD_AUDIO`)
- Notifications

## Avant soumission
- [ ] Build production EAS testé sur device (voir `DEPLOYMENT.md`).
- [ ] Compte de test fonctionnel (ou Mode Démo documenté pour les évaluateurs).
- [ ] Numéro d'urgence réel configuré (`EXPO_PUBLIC_URGENCE_TEL`).
