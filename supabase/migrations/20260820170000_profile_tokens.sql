-- Reframes the per-generation balance as a simple "tokens" currency
-- (1 generation = 1 token) instead of raw USD cents — easier for users to
-- reason about, and decouples the on-screen number from OpenRouter's actual
-- USD pricing. Column privileges from the previous migration (the
-- authenticated-role UPDATE revoke) follow the rename automatically since
-- Postgres tracks grants by column position, not name.
alter table public.profiles rename column balance_cents to balance_tokens;
alter table public.profiles alter column balance_tokens set default 6;

drop function if exists public.charge_generation_credit(integer);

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
