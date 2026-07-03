# GOUNDO — Cahier des charges du projet

> État complet du projet : ce qui est **réalisé** et ce qui **reste à faire**.
> Application citoyenne de sécurité publique pour le **Mali** (Expo + Supabase).
> Dernière mise à jour : 3 juillet 2026.

---

## 1. Présentation
**GOUNDO** réunit trois usages dans un même écosystème :
1. **Signalement d'incidents** par les citoyens (incendie, accident, sécurité…), routés vers l'institution compétente.
2. **Registre des véhicules** (motos / tricycles) + **signalement de vol** diffusé aux forces de l'ordre.
3. **Demande d'immatriculation** en ligne (motos / tricycles) avec paiement et contrôle anti-fraude.

Acteurs : **Citoyen** (app mobile), **Agent** d'institution (back-office web), **Admin** (supervision).

## 2. Architecture & pile technique
| Composant | Technologie |
|---|---|
| App mobile | Expo SDK 54, React Native 0.81, expo-router 6, TypeScript strict |
| Back-office | Page web statique (HTML/JS), supabase-js, Leaflet/OpenStreetMap |
| Backend | Supabase : PostgreSQL 17, Auth, Storage, Edge Functions (Deno), RLS, pg_net |
| Auth citoyen | E-mail OTP (code) — envoi via **SMTP Brevo** |
| Auth agent | E-mail + mot de passe |
| Médias/docs | expo-image-picker, expo-document-picker, expo-audio, expo-file-system |
| Notifications | expo-notifications (push) + table `notifications` (inbox) |
| Build | EAS Build (APK Android), variables publiques injectées |

Sécurité de principe : seule la clé **publishable** est exposée ; tout est protégé par la **RLS**.

---

## 3. RÉALISÉ ✅

