-- =====================================================================
--  Budget du foyer : schéma Supabase
--  À coller en une fois dans Supabase › SQL Editor › New query › Run.
--  Le script peut être relancé sans risque (il ne supprime aucune donnée).
-- =====================================================================
--
--  Principe
--  • Une seule « famille » (household), qui a au plus 2 membres.
--  • Le premier compte qui se connecte crée la famille. Ensuite, seule
--    une adresse invitée depuis l'écran Réglages peut la rejoindre.
--  • Toutes les données de l'appli sont dans la table docs, rangées par
--    collection (recurring, accounts, months, expenses, goals, settings),
--    comme dans l'appli d'origine. Chaque ligne = un document JSON.
--  • RLS : un utilisateur ne voit et ne modifie que les lignes de SA
--    famille. Sans connexion (clé anon seule), on ne voit rien.
-- ---------------------------------------------------------------------

create extension if not exists pgcrypto;

-- ---------- tables ----------
create table if not exists public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'Foyer',
  created_at  timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  person       text not null check (person in ('quentin','juliette')),
  email        text,
  created_at   timestamptz not null default now(),
  primary key (household_id, user_id),
  unique (user_id),
  unique (household_id, person)
);

create table if not exists public.household_invites (
  household_id uuid not null references public.households(id) on delete cascade,
  email        text not null,
  person       text not null check (person in ('quentin','juliette')),
  invited_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  primary key (household_id, email)
);

create table if not exists public.docs (
  household_id uuid not null references public.households(id) on delete cascade,
  collection   text not null check (collection in ('recurring','accounts','months','expenses','goals','settings')),
  id           text not null check (length(id) between 1 and 200),
  data         jsonb not null default '{}'::jsonb,
  seq          bigserial,
  updated_at   timestamptz not null default now(),
  updated_by   uuid default auth.uid(),
  primary key (household_id, collection, id)
);
create index if not exists docs_household_seq on public.docs (household_id, collection, seq);

-- ---------- fonctions utilitaires ----------
-- appartenance à la famille (security definer : évite la récursion des règles RLS)
-- double vérification obligatoire : la session doit avoir passé le code à 6 chiffres (niveau « aal2 »)
create or replace function public.aal2()
returns boolean language sql stable as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

