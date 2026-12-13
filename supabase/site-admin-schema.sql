-- FANTA CASTRONUOVO - Pannello ADMIN sito ufficiale
-- Tabelle contenuti + RLS + bucket immagini. Lettura pubblica dei contenuti
-- pubblicati, scrittura riservata agli utenti in site_admin_users.

create table if not exists public.site_admin_users (
  user_id uuid primary key,
  username text not null unique,
  created_at timestamptz not null default now()
);

create or replace function public.is_site_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.site_admin_users where user_id = auth.uid()
  );
$$;

create table if not exists public.site_comunicati (
  id text primary key,
  numero integer,
  label text not null default 'COMUNICATO UFFICIALE',
  data date not null,
  titolo text not null,
  indice text not null default '',
  brief jsonb not null default '[]'::jsonb,
  body_html text not null default '',
  published boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.site_giornali (
  id text primary key,
  tipo text not null check (tipo in ('campionato','torneo')),
  numero integer,
  giornata text not null default '',
  data date,
  titolo text not null,
  sottotitolo text not null default '',
  autore text,
  lead text not null default '',
  intro_html text not null default '',
  immagine text not null default '',
  cover_home text not null default '',
  home_title text not null default '',
  results jsonb not null default '[]'::jsonb,
  reports jsonb not null default '[]'::jsonb,
  standings jsonb not null default '[]'::jsonb,
  verdict_title text not null default '',
  verdict_html text not null default '',
  published boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Autore dell'edizione (firma sul sito, obbligatorio alla pubblicazione dal pannello)
alter table public.site_giornali add column if not exists autore text;

create table if not exists public.site_updates (
  id text primary key,
  data date not null,
  tag text not null default 'Comunicato',
  titolo text not null,
  href text not null default '#',
  published boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.site_sections (
  key text primary key,
  titolo text not null default '',
  html text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.site_admin_users enable row level security;
alter table public.site_comunicati enable row level security;
alter table public.site_giornali enable row level security;
alter table public.site_updates enable row level security;
alter table public.site_sections enable row level security;

-- site_admin_users: ognuno vede solo la propria riga (per verificare il ruolo)
drop policy if exists site_admin_users_select_own on public.site_admin_users;
create policy site_admin_users_select_own on public.site_admin_users
  for select to authenticated using (user_id = auth.uid());

-- Contenuti: lettura pubblica se pubblicati (o se site admin), scrittura solo site admin
do $$
declare t text;
begin
  foreach t in array array['site_comunicati','site_giornali','site_updates'] loop
    execute format('drop policy if exists %I on public.%I', t||'_select', t);
    execute format('create policy %I on public.%I for select to anon, authenticated using (published or public.is_site_admin())', t||'_select', t);
    execute format('drop policy if exists %I on public.%I', t||'_insert', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_site_admin())', t||'_insert', t);
    execute format('drop policy if exists %I on public.%I', t||'_update', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_site_admin()) with check (public.is_site_admin())', t||'_update', t);
    execute format('drop policy if exists %I on public.%I', t||'_delete', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_site_admin())', t||'_delete', t);
  end loop;
end $$;

drop policy if exists site_sections_select on public.site_sections;
create policy site_sections_select on public.site_sections
  for select to anon, authenticated using (true);
drop policy if exists site_sections_insert on public.site_sections;
create policy site_sections_insert on public.site_sections
  for insert to authenticated with check (public.is_site_admin());
drop policy if exists site_sections_update on public.site_sections;
create policy site_sections_update on public.site_sections
  for update to authenticated using (public.is_site_admin()) with check (public.is_site_admin());
drop policy if exists site_sections_delete on public.site_sections;
create policy site_sections_delete on public.site_sections
  for delete to authenticated using (public.is_site_admin());

grant select on public.site_comunicati, public.site_giornali, public.site_updates, public.site_sections to anon, authenticated;
grant insert, update, delete on public.site_comunicati, public.site_giornali, public.site_updates, public.site_sections to authenticated;
grant select on public.site_admin_users to authenticated;
grant select, insert, update, delete on public.site_admin_users, public.site_comunicati, public.site_giornali, public.site_updates, public.site_sections to service_role;
grant execute on function public.is_site_admin() to anon, authenticated;

-- Bucket pubblico per le copertine del giornale
insert into storage.buckets (id, name, public)
values ('site-media', 'site-media', true)
on conflict (id) do update set public = true;

drop policy if exists site_media_select on storage.objects;
create policy site_media_select on storage.objects
  for select to anon, authenticated using (bucket_id = 'site-media');
drop policy if exists site_media_insert on storage.objects;
create policy site_media_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'site-media' and public.is_site_admin());
drop policy if exists site_media_update on storage.objects;
create policy site_media_update on storage.objects
  for update to authenticated using (bucket_id = 'site-media' and public.is_site_admin())
  with check (bucket_id = 'site-media' and public.is_site_admin());
drop policy if exists site_media_delete on storage.objects;
create policy site_media_delete on storage.objects
  for delete to authenticated using (bucket_id = 'site-media' and public.is_site_admin());

-- Registro attività: solo pubblicazioni/modifiche/eliminazioni (niente accessi).
-- Nome admin dichiarato al momento dell'azione. Lettura/scrittura solo site admin.
create table if not exists public.site_activity_logs (
  id bigserial primary key,
  admin_name text not null,
  action text not null,
  section text not null default '',
  detail text not null default '',
  created_at timestamptz not null default now()
);

alter table public.site_activity_logs enable row level security;

drop policy if exists site_activity_logs_select on public.site_activity_logs;
create policy site_activity_logs_select on public.site_activity_logs
  for select to authenticated using (public.is_site_admin());
drop policy if exists site_activity_logs_insert on public.site_activity_logs;
create policy site_activity_logs_insert on public.site_activity_logs
  for insert to authenticated with check (public.is_site_admin());

revoke all on public.site_activity_logs from anon;
grant select, insert on public.site_activity_logs to authenticated;
grant usage, select on sequence public.site_activity_logs_id_seq to authenticated;
grant select, insert, update, delete on public.site_activity_logs to service_role;
grant usage, select on sequence public.site_activity_logs_id_seq to service_role;
