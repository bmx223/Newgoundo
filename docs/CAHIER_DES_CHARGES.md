# GOUNDO — Cahier des charges fonctionnel & technique

> Document de référence destiné à présenter l'application à toute personne (ou IA)
> qui doit en comprendre le fonctionnement sans accès au code source.
> Dernière mise à jour : 26 juin 2026.

---

## 1. Présentation générale

**GOUNDO** est une application citoyenne de **signalement d'incidents** pour le
**Mali**. Un citoyen signale un incident (incendie, inondation, accident, panne
d'électricité, problème de sécurité…) depuis son téléphone ; le signalement est
**automatiquement acheminé** vers l'institution compétente (Police, Gendarmerie,
Protection Civile, Garde Nationale, EDM…), où un **agent** le traite depuis un
back-office web. Le citoyen est **tenu informé** de l'avancement (suivi + messages).

L'application est bilingue **français / bambara** et fonctionne **hors-ligne**
(les signalements sont mis en file d'attente et synchronisés au retour du réseau).

### Acteurs
- **Citoyen** : crée et suit ses signalements (application mobile Android).
- **Agent** : traite les signalements de **son** institution (dashboard web).
- **Admin** : voit et traite **tous** les signalements (dashboard web).

---

## 2. Architecture & pile technique

| Composant | Technologie |
|---|---|
| **App mobile** | Expo SDK 54, React Native 0.81, expo-router 6, TypeScript strict |
| **Back-office agent** | Page web statique (HTML/JS), `@supabase/supabase-js` (CDN), Leaflet + OpenStreetMap |
| **Backend** | Supabase : PostgreSQL 17, Auth, Storage, Edge Functions (Deno), RLS, `pg_net` |
| **Auth citoyen** | E-mail OTP (code à usage unique) — e-mails via SMTP **Brevo** |
| **Auth agent** | E-mail + mot de passe |
| **Médias** | `expo-audio` (vocal), `expo-image-picker` (photo), `expo-file-system` (persistance) |
| **Notifications** | `expo-notifications` (push) + table `notifications` (inbox in-app) |
| **Build** | EAS Build (APK Android) |

Principes : aucune clé secrète dans le client (seule la clé **publishable** Supabase
est exposée) ; toute la sécurité repose sur le **Row Level Security (RLS)** côté base.

---

## 3. Application mobile (citoyen)

### 3.1 Authentification
- Connexion par **e-mail** : saisie de l'adresse → réception d'un **code** → saisie du code.
- Option **téléphone** (prévue) et **Mode Démo** (test rapide sans compte, données locales).
- **Garde de navigation** : à l'expiration de la session, l'utilisateur est redirigé
  proprement vers l'écran de connexion.

### 3.2 Accueil
- Salutation personnalisée + **cloche de notifications** avec badge de non-lus.
- **Carte SOS** : accès aux numéros d'urgence officiels du Mali
  (Police **101**, Gendarmerie **111**, Protection Civile **122**, Garde Nationale **145**),
  appel direct via `tel:`.
- Actions rapides (Signaler, Suivi, Actualités).
- Liste des **signalements récents** + bandeau « en attente de synchronisation » si hors-ligne.

### 3.3 Créer un signalement (« Signaler »)
- Choix de la **catégorie** (incendie, inondation, accident, panne, sécurité, autre).
- Choix de la **gravité** (basse / moyenne / haute).
- **Description** texte libre.
- **Photo** (appareil ou galerie) — optionnelle.
- **Message vocal** (enregistrement `expo-audio`, durée max ~90 s, lecture/suppression avant envoi) — optionnel.
- **Géolocalisation GPS** automatique + champ **repère** éditable (l'adresse exacte
  étant peu fiable au Mali, on conserve les coordonnées + un repère saisi par l'utilisateur).
- **Type** déduit automatiquement : `textuelle`, `vocale` ou `combinee`.
- À l'envoi : génération d'un **numéro de suivi** unique + écran de confirmation.

### 3.4 Mode hors-ligne
- Si pas de réseau : le signalement et ses médias sont **copiés dans un stockage
  persistant** et mis en **file d'attente**.
- Au retour du réseau : **synchronisation automatique**, **idempotente** (pas de doublon
  même si une tentative précédente a partiellement échoué).

### 3.5 Suivi des signalements
- Liste des signalements de l'utilisateur avec statut
  (`en cours`, `traité avec succès`, `rejeté`).
- **Écran détail** : catégorie, gravité, description, repère, médias (photo + audio lisibles),
  **timeline** des événements (changements de statut + **messages de l'agent**).

### 3.6 Notifications
- **Boîte de réception** in-app : liste, badge de non-lus, « Tout lire ».
- Un tap sur une notification ouvre le **signalement concerné**.
- **Push** : notification sur l'appareil ; un tap ouvre directement le détail.

### 3.7 Actualités
- Liste d'actualités + écran de détail (communication publique).

### 3.8 Profil & réglages
- **Thème** : clair / sombre / système (persisté).
- **Langue** : français / bambara (persisté).
- Accès au **Suivi** et aux **mentions légales**.
- **Suppression de compte** (conformité stores) : appelle une Edge Function qui
  supprime le compte côté serveur, puis déconnecte.

### 3.9 Transverse
- **Mode sombre** complet (toutes les feuilles de style sont dynamiques).
- **i18n** : français complet, bambara en cours.
- **Error boundary** : écran de repli autonome en cas de crash de rendu.

---

## 4. Back-office agent (dashboard web)

Réservé aux comptes **agent** / **admin** (vérification du rôle à la connexion).
Un fichier statique autonome, branché sur le **même backend Supabase**.

### 4.1 Connexion
- **E-mail + mot de passe**.
- Affiche le **nom** de l'agent (ou son e-mail) + son **institution**.

### 4.2 Liste & triage
- **Liste** des signalements — **filtrée automatiquement par la RLS** :
  un agent ne voit QUE ceux de **son** institution ; un admin voit **tout**.
- **Recherche** : numéro de suivi, mot-clé de la description, repère.
- **Filtres** : statut, catégorie, gravité.
- **Tri par priorité** : gravité **haute en tête**, avec **code couleur**
  (🔴 haute / 🟠 moyenne / 🟢 basse) sur chaque carte.

### 4.3 Statistiques & carte
- **Compteurs** : total / en cours / traités / rejetés.
- **Carte interactive** (Leaflet + OpenStreetMap, sans clé API) : un marqueur par
  signalement géolocalisé, **coloré selon le statut** ; clic = sélection.

### 4.4 Détail d'un signalement
- Catégorie, gravité, date, repère, coordonnées (lien carte), description.
- **Contact du citoyen auteur** (nom / e-mail / téléphone) — accès restreint et
  sécurisé (voir §6).
- **Médias** : photo et audio, via **URLs signées** temporaires (bucket privé).
- **Timeline** de suivi.

### 4.5 Traitement
- **Changer le statut** (`en cours` / `traité avec succès` / `rejeté`) avec une
  **note** facultative → enregistrée dans la timeline + **notifie le citoyen**.
- **Envoyer un message écrit au citoyen** à tout moment (sans changer le statut)
  → apparaît dans sa timeline + **notification** (cloche + inbox).

### 4.6 Pilotage
- Bouton **Actualiser** (recharge sans recharger la page).
- **Export CSV** de la liste courante (respecte les filtres actifs).

---

## 5. Modèle de données (PostgreSQL / Supabase)

| Table | Rôle |
|---|---|
| `profiles` | 1 ligne / utilisateur. Champs clés : `role` (`citizen`/`agent`/`admin`), `institution_id`, `full_name`, `phone_number`, `push_token`, `locale`. |
| `denonciations` | Les signalements : `tracking_number`, `user_id`, `type`, `categorie`, `gravite`, `description`, `repere_local`, `latitude`/`longitude`, `status`, `institution_id`, `media_url`/`media_urls`, `agent_note`. |
| `denonciation_events` | **Timeline** : un événement par changement de statut ou message agent (`status`, `message`). |
| `institutions` | Référentiel : `police`, `gendarmerie`, `protection_civile`, `garde_nationale`, `edm`, `autre`. |
| `categories` | Catégories d'incident + **institution cible** (routage). |
| `notifications` | Boîte de réception citoyen : `titre`, `corps`, `data` (jsonb), `lue`. |
| `actualites` | Actualités publiques. |
| `audit_logs` | Journal d'audit. |
| **Storage** `denonciations` | Bucket des médias (photo/audio), lecture par **URL signée**. |

### Automatismes (triggers & fonctions)
- `handle_new_user` : crée le profil à l'inscription.
- `route_denonciation` : à l'insertion, déduit l'**institution** depuis la catégorie.
- `log_denonciation_status` : écrit la **timeline** à chaque changement de statut
  (et reprend `agent_note` comme message).
- `notify_status_change_webhook` : via `pg_net`, appelle l'Edge Function de notification.
- `denonciation_reporter(uuid)` : renvoie le **contact du citoyen** — uniquement à un
  admin ou à l'agent de l'institution concernée (`SECURITY DEFINER`).
- `agent_send_message(uuid, text)` : enregistre un **message agent → citoyen**
  (timeline + notification), accès restreint de la même façon.

### Edge Functions (Deno)
- `delete-account` : suppression de compte côté serveur (clé `service_role`).
- `notify-status-change` : crée la notification + envoie le push Expo lors d'un
  changement de statut.

---

## 6. Sécurité & confidentialité

- **RLS partout** : un citoyen ne voit/écrit que **ses** données ; un agent que
  celles de **son** institution ; un admin voit tout. Garanti côté base, pas
  seulement par l'interface.
- **Stockage privé** : les médias ne sont accessibles que via **URL signée**
  temporaire, et la lecture est restreinte (citoyen propriétaire, ou agent/admin
  autorisé).
- **Aucune clé secrète dans le client** ; la clé `service_role` ne vit que dans les
  Edge Functions.
- **Contact du citoyen** exposé aux agents via une fonction `SECURITY DEFINER`
  qui vérifie l'autorisation en interne (un agent d'une autre institution n'obtient rien).
- **Conformité** (en cours) : APDP Mali, politique de confidentialité,
  question de l'**anonymat du dénonciateur** (à arbitrer selon l'usage).

---

## 7. Référentiels

- **Statuts** : `en cours`, `traité avec succès`, `rejeté`.
- **Types** : `textuelle`, `vocale`, `combinee`.
- **Gravités** : `basse`, `moyenne`, `haute`.
- **Catégories** : `fire` (incendie), `flood` (inondation), `accident`,
  `power` (panne électrique), `security` (sécurité), `other` (autre).
- **Institutions** : `police`, `gendarmerie`, `protection_civile`,
  `garde_nationale`, `edm`, `autre`.
- **Numéros d'urgence** : Police 101, Gendarmerie 111, Protection Civile 122, Garde Nationale 145.

---

## 8. État d'avancement (juin 2026)

**Opérationnel** : app citoyenne (signalement texte/photo/vocal, hors-ligne, suivi,
notifications, SOS, thème, légal), backend Supabase complet (RLS, routage, Edge
Functions), dashboard agent (triage, carte, statuts, contact citoyen, messagerie
texte agent→citoyen), authentification e-mail via SMTP Brevo, build APK connecté.

**À venir** : hébergement du dashboard en ligne, messagerie bidirectionnelle
(citoyen→agent) et vocale (paliers 2 et 3), traductions bambara natives, rapport
de crash (Sentry), tests E2E, publication Play Store, conformité APDP, passage
sur un domaine `goundo.ml` (e-mails `noreply@`).

---

## 9. Roadmap des évolutions de la messagerie (référence)

- **Palier 1 (fait)** : agent → citoyen, **texte** (timeline + notification).
- **Palier 2** : conversation **à deux sens** (le citoyen répond) — nécessite un
  écran de chat dans l'app + un rebuild.
- **Palier 3** : messages **vocaux** des deux côtés — difficulté principale : la
  compatibilité de format entre l'enregistrement navigateur (agent) et la lecture
  mobile (citoyen).