### 3.1 Application citoyenne
- **Authentification** e-mail (code OTP via Brevo), mode démo, garde de navigation.
- **Accueil** : salutation, **cloche de notifications** (non-lus), carte **SOS**, actions rapides (Signaler · Suivi · Actualités · Mes Véhicules), signalements récents, devise nationale.
- **Signaler** : catégorie, gravité, description, **photo** (compressée), **message vocal**, **GPS** + repère éditable.
- **Hors-ligne** : file d'attente persistante + **resynchronisation automatique idempotente**.
- **Suivi** : liste + détail (timeline, médias, **messages de l'agent**).
- **Notifications** : boîte de réception (non-lus, « tout lire »), **push** + ouverture du détail au tap.
- **Actualités** : onglets de catégories façon Play Store (Toutes / Officielles / Alertes / Campagnes / Annonces) ; **actualités officielles du Ministère affichées en natif** (analyse du site, cartes GOUNDO) + lecture d'article en mode lecture.
- **Profil** : thème clair/sombre/auto, langue FR/BM, suppression de compte, accès Suivi & Mes Véhicules.
- **SOS** : numéros d'urgence officiels du Mali. **Mentions légales**.
- **Barre de navigation Material 3** (indicateur pilule animé), mode sombre complet, error boundary.

### 3.2 Mes Véhicules (motos / tricycles)
- **Enregistrement** : type (moto/tricycle/voiture/autre), marque (Jakarta, Téliman…), modèle, **n° de châssis/cadre**, plaque, **n° du propriétaire**, **photo de preuve** + **pièce d'identité** (facultative).
- **Édition / suppression**, **carte de contrôle** (VIN + plaque en grand, **lisible hors-ligne**).
- **Signaler le vol** : récit des faits → pièce d'identité → diffusion **Police + Gendarmerie** (devient un signalement) ; badge **VOLÉ**.

### 3.3 Demande d'immatriculation
- **Mes demandes** : liste des demandes du citoyen avec **statut de traitement** et **statut de paiement** + bouton **Payer 12 000 FCFA**.
- **Formulaire** : note 12 000 FCFA, infos demandeur, **5 documents** (pièce d'identité **recto + verso**, certificat de résidence, justificatif de propriété, **DMC**) — PDF/PNG/JPG, ≤ 5 Mo, **modèle DMC** téléchargeable.
- **Guide de capture** : schémas illustrés (recto/verso carte, vignette) intégrés au bouton de capture + guide plein écran avec exemples ✓/✗ (public peu lettré), **recadrage natif** après la prise de photo.
- **Contrôle qualité à la capture** : refus des photos illisibles (résolution/taille).
- **Une seule demande par personne** (compte de test exempté, temporaire).
- **Paiement préalable** : une demande n'atteint l'agent qu'une fois **payée** (gating en place, connecteur Trésor Pay à brancher).
- **Popup de résultat honnête** : le message affiché après l'envoi reflète le vrai statut (rejetée ou en attente), plus jamais l'invitation à payer une demande refusée.

### 3.4 Back-office agent (dashboard web)
- **Connexion** e-mail + mot de passe, réservé agents/admin.
- **Signalements** : liste filtrée par institution (RLS), **recherche**, filtres (statut/catégorie/gravité), **tri par priorité**, **carte** (marqueurs colorés), **statistiques**, **export CSV** ; détail (médias, **contact du citoyen**, timeline) ; **changement de statut + note** ; **messagerie agent → citoyen**.
- **Immatriculations** : vue dédiée (Service Immatriculation), liste + filtres, détail (infos, **documents** recto/verso en URL signées, **bandeau de risque automatique**, **statut de paiement**), **valider / rejeter / supprimer**.

### 3.5 Backend & sécurité
- **RLS partout** ; institutions + **routage automatique** par catégorie ; vol → Police + Gendarmerie.
- **Notifications push unifiées** : toute notification (statut, message agent, immatriculation) déclenche un push.
- **Moteur anti-fraude immatriculation (Phase 1)** : empreintes SHA-256 + **hash perceptuel** (quasi-doublon photo), **détection de réutilisation** de document entre comptes, téléphone partagé, complétude → **score de risque** affiché à l'agent.
- **Moteur anti-fraude Phase 1b — DÉPLOYÉ ET OPÉRATIONNEL** (service Python/FastAPI hébergé sur VPS, connecté à `analyze-immatriculation`) :
  - OCR (Tesseract) sur les 5 documents, netteté (Laplacien), falsification (ELA).
  - Validation carte NINA **et** CEDEAO (les deux formats en circulation), tolérante au bruit OCR.
  - **Lecture de la zone MRZ** (verso, via PassportEye) : chiffres de contrôle, croisement du nom recto ↔ verso ↔ nom déclaré.
  - Décision déterministe (REJECT/REVIEW/APPROVE) + motifs de rejet explicites pour l'agent.
  - Fail-safe : service indisponible ou non configuré ⇒ paiement bloqué côté serveur (jamais d'acceptation implicite).
  - Durci par des tests réels (vraie carte biométrique) : 5 faux rejets corrigés en conditions réelles.
- **Auth e-mail via SMTP Brevo** (plus de plafond, code à la place du lien — modèles « Confirm signup » et « Magic Link » alignés).
- **Durcissement** : fonctions trigger non exposées, advisor de sécurité corrigé, `protect_immat_fields` empêche toute écriture citoyenne sur les champs de décision/paiement, `paiement-immatriculation` refuse le paiement d'une demande rejetée/non analysée/en échec de vérification.
- Edge Functions : `delete-account`, `send-push`, `analyze-immatriculation`, `paiement-immatriculation`.
- Service d'inférence : `inference-service/` (Docker, déployable sur VPS ou Render) — voir `inference-service/README.md`.

---

## 4. RESTE À FAIRE 🚧

### Priorité 1 — Lancement & accès réel
- **🔴 Connecteur Trésor Pay** : étape de paiement dans l'app + webhook de confirmation réel — *nécessite la doc API de Trésor Pay*.
- **🔴 Notifications agent** : prévenir l'agent d'un nouveau dossier (temps réel Supabase Realtime **+** e-mail) — *non fait*.
- **🟠 Hébergement du dashboard** en ligne (Netlify/Vercel) — actuellement local.
- **🟠 Rebuild APK** (quota EAS) + **pousser les commits** sur GitHub.
- **🟠 Retirer l'exception** du compte de test (immatriculation) avant production.

### Priorité 2 — Anti-fraude avancée (au-delà de la Phase 1b déjà déployée)
- **Anti-réphoto** : détecter une photo d'écran (moiré) plutôt qu'un vrai document physique.
- **Face-match + liveness** : comparer le visage sur la carte à un selfie du demandeur.
- **VPS Phase 1b** : actuellement sur un tier gratuit/personnel — prévoir un hébergement dédié avant montée en charge réelle (le service tourne bien mais partage la machine avec d'autres usages).

### Priorité 3 — Qualité & conformité
- **Traductions bambara** complètes (i18n).
- **Sentry** (rapport de crash) · **tests E2E** du parcours critique.
- **Vrais paramètres** : numéro d'urgence réel, URL du modèle DMC officiel.
- **Conformité APDP Mali** (données personnelles, rétention, anonymat) + politique de confidentialité.
- **Publication Play Store** (fiche, captures, signature) + **dossier de présentation** aux autorités.
- **Migration dashboard en Next.js** (SSO, stats avancées, multi-rôles) pour la production.

---

## 5. Référentiels
- **Statuts signalement** : `en cours`, `traité avec succès`, `rejeté`.
- **Statuts immatriculation** : traitement (`en attente`/`en cours`/`validée`/`rejetée`) · paiement (`en_attente`/`paye`/`echoue`).
- **Gravités** : basse, moyenne, haute (critique).
- **Catégories** : `fire`, `flood`, `accident`, `power`, `security`, `vol_vehicule`, `other`.
- **Institutions** : `police`, `gendarmerie`, `protection_civile`, `garde_nationale`, `edm`, `immatriculation`, `autre`.
- **Numéros d'urgence** : Police 101 · Gendarmerie 111 · Protection Civile 122 · Garde Nationale 145.
- **Coût immatriculation** : 12 000 FCFA.

## 6. Documents liés
- `docs/PHASE1B_INFERENCE_SERVICE.md` — contrat du service anti-fraude documentaire.
- `docs/PAIEMENT_TRESOR_PAY.md` — intégration du paiement.
- `supabase/schema.sql` — schéma complet (tables, RLS, triggers, fonctions).
- `dashboard/README.md` — back-office agent.
