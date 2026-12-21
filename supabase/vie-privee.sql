-- Budget du foyer : comptes et dépenses perso privés
-- Chacun voit le commun et ses propres données ; rien de perso de l'autre (revenus, comptes, charges, dépenses, banques reliées).
-- À coller dans Supabase › SQL Editor › Run. Sans danger si on le relance.

-- 1. propriétaire de chaque donnée : null = commun, sinon 'quentin' ou 'juliette'
alter table public.docs add column if not exists owner text;
alter table public.docs drop constraint if exists docs_owner_check;
alter table public.docs add constraint docs_owner_check check (owner is null or owner in ('quentin','juliette'));

create or replace function public.my_person(hid uuid)
returns text language sql stable security definer set search_path = public as $$
  select m.person from public.household_members m where m.household_id = hid and m.user_id = auth.uid();
$$;

-- 2. règles : on lit, modifie et supprime le commun et ce qui est à soi ; on peut confier une donnée à l'autre (elle disparaît alors pour soi)
drop policy if exists "membres : lire" on public.docs;
create policy "membres : lire" on public.docs
  for select to authenticated using (public.is_member(household_id) and (owner is null or owner = public.my_person(household_id)));
drop policy if exists "membres : ajouter" on public.docs;
create policy "membres : ajouter" on public.docs
  for insert to authenticated with check (public.is_member(household_id));
drop policy if exists "membres : modifier" on public.docs;
create policy "membres : modifier" on public.docs
  for update to authenticated using (public.is_member(household_id) and (owner is null or owner = public.my_person(household_id)))
  with check (public.is_member(household_id));
drop policy if exists "membres : supprimer" on public.docs;
create policy "membres : supprimer" on public.docs
  for delete to authenticated using (public.is_member(household_id) and (owner is null or owner = public.my_person(household_id)));

