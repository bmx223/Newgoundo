# feat: production foundation — vocal, dark mode, SOS, notifications & hardening

## Résumé
Cette PR fait passer GOUNDO d'un squelette MVP à une application **prête pour
les tests sur appareil** : nouvelle fonctionnalité de **signalement vocal**,
**mode sombre** complet, **menu SOS** avec les numéros d'urgence officiels du
Mali, notifications de suivi, suppression de compte conforme, plus de nombreuses
corrections de fond. `tsc` clean et **37/37 tests** à chaque commit (27 → 37).

---

## 🎙️ Signalement vocal (nouvelle fonctionnalité)
- `expo-audio` (remplace `expo-av` déprécié) + permissions micro.
- Composant `VoiceRecorder` : enregistrement, minuteur, arrêt auto à 90 s,
  ré-écoute, suppression.
- Upload audio + champ `media_urls[]` ; type `vocale` / `combinee` ; intégration
  complète à la file d'attente hors-ligne et à la resynchronisation.

## 🚨 Urgence (numéros officiels du Mali)
- Menu SOS partagé (bottom-sheet thématisé) : Police **101**, Gendarmerie **111**,
  Protection Civile **122**, Garde Nationale **145** — appel direct au choix.
- Ouvert depuis les 3 points d'entrée : bouton flottant global, carte d'accueil,
  écran légal.

## 🌙 Mode sombre
- Thème dynamique clair/sombre (palettes + typographie thématisables,
  `ThemeProvider`/`useTheme` suivant le système).
- Bascule manuelle dans Profil (Auto / Clair / Sombre), persistée.
- Tous les écrans et composants migrés ; StatusBar et fond dynamiques.

## 🔔 Notifications & suivi
- Edge Function `notify-status-change` : push Expo + notification in-app au
  changement de statut (via Database Webhook). Appui → ouvre le détail.
- Écran de **détail** d'un signalement : timeline, photo (URL signée), lecteur
  audio, localisation.
- Écran de **détail d'actualité** (« Lire la suite » fonctionnel).
- Écran de **confirmation** post-envoi avec numéro de suivi copiable.

## 🔐 Robustesse & conformité
- Correctif média : fin du `getPublicUrl` cassé sur bucket privé → chemin +
  URL signée à l'affichage.
- Persistance des médias en file hors-ligne (plus de perte si cache purgé).
- Resynchronisation **idempotente** (plus de doublon/blocage).
- État d'auth centralisé + garde de navigation (session expirée → retour auth).
- **Error boundary** global (écran de repli au lieu d'un écran blanc).
- **Suppression de compte** in-app (Edge Function `delete-account`) — requis Apple/Google.

## 🎨 UX & identité
- Navigation à **4 onglets** (Accueil · Actualités · Signaler · Profil) ; Suivi
  déplacé dans le Profil.
- **Emblème de la République du Mali** sur l'accueil + devise nationale.
- Correctif safe-area Android (barre d'onglets ne chevauche plus la barre système).
- Bouton SOS global, cibles tactiles agrandies, source unique des catégories.
- Fondation **i18n** (FR complet, bascule FR/Bambara, repli automatique).
- Écran « À propos & mentions légales » (avertissement urgence, données collectées).

## ⚙️ Déploiement
- `eas.json` (profils development/preview/production).
- `docs/DEPLOYMENT.md`, `docs/PRIVACY_POLICY_TEMPLATE.md`, `docs/STORE_LISTING.md`.

---

## Reste à finaliser (hors code / accès requis)
- Projet Supabase + fournisseur SMS (+223) ; `eas init` (génère le `projectId`).
- Déploiement des Edge Functions ; build EAS pour tester vocal/upload/push réels.
- Politique de confidentialité à faire relire ; traductions bambara natives ;
  Sentry (DSN) ; tests E2E.

## Vérification
- `npm run typecheck` ✅ · `npm test` → 37/37 ✅
- Non testé sur appareil réel (micro/upload/push nécessitent un build natif).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
