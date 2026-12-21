-- Budget du foyer : retour de la banque quand il arrive dans Safari au lieu de l'appli de l'écran d'accueil.
-- La page Safari dépose la réponse de la banque ici ; l'appli la reprend (et l'efface) quand on y revient.
-- Le code déposé ne sert à rien seul : seule la fonction « bank », avec la clé privée Enable Banking, peut l'utiliser.
-- À coller dans Supabase › SQL Editor › Run. Sans danger si on le relance.

create table if not exists public.bank_returns (
  state text primary key,
  code text,
  error text,
  created_at timestamptz not null default now()
);
alter table public.bank_returns enable row level security;
-- aucune règle : la table ne se lit et ne s'écrit que par les deux fonctions ci-dessous
revoke all on public.bank_returns from anon, authenticated;

create or replace function public.bank_put_return(p_state text, p_code text, p_error text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_state is null or length(p_state) < 20 or length(p_state) > 100
     or length(coalesce(p_code, '')) > 4000 or length(coalesce(p_error, '')) > 500
     or (p_code is null and p_error is null) then
    raise exception 'bad_return';
  end if;
  delete from public.bank_returns where created_at < now() - interval '1 hour';
  insert into public.bank_returns(state, code, error) values (p_state, p_code, p_error)
  on conflict (state) do nothing;
end $$;

create or replace function public.bank_take_return(p_state text)
returns table(code text, error text) language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  return query
    delete from public.bank_returns r
    where r.state = p_state and r.created_at > now() - interval '1 hour'
    returning r.code, r.error;
end $$;

revoke all on function public.bank_put_return(text, text, text) from public;
grant execute on function public.bank_put_return(text, text, text) to anon, authenticated;
revoke all on function public.bank_take_return(text) from public;
grant execute on function public.bank_take_return(text) to authenticated;
