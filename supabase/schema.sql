-- =============================================================================
-- GOUNDO — Schéma de base de données Supabase (PostgreSQL)
-- Application citoyenne de signalement d'incidents (Mali)
--
-- À exécuter dans : Supabase Dashboard > SQL Editor.
-- Idempotent autant que possible (IF NOT EXISTS / CREATE OR REPLACE).
-- =============================================================================

-- Extensions ------------------------------------------------------------------
create extension if not exists "uuid-ossp";

-- =============================================================================
-- ENUMS
-- =============================================================================
do $$ begin
  create type denonciation_type as enum ('textuelle', 'vocale', 'combinee');
exception when duplicate_object then null; end $$;

do $$ begin
  create type denonciation_status as enum ('en cours', 'traité avec succès', 'rejeté');
exception when duplicate_object then null; end $$;

do $$ begin
  create type gravite_level as enum ('faible', 'moyenne', 'haute', 'critique');
exception when duplicate_object then null; end $$;

do $$ begin
  create type actualite_type as enum ('annonce', 'campagne', 'alerte');
exception when duplicate_object then null; end $$;

-- =============================================================================
-- TABLE: profiles  (1-1 avec auth.users)
-- =============================================================================
create table if not exists public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  phone_number text not null,
  full_name    text,
  avatar_url   text,
  push_token   text,
  locale       text not null default 'fr',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- =============================================================================
