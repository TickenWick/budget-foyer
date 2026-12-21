-- Budget du foyer : double vérification obligatoire (code à 6 chiffres)
-- À coller dans Supabase › SQL Editor › Run, APRÈS avoir activé le code dans l'appli (sinon l'appli n'affiche plus les données).
-- Sans danger si on le relance.

-- double vérification obligatoire : la session doit avoir passé le code à 6 chiffres (niveau « aal2 »)
create or replace function public.aal2()
returns boolean language sql stable as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

create or replace function public.is_member(hid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.aal2() and exists (select 1 from public.household_members m where m.household_id = hid and m.user_id = auth.uid());
$$;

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
