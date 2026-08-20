-- Generations cost real money (OpenRouter/Gemini). Until a real payment
-- provider is wired up, this adds a manual credit balance to profiles:
-- new users start with a small free balance, generate-preview checks and
-- deducts from it, and for now an admin tops people up by hand from the
-- Supabase Table Editor (update profiles.balance_cents directly — that
-- runs as postgres and bypasses RLS/grants below).
--
-- balance_cents is in USD cents so it lines up with OpenRouter's own
-- USD-denominated pricing; swap the unit later if a real top-up flow in a
-- different currency gets added.
alter table public.profiles
  add column if not exists balance_cents integer not null default 150;

-- Clients can already update their own profile row (RLS: auth.uid() = id),
-- which would otherwise let anyone hand themselves free credits via a
-- plain PostgREST update. Block that one column; the RPC below is the only
-- sanctioned way to change it, since it runs as the function owner
-- (security definer) rather than as the calling "authenticated" role.
revoke update (balance_cents) on public.profiles from authenticated;

create or replace function public.charge_generation_credit(cost_cents integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  remaining integer;
begin
  update public.profiles
  set balance_cents = balance_cents - cost_cents,
      updated_at = now()
  where id = auth.uid()
    and balance_cents >= cost_cents
  returning balance_cents into remaining;

  if remaining is null then
    raise exception 'insufficient_balance';
  end if;

  return remaining;
end;
$$;

grant execute on function public.charge_generation_credit(integer) to authenticated;