-- TABLE: categories  (référentiel des types d'incidents)
-- =============================================================================
create table if not exists public.categories (
  id        text primary key,          -- 'fire', 'flood', ...
  label     text not null,
  emoji     text,
  color     text,
  ordre     int not null default 0,
  active    boolean not null default true
);

insert into public.categories (id, label, emoji, color, ordre) values
  ('fire',     'Incendie',   '🔥', '#E53935', 1),
  ('flood',    'Inondation', '🌊', '#3B82F6', 2),
  ('accident', 'Accident',   '🚗', '#F59E0B', 3),
  ('power',    'Panne',      '⚡', '#0F9D58', 4),
  ('security', 'Sécurité',   '🛡️', '#8B5CF6', 5),
  ('vol_vehicule', 'Vol de véhicule', '🚨', '#E53935', 6),
  ('other',    'Autre',      '📂', '#64748B', 9)
on conflict (id) do nothing;

-- =============================================================================
-- TABLE: denonciations  (signalements)
-- =============================================================================
create table if not exists public.denonciations (
  id              uuid primary key default uuid_generate_v4(),
  user_id         uuid references auth.users(id) on delete set null,
  tracking_number text not null unique,
  type            denonciation_type not null default 'textuelle',
  categorie       text references public.categories(id) default 'other',
  gravite         gravite_level not null default 'moyenne',
  description     text,
  media_url       text,                       -- compat. ascendante (média principal)
  media_urls      text[] not null default '{}',
  latitude        double precision,
  longitude       double precision,
  repere_local    text not null default 'Adresse inconnue',
  status          denonciation_status not null default 'en cours',
  agent_assigne   text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists idx_denonciations_user    on public.denonciations(user_id);
create index if not exists idx_denonciations_status  on public.denonciations(status);
create index if not exists idx_denonciations_created on public.denonciations(created_at desc);
create index if not exists idx_denonciations_geo     on public.denonciations(latitude, longitude);

-- =============================================================================
-- TABLE: denonciation_events  (timeline de suivi)
-- =============================================================================
create table if not exists public.denonciation_events (
  id              uuid primary key default uuid_generate_v4(),
  denonciation_id uuid not null references public.denonciations(id) on delete cascade,
  status          denonciation_status not null,
  message         text,
  created_at      timestamptz not null default now()
);
create index if not exists idx_events_denonciation on public.denonciation_events(denonciation_id);

-- =============================================================================
-- TABLE: actualites
-- =============================================================================
create table if not exists public.actualites (
  id         uuid primary key default uuid_generate_v4(),
  titre      text not null,
  contenu    text not null,
  type       actualite_type not null default 'annonce',
  image_url  text,
  date_event timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_actualites_date on public.actualites(date_event desc);

-- =============================================================================
-- TABLE: notifications
-- =============================================================================
create table if not exists public.notifications (
  id         uuid primary key default uuid_generate_v4(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  titre      text not null,
  corps      text,
  data       jsonb not null default '{}',
  lue        boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_notifications_user on public.notifications(user_id, lue);

-- =============================================================================
-- TABLE: audit_logs  (traçabilité)
-- =============================================================================
create table if not exists public.audit_logs (
  id         uuid primary key default uuid_generate_v4(),
  user_id    uuid references auth.users(id) on delete set null,
  action     text not null,
  entity     text,
  entity_id  text,
  metadata   jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- =============================================================================
-- TRIGGERS
-- =============================================================================
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists trg_profiles_updated on public.profiles;
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_denonciations_updated on public.denonciations;
create trigger trg_denonciations_updated before update on public.denonciations
  for each row execute function public.set_updated_at();

-- Création automatique du profil à l'inscription
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- La création du profil ne doit JAMAIS bloquer la création du compte
  -- (sinon : « Database error saving new user »).
  begin
    insert into public.profiles (id, phone_number)
    values (new.id, coalesce(new.phone, ''))
    on conflict (id) do nothing;
  exception when others then
    null;
  end;
  return new;
end $$;

drop trigger if exists trg_on_auth_user_created on auth.users;
create trigger trg_on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Ajout automatique d'un événement de timeline à chaque changement de statut
-- security definer : la timeline est générée par le système, elle doit
-- contourner la RLS de denonciation_events (qui n'autorise que la lecture).
-- Note libre que l'agent attache à un changement de statut (motif, action menée) ;
-- reprise comme message de l'évènement de timeline (donc visible par le citoyen).
alter table public.denonciations add column if not exists agent_note text;

create or replace function public.log_denonciation_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'INSERT') or (new.status is distinct from old.status) then
    insert into public.denonciation_events (denonciation_id, status, message)
    values (new.id, new.status, new.agent_note);
  end if;
  return new;
end $$;

drop trigger if exists trg_denonciation_status on public.denonciations;
create trigger trg_denonciation_status after insert or update on public.denonciations
  for each row execute function public.log_denonciation_status();

-- Durcissement : les fonctions trigger ne doivent pas être appelables via
-- l'API REST/RPC (elles s'exécutent uniquement dans le contexte des triggers).
revoke execute on function public.set_updated_at()         from public, anon, authenticated;
revoke execute on function public.handle_new_user()        from public, anon, authenticated;
revoke execute on function public.log_denonciation_status() from public, anon, authenticated;

-- =============================================================================
-- ROW LEVEL SECURITY
-- =============================================================================
alter table public.profiles            enable row level security;
alter table public.denonciations       enable row level security;
alter table public.denonciation_events enable row level security;
alter table public.actualites          enable row level security;
alter table public.notifications       enable row level security;
alter table public.categories          enable row level security;
alter table public.audit_logs          enable row level security;

-- profiles : chacun ne voit/modifie que le sien
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);
drop policy if exists "profiles_upsert_own" on public.profiles;
create policy "profiles_upsert_own" on public.profiles
  for insert with check (auth.uid() = id);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

-- denonciations : un citoyen ne voit / crée que les siennes
drop policy if exists "denonciations_select_own" on public.denonciations;
create policy "denonciations_select_own" on public.denonciations
  for select using (auth.uid() = user_id);
drop policy if exists "denonciations_insert_own" on public.denonciations;
create policy "denonciations_insert_own" on public.denonciations
  for insert with check (auth.uid() = user_id);
drop policy if exists "denonciations_update_own" on public.denonciations;
create policy "denonciations_update_own" on public.denonciations
  for update using (auth.uid() = user_id);

-- timeline : visible si le signalement parent appartient à l'utilisateur
drop policy if exists "events_select_own" on public.denonciation_events;
create policy "events_select_own" on public.denonciation_events
  for select using (
    exists (
      select 1 from public.denonciations d
      where d.id = denonciation_id and d.user_id = auth.uid()
    )
  );

-- actualités & catégories : lecture publique (authentifiée)
drop policy if exists "actualites_read" on public.actualites;
create policy "actualites_read" on public.actualites
  for select using (auth.role() = 'authenticated');
drop policy if exists "categories_read" on public.categories;
create policy "categories_read" on public.categories
  for select using (true);

-- notifications : chacun les siennes
drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own" on public.notifications
  for select using (auth.uid() = user_id);
drop policy if exists "notifications_insert_own" on public.notifications;
create policy "notifications_insert_own" on public.notifications
  for insert with check (auth.uid() = user_id);
drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own" on public.notifications
  for update using (auth.uid() = user_id);

-- audit_logs : insertion par l'utilisateur, pas de lecture côté client
drop policy if exists "audit_insert_own" on public.audit_logs;
create policy "audit_insert_own" on public.audit_logs
  for insert with check (auth.uid() = user_id);

-- =============================================================================
-- STORAGE : bucket "denonciations" (privé) + politiques
-- =============================================================================
insert into storage.buckets (id, name, public)
values ('denonciations', 'denonciations', false)
on conflict (id) do nothing;

-- Chaque utilisateur n'accède qu'à SES propres médias (owner = auteur de l'upload).
-- (Sinon : un citoyen connecté pourrait lister/lire les médias de tous les autres.)
drop policy if exists "media_insert_own" on storage.objects;
create policy "media_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'denonciations');

-- Volontairement AUCUNE lecture pour le propriétaire une fois le média envoyé :
-- si son téléphone est repris/consulté sans son consentement après l'envoi
-- (ex. par une personne violente ou un proche), rien ne doit pouvoir être
-- rouvert depuis l'app pour montrer ce qui a déjà été signalé. Seuls les
-- agents/admins habilités peuvent relire ces médias (politique "media_read_agent").
drop policy if exists "media_read_own" on storage.objects;

drop policy if exists "media_delete_own" on storage.objects;
create policy "media_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'denonciations' and owner = auth.uid());

-- Agents/admins : lecture des médias des signalements de leur périmètre
-- (le nom du fichier commence par l'UUID — 36 car. — du signalement).
drop policy if exists "media_read_agent" on storage.objects;
create policy "media_read_agent" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'denonciations'
    and exists (
      select 1 from public.denonciations d
      join public.profiles p on p.id = auth.uid()
      where d.id::text = left(storage.objects.name, 36)
        and (p.role = 'admin'
          or (p.role = 'agent' and p.institution_id = d.institution_id)
          or (p.role = 'agent' and d.categorie = 'vol_vehicule'
              and p.institution_id in ('police','gendarmerie')))
    )
  );

-- =============================================================================
-- NOTIFICATIONS PUSH UNIFIÉES
-- La table `notifications` est le point d'entrée unique : toute ligne insérée
-- (message agent, changement de statut…) déclenche un push Expo via l'Edge
-- Function `send-push`. ⚠️ Adapter l'URL à VOTRE projet (https://<ref>.supabase.co).
-- =============================================================================
create extension if not exists pg_net;

-- 1) Push automatique pour CHAQUE notification insérée.
create or replace function public.push_on_notification()
returns trigger language plpgsql security definer set search_path = public, net as $$
begin
  perform net.http_post(
    url := 'https://hnmtrunrlyvphecxixkp.supabase.co/functions/v1/send-push',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := jsonb_build_object('record', to_jsonb(new))
  );
  return new;
end $$;
revoke execute on function public.push_on_notification() from public, anon, authenticated;

drop trigger if exists trg_push_on_notification on public.notifications;
create trigger trg_push_on_notification after insert on public.notifications
  for each row execute function public.push_on_notification();

-- 2) Changement de statut -> insère une notification (qui déclenche le push ci-dessus).
create or replace function public.notify_citizen_status_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_label text;
begin
  if new.status is distinct from old.status and new.user_id is not null then
    v_label := case new.status::text
      when 'en cours' then 'En cours de traitement'
      when 'traité avec succès' then 'Traité avec succès'
      when 'rejeté' then 'Rejeté'
      else new.status::text end;
    insert into public.notifications (user_id, titre, corps, data)
    values (new.user_id, 'Mise à jour de votre signalement',
            new.tracking_number || ' : ' || v_label,
            jsonb_build_object('denonciation_id', new.id, 'status', new.status));
  end if;
  return new;
end $$;
revoke execute on function public.notify_citizen_status_change() from public, anon, authenticated;

drop trigger if exists trg_notify_citizen_status on public.denonciations;
create trigger trg_notify_citizen_status after update on public.denonciations
  for each row execute function public.notify_citizen_status_change();

-- =============================================================================
-- AGENTS & INSTITUTIONS (back-office) — routage des signalements + rôles
-- =============================================================================
create table if not exists public.institutions (
  id text primary key, name text not null, active boolean not null default true
);
insert into public.institutions (id, name) values
  ('police',            'Police Nationale'),
  ('gendarmerie',       'Gendarmerie Nationale'),
  ('protection_civile', 'Protection Civile (Sapeurs-Pompiers)'),
  ('garde_nationale',   'Garde Nationale'),
  ('edm',               'EDM (Énergie du Mali)'),
  ('autre',             'Autre / Non assigné')
on conflict (id) do nothing;

alter table public.institutions enable row level security;
drop policy if exists "institutions_read" on public.institutions;
create policy "institutions_read" on public.institutions for select using (auth.role() = 'authenticated');

-- Routage par catégorie
alter table public.categories add column if not exists institution_id text references public.institutions(id);
update public.categories set institution_id = 'protection_civile' where id in ('fire','flood','accident');
update public.categories set institution_id = 'edm'    where id = 'power';
update public.categories set institution_id = 'police' where id in ('security', 'vol_vehicule');
update public.categories set institution_id = 'autre'  where id = 'other' or institution_id is null;

-- Institution assignée + auto-routage à l'insertion
alter table public.denonciations add column if not exists institution_id text references public.institutions(id);

create or replace function public.route_denonciation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.institution_id is null then
    select c.institution_id into new.institution_id from public.categories c where c.id = new.categorie;
    if new.institution_id is null then new.institution_id := 'autre'; end if;
  end if;
  return new;
end $$;
revoke execute on function public.route_denonciation() from public, anon, authenticated;

drop trigger if exists trg_route_denonciation on public.denonciations;
create trigger trg_route_denonciation before insert on public.denonciations
  for each row execute function public.route_denonciation();

-- Rôles utilisateur (citoyen / agent / admin) + institution de rattachement
do $$ begin create type user_role as enum ('citizen','agent','admin'); exception when duplicate_object then null; end $$;
alter table public.profiles add column if not exists role user_role not null default 'citizen';
alter table public.profiles add column if not exists institution_id text references public.institutions(id);

-- RLS agents : un agent voit/met à jour les signalements de SON institution ;
-- un admin voit tout. (S'ajoute aux policies citoyennes existantes, combinées en OR.)
-- Cas spécial VOL de véhicule : visible par Police ET Gendarmerie (couverture territoriale).
drop policy if exists "denonciations_select_agent" on public.denonciations;
create policy "denonciations_select_agent" on public.denonciations
  for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid()
    and (p.role = 'admin'
      or (p.role = 'agent' and p.institution_id = denonciations.institution_id)
      or (p.role = 'agent' and denonciations.categorie = 'vol_vehicule'
          and p.institution_id in ('police','gendarmerie')))));

drop policy if exists "denonciations_update_agent" on public.denonciations;
create policy "denonciations_update_agent" on public.denonciations
  for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid()
    and (p.role = 'admin'
      or (p.role = 'agent' and p.institution_id = denonciations.institution_id)
      or (p.role = 'agent' and denonciations.categorie = 'vol_vehicule'
          and p.institution_id in ('police','gendarmerie')))));

