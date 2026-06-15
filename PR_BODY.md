## Résumé
Cette PR fiabilise le socle, ajoute le **signalement vocal** de bout en bout,
l'écran de **détail/suivi**, et durcit l'app (auth, erreurs, UX, i18n).
`tsc` clean et 36/36 tests à chaque commit (27 → 36).

## Corrections P0 (média & hors-ligne)
- **#2** Upload média : fin du `getPublicUrl` cassé sur bucket privé → stockage du chemin + `getMediaSignedUrl` (URL signée à l'affichage).
- **#3** Persistance des médias en file hors-ligne (`lib/mediaStore.ts`, expo-file-system) — plus de perte si le cache est purgé.
- **#17** Resync idempotente : plus de doublon/blocage si l'upload échoue après l'insert.

## Signalement vocal (#5–#7)
- `expo-audio` (remplace `expo-av` déprécié) + permissions micro.
- Composant `VoiceRecorder` (enregistrement, minuteur, auto-stop 90 s, ré-écoute, suppression).
- Upload audio + `media_urls[]`, type `vocale`/`combinee`, intégration file hors-ligne.

## Parcours de signalement
- **#9** Écran de détail `denonciation/[id]` : timeline, photo (URL signée), lecteur audio, localisation.
- **#11** Écran de confirmation post-envoi avec n° de suivi copiable (expo-clipboard).

## Robustesse
- **#13** État d'auth centralisé (`AuthProvider`) + garde de navigation : une session expirée renvoie proprement vers l'auth.
- **#16** Error boundary global (écran de repli au lieu d'un écran blanc).

## UX
- **#15** Bouton SOS flottant global, source unique des catégories (`lib/categories.ts`), cibles tactiles agrandies.
- **#14** Fondation i18n (`LocaleProvider`/`useTranslation`, expo-localization) — FR complet, bascule FR/BM, bambara en repli (à traduire par un natif).

## Vérification
- `npm run typecheck` ✅ · `npm test` → 36/36 ✅
- Non testé sur appareil réel (micro/upload nécessitent un build natif — dépend de #1 Supabase et #4 EAS).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
