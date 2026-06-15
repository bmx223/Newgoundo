# GOUNDO — Guide de déploiement

Ce guide couvre la mise en production : backend Supabase (#1), variables
d'environnement, et builds EAS (#4). Les commandes se lancent dans
PowerShell, depuis la racine du projet (`C:\Users\USER\GOUNDO`).

---

## 1. Backend Supabase (#1)

### 1.1 Créer le projet
1. Créez un compte sur https://supabase.com et un **New project**.
2. Notez le mot de passe de la base (généré à la création).
3. Région : choisissez la plus proche du Mali (ex. `eu-west` / `eu-central`).

### 1.2 Exécuter le schéma
1. Dans le dashboard Supabase : **SQL Editor → New query**.
2. Ouvrez `supabase/schema.sql` (dans ce dépôt), copiez tout le contenu.
3. Collez dans l'éditeur et cliquez **Run**.
   - Le script est idempotent : tables, RLS, triggers, bucket `denonciations`
     (privé), catégories de référence.
4. Vérifiez **Table Editor** : les tables `profiles`, `denonciations`,
   `denonciation_events`, `actualites`, `notifications`, `categories`,
   `audit_logs` doivent apparaître.

### 1.3 Activer l'authentification par téléphone (OTP SMS)
1. **Authentication → Providers → Phone** : activez.
2. Configurez un **fournisseur SMS** (Twilio, MessageBird, Vonage…).
   - ⚠️ **Point critique Mali** : vérifiez que le fournisseur livre bien les SMS
     vers les préfixes **+223** et estimez le coût par SMS (souvent le vrai
     goulot d'étranglement du lancement).
3. Pour les tests sans coût SMS : l'app garde un **Mode Démo** (stockage local,
   sans Supabase). Le vrai parcours OTP nécessite le provider configuré.

### 1.4 Récupérer les clés
1. **Project Settings → API**.
2. Copiez **Project URL** et la clé **anon / public**.
   - La clé `anon` est publique par conception (protégée par les RLS).
   - ❌ Ne mettez **jamais** la clé `service_role` dans l'app.

---

## 2. Variables d'environnement

1. Copiez `.env.example` en `.env` :
   ```powershell
   Copy-Item .env.example .env
   ```
2. Renseignez vos valeurs dans `.env` :
   ```
   EXPO_PUBLIC_SUPABASE_URL=https://VOTRE-PROJET.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=VOTRE_CLE_ANON
   EXPO_PUBLIC_URGENCE_TEL=+223XXXXXXXX
   ```
3. `.env` est déjà dans `.gitignore` — il ne sera jamais commité.
4. Dès que ces valeurs sont valides, l'app quitte automatiquement le Mode Démo
   (voir `lib/supabase.ts` → `isSupabaseConfigured`).

> Pour les builds EAS, ces variables doivent aussi être fournies côté EAS :
> soit via un fichier `.env` lu au build, soit via des **EAS secrets** :
> ```powershell
> eas secret:create --name EXPO_PUBLIC_SUPABASE_URL --value "https://..."
> eas secret:create --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "..."
> eas secret:create --name EXPO_PUBLIC_URGENCE_TEL --value "+223..."
> ```

---

## 3. Builds EAS (#4)

### 3.1 Pré-requis
```powershell
npm install -g eas-cli
eas login
```

### 3.2 Initialiser le projet EAS
```powershell
eas init
```
Cela crée le **projet EAS** et écrit son `projectId` dans `app.json`
(`expo.extra.eas.projectId`). Ce `projectId` est **requis** pour les
notifications push (voir `lib/notifications.ts`).

> `eas.json` est déjà présent dans le dépôt avec trois profils :
> `development`, `preview` (APK interne), `production`.

### 3.3 Lancer un build
- **APK de test (interne, Android)** :
  ```powershell
  eas build --profile preview --platform android
  ```
- **Build de production** :
  ```powershell
  eas build --profile production --platform android
  eas build --profile production --platform ios
  ```

### 3.4 Tester sur appareil
Installez l'APK `preview` sur un téléphone Android pour valider ce qui ne peut
pas l'être en environnement de dev :
- enregistrement et lecture du **message vocal**,
- **upload** photo/audio vers Supabase Storage,
- réception de l'**OTP SMS**,
- notifications.

---

## 3bis. Edge Functions

### Suppression de compte (#10 — requis par Apple/Google)
La fonction `supabase/functions/delete-account` supprime le compte de
l'utilisateur authentifié (privilèges admin).

```powershell
# Pré-requis : Supabase CLI installé et projet lié (supabase link)
supabase functions deploy delete-account
```

- Aucun secret à configurer : `SUPABASE_URL`, `SUPABASE_ANON_KEY` et
  `SUPABASE_SERVICE_ROLE_KEY` sont injectés automatiquement par la plateforme.
- Côté app, le bouton **Profil → Supprimer mon compte** appelle cette fonction
  puis déconnecte l'utilisateur. En Mode Démo, il efface les données locales.

### Notifications de changement de statut (#8)
La fonction `supabase/functions/notify-status-change` envoie une notification
push (Expo) + une notification in-app quand le statut d'un signalement change.

1. Déployer la fonction :
   ```powershell
   supabase functions deploy notify-status-change
   ```
2. Créer un **Database Webhook** (Dashboard → Database → Webhooks) :
   - Table : `public.denonciations`
   - Événement : **UPDATE**
   - Type : **Supabase Edge Function** → `notify-status-change`
3. (Optionnel, recommandé) Authentifier le webhook :
   ```powershell
   supabase secrets set WEBHOOK_SECRET=une-valeur-secrete
   ```
   puis ajoutez l'en-tête `x-webhook-secret: une-valeur-secrete` dans la config
   du webhook.

> Côté app : le token push est déjà enregistré à la connexion
> (`registerForPushNotificationsAsync` → `profiles.push_token`). Un appui sur la
> notification ouvre le détail du signalement. Le push réel nécessite un build
> EAS avec `projectId` (section 3) — il ne fonctionne pas dans Expo Go.

---

## 4. Ordre recommandé

1. Supabase (schéma + auth + clés) → `.env`.
2. `eas init` (génère le `projectId`).
3. `eas build --profile preview` → test sur device.
4. Finaliser les Edge Functions : notifications push (#8) et suppression de
   compte (#10).
5. Conformité stores (#12) : politique de confidentialité, Data Safety / App
   Privacy, captures, descriptions.