drop policy if exists "events_select_agent" on public.denonciation_events;
create policy "events_select_agent" on public.denonciation_events
  for select to authenticated
  using (exists (select 1 from public.denonciations d join public.profiles p on p.id = auth.uid()
    where d.id = denonciation_id
      and (p.role = 'admin'
        or (p.role = 'agent' and p.institution_id = d.institution_id)
        or (p.role = 'agent' and d.categorie = 'vol_vehicule'
            and p.institution_id in ('police','gendarmerie')))));

-- Contact du citoyen auteur d'un signalement, exposé au back-office.
-- security definer : lit auth.users (email) + profiles ; l'autorisation est
-- vérifiée DANS la fonction — seul un admin, ou l'agent de l'institution
-- concernée, obtient une ligne. Les autres reçoivent un résultat vide.
create or replace function public.denonciation_reporter(p_denonciation_id uuid)
returns table(email text, phone_number text, full_name text)
language sql security definer set search_path = public as $$
  select u.email::text, p.phone_number, p.full_name
  from public.denonciations d
  join public.profiles me on me.id = auth.uid()
  left join auth.users u on u.id = d.user_id
  left join public.profiles p on p.id = d.user_id
  where d.id = p_denonciation_id
    and (
      me.role = 'admin'
      or (me.role = 'agent' and me.institution_id = d.institution_id)
      or (me.role = 'agent' and d.categorie = 'vol_vehicule'
          and me.institution_id in ('police','gendarmerie'))
    );
