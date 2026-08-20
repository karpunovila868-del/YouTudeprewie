create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	insert into public.profiles (id, email, full_name, avatar_url)
	values (
		new.id,
		coalesce(new.email, ''),
		coalesce(new.raw_user_meta_data ->> 'full_name', ''),
		new.raw_user_meta_data ->> 'avatar_url'
	)
	on conflict (id) do update
		set email = excluded.email,
				full_name = coalesce(nullif(excluded.full_name, ''), public.profiles.full_name),
				avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url),
				updated_at = now();

	return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
drop trigger if exists on_auth_user_updated on auth.users;

create trigger on_auth_user_created
after insert on auth.users
for each row
execute function public.handle_new_user();