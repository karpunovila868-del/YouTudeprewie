-- Idempotent fix for "column profiles.balance_tokens does not exist".
-- Safe to run regardless of whether the balance_cents -> balance_tokens
-- rename migration ever actually reached this database, and safe to
-- re-run if it partially applied.

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'balance_tokens'
  ) then
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles' and column_name = 'balance_cents'
    ) then
      alter table public.profiles rename column balance_cents to balance_tokens;
    else
      alter table public.profiles add column balance_tokens integer not null default 6;
    end if;
  end if;
end $$;

alter table public.profiles alter column balance_tokens set default 6;
alter table public.profiles alter column balance_tokens set not null;

revoke update (balance_tokens) on public.profiles from authenticated;

drop function if exists public.charge_generation_credit(integer);
drop function if exists public.charge_generation_tokens(integer);

create or replace function public.charge_generation_tokens(cost_tokens integer default 1)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  remaining integer;
begin
  update public.profiles
  set balance_tokens = balance_tokens - cost_tokens,
      updated_at = now()
  where id = auth.uid()
    and balance_tokens >= cost_tokens
  returning balance_tokens into remaining;

  if remaining is null then
    raise exception 'insufficient_balance';
  end if;

  return remaining;
end;
$$;

grant execute on function public.charge_generation_tokens(integer) to authenticated;
