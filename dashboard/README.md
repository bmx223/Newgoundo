# GOUNDO — Dashboard Agents (back-office)

Interface web de **traitement des signalements**, réservée aux agents des
institutions (Police, Gendarmerie, Protection Civile, Garde Nationale, EDM).
Branchée sur le **même backend Supabase** que l'app citoyenne.

## Ce qu'elle fait (Milestone 1)
- Connexion **agent par e-mail** (OTP)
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
1. La personne se connecte **une fois** via le dashboard (ou l'app) avec son e-mail → son profil est créé.
2. Un admin lui attribue le rôle + l'institution (Supabase → SQL Editor) :
```sql
update public.profiles
set role = 'agent', institution_id = 'protection_civile'
where id = (select id from auth.users where email = 'agent@exemple.com');
```
Institutions disponibles : `police`, `gendarmerie`, `protection_civile`, `garde_nationale`, `edm`, `autre`.
Pour un super-admin (voit tout) : `set role = 'admin'`.

## Limites actuelles / suite
- **Médias** (photo/audio) non affichés pour les agents : le stockage est cloisonné au propriétaire (citoyen). À ajouter via une politique de stockage agent ou un accès serveur (service_role).
- **Carte** : pour l'instant un lien Google Maps ; carte interactive à venir.
- **Cible production** : migration vers une vraie app **Next.js** (auth SSO, statistiques, multi-rôles) — ce fichier statique valide le workflow (pilote).