$$;
revoke all on function public.denonciation_reporter(uuid) from public, anon;
grant execute on function public.denonciation_reporter(uuid) to authenticated;

-- Messagerie (palier 1) : un agent envoie un message écrit au citoyen à tout
-- moment. Le message est tracé dans la timeline (statut inchangé) ET crée une
-- notification (cloche + inbox). security definer ; autorisation vérifiée dedans.
create or replace function public.agent_send_message(p_denonciation_id uuid, p_message text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_inst  text;
  v_cat   text;
  v_msg   text := nullif(trim(p_message), '');
begin
  if v_msg is null then
    raise exception 'Message vide';
  end if;

  select user_id, institution_id, categorie into v_owner, v_inst, v_cat
  from public.denonciations where id = p_denonciation_id;

  if v_owner is null then
    raise exception 'Signalement introuvable';
  end if;

  if not exists (
    select 1 from public.profiles me
    where me.id = auth.uid()
      and (me.role = 'admin'
        or (me.role = 'agent' and me.institution_id = v_inst)
        or (me.role = 'agent' and v_cat = 'vol_vehicule'
            and me.institution_id in ('police','gendarmerie')))
  ) then
    raise exception 'Non autorise';
  end if;

  insert into public.denonciation_events (denonciation_id, status, message)
  select id, status, v_msg from public.denonciations where id = p_denonciation_id;

  insert into public.notifications (user_id, titre, corps, data, lue)
  values (v_owner, 'Message de votre agent', v_msg,
          jsonb_build_object('denonciation_id', p_denonciation_id, 'type', 'agent_message'),
          false);
end $$;
revoke all on function public.agent_send_message(uuid, text) from public, anon;
grant execute on function public.agent_send_message(uuid, text) to authenticated;

-- =============================================================================
-- MON VÉHICULE — preuves de propriété (contrôles routiers)
-- =============================================================================
create table if not exists public.vehicules (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid not null references public.profiles(id) on delete cascade,
  type_vehicule            text not null default 'moto',  -- moto / tricycle / voiture / autre
  marque                   text not null,                 -- ex. Jakarta, Téliman, Sanili, Katakatani
  modele                   text,                          -- facultatif (souvent inconnu)
  numero_chassis           text,                          -- n° de châssis / cadre
  numero_immatriculation   text,                          -- plaque
  numero_proprietaire      text,                          -- téléphone du propriétaire
  qr_token                 text,                          -- token opaque stocké pour la résolution QR
  qr_payload               text,                          -- payload QR lisible par le scanner
  photo_url                text,                          -- preuve de propriété (bucket privé)
  photo_identite_url       text,                          -- pièce d'identité du propriétaire (facultatif)
  vole                     boolean not null default false, -- déclaré volé ?
  date_vol                 date,
  vol_tracking             text,                          -- n° de suivi du signalement de vol
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
create index if not exists vehicules_user_id_idx on public.vehicules(user_id);

drop trigger if exists trg_vehicules_updated_at on public.vehicules;
create trigger trg_vehicules_updated_at before update on public.vehicules
  for each row execute function public.set_updated_at();

alter table public.vehicules enable row level security;

drop policy if exists "vehicules_select_own" on public.vehicules;
create policy "vehicules_select_own" on public.vehicules
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "vehicules_insert_own" on public.vehicules;
create policy "vehicules_insert_own" on public.vehicules
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "vehicules_update_own" on public.vehicules;
create policy "vehicules_update_own" on public.vehicules
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "vehicules_delete_own" on public.vehicules;
create policy "vehicules_delete_own" on public.vehicules
  for delete to authenticated using (user_id = auth.uid());

-- Bucket PRIVÉ dédié : nommage "{user_id}/..." -> left(name,36) = uid propriétaire.
insert into storage.buckets (id, name, public)
values ('vehicules', 'vehicules', false)
on conflict (id) do nothing;

drop policy if exists "veh_media_insert_own" on storage.objects;
create policy "veh_media_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'vehicules' and (left(name, 36))::uuid = auth.uid());
drop policy if exists "veh_media_read_own" on storage.objects;
create policy "veh_media_read_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'vehicules' and (left(name, 36))::uuid = auth.uid());
drop policy if exists "veh_media_delete_own" on storage.objects;
create policy "veh_media_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'vehicules' and (left(name, 36))::uuid = auth.uid());

-- =============================================================================
-- DEMANDES D'IMMATRICULATION (motos / tricycles) — coût légal 12 000 FCFA
-- =============================================================================
create table if not exists public.demandes_immatriculation (
  id                         uuid primary key default gen_random_uuid(),
  user_id                    uuid not null references public.profiles(id) on delete cascade,
  type_engin                 text not null default 'moto',
  nom                        text not null,
  prenom                     text not null,
  telephone                  text not null,
  adresse                    text not null,
  type_piece_identite        text not null default 'biometrique',  -- biometrique / passeport / permis
  numero_nina                text,  -- carte biométrique : déclaré par le demandeur
  numero_carte               text,  -- carte biométrique : numéro de carte déclaré
  numero_passeport           text,
  date_expiration_passeport  date,
  numero_permis              text,
  categorie_permis           text,
  date_expiration_permis     date,
  piece_identite_url         text,  -- recto (biométrique/permis) ou page unique (passeport)
  piece_identite_verso_url   text,  -- verso (biométrique : zone MRZ ; permis) — non utilisé pour le passeport
  certificat_residence_url   text,
  justificatif_propriete_url text,  -- facture d'achat ou vignette
  dmc_url                    text,  -- Déclaration de Mise en Circulation remplie et signée
  montant                    integer not null default 12000,
  statut                     text not null default 'en attente',
  tracking                   text,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now()
);
alter table public.demandes_immatriculation drop constraint if exists demandes_immat_type_piece_check;
alter table public.demandes_immatriculation add constraint demandes_immat_type_piece_check
  check (type_piece_identite in ('biometrique', 'passeport', 'permis'));
create index if not exists demandes_immat_user_id_idx on public.demandes_immatriculation(user_id);

drop trigger if exists trg_demandes_immat_updated_at on public.demandes_immatriculation;
create trigger trg_demandes_immat_updated_at before update on public.demandes_immatriculation
  for each row execute function public.set_updated_at();

alter table public.demandes_immatriculation enable row level security;

-- Institution dédiée au traitement des demandes d'immatriculation (type DGTT).
insert into public.institutions (id, name) values ('immatriculation', 'Service Immatriculation')
on conflict (id) do nothing;

-- Paiement préalable (Trésor Pay) : une demande n'atteint l'agent qu'une fois payée.
alter table public.demandes_immatriculation add column if not exists statut_paiement text not null default 'en_attente'; -- en_attente / paye / echoue
alter table public.demandes_immatriculation add column if not exists paiement_ref text;
alter table public.demandes_immatriculation add column if not exists paid_at timestamptz;

-- Lecture : demandeur (les siennes), admin (tout), agent service (seulement PAYÉES).
drop policy if exists "demandes_immat_select_own" on public.demandes_immatriculation;
create policy "demandes_immat_select_own" on public.demandes_immatriculation
  for select to authenticated using (
    user_id = auth.uid()
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
    or (statut_paiement = 'paye' and exists (
          select 1 from public.profiles p where p.id = auth.uid()
            and p.role = 'agent' and p.institution_id = 'immatriculation'))
  );
drop policy if exists "demandes_immat_insert_own" on public.demandes_immatriculation;
create policy "demandes_immat_insert_own" on public.demandes_immatriculation
  for insert to authenticated with check (user_id = auth.uid());
-- Traitement (statut) par le service immatriculation / admin.
drop policy if exists "demandes_immat_update_service" on public.demandes_immatriculation;
create policy "demandes_immat_update_service" on public.demandes_immatriculation
  for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid()
    and (p.role = 'admin' or (p.role = 'agent' and p.institution_id = 'immatriculation'))))
  with check (true);