create or replace function public.is_member(hid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.aal2() and exists (select 1 from public.household_members m where m.household_id = hid and m.user_id = auth.uid());
$$;

-- fusion profonde de deux objets JSON (même comportement que update() dans l'appli d'origine :
-- les sous-objets sont fusionnés, les tableaux et les valeurs simples sont remplacés)
create or replace function public.jsonb_deep_merge(a jsonb, b jsonb)
returns jsonb language sql immutable as $$
  select case
    when jsonb_typeof(a) = 'object' and jsonb_typeof(b) = 'object' then
      coalesce((
        select jsonb_object_agg(k,
          case when a ? k and b ? k then public.jsonb_deep_merge(a -> k, b -> k)
               when b ? k then b -> k
               else a -> k end)
        from (select jsonb_object_keys(a) as k union select jsonb_object_keys(b)) s
      ), '{}'::jsonb)
    else b
  end;
$$;

-- horodatage automatique
create or replace function public.docs_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists docs_touch on public.docs;
create trigger docs_touch before update on public.docs for each row execute function public.docs_touch();

-- ---------- RLS ----------
alter table public.households        enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;
alter table public.docs              enable row level security;

drop policy if exists "membres : voir la famille" on public.households;
create policy "membres : voir la famille" on public.households
  for select to authenticated using (public.is_member(id));

drop policy if exists "membres : voir les membres" on public.household_members;
create policy "membres : voir les membres" on public.household_members
  for select to authenticated using (public.is_member(household_id));

drop policy if exists "membres : voir les invitations" on public.household_invites;
create policy "membres : voir les invitations" on public.household_invites
  for select to authenticated using (public.is_member(household_id));
drop policy if exists "membres : retirer une invitation" on public.household_invites;
create policy "membres : retirer une invitation" on public.household_invites
  for delete to authenticated using (public.is_member(household_id));

drop policy if exists "membres : lire" on public.docs;
create policy "membres : lire" on public.docs
  for select to authenticated using (public.is_member(household_id));
drop policy if exists "membres : ajouter" on public.docs;
create policy "membres : ajouter" on public.docs
  for insert to authenticated with check (public.is_member(household_id));
drop policy if exists "membres : modifier" on public.docs;
create policy "membres : modifier" on public.docs
  for update to authenticated using (public.is_member(household_id)) with check (public.is_member(household_id));
drop policy if exists "membres : supprimer" on public.docs;
create policy "membres : supprimer" on public.docs
  for delete to authenticated using (public.is_member(household_id));

-- aucun accès pour le rôle anon (visiteur non connecté) ; les membres connectés n'ont que les droits utiles
revoke all on public.households, public.household_members, public.household_invites, public.docs from anon, authenticated;
grant select on public.households, public.household_members to authenticated;
grant select, delete on public.household_invites to authenticated;
grant select, insert, update, delete on public.docs to authenticated;
grant usage, select on sequence public.docs_seq_seq to authenticated;

-- ---------- fonctions appelées par l'appli ----------
-- connexion : renvoie la famille de l'utilisateur ; la crée (1er compte) ou accepte une invitation
create or replace function public.bootstrap(p_person text default null)
returns table (household_id uuid, person text)
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  mail text := lower(coalesce(auth.jwt() ->> 'email', ''));
  hid uuid; who text;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not public.aal2() then raise exception 'mfa_required'; end if;

  select m.household_id, m.person into hid, who from household_members m where m.user_id = uid;
  if hid is not null then return query select hid, who; return; end if;

  -- invitation en attente pour cette adresse
  select i.household_id, i.person into hid, who from household_invites i where lower(i.email) = mail limit 1;
  if hid is not null then
    if (select count(*) from household_members m where m.household_id = hid) >= 2 then
      raise exception 'household_full';
    end if;
    insert into household_members (household_id, user_id, person, email) values (hid, uid, who, mail);
    delete from household_invites i where i.household_id = hid and lower(i.email) = mail;
    return query select hid, who; return;
  end if;

  -- une seule famille possible : seul le tout premier compte peut la créer
  if exists (select 1 from households) then raise exception 'not_invited'; end if;
  if p_person is null or p_person not in ('quentin','juliette') then raise exception 'need_person'; end if;
  insert into households (name) values ('Quentin & Juliette') returning id into hid;
  insert into household_members (household_id, user_id, person, email) values (hid, uid, p_person, mail);
  return query select hid, p_person;
end $$;

-- invitation du second membre (il reçoit automatiquement l'autre prénom)
create or replace function public.invite_member(p_email text)
returns text language plpgsql security definer set search_path = public as $$
declare hid uuid; me text; other text; mail text := lower(trim(p_email));
begin
  if not public.aal2() then raise exception 'mfa_required'; end if;
  select m.household_id, m.person into hid, me from household_members m where m.user_id = auth.uid();
  if hid is null then raise exception 'not_member'; end if;
  if mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email'; end if;
  if (select count(*) from household_members m where m.household_id = hid) >= 2 then raise exception 'household_full'; end if;
  other := case when me = 'quentin' then 'juliette' else 'quentin' end;
  delete from household_invites i where i.household_id = hid;
  insert into household_invites (household_id, email, person, invited_by) values (hid, mail, other, auth.uid());
  return other;
end $$;

-- modification partielle d'un document (fusion profonde côté serveur, sans écraser
-- ce que l'autre téléphone vient de modifier sur un autre champ)
create or replace function public.doc_update(p_household uuid, p_collection text, p_id text, p_patch jsonb)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare res jsonb;
begin
  update docs set data = jsonb_deep_merge(data, p_patch)
   where household_id = p_household and collection = p_collection and id = p_id
   returning data into res;
  if res is null then
    insert into docs (household_id, collection, id, data) values (p_household, p_collection, p_id, p_patch)
    on conflict (household_id, collection, id) do update set data = jsonb_deep_merge(docs.data, excluded.data)
    returning data into res;
  end if;
  return res;
end $$;

revoke all on function public.bootstrap(text), public.invite_member(text), public.doc_update(uuid,text,text,jsonb) from public, anon;
grant execute on function public.bootstrap(text), public.invite_member(text), public.doc_update(uuid,text,text,jsonb) to authenticated;

-- ---------- temps réel ----------
alter table public.docs replica identity full;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'docs') then
    alter publication supabase_realtime add table public.docs;
  end if;
end $$;