-- 3. mise à jour partielle avec propriétaire
drop function if exists public.doc_update(uuid,text,text,jsonb);
-- confier une donnée visible à l'autre personne (ou la rendre commune)
create or replace function public.doc_give(p_household uuid, p_collection text, p_id text, p_owner text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member(p_household) then raise exception 'not_member'; end if;
  if p_owner is not null and p_owner not in ('quentin','juliette') then raise exception 'bad_owner'; end if;
  update docs set owner = p_owner
   where household_id = p_household and collection = p_collection and id = p_id
     and (owner is null or owner = public.my_person(p_household));
end $$;
revoke all on function public.doc_give(uuid,text,text,text) from public, anon;
grant execute on function public.doc_give(uuid,text,text,text) to authenticated;

create or replace function public.doc_update(p_household uuid, p_collection text, p_id text, p_patch jsonb, p_owner text)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare res jsonb; n int; me text := public.my_person(p_household); eff text;
begin
  -- écrit d'abord comme une donnée à soi, puis la confie à l'autre si besoin
  eff := case when p_owner is null or p_owner = me then p_owner else me end;
  update docs set data = jsonb_deep_merge(data, p_patch), owner = eff
   where household_id = p_household and collection = p_collection and id = p_id;
  get diagnostics n = row_count;
  if n = 0 then
    insert into docs (household_id, collection, id, data, owner) values (p_household, p_collection, p_id, p_patch, eff)
    on conflict (household_id, collection, id) do update set data = jsonb_deep_merge(docs.data, excluded.data), owner = excluded.owner;
  end if;
  if eff is distinct from p_owner then perform public.doc_give(p_household, p_collection, p_id, p_owner); end if;
  select d.data into res from docs d where d.household_id = p_household and d.collection = p_collection and d.id = p_id;
  return res;
end $$;
revoke all on function public.doc_update(uuid,text,text,jsonb,text) from public, anon;
grant execute on function public.doc_update(uuid,text,text,jsonb,text) to authenticated;

-- 4. données existantes : chaque ligne reçoit son propriétaire
update public.docs set owner = case
    when collection in ('expenses','recurring','goals') then case when data->>'payer' in ('quentin','juliette') then data->>'payer' end
    when collection = 'accounts' then case when data->>'owner' in ('quentin','juliette') then data->>'owner'
                                           when data->>'owner' = 'commun' or data->>'kind' = 'joint' then null else 'quentin' end
    else owner end
 where collection in ('expenses','recurring','goals','accounts');

-- mois : revenus, salaire détecté, charges perso et prélèvements perso vont dans une fiche privée « 2026-12~quentin »
do $$
declare r record; p text; w text; priv jsonb; payer_of jsonb;
begin
  for r in select household_id, id, data from public.docs where collection = 'months' and id not like '%~%' loop
    select coalesce(jsonb_object_agg(d.id, d.data->>'payer'), '{}'::jsonb) into payer_of
      from public.docs d where d.household_id = r.household_id and d.collection = 'recurring';
    foreach p in array array['quentin','juliette'] loop
      w := case p when 'quentin' then 'q' else 'j' end;
      priv := jsonb_strip_nulls(jsonb_build_object(
        'rev',   case when r.data->'rev' ? w then jsonb_build_object(w, r.data->'rev'->w) end,
        'inc',   case when r.data->'inc' ? w then jsonb_build_object(w, r.data->'inc'->w) end,
        'items', (select jsonb_agg(jsonb_build_object('name', i->'name', 'cat', i->'cat', 'c', 0,
                                     'q', case when w = 'q' then i->'q' else to_jsonb(0) end,
                                     'j', case when w = 'j' then i->'j' else to_jsonb(0) end))
                    from jsonb_array_elements(case when jsonb_typeof(r.data->'items') = 'array' then r.data->'items' else '[]'::jsonb end) i
                   where coalesce((i->>w)::numeric, 0) > 0),
        'paid',  (select jsonb_object_agg(e.key, e.value || jsonb_build_object('o', p))
                    from jsonb_each(case when jsonb_typeof(r.data->'paid') = 'object' then r.data->'paid' else '{}'::jsonb end) e
                   where coalesce(e.value->>'o', payer_of->>e.key) = p)));
      if priv <> '{}'::jsonb then
        insert into public.docs (household_id, collection, id, data, owner)
        values (r.household_id, 'months', r.id || '~' || p, priv, p)
        on conflict (household_id, collection, id) do update set data = public.jsonb_deep_merge(docs.data, excluded.data), owner = excluded.owner;
      end if;
    end loop;
    update public.docs set data = (r.data - 'rev' - 'inc' - 'items' - 'paid')
        || case when jsonb_typeof(r.data->'items') = 'array' then jsonb_build_object('items', coalesce((
             select jsonb_agg(jsonb_build_object('name', i->'name', 'cat', i->'cat', 'c', i->'c', 'q', 0, 'j', 0))
               from jsonb_array_elements(r.data->'items') i where coalesce((i->>'c')::numeric, 0) > 0), '[]'::jsonb)) else '{}'::jsonb end
        || case when jsonb_typeof(r.data->'paid') = 'object' then jsonb_build_object('paid', coalesce((
             select jsonb_object_agg(e.key, e.value) from jsonb_each(r.data->'paid') e
              where coalesce(e.value->>'o', payer_of->>e.key, 'commun') not in ('quentin','juliette')), '{}'::jsonb)) else '{}'::jsonb end
     where household_id = r.household_id and collection = 'months' and id = r.id;
  end loop;
end $$;
update public.docs set owner = split_part(id, '~', 2) where collection in ('months','settings') and id like '%~%';
-- libellé du salaire : réglage perso
update public.docs set data = data - 'salaryKey' where collection = 'settings' and id = 'main' and data ? 'salaryKey';

-- 5. banques reliées : chacun ne voit et ne synchronise que les siennes
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'bank_links') then
    alter table public.bank_links drop constraint if exists bank_links_household_id_acct_key_key;
    if not exists (select 1 from pg_constraint where conname = 'bank_links_owner_key') then
      alter table public.bank_links add constraint bank_links_owner_key unique (household_id, created_by, acct_key);
    end if;
    drop policy if exists "membres : lire les banques" on public.bank_links;
    drop policy if exists "membres : ajouter une banque" on public.bank_links;
    drop policy if exists "membres : modifier une banque" on public.bank_links;
    drop policy if exists "membres : supprimer une banque" on public.bank_links;
    create policy "membres : lire les banques" on public.bank_links
      for select to authenticated using (public.is_member(household_id) and created_by = auth.uid());
    create policy "membres : ajouter une banque" on public.bank_links
      for insert to authenticated with check (public.is_member(household_id) and created_by = auth.uid());
    create policy "membres : modifier une banque" on public.bank_links
      for update to authenticated using (public.is_member(household_id) and created_by = auth.uid()) with check (created_by = auth.uid());
    create policy "membres : supprimer une banque" on public.bank_links
      for delete to authenticated using (public.is_member(household_id) and created_by = auth.uid());
  end if;
end $$;