-- Suppression : le demandeur (les siennes) OU le service immatriculation / admin.
drop policy if exists "demandes_immat_delete_own" on public.demandes_immatriculation;
create policy "demandes_immat_delete_own" on public.demandes_immatriculation
  for delete to authenticated using (
    user_id = auth.uid()
    or exists (select 1 from public.profiles p where p.id = auth.uid()
      and (p.role = 'admin' or (p.role = 'agent' and p.institution_id = 'immatriculation')))
  );

-- Notifie le citoyen quand le statut de sa demande change (-> push unifié).
create or replace function public.notify_immat_status_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.statut is distinct from old.statut and new.user_id is not null then
    insert into public.notifications (user_id, titre, corps, data)
    values (new.user_id, 'Demande d''immatriculation',
            coalesce(new.tracking, '') || ' : ' || new.statut,
            jsonb_build_object('type', 'immatriculation', 'demande_id', new.id));
  end if;
  return new;
end $$;
revoke execute on function public.notify_immat_status_change() from public, anon, authenticated;

drop trigger if exists trg_notify_immat_status on public.demandes_immatriculation;
create trigger trg_notify_immat_status after update on public.demandes_immatriculation
  for each row execute function public.notify_immat_status_change();

-- Analyse de fraude (moteur Phase 1) : empreintes des documents, réutilisation,
-- demandeur dupliqué, complétude -> score de risque affiché à l'agent.
-- Les contrôles OCR/forensics (Phase 1b) écriront dans ces mêmes champs.
alter table public.demandes_immatriculation add column if not exists risk_score int;
alter table public.demandes_immatriculation add column if not exists risk_level text;
alter table public.demandes_immatriculation add column if not exists risk_flags jsonb not null default '[]'::jsonb;
alter table public.demandes_immatriculation add column if not exists ai_recommendation text;
alter table public.demandes_immatriculation add column if not exists ai_flags text[] default array[]::text[];
alter table public.demandes_immatriculation add column if not exists doc_hashes jsonb;
alter table public.demandes_immatriculation add column if not exists extracted_data jsonb;  -- OCR/champs (Phase 1b)
alter table public.demandes_immatriculation add column if not exists motif_rejet text;
alter table public.demandes_immatriculation add column if not exists analyzed_at timestamptz;
create index if not exists demandes_immat_dochashes_idx on public.demandes_immatriculation using gin (doc_hashes);

