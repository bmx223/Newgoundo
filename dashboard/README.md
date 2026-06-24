# GOUNDO — Dashboard Agents (back-office)

Interface web de **traitement des signalements**, réservée aux agents des
institutions (Police, Gendarmerie, Protection Civile, Garde Nationale, EDM).
Branchée sur le **même backend Supabase** que l'app citoyenne.

## Ce qu'elle fait (Milestone 1)
- Connexion **agent par e-mail + mot de passe**
- **Liste** des signalements de l'institution de l'agent (filtrée automatiquement par la RLS)
- **Détail** : catégorie, gravité, description, repère, coordonnées (lien carte), timeline de suivi
- **Changer le statut** (en cours / traité / rejeté) → déclenche la **notification au citoyen**
- Filtres par statut · déconnexion

> ℹ️ Un agent ne voit QUE les signalements de **son** institution ; un `admin` voit tout. C'est garanti côté base (RLS), pas seulement par l'interface.

## Utilisation
C'est un fichier statique autonome (aucun build). Trois options :
1. **Local** : ouvrir `dashboard/index.html` dans un navigateur (ou via le panneau de prévisualisation).
2. **Servir** : `npx serve dashboard` puis ouvrir l'URL affichée.
3. **Héberger** : déposer `index.html` sur n'importe quel hébergeur statique (ou, pour la souveraineté, un serveur de l'administration).

La clé Supabase intégrée est la clé **publique** (`publishable`) — sans danger côté client ; la sécurité réelle est assurée par la RLS.

## Créer un compte agent
1. Dans **Supabase → Authentication → Providers**, vérifier que **Email** est activé et que *"Confirm email"* est désactivé (ou que vous gérez la confirmation).
2. Dans **Supabase → Authentication → Users → Add user**, créer le compte avec l'e-mail et un mot de passe (≥ 6 caractères).
3. Attribuer le rôle + l'institution dans le SQL Editor :
```sql
update public.profiles
set role = 'agent', institution_id = 'protection_civile'
where id = (select id from auth.users where email = 'agent@exemple.com');
```
Institutions disponibles : `police`, `gendarmerie`, `protection_civile`, `garde_nationale`, `edm`, `autre`.
Pour un super-admin (voit tout) : `set role = 'admin'`.

## Inclus
- **Statistiques** (total / en cours / traités / rejetés) en en-tête.
- **Carte interactive** (Leaflet + OpenStreetMap, sans clé API) : un marqueur par signalement géolocalisé ; clic = sélection.

## Cible production
Migration vers une vraie app **Next.js** (auth SSO, multi-rôles, stats avancées,
export) — ce fichier statique valide le workflow (pilote).
