-- Budget du foyer : banques reliées en direct (Enable Banking)
-- À coller dans Supabase › SQL Editor › Run. Sans danger si on le relance.

create table if not exists public.bank_links (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  aspsp_name text not null,
  aspsp_country text not null default 'FR',
  session_id text not null,
  account_uid text not null,
  acct_key text not null,      -- empreinte stable du compte (même compte d'un accord à l'autre)
  acct_no text,                -- numéro de compte (pour reconnaître le compte de l'appli)
  label text,
  iban_tail text,
  currency text,
  account_id text,            -- compte de l'appli associé (null = pas encore choisi, "-" = ignoré)
  valid_until timestamptz,
  last_sync timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (household_id, acct_key)
);

alter table public.bank_links enable row level security;

drop policy if exists "membres : lire les banques" on public.bank_links;
drop policy if exists "membres : ajouter une banque" on public.bank_links;
drop policy if exists "membres : modifier une banque" on public.bank_links;
drop policy if exists "membres : supprimer une banque" on public.bank_links;
create policy "membres : lire les banques" on public.bank_links
  for select to authenticated using (public.is_member(household_id));
create policy "membres : ajouter une banque" on public.bank_links
  for insert to authenticated with check (public.is_member(household_id));
create policy "membres : modifier une banque" on public.bank_links
  for update to authenticated using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy "membres : supprimer une banque" on public.bank_links
  for delete to authenticated using (public.is_member(household_id));

revoke all on public.bank_links from anon, authenticated;
grant select, insert, update, delete on public.bank_links to authenticated;