-- VERROU : les champs de décision/paiement/analyse ne sont modifiables ni par le
-- citoyen ni (pour le paiement) par les agents. Seul le système (service_role,
-- appelé par les Edge Functions, auth.uid() null) peut les écrire. Ferme la faille
-- audit du 2026-06-30 : le client pouvait auparavant réécrire sa propre décision
-- (statut/risk_*) après l'analyse et écraser le verdict serveur.
create or replace function public.protect_immat_fields()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_staff boolean;
begin
  -- service_role / Edge Functions : pas de JWT utilisateur -> autorisé
  if auth.uid() is null then return new; end if;

  select exists (
    select 1 from public.profiles p where p.id = auth.uid()
      and (p.role = 'admin' or (p.role = 'agent' and p.institution_id = 'immatriculation'))
  ) into v_staff;

  -- Personne (même staff) ne modifie le paiement via l'API : réservé au système
  -- (webhook paiement-immatriculation, qui applique lui-même le verrou fail-safe).
  if new.statut_paiement is distinct from old.statut_paiement
     or new.paiement_ref is distinct from old.paiement_ref
     or new.paid_at is distinct from old.paid_at then
    raise exception 'PROTECTION: le statut de paiement ne peut être modifié que par le système';
  end if;

  if not v_staff then
    -- Citoyen : ne peut toucher ni à la décision ni aux champs d'analyse.
    if new.statut is distinct from old.statut
       or new.motif_rejet is distinct from old.motif_rejet
       or new.risk_score is distinct from old.risk_score
       or new.risk_level is distinct from old.risk_level
       or new.risk_flags is distinct from old.risk_flags
       or new.doc_hashes is distinct from old.doc_hashes
       or new.extracted_data is distinct from old.extracted_data
       or new.ai_recommendation is distinct from old.ai_recommendation
       or new.ai_flags is distinct from old.ai_flags
       or new.analyzed_at is distinct from old.analyzed_at then
      raise exception 'PROTECTION: modification de champs réservés au traitement';
    end if;
  end if;

  return new;
