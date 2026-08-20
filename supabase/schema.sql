create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.albums (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  album_id uuid references public.albums(id) on delete set null,
  image_url text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  prompt text not null,
  source_photo_url text,
  result_image_url text,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

create table if not exists public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  generation_id uuid not null references public.generations(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, generation_id)
);

create table if not exists public.preview_references (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  image_url text not null,
  category text,
  created_at timestamptz not null default now()
);

insert into storage.buckets (id, name, public)
values ('photos', 'photos', false), ('generations', 'generations', false)
on conflict (id) do update set public = excluded.public;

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
execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.albums enable row level security;
alter table public.photos enable row level security;
alter table public.generations enable row level security;
alter table public.favorites enable row level security;
alter table public.preview_references enable row level security;

drop policy if exists "Profiles are viewable by owner" on public.profiles;
create policy "Profiles are viewable by owner"
on public.profiles
for select
using (auth.uid() = id);

drop policy if exists "Profiles can be inserted by owner" on public.profiles;
create policy "Profiles can be inserted by owner"
on public.profiles
for insert
with check (auth.uid() = id);

drop policy if exists "Profiles can be updated by owner" on public.profiles;
create policy "Profiles can be updated by owner"
on public.profiles
for update
using (auth.uid() = id)
with check (auth.uid() = id);

drop policy if exists "Albums are viewable by owner" on public.albums;
create policy "Albums are viewable by owner"
on public.albums
for select
using (auth.uid() = user_id);

drop policy if exists "Albums can be created by owner" on public.albums;
create policy "Albums can be created by owner"
on public.albums
for insert
with check (auth.uid() = user_id);

drop policy if exists "Albums can be updated by owner" on public.albums;
create policy "Albums can be updated by owner"
on public.albums
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Albums can be deleted by owner" on public.albums;
create policy "Albums can be deleted by owner"
on public.albums
for delete
using (auth.uid() = user_id);

drop policy if exists "Photos are viewable by owner" on public.photos;
create policy "Photos are viewable by owner"
on public.photos
for select
using (auth.uid() = user_id);

drop policy if exists "Photos can be created by owner" on public.photos;
create policy "Photos can be created by owner"
on public.photos
for insert
with check (auth.uid() = user_id);

drop policy if exists "Photos can be deleted by owner" on public.photos;
create policy "Photos can be deleted by owner"
on public.photos
for delete
using (auth.uid() = user_id);

drop policy if exists "Generations are viewable by owner" on public.generations;
create policy "Generations are viewable by owner"
on public.generations
for select
using (auth.uid() = user_id);

drop policy if exists "Generations can be created by owner" on public.generations;
create policy "Generations can be created by owner"
on public.generations
for insert
with check (auth.uid() = user_id);

drop policy if exists "Generations can be updated by owner" on public.generations;
create policy "Generations can be updated by owner"
on public.generations
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Generations can be deleted by owner" on public.generations;
create policy "Generations can be deleted by owner"
on public.generations
for delete
using (auth.uid() = user_id);

drop policy if exists "Favorites are viewable by owner" on public.favorites;
create policy "Favorites are viewable by owner"
on public.favorites
for select
using (auth.uid() = user_id);

drop policy if exists "Favorites can be created by owner" on public.favorites;
create policy "Favorites can be created by owner"
on public.favorites
for insert
with check (auth.uid() = user_id);

drop policy if exists "Favorites can be deleted by owner" on public.favorites;
create policy "Favorites can be deleted by owner"
on public.favorites
for delete
using (auth.uid() = user_id);

drop policy if exists "Reference previews are publicly viewable" on public.preview_references;
create policy "Reference previews are publicly viewable"
on public.preview_references
for select
using (true);

drop policy if exists "Users can view own media" on storage.objects;
create policy "Users can view own media"
on storage.objects
for select
using (
  bucket_id in ('photos', 'generations')
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

drop policy if exists "Users can upload own media" on storage.objects;
create policy "Users can upload own media"
on storage.objects
for insert
with check (
  bucket_id in ('photos', 'generations')
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

drop policy if exists "Users can update own media" on storage.objects;
create policy "Users can update own media"
on storage.objects
for update
using (
  bucket_id in ('photos', 'generations')
  and (storage.foldername(name))[1] = (select auth.uid()::text)
)
with check (
  bucket_id in ('photos', 'generations')
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

drop policy if exists "Users can delete own media" on storage.objects;
create policy "Users can delete own media"
on storage.objects
for delete
using (
  bucket_id in ('photos', 'generations')
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);