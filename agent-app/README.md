# GOUNDO Agent App

Application de lecture de QR pour les agents de contrôle.

## Accès

L'edge function `resolve-vehicule-qr` est réservée aux comptes dont le profil
a `role = 'agent'` ou `role = 'admin'` (table `profiles`, projet Supabase
principal). Un compte `citizen` classique se connecte mais reçoit une erreur
403 lors du scan.

Pour habiliter un agent : créer/mettre à jour sa ligne dans `profiles` avec
`role = 'agent'` (Supabase Studio ou SQL), avec le même e-mail que celui
utilisé pour se connecter dans cette app.

## Étapes

1. Copier `.env.example` (ou créer `.env`) avec `EXPO_PUBLIC_SUPABASE_URL` et
   `EXPO_PUBLIC_SUPABASE_ANON_KEY` du projet Supabase GOUNDO.
2. Installer les dépendances : `npm install`
3. Lancer l'application : `npx expo start`
4. Se connecter avec l'e-mail d'un compte agent (code de vérification envoyé
   par e-mail), puis scanner le QR d'un véhicule.