end $$;
revoke execute on function public.protect_immat_fields() from public, anon, authenticated;

drop trigger if exists trg_protect_immat_fields on public.demandes_immatriculation;
create trigger trg_protect_immat_fields before update on public.demandes_immatriculation
  for each row execute function public.protect_immat_fields();

-- Déclenche l'Edge Function `analyze-immatriculation` quand les documents sont déposés.
create or replace function public.trigger_immat_analysis()
returns trigger language plpgsql security definer set search_path = public, net as $$
begin
  if new.analyzed_at is null
     and new.dmc_url is not null
     and new.piece_identite_url is not null
     and new.piece_identite_verso_url is not null then
    perform net.http_post(
      url := 'https://hnmtrunrlyvphecxixkp.supabase.co/functions/v1/analyze-immatriculation',
      headers := '{"Content-Type":"application/json"}'::jsonb,
      body := jsonb_build_object('demande_id', new.id)
    );
  end if;
  return new;
end $$;
revoke execute on function public.trigger_immat_analysis() from public, anon, authenticated;

drop trigger if exists trg_immat_analysis on public.demandes_immatriculation;
create trigger trg_immat_analysis after insert or update on public.demandes_immatriculation
  for each row execute function public.trigger_immat_analysis();

-- Table dédiée aux empreintes de documents pour l'anti-spam et la déduplication.
create table if not exists public.document_hashes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  image_hash text not null,
  document_type text not null check (document_type in ('identite', 'facture')),
  created_at timestamptz not null default now(),
  constraint document_hashes_image_hash_unique unique (image_hash)
);

create index if not exists document_hashes_user_id_idx on public.document_hashes(user_id);
create index if not exists document_hashes_document_type_idx on public.document_hashes(document_type);

alter table public.document_hashes enable row level security;

drop policy if exists "document_hashes_select_own_or_admin" on public.document_hashes;
create policy "document_hashes_select_own_or_admin" on public.document_hashes
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

drop policy if exists "document_hashes_insert_own" on public.document_hashes;
create policy "document_hashes_insert_own" on public.document_hashes
  for insert to authenticated
  with check (user_id = auth.uid());

-- Une seule demande d'immatriculation ACTIVE par personne (compte) — une
-- demande rejetée ne compte pas : le citoyen peut corriger et resoumettre.
-- Exception temporaire : le compte de test (à retirer en production).
create or replace function public.enforce_one_immat_demande()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_test uuid;
begin
  select id into v_test from auth.users where email = 'diosaoretra2@gmail.com';
  if new.user_id is distinct from v_test
     and exists (
       select 1 from public.demandes_immatriculation
       where user_id = new.user_id and statut not ilike 'rejet%'
     ) then
    raise exception 'Vous avez déjà une demande d''immatriculation en cours.';
  end if;
  return new;
end $$;
revoke execute on function public.enforce_one_immat_demande() from public, anon, authenticated;

drop trigger if exists trg_one_immat_demande on public.demandes_immatriculation;
create trigger trg_one_immat_demande before insert on public.demandes_immatriculation
  for each row execute function public.enforce_one_immat_demande();

-- Bucket PRIVÉ dédié aux documents (sensibles) : nommage "{user_id}/...".
insert into storage.buckets (id, name, public)
values ('immatriculation', 'immatriculation', false)
on conflict (id) do nothing;

drop policy if exists "immat_insert_own" on storage.objects;
create policy "immat_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'immatriculation' and (left(name, 36))::uuid = auth.uid());
drop policy if exists "immat_read_own" on storage.objects;
create policy "immat_read_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'immatriculation' and (left(name, 36))::uuid = auth.uid());
-- Lecture des documents par le service immatriculation / admin (traitement).
drop policy if exists "immat_read_service" on storage.objects;
create policy "immat_read_service" on storage.objects
  for select to authenticated
  using (bucket_id = 'immatriculation' and exists (
    select 1 from public.profiles p where p.id = auth.uid()
      and (p.role = 'admin' or (p.role = 'agent' and p.institution_id = 'immatriculation'))
  ));
-- Suppression des documents : le propriétaire OU le service immatriculation / admin
-- (pour supprimer proprement une demande sans laisser de fichiers orphelins).
drop policy if exists "immat_delete_own" on storage.objects;
create policy "immat_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'immatriculation' and (
    (left(name, 36))::uuid = auth.uid()
    or exists (select 1 from public.profiles p where p.id = auth.uid()
      and (p.role = 'admin' or (p.role = 'agent' and p.institution_id = 'immatriculation')))
  ));
